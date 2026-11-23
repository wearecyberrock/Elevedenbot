"""Promises: what the owner said they would do, kept on the server so the Core can show each one as a node and remind
them when it is due (the helper's abilities in the Core, the UI reference of 2026-11-17).

Roamies has these abilities; Roamies is AGPL, so this is Assimilis's own code, written from the description in the UI
reference ("it remembers what you said you'd do ... it reminds you"), not from Roamies' source.

A promise is {"id", "text", "due" (epoch seconds or null), "created", "source" ("said" or "added"), "conv", "said"
(the owner's sentence it came from), "done", "done_at", "reminded"}. Ops:

* ``list``: open promises (soonest first, those with no time last) and the ones done in the last day.
* ``scan`` {text, conv, tz}: finds promises in something the owner said and keeps them. Rule-based: "remind me to",
  "don't let me forget to", "note to self:", "remember to", and "I'll / I will / I need to / I have to / I must /
  I'm going to / I promise to ..." when the sentence has a time or starts with something to do (call, email, pay...).
  Questions don't count, except a "remind me" question. ``tz`` is the browser's ``getTimezoneOffset()`` (minutes).
* ``add`` {text, when?, tz}: one promise, typed by the owner.
* ``due``: promises whose time has come and that have not been reminded yet; each is marked reminded.
* ``done`` / ``undo`` / ``forget`` {id}; ``snooze`` {id, minutes} (5 to 1440, default 10).

State: <STATE_DIR>/assimilis-promises.json (ASSIMILIS_PROMISES_DIR overrides the folder).
"""
from __future__ import annotations

import contextvars
import json
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator

MAX_PROMISES = 300
MAX_TEXT = 200
MAX_SAID = 400
DONE_KEEP_S = 86400
_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_promises_root", default=None)


class PromiseError(ValueError):
    pass


# --- storage -----------------------------------------------------------------------------------------------------

@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope promises state to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _file() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx) / "assimilis-promises.json"
    override = os.environ.get("ASSIMILIS_PROMISES_DIR")
    if override:
        return Path(override) / "assimilis-promises.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-promises.json"


def _read() -> list:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = data.get("promises") if isinstance(data, dict) else None
    return [p for p in (items or []) if isinstance(p, dict) and p.get("id") and p.get("text")]


