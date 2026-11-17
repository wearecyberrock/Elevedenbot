"""The agent link (plan step 2, owner 2026-11-14): the owner's devices (VPS, desktop, phone) send each other
commands and questions through this server, and get the results back.

* A device registers itself with the signed-in session (the desktop's World window, the phone app); the server
  itself is the device "server".
* Messages wait in the target's queue until it fetches them. Ask mode is the default: the target device shows the
  command and runs it only after a one-tap OK (the target enforces this; the server only relays).
* Kinds: ``ask`` (a question for that device's agent), ``open_url``, ``open_path``, ``notify``, ``shell`` (a
  command line), ``status``, ``pipeline`` (a named job for the episode bridge on a Mac, Phase J pilot: the payload
  is a job name and ids/numbers only, see ``api/episode_pilot.py``). Results come back as a ``result`` on the
  original message.
* Device tokens made from 2026-11-15 on are bound to one device the first time it registers with them: after that
  the token can register and poll only as that device, post results only for messages sent to it, and send only to
  the server. Older tokens (no ``bind`` field) are bound the same way the next time a device registers with them
  (security pass, 2026-11-16): before that, an older token could read any device's queue, post results for any
  message and send to any device as any sender. The desktop and the episode bridge register again on their own
  when told to; a second computer that shared an older token needs a token of its own.

State: <STATE_DIR>/device_link/devices.json and messages.json (both small, capped). The agent on the server reaches
the same store through controlplane/device_link_cli.py.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,47}$")
KINDS = {"ask", "chat", "open_url", "open_path", "notify", "shell", "status", "pipeline"}
PLATFORMS = {"windows", "mac", "linux", "android", "ios", "server", "web"}
MAX_DEVICES = 20
MAX_TOKENS = 20
MAX_MESSAGES = 400
MAX_PAYLOAD = 20_000
MAX_OUTPUT = 20_000
MESSAGE_TTL = 7 * 24 * 3600
ONLINE_SECONDS = 90
DEVICE_TOKEN_OPS = {"register", "poll", "send", "result", "get"}
_LOCK = threading.Lock()


def _root() -> Path:
    override = os.environ.get("ASSIMILIS_DEVICE_LINK_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "device_link"


def _read(name: str, default):
    try:
        return json.loads((_root() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(name: str, data) -> None:
    root = _root()
    root.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=root, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, root / name)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _clean_text(value, limit: int) -> str:
    return str(value if value is not None else "").replace("\x00", "")[:limit]


def _now() -> float:
    return time.time()


def _prune(messages: list) -> list:
    cutoff = _now() - MESSAGE_TTL
    kept = [m for m in messages if m.get("created", 0) >= cutoff]
    return kept[-MAX_MESSAGES:]


def _device_view(d: dict) -> dict:
    return {**d, "online": d.get("id") == "server" or (_now() - d.get("seen", 0)) < ONLINE_SECONDS}


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _token_view(t: dict) -> dict:
    return {k: t.get(k) for k in ("id", "name", "prefix", "created", "last_used", "bind", "device")}


def _bind_token(token_id: str, device: str) -> bool:
    """Tie a bound-on-first-use token to the device that registered with it. False if it is already tied elsewhere."""
    with _LOCK:
        tokens = _read("tokens.json", [])
        if not isinstance(tokens, list):
            return False
        for entry in tokens:
            if entry.get("id") == token_id:
                if entry.get("device") and entry.get("device") != device:
                    return False
                entry["device"] = device
                _write("tokens.json", tokens)
                return True
    return False


def bearer_token_from_headers(headers) -> str:
    if not headers:
        return ""
    auth = ""
    try:
        auth = headers.get("Authorization") or headers.get("authorization") or ""
    except Exception:
        return ""
    parts = str(auth).strip().split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return ""


def verify_token(raw_token: str) -> dict | None:
    raw = str(raw_token or "").strip()
    if not raw or len(raw) < 16 or len(raw) > 256:
        return None
    digest = _hash_token(raw)
    now = _now()
    with _LOCK:
        tokens = _read("tokens.json", [])
        if not isinstance(tokens, list):
            return None
        matched = None
        for entry in tokens:
            stored = str(entry.get("hash") or "")
            if stored and hmac.compare_digest(stored, digest):
                matched = entry
        if not matched:
            return None
        if not matched.get("last_used") or now - float(matched.get("last_used") or 0) > 60:
            matched["last_used"] = now
            _write("tokens.json", tokens)
        return _token_view(matched)


def create_token(body: dict) -> tuple[dict, int]:
    name = _clean_text(body.get("name") or "Desktop", 60).strip() or "Desktop"
    raw = "adlk_" + secrets.token_urlsafe(32)
    entry = {
        "id": "tok-" + secrets.token_hex(6),
        "name": name,
        "hash": _hash_token(raw),
        "prefix": raw[:12],
        "created": _now(),
        "last_used": None,
        "bind": True,          # tied to the first device that registers with it
        "device": None,
    }
    with _LOCK:
        tokens = _read("tokens.json", [])
        if not isinstance(tokens, list):
            tokens = []
        if len(tokens) >= MAX_TOKENS:
            return {"error": f"at most {MAX_TOKENS} tokens; revoke an old one first"}, 400
        tokens.append(entry)
        _write("tokens.json", tokens)
    return {"ok": True, "token": raw, "entry": _token_view(entry)}, 200


def list_tokens(_body=None) -> tuple[dict, int]:
    tokens = _read("tokens.json", [])
    if not isinstance(tokens, list):
        tokens = []
    return {"tokens": [_token_view(t) for t in tokens]}, 200


def revoke_token(body: dict) -> tuple[dict, int]:
    tid = str(body.get("id") or "").strip()
    with _LOCK:
        tokens = _read("tokens.json", [])
        if not isinstance(tokens, list):
            tokens = []
        kept = [t for t in tokens if t.get("id") != tid]
        if len(kept) == len(tokens):
            return {"error": "no such token"}, 404
        _write("tokens.json", kept)
    return {"ok": True}, 200


def register(body: dict) -> tuple[dict, int]:
    did = str(body.get("device") or "").strip().lower()
    if not ID_RE.match(did) or did == "server":
        return {"error": "device id: 2-48 letters, digits or dashes"}, 400
    platform = str(body.get("platform") or "").lower()
    if platform not in PLATFORMS:
        return {"error": "unknown platform"}, 400
    caps = [k for k in (body.get("can") or []) if k in KINDS]
    with _LOCK:
        devices = _read("devices.json", {})
        if did not in devices and len(devices) >= MAX_DEVICES:
            return {"error": f"at most {MAX_DEVICES} devices; remove one first"}, 400
        prev = devices.get(did, {})
        devices[did] = {"id": did, "name": _clean_text(body.get("name") or did, 60), "platform": platform,
                        "can": caps, "seen": _now(), "first": prev.get("first", _now()),
                        # Auto unless the owner chose a mode for this device (owner, 2026-11-15: Auto by default);
                        # running programs still asks on the device itself.
                        "mode": prev.get("mode", "auto") if prev.get("mode_chosen") else "auto",
                        "mode_chosen": bool(prev.get("mode_chosen")), "version": _clean_text(body.get("version"), 30)}
        _write("devices.json", devices)
    return {"ok": True, "device": _device_view(devices[did])}, 200


def list_devices() -> tuple[dict, int]:
    devices = _read("devices.json", {})
    server = {"id": "server", "name": "Assimilis server", "platform": "server", "can": ["ask", "chat", "status"],
              "mode": "ask", "seen": _now()}
    items = [_device_view(server)] + [_device_view(d) for d in sorted(devices.values(), key=lambda d: d.get("name", ""))]
    messages = _read("messages.json", [])
    tokens = list_tokens()[0]["tokens"]
    return {"devices": items, "recent": messages[-30:][::-1], "tokens": tokens}, 200


def send(body: dict) -> tuple[dict, int]:
    to = str(body.get("to") or "").strip().lower()
    kind = str(body.get("kind") or "")
    sender = str(body.get("from") or "server").strip().lower()
    if kind not in KINDS:
        return {"error": f"kind must be one of {sorted(KINDS)}"}, 400
    if not (ID_RE.match(to) or to == "server"):
        return {"error": "unknown device"}, 400
    if not (ID_RE.match(sender) or sender in ("server", "world")):
        return {"error": "bad sender"}, 400
    payload = body.get("payload") if isinstance(body.get("payload"), dict) else {"text": body.get("payload")}
    text = json.dumps(payload, ensure_ascii=False)
    if len(text) > MAX_PAYLOAD:
        return {"error": "the command is too long"}, 400
    devices = _read("devices.json", {})
    if to == "server" and kind not in ("status", "chat"):
        return {"error": "the server answers status or chat here; ask it things in the World or on WhatsApp"}, 400
    if to != "server" and to not in devices:
        return {"error": "that device has not registered"}, 404
    msg = {"id": "msg-" + secrets.token_hex(8), "to": to, "from": sender, "kind": kind, "payload": payload,
           "state": "waiting", "created": _now()}
    if to == "server" and kind == "status":                      # answered at once
        import platform as _platform
        load = os.getloadavg() if hasattr(os, "getloadavg") else (0, 0, 0)
        msg.update(state="done", finished=_now(),
                   output=f"{_platform.node()} · {_platform.system()} {_platform.release()} · load {load[0]:.2f} · "
                          f"{len(devices)} device(s) linked")
    with _LOCK:
        messages = _prune(_read("messages.json", []))
        messages.append(msg)
        _write("messages.json", messages)
    return {"ok": True, "message": msg}, 200


def poll(body: dict) -> tuple[dict, int]:
    """The device (or server) fetches what is waiting for it (and says it is still there)."""
    did = str(body.get("device") or "").strip().lower()
    if did == "server":
        with _LOCK:
            messages = _prune(_read("messages.json", []))
            waiting = [m for m in messages if m.get("to") == "server" and m.get("state") == "waiting"]
            for m in waiting:
                m["state"] = "delivered"
                m["delivered"] = _now()
            _write("messages.json", messages)
        return {"messages": waiting, "mode": "auto", "full_auto": False}, 200
    if not ID_RE.match(did):
        return {"error": "bad device"}, 400
    with _LOCK:
        devices = _read("devices.json", {})
        if did not in devices:
            return {"error": "register first", "register": True}, 404
        devices[did]["seen"] = _now()
        _write("devices.json", devices)
        messages = _prune(_read("messages.json", []))
        waiting = [m for m in messages if m.get("to") == did and m.get("state") == "waiting"]
        for m in waiting:
            m["state"] = "delivered"
            m["delivered"] = _now()
        _write("messages.json", messages)
    try:
        from api.full_auto import is_on as _full_auto_on
        full_auto = _full_auto_on()
    except Exception:
        full_auto = False
    return {"messages": waiting, "mode": "auto" if full_auto else devices[did].get("mode", "auto"), "full_auto": full_auto}, 200


def result(body: dict) -> tuple[dict, int]:
    mid = str(body.get("id") or "")
    state = str(body.get("state") or "")
    if state not in {"done", "failed", "declined"}:
        return {"error": "state must be done, failed or declined"}, 400
    with _LOCK:
        messages = _read("messages.json", [])
        for m in messages:
            if m.get("id") == mid:
                if m.get("state") in {"done", "failed", "declined"}:
                    return {"error": "that message already has a result"}, 409
                m["state"] = state
                m["output"] = _clean_text(body.get("output"), MAX_OUTPUT)
                m["finished"] = _now()
                _write("messages.json", messages)
                return {"ok": True, "message": m}, 200
    return {"error": "no such message"}, 404


def get_message(body: dict) -> tuple[dict, int]:
    mid = str(body.get("id") or "")
    for m in _read("messages.json", []):
        if m.get("id") == mid:
            return {"message": m}, 200
    return {"error": "no such message"}, 404


def set_mode(body: dict) -> tuple[dict, int]:
    """Auto (default) or Ask for a device. Risky kinds (shell) still ask on the device even in Auto."""
    did = str(body.get("device") or "").strip().lower()
    mode = str(body.get("mode") or "")
    if mode not in {"ask", "auto"}:
        return {"error": "mode is ask or auto"}, 400
    with _LOCK:
        devices = _read("devices.json", {})
        if did not in devices:
            return {"error": "no such device"}, 404
        devices[did]["mode"] = mode
        devices[did]["mode_chosen"] = True
        _write("devices.json", devices)
    return {"ok": True, "device": _device_view(devices[did])}, 200


def remove(body: dict) -> tuple[dict, int]:
    did = str(body.get("device") or "").strip().lower()
    with _LOCK:
        devices = _read("devices.json", {})
        if devices.pop(did, None) is None:
            return {"error": "no such device"}, 404
        _write("devices.json", devices)
    return {"ok": True}, 200


OPS = {"register": register, "send": send, "poll": poll, "result": result, "get": get_message, "mode": set_mode,
       "remove": remove, "token_create": create_token, "token_list": list_tokens, "token_revoke": revoke_token}


def _find_message(mid: str) -> dict | None:
    for m in _read("messages.json", []):
        if m.get("id") == mid:
            return m
    return None


def _bound_handle(op: str, body: dict, token: dict) -> tuple[dict, int]:
    """A bound token acts only as its own device (see the module notes)."""
    did = str(body.get("device") or "").strip().lower()
    bound = str(token.get("device") or "")
    if op == "register":
        if bound and did != bound:
            return {"error": f"this device token belongs to device {bound}"}, 403
        res, status = register(body)
        if status == 200 and not bound and not _bind_token(str(token.get("id") or ""), did):
            return {"error": "this device token belongs to another device"}, 403
        return res, status
    if not bound:
        return {"error": "register this device first", "register": True}, 403
    if op == "poll":
        if did != bound:
            return {"error": f"this device token belongs to device {bound}"}, 403
        return poll(body)
    if op == "send":
        if str(body.get("to") or "").strip().lower() != "server":
            return {"error": "a device token can only send to the server"}, 403
        return send({**body, "from": bound})
    msg = _find_message(str(body.get("id") or ""))
    if msg is None:
        return {"error": "no such message"}, 404
    if op == "result" and msg.get("to") != bound:
        return {"error": "that message was not sent to this device"}, 403
    if op == "get" and bound not in (msg.get("to"), msg.get("from")):
        return {"error": "that message is not this device's"}, 403
    return OPS[op](body)


def handle(body, token_auth: bool = False, token: dict | None = None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if token_auth and op not in DEVICE_TOKEN_OPS:
        return {"error": "Forbidden for device token"}, 403
    if token_auth:
        # Every device token acts only as its own device, older unbound ones included (see the module notes).
        return _bound_handle(str(op), body, token if isinstance(token, dict) else {})
    if op == "list":
        return list_devices()
    fn = OPS.get(op)
    if not fn:
        return {"error": "Unknown op"}, 400
    return fn(body)
