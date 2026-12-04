"""Simple Inter-Agent & External Assimilis Text/Command/Media Bus (Assimilis V4).

Connects internal Assimilis agents (Hermes, OpenCode, T3 Code, Open Design, OpenMausBot,
Bot Kit, Bot HQ, Companion) AND separate external Assimilis installs (Desktop <-> VPS <->
other nodes) via simple texting, command messages, and media attachments.

Addressing:
  * Internal agent: "opencode", "bothq", "agent:openmausbot", etc.
  * External Assimilis peer: "peer:<peer_id>" or "peer:<peer_id>/<agent_id>"
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

from api import agent_registry

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
MAX_MESSAGES = 300
PEER_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_STATE", "").strip()
    if override:
        return Path(override)
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path("/tmp/assimilis-state")


def _store_path() -> Path:
    return _state_dir() / "agent_messenger.json"


def _utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _load_raw() -> dict[str, Any]:
    p = _store_path()
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("node_id", os.uname().nodename if hasattr(os, "uname") else "assimilis-node")
            data.setdefault("inbound_token", "")
            data.setdefault("peers", {})
            data.setdefault("messages", [])
            return data
    except (OSError, ValueError):
        pass
    return {
        "node_id": os.uname().nodename if hasattr(os, "uname") else "assimilis-node",
        "inbound_token": "",
        "peers": {},
        "messages": [],
    }


def _save_raw(data: dict[str, Any]) -> None:
    p = _store_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(f"{p.name}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    tmp.replace(p)


def ensure_inbound_token() -> str:
    with _LOCK:
        data = _load_raw()
        tok = str(data.get("inbound_token") or "").strip()
        if len(tok) < 24:
            tok = "asm_bus_" + secrets.token_hex(20)
            data["inbound_token"] = tok
            _save_raw(data)
        return tok


def _mask_token(tok: str) -> str:
    s = str(tok or "")
    if len(s) <= 8:
        return "****" if s else ""
    return f"{s[:6]}…{s[-4:]}"


def _public_peer(pid: str, rec: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": pid,
        "name": str(rec.get("name") or pid),
        "url": str(rec.get("url") or ""),
        "default_agent": str(rec.get("default_agent") or "hermes"),
        "has_token": bool(rec.get("token")),
        "token_preview": _mask_token(str(rec.get("token") or "")),
        "last_ping": rec.get("last_ping") or "",
        "last_ok": rec.get("last_ok"),
        "added_at": rec.get("added_at") or "",
    }


def list_state(*, thread_id: str = "", agent: str = "", limit: int = 80) -> dict[str, Any]:
    """Return node info, paired external Assimilis peers (masked), and recent agent messages."""
    tok = ensure_inbound_token()
    with _LOCK:
        data = _load_raw()
    peers_raw = data.get("peers") if isinstance(data.get("peers"), dict) else {}
    peers = [_public_peer(pid, rec) for pid, rec in peers_raw.items() if isinstance(rec, dict)]
    msgs = data.get("messages") if isinstance(data.get("messages"), list) else []
    if thread_id:
        msgs = [m for m in msgs if str(m.get("thread_id") or "") == thread_id]
    if agent:
        norm = agent_registry.resolve_agent_id(agent) or agent.strip().lower()
        msgs = [
            m for m in msgs
            if str(m.get("from_agent") or "").lower() == norm
            or str(m.get("to_agent") or "").lower() == norm
        ]
    return {
        "ok": True,
        "node_id": str(data.get("node_id") or "assimilis"),
        "inbound_endpoint": "/api/public/agent-bus/inbound",
        "inbound_token_preview": _mask_token(tok),
        "peers": peers,
        "messages": msgs[: max(1, min(limit, MAX_MESSAGES))],
        "agents": [
            {"id": a["id"], "label": a["label"], "multi_agent": bool(a.get("multi_agent")), "category": a["category"]}
            for a in agent_registry.AGENTS
            if a.get("delegatable")
        ],
    }


def reveal_inbound_token() -> dict[str, Any]:
    """Return this node's inbound pairing token (owner-authenticated endpoint only)."""
    tok = ensure_inbound_token()
    with _LOCK:
        data = _load_raw()
    return {
        "ok": True,
        "node_id": str(data.get("node_id") or "assimilis"),
        "inbound_token": tok,
        "inbound_endpoint": "/api/public/agent-bus/inbound",
    }


