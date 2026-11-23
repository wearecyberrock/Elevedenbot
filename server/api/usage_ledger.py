"""Token usage, by day, month, model and source, with the owner's limits and warnings (owner, 2026-11-15:
"I don't see a token usage bar or tracking per month, day, what model").

Every finished turn adds one line to <STATE_DIR>/usage/YYYY-MM.jsonl: time, source (chat, desktop, agent, whatsapp,
...), model, provider, input, output and cache-read tokens, and the cost when the provider reports one.
Limits live in <STATE_DIR>/usage/limits.json: daily and monthly, in dollars and/or tokens (0 = no limit).
Warnings: 80% of a limit is "warn", 100% is "over".

Multi-agent tracking (DAOP 6.5 and 8.7, 2026-11-16): a turn also carries the chat session it ran in (every AI brain
on a canvas has its own session) and, for turns reported by another Assimilis, an agent name. summary() adds an
"agents" list: this month's spend per session or agent, which the World maps to its AI brains by session id.
Turns from before this change have neither, so they count under their source.
"""
from __future__ import annotations

import json
import re
import threading
import time
from datetime import datetime
from pathlib import Path

_LOCK = threading.Lock()
SOURCES = {"chat", "desktop", "agent", "whatsapp", "automation", "phone", "other"}
LIMIT_KEYS = ("daily_usd", "monthly_usd", "daily_tokens", "monthly_tokens")
MAX_AGENTS = 200
_LABEL_BAD = re.compile(r"[\x00-\x1f\x7f<>\"'`]")


def _dir() -> Path:
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "usage"


def _num(v, cap=1e12) -> float:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return 0.0
    return n if 0 <= n <= cap else 0.0


def _label(v, n=80) -> str:
    return _LABEL_BAD.sub("", str(v or "")).strip()[:n]


def record(model: str, provider: str = "", inp=0, out=0, cache_read=0, cost=None, source: str = "chat", when: float | None = None,
           session: str = "", agent: str = "") -> None:
    """One finished turn. Never raises (usage must not break a chat). session: the chat session it ran in;
    agent: a name, for turns another Assimilis reports."""
    try:
        i, o, c = int(_num(inp)), int(_num(out)), int(_num(cache_read))
        if not (i or o):
            return
        ts = float(when or time.time())
        row = {"ts": round(ts, 3), "source": source if source in SOURCES else "other", "model": str(model or "unknown")[:120],
               "provider": str(provider or "")[:60], "in": i, "out": o, "cache": c}
        if cost is not None and _num(cost, 1e6):
            row["cost"] = round(_num(cost, 1e6), 6)
        if _label(session):
            row["session"] = _label(session)
        if _label(agent):
            row["agent"] = _label(agent)
        path = _dir() / (datetime.fromtimestamp(ts).strftime("%Y-%m") + ".jsonl")
        with _LOCK:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(row) + "\n")
    except Exception:
        pass


