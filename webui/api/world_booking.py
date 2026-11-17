"""Booking pages from the World (Cal.com · assimilated, coded in as our own code).

The owner makes event types in the World. Each one has its own secret link, and people book a time there without
signing in.

Owner side, POST /api/world/booking {op: state | new_type | save_type | delete_type | new_link | set_booking | preview}
* An event type has a title, one or more lengths, a description and a location. Its weekly hours and date
  overrides (a day off, or other hours) are in its own time zone.
* Its limits: buffers before and after, minimum notice, how far ahead, the slot step, a cap per day and per week,
  the most minutes a day, seats per slot (group events), host confirmation, and the questions to ask.
* A booking can be confirmed, declined or cancelled.

Public side, /api/public/book/<token> (nginx: /book/<token>, rate limited, no cookies forwarded)
* GET shows the free times in the booker's time zone (a tiny script picks the browser's zone), then a form for the
  chosen time.
* POST books it, and the answer is a page with the booker's own link to cancel or move the booking, plus a calendar
  file. Nothing is emailed: this server has no mail set up for it, and the page says so.
* A time is free when it's inside the hours, outside every other booking of the owner (with the buffers), and
  within the limits. A link that is switched off, or replaced, shows nothing.

Cal.com (calcom/cal.com, now Cal.diy, MIT) gave the idea. None of its code is copied (NOTICE.md).
"""

from __future__ import annotations

import html
import json
import os
import re
import secrets
import threading
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlencode
from zoneinfo import ZoneInfo, available_timezones

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
MAX_TYPES = 50
MAX_ACTIVE = 500
MAX_NEW_PER_DAY = 200
ACTIVE = ("confirmed", "pending")
EMAIL = re.compile(r"^[^@\s<>\"']{1,64}@[^@\s<>\"']{1,190}\.[A-Za-z]{2,24}$")
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,64}$")

_lock = threading.Lock()


class BookingError(Exception):
    pass


# --- Storage -----------------------------------------------------------------------------------------------------

def _file() -> Path:
    override = os.environ.get("ASSIMILIS_BOOKING_DIR")
    if override:
        return Path(override) / "assimilis-booking.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-booking.json"


def _load() -> dict:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return {"types": [t for t in data.get("types", []) if isinstance(t, dict)],
                    "bookings": [b for b in data.get("bookings", []) if isinstance(b, dict)]}
    except (OSError, ValueError):
        pass
    return {"types": [], "bookings": []}


def _save(data: dict) -> None:
    f = _file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_iso(s) -> datetime:
    try:
        return datetime.strptime(str(s), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        raise BookingError("That time isn't valid")


# --- Event types -------------------------------------------------------------------------------------------------

def _zone(name, fallback="UTC") -> str:
    n = str(name or "").strip()
    return n if n in _zones() else fallback


_ZONES = None


def _zones() -> set:
    global _ZONES
    if _ZONES is None:
        _ZONES = set(available_timezones()) | {"UTC"}
    return _ZONES


def _hhmm(s) -> int:
    m = re.match(r"^\s*(\d{1,2}):(\d{2})\s*$", str(s or ""))
    if not m or int(m.group(1)) > 24 or int(m.group(2)) > 59 or (int(m.group(1)) == 24 and int(m.group(2))):
        raise BookingError(f"{s!r} isn't a time like 09:00")
    return int(m.group(1)) * 60 + int(m.group(2))


def _ranges(raw) -> list:
    out = []
    for pair in raw or []:
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise BookingError("Hours are pairs like 09:00 to 17:00")
        a, b = _hhmm(pair[0]), _hhmm(pair[1])
        if b <= a:
            raise BookingError(f"{pair[0]} to {pair[1]} ends before it starts")
        out.append([f"{a // 60:02d}:{a % 60:02d}", f"{b // 60:02d}:{b % 60:02d}"])
    out.sort()
    for x, y in zip(out, out[1:]):
        if _hhmm(y[0]) < _hhmm(x[1]):
            raise BookingError(f"{x[0]} to {x[1]} and {y[0]} to {y[1]} overlap")
    return out[:6]


def _int(v, lo, hi, default) -> int:
    try:
        n = int(v)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, n))


def _text(v, n) -> str:
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v or "")).strip()[:n]