def manage_peers(body: dict[str, Any] | None) -> tuple[dict[str, Any], int]:
    """Add, update, remove, rotate_token, or ping an external Assimilis peer."""
    b = body if isinstance(body, dict) else {}
    op = str(b.get("op") or "add").strip().lower()

    if op == "rotate_token":
        with _LOCK:
            data = _load_raw()
            data["inbound_token"] = "asm_bus_" + secrets.token_hex(20)
            _save_raw(data)
        return {"ok": True, "inbound_token": data["inbound_token"], "state": list_state()}, 200

    if op == "set_node_id":
        nid = re.sub(r"[^a-zA-Z0-9._ -]", "", str(b.get("node_id") or "")).strip()[:60]
        if not nid:
            return {"error": "node_id is required"}, 400
        with _LOCK:
            data = _load_raw()
            data["node_id"] = nid
            _save_raw(data)
        return {"ok": True, "node_id": nid, "state": list_state()}, 200

    raw_pid = str(b.get("id") or b.get("peer_id") or "").strip().lower()
    if not raw_pid and b.get("name"):
        raw_pid = re.sub(r"[^a-z0-9]+", "-", str(b["name"]).lower()).strip("-")[:32]
    if not PEER_ID_RE.match(raw_pid):
        return {"error": "Invalid peer id (use letters, numbers, - or _)"}, 400

    if op in ("add", "upsert", "update"):
        url = str(b.get("url") or "").strip().rstrip("/")
        if not url.startswith(("http://", "https://")):
            return {"error": "Peer URL must start with http:// or https://"}, 400
        name = str(b.get("name") or raw_pid).strip()[:60]
        token = str(b.get("token") or "").strip()
        default_agent = agent_registry.resolve_agent_id(str(b.get("default_agent") or "hermes")) or "hermes"
        with _LOCK:
            data = _load_raw()
            existing = data.setdefault("peers", {}).get(raw_pid) or {}
            data["peers"][raw_pid] = {
                "name": name,
                "url": url,
                "token": token or str(existing.get("token") or ""),
                "default_agent": default_agent,
                "added_at": existing.get("added_at") or _utc_now(),
                "last_ping": existing.get("last_ping") or "",
                "last_ok": existing.get("last_ok"),
            }
            _save_raw(data)
        return {"ok": True, "peer": _public_peer(raw_pid, data["peers"][raw_pid]), "state": list_state()}, 200

    if op in ("remove", "delete"):
        with _LOCK:
            data = _load_raw()
            removed = data.setdefault("peers", {}).pop(raw_pid, None)
            if removed is None:
                return {"error": "Peer not found"}, 404
            _save_raw(data)
        return {"ok": True, "removed": raw_pid, "state": list_state()}, 200

    if op == "ping":
        with _LOCK:
            data = _load_raw()
            peer = (data.get("peers") or {}).get(raw_pid)
        if not peer:
            return {"error": "Peer not found"}, 404
        ok, detail = _ping_peer(peer)
        with _LOCK:
            data = _load_raw()
            if raw_pid in data.get("peers", {}):
                data["peers"][raw_pid]["last_ping"] = _utc_now()
                data["peers"][raw_pid]["last_ok"] = ok
                _save_raw(data)
        return {"ok": ok, "peer_id": raw_pid, "detail": detail, "state": list_state()}, 200 if ok else 502

    return {"error": f"Unknown peer op: {op!r}"}, 400


def _ping_peer(peer: dict[str, Any]) -> tuple[bool, str]:
    url = str(peer.get("url") or "").rstrip("/") + "/api/public/agent-bus/inbound"
    headers = {"Content-Type": "application/json"}
    if peer.get("token"):
        headers["Authorization"] = f"Bearer {peer['token']}"
    body = json.dumps({"kind": "ping", "from_node": _load_raw().get("node_id")}).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status < 300, raw[:200]
    except Exception as exc:
        return False, str(exc)[:200]


def _record_message(msg: dict[str, Any]) -> None:
    with _LOCK:
        data = _load_raw()
        msgs = data.setdefault("messages", [])
        msgs.insert(0, msg)
        data["messages"] = msgs[:MAX_MESSAGES]
        _save_raw(data)


def _update_message(msg_id: str, patch: dict[str, Any]) -> None:
    with _LOCK:
        data = _load_raw()
        for m in data.get("messages", []):
            if str(m.get("id") or "") == msg_id:
                m.update(patch)
                break
        _save_raw(data)


