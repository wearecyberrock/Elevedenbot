"""A local speech engine behind an OpenAI-shaped endpoint (plan section 4 item 2; webui/api/local_tts.py).

The engine here is a small stand-in on localhost that records what it was asked and answers bytes. It proves what
Assimilis sends and how it reads the answer. It is not Chatterbox or Qwen3-TTS: no real local engine was run.
"""
import io
import json
import shutil
import struct
import threading
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

MP3 = b"\xff\xfb\x90\x00" + b"\x00" * 600       # stands for MP3 sound
FFMPEG = bool(shutil.which("ffmpeg"))


def wav_bytes(seconds=0.2):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes(struct.pack("<h", 0) * int(16000 * seconds))
    return buf.getvalue()


class Engine(BaseHTTPRequestHandler):
    asked, answer = [], {"status": 200, "type": "audio/mpeg", "body": MP3}

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        Engine.asked.append({"path": self.path, "auth": self.headers.get("Authorization"), "body": json.loads(self.rfile.read(n) or b"{}")})
        a = Engine.answer
        self.send_response(a["status"])
        self.send_header("Content-Type", a["type"])
        self.send_header("Content-Length", str(len(a["body"])))
        self.end_headers()
        self.wfile.write(a["body"])

    def log_message(self, *a):
        pass


@pytest.fixture()
def engine(monkeypatch):
    Engine.asked, Engine.answer = [], {"status": 200, "type": "audio/mpeg", "body": MP3}
    srv = HTTPServer(("127.0.0.1", 0), Engine)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}"
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", url)
    for k in ("ASSIMILIS_LOCAL_TTS_MODEL", "ASSIMILIS_LOCAL_TTS_VOICE", "ASSIMILIS_LOCAL_TTS_VOICES", "ASSIMILIS_LOCAL_TTS_KEY"):
        monkeypatch.delenv(k, raising=False)
    yield url
    srv.shutdown()
    srv.server_close()


@pytest.fixture()
def lt():
    from api import local_tts
    return local_tts


def test_nothing_is_set_by_default(lt, monkeypatch):
    monkeypatch.delenv("ASSIMILIS_LOCAL_TTS_URL", raising=False)
    assert not lt.configured() and lt.info() == {"engine": "", "where": "", "model": "", "voice": ""}
    with pytest.raises(lt.LocalTtsError, match="ASSIMILIS_LOCAL_TTS_URL"):
        lt.speak("hello", "alloy")
    for bad in ("ftp://box/x", "not a url", "file:///etc/passwd", "http://"):
        monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", bad)
        assert not lt.configured(), bad


def test_the_address_may_end_in_v1_or_not(lt, monkeypatch):
    for given, want in (("http://gpu:8880", "http://gpu:8880/v1/audio/speech"), ("http://gpu:8880/", "http://gpu:8880/v1/audio/speech"),
                        ("http://gpu:8880/v1", "http://gpu:8880/v1/audio/speech"), ("http://gpu:8880/v1/audio/speech", "http://gpu:8880/v1/audio/speech")):
        monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", given)
        assert lt.endpoint() == want
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", "http://user:secret@gpu:8880/v1")
    assert lt.where() == "gpu:8880" and "secret" not in json.dumps(lt.info())


def test_it_sends_openais_request_and_returns_the_sound(lt, engine, monkeypatch):
    assert lt.speak("Hello there.", "en-GB-RyanNeural", "+20%", "+5Hz") == MP3
    asked = Engine.asked[0]
    assert asked["path"] == "/v1/audio/speech" and asked["auth"] is None
    assert asked["body"] == {"model": "tts-1", "input": "Hello there.", "voice": "default", "response_format": "mp3", "speed": 1.2}
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_MODEL", "chatterbox")
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_VOICE", "narrator")
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_VOICES", json.dumps({"alloy": "warm-female", "en-GB-RyanNeural": "british-male"}))
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_KEY", "k-123")
    lt.speak("One.", "alloy")
    lt.speak("Two.", "en-gb-ryanneural", "-50%")
    lt.speak("Three.", "nova")
    lt.speak("Four.", "my_cloned_voice")
    sent = [(a["body"]["model"], a["body"]["voice"], a["body"]["speed"], a["auth"]) for a in Engine.asked[1:]]
    assert sent == [("chatterbox", "warm-female", 1.0, "Bearer k-123"), ("chatterbox", "british-male", 0.5, "Bearer k-123"),
                    ("chatterbox", "narrator", 1.0, "Bearer k-123"), ("chatterbox", "my_cloned_voice", 1.0, "Bearer k-123")]
    assert lt.info() == {"engine": "local", "where": engine.split("//")[1], "model": "chatterbox", "voice": "narrator"}
    assert lt.local_voice("../../etc") == "narrator" and lt.speed_of("+900%") == 4.0 and lt.speed_of("junk") == 1.0


