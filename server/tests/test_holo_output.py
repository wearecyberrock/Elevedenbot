"""Tests for Hermes WebUI reverse proxy (/hermes-ui/*), Bot Kit dashboard plugins,
and Iron Man / JARVIS Holo Output object & hud_display 3D/HTML/audio support.
"""
from __future__ import annotations

import http.server
import json
import socketserver
import sys
import threading
import urllib.request
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SERVER_DIR = REPO_ROOT / "server"
HERMES_DIR = REPO_ROOT / "hermes-agent"
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))


def test_botkit_dashboard_plugins_bundled_with_manifests_and_license():
    plugins_dir = SERVER_DIR / "hermes-plugins"
    for name in ("remote-cua", "slack-check", "slack-connect"):
        manifest_path = plugins_dir / name / "dashboard" / "manifest.json"
        api_path = plugins_dir / name / "dashboard" / "plugin_api.py"
        assert manifest_path.is_file(), f"Missing dashboard manifest for {name}"
        assert api_path.is_file(), f"Missing dashboard plugin_api.py for {name}"
        assert (plugins_dir / name / "LICENSE").is_file(), f"Missing MIT LICENSE for {name}"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        assert manifest.get("name"), f"Dashboard manifest for {name} has no name"
    # slack-connect requires its common package beside dashboard/
    assert (plugins_dir / "slack-connect" / "common" / "config.py").is_file()


def test_hermes_dashboard_discovery_finds_bundled_botkit_plugins():
    """Verify Hermes v0.23.3's own dashboard plugin discovery finds all 3 Bot Kit dashboard plugins."""
    pytest.importorskip("fastapi")
    if str(HERMES_DIR) not in sys.path:
        sys.path.insert(0, str(HERMES_DIR))
    from hermes_cli.web_server_dashboard import _discover_dashboard_plugins

    discovered = _discover_dashboard_plugins([(SERVER_DIR / "hermes-plugins", "user")])
    names = {p.get("name") for p in discovered}
    assert {"remote-cua", "slack-check", "slack-connect"}.issubset(names)


