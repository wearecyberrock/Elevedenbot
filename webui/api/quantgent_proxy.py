"""Quantgent Owner Workstation bridge for Assimilis telemetry and control."""
from __future__ import annotations

import http.client
import json
import logging
import socket
from typing import Any

logger = logging.getLogger(__name__)

SOCKET = "/run/assimilis-quantgent/http.sock"
ORIGIN = "https://elevedenbot.tech"
ACTIONS = frozenset(("start", "stop", "kill"))


class QuantgentUnixConnection(http.client.HTTPConnection):
    def connect(self) -> None:
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCKET)


# The World's Quantgent card asks for its status every 4 seconds. The service's full status carries the list of
# every strategy and market (about 140 KB), which the card never shows, so the card asks for this slim view
# (?view=card, 2026-11-16 Quantgent pass). It's read-only: the same numbers, fewer of them. The full status stays
# the default for the HUD and anything else that reads it.
CARD_STRATEGY = "trend_follow"   # what the card's Start runs (assimilis-notes.js QG_QUICK); only its name is shown
_CARD_STATS = ("trades", "wins", "losses", "winRatePct", "netProfit", "balance")
_CARD_RISK = ("stateLabel", "killSwitch", "hardStopToday", "coolingOff", "remainingLossBudget", "tradesToday", "maxTradesPerDay")
_CARD_TRADE = ("type", "profit", "symbol", "at", "time", "contractId")


def _pick(src: Any, keys: tuple[str, ...]) -> dict[str, Any]:
    return {k: src[k] for k in keys if isinstance(src, dict) and k in src}


def card_view(data: dict[str, Any]) -> dict[str, Any]:
    """The few fields the World's Quantgent card shows, from the service's full status."""
    t = data.get("trading") if isinstance(data.get("trading"), dict) else None
    quick = next((s for s in data.get("strategies") or [] if isinstance(s, dict) and s.get("id") == CARD_STRATEGY), None)
    out: dict[str, Any] = {k: data.get(k) for k in ("ok", "available", "error", "mode", "realEnabled", "configured", "busy", "lastError") if k in data}
    out["quick"] = {"id": CARD_STRATEGY, "name": (quick or {}).get("name") or "", "retired": bool((quick or {}).get("retired"))}
    if t is None:
        out["trading"] = None
        return out
    out["trading"] = {
        **_pick(t, ("running", "mode", "inTrade", "pendingReconciliation", "symbol", "contract")),
        "strategy": _pick(t.get("strategy"), ("id", "name")),
        "account": _pick(t.get("account"), ("currency", "isVirtual", "balance")),
        "stats": _pick(t.get("stats"), _CARD_STATS),
        "risk": _pick(t.get("risk"), _CARD_RISK),
        "recentTrades": [_pick(x, _CARD_TRADE) for x in (t.get("recentTrades") or [])[:1] if isinstance(x, dict)],
    }
    return out


def get_status(view: str = "") -> dict[str, Any]:
    """Fetch live status, active trading stats, and telemetry from Quantgent service. view="card": the slim view."""
    connection = QuantgentUnixConnection("localhost", timeout=5)
    try:
        connection.request("GET", "/api/status", headers={"X-Assimilis-Owner": "1"})
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status != 200:
            return {"ok": False, "available": False, "error": f"Service returned HTTP {resp.status}"}
        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        data["available"] = True
        return card_view(data) if view == "card" else data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.debug("Quantgent unix connection unavailable: %s", exc)
        return {"ok": False, "available": False, "error": "Quantgent service is not running or socket is unavailable."}
    finally:
        connection.close()


