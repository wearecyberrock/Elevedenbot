"""Regression tests for HES Fish Audio voice handling in desktop_gateway."""
import io
import json
import sys
from pathlib import Path
from unittest.mock import patch

from api import desktop_gateway


class _FakeHandler:
    def __init__(self, headers=None, body=b""):
        self.headers = headers or {}
        self.client_address = ("127.0.0.1", 12345)
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status = None
        self.resp_headers = []

    def send_response(self, status):
        self.status = status

    def send_header(self, k, v):
        self.resp_headers.append((k, v))

    def end_headers(self):
        pass


def test_hes_voice_requires_auth():
    h = _FakeHandler(headers={"Host": "elevedenbot.tech"})
    with patch.object(desktop_gateway, "_accounts_request", return_value=(401, [], b'{"error":"authentication_required"}')):
        handled = desktop_gateway.forward(h, "GET", "/assimilis-api/v1/hes/voice/status")
    assert handled is True
    assert h.status == 401
    assert json.loads(h.wfile.getvalue().decode())["error"] == "authentication_required"


def test_hes_voice_speak_uses_webui_fish_engine():
    body = json.dumps({"text": "Systems online, sir.", "persona": "jarvis"}).encode()
    h = _FakeHandler(headers={"Content-Length": str(len(body)), "Authorization": "Bearer hes_test"}, body=body)
    fake_voice = {
        "ok": True,
        "engine": "fish",
        "model": "s2.1-pro-free",
        "voice": "e13fa398a7f445a685316a3de6089ce7",
        "persona": "jarvis",
        "mime": "audio/mpeg",
        "audio_b64": "SUQz",
        "text": "Systems online, sir.",
    }
    repo_root = str(Path(__file__).resolve().parents[2])
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)
    from organelle.hes import voice as hes_voice

    with patch.object(desktop_gateway, "_accounts_request", return_value=(200, [], b'{"subject":{}}')), \
         patch.object(hes_voice, "synthesize_jarvis", return_value=fake_voice) as m_synth:
        handled = desktop_gateway.forward(h, "POST", "/assimilis-api/v1/hes/voice/speak")
    assert handled is True
    assert h.status == 200
    out = json.loads(h.wfile.getvalue().decode())
    assert out["engine"] == "fish"
    assert out["audio_b64"] == "SUQz"
    m_synth.assert_called_once()