def clean_type(raw: dict, old: dict | None = None) -> dict:
    t = dict(old or {})
    title = _text(raw.get("title", t.get("title", "")), 100)
    if not title:
        raise BookingError("Give the event a title")
    lengths = sorted({_int(x, 5, 480, 30) for x in (raw.get("lengths") or t.get("lengths") or [30])})[:6]
    hours = raw.get("hours", t.get("hours"))
    if not isinstance(hours, dict):
        hours = {d: ([["09:00", "17:00"]] if d not in ("sat", "sun") else []) for d in DAYS}
    overrides = raw.get("overrides", t.get("overrides")) or {}
    if not isinstance(overrides, dict):
        raise BookingError("Overrides are dates with their hours")
    clean_over = {}
    for d, r in list(overrides.items())[:200]:
        try:
            date.fromisoformat(str(d))
        except ValueError:
            raise BookingError(f"{d!r} isn't a date like 2026-12-25")
        clean_over[str(d)] = _ranges(r)
    questions = []
    for i, q in enumerate((raw.get("questions", t.get("questions")) or [])[:10]):
        label = _text(q.get("label") if isinstance(q, dict) else q, 200)
        if label:
            questions.append({"id": f"q{i + 1}", "label": label, "required": bool(isinstance(q, dict) and q.get("required"))})
    t.update({
        "title": title, "description": _text(raw.get("description", t.get("description", "")), 2000),
        "location": _text(raw.get("location", t.get("location", "")), 500), "lengths": lengths,
        "tz": _zone(raw.get("tz", t.get("tz"))), "hours": {d: _ranges(hours.get(d)) for d in DAYS},
        "overrides": clean_over, "on": bool(raw.get("on", t.get("on", False))),
        "before": _int(raw.get("before", t.get("before")), 0, 240, 0), "after": _int(raw.get("after", t.get("after")), 0, 240, 0),
        "notice": _int(raw.get("notice", t.get("notice")), 0, 60 * 24 * 30, 120),
        "window": _int(raw.get("window", t.get("window")), 1, 365, 30),
        "interval": _int(raw.get("interval", t.get("interval")), 0, 480, 0),
        "per_day": _int(raw.get("per_day", t.get("per_day")), 0, 100, 0),
        "per_week": _int(raw.get("per_week", t.get("per_week")), 0, 500, 0),
        "minutes_day": _int(raw.get("minutes_day", t.get("minutes_day")), 0, 1440, 0),
        "seats": _int(raw.get("seats", t.get("seats")), 1, 500, 1), "confirm": bool(raw.get("confirm", t.get("confirm", False))),
        "questions": questions,
    })
    return t


# --- Free times --------------------------------------------------------------------------------------------------

def _active(data, now=None):
    return [b for b in data["bookings"] if b.get("status") in ACTIVE]


def free_slots(t: dict, data: dict, length: int, start_day: date | None = None, days: int | None = None, now: datetime | None = None) -> list:
    """Free start times (UTC datetimes) for one event type and length, from start_day (in the type's zone)."""
    now = now or _now()
    zone = ZoneInfo(t["tz"])
    first = now + timedelta(minutes=t["notice"])
    last = now + timedelta(days=t["window"])
    today = now.astimezone(zone).date()
    d0 = max(start_day or today, today)
    span = days if days is not None else t["window"] + 1
    step = t["interval"] or length
    active = _active(data)
    mine = [b for b in active if b.get("type_id") == t["id"]]
    pad_b, pad_a = timedelta(minutes=t["before"]), timedelta(minutes=t["after"])
    busy = [(_parse_iso(b["start"]), _parse_iso(b["end"]), b) for b in active]
    out = []
    for i in range(span):
        d = d0 + timedelta(days=i)
        if datetime.combine(d, datetime.min.time(), zone) > last:
            break
        ranges = t["overrides"].get(d.isoformat(), t["hours"].get(DAYS[d.weekday()], []))
        if not ranges:
            continue
        if t["per_day"] and sum(1 for b in mine if _parse_iso(b["start"]).astimezone(zone).date() == d) >= t["per_day"]:
            continue
        if t["per_week"]:
            wk = d.isocalendar()[:2]
            if sum(1 for b in mine if _parse_iso(b["start"]).astimezone(zone).date().isocalendar()[:2] == wk) >= t["per_week"]:
                continue
        used = sum(x["length"] for x in mine if _parse_iso(x["start"]).astimezone(zone).date() == d) if t.get("minutes_day") else 0
        if t.get("minutes_day") and used + length > t["minutes_day"]:
            continue
        for a, b in ranges:
            m, end_m = _hhmm(a), _hhmm(b)
            while m + length <= end_m:
                local = datetime.combine(d, datetime.min.time(), zone) + timedelta(minutes=m)
                s = datetime.fromtimestamp(local.timestamp(), timezone.utc)
                e = s + timedelta(minutes=length)
                m += step
                if s < first or s > last:
                    continue
                taken = 0
                clash = False
                for bs, be, bk in busy:
                    if t["seats"] > 1 and bk.get("type_id") == t["id"] and bs == s and be == e:
                        taken += 1
                    elif bs < e + pad_a and be > s - pad_b:
                        clash = True
                        break
                if clash or taken >= t["seats"]:
                    continue
                out.append(s)
    return out