def test_an_engine_that_is_down_or_wrong_is_named(lt, engine, monkeypatch):
    host = engine.split("//")[1]
    Engine.answer = {"status": 500, "type": "application/json", "body": b'{"error": "model not loaded"}'}
    with pytest.raises(lt.LocalTtsError, match=f"at {host} answered 500: .*model not loaded"):
        lt.speak("x", "alloy")
    Engine.answer = {"status": 200, "type": "application/json", "body": b'{"ok": true}'}
    with pytest.raises(lt.LocalTtsError, match="answered no sound"):
        lt.speak("x", "alloy")
    Engine.answer = {"status": 200, "type": "audio/mpeg", "body": b""}
    with pytest.raises(lt.LocalTtsError, match="answered no sound"):
        lt.speak("x", "alloy")
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", "http://127.0.0.1:9")       # nothing listens there
    with pytest.raises(lt.LocalTtsError, match="127.0.0.1:9 did not answer"):
        lt.speak("x", "alloy")


@pytest.mark.skipif(not FFMPEG, reason="ffmpeg is not installed here")
def test_an_engine_that_answers_wav_is_turned_into_mp3(lt, engine):
    Engine.answer = {"status": 200, "type": "audio/wav", "body": wav_bytes()}
    out = lt.speak("x", "alloy")
    assert out[:4] != b"RIFF" and (out[:3] == b"ID3" or out[0] == 0xFF) and len(out) > 100


def test_without_ffmpeg_a_wav_answer_is_refused_with_the_reason(lt, engine, monkeypatch):
    Engine.answer = {"status": 200, "type": "audio/wav", "body": wav_bytes()}
    monkeypatch.setattr(lt.shutil, "which", lambda name: None)
    with pytest.raises(lt.LocalTtsError, match="answered WAV, and ffmpeg is not on this machine"):
        lt.speak("x", "alloy")


def test_the_server_picks_the_local_engine_first(lt, engine, monkeypatch):
    from api import routes
    assert routes._speech_engine() is lt.speak
    monkeypatch.delenv("ASSIMILIS_LOCAL_TTS_URL")
    assert routes._speech_engine() is not lt.speak, "with no local engine set, it is the Edge voices or nothing"


def test_the_speech_api_speaks_through_it_and_takes_its_own_voices(lt, engine):
    from api import world_speech_api as S
    ctype, pieces = S.speech({"model": "tts-1", "input": "First sentence. Second sentence.", "voice": "my_cloned_voice", "speed": 1.5}, lt.speak)
    assert ctype == "audio/mpeg" and b"".join(pieces) == MP3
    assert Engine.asked[0]["body"]["voice"] == "my_cloned_voice" and Engine.asked[0]["body"]["speed"] == 1.5
    with pytest.raises(S.SpeechApiError) as e:
        S.speech({"input": "x", "voice": "bad/voice"}, lt.speak)
    assert e.value.status == 400
    Engine.answer = {"status": 503, "type": "text/plain", "body": b"loading"}
    with pytest.raises(S.SpeechApiError) as e:
        b"".join(S.speech({"input": "x", "voice": "alloy"}, lt.speak)[1])
    assert e.value.status == 502 and "local speech engine" in e.value.message and "503" in e.value.message


def test_without_a_local_engine_an_unknown_voice_is_still_refused(lt, monkeypatch):
    monkeypatch.delenv("ASSIMILIS_LOCAL_TTS_URL", raising=False)
    from api import world_speech_api as S
    with pytest.raises(S.SpeechApiError) as e:
        S.speech({"input": "x", "voice": "my_cloned_voice"}, lambda *a: MP3)
    assert e.value.status == 400


class FakeHandler:
    def __init__(self):
        self.headers, self.command = {}, "POST"
        self.status, self.sent, self.wfile = None, {}, io.BytesIO()

    def send_response(self, code):
        self.status = code

    def send_header(self, k, v):
        self.sent[k] = v

    def end_headers(self):
        pass


def test_the_assimilis_provider_answers_audio_speech(lt, engine, monkeypatch):
    from api import assimilis_provider as P
    monkeypatch.setattr(P, "authorize", lambda headers: None)
    h = FakeHandler()
    assert P.handle_http("POST", "/audio/speech", h, {"model": "tts-1", "input": "Hello.", "voice": "alloy"}, speak=lt.speak)
    assert h.status == 200 and h.sent["Content-Type"] == "audio/mpeg" and h.wfile.getvalue() == MP3
    h = FakeHandler()
    P.handle_http("POST", "/audio/speech", h, {"input": "", "voice": "alloy"}, speak=lt.speak)
    assert h.status == 400
    h = FakeHandler()
    P.handle_http("POST", "/audio/speech", h, {"input": "Hello.", "voice": "alloy"}, speak=None)
    assert h.status == 503 and "ASSIMILIS_LOCAL_TTS_URL" in h.wfile.getvalue().decode()
    Engine.answer = {"status": 500, "type": "text/plain", "body": b"boom"}
    h = FakeHandler()
    P.handle_http("POST", "/audio/speech", h, {"input": "Hello.", "voice": "alloy"}, speak=lt.speak)
    assert h.status == 502 and "local speech engine" in h.wfile.getvalue().decode()


def test_the_voice_studio_says_which_engine_speaks(lt, engine, tmp_path, monkeypatch):
    from api import world_voice as V
    monkeypatch.setattr(V, "_hooks", {"speak": lt.speak})
    assert V._speech_engine_info() == {"engine": "local", "where": engine.split("//")[1], "model": "tts-1", "voice": "default"}
    monkeypatch.delenv("ASSIMILIS_LOCAL_TTS_URL")
    assert V._speech_engine_info()["engine"] == "edge"
    monkeypatch.setattr(V, "_hooks", {})
    assert V._speech_engine_info()["engine"] == ""
