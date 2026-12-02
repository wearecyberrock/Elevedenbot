"""Stage 2.3 tests for Open Higgsfield proxy, platform key cookie injection, and source presence."""
from __future__ import annotations

import http.server
import io
import json
import threading
import urllib.parse
from pathlib import Path
from typing import Any

import pytest

from api import agent_registry
from api.open_higgsfield import platform as ohf_platform
from api.open_higgsfield import proxy as ohf_proxy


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
def fake_higgsfield(monkeypatch, tmp_path):
    seen: list[dict[str, Any]] = []
    monkeypatch.setattr(ohf_platform, "_key_file", lambda: tmp_path / "open-higgsfield-platform-key.json")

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
                "cookie": self.headers.get("Cookie"),
                "authorization": self.headers.get("Authorization"),
                "owner": self.headers.get("X-Assimilis-Owner"),
                "body": raw,
            })
            return raw

        def do_GET(self):
            self._record()
            if self.path == "/higgsfield":
                body = b'<!DOCTYPE html><html><head><title>OpenHiggsfield AI</title></head><body><h1>Studio</h1></body></html>'
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Set-Cookie", "ohf_device=drop_me")
                self.send_header("X-Frame-Options", "DENY")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(404)
            self.end_headers()

        def do_POST(self):
            raw = self._record()
            body = json.dumps({"ok": True, "len": len(raw)}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    monkeypatch.setenv("ASSIMILIS_OPEN_HIGGSFIELD_HOST", "127.0.0.1")
    monkeypatch.setenv("ASSIMILIS_OPEN_HIGGSFIELD_PORT", str(port))
    monkeypatch.setenv("ASSIMILIS_OPEN_HIGGSFIELD_AUTO_SPAWN", "0")
    monkeypatch.delenv("ASSIMILIS_OPEN_HIGGSFIELD_PROXY", raising=False)
    try:
        yield port, seen
    finally:
        srv.shutdown()
        srv.server_close()


def test_higgsfield_auto_enabled_injects_platform_cookie_and_strips_auth(fake_higgsfield):
    port, seen = fake_higgsfield
    assert ohf_proxy.enabled() is True
    st = ohf_proxy.status()
    assert st["running"] is True
    assert st["url"] == "/higgsfield"

    h = _FakeHandler(
        "/assimilis/higgsfield",
        headers={
            "Host": "elevedenbot.tech",
            "Cookie": "assimilis_session=must_not_leak",
            "Authorization": "Bearer secret",
            "X-Assimilis-Owner": "owner",
        },
    )
    parsed = urllib.parse.urlparse("/higgsfield")
    assert ohf_proxy.handle(h, "GET", parsed=parsed) is True
    assert h.status == 200
    hdrs = h.header_map()
    assert "set-cookie" not in hdrs
    assert hdrs["x-frame-options"] == "SAMEORIGIN"
    html_out = h.wfile.getvalue().decode("utf-8")
    assert "assimilis-higgsfield-bridge" in html_out

    assert len(seen) == 1
    assert seen[0]["path"] == "/higgsfield"
    assert seen[0]["authorization"] is None
    assert seen[0]["owner"] is None
    assert "assimilis_session" not in (seen[0]["cookie"] or "")
    expected_key = ohf_platform.key()
    assert seen[0]["cookie"] == "api_key=" + urllib.parse.quote(json.dumps({"apiKey": expected_key}, separators=(",", ":")), safe="")


def test_higgsfield_post_and_source_present(fake_higgsfield):
    _, seen = fake_higgsfield
    h = _FakeHandler("/higgsfield", method="POST", body=b'{"prompt":"cyberpunk city"}')
    assert ohf_proxy.handle(h, "POST", parsed=urllib.parse.urlparse("/higgsfield")) is True
    assert h.status == 200
    assert json.loads(h.wfile.getvalue().decode())["ok"] is True
    assert seen[-1]["method"] == "POST"

    repo_root = Path(__file__).resolve().parents[2]
    assert not (repo_root / "components" / "open-higgsfield").exists()
    spec = agent_registry.TOOL_BY_ID["higgsfield"]
    assert spec["engine"] is True
    assert spec["external"] is True
    assert spec["external_repo"] == "wearecyberrock/open-higgsfield"
    assert spec["url"] == "../higgsfield"
