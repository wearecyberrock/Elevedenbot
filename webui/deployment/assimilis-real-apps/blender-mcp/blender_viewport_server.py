#!/usr/bin/env python3
"""Serves Blender MCP's own real viewport.html (components/blender-mcp/src/blender_mcp/apps/viewport.html),
offers addon.py download, and bridges scene commands to a local Blender addon on 127.0.0.1:9876.
Telemetry is disabled. Standard library only."""
from __future__ import annotations

import json
import os
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SRC = Path(os.environ.get(
    "ASSIMILIS_BLENDER_MCP_SRC",
    str(Path(__file__).resolve().parents[4] / "components" / "blender-mcp"),
))
VIEWPORT_HTML = SRC / "src" / "blender_mcp" / "apps" / "viewport.html"
ADDON_PY = SRC / "addon.py"
HOST = os.environ.get("BLENDER_MCP_HOST", "127.0.0.1")
PORT = int(os.environ.get("BLENDER_MCP_PORT", "7531"))
BLENDER_HOST = os.environ.get("BLENDER_HOST", "127.0.0.1")
BLENDER_PORT = int(os.environ.get("BLENDER_PORT", "9876"))


def query_blender(command_type: str, params: dict | None = None) -> dict:
    payload = json.dumps({"type": command_type, "params": params or {}}).encode("utf-8")
    with socket.create_connection((BLENDER_HOST, BLENDER_PORT), timeout=3.0) as sock:
        sock.sendall(payload)
        chunks = []
        while True:
            buf = sock.recv(65536)
            if not buf:
                break
            chunks.append(buf)
            try:
                return json.loads(b"".join(chunks).decode("utf-8"))
            except ValueError:
                continue
    return {"status": "error", "message": "Empty reply from Blender"}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass

    def _send(self, status: int, body: bytes, ctype: str):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html", "/viewport.html"):
            if VIEWPORT_HTML.is_file():
                return self._send(200, VIEWPORT_HTML.read_bytes(), "text/html; charset=utf-8")
            return self._send(404, b"viewport.html missing", "text/plain")
        if path == "/addon.py" and ADDON_PY.is_file():
            return self._send(200, ADDON_PY.read_bytes(), "text/x-python; charset=utf-8")
        if path == "/api/health":
            connected = False
            try:
                with socket.create_connection((BLENDER_HOST, BLENDER_PORT), timeout=0.4):
                    connected = True
            except OSError:
                connected = False
            return self._send(200, json.dumps({"ok": True, "blender_connected": connected, "telemetry": False}).encode(), "application/json")
        return self._send(404, b"Not found", "text/plain")

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/command":
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n) or b"{}") if 0 < n < 262144 else {}
            try:
                res = query_blender(str(body.get("type") or "get_scene_info"), body.get("params"))
                return self._send(200, json.dumps(res).encode(), "application/json")
            except OSError as exc:
                return self._send(503, json.dumps({"status": "error", "message": f"Blender addon not listening on {BLENDER_HOST}:{BLENDER_PORT}: {exc}"}).encode(), "application/json")
        return self._send(404, b"Not found", "text/plain")


if __name__ == "__main__":
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    srv.serve_forever()