def _write(items: list, now: float) -> None:
    keep = [p for p in items if not (p.get("done") and now - float(p.get("done_at") or 0) > DONE_KEEP_S)]
    keep = keep[-MAX_PROMISES:]
    f = _file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps({"promises": keep}, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _line(raw, most: int) -> str:
    return " ".join(str(raw or "").replace("\x00", "").split())[:most]


# --- times -------------------------------------------------------------------------------------------------------

NUMBERS = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
           "nine": 9, "ten": 10, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty-five": 45}
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
PARTS = {"morning": 9, "afternoon": 14, "evening": 18, "night": 20, "tonight": 20}
_NUM = r"(\d{1,4}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|forty-five|half an?)"
_CLOCK = r"(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?"
TIME_RES = [
    ("in", re.compile(r"\bin\s+" + _NUM + r"\s*(minutes?|mins?|hours?|hrs?|days?|weeks?)\b", re.I)),
    ("day", re.compile(r"\b(?:(tomorrow|today|tonight)|(?:on\s+|by\s+|this\s+|next\s+)?(monday|tuesday|wednesday|"
                       r"thursday|friday|saturday|sunday))(?:\s+(morning|afternoon|evening|night))?(?:\s+" + _CLOCK +
                       r")?\b", re.I)),
    ("part", re.compile(r"\bthis\s+(morning|afternoon|evening)\b(?:\s+" + _CLOCK + r")?", re.I)),
    ("week", re.compile(r"\bnext\s+week\b", re.I)),
    ("clock", re.compile(r"\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?![\w:])", re.I)),
]


def _local_now(now: float, tz_minutes) -> datetime:
    """The owner's wall clock: the browser's getTimezoneOffset() is minutes BEHIND UTC (London summer is -60)."""
    try:
        off = max(-14 * 60, min(14 * 60, int(tz_minutes or 0)))
    except (TypeError, ValueError):
        off = 0
    return datetime.fromtimestamp(now, timezone(timedelta(minutes=-off)))


def _hour(h: str, mins: str, ampm: str, default_pm: bool) -> tuple[int, int] | None:
    hour, minute = int(h), int(mins or 0)
    ampm = (ampm or "").replace(".", "").lower()
    if ampm == "pm" and hour < 12:
        hour += 12
    elif ampm == "am" and hour == 12:
        hour = 0
    elif not ampm and default_pm and 1 <= hour <= 7:
        hour += 12                                       # "at 5" means five in the afternoon
    if hour > 23 or minute > 59:
        return None
    return hour, minute


def find_time(text: str, now: float, tz_minutes=0) -> tuple[float | None, str]:
    """The first time phrase in `text` -> (epoch seconds, the phrase), or (None, '')."""
    local = _local_now(now, tz_minutes)
    best = None
    for kind, rx in TIME_RES:
        m = rx.search(text)
        if m and (best is None or m.start() < best[1].start() or (m.start() == best[1].start() and len(m.group(0)) > len(best[1].group(0)))):
            best = (kind, m)
    if not best:
        return None, ""
    kind, m = best
    when = None
    if kind == "in":
        raw = m.group(1).lower()
        n = 0.5 if raw.startswith("half") else (int(raw) if raw.isdigit() else NUMBERS.get(raw, 0))
        unit = m.group(2).lower()[0]
        secs = {"m": 60, "h": 3600, "d": 86400, "w": 604800}[unit]
        if n:
            return now + n * secs, m.group(0)
        return None, ""
    if kind == "week":
        when = (local + timedelta(days=7)).replace(hour=9, minute=0, second=0, microsecond=0)
    elif kind == "part":
        part = m.group(1).lower()
        hm = _hour(m.group(2), m.group(3), m.group(4), True) if m.group(2) else (PARTS[part], 0)
        if not hm:
            return None, ""
        when = local.replace(hour=hm[0], minute=hm[1], second=0, microsecond=0)
    elif kind == "clock":
        hm = _hour(m.group(1), m.group(2), m.group(3), True)
        if not hm:
            return None, ""
        when = local.replace(hour=hm[0], minute=hm[1], second=0, microsecond=0)
        if when.timestamp() <= now:
            when += timedelta(days=1)
    else:  # day
        word, dayname, part = (m.group(1) or "").lower(), (m.group(2) or "").lower(), (m.group(3) or "").lower()
        if m.group(4):
            hm = _hour(m.group(4), m.group(5), m.group(6), True)
        elif word == "tonight":
            hm = (PARTS["tonight"], 0)
        elif part:
            hm = (PARTS[part], 0)
        else:
            hm = (17, 0) if word == "today" else (9, 0)
        if not hm:
            return None, ""
        base = local
        if word == "tomorrow":
            base = local + timedelta(days=1)
        elif dayname:
            ahead = (DAYS.index(dayname) - local.weekday()) % 7
            if ahead == 0 or m.group(0).lower().startswith("next"):
                ahead = ahead or 7
            base = local + timedelta(days=ahead)
        when = base.replace(hour=hm[0], minute=hm[1], second=0, microsecond=0)
        if word in ("today", "tonight") and when.timestamp() <= now:
            when = local + timedelta(minutes=30)          # "today" that has passed: soon, not tomorrow
    return when.timestamp(), m.group(0)


# --- finding promises in what the owner said -----------------------------------------------------------------------

DOING = ("call", "ring", "phone", "email", "e-mail", "text", "message", "send", "pay", "book", "buy", "order", "finish",
         "submit", "file", "write", "post", "publish", "check", "review", "follow up", "reply", "answer", "meet", "visit",
         "pick up", "drop off", "renew", "cancel", "fix", "update", "upload", "record", "film", "edit", "prepare",
         "schedule", "invoice", "sign", "return", "collect", "clean", "ship", "deliver", "get back to", "chase", "test",
         "deploy", "merge", "push", "draft", "read", "watch", "go to", "take", "bring", "print", "share", "move", "back up",
         "transfer", "apply", "register", "sort out", "look into", "ask", "tell", "remind")
_SAYS = [
    re.compile(r"\b(?:please\s+)?(?:can|could|will|would)?\s*(?:you\s+)?remind me\s+(?:(?:to|that i (?:need|have) to|that i should|about|of)\s+)?(?P<x>.+)", re.I),
    re.compile(r"\b(?:don'?t|do not) let me forget\s+(?:to\s+)?(?P<x>.+)", re.I),
    re.compile(r"^(?:note to self|to-?do|reminder)\s*[:,\-]\s*(?P<x>.+)", re.I),
    re.compile(r"^(?:and\s+|also,?\s+|oh,?\s+)?remember to\s+(?P<x>.+)", re.I),
]
_WILL = re.compile(r"^(?:(?:ok(?:ay)?|so|and|also|right|alright|well|oh|then),?\s+)*i(?:'ll|’ll| will| shall| need to| have to|"
                   r" must| should| am going to|'m going to|’m going to| am gonna|'m gonna| gotta| promise to| plan to)\s+"
                   r"(?:definitely\s+|really\s+|probably\s+|also\s+|still\s+)?(?P<x>.+)", re.I)
_LEAD_TIME = re.compile(r"^(?:in\s+" + _NUM + r"\s*\w+|tomorrow(?:\s+(?:morning|afternoon|evening))?|tonight|today|"
                        r"(?:on|this|next)\s+\w+day|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*,?\s*(?:to\s+)?", re.I)


def _sentences(text: str) -> list[str]:
    out = []
    for part in re.split(r"(?<=[.!?])\s+|\n+|;\s*", str(text or "")):
        part = part.strip()
        if part:
            out.append(part)
    return out[:40]


def _tidy(action: str, phrase: str) -> str:
    s = action
    if phrase:
        s = s.replace(phrase, " ")
    s = re.sub(r"\s+", " ", s).strip(" ,.;:!?-–—")
    s = re.sub(r"\s+(?:please|for me|thanks|thank you|ok|okay)$", "", s, flags=re.I).strip(" ,.;:!?")
    s = re.sub(r"\s+(?:by|on|at|in|for)$", "", s, flags=re.I).strip()
    return (s[:1].upper() + s[1:])[:MAX_TEXT] if s else ""


def find_promises(text: str, now: float | None = None, tz_minutes=0) -> list[dict]:
    """[{text, due, said}] for each promise in something the owner said."""
    now = float(now or time.time())
    found, seen = [], set()
    for sentence in _sentences(text):
        question = sentence.rstrip().endswith("?")
        action = None
        for rx in _SAYS:
            m = rx.search(sentence)
            if m:
                action = m.group("x")
                break
        if action is None:
            m = _WILL.search(sentence)
            if not m or question:
                continue
            action = m.group("x")
            due, phrase = find_time(action, now, tz_minutes)
            lowered = action.lower()
            if due is None and not any(lowered.startswith(v + " ") or lowered == v for v in DOING):
                continue                                       # "I'll think about it" is not a promise to keep
        lead = _LEAD_TIME.match(action)                        # "remind me tomorrow to call Sam"
        due, phrase = find_time(action, now, tz_minutes)
        if lead:
            action = action[lead.end():]
            phrase = phrase if phrase and phrase in action else ""
        words = _tidy(action, phrase)
        if len(words) < 3 or words.lower() in seen:
            continue
        seen.add(words.lower())
        found.append({"text": words, "due": round(due) if due else None, "said": _line(sentence, MAX_SAID)})
    return found[:8]


# --- ops ---------------------------------------------------------------------------------------------------------

def _view(p: dict) -> dict:
    return {k: p.get(k) for k in ("id", "text", "due", "created", "source", "conv", "said", "done", "done_at", "reminded")}


def _listing(items: list) -> list:
    open_ = sorted((p for p in items if not p.get("done")), key=lambda p: (p.get("due") is None, p.get("due") or 0, p.get("created") or 0))
    done = sorted((p for p in items if p.get("done")), key=lambda p: -(p.get("done_at") or 0))
    return [_view(p) for p in open_ + done[:20]]


def _new(text, due, source, conv="", said="", now=0.0) -> dict:
    return {"id": "pr-" + uuid.uuid4().hex[:10], "text": text, "due": due, "created": round(now), "source": source,
            "conv": _line(conv, 80), "said": said, "done": False, "done_at": None, "reminded": None}


def handle(body: dict, now: float | None = None) -> tuple[dict, int]:
    now = float(now or time.time())
    op = str((body or {}).get("op") or "list")
    try:
        with _lock:
            items = _read()
            if op == "list":
                return {"promises": _listing(items), "now": round(now)}, 200
            if op == "scan":
                said = find_promises(str(body.get("text") or "")[:4000], now, body.get("tz"))
                have = {p["text"].lower() for p in items if not p.get("done")}
                added = []
                for f in said:
                    if f["text"].lower() in have:
                        continue
                    p = _new(f["text"], f["due"], "said", body.get("conv"), f["said"], now)
                    items.append(p)
                    added.append(_view(p))
                    have.add(f["text"].lower())
                if added:
                    _write(items, now)
                return {"added": added, "promises": _listing(items)}, 200
            if op == "add":
                raw = _line(body.get("text"), MAX_TEXT)
                if len(raw) < 2:
                    raise PromiseError("Say what to do.")
                when_arg = body.get("when") if body.get("when") is not None else body.get("due")
                due = None
                phrase = ""
                if isinstance(when_arg, (int, float)) and when_arg > 0:
                    due = float(when_arg)
                elif when_arg:
                    w_str = str(when_arg).strip()
                    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", w_str):
                        try:
                            dt = datetime.fromisoformat(w_str + "T09:00:00").replace(tzinfo=timezone.utc)
                            due = dt.timestamp()
                        except ValueError:
                            due, phrase = find_time(w_str, now, body.get("tz"))
                    else:
                        due, phrase = find_time(w_str, now, body.get("tz"))
                else:
                    due, phrase = find_time(raw, now, body.get("tz"))
                text = _tidy(raw, phrase if not when_arg else "") or raw
                p = _new(text, round(due) if due else None, "added", body.get("conv"), "", now)
                items.append(p)
                _write(items, now)
                return {"ok": True, "promise": _view(p), "promises": _listing(items)}, 200
            if op == "due":
                hit = [p for p in items if not p.get("done") and p.get("due") and p["due"] <= now and not p.get("reminded")]
                for p in hit:
                    p["reminded"] = round(now)
                if hit:
                    _write(items, now)
                return {"due": [_view(p) for p in hit], "promises": _listing(items)}, 200
            pid = str(body.get("id") or "")
            p = next((x for x in items if x.get("id") == pid), None)
            if not p:
                raise PromiseError("That promise is not here any more.")
            if op == "done":
                p["done"], p["done_at"] = True, round(now)
            elif op == "undo":
                p["done"], p["done_at"] = False, None
            elif op == "forget":
                items = [x for x in items if x is not p]
            elif op == "snooze":
                try:
                    mins = int(body.get("minutes") or 10)
                except (TypeError, ValueError):
                    mins = 10
                p["due"], p["reminded"] = round(now + max(5, min(1440, mins)) * 60), None
            else:
                raise PromiseError("Unknown op.")
            _write(items, now)
            return {"promises": _listing(items)}, 200
    except PromiseError as e:
        return {"error": str(e)}, 400