def _sanitize_media(raw_media: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_media, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw_media[:8]:
        if isinstance(item, str) and item.strip():
            out.append({"name": Path(item.strip()).name, "url": item.strip(), "mime": "application/octet-stream"})
        elif isinstance(item, dict):
            out.append({
                "name": str(item.get("name") or "attachment")[:120],
                "mime": str(item.get("mime") or item.get("type") or "application/octet-stream")[:80],
                "url": str(item.get("url") or "")[:500],
                "path": str(item.get("path") or "")[:300],
                "drive_file_id": str(item.get("drive_file_id") or "")[:120],
                "size": int(item.get("size") or 0),
            })
    return out


def send_message(
    *,
    to_agent: str,
    text: str,
    from_agent: str = "owner",
    kind: str = "text",
    media: list[dict[str, Any]] | None = None,
    thread_id: str = "",
    auto_reply: bool = True,
    model: str = "",
    oauth_account: str = "",
    context: str = "",
    save_to_gdrive: bool = False,
) -> tuple[dict[str, Any], int]:
    """Send a simple text, command, or media message to an internal agent OR external Assimilis peer."""
    target_raw = str(to_agent or "").strip()
    body_text = str(text or "").strip()
    clean_media = _sanitize_media(media)
    if not target_raw:
        return {"error": "to_agent is required"}, 400
    if not body_text and not clean_media:
        return {"error": "Message text or media attachment is required"}, 400

    msg_kind = str(kind or "text").strip().lower()
    if msg_kind not in ("text", "command", "media", "relay"):
        msg_kind = "text"
    if clean_media and not body_text:
        msg_kind = "media"

    tid = str(thread_id or f"thr-{uuid.uuid4().hex[:10]}")
    msg_id = f"msg-{uuid.uuid4().hex[:10]}"
    from_norm = str(from_agent or "owner").strip()

    # Optional Google Drive shared memory copy for cross-node visibility
    drive_ref = None
    if save_to_gdrive:
        try:
            from api import gdrive_memory
            dres, dcode = gdrive_memory.write_memory(
                title=f"msg-{from_norm}-to-{target_raw}-{msg_id}",
                content=f"From: {from_norm}\nTo: {target_raw}\nKind: {msg_kind}\n\n{body_text}",
                category="handoffs",
                author=from_norm,
            )
            if dcode < 300:
                drive_ref = dres.get("file")
        except Exception as exc:
            logger.debug("Optional gdrive message save skipped: %s", exc)

    # ── External Assimilis Peer Delivery (`peer:<peer_id>[/<agent_id>]`) ──
    if target_raw.lower().startswith("peer:"):
        peer_spec = target_raw[5:].strip()
        peer_id, _, remote_agent = peer_spec.partition("/")
        peer_id = peer_id.strip().lower()
        with _LOCK:
            data = _load_raw()
            peer = (data.get("peers") or {}).get(peer_id)
            local_node = str(data.get("node_id") or "assimilis")
        if not peer:
            return {"error": f"Unknown external Assimilis peer: {peer_id!r}"}, 404

        remote_target = remote_agent.strip() or str(peer.get("default_agent") or "hermes")
        rec: dict[str, Any] = {
            "id": msg_id,
            "thread_id": tid,
            "from_agent": from_norm,
            "to_agent": f"peer:{peer_id}/{remote_target}",
            "peer_id": peer_id,
            "peer_name": peer.get("name") or peer_id,
            "kind": msg_kind,
            "text": body_text,
            "media": clean_media,
            "drive_ref": drive_ref,
            "status": "sending",
            "created_at": _utc_now(),
        }
        _record_message(rec)

        url = str(peer.get("url") or "").rstrip("/") + "/api/public/agent-bus/inbound"
        headers = {"Content-Type": "application/json"}
        if peer.get("token"):
            headers["Authorization"] = f"Bearer {peer['token']}"
        wire_payload = {
            "from_node": local_node,
            "from_agent": from_norm,
            "to_agent": remote_target,
            "kind": msg_kind,
            "text": body_text,
            "media": clean_media,
            "thread_id": tid,
            "auto_reply": bool(auto_reply),
            "context": context,
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(wire_payload).encode("utf-8"),
            method="POST",
            headers=headers,
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                resp_data = json.loads(resp.read().decode("utf-8", errors="replace") or "{}")
            patch = {
                "status": "replied" if resp_data.get("reply") else "delivered",
                "reply": resp_data.get("reply") or "",
                "reply_meta": resp_data.get("reply_meta") or {},
                "replied_at": _utc_now(),
            }
            _update_message(msg_id, patch)
            rec.update(patch)
            return {"ok": True, "message": rec, "remote": resp_data}, 200
        except Exception as exc:
            err = str(exc)[:240]
            _update_message(msg_id, {"status": "failed", "error": err})
            rec.update({"status": "failed", "error": err})
            return {"ok": False, "error": f"Peer delivery failed: {err}", "message": rec}, 502

    # ── Internal Assimilis Agent Delivery ─────────────────────────────────
    clean_target = target_raw[6:] if target_raw.lower().startswith("agent:") else target_raw
    agent_id = agent_registry.resolve_agent_id(clean_target)
    if not agent_id or not agent_registry.AGENT_BY_ID.get(agent_id, {}).get("delegatable"):
        return {"error": f"Unknown Assimilis agent: {target_raw!r}"}, 400

    rec = {
        "id": msg_id,
        "thread_id": tid,
        "from_agent": from_norm,
        "to_agent": agent_id,
        "to_label": agent_registry.AGENT_BY_ID[agent_id]["label"],
        "kind": msg_kind,
        "text": body_text,
        "media": clean_media,
        "drive_ref": drive_ref,
        "status": "delivered",
        "created_at": _utc_now(),
    }
    _record_message(rec)

    if not auto_reply:
        return {"ok": True, "message": rec}, 200

    # Execute the recipient agent cleanly via agent_delegation!
    from api import agent_delegation

    media_note = ""
    if clean_media:
        media_note = "\n\nAttached media:\n" + "\n".join(
            f"- {m['name']} ({m['mime']}) {m.get('url') or m.get('path') or m.get('drive_file_id') or ''}".strip()
            for m in clean_media
        )
    prefix = f"[Direct {msg_kind} message from {from_norm}]"
    prompt_body = f"{prefix}\n{body_text}{media_note}"

    res, status = agent_delegation.delegate(
        agent_id,
        prompt_body,
        mode="handoff",
        model=model,
        oauth_account=oauth_account,
        context=context,
        delegated_by=from_norm,
    )
    reply_text = str(res.get("output") or res.get("summary") or "")
    patch = {
        "status": "replied" if res.get("ok") else "failed",
        "reply": reply_text,
        "reply_meta": {
            "delegation_id": res.get("id") or "",
            "model_used": res.get("model_used") or "",
            "oauth_account": res.get("oauth_account") or None,
            "roles": res.get("roles") or [],
            "duration_ms": res.get("duration_ms") or 0,
        },
        "error": str(res.get("error") or "") if not res.get("ok") else "",
        "replied_at": _utc_now(),
    }
    _update_message(msg_id, patch)
    rec.update(patch)
    return {"ok": bool(res.get("ok")), "message": rec, "delegation": res}, status


def handle_inbound_peer(headers: Any, body: dict[str, Any] | None) -> tuple[dict[str, Any], int]:
    """Authenticate and receive a text/command/media message from an external Assimilis install."""
    auth_hdr = str((headers.get("Authorization") if headers else "") or "").strip()
    token = auth_hdr[7:].strip() if auth_hdr.lower().startswith("bearer ") else str(
        (headers.get("X-Assimilis-Bus-Token") if headers else "") or ""
    ).strip()
    expected = ensure_inbound_token()
    if not token or not hmac.compare_digest(token.encode("utf-8"), expected.encode("utf-8")):
        return {"error": "Invalid or missing Assimilis peer token"}, 401

    b = body if isinstance(body, dict) else {}
    kind = str(b.get("kind") or "text").strip().lower()
    if kind == "ping":
        with _LOCK:
            nid = str(_load_raw().get("node_id") or "assimilis")
        return {"ok": True, "pong": True, "node_id": nid, "ts": _utc_now()}, 200

    from_node = str(b.get("from_node") or "external-assimilis").strip()[:60]
    from_agent = str(b.get("from_agent") or "agent").strip()[:60]
    to_agent = str(b.get("to_agent") or "hermes").strip()
    text = str(b.get("text") or "").strip()
    media = b.get("media") if isinstance(b.get("media"), list) else None
    thread_id = str(b.get("thread_id") or "")
    auto_reply = bool(b.get("auto_reply", True))
    context = str(b.get("context") or "")

    res, code = send_message(
        to_agent=to_agent,
        text=text,
        from_agent=f"{from_node}:{from_agent}",
        kind=kind,
        media=media,
        thread_id=thread_id,
        auto_reply=auto_reply,
        context=context,
    )
    msg = res.get("message") or {}
    return {
        "ok": bool(res.get("ok")),
        "message_id": msg.get("id") or "",
        "reply": msg.get("reply") or "",
        "reply_meta": msg.get("reply_meta") or {},
        "error": res.get("error") or "",
    }, code
