"""The agent link (plan step 2, owner 2026-11-14): the owner's devices (VPS, desktop, phone) send each other
commands and questions through this server, and get the results back.

* A device registers itself with the signed-in session (the desktop's World window, the phone app); the server
  itself is the device "server".
* Messages wait in the target's queue until it fetches them. Ask mode is the default: the target device shows the
  command and runs it only after a one-tap OK (the target enforces this; the server only relays).
* Kinds: ``ask`` (a question for that device's agent), ``open_url``, ``open_path``, ``notify``, ``shell`` (a
  command line), ``status``. Results come back as a ``result`` on the original message.

State: <STATE_DIR>/device_link/devices.json and messages.json (both small, capped). The agent on the server reaches
the same store through controlplane/device_link_cli.py.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,47}$")
KINDS = {"ask", "open_url", "open_path", "notify", "shell", "status"}
PLATFORMS = {"windows", "mac", "linux", "android", "ios", "server", "web"}
MAX_DEVICES = 20
MAX_MESSAGES = 400
MAX_PAYLOAD = 20_000
MAX_OUTPUT = 20_000
MESSAGE_TTL = 7 * 24 * 3600
ONLINE_SECONDS = 90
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
    server = {"id": "server", "name": "Assimilis server", "platform": "server", "can": ["ask", "status"],
              "mode": "ask", "seen": _now()}
    items = [_device_view(server)] + [_device_view(d) for d in sorted(devices.values(), key=lambda d: d.get("name", ""))]
    messages = _read("messages.json", [])
    return {"devices": items, "recent": messages[-30:][::-1]}, 200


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
    if to == "server" and kind != "status":
        return {"error": "the server answers status here; ask it things in the World or on WhatsApp"}, 400
    if to != "server" and to not in devices:
        return {"error": "that device has not registered"}, 404
    msg = {"id": "msg-" + secrets.token_hex(8), "to": to, "from": sender, "kind": kind, "payload": payload,
           "state": "waiting", "created": _now()}
    if to == "server":                      # answered at once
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
    """The device fetches what is waiting for it (and says it is still there)."""
    did = str(body.get("device") or "").strip().lower()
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
       "remove": remove}


def handle(body) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op == "list":
        return list_devices()
    fn = OPS.get(op)
    if not fn:
        return {"error": "Unknown op"}, 400
    return fn(body)