def post_control(action: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    """Execute control commands (start, stop, kill) on Quantgent."""
    if action not in ACTIONS:
        return {"ok": False, "error": f"Invalid Quantgent action: {action}"}

    connection = QuantgentUnixConnection("localhost", timeout=8)
    try:
        payload = json.dumps(body or {}).encode("utf-8")
        headers = {
            "X-Assimilis-Owner": "1",
            "Origin": ORIGIN,
            "Content-Type": "application/json",
        }
        connection.request("POST", f"/api/{action}", body=payload, headers=headers)
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status >= 400:
            try:
                err_data = json.loads(raw.decode("utf-8"))
                return {"ok": False, "error": err_data.get("error", f"HTTP {resp.status}")}
            except Exception:
                return {"ok": False, "error": f"HTTP {resp.status}"}

        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        data["available"] = True
        return data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.warning("Quantgent action %s failed: %s", action, exc)
        return {"ok": False, "error": f"Failed to execute {action}: {exc}"}
    finally:
        connection.close()


def get_review() -> dict[str, Any]:
    """The professional (deterministic) review packet from Quantgent: numbers, risk state and research gates."""
    connection = QuantgentUnixConnection("localhost", timeout=8)
    try:
        connection.request("GET", "/api/quant/review", headers={"X-Assimilis-Owner": "1"})
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status != 200:
            return {"ok": False, "error": f"Quantgent returned HTTP {resp.status}"}
        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        return data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.debug("Quantgent review unavailable: %s", exc)
        return {"ok": False, "error": "Quantgent service is not running or socket is unavailable."}
    finally:
        connection.close()


AI_REVIEW_SYSTEM = (
    "You are Assimilis, reviewing a Quantgent trading session for its owner. You explain and teach; you never "
    "decide trades, never give signals, never suggest raising stakes or martingale, and never promise profit. "
    "Use only the numbers in the packet. Write plain English in four short parts: 1) what happened, "
    "2) what the statistics can and cannot say (sample size, confidence ranges, break-even), 3) risk observations, "
    "4) what to check or learn next. If the evidence is thin, say so. Under 250 words."
)


def ai_review(llm) -> dict[str, Any]:
    """Ask the owner's configured model to explain the professional review. `llm(system, user) -> str`."""
    packet = get_review()
    if not packet.get("ok"):
        return packet
    slim = {k: packet.get(k) for k in ("session", "performance", "risk", "verdict")}
    research = packet.get("research") or {}
    slim["research"] = {"gold": (research.get("gold") or {}).get("summary"), "synthetic": (research.get("synthetic") or {}).get("summary")}
    try:
        text = llm(AI_REVIEW_SYSTEM, "Quantgent session review packet (JSON):\n" + json.dumps(slim, default=str)[:12000])
    except Exception as exc:  # the model being unavailable must not break the page
        logger.warning("Quantgent AI review failed: %s", exc)
        return {"ok": False, "error": "The AI model is unavailable right now. The professional review is still shown.", "review": packet}
    return {"ok": True, "text": text or "", "review": packet}


def get_quant_json(path: str) -> dict[str, Any]:
    """Fetch JSON telemetry from a Quantgent /api/quant/* GET endpoint."""
    connection = QuantgentUnixConnection("localhost", timeout=8)
    try:
        connection.request("GET", path, headers={"X-Assimilis-Owner": "1"})
        resp = connection.getresponse()
        raw = resp.read()
        if resp.status >= 400:
            return {"ok": False, "error": f"Quantgent returned HTTP {resp.status}"}
        data = json.loads(raw.decode("utf-8"))
        data["ok"] = True
        return data
    except (OSError, ValueError, http.client.HTTPException) as exc:
        logger.debug("Quantgent %s unavailable: %s", path, exc)
        return {"ok": False, "error": "Quantgent service is not running or socket is unavailable."}
    finally:
        connection.close()


AI_HISTORY_SYSTEM = (
    "You are Assimilis Quant Analyst. You NEVER place trades or override Risk Engine caps. "
    "Analyze the provided pattern state, TradingView Pine Script v5 code, historical plot snapshots "
    "and outcomes, and pattern performance stats. Return concise plain English or JSON covering: "
    "1) what deterministic math shows, 2) what past Pine plots + outcomes teach us, "
    "3) BUY / SELL / WAIT interpretation, and 4) what cannot be established (e.g. Deriv frxXAUUSD lacks exchange OI/volume)."
)


def ai_analyze_history(llm, body: dict[str, Any] | None = None) -> dict[str, Any]:
    """Send current Pine Script plot, pattern detections, and historical plot outcomes to Assimilis's LLM."""
    payload = body or {}
    symbol = str(payload.get("symbol") or "frxXAUUSD")
    granularity = int(payload.get("granularity") or 900)
    patterns_pkt = get_quant_json(f"/api/quant/patterns?symbol={symbol}&granularity={granularity}")
    history_pkt = get_quant_json(f"/api/quant/plot-history?limit={int(payload.get('limit') or 12)}&symbol={symbol}")
    perf_pkt = get_quant_json("/api/quant/pattern-performance")

    if not any(p.get("ok") for p in (patterns_pkt, history_pkt, perf_pkt)):
        return {"ok": False, "error": "Quantgent service is not running or socket is unavailable."}

    context = {
        "symbol": symbol,
        "granularity": granularity,
        "confluence": patterns_pkt.get("confluence"),
        "pineScript": str(patterns_pkt.get("pineScript") or "")[:3000],
        "plotHistory": history_pkt.get("entries") or [],
        "patternPerformance": perf_pkt if perf_pkt.get("ok") else None,
    }
    try:
        text = llm(
            AI_HISTORY_SYSTEM,
            "Quantgent Pine plot + pattern history packet (JSON):\n" + json.dumps(context, default=str)[:14000],
        )
    except Exception as exc:
        logger.warning("Quantgent AI history analysis failed: %s", exc)
        return {"ok": False, "error": "The AI model is unavailable right now.", "context": context}
    return {"ok": True, "text": text or "", "context": context}
