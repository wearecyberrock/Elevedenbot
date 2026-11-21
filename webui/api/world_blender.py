"""Blender (Blender MCP · assimilated): is Blender MCP's add-on answering on this machine, and what is in the scene.

POST /api/world/blender {op: status | check}

* status: what the card needs to explain itself: the port, and the add-on file it offers. No connection is made.
* check: asks the add-on inside Blender for its scene summary (its own read-only "get_scene_info" command), over the
  local socket it listens on, using Blender MCP's own BlenderConnection (api/blender_mcp/connection.py, cut unchanged
  from its server.py; NOTICE.md).

What this does not do, on purpose:
* It never starts Blender, Blender MCP's server or anything else.
* It only ever connects to 127.0.0.1, on the port in BLENDER_PORT (Blender MCP's own setting) or its default 9876.
  The card can't choose an address, so this can't be used to reach anything else.
* It sends one command, the read-only one. Running code in Blender, changing a scene and downloading assets are Blender
  MCP's tools; an agent reaches those through an MCP connection the owner sets up, not through this card.

Blender MCP (ahujasid/blender-mcp) is MIT. Its MCP server is its own process and doesn't run here. This file is our
own code.
"""
from __future__ import annotations

import json
import os
import re
import socket
import threading
from pathlib import Path

from api.blender_mcp.connection import BlenderConnection

HOST = "127.0.0.1"
DEFAULT_PORT = 9876                      # Blender MCP's default (server.py DEFAULT_PORT)
CONNECT_S = 3.0
ANSWER_S = 8.0
ADDON = Path(__file__).resolve().parents[1] / "static" / "vendor" / "blender-mcp" / "addon.py"
SOURCE = {"repo": "https://github.com/ahujasid/blender-mcp", "commit": "b6a2ce30c14636a562b5549684d9db6fc01f29ab"}


class BlenderError(Exception):
    pass


def port() -> int:
    raw = os.environ.get("BLENDER_PORT", "").strip()
    try:
        p = int(raw) if raw else DEFAULT_PORT
    except ValueError:
        p = DEFAULT_PORT
    return p if 1024 <= p <= 65535 else DEFAULT_PORT


def _addon_facts() -> dict:
    try:
        head = ADDON.read_text(encoding="utf-8")[:6000]
    except OSError:
        return {}
    version = re.search(r'"version":\s*\((\d+),\s*(\d+)', head)
    protocol = re.search(r"^ADDON_PROTOCOL_VERSION\s*=\s*(\d+)", head, re.M)
    return {"file": "vendor/blender-mcp/addon.py", "bytes": ADDON.stat().st_size,
            "version": f"{version.group(1)}.{version.group(2)}" if version else "",
            "protocol": int(protocol.group(1)) if protocol else None}


def status() -> dict:
    return {"host": HOST, "port": port(), "addon": _addon_facts(), "source": SOURCE}


def _text(v, n=120) -> str:
    return re.sub(r"[\x00-\x1f\x7f]", " ", str(v if v is not None else ""))[:n]


def _scene(raw) -> dict:
    """Only what the add-on's get_scene_info gives, each field checked: names as text, counts as numbers."""
    if not isinstance(raw, dict):
        raise BlenderError("Something answered, but not as Blender MCP's add-on does")
    if raw.get("error"):
        raise BlenderError(f"Blender answered with an error: {_text(raw['error'], 200)}")
    objects = []
    for o in (raw.get("objects") if isinstance(raw.get("objects"), list) else [])[:10]:
        if isinstance(o, dict):
            loc = o.get("location") if isinstance(o.get("location"), list) else []
            objects.append({"name": _text(o.get("name")), "type": _text(o.get("type"), 40),
                            "location": [round(float(x), 2) for x in loc[:3] if isinstance(x, (int, float))]})
    count = lambda k: int(raw[k]) if isinstance(raw.get(k), (int, float)) else 0   # noqa: E731
    return {"name": _text(raw.get("name")), "object_count": count("object_count"), "materials_count": count("materials_count"),
            "objects": objects}


def check() -> dict:
    p = port()
    try:
        sock = socket.create_connection((HOST, p), timeout=CONNECT_S)
    except OSError:
        raise BlenderError(f"No Blender add-on is answering on this machine (port {p}). Open Blender, turn on the "
                           "MCP for Blender add-on, and start it from its sidebar panel.") from None
    conn = BlenderConnection(host=HOST, port=p, sock=sock)
    box: dict = {}

    def ask() -> None:
        try:
            box["result"] = conn.send_command("get_scene_info", read_only=True)
        except Exception as e:  # the class raises plain Exceptions with its own wording
            box["error"] = str(e)

    t = threading.Thread(target=ask, name="blender-check", daemon=True)
    t.start()
    t.join(ANSWER_S)
    try:
        sock.close()                      # one question per check; closing also ends a wait that ran too long
    except OSError:
        pass
    if t.is_alive() or "result" not in box:
        why = "it didn't answer in time" if t.is_alive() else "it didn't answer as Blender MCP's add-on does"
        raise BlenderError(f"Something is listening on port {p}, but {why}.")
    return {"ok": True, "port": p, "scene": _scene(box["result"])}


def handle(body) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "blender_mcp"})
    if op == "command":
        from api import real_app_bridge
        return real_app_bridge.handle_http("control", {"app": "blender_mcp", "action": "command", "params": body})
    try:
        if op == "status":
            return status(), 200
        if op == "check":
            return check(), 200
    except BlenderError as e:
        return {"error": str(e)}, 400
    return {"error": "Unknown op"}, 400
