"""Assimilis V2 T3 Code integration tests: proxy rewrite, bearer auth injection, WebSocket, and Core wiring."""
from __future__ import annotations

import http.server
import io
import json
import socket
import socketserver
import threading
from pathlib import Path
from urllib.parse import urlparse

import pytest

REPO = Path(__file__).resolve().parents[2]


class _StandInT3:
    """Minimal loopback T3 Code server stub exercising HTML/CSS/JS/API/Bearer auth."""

    def __init__(self):
        self.received: list[tuple[str, str, dict[str, str], bytes]] = []
        self.expected_token = "tok_test_assimilis_t3_1234567890abcdef"
        parent = self

        class _H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _record(self):
                n = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(n) if n else b""
                parent.received.append((self.command, self.path, dict(self.headers.items()), body))
                return body

            def do_GET(self):
                self._record()
                if self.path == "/":
                    html = (
                        b'<!doctype html><html><head><title>T3 Code</title>'
                        b'<link rel="icon" href="/favicon.svg">'
                        b'<link rel="manifest" href="/manifest.webmanifest" />'
                        b'<script type="module" src="/assets/index-t3.js"></script>'
                        b'<link rel="stylesheet" href="/assets/index-t3.css"></head>'
                        b'<body><div id="root"></div></body></html>'
                    )
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(html)))
                    self.send_header("X-Frame-Options", "DENY")
                    self.send_header("Set-Cookie", "t3_session=secret; Path=/")
                    self.end_headers()
                    self.wfile.write(html)
                    return
                if self.path == "/assets/index-t3.css":
                    css = b'@font-face{src:url(/assets/Font.woff2)}body{background:url("/assets/bg.png")}'
                    self.send_response(200)
                    self.send_header("Content-Type", "text/css")
                    self.send_header("Content-Length", str(len(css)))
                    self.end_headers()
                    self.wfile.write(css)
                    return
                if self.path == "/assets/index-t3.js":
                    js = b'const deps=["assets/main-abc.js","assets/main-abc.css"];const w="/assets/worker-t3.js";function r(h){return CR({routeTree:RT,history:h});}'
                    self.send_response(200)
                    self.send_header("Content-Type", "application/javascript; charset=utf-8")
                    self.send_header("Content-Length", str(len(js)))
                    self.end_headers()
                    self.wfile.write(js)
                    return
                if self.path == "/manifest.webmanifest":
                    man = json.dumps({
                        "id": "/", "start_url": "/", "scope": "/",
                        "icons": [{"src": "/apple-touch-icon.png", "sizes": "180x180"}],
                    }).encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/manifest+json")
                    self.send_header("Content-Length", str(len(man)))
                    self.end_headers()
                    self.wfile.write(man)
                    return
                if self.path == "/api/auth/session":
                    auth = self.headers.get("Authorization", "")
                    ok = auth == f"Bearer {parent.expected_token}"
                    payload = json.dumps({"authenticated": ok}).encode("utf-8")
                    self.send_response(200 if ok else 401)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(payload)))
                    self.end_headers()
                    self.wfile.write(payload)
                    return
                self.send_response(404)
                self.end_headers()

            def do_POST(self):
                body = self._record()
                resp = json.dumps({"ok": True, "path": self.path, "len": len(body)}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(resp)))
                self.end_headers()
                self.wfile.write(resp)

        class _Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
            daemon_threads = True

        self.srv = _Server(("127.0.0.1", 0), _H)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *args):
        self.srv.shutdown()
        self.srv.server_close()


class _FakeHandler:
    def __init__(self, method: str = "GET", headers: dict[str, str] | None = None, body: bytes = b""):
        self.command = method
        self.headers = headers or {}
        if body and "Content-Length" not in self.headers:
            self.headers["Content-Length"] = str(len(body))
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status = 0
        self.out_headers: list[tuple[str, str]] = []
        self.close_connection = False

    def send_response(self, code: int):
        self.status = code

    def send_header(self, k: str, v: str):
        self.out_headers.append((k, v))

    def end_headers(self):
        pass