def test_hermes_webui_proxy_rewrites_html_and_proxies_mock_upstream(monkeypatch):
    """Verify /hermes-ui/* reverse-proxies a mock loopback Hermes WebUI, rewrites assets,
    injects the CSRF/prefix bridge shim, and forwards X-Hermes-Session-Token automatically."""
    from api import hermes_webui_proxy

    seen_headers = {}

    class MockHermesUI(http.server.BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            seen_headers[self.path] = dict(self.headers)
            if self.path == "/":
                body = (
                    b'<!doctype html><html><head><link rel="stylesheet" href="/assets/app.css"></head>'
                    b'<body><div id="root">Hermes WebUI Mock</div><script src="/assets/main.js"></script></body></html>'
                )
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path == "/api/dashboard/plugins":
                body = json.dumps([{"name": "remote-cua"}, {"name": "slack-check"}]).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(404)
                self.end_headers()

    upstream = socketserver.TCPServer(("127.0.0.1", 0), MockHermesUI)
    port = upstream.server_address[1]
    t = threading.Thread(target=upstream.serve_forever, daemon=True)
    t.start()

    try:
        monkeypatch.setattr(hermes_webui_proxy, "HOST", "127.0.0.1")
        monkeypatch.setattr(hermes_webui_proxy, "PORT", port)

        # Verify status reports available=True against mock upstream
        st = hermes_webui_proxy.status()
        assert st["available"] is True
        assert st["port"] == port

        # Exercise proxy_http directly through a lightweight fake handler
        class FakeHandler:
            def __init__(self, path):
                self.path = path
                self.command = "GET"
                self.headers = {"Accept": "text/html"}
                self.rfile = None
                self.status_code = None
                self.out_headers = {}
                self.body = bytearray()
                self.close_connection = False

                class _W:
                    def __init__(self, buf):
                        self._buf = buf
                    def write(self, data):
                        self._buf.extend(data)
                    def flush(self):
                        pass

                self.wfile = _W(self.body)

            def send_response(self, code):
                self.status_code = code

            def send_header(self, k, v):
                self.out_headers[k.lower()] = v

            def end_headers(self):
                pass

        from urllib.parse import urlparse

        h_root = FakeHandler("/hermes-ui/")
        assert hermes_webui_proxy.proxy_http(h_root, "GET", urlparse("/hermes-ui/")) is True
        assert h_root.status_code == 200
        html_out = h_root.body.decode("utf-8")
        assert 'href="/hermes-ui/assets/app.css"' in html_out
        assert 'src="/hermes-ui/assets/main.js"' in html_out
        assert 'id="assimilis-hermes-ui-bridge"' in html_out
        assert 'window.__HERMES_BASE_PATH__' in html_out
        assert seen_headers["/"].get("X-Forwarded-Prefix") == "/hermes-ui"
        assert seen_headers["/"].get("X-Hermes-Session-Token") == hermes_webui_proxy._SESSION_TOKEN

        # Case-insensitive browser-supplied session token must NOT be overwritten
        h_tok = FakeHandler("/hermes-ui/api/dashboard/plugins")
        h_tok.headers = {"x-hermes-session-token": "browser-real-token"}
        assert hermes_webui_proxy.proxy_http(h_tok, "GET", urlparse("/hermes-ui/api/dashboard/plugins")) is True
        assert seen_headers["/api/dashboard/plugins"].get("x-hermes-session-token") == "browser-real-token"

        h_api = FakeHandler("/hermes-ui/api/dashboard/plugins")
        assert hermes_webui_proxy.proxy_http(h_api, "GET", urlparse("/hermes-ui/api/dashboard/plugins")) is True
        assert h_api.status_code == 200
        plugs = json.loads(h_api.body.decode("utf-8"))
        assert [p["name"] for p in plugs] == ["remote-cua", "slack-check"]
    finally:
        upstream.shutdown()
        upstream.server_close()


def test_hermes_webui_setup_page_when_dist_missing(monkeypatch, tmp_path):
    """When web_dist is not built yet, GET /hermes-ui/ renders a friendly Assimilis build card (200)."""
    from urllib.parse import urlparse
    from api import hermes_webui_proxy

    monkeypatch.setattr(hermes_webui_proxy, "PORT", 1)  # closed port
    monkeypatch.setattr(hermes_webui_proxy, "_web_dist_dir", lambda: tmp_path / "missing_dist")

    class FakeHandler:
        headers = {}
        rfile = None
        close_connection = False
        status_code = None
        out_headers = {}
        body = bytearray()

        class wfile:
            @classmethod
            def write(cls, data):
                FakeHandler.body.extend(data)

        def send_response(self, code):
            self.status_code = code

        def send_header(self, k, v):
            self.out_headers[k.lower()] = v

        def end_headers(self):
            pass

    FakeHandler.body = bytearray()
    h = FakeHandler()
    assert hermes_webui_proxy.proxy_http(h, "GET", urlparse("/hermes-ui/")) is True
    assert h.status_code == 200
    text = FakeHandler.body.decode("utf-8")
    assert "Hermes WebUI is ready to build" in text
    assert "build-hermes-web.sh" in text


def test_hud_panels_accepts_3d_html_and_audio(tmp_path, monkeypatch):
    """Verify hud_panels and hud_display plugin support 3d, html, and audio panels."""
    monkeypatch.setenv("ASSIMILIS_HUD_DIR", str(tmp_path))
    from api import hud_panels

    res, code = hud_panels.summon({"media": "3d", "title": "CAR CHASSIS", "body": "car-parts"})
    assert code == 200 and res["ok"] is True

    res, code = hud_panels.summon({"media": "html", "title": "LIVE CHART", "body": "<svg></svg>"})
    assert code == 200 and res["ok"] is True

    res, code = hud_panels.summon({"media": "audio", "title": "JARVIS VOICE", "src": "https://example.com/clip.mp3"})
    assert code == 200 and res["ok"] is True

    # Reject missing body for 3d / missing src for audio
    _, code_bad_3d = hud_panels.summon({"media": "3d", "title": "EMPTY"})
    assert code_bad_3d == 400
    _, code_bad_aud = hud_panels.summon({"media": "audio", "title": "EMPTY"})
    assert code_bad_aud == 400

    # Confirm hud_display plugin schema lists 3d, html, audio
    schema_mod = (SERVER_DIR / "hermes-plugins" / "hud_display" / "schemas.py").read_text(encoding="utf-8")
    for m in ('"3d"', '"html"', '"audio"'):
        assert m in schema_mod


def test_core_and_canvas_static_wiring():
    cmd_js = (SERVER_DIR / "static" / "assimilis-command.js").read_text(encoding="utf-8")
    assert "id: 'hermes-ui'" in cmd_js
    assert "id: 'holo-studio'" not in cmd_js
    assert "id: 'holo-output'" not in cmd_js
    assert "../hermes-ui/" in cmd_js
    assert "../world?solo=holo_morph" not in cmd_js

    notes_js = (SERVER_DIR / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    assert "output:      { type: 'output' }" not in notes_js
    assert "holo_morph:  { type: 'holo_morph' }" not in notes_js
    assert "holo3d:      { type: 'holo3d' }" in notes_js
    assert "'hermes-ui':" in notes_js
    assert "AssimilisHoloOutput.buildBodyHtml(obj)" in notes_js
    assert "AssimilisHoloOutput.mount(obj)" in notes_js

    ho_js = (SERVER_DIR / "static" / "assimilis-holo-output.js").read_text(encoding="utf-8")
    assert 'sandbox="allow-scripts"' in ho_js
    assert "allow-same-origin" not in ho_js  # strict sandbox isolation for arbitrary AI code
    assert "buildCarAssemblies" in ho_js
    assert "prefers-reduced-motion" in ho_js
    assert "document.hidden" in ho_js
