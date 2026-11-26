"""Stage 2.2 tests for Open Design reverse proxy, origin-root handling, and Core integration."""
from __future__ import annotations

import http.server
import io
import json
import os
import threading
import urllib.parse
from typing import Any

import pytest

from api import agent_registry, opendesign_proxy


class _FakeHandler:
    def __init__(
        self,
        path: str,
        method: str = "GET",
        headers: dict[str, str] | None = None,
        body: bytes = b"",
    ) -> None:
        self.path = path
        self.command = method
        self.headers = dict(headers or {})
        if body and "Content-Length" not in self.headers:
            self.headers["Content-Length"] = str(len(body))
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status: int | None = None
        self.resp_headers: list[tuple[str, str]] = []
        self.close_connection = False

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status = code

    def send_header(self, k: str, v: str) -> None:
        self.resp_headers.append((k, v))

    def end_headers(self) -> None:
        pass

    def header_map(self) -> dict[str, str]:
        return {k.lower(): v for k, v in self.resp_headers}


@pytest.fixture
def fake_opendesign(monkeypatch):
    seen: list[dict[str, Any]] = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def _record(self):
            ln = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(ln) if ln > 0 else b""
            seen.append({
                "method": self.command,
                "path": self.path,
                "host": self.headers.get("Host"),
                "origin": self.headers.get("Origin"),
                "cookie": self.headers.get("Cookie"),
                "authorization": self.headers.get("Authorization"),
                "owner": self.headers.get("X-Assimilis-Owner"),
                "body": raw,
            })
            return raw

        def do_GET(self):
            self._record()
            if self.path == "/":
                body = (
                    b'<!DOCTYPE html><html><head>'
                    b'<link rel="stylesheet" href="/_next/static/chunks/app.css"/>'
                    b'<link rel="icon" href="/app-icon.png"/>'
                    b'</head><body><div data-testid="entry-cloud-signin-tip">Sign in</div><h1>OpenDesign</h1></body></html>'
                )
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Set-Cookie", "od_session=should_be_stripped")
                self.send_header("X-Frame-Options", "DENY")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path == "/api/app-config":
                body = json.dumps({"config": {"agentId": "antigravity", "onboardingCompleted": True}}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path == "/_next/static/chunks/app.css":
                body = b'body{background:url("/reference-assets/bg.png")}'
                self.send_response(200)
                self.send_header("Content-Type", "text/css")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path == "/api/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()
                self.wfile.write(b"data: {\"ok\":true}\n\n")
                self.wfile.flush()
                return
            self.send_response(404)
            self.end_headers()

        def do_PATCH(self):
            raw = self._record()
            body = json.dumps({"patched": True, "received": json.loads(raw.decode() or "{}")}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    monkeypatch.setenv("ASSIMILIS_OPENDESIGN_HOST", "127.0.0.1")
    monkeypatch.setenv("ASSIMILIS_OPENDESIGN_PORT", str(port))
    monkeypatch.setenv("ASSIMILIS_OPENDESIGN_DAEMON_PORT", str(port))
    monkeypatch.setenv("ASSIMILIS_OPENDESIGN_AUTO_SPAWN", "0")
    try:
        yield port, seen
    finally:
        srv.shutdown()
        srv.server_close()


def test_design_redirect_and_html_bridge(fake_opendesign):
    port, seen = fake_opendesign

    # /design -> 302 /design/
    h0 = _FakeHandler("/design")
    assert opendesign_proxy.proxy_http(h0, "GET", urllib.parse.urlparse("/design")) is True
    assert h0.status == 302
    assert h0.header_map()["location"] == "/design/"

    # /assimilis/design -> 302 /assimilis/design/
    h0a = _FakeHandler("/assimilis/design")
    assert opendesign_proxy.proxy_http(h0a, "GET", urllib.parse.urlparse("/design")) is True
    assert h0a.status == 302
    assert h0a.header_map()["location"] == "/assimilis/design/"

    # /design/ rewrites HTML, hides cloud sign-in tip, strips Assimilis cookies/owner headers & Set-Cookie
    h1 = _FakeHandler(
        "/design/",
        headers={
            "Cookie": "assimilis_session=secret_cookie",
            "Authorization": "Bearer secret",
            "X-Assimilis-Owner": "owner",
        },
    )
    assert opendesign_proxy.proxy_http(h1, "GET", urllib.parse.urlparse("/design/")) is True
    assert h1.status == 200
    hdrs = h1.header_map()
    assert "set-cookie" not in hdrs
    assert hdrs["x-frame-options"] == "SAMEORIGIN"
    body = h1.wfile.getvalue().decode("utf-8")
    # Next.js Turbopack requires native /_next/ chunk paths (served behind Assimilis login via root fallback).
    assert 'href="/_next/static/chunks/app.css"' in body
    assert 'href="/app-icon.png"' in body
    assert "entry-cloud-signin-tip" in body
    assert "assimilis-opendesign-bridge" in body
    assert opendesign_proxy.is_root_asset_path("/fonts/AlbertSans-VariableFont_wght.ttf") is True

    assert len(seen) == 1
    assert seen[0]["path"] == "/"
    assert seen[0]["cookie"] is None
    assert seen[0]["authorization"] is None
    assert seen[0]["owner"] is None
    assert seen[0]["host"] == f"127.0.0.1:{port}"
    assert seen[0]["origin"] == f"http://127.0.0.1:{port}"


def test_design_api_css_sse_and_root_fallback(fake_opendesign):
    port, seen = fake_opendesign

    # /design/api/app-config forwards to /api/app-config (zero collision with Assimilis /api/*)
    h_api = _FakeHandler("/design/api/app-config")
    assert opendesign_proxy.proxy_http(h_api, "GET", urllib.parse.urlparse("/design/api/app-config")) is True
    assert h_api.status == 200
    data = json.loads(h_api.wfile.getvalue().decode("utf-8"))
    assert data["config"]["agentId"] == "antigravity"

    # CSS rewrite under /design/_next/...
    h_css = _FakeHandler("/design/_next/static/chunks/app.css")
    assert opendesign_proxy.proxy_http(h_css, "GET", urllib.parse.urlparse("/design/_next/static/chunks/app.css")) is True
    assert h_css.status == 200
    assert '/design/reference-assets/bg.png' in h_css.wfile.getvalue().decode("utf-8")

    # Root asset fallback (/_next/*) works too
    h_root = _FakeHandler("/_next/static/chunks/app.css")
    assert opendesign_proxy.proxy_http(h_root, "GET", urllib.parse.urlparse("/_next/static/chunks/app.css")) is True
    assert h_root.status == 200
    assert opendesign_proxy.is_root_asset_path("/_next/static/chunks/app.css") is True
    assert opendesign_proxy.is_root_asset_path("/api/sessions") is False

    # SSE stream passes through with X-Accel-Buffering: no
    h_sse = _FakeHandler("/design/api/events", headers={"Accept": "text/event-stream"})
    assert opendesign_proxy.proxy_http(h_sse, "GET", urllib.parse.urlparse("/design/api/events")) is True
    assert h_sse.status == 200
    assert h_sse.header_map().get("x-accel-buffering") == "no"
    assert b'data: {"ok":true}' in h_sse.wfile.getvalue()

    # Core model sync + status
    st = opendesign_proxy.status()
    assert st["running"] is True
    assert st["url"] == "/design/"
    patched = opendesign_proxy.apply_core_model("@antigravity:claude-opus-5-5-high")
    assert patched["live_patched"] is True
    assert patched["agentId"] == "antigravity"
    assert patched["model"] == "claude-opus-5-5-high"


def test_opendesign_registered_live_in_agent_registry():
    spec = agent_registry.AGENT_BY_ID["opendesign"]
    assert spec["engine"] is True
    assert spec["url"] == "../design/"
    assert spec["delegatable"] is True