def limits() -> dict:
    try:
        data = json.loads((_dir() / "limits.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return {k: _num(data.get(k)) for k in LIMIT_KEYS}


def set_limits(body: dict) -> dict:
    cur = limits()
    for k in LIMIT_KEYS:
        if k in body:
            cur[k] = _num(body.get(k))
    with _LOCK:
        _dir().mkdir(parents=True, exist_ok=True)
        tmp = _dir() / "limits.tmp"
        tmp.write_text(json.dumps(cur), encoding="utf-8")
        tmp.replace(_dir() / "limits.json")
    return cur


def _rows(month: str):
    try:
        lines = (_dir() / (month + ".jsonl")).read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    out = []
    for line in lines:
        try:
            r = json.loads(line)
            if isinstance(r, dict):
                out.append(r)
        except ValueError:
            continue
    return out


def _add(acc: dict, r: dict) -> None:
    acc["in"] += int(r.get("in") or 0)
    acc["out"] += int(r.get("out") or 0)
    acc["tokens"] = acc["in"] + acc["out"]
    acc["cost"] = round(acc["cost"] + float(r.get("cost") or 0), 6)
    acc["calls"] += 1


def _blank() -> dict:
    return {"in": 0, "out": 0, "tokens": 0, "cost": 0.0, "calls": 0}


def _agent_key(r: dict) -> tuple[str, str]:
    if r.get("session"):
        return "session", _label(r.get("session"))
    if r.get("agent"):
        return "agent", _label(r.get("agent"))
    return "source", str(r.get("source") or "other")


def summary(now: float | None = None) -> dict:
    t = datetime.fromtimestamp(now or time.time())
    month, today = t.strftime("%Y-%m"), t.strftime("%Y-%m-%d")
    rows = _rows(month)
    day_tot, month_tot = _blank(), _blank()
    days: dict[str, dict] = {}
    models: dict[str, dict] = {}
    sources: dict[str, dict] = {}
    agents: dict[tuple[str, str], dict] = {}
    last_model = ""
    for r in rows:
        d = datetime.fromtimestamp(float(r.get("ts") or 0)).strftime("%Y-%m-%d")
        _add(month_tot, r)
        _add(days.setdefault(d, _blank()), r)
        _add(models.setdefault(str(r.get("model") or "unknown"), _blank()), r)
        _add(sources.setdefault(str(r.get("source") or "other"), _blank()), r)
        kind, key = _agent_key(r)
        ag = agents.setdefault((kind, key), dict(_blank(), kind=kind, id=key, source=str(r.get("source") or "other"),
                                                       model="", last=0.0, today_tokens=0, today_cost=0.0))
        _add(ag, r)
        ag["model"] = str(r.get("model") or ag["model"])[:120]
        ag["last"] = max(ag["last"], float(r.get("ts") or 0))
        if d == today:
            _add(day_tot, r)
            ag["today_tokens"] += int(r.get("in") or 0) + int(r.get("out") or 0)
            ag["today_cost"] = round(ag["today_cost"] + float(r.get("cost") or 0), 6)
        last_model = str(r.get("model") or last_model)
    lim = limits()
    level, notes = "ok", []
    checks = (("daily_usd", day_tot["cost"], "today's spend"), ("monthly_usd", month_tot["cost"], "this month's spend"),
              ("daily_tokens", day_tot["tokens"], "today's tokens"), ("monthly_tokens", month_tot["tokens"], "this month's tokens"))
    for key, used, what in checks:
        cap = lim[key]
        if not cap:
            continue
        share = used / cap
        if share >= 1:
            level = "over"; notes.append(f"{what} is over your limit ({_fmt(used, key)} of {_fmt(cap, key)})")
        elif share >= 0.8:
            if level == "ok":
                level = "warn"
            notes.append(f"{what} is at {round(share * 100)}% of your limit ({_fmt(used, key)} of {_fmt(cap, key)})")
    return {
        "today": day_tot, "month": month_tot, "month_name": month,
        "days": [{"day": k, **v} for k, v in sorted(days.items())],
        "models": sorted(({"model": k, **v} for k, v in models.items()), key=lambda m: -m["tokens"]),
        "sources": sources, "limits": lim, "level": level, "notes": notes, "last_model": last_model,
        "agents": sorted(agents.values(), key=lambda a: (-a["tokens"], -a["last"]))[:MAX_AGENTS],
    }


def _fmt(v: float, key: str) -> str:
    return f"${v:,.2f}" if key.endswith("usd") else f"{int(v):,} tokens"


def handle(method: str, body: dict | None) -> tuple[dict, int]:
    """GET -> summary. POST {op: limits, ...} sets limits; POST {op: record, ...} adds a turn from another
    Assimilis (a desktop or phone brain)."""
    if method == "GET":
        return summary(), 200
    body = body if isinstance(body, dict) else {}
    if body.get("op") == "limits":
        return {"limits": set_limits(body)}, 200
    if body.get("op") == "record":
        items = body.get("items") if isinstance(body.get("items"), list) else [body]
        for it in items[:500]:
            if isinstance(it, dict):
                record(it.get("model"), it.get("provider"), it.get("in"), it.get("out"), it.get("cache"), it.get("cost"),
                       it.get("source") if it.get("source") in SOURCES else "desktop", _num(it.get("ts")) or None,
                       agent=it.get("agent") or "")
        return {"ok": True}, 200
    return {"error": "op is limits or record"}, 400
