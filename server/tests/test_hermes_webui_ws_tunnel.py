"""The /hermes-ui WebSocket tunnel (api/hermes_webui_proxy._proxy_websocket) must answer the upgrade.

Its relay started with handler.rfile.peek(0) on a blocking socket. With nothing buffered, peek() read the client
socket and waited for the browser, which was itself waiting for the 101 reply: every Hermes WebUI socket
(/api/pty, /api/ws, /api/events) hung, so the Chat tab never accepted input and the side panel never connected.
"""
from __future__ import annotations

import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import hermes_webui_proxy as proxy  # noqa: E402


def _fake_upstream() -> tuple[socket.socket, list[bytes]]:
    """A one-shot upstream that answers any upgrade with 101, then echoes one frame's bytes back."""
    srv = socket.create_server(("127.0.0.1", 0))
    seen: list[bytes] = []

    def serve():
        conn, _ = srv.accept()
        with conn:
            req = b""
            while b"\r\n\r\n" not in req:
                chunk = conn.recv(4096)
                if not chunk:
                    return
                req += chunk
            seen.append(req)
            conn.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
            data = conn.recv(4096)
            if data:
                conn.sendall(b"echo:" + data)

    threading.Thread(target=serve, daemon=True).start()
    return srv, seen


def test_the_upgrade_is_answered_without_waiting_for_the_browser(monkeypatch):
    upstream, seen = _fake_upstream()
    monkeypatch.setattr(proxy, "HOST", "127.0.0.1")
    monkeypatch.setattr(proxy, "PORT", upstream.getsockname()[1])

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def do_GET(self):
            proxy._proxy_websocket(self, self.path[len("/hermes-ui"):], "/hermes-ui")

        def log_message(self, *args):
            pass

    front = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=front.serve_forever, daemon=True).start()
    try:
        client = socket.create_connection(front.server_address, timeout=5)
        client.sendall(b"GET /hermes-ui/api/ws?token=t HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\n"
                       b"Connection: Upgrade\r\nSec-WebSocket-Key: a2V5\r\nSec-WebSocket-Version: 13\r\n\r\n")
        head = client.recv(4096)          # before the fix: socket.timeout, the tunnel never forwarded the upgrade
        assert head.startswith(b"HTTP/1.1 101")
        assert seen and seen[0].startswith(b"GET /api/ws?token=t HTTP/1.1")
        assert b"X-Forwarded-Prefix: /hermes-ui" in seen[0]

        client.sendall(b"frame")          # the relay carries bytes both ways after the upgrade
        assert client.recv(4096) == b"echo:frame"
        client.close()
    finally:
        front.shutdown()
        front.server_close()
        upstream.close()


def test_the_page_shim_keeps_the_websocket_and_eventsource_constants():
    """The proxy wraps WebSocket/EventSource so socket URLs gain the /hermes-ui prefix. Hermes checks
    ws.readyState === WebSocket.OPEN: a wrapper without the static constants made that `=== undefined`, so the chat
    side panel reported 'no WebSocket open within 15000 ms' on every connect."""
    import json
    import re
    import shutil
    import subprocess

    import pytest

    html = proxy._rewrite_html(b"<html><head></head><body></body></html>", "csrf").decode("utf-8")
    script = re.search(r"<head><script[^>]*>(.*?)</script>", html, re.S).group(1)
    assert '["CONNECTING","OPEN","CLOSING","CLOSED"]' in script

    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    harness = """
const vm = require('vm');
class WS { constructor(u, p) { this.url = u; } }
Object.assign(WS, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
class ES { constructor(u) { this.url = u; } }
Object.assign(ES, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });
const window = { WebSocket: WS, EventSource: ES, fetch: () => null };
function XMLHttpRequest() {} XMLHttpRequest.prototype.open = () => {}; XMLHttpRequest.prototype.send = () => {};
const ctx = { window, location: { href: 'http://h/hermes-ui/chat', host: 'h', origin: 'http://h', pathname: '/hermes-ui/chat' },
  document: { cookie: '', querySelector: () => null }, URL, Headers: class { has() { return true } set() {} },
  XMLHttpRequest, fetch: () => null };
ctx.window.location = ctx.location; ctx.window.document = ctx.document;
vm.runInNewContext(process.argv[1], ctx);
const W = ctx.window.WebSocket, E = ctx.window.EventSource;
console.log(JSON.stringify({ ws: [W.CONNECTING, W.OPEN, W.CLOSING, W.CLOSED], es: [E.CONNECTING, E.OPEN, E.CLOSED],
  url: new W('ws://h/api/ws').url }));
"""
    out = subprocess.run([node, "-e", harness, script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    got = json.loads(out.stdout.strip().splitlines()[-1])
    assert got["ws"] == [0, 1, 2, 3] and got["es"] == [0, 1, 2]
    assert got["url"] == "ws://h/hermes-ui/api/ws"