# --- Booking -----------------------------------------------------------------------------------------------------

def _type_by_token(data, token):
    if not TOKEN.match(str(token or "")):
        return None
    return next((t for t in data["types"] if t.get("on") and secrets.compare_digest(str(t.get("token", "")), str(token))), None)


def _booking_by_secret(data, secret):
    s = str(secret or "")
    if not TOKEN.match(s):
        return None
    return next((b for b in data["bookings"] if secrets.compare_digest(str(b.get("secret", "")), s)), None)


def book(token, form: dict, now: datetime | None = None) -> dict:
    now = now or _now()
    if form.get("website"):
        raise BookingError("That didn't go through")           # the hidden field people never fill in
    with _lock:
        data = _load()
        t = _type_by_token(data, token)
        if not t:
            raise BookingError("This booking link isn't open")
        length = _int(form.get("len"), 0, 480, t["lengths"][0])
        if length not in t["lengths"]:
            raise BookingError("Choose one of the lengths offered")
        start = _parse_iso(form.get("slot"))
        name, email = _text(form.get("name"), 100), _text(form.get("email"), 254)
        if not name:
            raise BookingError("Say your name")
        if not EMAIL.match(email):
            raise BookingError("Give an email address the host can reach you at")
        answers = {}
        for q in t["questions"]:
            a = _text(form.get(q["id"]), 1000)
            if q["required"] and not a:
                raise BookingError(f"Answer: {q['label']}")
            if a:
                answers[q["id"]] = a
        day = start.astimezone(ZoneInfo(t["tz"])).date()
        if start not in free_slots(t, data, length, day, 1, now):
            raise BookingError("That time was just taken or isn't open. Pick another.")
        today = [b for b in data["bookings"] if b.get("created", 0) > now.timestamp() - 86400]
        if len(today) >= MAX_NEW_PER_DAY or len(_active(data)) >= MAX_ACTIVE:
            raise BookingError("This calendar can't take more bookings right now")
        b = {"id": "bk-" + uuid.uuid4().hex[:12], "secret": secrets.token_urlsafe(24), "type_id": t["id"],
             "title": t["title"], "start": _iso(start), "end": _iso(start + timedelta(minutes=length)), "length": length,
             "name": name, "email": email, "answers": answers, "tz": _zone(form.get("tz"), t["tz"]),
             "status": "pending" if t["confirm"] else "confirmed", "created": int(now.timestamp())}
        data["bookings"].append(b)
        _save(data)
    return b


def manage(secret, op, form: dict | None = None, now: datetime | None = None) -> dict:
    now = now or _now()
    with _lock:
        data = _load()
        b = _booking_by_secret(data, secret)
        if not b:
            raise BookingError("That booking link isn't valid")
        if op == "cancel":
            if b["status"] in ACTIVE:
                b["status"], b["cancelled_by"] = "cancelled", "booker"
        elif op == "move":
            t = next((x for x in data["types"] if x.get("id") == b["type_id"] and x.get("on")), None)
            if not t or b["status"] not in ACTIVE:
                raise BookingError("This booking can't be moved")
            start = _parse_iso((form or {}).get("slot"))
            b_status, b["status"] = b["status"], "moving"              # its own time doesn't block the move
            try:
                ok = start in free_slots(t, data, b["length"], start.astimezone(ZoneInfo(t["tz"])).date(), 1, now)
            finally:
                b["status"] = b_status
            if not ok:
                raise BookingError("That time was just taken or isn't open. Pick another.")
            b["start"], b["end"] = _iso(start), _iso(start + timedelta(minutes=b["length"]))
            b["status"] = "pending" if t["confirm"] else "confirmed"
            b["moved"] = int(now.timestamp())
        else:
            raise BookingError("Unknown change")
        _save(data)
    return b


