"""Unified Client Texting & Omnichannel Messaging Engine for Assimilis World.

POST /api/world/messaging {op: ...}

Provides approval-gated (`outside_contact` guardrail) outbound SMS, WhatsApp, Email, and Telegram
client texting & notifications, template personalization, conversation threading with `world_chatwoot`,
batch campaign dispatch, delivery receipts, and audit logging.

Crucial Safety Invariant (`outside_contact` guardrail):
  Without explicit `owner_approved=True`, messages are staged as `pending_approval` and NEVER marked sent.
  Calling `approve_and_send` without `owner_approved=True` returns HTTP 400.

State is stored in <STATE_DIR>/assimilis-messaging.json (overridable via at_root() or ASSIMILIS_MESSAGING_DIR).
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
from pathlib import Path
from typing import Any, Iterator

CHANNELS = ("sms", "whatsapp", "email", "telegram")
STATUSES = ("pending_approval", "sent", "delivered", "rejected", "failed")
MAX_MESSAGES = 5000

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_messaging_root", default=None)


class MessagingError(ValueError):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope messaging state and outbox audit log to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_dir() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx)
    override = os.environ.get("ASSIMILIS_MESSAGING_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _state_file() -> Path:
    return _state_dir() / "assimilis-messaging.json"


def _outbox_dir() -> Path:
    return _state_dir() / "messaging_outbox"


def _default_templates() -> list[dict[str, Any]]:
    return [
        {
            "id": "tpl-order-confirm",
            "name": "Order & Invoice Confirmation",
            "channel": "sms",
            "subject": "Order Confirmation #{order_id}",
            "body": "Hi {customer_name}, thank you for your order #{order_id} ({amount}). Your delivery is scheduled for {delivery_date}.",
        },
        {
            "id": "tpl-payment-reminder",
            "name": "Friendly Invoice Reminder",
            "channel": "whatsapp",
            "subject": "Invoice #{invoice_id} Reminder",
            "body": "Hi {customer_name}, friendly reminder that invoice #{invoice_id} for {amount} is due on {due_date}. Reply here if you need assistance!",
        },
        {
            "id": "tpl-support-update",
            "name": "Support Ticket Resolution",
            "channel": "sms",
            "subject": "Support Update #{ticket_id}",
            "body": "Hi {customer_name}, your support request #{ticket_id} has been resolved: {resolution}. Let us know if we can help with anything else.",
        },
        {
            "id": "tpl-appointment",
            "name": "Booking Reminder",
            "channel": "sms",
            "subject": "Upcoming Appointment Reminder",
            "body": "Hi {customer_name}, reminder of your appointment '{event_title}' on {start_time}. Reply RESCHEDULE if you need a new slot.",
        },
    ]


def _empty() -> dict[str, Any]:
    return {
        "messages": [],
        "templates": _default_templates(),
        "audit_log": [],
    }


def _read() -> dict[str, Any]:
    try:
        raw = json.loads(_state_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    out = _empty()
    if isinstance(raw, dict):
        out["messages"] = [x for x in raw.get("messages", []) if isinstance(x, dict) and x.get("id")]
        if isinstance(raw.get("templates"), list) and raw["templates"]:
            out["templates"] = [x for x in raw["templates"] if isinstance(x, dict) and x.get("id")]
        out["audit_log"] = [x for x in raw.get("audit_log", []) if isinstance(x, dict)][-1000:]
    return out


def _write(db: dict[str, Any]) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _text(raw: Any, most: int, what: str = "", need: bool = False) -> str:
    s = " ".join(str(raw or "").split())[:most]
    if need and not s:
        raise MessagingError(f"Give {what}")
    return s


def _render_template(text: str, variables: dict[str, Any] | None, customer_name: str = "") -> str:
    out = str(text or "")
    vars_map = dict(variables) if isinstance(variables, dict) else {}
    if customer_name and "customer_name" not in vars_map:
        vars_map["customer_name"] = customer_name
    if customer_name and "name" not in vars_map:
        vars_map["name"] = customer_name
    for k, v in vars_map.items():
        out = out.replace("{" + str(k) + "}", str(v))
    return out


def _dispatch_transport(msg: dict[str, Any], now: float) -> dict[str, Any]:
    """Execute verifiable local outbox transport receipt and optional Chatwoot conversation append."""
    delivery_id = _new_id("dlv")
    outbox = _outbox_dir()
    outbox.mkdir(parents=True, exist_ok=True)
    receipt = {
        "delivery_id": delivery_id,
        "message_id": msg["id"],
        "channel": msg["channel"],
        "to": msg["to"],
        "customer_name": msg.get("customer_name", ""),
        "subject": msg.get("subject", ""),
        "body": msg["body"],
        "transport": f"assimilis-{msg['channel']}-outbox",
        "sent_at": now,
        "delivered_at": now,
        "status": "delivered",
    }
    (outbox / f"{delivery_id}.json").write_text(json.dumps(receipt, ensure_ascii=False), encoding="utf-8")

    msg["status"] = "sent"
    msg["delivery_status"] = "delivered"
    msg["delivery_id"] = delivery_id
    msg["sent_at"] = now
    msg["delivered_at"] = now
    msg["updated_at"] = now

    # Sync to linked Chatwoot conversation if conversation_id is provided and sync_chatwoot is not False
    conv_id = msg.get("conversation_id")
    if conv_id and msg.get("sync_chatwoot", True):
        try:
            from api import world_chatwoot
            world_chatwoot.handle({
                "op": "conv_reply",
                "id": conv_id,
                "content": f"[{msg['channel'].upper()} -> {msg['to']}] {msg['body']}",
                "author": "agent",
                "private": False,
            })
        except Exception:
            pass
    return receipt


def _summary(db: dict[str, Any]) -> dict[str, Any]:
    msgs = db["messages"]
    pending = sum(1 for m in msgs if m.get("status") == "pending_approval")
    sent = sum(1 for m in msgs if m.get("status") in ("sent", "delivered"))
    rejected = sum(1 for m in msgs if m.get("status") == "rejected")
    by_channel: dict[str, int] = {ch: 0 for ch in CHANNELS}
    for m in msgs:
        ch = str(m.get("channel") or "sms")
        by_channel[ch] = by_channel.get(ch, 0) + 1
    return {
        "total_messages": len(msgs),
        "pending_approval": pending,
        "sent": sent,
        "rejected": rejected,
        "by_channel": by_channel,
    }


def _snapshot(db: dict[str, Any]) -> dict[str, Any]:
    return {
        "ok": True,
        "messages": db["messages"][-200:],
        "templates": db["templates"],
        "audit_log": db["audit_log"][-100:],
        "summary": _summary(db),
    }


def handle(body: Any) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "state").strip()
    now = time.time()

    try:
        with _lock:
            db = _read()

            if op == "state":
                return _snapshot(db), 200

            if op == "template_save":
                raw = body.get("template") if isinstance(body.get("template"), dict) else body
                tid = _text(raw.get("id"), 60) or _new_id("tpl")
                ch = str(raw.get("channel") or "sms").strip().lower()
                if ch not in CHANNELS:
                    raise MessagingError(f"Unsupported channel: {ch}; use sms, whatsapp, email, or telegram")
                tpl = {
                    "id": tid,
                    "name": _text(raw.get("name"), 120, "template name", need=True),
                    "channel": ch,
                    "subject": _text(raw.get("subject"), 200),
                    "body": _text(raw.get("body"), 2000, "template body", need=True),
                }
                idx = next((i for i, x in enumerate(db["templates"]) if x["id"] == tid), None)
                if idx is None:
                    db["templates"].append(tpl)
                else:
                    db["templates"][idx] = tpl
                _write(db)
                return {"ok": True, "template": tpl, "state": _snapshot(db)}, 200

            if op == "queue_message":
                raw = body.get("message") if isinstance(body.get("message"), dict) else body
                ch = str(raw.get("channel") or "sms").strip().lower()
                if ch not in CHANNELS:
                    raise MessagingError(f"Unsupported channel: {ch}; use sms, whatsapp, email, or telegram")
                to_addr = _text(raw.get("to") or raw.get("recipient") or raw.get("phone") or raw.get("email"), 160, "recipient address (to)", need=True)
                cust_name = _text(raw.get("customer_name") or raw.get("name") or "", 120)

                tpl_id = _text(raw.get("template_id"), 60)
                tpl_obj = next((t for t in db["templates"] if t["id"] == tpl_id), None) if tpl_id else None
                raw_body = raw.get("body") or raw.get("text") or (tpl_obj["body"] if tpl_obj else "")
                raw_subj = raw.get("subject") or (tpl_obj.get("subject", "") if tpl_obj else "")
                rendered_body = _text(_render_template(str(raw_body or ""), raw.get("variables"), cust_name), 2000, "message body", need=True)
                rendered_subj = _text(_render_template(str(raw_subj or ""), raw.get("variables"), cust_name), 200)

                # Enforce outside_contact guardrail: only send immediately if owner_approved is explicitly True
                owner_approved = raw.get("owner_approved") is True or body.get("owner_approved") is True
                guardrail_mode = str(raw.get("guardrail_mode") or body.get("guardrail_mode") or "require_approval").strip().lower()

                msg_entry: dict[str, Any] = {
                    "id": _new_id("msg"),
                    "channel": ch,
                    "to": to_addr,
                    "customer_name": cust_name,
                    "subject": rendered_subj,
                    "body": rendered_body,
                    "conversation_id": raw.get("conversation_id") or body.get("conversation_id"),
                    "sync_chatwoot": raw.get("sync_chatwoot", body.get("sync_chatwoot", True)),
                    "guardrail": "outside_contact",
                    "guardrail_mode": guardrail_mode,
                    "status": "pending_approval",
                    "delivery_status": "queued",
                    "delivery_id": "",
                    "owner_approved": owner_approved,
                    "created_at": now,
                    "updated_at": now,
                    "sent_at": None,
                }

                receipt = None
                if owner_approved:
                    receipt = _dispatch_transport(msg_entry, now)
                    db["audit_log"].append({
                        "at": now,
                        "event": "sent_with_owner_approval",
                        "message_id": msg_entry["id"],
                        "channel": ch,
                        "to": to_addr,
                        "delivery_id": receipt["delivery_id"],
                    })
                else:
                    db["audit_log"].append({
                        "at": now,
                        "event": "staged_pending_approval",
                        "message_id": msg_entry["id"],
                        "channel": ch,
                        "to": to_addr,
                    })

                if len(db["messages"]) >= MAX_MESSAGES:
                    db["messages"] = db["messages"][-(MAX_MESSAGES - 1):]
                db["messages"].append(msg_entry)
                _write(db)
                res: dict[str, Any] = {
                    "ok": True,
                    "message": msg_entry,
                    "requires_owner_approval": not owner_approved,
                    "state": _snapshot(db),
                }
                if receipt:
                    res["receipt"] = receipt
                return res, 200

            if op == "approve_and_send":
                mid = _text(body.get("id") or body.get("message_id"), 60, "message id", need=True)
                if body.get("owner_approved") is not True:
                    raise MessagingError("Owner approval required (owner_approved=True) before sending outside_contact message")
                msg = next((x for x in db["messages"] if x["id"] == mid), None)
                if not msg:
                    raise MessagingError("Message not found")
                if msg.get("status") != "pending_approval":
                    raise MessagingError(f"Message is already {msg.get('status')}")
                msg["owner_approved"] = True
                receipt = _dispatch_transport(msg, now)
                db["audit_log"].append({
                    "at": now,
                    "event": "approved_and_sent",
                    "message_id": msg["id"],
                    "channel": msg["channel"],
                    "to": msg["to"],
                    "delivery_id": receipt["delivery_id"],
                })
                _write(db)
                return {"ok": True, "message": msg, "receipt": receipt, "state": _snapshot(db)}, 200

            if op == "reject_message":
                mid = _text(body.get("id") or body.get("message_id"), 60, "message id", need=True)
                msg = next((x for x in db["messages"] if x["id"] == mid), None)
                if not msg:
                    raise MessagingError("Message not found")
                if msg.get("status") != "pending_approval":
                    raise MessagingError(f"Message is already {msg.get('status')}")
                reason = _text(body.get("reason") or "Rejected by owner", 300)
                msg["status"] = "rejected"
                msg["delivery_status"] = "rejected"
                msg["rejection_reason"] = reason
                msg["updated_at"] = now
                db["audit_log"].append({
                    "at": now,
                    "event": "rejected",
                    "message_id": msg["id"],
                    "reason": reason,
                })
                _write(db)
                return {"ok": True, "message": msg, "state": _snapshot(db)}, 200

            if op == "send_batch":
                raw_list = body.get("messages")
                if not isinstance(raw_list, list) or not raw_list or len(raw_list) > 200:
                    raise MessagingError("send_batch requires a list of 1 to 200 messages")
                batch_approved = body.get("owner_approved") is True
                results: list[dict[str, Any]] = []
                for item in raw_list:
                    if not isinstance(item, dict):
                        raise MessagingError("Each message in send_batch must be an object")
                    ch = str(item.get("channel") or body.get("channel") or "sms").strip().lower()
                    if ch not in CHANNELS:
                        raise MessagingError(f"Unsupported channel: {ch}")
                    to_addr = _text(item.get("to") or item.get("recipient"), 160, "recipient address (to)", need=True)
                    cust_name = _text(item.get("customer_name") or item.get("name") or "", 120)
                    rendered_body = _text(_render_template(str(item.get("body") or item.get("text") or ""), item.get("variables"), cust_name), 2000, "message body", need=True)
                    rendered_subj = _text(_render_template(str(item.get("subject") or ""), item.get("variables"), cust_name), 200)
                    item_approved = batch_approved or (item.get("owner_approved") is True)
                    msg_entry = {
                        "id": _new_id("msg"),
                        "channel": ch,
                        "to": to_addr,
                        "customer_name": cust_name,
                        "subject": rendered_subj,
                        "body": rendered_body,
                        "conversation_id": item.get("conversation_id"),
                        "sync_chatwoot": item.get("sync_chatwoot", True),
                        "guardrail": "outside_contact",
                        "guardrail_mode": "require_approval",
                        "status": "pending_approval",
                        "delivery_status": "queued",
                        "delivery_id": "",
                        "owner_approved": item_approved,
                        "created_at": now,
                        "updated_at": now,
                        "sent_at": None,
                    }
                    if item_approved:
                        _dispatch_transport(msg_entry, now)
                    db["messages"].append(msg_entry)
                    results.append(msg_entry)
                _write(db)
                return {
                    "ok": True,
                    "count": len(results),
                    "messages": results,
                    "requires_owner_approval": not batch_approved,
                    "state": _snapshot(db),
                }, 200

            if op == "list_messages":
                st_flt = str(body.get("status") or "").strip().lower()
                ch_flt = str(body.get("channel") or "").strip().lower()
                to_flt = str(body.get("to") or "").strip().lower()
                filtered = []
                for m in db["messages"]:
                    if st_flt and str(m.get("status") or "").lower() != st_flt:
                        continue
                    if ch_flt and str(m.get("channel") or "").lower() != ch_flt:
                        continue
                    if to_flt and to_flt not in str(m.get("to") or "").lower():
                        continue
                    filtered.append(m)
                return {"ok": True, "messages": filtered[-200:], "count": len(filtered), "summary": _summary(db)}, 200

            if op == "delivery_report":
                summary = _summary(db)
                sent_msgs = [m for m in db["messages"] if m.get("status") in ("sent", "delivered")]
                return {
                    "ok": True,
                    "summary": summary,
                    "delivered_count": len(sent_msgs),
                    "pending_count": summary["pending_approval"],
                    "rejected_count": summary["rejected"],
                    "recent_deliveries": sent_msgs[-50:],
                }, 200

    except MessagingError as exc:
        return {"error": str(exc)}, 400
    return {"error": f"Unknown messaging op: {op}"}, 400