def test_t3code_proxy_rewrites_html_css_js_and_injects_bearer(monkeypatch):
    from api import t3code_proxy

    with _StandInT3() as stub:
        monkeypatch.setattr(t3code_proxy, "HOST", "127.0.0.1")
        monkeypatch.setattr(t3code_proxy, "PORT", stub.port)
        monkeypatch.setattr(t3code_proxy, "_bearer_token", lambda force_refresh=False: stub.expected_token)
        monkeypatch.setattr(t3code_proxy, "_csrf_token_for_handler", lambda _h: "csrf-t3-token")

        # Bare /t3code redirects to /t3code/
        h_redir = _FakeHandler("GET")
        assert t3code_proxy.proxy_http(h_redir, "GET", urlparse("/t3code"))
        assert h_redir.status == 302
        assert dict(h_redir.out_headers).get("Location") == "/t3code/"

        # HTML rewritten, X-Frame-Options overridden, Set-Cookie stripped, bridge injected
        h_html = _FakeHandler("GET", {"Cookie": "assimilis_session=secret_cookie"})
        assert t3code_proxy.proxy_http(h_html, "GET", urlparse("/t3code/"))
        assert h_html.status == 200
        hdrs = {k.lower(): v for k, v in h_html.out_headers}
        assert hdrs.get("x-frame-options") == "SAMEORIGIN"
        assert "set-cookie" not in hdrs
        html = h_html.wfile.getvalue().decode("utf-8")
        assert 'src="/t3code/assets/index-t3.js"' in html
        assert 'href="/t3code/assets/index-t3.css"' in html
        assert 'href="/t3code/favicon.svg"' in html
        assert 'href="/t3code/manifest.webmanifest" crossorigin="use-credentials"' in html
        assert 'id="assimilis-t3code-bridge"' in html
        assert "csrf-t3-token" in html
        assert "window.WebSocket" in html
        # Assimilis cookie stripped before upstream
        _, _, up_headers, _ = stub.received[-1]
        assert "Cookie" not in up_headers and "cookie" not in up_headers
        assert up_headers.get("Authorization") == f"Bearer {stub.expected_token}"

        # CSS & JS asset rewriting
        h_css = _FakeHandler("GET")
        assert t3code_proxy.proxy_http(h_css, "GET", urlparse("/t3code/assets/index-t3.css"))
        css = h_css.wfile.getvalue().decode("utf-8")
        assert "url(/t3code/assets/Font.woff2)" in css
        assert 'url("/t3code/assets/bg.png")' in css

        h_js = _FakeHandler("GET")
        assert t3code_proxy.proxy_http(h_js, "GET", urlparse("/t3code/assets/index-t3.js"))
        js_out = h_js.wfile.getvalue().decode("utf-8")
        assert '"/t3code/assets/worker-t3.js"' in js_out
        assert '"t3code/assets/main-abc.js"' in js_out
        assert '"t3code/assets/main-abc.css"' in js_out
        assert "basepath:" in js_out and "/t3code" in js_out

        h_man = _FakeHandler("GET")
        assert t3code_proxy.proxy_http(h_man, "GET", urlparse("/t3code/manifest.webmanifest"))
        man_out = json.loads(h_man.wfile.getvalue().decode("utf-8"))
        assert man_out["start_url"] == "/t3code/"
        assert man_out["icons"][0]["src"] == "/t3code/apple-touch-icon.png"

        # Server-side bearer auth authenticates /t3code/api/auth/session
        h_auth = _FakeHandler("GET")
        assert t3code_proxy.proxy_http(h_auth, "GET", urlparse("/t3code/api/auth/session"))
        assert h_auth.status == 200
        assert json.loads(h_auth.wfile.getvalue().decode("utf-8")) == {"authenticated": True}

        # POST forwarded cleanly
        h_post = _FakeHandler("POST", {"Content-Type": "application/json"}, b'{"hello":"t3"}')
        assert t3code_proxy.proxy_http(h_post, "POST", urlparse("/t3code/api/test"))
        assert h_post.status == 200
        assert json.loads(h_post.wfile.getvalue().decode("utf-8"))["path"] == "/api/test"


def test_t3code_unavailable_returns_503_cleanly(monkeypatch):
    from api import t3code_proxy

    monkeypatch.setattr(t3code_proxy, "ensure_local_server", lambda: (False, "t3 not installed"))
    h = _FakeHandler("GET", {"Accept": "application/json"})
    assert t3code_proxy.proxy_http(h, "GET", urlparse("/t3code/"))
    assert h.status == 503
    assert json.loads(h.wfile.getvalue().decode("utf-8"))["available"] is False


def test_t3code_registered_in_core_registry_shell_and_tools():
    from api import agent_registry

    agent = agent_registry.get_agent("t3code")
    assert agent is not None
    assert agent["category"] == "coding"
    assert agent["url"] == "../t3code/"
    assert agent_registry.resolve_agent_id("t3") == "t3code"

    cmd_js = (REPO / "server" / "static" / "assimilis-command.js").read_text(encoding="utf-8")
    assert "id: 't3code'" in cmd_js and "url: '../t3code/'" in cmd_js
    shell_js = (REPO / "server" / "static" / "assimilis-shell.js").read_text(encoding="utf-8")
    assert "id: 't3code'" in shell_js and "'/t3code/'" in shell_js
    tools = json.loads((REPO / "server" / "static" / "assimilis-tools.json").read_text(encoding="utf-8"))
    t3_tools = [t for t in tools.get("tools", []) if t.get("id") == "t3code"]
    assert t3_tools and t3_tools[0]["url"] == "/t3code/"