def ics(b: dict, t: dict | None) -> str:
    def esc(s):
        return str(s).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
    stamp = lambda s: s.replace("-", "").replace(":", "")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Assimilis//Booking//EN", "METHOD:PUBLISH", "BEGIN:VEVENT",
             f"UID:{b['id']}@assimilis", f"DTSTAMP:{stamp(_iso(_now()))}", f"DTSTART:{stamp(b['start'])}",
             f"DTEND:{stamp(b['end'])}", f"SUMMARY:{esc(b['title'])}"]
    if t and t.get("location"):
        lines.append(f"LOCATION:{esc(t['location'])}")
    if b["status"] == "cancelled":
        lines.append("STATUS:CANCELLED")
    lines += ["END:VEVENT", "END:VCALENDAR"]
    return "\r\n".join(lines) + "\r\n"


# --- The public page ---------------------------------------------------------------------------------------------

E = lambda s: html.escape(str(s if s is not None else ""), quote=True)
STYLE = """:root{color-scheme:light dark;--bg:#f6f7f9;--panel:#fff;--text:#14181f;--muted:#5b6472;--line:#d9dee6;--accent:#2f7a5d}
@media (prefers-color-scheme:dark){:root{--bg:#121820;--panel:#171b26;--text:#e8ecf2;--muted:#9aa4b2;--line:#2a3140;--accent:#6cc39c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 48px}h1{font-size:1.5em;margin:0 0 4px}.muted{color:var(--muted)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin:12px 0}
.day{margin:12px 0}.day h2{font-size:1em;margin:0 0 6px}.slots{display:flex;flex-wrap:wrap;gap:6px}
a.slot,button,.btn{display:inline-block;padding:8px 12px;border:1px solid var(--accent);border-radius:8px;color:var(--text);
text-decoration:none;background:transparent;font:inherit;cursor:pointer}a.slot:hover,button:hover,.btn:hover{background:color-mix(in srgb,var(--accent) 15%,transparent)}
button.go{background:var(--accent);color:var(--bg);border-color:var(--accent)}label{display:block;margin:10px 0 4px}
input,textarea,select{width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:inherit}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.row select{width:auto;flex:1;min-width:200px}.hp{position:absolute;left:-9999px}
.err{color:#c0392b}@media (prefers-color-scheme:dark){.err{color:#ff8a80}}"""


def _page(title: str, body: str, nonce: str = "", script: str = "") -> str:
    s = f'<script nonce="{nonce}">{script}</script>' if script else ""
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<meta name="robots" content="noindex"><title>{E(title)}</title><style>{STYLE}</style></head>'
            f'<body><main>{body}</main>{s}</body></html>')


def _when(dt: datetime, zone: str, with_day=True) -> str:
    local = dt.astimezone(ZoneInfo(zone))
    return local.strftime("%a %d %b %Y, %H:%M" if with_day else "%H:%M")


def _q(**kw) -> str:
    return "?" + urlencode({k: v for k, v in kw.items() if v not in (None, "")})


def _tz_select(tz: str) -> str:
    opts = "".join(f'<option value="{E(z)}"{" selected" if z == tz else ""}>{E(z)}</option>' for z in sorted(_zones()))
    return f'<select name="tz" aria-label="Your time zone">{opts}</select>'


def csp(nonce: str = "") -> str:
    script = f"'nonce-{nonce}'" if nonce else "'none'"
    return (f"default-src 'none'; style-src 'unsafe-inline'; script-src {script}; form-action 'self'; base-uri 'none'; "
            "img-src data:; frame-ancestors 'self'")


