"""Chatwoot Help Desk & Omnichannel Workspace (Chatwoot · assimilated, local-first + Hermes AI).

POST /api/world/chatwoot { op: ... }

Local-first persistent help desk storing conversations, contacts, messages, private notes with @mentions,
labels, saved replies, custom attributes, saved views, business hours (with ZoneInfo open/closed evaluation),
automation rules, inboxes & Website SDK snippets, KPI reports, and Hermes AI reply drafting / summarization
in <STATE_DIR>/assimilis-chatwoot.json (or ASSIMILIS_CHATWOOT_DIR).

Zero proprietary enterprise/ code is used or required.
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
from typing import Any, Iterator
from zoneinfo import ZoneInfo

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
DAY_NAMES = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
STATUSES = ("open", "resolved", "pending", "snoozed")
PRIORITIES = ("none", "low", "medium", "high", "urgent")
LABEL_RE = re.compile(r"^[a-z0-9][a-z0-9 _-]{0,31}$")
SHORT_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
CLOCK_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$|^24:00$")
MENTION_RE = re.compile(r"@([a-z0-9][a-z0-9_.-]{0,31})", re.I)

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_chatwoot_root", default=None)


class ChatwootError(Exception):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope Chatwoot state to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_file() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx) / "assimilis-chatwoot.json"
    override = os.environ.get("ASSIMILIS_CHATWOOT_DIR")
    if override:
        return Path(override) / "assimilis-chatwoot.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-chatwoot.json"


def _now() -> float:
    return time.time()


def _hhmm(clock: str) -> int:
    h, m = clock.split(":")
    return int(h) * 60 + int(m)


def _median(vals: list[float]) -> int | None:
    if not vals:
        return None
    s = sorted(vals)
    mid = len(s) // 2
    if len(s) % 2:
        return int(round(s[mid]))
    return int(round((s[mid - 1] + s[mid]) / 2))


def evaluate_business_hours(hours: dict[str, Any], at_ts: float | None = None) -> tuple[bool, str | None]:
    """Return (is_open_now, next_opens_text) for Chatwoot business hours."""
    if not isinstance(hours, dict) or not hours.get("on"):
        return True, None
    tz_name = str(hours.get("tz") or "UTC").strip() or "UTC"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = timezone.utc
    dt = datetime.fromtimestamp(at_ts if at_ts is not None else _now(), tz=tz)
    days_map = hours.get("days") if isinstance(hours.get("days"), dict) else {}
    cur_day = DAYS[dt.weekday()]
    cur_min = dt.hour * 60 + dt.minute
    for span in days_map.get(cur_day, []) or []:
        if isinstance(span, (list, tuple)) and len(span) == 2:
            if _hhmm(span[0]) <= cur_min < _hhmm(span[1]):
                return True, None
    # Find next opening span within the next 7 days
    for offset in range(8):
        cand = dt + timedelta(days=offset)
        day_key = DAYS[cand.weekday()]
        spans = sorted(days_map.get(day_key, []) or [], key=lambda s: _hhmm(s[0]))
        for span in spans:
            if not (isinstance(span, (list, tuple)) and len(span) == 2):
                continue
            start_min = _hhmm(span[0])
            if offset == 0 and start_min <= cur_min:
                continue
            label = DAY_NAMES[cand.weekday()] if offset > 0 else "Today"
            return False, f"{label} {span[0]}"
    return False, None


def _default_data() -> dict[str, Any]:
    now = _now()
    return {
        "agents": [
            {"id": "owner", "name": "Owner", "email": "owner@assimilis.local", "role": "administrator", "availability_status": "online", "type": "User"},
            {"id": "hermes", "name": "Hermes AI", "email": "hermes@assimilis.local", "role": "agent", "availability_status": "online", "type": "AgentBot"},
            {"id": "support", "name": "Support Desk", "email": "desk@assimilis.local", "role": "agent", "availability_status": "busy", "type": "User"},
        ],
        "inboxes": [
            {"id": "inb-web", "name": "Website Live Chat", "channel": "webchat", "channel_type": "Channel::WebWidget", "website_token": "cw-web-" + uuid.uuid4().hex[:12], "widget_color": "#2781F6", "greeting": "Hi there! How can we help today?"},
            {"id": "inb-wa", "name": "WhatsApp Support", "channel": "whatsapp", "channel_type": "Channel::Whatsapp", "greeting": "WhatsApp business desk"},
            {"id": "inb-email", "name": "Support Email", "channel": "email", "channel_type": "Channel::Email", "greeting": "support@assimilis.local"},
        ],
        "settings": {
            "labels": [
                {"name": "billing", "colour": "#e2a336"},
                {"name": "vip", "colour": "#6e56cf"},
                {"name": "bug", "colour": "#e54666"},
                {"name": "onboarding", "colour": "#12a594"},
            ],
            "canned": [
                {"short": "welcome", "text": "Hi {name}, thanks for reaching out! How can I help you get set up today?"},
                {"short": "refund-policy", "text": "Hi {name}, I have escalated your refund request to Billing and we will process it within 1-2 business days."},
                {"short": "hours", "text": "Hi {name}, our team is available Mon-Fri 09:00-17:00 UTC and Hermes AI can assist 24/7."},
            ],
            "attributes": [
                {"key": "plan", "label": "Plan", "type": "list", "options": ["starter", "pro", "enterprise"]},
                {"key": "order_id", "label": "Order #", "type": "text"},
                {"key": "mrr", "label": "Monthly Value", "type": "number"},
            ],
            "hours": {
                "on": True,
                "tz": "UTC",
                "days": {
                    "mon": [["09:00", "17:00"]],
                    "tue": [["09:00", "17:00"]],
                    "wed": [["09:00", "17:00"]],
                    "thu": [["09:00", "17:00"]],
                    "fri": [["09:00", "17:00"]],
                    "sat": [],
                    "sun": [],
                },
                "away": "Thanks for writing, {name}. We are closed right now and reopen {opens}. Reference: {ref}.",
            },
            "rules": [
                {
                    "id": "rule-billing",
                    "name": "Tag billing & refund inquiries",
                    "on": True,
                    "when": {"channels": [], "words": ["refund", "invoice", "billing", "charge"]},
                    "then": {"labels": ["billing"], "notify": ["owner"], "note": "Auto-tagged billing inquiry by rule."},
                },
            ],
        },
        "contacts": [
            {
                "id": "cnt-101",
                "name": "Maya Lin",
                "email": "maya@northstar.io",
                "phone_number": "+14155550132",
                "company_name": "Northstar Labs",
                "city": "San Francisco",
                "country_code": "US",
                "custom_attributes": {"plan": "pro", "order_id": "ORD-4821", "mrr": 149},
            },
            {
                "id": "cnt-102",
                "name": "Daniel Okafor",
                "email": "daniel@kestrel.co.uk",
                "phone_number": "+442079460192",
                "company_name": "Kestrel Studio",
                "city": "London",
                "country_code": "GB",
                "custom_attributes": {"plan": "starter", "order_id": "ORD-4790", "mrr": 49},
            },
        ],
        "conversations": [
            {
                "id": 1001,
                "display_id": 1001,
                "inbox_id": "inb-web",
                "channel": "webchat",
                "contact_id": "cnt-101",
                "status": "open",
                "priority": "high",
                "assignee_id": "owner",
                "labels": ["billing", "vip"],
                "unread_count": 1,
                "custom_attributes": {"order_id": "ORD-4821"},
                "created_at": now - 5400,
                "updated_at": now - 180,
                "first_reply_at": now - 5100,
                "resolved_at": None,
                "messages": [
                    {"id": "msg-1", "content": "Hi team, can we get an updated VAT invoice for order ORD-4821 on our Pro workspace?", "message_type": 0, "sender_type": "contact", "sender_name": "Maya Lin", "private": False, "created_at": now - 5400},
                    {"id": "msg-2", "content": "@owner Customer is on Pro ($149/mo) — double check Stripe receipt #8821 before sending.", "message_type": 1, "sender_type": "agent", "sender_id": "hermes", "sender_name": "Hermes AI", "private": True, "mentions": ["owner"], "created_at": now - 5250},
                    {"id": "msg-3", "content": "Hi Maya! Checking invoice #8821 for ORD-4821 right now.", "message_type": 1, "sender_type": "agent", "sender_id": "owner", "sender_name": "Owner", "private": False, "created_at": now - 5100},
                    {"id": "msg-4", "content": "Thank you! Could you include our EU VAT ID DE998124451 on the PDF?", "message_type": 0, "sender_type": "contact", "sender_name": "Maya Lin", "private": False, "created_at": now - 180},
                ],
            },
            {
                "id": 1002,
                "display_id": 1002,
                "inbox_id": "inb-wa",
                "channel": "whatsapp",
                "contact_id": "cnt-102",
                "status": "pending",
                "priority": "medium",
                "assignee_id": "hermes",
                "labels": ["onboarding"],
                "unread_count": 0,
                "custom_attributes": {"order_id": "ORD-4790"},
                "created_at": now - 18000,
                "updated_at": now - 7200,
                "first_reply_at": now - 17850,
                "resolved_at": None,
                "messages": [
                    {"id": "msg-5", "content": "Where do I paste the Chatwoot website widget snippet for our React storefront?", "message_type": 0, "sender_type": "contact", "sender_name": "Daniel Okafor", "private": False, "created_at": now - 18000},
                    {"id": "msg-6", "content": "Hi Daniel! You can copy the script from Inboxes & Website SDK and paste it before the closing </body> tag.", "message_type": 1, "sender_type": "ai", "sender_id": "hermes", "sender_name": "Hermes AI", "private": False, "created_at": now - 17850},
                ],
            },
        ],
        "views": [
            {"id": "view-vip", "name": "VIP Open", "filter": {"status": "open", "label": "vip"}},
            {"id": "view-billing", "name": "Billing Queue", "filter": {"status": "all", "label": "billing"}},
        ],
        "mentions": [
            {"id": "mnt-1", "conv_id": 1001, "message_id": "msg-2", "user_id": "owner", "author": "Hermes AI", "snippet": "@owner Customer is on Pro ($149/mo) — double check Stripe receipt #8821 before sending.", "created_at": now - 5250, "read_at": None},
        ],
        "next_conv_id": 1003,
    }


def _read() -> dict[str, Any]:
    path = _state_file()
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and isinstance(raw.get("conversations"), list) and isinstance(raw.get("settings"), dict):
            return raw
    except (OSError, ValueError):
        pass
    data = _default_data()
    _write(data)
    return data


def _write(data: dict[str, Any]) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, f)


def _find_contact(data: dict[str, Any], contact_id: str) -> dict[str, Any] | None:
    return next((c for c in data.get("contacts", []) if c.get("id") == contact_id), None)


def _find_conv(data: dict[str, Any], conv_id: Any) -> dict[str, Any] | None:
    try:
        cid = int(conv_id)
    except (TypeError, ValueError):
        return None
    return next((c for c in data.get("conversations", []) if int(c.get("id", -1)) == cid), None)


def _enrich_conv(data: dict[str, Any], conv: dict[str, Any]) -> dict[str, Any]:
    contact = _find_contact(data, conv.get("contact_id", "")) or {"id": conv.get("contact_id", ""), "name": "Visitor", "email": ""}
    msgs = conv.get("messages") or []
    last_msg = msgs[-1] if msgs else None
    out = dict(conv)
    out["contact"] = contact
    out["last_message"] = last_msg
    out["messages_count"] = len(msgs)
    return out


def _apply_rules(data: dict[str, Any], conv: dict[str, Any], text: str, is_first: bool, is_open: bool) -> list[str]:
    notes_added: list[str] = []
    low = text.lower()
    channel = str(conv.get("channel") or "webchat").lower()
    for rule in data.get("settings", {}).get("rules", []):
        if not rule.get("on"):
            continue
        when = rule.get("when") or {}
        if when.get("first") and not is_first:
            continue
        if when.get("closed") and is_open:
            continue
        chans = [str(c).lower() for c in (when.get("channels") or []) if str(c).strip()]
        if chans and channel not in chans:
            continue
        words = [str(w).lower() for w in (when.get("words") or []) if str(w).strip()]
        if words and not any(w in low for w in words):
            continue
        then = rule.get("then") or {}
        for lbl in then.get("labels") or []:
            if lbl and lbl not in conv.setdefault("labels", []):
                conv["labels"].append(lbl)
        if isinstance(then.get("attrs"), dict):
            conv.setdefault("custom_attributes", {}).update(then["attrs"])
        note_parts: list[str] = []
        notify = [str(u).strip() for u in (then.get("notify") or []) if str(u).strip()]
        if notify:
            note_parts.append(" ".join("@" + u for u in notify))
        if then.get("note"):
            note_parts.append(str(then["note"]).strip())
        if note_parts:
            notes_added.append(" ".join(note_parts))
    return notes_added


def _snapshot(data: dict[str, Any]) -> dict[str, Any]:
    is_open, opens = evaluate_business_hours(data.get("settings", {}).get("hours", {}))
    convs = sorted((_enrich_conv(data, c) for c in data.get("conversations", [])), key=lambda x: x.get("updated_at", 0), reverse=True)
    counts = {
        "all": len(convs),
        "open": sum(1 for c in convs if c.get("status") == "open"),
        "pending": sum(1 for c in convs if c.get("status") == "pending"),
        "resolved": sum(1 for c in convs if c.get("status") == "resolved"),
        "snoozed": sum(1 for c in convs if c.get("status") == "snoozed"),
        "unassigned": sum(1 for c in convs if not c.get("assignee_id") and c.get("status") != "resolved"),
        "unread_mentions": sum(1 for m in data.get("mentions", []) if not m.get("read_at")),
    }
    return {
        "ok": True,
        "owner": True,
        "open": is_open,
        "opens": opens,
        "settings": data["settings"],
        "agents": data.get("agents", []),
        "inboxes": data.get("inboxes", []),
        "contacts": data.get("contacts", []),
        "conversations": convs,
        "views": data.get("views", []),
        "mentions": sorted(data.get("mentions", []), key=lambda m: m.get("created_at", 0), reverse=True),
        "counts": counts,
    }


def _validate_labels(val: Any) -> list[dict[str, str]]:
    if not isinstance(val, list):
        raise ChatwootError("Labels must be a list")
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in val[:50]:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip().lower()
        if not name:
            continue
        if not LABEL_RE.match(name):
            raise ChatwootError(f"Invalid label name: {name}")
        if name in seen:
            raise ChatwootError(f"Duplicate label: {name}")
        seen.add(name)
        colour = str(item.get("colour") or item.get("color") or "#2781F6").strip()
        out.append({"name": name, "colour": colour})
    return out


def _validate_canned(val: Any) -> list[dict[str, str]]:
    if not isinstance(val, list):
        raise ChatwootError("Saved replies must be a list")
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in val[:60]:
        if not isinstance(item, dict):
            continue
        short = str(item.get("short") or "").strip().lower()
        text = str(item.get("text") or "").strip()
        if not short and not text:
            continue
        if not SHORT_RE.match(short):
            raise ChatwootError(f"Short code '{short}' must use lowercase letters, numbers, - or _")
        if short in seen:
            raise ChatwootError(f"Duplicate saved reply code: {short}")
        if not text:
            raise ChatwootError(f"Saved reply '{short}' needs message text")
        seen.add(short)
        out.append({"short": short, "text": text[:1000]})
    return out


def _validate_attributes(val: Any) -> list[dict[str, Any]]:
    if not isinstance(val, list):
        raise ChatwootError("Attributes must be a list")
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in val[:30]:
        if not isinstance(item, dict):
            continue
        label = str(item.get("label") or "").strip()[:40]
        if not label:
            continue
        key = str(item.get("key") or "").strip().lower()
        if not KEY_RE.match(key):
            raise ChatwootError(f"Attribute key '{key}' must start with a letter and use lowercase letters, digits or _")
        if key in seen:
            raise ChatwootError(f"Duplicate attribute key: {key}")
        seen.add(key)
        atype = str(item.get("type") or "text").strip().lower()
        if atype not in ("text", "number", "date", "list", "checkbox"):
            raise ChatwootError(f"Unsupported attribute type: {atype}")
        entry: dict[str, Any] = {"key": key, "label": label, "type": atype}
        if atype == "list":
            opts = [str(x).strip() for x in (item.get("options") or []) if str(x).strip()]
            if not opts:
                raise ChatwootError(f"List attribute '{label}' requires at least one option")
            entry["options"] = opts[:30]
        out.append(entry)
    return out


def _validate_hours(val: Any) -> dict[str, Any]:
    if not isinstance(val, dict):
        raise ChatwootError("Hours must be an object")
    tz = str(val.get("tz") or "UTC").strip() or "UTC"
    try:
        ZoneInfo(tz)
    except Exception:
        raise ChatwootError(f"Unknown time zone: {tz}")
    raw_days = val.get("days") if isinstance(val.get("days"), dict) else {}
    days: dict[str, list[list[str]]] = {}
    for d in DAYS:
        spans = raw_days.get(d) or []
        clean_spans: list[list[str]] = []
        for s in spans:
            if not isinstance(s, (list, tuple)) or len(s) != 2:
                raise ChatwootError(f"Invalid time span on {d}")
            a, b = str(s[0]).strip(), str(s[1]).strip()
            if not CLOCK_RE.match(a) or not CLOCK_RE.match(b) or _hhmm(a) >= _hhmm(b):
                raise ChatwootError(f"Invalid hours {a}-{b} on {d}")
            clean_spans.append([a, b])
        days[d] = clean_spans
    return {"on": bool(val.get("on")), "tz": tz, "days": days, "away": str(val.get("away") or "")[:1000]}


def _validate_rules(val: Any) -> list[dict[str, Any]]:
    if not isinstance(val, list):
        raise ChatwootError("Rules must be a list")
    out: list[dict[str, Any]] = []
    for item in val[:20]:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()[:60]
        if not name:
            continue
        when = item.get("when") if isinstance(item.get("when"), dict) else {}
        then = item.get("then") if isinstance(item.get("then"), dict) else {}
        clean_then: dict[str, Any] = {}
        if then.get("labels"):
            clean_then["labels"] = [str(x).strip().lower() for x in then["labels"] if str(x).strip()]
        if then.get("notify"):
            clean_then["notify"] = [str(x).strip() for x in then["notify"] if str(x).strip()]
        if then.get("note") and str(then["note"]).strip():
            clean_then["note"] = str(then["note"]).strip()[:300]
        if isinstance(then.get("attrs"), dict) and then["attrs"]:
            clean_then["attrs"] = dict(then["attrs"])
        if not clean_then:
            raise ChatwootError(f"Rule '{name}' has no action")
        out.append({
            "id": str(item.get("id") or ("rule-" + uuid.uuid4().hex[:8])),
            "name": name,
            "on": bool(item.get("on", True)),
            "when": {
                "channels": [str(x).strip().lower() for x in (when.get("channels") or []) if str(x).strip()],
                "words": [str(x).strip() for x in (when.get("words") or []) if str(x).strip()],
                **({"first": True} if when.get("first") else {}),
                **({"closed": True} if when.get("closed") else {}),
            },
            "then": clean_then,
        })
    return out


def compute_report(data: dict[str, Any], days: int = 7) -> dict[str, Any]:
    if days not in (7, 30, 90):
        days = 7
    now = _now()
    cutoff = now - days * 86400
    convs = [c for c in data.get("conversations", []) if c.get("updated_at", 0) >= cutoff or c.get("created_at", 0) >= cutoff]
    tz = str(data.get("settings", {}).get("hours", {}).get("tz") or "UTC")
    msgs_in = 0
    ai_replies = 0
    person_replies = 0
    holding = 0
    frts: list[float] = []
    ress: list[float] = []
    by_label: dict[str, int] = {}
    by_channel: dict[str, int] = {}
    by_day: dict[str, dict[str, Any]] = {}
    by_agent_map: dict[str, dict[str, Any]] = {}

    for c in convs:
        ch = c.get("channel") or "webchat"
        by_channel[ch] = by_channel.get(ch, 0) + 1
        for lbl in c.get("labels") or []:
            by_label[lbl] = by_label.get(lbl, 0) + 1
        if c.get("first_reply_at") and c.get("created_at"):
            frts.append(max(0.0, float(c["first_reply_at"]) - float(c["created_at"])))
        if c.get("resolved_at") and c.get("created_at"):
            ress.append(max(0.0, float(c["resolved_at"]) - float(c["created_at"])))
        aid = str(c.get("assignee_id") or "")
        ag = by_agent_map.setdefault(aid, {"id": aid, "resolved": 0, "_frts": []})
        if c.get("status") == "resolved":
            ag["resolved"] += 1
        if c.get("first_reply_at") and c.get("created_at"):
            ag["_frts"].append(max(0.0, float(c["first_reply_at"]) - float(c["created_at"])))

        day_key = datetime.fromtimestamp(c.get("created_at", now), tz=timezone.utc).strftime("%Y-%m-%d")
        day_entry = by_day.setdefault(day_key, {"day": day_key, "messages": 0, "new": 0})
        if c.get("created_at", 0) >= cutoff:
            day_entry["new"] += 1
        for m in c.get("messages") or []:
            if m.get("created_at", 0) < cutoff or m.get("private") or m.get("message_type") == 2:
                continue
            dk = datetime.fromtimestamp(m.get("created_at", now), tz=timezone.utc).strftime("%Y-%m-%d")
            de = by_day.setdefault(dk, {"day": dk, "messages": 0, "new": 0})
            if m.get("message_type") == 0:
                msgs_in += 1
                de["messages"] += 1
            elif m.get("message_type") == 1:
                if m.get("sender_type") == "ai" or m.get("sender_id") == "hermes":
                    ai_replies += 1
                elif m.get("holding"):
                    holding += 1
                else:
                    person_replies += 1

    by_agent = [
        {"id": k, "resolved": v["resolved"], "median_first_response_s": _median(v["_frts"])}
        for k, v in by_agent_map.items()
    ]
    open_cnt = sum(1 for c in convs if c.get("status") in ("open", "pending"))
    res_cnt = sum(1 for c in convs if c.get("status") == "resolved")
    unassigned_cnt = sum(1 for c in convs if not c.get("assignee_id") and c.get("status") != "resolved")
    return {
        "days": days,
        "timezone": tz,
        "conversations": len(convs),
        "conversations_count": len(convs),
        "open_count": open_cnt,
        "resolved_count": res_cnt,
        "unassigned_count": unassigned_cnt,
        "new": sum(1 for c in convs if c.get("created_at", 0) >= cutoff),
        "messages_in": msgs_in,
        "replies": {"ai": ai_replies, "person": person_replies, "holding": holding},
        "handoffs": {
            "opened": open_cnt,
            "resolved": res_cnt,
            "waiting_now": sum(1 for c in convs if c.get("status") == "open" and c.get("unread_count", 0) > 0),
        },
        "first_response": {"median_s": _median(frts)},
        "resolution": {"median_s": _median(ress)},
        "by_agent": by_agent,
        "by_label": [{"label": k, "conversations": v} for k, v in sorted(by_label.items(), key=lambda x: -x[1])],
        "by_channel": [{"channel": k, "conversations": v} for k, v in sorted(by_channel.items(), key=lambda x: -x[1])],
        "by_day": [by_day[k] for k in sorted(by_day)],
    }


def _record_rule_notes(data: dict[str, Any], conv: dict[str, Any], notes: list[str], now: float) -> None:
    for note_text in notes:
        mid = "msg-" + uuid.uuid4().hex[:10]
        mentions = [m.lower() for m in MENTION_RE.findall(note_text)]
        conv.setdefault("messages", []).append({
            "id": mid,
            "content": note_text,
            "message_type": 1,
            "sender_type": "agent",
            "sender_id": "rules",
            "sender_name": "Automation Rule",
            "private": True,
            "mentions": mentions,
            "created_at": now,
        })
        for uid in mentions:
            data.setdefault("mentions", []).append({
                "id": "mnt-" + uuid.uuid4().hex[:8],
                "conv_id": conv["id"],
                "message_id": mid,
                "user_id": uid,
                "author": "Automation Rule",
                "snippet": note_text[:160],
                "created_at": now,
                "read_at": None,
            })


def handle(body: Any, llm=None) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "state").strip()
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "chatwoot"})
    try:
        with _lock:
            data = _read()
            now = _now()

            if op == "state":
                return _snapshot(data), 200

            if op == "report":
                days = int(body.get("days") or 7)
                return {"ok": True, "report": compute_report(data, days)}, 200

            if op == "conv_get":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                return {"ok": True, "conversation": _enrich_conv(data, conv)}, 200

            if op in ("conv_create", "simulate_customer"):
                text = str(body.get("message") or body.get("content") or "").strip()
                if not text:
                    raise ChatwootError("Customer message cannot be empty")
                conv = _find_conv(data, body.get("conv_id") or body.get("id")) if op == "simulate_customer" and (body.get("conv_id") or body.get("id")) else None
                is_first = False
                if conv is None:
                    is_first = True
                    name = str(body.get("name") or body.get("contact_name") or "New Customer").strip()[:80]
                    email = str(body.get("email") or "").strip()[:120]
                    phone = str(body.get("phone") or body.get("phone_number") or "").strip()[:40]
                    norm_phone = re.sub(r"[^0-9+]", "", phone)
                    channel = str(body.get("channel") or "webchat").strip().lower()[:24]
                    contact = None
                    if email:
                        contact = next((c for c in data["contacts"] if str(c.get("email") or "").lower() == email.lower()), None)
                    if not contact and norm_phone:
                        contact = next(
                            (c for c in data["contacts"] if re.sub(r"[^0-9+]", "", str(c.get("phone_number") or "")) == norm_phone),
                            None,
                        )
                    if not contact and name and name.lower() not in ("new customer", "customer", "guest", "visitor") and not email and not norm_phone:
                        contact = next((c for c in data["contacts"] if str(c.get("name") or "").lower() == name.lower()), None)
                    if not contact:
                        contact = {
                            "id": "cnt-" + uuid.uuid4().hex[:8],
                            "name": name,
                            "email": email,
                            "phone_number": phone,
                            "company_name": str(body.get("company") or "").strip()[:80],
                            "city": "",
                            "country_code": "",
                            "custom_attributes": {},
                        }
                        data["contacts"].append(contact)
                    cid = int(data.get("next_conv_id", 1003))
                    data["next_conv_id"] = cid + 1
                    conv = {
                        "id": cid,
                        "display_id": cid,
                        "inbox_id": str(body.get("inbox_id") or "inb-web"),
                        "channel": channel,
                        "contact_id": contact["id"],
                        "status": "open",
                        "priority": str(body.get("priority") or "none") if body.get("priority") in PRIORITIES else "none",
                        "assignee_id": str(body.get("assignee_id") or ""),
                        "labels": [],
                        "unread_count": 0,
                        "custom_attributes": {},
                        "created_at": now,
                        "updated_at": now,
                        "first_reply_at": None,
                        "resolved_at": None,
                        "messages": [],
                    }
                    data["conversations"].append(conv)
                else:
                    contact = _find_contact(data, conv["contact_id"]) or {"name": "Customer"}
                conv.setdefault("messages", []).append({
                    "id": "msg-" + uuid.uuid4().hex[:10],
                    "content": text[:4000],
                    "message_type": 0,
                    "sender_type": "contact",
                    "sender_name": contact.get("name") or "Customer",
                    "private": False,
                    "created_at": now,
                })
                conv["unread_count"] = int(conv.get("unread_count", 0)) + 1
                if conv.get("status") == "resolved":
                    conv["status"] = "open"
                    conv["resolved_at"] = None
                conv["updated_at"] = now
                is_open, opens = evaluate_business_hours(data["settings"].get("hours", {}), now)
                notes = _apply_rules(data, conv, text, is_first, is_open)
                _record_rule_notes(data, conv, notes, now + 0.01)
                if not is_open and data["settings"].get("hours", {}).get("away"):
                    away = str(data["settings"]["hours"]["away"])
                    away = away.replace("{name}", contact.get("name") or "there").replace("{opens}", opens or "soon").replace("{ref}", f"#{conv['id']}")
                    conv["messages"].append({
                        "id": "msg-" + uuid.uuid4().hex[:10],
                        "content": away,
                        "message_type": 1,
                        "sender_type": "ai",
                        "sender_id": "hermes",
                        "sender_name": "Away Responder",
                        "private": False,
                        "holding": True,
                        "created_at": now + 0.02,
                    })
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "conv_reply":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                text = str(body.get("content") or body.get("text") or "").strip()
                if not text:
                    raise ChatwootError("Message cannot be empty")
                is_private = bool(body.get("private"))
                author = str(body.get("author") or "agent").lower()
                contact = _find_contact(data, conv.get("contact_id", "")) or {"name": "there"}
                if not is_private:
                    text = text.replace("{name}", contact.get("name") or "there")
                mid = "msg-" + uuid.uuid4().hex[:10]
                mentions = [m.lower() for m in MENTION_RE.findall(text)] if is_private else []
                conv.setdefault("messages", []).append({
                    "id": mid,
                    "content": text[:4000],
                    "message_type": 1,
                    "sender_type": "ai" if (author == "ai" and not is_private) else "agent",
                    "sender_id": "hermes" if author == "ai" else "owner",
                    "sender_name": "Hermes AI" if author == "ai" else "Owner",
                    "private": is_private,
                    "mentions": mentions,
                    "created_at": now,
                })
                conv["updated_at"] = now
                if not is_private:
                    conv["unread_count"] = 0
                    if not conv.get("first_reply_at"):
                        conv["first_reply_at"] = now
                else:
                    for uid in mentions:
                        data.setdefault("mentions", []).append({
                            "id": "mnt-" + uuid.uuid4().hex[:8],
                            "conv_id": conv["id"],
                            "message_id": mid,
                            "user_id": uid,
                            "author": "Hermes AI" if author == "ai" else "Owner",
                            "snippet": text[:160],
                            "created_at": now,
                            "read_at": None,
                        })
                _write(data)
                out_payload = {**_snapshot(data), "conversation": _enrich_conv(data, conv)}
                dispatch_ch = str(body.get("dispatch_channel") or "").strip().lower()
                if dispatch_ch and not is_private:
                    try:
                        from api import world_messaging
                        to_addr = str(body.get("to") or contact.get("phone_number") or contact.get("email") or contact.get("name") or "")
                        msg_res, _ = world_messaging.handle({
                            "op": "queue_message",
                            "channel": dispatch_ch,
                            "to": to_addr,
                            "customer_name": contact.get("name") or "Customer",
                            "body": text,
                            "conversation_id": conv["id"],
                            "owner_approved": bool(body.get("owner_approved")),
                            "sync_chatwoot": False,
                        })
                        out_payload["dispatched_message"] = msg_res.get("message")
                    except Exception:
                        pass
                from api import real_app_bridge
                if str(conv.get("upstream_id") or "").isdigit() or str(body.get("upstream_conversation_id") or "").isdigit():
                    ucid = int(body.get("upstream_conversation_id") or conv.get("upstream_id"))
                    m = real_app_bridge.mirror_write("chatwoot", "send_reply", {"conversation_id": ucid, "content": text, "private": is_private})
                    if m.get("synced"):
                        out_payload["real_app_sync"] = m
                return out_payload, 200

            if op == "conv_status":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                st = str(body.get("status") or "").lower()
                if st not in STATUSES:
                    raise ChatwootError("Status must be open, resolved, pending or snoozed")
                conv["status"] = st
                conv["resolved_at"] = now if st == "resolved" else None
                conv["updated_at"] = now
                conv.setdefault("messages", []).append({
                    "id": "msg-" + uuid.uuid4().hex[:10],
                    "content": f"Conversation marked {st}",
                    "message_type": 2,
                    "sender_type": "system",
                    "sender_name": "System",
                    "private": False,
                    "created_at": now,
                })
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "conv_assign":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                aid = str(body.get("assignee_id") or "").strip()
                conv["assignee_id"] = aid
                conv["updated_at"] = now
                ag_name = next((a["name"] for a in data.get("agents", []) if a["id"] == aid), aid or "Unassigned")
                conv.setdefault("messages", []).append({
                    "id": "msg-" + uuid.uuid4().hex[:10],
                    "content": f"Assigned to {ag_name}" if aid else "Conversation unassigned",
                    "message_type": 2,
                    "sender_type": "system",
                    "sender_name": "System",
                    "private": False,
                    "created_at": now,
                })
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "conv_priority":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                prio = str(body.get("priority") or "none").lower()
                if prio not in PRIORITIES:
                    raise ChatwootError("Invalid priority")
                conv["priority"] = prio
                conv["updated_at"] = now
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "conv_labels":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                labels = body.get("labels")
                if not isinstance(labels, list):
                    raise ChatwootError("labels must be a list")
                conv["labels"] = [str(x).strip().lower() for x in labels if str(x).strip()][:10]
                conv["updated_at"] = now
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "conv_attr":
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                attrs = body.get("attrs") or body.get("custom_attributes")
                if not isinstance(attrs, dict):
                    raise ChatwootError("attrs must be an object")
                conv.setdefault("custom_attributes", {}).update(attrs)
                contact = _find_contact(data, conv.get("contact_id", ""))
                if contact is not None:
                    contact.setdefault("custom_attributes", {}).update(attrs)
                conv["updated_at"] = now
                _write(data)
                return {**_snapshot(data), "conversation": _enrich_conv(data, conv)}, 200

            if op == "contact_update":
                cid = str(body.get("id") or "").strip()
                contact = _find_contact(data, cid)
                if not contact:
                    raise ChatwootError("Contact not found")
                for field in ("name", "email", "phone_number", "company_name", "city", "country_code"):
                    if field in body and body[field] is not None:
                        contact[field] = str(body[field]).strip()[:120]
                if isinstance(body.get("custom_attributes"), dict):
                    contact.setdefault("custom_attributes", {}).update(body["custom_attributes"])
                _write(data)
                return _snapshot(data), 200

            if op == "save_view":
                name = str(body.get("name") or "").strip()[:48]
                if not name:
                    raise ChatwootError("View name required")
                filt = body.get("filter") if isinstance(body.get("filter"), dict) else {}
                data.setdefault("views", []).append({"id": "view-" + uuid.uuid4().hex[:8], "name": name, "filter": filt})
                _write(data)
                return _snapshot(data), 200

            if op == "delete_view":
                vid = str(body.get("id") or "")
                data["views"] = [v for v in data.get("views", []) if v.get("id") != vid]
                _write(data)
                return _snapshot(data), 200

            if op == "mentions_read":
                for m in data.get("mentions", []):
                    if not m.get("read_at"):
                        m["read_at"] = now
                _write(data)
                return _snapshot(data), 200

            if op == "save_settings":
                part = str(body.get("part") or "")
                val = body.get("value")
                if part == "labels":
                    data["settings"]["labels"] = _validate_labels(val)
                elif part == "canned":
                    data["settings"]["canned"] = _validate_canned(val)
                elif part == "attributes":
                    data["settings"]["attributes"] = _validate_attributes(val)
                elif part == "hours":
                    data["settings"]["hours"] = _validate_hours(val)
                elif part == "rules":
                    data["settings"]["rules"] = _validate_rules(val)
                else:
                    raise ChatwootError("Unknown settings part")
                _write(data)
                return _snapshot(data), 200

            if op == "save_labels":
                data["settings"]["labels"] = _validate_labels(body.get("labels"))
                _write(data)
                return _snapshot(data), 200

            if op == "save_canned":
                data["settings"]["canned"] = _validate_canned(body.get("canned"))
                _write(data)
                return _snapshot(data), 200

            if op == "save_attributes":
                data["settings"]["attributes"] = _validate_attributes(body.get("attributes"))
                _write(data)
                return _snapshot(data), 200

            if op == "save_hours":
                data["settings"]["hours"] = _validate_hours(body.get("hours"))
                _write(data)
                return _snapshot(data), 200

            if op == "save_rules":
                data["settings"]["rules"] = _validate_rules(body.get("rules"))
                _write(data)
                return _snapshot(data), 200

            if op == "save_inbox":
                name = str(body.get("name") or "").strip()[:60]
                ch = str(body.get("channel") or "webchat").strip().lower()
                if not name:
                    raise ChatwootError("Inbox name required")
                iid = str(body.get("id") or ("inb-" + uuid.uuid4().hex[:8]))
                ch_map = {
                    "webchat": "Channel::WebWidget",
                    "whatsapp": "Channel::Whatsapp",
                    "email": "Channel::Email",
                    "telegram": "Channel::Telegram",
                    "api": "Channel::Api",
                    "instagram": "Channel::Instagram",
                }
                entry = {
                    "id": iid,
                    "name": name,
                    "channel": ch,
                    "channel_type": ch_map.get(ch, "Channel::Api"),
                    "website_token": str(body.get("website_token") or ("cw-" + uuid.uuid4().hex[:14])),
                    "widget_color": str(body.get("widget_color") or "#2781F6"),
                    "greeting": str(body.get("greeting") or "Hi there! How can we help?"),
                }
                existing = next((i for i, x in enumerate(data.get("inboxes", [])) if x.get("id") == iid), None)
                if existing is not None:
                    data["inboxes"][existing] = entry
                else:
                    data.setdefault("inboxes", []).append(entry)
                _write(data)
                return _snapshot(data), 200

            if op == "widget_snippet":
                base_url = str(body.get("base_url") or "").strip().rstrip("/") or "https://your-assimilis-server"
                token = str(body.get("website_token") or "").strip()
                if not token:
                    web_inb = next((i for i in data.get("inboxes", []) if i.get("channel") == "webchat"), None)
                    token = (web_inb or {}).get("website_token") or "cw-web-token"
                snippet = (
                    "<script>\n"
                    "  (function(d,t) {\n"
                    f"    var BASE_URL={json.dumps(base_url)};\n"
                    "    var g=d.createElement(t),s=d.getElementsByTagName(t)[0];\n"
                    '    g.src=BASE_URL+"/api/world/chatwoot/sdk.js";\n'
                    "    g.async = true;\n"
                    "    s.parentNode.insertBefore(g,s);\n"
                    "    g.onload=function(){\n"
                    "      window.chatwootSDK.run({\n"
                    f"        websiteToken: {json.dumps(token)},\n"
                    "        baseUrl: BASE_URL\n"
                    "      })\n"
                    "    }\n"
                    '  })(document,"script");\n'
                    "</script>"
                )
                return {"ok": True, "snippet": snippet, "website_token": token, "sdk_path": "/api/world/chatwoot/sdk.js"}, 200

            if op in ("ai_draft", "ai_summarize"):
                conv = _find_conv(data, body.get("id"))
                if not conv:
                    raise ChatwootError("Conversation not found")
                contact = _find_contact(data, conv.get("contact_id", "")) or {"name": "Customer"}
                canned = data["settings"].get("canned", [])
                enriched = _enrich_conv(data, conv)

        # Release lock while running Hermes LLM outside mutex
        msgs_text = "\n".join(
            f"[{'PRIVATE NOTE' if m.get('private') else m.get('sender_name', 'User')}]: {m.get('content', '')}"
            for m in (enriched.get("messages") or [])[-12:]
        )
        cust_name = contact.get("name") or "Customer"
        attrs_json = json.dumps(contact.get("custom_attributes") or {}, ensure_ascii=False)
        last_in = next((m.get("content", "") for m in reversed(enriched.get("messages") or []) if m.get("message_type") == 0), "")

        if op == "ai_draft":
            draft = ""
            used_llm = False
            if callable(llm):
                sys_p = (
                    "You are a concise, helpful customer support specialist inside Chatwoot. "
                    "Write a direct, warm reply ready to send to the customer. Do not wrap in quotes."
                )
                usr_p = (
                    f"Customer: {cust_name} ({contact.get('company_name') or 'no company'})\n"
                    f"Attributes: {attrs_json}\n"
                    f"Labels: {', '.join(enriched.get('labels') or []) or 'none'}\n"
                    f"Saved replies reference: {json.dumps(canned[:6], ensure_ascii=False)}\n\n"
                    f"Conversation transcript:\n{msgs_text}\n\n"
                    "Draft the best next reply:"
                )
                try:
                    resp = (llm(sys_p, usr_p) or "").strip()
                    if resp:
                        draft = resp
                        used_llm = True
                except Exception:
                    draft = ""
            if not draft:
                low = last_in.lower()
                if any(w in low for w in ("invoice", "vat", "refund", "billing", "receipt")):
                    order = (contact.get("custom_attributes") or {}).get("order_id") or f"#{enriched['id']}"
                    draft = (
                        f"Hi {cust_name}, thanks for confirming! I have updated your billing record for {order} "
                        f"and queued your updated VAT invoice to {contact.get('email') or 'your email'}. "
                        "Let me know if you need anything else!"
                    )
                elif any(w in low for w in ("snippet", "widget", "install", "react", "sdk")):
                    draft = (
                        f"Hi {cust_name}! Grab your Website SDK snippet from Settings -> Inboxes & Website SDK, "
                        "paste it before </body> (or load sdk.mjs inside a useEffect), and your live bubble will appear immediately."
                    )
                else:
                    draft = (
                        f"Hi {cust_name}, thanks for the details on conversation #{enriched['id']}. "
                        "I am reviewing your account details now and will follow up with the next steps shortly."
                    )
            return {"ok": True, "draft": draft, "engine": "hermes" if used_llm else "local-template"}, 200

        # op == "ai_summarize"
        summary = ""
        used_llm = False
        if callable(llm):
            sys_p = "Summarize this support thread in 3 short bullet points: Intent, Status/Blocker, Recommended Next Step."
            usr_p = f"Customer: {cust_name} | Labels: {enriched.get('labels')}\n{msgs_text}"
            try:
                resp = (llm(sys_p, usr_p) or "").strip()
                if resp:
                    summary = resp
                    used_llm = True
            except Exception:
                summary = ""
        if not summary:
            summary = (
                f"- Customer: {cust_name} via {enriched.get('channel')} (status: {enriched.get('status')}, priority: {enriched.get('priority')})\n"
                f"- Latest ask: {last_in[:180] or 'No incoming message yet'}\n"
                f"- Suggested action: Reply & verify labels ({', '.join(enriched.get('labels') or ['none'])})"
            )
        return {"ok": True, "summary": summary, "engine": "hermes" if used_llm else "local-summary"}, 200

    except ChatwootError as exc:
        return {"error": str(exc)}, 400
    except ValueError as exc:
        return {"error": str(exc)}, 400
