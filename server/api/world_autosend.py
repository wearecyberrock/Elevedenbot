"""Auto mode limits and log, kept by the server (owner, 2026-11-21).

Auto mode lets an agent send replies in a communication inbox (assimilis-notes.js, commAgentOp). Before every Auto
send the page asks this server for a slot ("claim"); the server decides with the inbox's limits, so the limits hold the
same on every tab and device:
  * one switch that stops every Auto send on this server ("stop_all");
  * a daily limit per inbox (default 50);
  * business hours (off by default), in the owner's time zone;
  * a first message to a contact we have never written to needs the owner: in "all chats" mode it is refused unless
    the owner turned Auto on for that chat themselves (default "ask");
  * a do-not-contact list (addresses or names).
Every claimed send is logged here with who sent it and to whom; a send that then fails is marked failed and does not
count. The log is the owner's record of what agents sent on their own.

State: <STATE_DIR>/world_autosend.json
POST /api/world/autosend {op, ...}:
  status {id}                          -> {stopped, limits, today, log}
  set_limits {id, limits}              -> {limits}
  stop_all {on}                        -> {stopped}
  claim {id, conv, to, address, by, text, new_contact, chat_on, tz?} -> {ok, claim?, reason?}
  done {claim, ok}                     -> {ok}
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from datetime import datetime
from pathlib import Path

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
HHMM = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
DEFAULT_LIMITS = {"daily_max": 50, "hours": {"on": False, "start": "09:00", "end": "18:00", "days": [1, 2, 3, 4, 5, 6]},
                  "new_contacts": "ask", "blocked": [], "hand_back": True, "tz": ""}
MAX_LOG = 500
_LOCK = threading.Lock()


def _path() -> Path:
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_autosend.json"


def _load() -> dict:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    data.setdefault("stopped", False)
    data.setdefault("limits", {})
    data.setdefault("log", [])
    return data


def _save(data: dict) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def clean_limits(raw) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    out = json.loads(json.dumps(DEFAULT_LIMITS))
    try:
        out["daily_max"] = max(0, min(1000, int(raw.get("daily_max", out["daily_max"]))))
    except (TypeError, ValueError):
        pass
    h = raw.get("hours") if isinstance(raw.get("hours"), dict) else {}
    out["hours"]["on"] = bool(h.get("on", False))
    for k in ("start", "end"):
        if isinstance(h.get(k), str) and HHMM.fullmatch(h[k]):
            out["hours"][k] = h[k]
    if isinstance(h.get("days"), list):
        out["hours"]["days"] = sorted({int(d) for d in h["days"] if str(d).isdigit() and 1 <= int(d) <= 7})
    if raw.get("new_contacts") in ("ask", "allow"):
        out["new_contacts"] = raw["new_contacts"]
    if isinstance(raw.get("blocked"), list):
        out["blocked"] = [str(b).strip()[:120] for b in raw["blocked"] if str(b).strip()][:500]
    if "hand_back" in raw:
        out["hand_back"] = bool(raw["hand_back"])
    tz = str(raw.get("tz") or "")
    out["tz"] = tz if re.fullmatch(r"[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}", tz) else ""
    return out


def _now_in(tz: str, now: float) -> datetime:
    if tz:
        try:
            from zoneinfo import ZoneInfo
            return datetime.fromtimestamp(now, ZoneInfo(tz))
        except Exception:
            pass
    return datetime.fromtimestamp(now)


def _today(tz: str, now: float) -> str:
    return _now_in(tz, now).strftime("%Y-%m-%d")


def _sent_today(data: dict, inbox: str, tz: str, now: float) -> int:
    day = _today(tz, now)
    return sum(1 for e in data["log"] if e.get("inbox") == inbox and e.get("day") == day and e.get("state") != "failed")


def why_not(data: dict, inbox: str, body: dict, now: float) -> str:
    """The reason an Auto send may not go now, or ''."""
    if data.get("stopped"):
        return "Auto mode is stopped for every inbox (Stop all Auto). Saved as a draft."
    lim = clean_limits(data["limits"].get(inbox))
    if not lim["tz"] and body.get("tz"):
        lim["tz"] = clean_limits({"tz": body.get("tz")})["tz"]
    who = " ".join(str(body.get(k) or "") for k in ("to", "address")).lower()
    for b in lim["blocked"]:
        if b.lower() and b.lower() in who:
            return f'{body.get("to") or "This contact"} is on the do-not-contact list. Saved as a draft.'
    if lim["daily_max"] <= 0 or _sent_today(data, inbox, lim["tz"], now) >= lim["daily_max"]:
        return f"Today's Auto limit for this inbox ({lim['daily_max']}) is reached. Saved as a draft."
    if lim["hours"]["on"]:
        t = _now_in(lim["tz"], now)
        hm = t.strftime("%H:%M")
        if t.isoweekday() not in lim["hours"]["days"] or not (lim["hours"]["start"] <= hm < lim["hours"]["end"]):
            return f"Outside business hours ({lim['hours']['start']}–{lim['hours']['end']}). Saved as a draft."
    if body.get("new_contact") and not body.get("chat_on") and lim["new_contacts"] == "ask":
        return "A first message to a new contact needs your OK: turn Auto on for this chat to allow it. Saved as a draft."
    return ""


def handle(body: dict, now: float | None = None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Expected a JSON object"}, 400
    now = time.time() if now is None else now
    op = str(body.get("op") or "")
    if op == "stop_all":
        with _LOCK:
            data = _load()
            data["stopped"] = bool(body.get("on", True))
            _save(data)
        return {"stopped": data["stopped"]}, 200
    if op == "done":
        claim = str(body.get("claim") or "")
        with _LOCK:
            data = _load()
            for e in data["log"]:
                if e.get("claim") == claim and e.get("state") == "claimed":
                    e["state"] = "sent" if body.get("ok") else "failed"
                    if body.get("error"):
                        e["error"] = str(body["error"])[:200]
                    _save(data)
                    return {"ok": True}, 200
        return {"error": "No such claim"}, 404
    inbox = str(body.get("id") or "")
    if not ID_RE.fullmatch(inbox):
        return {"error": "An inbox id is letters, digits, - and _ (up to 80)"}, 400
    if op == "status":
        with _LOCK:
            data = _load()
        lim = clean_limits(data["limits"].get(inbox))
        log = [e for e in data["log"] if e.get("inbox") == inbox][-100:][::-1]
        return {"stopped": data["stopped"], "limits": lim, "today": _sent_today(data, inbox, lim["tz"], now), "log": log}, 200
    if op == "set_limits":
        lim = clean_limits(body.get("limits"))
        with _LOCK:
            data = _load()
            data["limits"][inbox] = lim
            _save(data)
        return {"limits": lim}, 200
    if op == "claim":
        with _LOCK:
            data = _load()
            reason = why_not(data, inbox, body, now)
            if reason:
                return {"ok": False, "reason": reason}, 200
            lim = clean_limits(data["limits"].get(inbox))
            claim = uuid.uuid4().hex
            data["log"].append({"claim": claim, "inbox": inbox, "at": int(now * 1000), "day": _today(lim["tz"] or str(body.get("tz") or ""), now),
                                "conv": str(body.get("conv") or "")[:120], "to": str(body.get("to") or "")[:80],
                                "by": str(body.get("by") or "")[:80], "text": str(body.get("text") or "")[:160], "state": "claimed"})
            data["log"] = data["log"][-MAX_LOG:]
            _save(data)
        return {"ok": True, "claim": claim, "hand_back": lim["hand_back"]}, 200
    return {"error": "op is status, set_limits, stop_all, claim or done"}, 400