def public_get(token: str, query: dict, now: datetime | None = None) -> tuple[int, str, dict]:
    """(status, body, headers) for GET /api/public/book/<token>. Every page gets a strict CSP."""
    now = now or _now()
    nonce = secrets.token_urlsafe(12)
    headers = {"Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp()}
    q = {k: (v[0] if isinstance(v, list) else v) for k, v in query.items()}
    data = _load()
    if q.get("manage") or q.get("ics"):
        b = _booking_by_secret(data, q.get("manage") or q.get("ics"))
        if not b:
            return 404, _page("Not found", '<h1>That booking link isn\'t valid</h1>'), headers
        t = next((x for x in data["types"] if x.get("id") == b["type_id"]), None)
        if q.get("ics"):
            return 200, ics(b, t), {"Content-Type": "text/calendar; charset=utf-8",
                                    "Content-Disposition": 'attachment; filename="booking.ics"', "Content-Security-Policy": csp()}
        return 200, _manage_page(token, b, t, q, now), headers
    t = _type_by_token(data, token)
    if not t:
        return 404, _page("Not open", "<h1>This booking link isn't open</h1><p class=\"muted\">Ask the person who sent it for a new one.</p>"), headers
    tz = _zone(q.get("tz"), "")
    if not tz:   # pick the browser's zone, then come back; without scripts the host's zone is used
        script = ("var z;try{z=Intl.DateTimeFormat().resolvedOptions().timeZone}catch(e){}"
                  "var u=new URL(location.href);u.searchParams.set('tz',z||" + json.dumps(t["tz"]) + ");location.replace(u.toString());")
        headers["Content-Security-Policy"] = csp(nonce)
        tz = t["tz"]
        body = _type_page(token, t, data, q, tz, now)
        return 200, _page(t["title"], body, nonce, script), headers
    return 200, _page(t["title"], _type_page(token, t, data, q, tz, now)), headers


def _type_page(token, t, data, q, tz, now) -> str:
    length = _int(q.get("len"), 0, 480, t["lengths"][0])
    length = length if length in t["lengths"] else t["lengths"][0]
    head = (f'<h1>{E(t["title"])}</h1><p class="muted">{E(length)} minutes'
            + (f' · {E(t["location"])}' if t["location"] and not re.match(r"^https?://", t["location"]) else "")
            + "</p>" + (f'<p>{E(t["description"])}</p>' if t["description"] else ""))
    if len(t["lengths"]) > 1:
        head += '<p class="row">' + "".join(
            f'<a class="slot" href="{E(_q(len=n, tz=tz))}"{" aria-current=true" if n == length else ""}>{E(n)} min</a>' for n in t["lengths"]) + "</p>"
    if q.get("slot"):
        return head + _form(t, q, length, tz, "")
    try:
        start_day = date.fromisoformat(q["from"]) if q.get("from") else None
    except ValueError:
        start_day = None
    slots = free_slots(t, data, length, start_day, 14, now)
    days = {}
    for s in slots:
        days.setdefault(s.astimezone(ZoneInfo(tz)).date(), []).append(s)
    out = head + (f'<form class="card row" method="get"><input type="hidden" name="len" value="{E(length)}">'
                  f'{_tz_select(tz)}<button type="submit">Show times</button></form>')
    if not days:
        out += '<p class="card muted">No free times in these two weeks.</p>'
    for d, ss in days.items():
        out += (f'<div class="day"><h2>{E(d.strftime("%A %d %B"))}</h2><div class="slots">'
                + "".join(f'<a class="slot" href="{E(_q(len=length, tz=tz, slot=_iso(s)))}">{E(_when(s, tz, False))}</a>' for s in ss)
                + "</div></div>")
    zone = ZoneInfo(t["tz"])
    nxt = (start_day or now.astimezone(zone).date()) + timedelta(days=14)
    if nxt <= (now + timedelta(days=t["window"])).astimezone(zone).date():
        out += f'<p><a class="btn" href="{E(_q(len=length, tz=tz, **{"from": nxt.isoformat()}))}">Later days</a></p>'
    return out + f'<p class="muted">Times are in {E(tz)}.</p>'


def _form(t, q, length, tz, error) -> str:
    slot = str(q.get("slot", ""))
    try:
        when = _when(_parse_iso(slot), tz)
    except BookingError:
        return '<p class="err">That time isn\'t valid.</p>'
    fields = "".join(
        f'<label for="{E(x["id"])}">{E(x["label"])}{" (needed)" if x["required"] else ""}</label>'
        f'<textarea id="{E(x["id"])}" name="{E(x["id"])}" rows="3" maxlength="1000"{" required" if x["required"] else ""}>{E(q.get(x["id"], ""))}</textarea>'
        for x in t["questions"])
    return (f'<form class="card" method="post"><p><b>{E(when)}</b> <span class="muted">({E(tz)}, {E(length)} minutes)</span>'
            f' <a href="{E(_q(len=length, tz=tz))}">Change</a></p>'
            + (f'<p class="err">{E(error)}</p>' if error else "")
            + f'<input type="hidden" name="slot" value="{E(slot)}"><input type="hidden" name="len" value="{E(length)}">'
            f'<input type="hidden" name="tz" value="{E(tz)}"><label class="hp">Leave empty <input name="website" tabindex="-1" autocomplete="off"></label>'
            f'<label for="name">Your name</label><input id="name" name="name" required maxlength="100" autocomplete="name" value="{E(q.get("name", ""))}">'
            f'<label for="email">Your email</label><input id="email" name="email" type="email" required maxlength="254" autocomplete="email" value="{E(q.get("email", ""))}">'
            f'{fields}<p><button class="go" type="submit">{"Ask to book" if t["confirm"] else "Book"}</button></p></form>')


def _manage_page(token, b, t, q, now, note="") -> str:
    tz = _zone(q.get("tz"), b.get("tz") or (t or {}).get("tz") or "UTC")
    start = _parse_iso(b["start"])
    state = {"confirmed": "Booked", "pending": "Asked: the host confirms it", "declined": "The host said no",
             "cancelled": "Cancelled"}.get(b["status"], b["status"])
    loc = (t or {}).get("location", "")
    loc_html = ""
    if loc and b["status"] in ACTIVE:
        loc_html = (f'<p>Where: <a href="{E(loc)}" rel="noopener noreferrer">{E(loc)}</a></p>' if re.match(r"^https://", loc)
                    else f'<p>Where: {E(loc)}</p>')
    out = (f'<h1>{E(state)}</h1><div class="card"><p><b>{E(b["title"])}</b></p><p>{E(_when(start, tz))} '
           f'<span class="muted">({E(tz)}, {E(b["length"])} minutes)</span></p>{loc_html}'
           f'<p class="muted">For {E(b["name"])} &lt;{E(b["email"])}&gt;</p></div>')
    if note:
        out += f'<p class="err">{E(note)}</p>'
    if b["status"] in ACTIVE:
        out += (f'<p class="card"><b>Keep this page\'s address.</b> No email is sent: this link is how you cancel or move '
                f'the booking.</p><p class="row"><a class="btn" href="{E(_q(ics=b["secret"]))}">Add to my calendar</a></p>'
                f'<form class="card" method="post"><input type="hidden" name="manage" value="{E(b["secret"])}">'
                f'<input type="hidden" name="op" value="cancel"><button type="submit">Cancel the booking</button></form>')
        if t and t.get("on") and _parse_iso(b["start"]) > now:
            data = _load()
            b_status, b["status"] = b["status"], "moving"
            for x in data["bookings"]:
                if x.get("id") == b["id"]:
                    x["status"] = "moving"
            slots = [s for s in free_slots(t, data, b["length"], None, 7, now) if _iso(s) != b["start"]][:24]
            b["status"] = b_status
            if slots:
                out += ('<div class="card"><p><b>Move it to</b></p><div class="slots">' + "".join(
                    f'<form method="post" style="display:inline"><input type="hidden" name="manage" value="{E(b["secret"])}">'
                    f'<input type="hidden" name="op" value="move"><input type="hidden" name="slot" value="{E(_iso(s))}">'
                    f'<button type="submit">{E(_when(s, tz))}</button></form>' for s in slots) + "</div></div>")
    return _page(state, out)


def public_post(token: str, raw: bytes, now: datetime | None = None) -> tuple[int, str, dict]:
    headers = {"Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp()}
    if len(raw) > 16384:
        return 413, _page("Too large", "<h1>That was too much to send</h1>"), headers
    form = {k: v[0] for k, v in parse_qs(raw.decode("utf-8", errors="replace"), keep_blank_values=True).items()}
    if form.get("manage"):
        try:
            b = manage(form["manage"], form.get("op"), form, now)
        except BookingError as e:
            data = _load()
            b = _booking_by_secret(data, form["manage"])
            if not b:
                return 404, _page("Not found", "<h1>That booking link isn't valid</h1>"), headers
            t = next((x for x in data["types"] if x.get("id") == b["type_id"]), None)
            return 400, _manage_page(token, b, t, form, now or _now(), str(e)), headers
        return _see(b, form)
    try:
        b = book(token, form, now)
    except BookingError as e:
        data = _load()
        t = _type_by_token(data, token)
        if not t:
            return 404, _page("Not open", "<h1>This booking link isn't open</h1>"), headers
        length = _int(form.get("len"), 0, 480, t["lengths"][0])
        tz = _zone(form.get("tz"), t["tz"])
        return 400, _page(t["title"], f'<h1>{E(t["title"])}</h1>' + _form(t, form, length if length in t["lengths"] else t["lengths"][0], tz, str(e))), headers
    return _see(b, form)


def _see(b: dict, form: dict) -> tuple[int, str, dict]:
    """After a change, go to the booker's own link (so a reload never books twice, and the address is the one to keep)."""
    where = _q(manage=b["secret"], tz=_zone(form.get("tz"), b.get("tz") or ""))
    return 303, _page("Booked", f'<p><a href="{E(where)}">Your booking</a></p>'), {
        "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp(), "Location": where}


# --- The owner's route -------------------------------------------------------------------------------------------

def _public_type(t: dict) -> dict:
    return dict(t)


def _owner_booking(b: dict) -> dict:
    return {k: v for k, v in b.items() if k != "secret"}


def state(now: datetime | None = None) -> dict:
    now = now or _now()
    data = _load()
    soon = sorted((b for b in data["bookings"] if _parse_iso(b["end"]) > now - timedelta(days=1)), key=lambda b: b["start"])
    past = sorted((b for b in data["bookings"] if _parse_iso(b["end"]) <= now - timedelta(days=1)), key=lambda b: b["start"], reverse=True)
    return {"types": [_public_type(t) for t in data["types"]], "upcoming": [_owner_booking(b) for b in soon[:200]],
            "past": [_owner_booking(b) for b in past[:50]], "zones": sorted(_zones())}


def handle(body, now: datetime | None = None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    try:
        if op == "state":
            return state(now), 200
        if op in ("new_type", "save_type", "delete_type", "new_link"):
            with _lock:
                data = _load()
                if op == "new_type":
                    if len(data["types"]) >= MAX_TYPES:
                        raise BookingError("That's the most event types one World keeps")
                    t = clean_type({"title": "A 30 minute call", "tz": body.get("tz"), **(body.get("type") or {})})
                    t.update({"id": "evt-" + uuid.uuid4().hex[:10], "token": secrets.token_urlsafe(18), "created": int(time.time())})
                    data["types"].append(t)
                else:
                    t = next((x for x in data["types"] if x.get("id") == body.get("id")), None)
                    if not t:
                        raise BookingError("That event type isn't here")
                    if op == "save_type":
                        t.update(clean_type(body.get("type") or {}, t))
                    elif op == "new_link":
                        t["token"] = secrets.token_urlsafe(18)       # the old link stops working at once
                    else:
                        data["types"] = [x for x in data["types"] if x is not t]
                _save(data)
            return ({"ok": True} if op == "delete_type" else {"ok": True, "type": _public_type(t)}), 200
        if op == "set_booking":
            want = body.get("status")
            if want not in ("confirmed", "declined", "cancelled"):
                raise BookingError("Choose confirmed, declined or cancelled")
            with _lock:
                data = _load()
                b = next((x for x in data["bookings"] if x.get("id") == body.get("id")), None)
                if not b:
                    raise BookingError("That booking isn't here")
                if want == "confirmed" and b["status"] != "pending":
                    raise BookingError("Only a booking that waits for you can be confirmed")
                if want != "confirmed" and b["status"] not in ACTIVE:
                    raise BookingError("That booking is closed already")
                b["status"] = want
                if want == "cancelled":
                    b["cancelled_by"] = "host"
                _save(data)
            return {"ok": True, "booking": _owner_booking(b)}, 200
        if op == "preview":
            data = _load()
            t = next((x for x in data["types"] if x.get("id") == body.get("id")), None)
            if not t:
                raise BookingError("That event type isn't here")
            return {"slots": [_iso(s) for s in free_slots(t, data, t["lengths"][0], None, 7, now)][:60]}, 200
    except BookingError as e:
        return {"error": str(e)}, 400
    return {"error": "Unknown op"}, 400
