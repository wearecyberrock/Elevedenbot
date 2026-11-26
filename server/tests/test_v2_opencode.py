"""Assimilis V2 Stage 2.1 tests: OpenCode full web app proxy (/opencode/*) + model from the Core."""
from __future__ import annotations

import io
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

REPO = Path(__file__).resolve().parents[2]


class _StandInOpenCode:
    def __init__(self):
        self.calls: list[dict] = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *a): pass

            def _record(self, method: str):
                n = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(n) if n > 0 else b""
                body = None
                if raw:
                    try:
                        body = json.loads(raw.decode("utf-8"))
                    except ValueError:
                        body = raw.decode("utf-8", errors="replace")
                outer.calls.append({"method": method, "path": self.path, "body": body})
                return body

            def do_GET(self):
                self._record("GET")
                if self.path == "/":
                    html = (
                        b'<!doctype html><html><head><title>OpenCode</title>'
                        b'<link rel="icon" href="/favicon-v3.svg">'
                        b'<link rel="manifest" href="/site.webmanifest" />'
                        b'<script type="module" src="/assets/index-abc.js"></script>'
                        b'<link rel="stylesheet" href="/assets/index-abc.css"></head>'
                        b'<body><div id="root"></div></body></html>'
                    )
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Set-Cookie", "upstream_leak=1")
                    self.send_header("X-Frame-Options", "DENY")
                    self.send_header("Content-Length", str(len(html)))
                    self.end_headers()
                    self.wfile.write(html)
                    return
                if self.path == "/assets/index-abc.css":
                    css = b"@font-face{src:url(/assets/Inter.ttf),url(\"/assets/JetBrains.woff2\")}"
                    self.send_response(200)
                    self.send_header("Content-Type", "text/css; charset=utf-8")
                    self.send_header("Content-Length", str(len(css)))
                    self.end_headers()
                    self.wfile.write(css)
                    return
                if self.path == "/assets/index-abc.js":
                    js = b'const w="/assets/worker-123.js";function Q(){const r=window.location.pathname.replace(/^\\/+/, "/")+window.location.search;return r;}'
                    self.send_response(200)
                    self.send_header("Content-Type", "application/javascript; charset=utf-8")
                    self.send_header("Content-Length", str(len(js)))
                    self.end_headers()
                    self.wfile.write(js)
                    return
                if self.path == "/event":
                    ev = b"data: {\"type\":\"server.connected\"}\n\n"
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("Content-Length", str(len(ev)))
                    self.end_headers()
                    self.wfile.write(ev)
                    return
                out = json.dumps({"ok": True, "path": self.path}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            def do_POST(self):
                body = self._record("POST")
                out = json.dumps({"id": "ses-v2-1", "received": body}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            def do_PATCH(self):
                body = self._record("PATCH")
                out = json.dumps({"ok": True, "patched": body}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            def do_PUT(self):
                body = self._record("PUT")
                out = json.dumps({"ok": True, "put": body}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()


class _FakeHandler:
    def __init__(self, method: str = "GET", headers: dict | None = None, body: bytes = b""):
        self.command = method
        self.headers = dict(headers or {})
        if body:
            self.headers.setdefault("Content-Length", str(len(body)))
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status = 0
        self.out_headers: list[tuple[str, str]] = []
        self.close_connection = False

    def send_response(self, status: int):
        self.status = status

    def send_header(self, k: str, v: str):
        self.out_headers.append((k, v))

    def end_headers(self):
        pass


def test_core_model_syncs_to_opencode_live_and_runtime_config(tmp_path, monkeypatch):
    from api import agent_models, opencode_proxy

    standin = _StandInOpenCode()
    try:
        monkeypatch.setattr(opencode_proxy, "HOST", "127.0.0.1")
        monkeypatch.setattr(opencode_proxy, "PORT", standin.port)
        monkeypatch.setenv("ASSIMILIS_AGENT_MODELS_FILE", str(tmp_path / "agent_models.json"))
        monkeypatch.setenv("ASSIMILIS_CODE_RUNTIME_CONFIG", str(tmp_path / "opencode.json"))
        monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
        monkeypatch.setattr(opencode_proxy, "assimilis_keys", lambda: {})
        monkeypatch.setattr(opencode_proxy, "build_assimilis_providers", lambda api_key=None: {
            "assimilis-text": {
                "npm": "@ai-sdk/openai-compatible",
                "name": "Assimilis · Text",
                "options": {"baseURL": "http://127.0.0.1:8790/api/public/assimilis/v1", "apiKey": api_key or "asim_test"},
                "models": {"@antigravity:claude-sonnet-4-6": {"name": "Claude Sonnet 4.6"}},
            }
        })

        # 1. Choosing an Antigravity model on the Core updates agent_models.json and patches OpenCode live
        res, code = agent_models.handle({"agent": "opencode", "model": "claude-sonnet-4-6", "provider": "antigravity"})
        assert code == 200 and res["ok"]
        applied = opencode_proxy.apply_core_model()
        assert applied["source"] == "core"
        assert applied["opencode"] == "assimilis-text/@antigravity:claude-sonnet-4-6"
        assert applied["live_patched"] is True

        # 2. Runtime opencode.json persisted with mode 0600 and the Core's model
        cfg_file = tmp_path / "opencode.json"
        assert cfg_file.is_file()
        assert (cfg_file.stat().st_mode & 0o777) == 0o600
        cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
        assert cfg["model"] == "assimilis-text/@antigravity:claude-sonnet-4-6"

        # 3. Live stand-in OpenCode received PATCH /config with the Core's model
        patches = [c for c in standin.calls if c["method"] == "PATCH" and c["path"] == "/config"]
        assert patches and patches[-1]["body"]["model"] == "assimilis-text/@antigravity:claude-sonnet-4-6"

        # 4. assimilis_model() reflects the Core's OpenCode override
        assert opencode_proxy.assimilis_model()["opencode"] == "assimilis-text/@antigravity:claude-sonnet-4-6"
    finally:
        standin.close()


def test_opencode_web_proxy_rewrites_html_streams_sse_and_forwards_post(monkeypatch):
    from api import opencode_proxy

    standin = _StandInOpenCode()
    try:
        monkeypatch.setattr(opencode_proxy, "HOST", "127.0.0.1")
        monkeypatch.setattr(opencode_proxy, "PORT", standin.port)
        monkeypatch.setattr(opencode_proxy, "_sync_on_open_soon", lambda: None)
        monkeypatch.setattr(opencode_proxy, "_csrf_token_for_handler", lambda h: "csrf-v2-token")

        # Redirect /opencode -> /opencode/
        h_redir = _FakeHandler("GET")
        assert opencode_proxy.proxy_http(h_redir, "GET", urlparse("/opencode"))
        assert h_redir.status == 302
        assert dict(h_redir.out_headers)["Location"] == "/opencode/"

        # HTML page rewrites assets, injects prefix+CSRF shim, blocks upstream Set-Cookie & DENY XFO
        h_html = _FakeHandler("GET")
        assert opencode_proxy.proxy_http(h_html, "GET", urlparse("/opencode/"))
        assert h_html.status == 200
        hdr_map = {k.lower(): v for k, v in h_html.out_headers}
        assert "set-cookie" not in hdr_map
        assert hdr_map["x-frame-options"] == "SAMEORIGIN"
        assert hdr_map["content-security-policy"] == "frame-ancestors 'self'"
        html = h_html.wfile.getvalue().decode("utf-8")
        assert 'src="/opencode/assets/index-abc.js"' in html
        assert 'href="/opencode/assets/index-abc.css"' in html
        assert 'href="/opencode/favicon-v3.svg"' in html
        assert 'href="/opencode/site.webmanifest" crossorigin="use-credentials"' in html
        assert 'id="assimilis-opencode-bridge"' in html
        assert "csrf-v2-token" in html
        assert "instanceof URL" in html
        assert "HTMLLinkElement.prototype" in html
        assert '"pushState","replaceState"' in html
        assert "window.Worker" in html

        # CSS font URLs rewritten under /opencode/assets/
        h_css = _FakeHandler("GET")
        assert opencode_proxy.proxy_http(h_css, "GET", urlparse("/opencode/assets/index-abc.css"))
        assert h_css.status == 200
        css = h_css.wfile.getvalue().decode("utf-8")
        assert "url(/opencode/assets/Inter.ttf)" in css
        assert 'url("/opencode/assets/JetBrains.woff2")' in css

        # JS Solid Router pathname expression strips both /assimilis/opencode and /opencode mount prefixes,
        # and rewrites hardcoded /assets/ strings (workers, sprites, icons) under /opencode/assets/.
        h_js = _FakeHandler("GET")
        assert opencode_proxy.proxy_http(h_js, "GET", urlparse("/opencode/assets/index-abc.js"))
        assert h_js.status == 200
        js = h_js.wfile.getvalue().decode("utf-8")
        assert r"/^\/assimilis\/opencode(?=\/|$)/" in js
        assert r"/^\/opencode(?=\/|$)/" in js
        assert '"/opencode/assets/worker-123.js"' in js

        # SSE stream (/opencode/event) streams cleanly
        h_sse = _FakeHandler("GET", {"Accept": "text/event-stream"})
        assert opencode_proxy.proxy_http(h_sse, "GET", urlparse("/opencode/event"))
        assert h_sse.status == 200
        assert b"server.connected" in h_sse.wfile.getvalue()

        # POST /opencode/session forwards body cleanly
        h_post = _FakeHandler("POST", {"Content-Type": "application/json"}, json.dumps({"title": "Stage 2"}).encode("utf-8"))
        assert opencode_proxy.proxy_http(h_post, "POST", urlparse("/opencode/session"))
        assert h_post.status == 200
        reply = json.loads(h_post.wfile.getvalue().decode("utf-8"))
        assert reply["id"] == "ses-v2-1" and reply["received"]["title"] == "Stage 2"
    finally:
        standin.close()


def test_core_command_points_opencode_to_full_app():
    cmd_js = (REPO / "server" / "static" / "assimilis-command.js").read_text(encoding="utf-8")
    assert "id: 'opencode', label: 'OpenCode', info: 'Coding agent', url: '../opencode/', engine: true" in cmd_js
    shell_js = (REPO / "server" / "static" / "assimilis-shell.js").read_text(encoding="utf-8")
    assert "id: 'opencode'" in shell_js and "'/opencode/'" in shell_js and "realApp: 'opencode'" not in shell_js
    notes_js = (REPO / "server" / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    assert "openShellTabOrWindow('opencode', '/opencode/')" in notes_js
    assert ":8443/" not in notes_js.split("ocOpenFull()", 1)[1][:220]
    tools = json.loads((REPO / "server" / "static" / "assimilis-tools.json").read_text(encoding="utf-8"))
    oc_tools = [t for t in tools.get("tools", []) if t.get("id") == "opencode"]
    assert oc_tools and oc_tools[0]["url"] == "/opencode/"


def test_opencode_excludes_embedding_provider_and_defaults_to_auto(tmp_path, monkeypatch):
    from api import assimilis_provider, model_catalog, opencode_proxy

    monkeypatch.setenv("ASSIMILIS_CODE_RUNTIME_CONFIG", str(tmp_path / "opencode.json"))
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setattr(model_catalog, "catalog", lambda force=False: {
        "types": [
            {"id": "text", "label": "Text"},
            {"id": "code", "label": "Code"},
            {"id": "embedding", "label": "Embedding"},
        ],
        "models": [
            {"key": "t1", "label": "Flash", "provider": "Antigravity", "type": "text", "runs": {"hermes": "@antigravity:gemini-3.8-flash-high"}},
            {"key": "e1", "label": "Embed 2", "provider": "Google", "type": "embedding", "runs": {"opencode": "google/gemini-embedding-2"}},
        ],
    })
    provs = opencode_proxy.build_assimilis_providers(base_url="http://127.0.0.1:8790/api/public/assimilis/v1", api_key="k")
    assert "assimilis-text" in provs
    assert "assimilis-embedding" not in provs
    assert provs["assimilis-text"]["models"]["@antigravity:gemini-3.8-flash-high"]["reasoning"] is True
    assert provs["assimilis-text"]["models"]["@antigravity:gemini-3.8-flash-high"]["interleaved"] == {"field": "reasoning_content"}
    written = opencode_proxy.write_runtime_opencode_config(provs, default_model="")
    cfg = json.loads(Path(written).read_text(encoding="utf-8"))
    assert cfg["model"] == "assimilis-text/auto"

    # Fast-fail guard in assimilis_provider must disable Hermes's 5-cycle auto-recovery hang and cap retries
    src = (REPO / "server" / "api" / "assimilis_provider.py").read_text(encoding="utf-8")
    assert "agent._auto_recovery_cycles = 0" in src
    assert "agent._api_max_retries = 1" in src
    assert "ProviderError(503" in src

    # Display-name providers like "Google Antigravity (OAuth)" normalize cleanly for OpenCode refs
    assert opencode_proxy._to_opencode_ref("gemini-3.8-flash-high", "Google Antigravity (OAuth)") == "assimilis-text/@antigravity:gemini-3.8-flash-high"
