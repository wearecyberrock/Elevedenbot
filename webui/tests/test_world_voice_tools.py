"""The voice studio's second pass (VoiceStudio · assimilated, 2026-11-17): workflows over many inputs with a clean-up
step, speech keys, the OpenAI-shaped speech API, and the MCP speech tool. Speech, speech to text and the model are
stand-ins; ffmpeg is real when the machine has it.
"""
import json
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from tests.test_world_voice import FFMPEG, Engine, call, needs_ffmpeg, refused, setup_voices, tone, wv  # noqa: F401

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
AUTH = (ROOT / "api" / "auth.py").read_text(encoding="utf-8")
MCP = ROOT / "scripts" / "assimilis_speech_mcp.py"


def upload(wv, name, data, keep=True):
    p = call(wv, "upload_start", name=name, size=len(data), keep=keep)["project"]
    assert wv.put_chunk(p["id"], "0", data)["ok"]
    call(wv, "upload_done", id=p["id"])
    return wv.project(p["id"])


# --- workflows -----------------------------------------------------------------------------------------------------

def test_a_workflow_must_chain_and_name_its_settings(wv):
    ann, _ = setup_voices(wv)
    assert "Name the workflow" in refused(wv, "workflow_save", workflow={"steps": [{"do": "clean"}]})
    assert "Add a step" in refused(wv, "workflow_save", workflow={"name": "x", "steps": []})
    assert "isn't a step" in refused(wv, "workflow_save", workflow={"name": "x", "steps": [{"do": "rm -rf"}]})
    assert "pick a voice" in refused(wv, "workflow_save", workflow={"name": "x", "steps": [{"do": "speak", "profile": "nope"}]})
    assert "which language" in refused(wv, "workflow_save", workflow={"name": "x", "steps": [{"do": "translate"}]})
    err = refused(wv, "workflow_save", workflow={"name": "x", "steps": [{"do": "clean"}, {"do": "translate", "language": "French"}]})
    assert "Step 2 (translate) needs words, but step 1 gives sound" in err
    assert "8 steps at most" in refused(wv, "workflow_save", workflow={"name": "x", "steps": [{"do": "clean"}] * 9})
    wf = call(wv, "workflow_save", workflow={"name": "Read aloud", "steps": [{"do": "speak", "profile": ann["id"]},
                                                                            {"do": "convert", "format": "wav16"}]})["workflow"]
    assert wf["takes"] == "words" and [s["do"] for s in wf["steps"]] == ["speak", "convert"]
    st = call(wv, "state")
    assert [w["name"] for w in st["workflows"]] == ["Read aloud"] and "speak" in st["steps"]
    call(wv, "workflow_delete", id=wf["id"])
    assert call(wv, "state")["workflows"] == []


def test_a_run_needs_the_right_inputs(wv):
    ann, _ = setup_voices(wv)
    speak_wf = call(wv, "workflow_save", workflow={"name": "Say", "steps": [{"do": "speak", "profile": ann["id"]}]})["workflow"]
    clean_wf = call(wv, "workflow_save", workflow={"name": "Clean", "steps": [{"do": "clean"}]})["workflow"]
    assert "Pick something" in refused(wv, "workflow_run", id=speak_wf["id"], texts="  \n ")
    assert "needs sound" in refused(wv, "workflow_run", id=clean_wf["id"], texts="hello")
    f = upload(wv, "a.mp3", b"ID3 not really sound")
    assert f["kind"] == "file" and f["status"] == "done"            # kept, not transcribed
    assert "needs words" in refused(wv, "workflow_run", id=speak_wf["id"], inputs=[f["id"]])
    assert "50 at a time" in refused(wv, "workflow_run", id=speak_wf["id"], texts="\n".join(f"line {n}" for n in range(51)))
    story = call(wv, "project_save", project={"script": "Hello."})["project"]
    assert "has no sound yet" in refused(wv, "workflow_run", id=clean_wf["id"], inputs=[story["id"]])


def test_words_through_speak_one_output_each_and_one_bad_input_never_stops_the_rest(wv):
    ann, _ = setup_voices(wv)
    wf = call(wv, "workflow_save", workflow={"name": "Say", "steps": [{"do": "speak", "profile": ann["id"]}]})["workflow"]
    engine = Engine()
    real = engine.speak

    def picky(text, voice, rate, pitch):
        if "silent" in text:
            return b""
        return real(text, voice, rate, pitch)
    engine.speak = picky
    run = call(wv, "workflow_run", engine, id=wf["id"], texts="First line.\nsilent one\nThird line.")["project"]
    assert run["kind"] == "batch" and run["title"] == "Say × 3" and run["status"] == "queued"
    wv._hooks["speak"] = picky
    assert wv.work_once()
    p = wv.project(run["id"])
    assert p["status"] == "done", p
    assert [o["file"] for o in p["outputs"]] == ["out-01.mp3", "out-03.mp3"]
    assert "1 of 3 stopped" in p["error"] and "gave no sound" in p["error"]
    assert [c[1] for c in engine.calls] == ["en-GB-SoniaNeural", "en-GB-SoniaNeural"]
    assert not list(wv._dir(run["id"]).glob("in*-step*"))           # only what each input ended as is kept


@needs_ffmpeg
def test_sound_through_clean_normalize_and_convert(wv):
    f = upload(wv, "noisy.mp3", tone(1.0))
    wf = call(wv, "workflow_save", workflow={"name": "Tidy", "steps": [{"do": "clean"}, {"do": "normalize"},
                                                                       {"do": "convert", "format": "wav24"}]})["workflow"]
    run = call(wv, "workflow_run", id=wf["id"], inputs=[f["id"], f["id"]])["project"]
    assert wv.work_once()
    p = wv.project(run["id"])
    assert p["status"] == "done" and p["error"] == "", p
    assert [o["file"] for o in p["outputs"]] == ["out-01.wav", "out-02.wav"]
    out = wv._dir(run["id"]) / "out-01.wav"
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name:format_tags=comment", "-of", "json",
                            str(out)], capture_output=True, text=True)
    info = json.loads(probe.stdout)
    assert info["streams"][0]["codec_name"] == "pcm_s24le" and "AI-generated" in json.dumps(info)
    assert "afftdn" in wv.CLEAN_FILTER                               # a noise clean-up, not a separation model
    again = call(wv, "workflow_run", id=wf["id"], inputs=[run["id"]])["project"]   # a run's results, each its own input
    assert again["title"] == "Tidy × 2" and [i["file"] for i in wv.project(again["id"])["inputs"]] == ["out-01.wav", "out-02.wav"]
    assert wv.work_once() and not list(wv._dir(again["id"]).glob("piece-*"))


@needs_ffmpeg
def test_transcribe_translate_and_speak_a_batch_of_files(wv):
    ann, _ = setup_voices(wv)
    a, b = upload(wv, "one.mp3", tone(1.0)), upload(wv, "two.mp3", tone(1.0))
    wf = call(wv, "workflow_save", workflow={"name": "French", "steps": [
        {"do": "transcribe"}, {"do": "translate", "language": "French"}, {"do": "speak", "profile": ann["id"]}]})["workflow"]
    words = call(wv, "workflow_save", workflow={"name": "Words", "steps": [{"do": "transcribe"}]})["workflow"]
    run = call(wv, "workflow_run", id=wf["id"], inputs=[a["id"], b["id"]])["project"]
    run2 = call(wv, "workflow_run", id=words["id"], inputs=[a["id"]])["project"]
    engine = Engine()
    wv._hooks["speak"] = engine.speak
    assert wv.work_once() and wv.work_once()
    p, q = wv.project(run["id"]), wv.project(run2["id"])
    assert p["status"] == "done" and [o["file"] for o in p["outputs"]] == ["out-01.mp3", "out-02.mp3"], p
    assert engine.calls[0][0].startswith("FR words of")              # transcribed, then translated, then spoken
    assert q["status"] == "done" and [o["file"] for o in q["outputs"]] == ["out-01.txt", "out-01.srt"]
    assert "00:00:00,000 -->" in (wv._dir(run2["id"]) / "out-01.srt").read_text()


def test_a_cancelled_run_stops_between_steps(wv):
    ann, _ = setup_voices(wv)
    wf = call(wv, "workflow_save", workflow={"name": "Say", "steps": [{"do": "speak", "profile": ann["id"]}]})["workflow"]
    run = call(wv, "workflow_run", id=wf["id"], texts="one\ntwo")["project"]
    calls = []

    def cancel_then_speak(text, voice, rate, pitch):
        calls.append(text)
        call(wv, "cancel", id=run["id"])
        return b"ID3x"
    wv._hooks["speak"] = cancel_then_speak
    wv.work_once()
    p = wv.project(run["id"])
    assert p["status"] == "draft" and p["error"] == "Cancelled" and calls == ["one"]


# --- speech keys and the OpenAI-shaped API ------------------------------------------------------------------------

def test_keys_are_shown_once_kept_as_a_hash_and_deleted(wv):
    assert "Name the key" in refused(wv, "key_new", name=" ")
    made = call(wv, "key_new", name="My editor")
    secret, key = made["secret"], made["key"]
    assert secret.startswith("aspk_") and len(secret) > 40 and "hash" not in key
    raw = (Path(wv._db_file())).read_text()
    assert secret not in raw and wv._hash_key(secret) in raw
    assert [k["name"] for k in call(wv, "state")["keys"]] == ["My editor"]
    assert "hash" not in json.dumps(call(wv, "state")["keys"])
    assert wv.verify_key(secret)["id"] == key["id"]
    assert wv.verify_key(secret[:-1] + ("A" if secret[-1] != "A" else "B")) is None
    assert wv.verify_key("Bearer " + secret) is None and wv.verify_key(None) is None
    call(wv, "key_delete", id=key["id"])
    assert wv.verify_key(secret) is None


@pytest.fixture()
def api(wv):
    from api import world_speech_api
    world_speech_api._calls.clear()
    return world_speech_api


def test_the_api_needs_a_key_and_limits_each_one(wv, api):
    with pytest.raises(api.SpeechApiError) as e:
        api.authorize({"Authorization": "Bearer aspk_nope"})
    assert e.value.status == 401 and e.value.body()["error"]["type"] == "authentication_error"
    with pytest.raises(api.SpeechApiError):
        api.authorize({})
    secret = call(wv, "key_new", name="Tool")["secret"]
    for _ in range(api.PER_MINUTE):
        api.authorize({"Authorization": f"Bearer {secret}"})
    with pytest.raises(api.SpeechApiError) as e:
        api.authorize({"Authorization": f"Bearer {secret}"})
    assert e.value.status == 429


def test_speech_maps_voices_and_speed_and_streams_in_pieces(wv, api):
    ann, _ = setup_voices(wv)
    said = []

    def speak(text, voice, rate, pitch):
        said.append((text, voice, rate, pitch))
        return b"ID3" + text.encode()[:8]
    long = " ".join(f"Sentence number {n} is here." for n in range(40))
    ctype, pieces = api.speech({"model": "tts-1", "input": long, "voice": "alloy", "speed": 1.5}, speak)
    assert ctype == "audio/mpeg" and said == []                     # nothing is made until it is read
    parts = list(pieces)
    assert len(parts) > 1 and len(parts) == len(said) and all(len(t) <= api.PIECE for t, *_ in said)
    assert said[0][1] == "en-US-JennyNeural" and said[0][2] == "+50%"
    said.clear()
    list(api.speech({"input": "Hi", "voice": "ann"}, speak)[1])      # a profile, by name in any case
    assert said == [("Hi", "en-GB-SoniaNeural", "+5%", "+0Hz")]
    said.clear()
    list(api.speech({"input": "Hi", "voice": "fr-FR-DeniseNeural", "speed": 0.25}, speak)[1])
    assert said[0][1:3] == ("fr-FR-DeniseNeural", "-50%")
    for body, words in [({"input": "", "voice": "alloy"}, "empty"), ({"input": "x" * 4097, "voice": "alloy"}, "4,096"),
                        ({"input": "Hi", "voice": "nobody"}, "no voice called"), ({"input": "Hi", "voice": "alloy", "speed": 9}, "0.25 to 4.0"),
                        ({"input": "Hi", "voice": "alloy", "response_format": "opus"}, "mp3 or wav"), ("text", "JSON body")]:
        with pytest.raises(api.SpeechApiError) as e:
            api.speech(body, speak)
        assert e.value.status == 400 and words in e.value.message, (body, e.value.message)
    with pytest.raises(api.SpeechApiError) as e:
        api.speech({"input": "Hi", "voice": "alloy"}, None)
    assert e.value.status == 503
    assert set(api.voices()) == {"profiles", "favourites", "openai"} and api.voices()["profiles"][0]["name"] == "Ann"


@needs_ffmpeg
def test_wav_comes_back_as_one_tagged_file(wv, api):
    ctype, pieces = api.speech({"input": "Hello there.", "voice": "echo", "response_format": "wav"}, lambda *a: tone(0.3))
    data = b"".join(pieces)
    assert ctype == "audio/wav" and data[:4] == b"RIFF"


def test_the_route_auth_and_nginx():
    assert '"/api/public/speech/v1/audio/speech"' in ROUTES and '"/api/public/speech/v1/audio/voices"' in ROUTES
    assert "Transfer-Encoding\", \"chunked\"" in ROUTES and 'b"0\\r\\n\\r\\n"' in ROUTES
    post = ROUTES.index("def handle_post(")
    # handled with the other public token routes, before any session or CSRF check
    assert post < ROUTES.index('return _speech_api_post(handler)') < ROUTES.index('if parsed.path.startswith("/api/public/book/"):', post)
    assert "parsed.path.startswith('/api/public/speech/')" in AUTH
    for name in ("assimilis-nginx-site.conf", "nginx-site.conf"):
        conf = (ROOT / "deployment" / name).read_text(encoding="utf-8")
        assert "zone=assimilis_speech:10m rate=60r/m;" in conf
        loc = conf[conf.index("location ~ ^/assimilis-speech/v1/audio/(speech|voices)$"):]
        loc = loc[:loc.index("\n    }")]
        for line in ('proxy_pass http://127.0.0.1:8790/api/public/speech/v1/audio/$1;', 'proxy_set_header Cookie "";',
                     'proxy_set_header X-Assimilis-Owner "";', "proxy_set_header Authorization $http_authorization;",
                     "proxy_buffering off;", "client_max_body_size 64k;", "limit_except GET POST { deny all; }"):
            assert line in loc, (name, line)


# --- the MCP tool -------------------------------------------------------------------------------------------------

class _Stub(BaseHTTPRequestHandler):
    seen = []

    def _reply(self, status, body, ctype):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        _Stub.seen.append(("GET", self.path, self.headers.get("Authorization")))
        self._reply(200, json.dumps({"profiles": [{"name": "Ann"}], "favourites": [], "openai": {}}).encode(), "application/json")

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)))
        _Stub.seen.append(("POST", self.path, self.headers.get("Authorization"), body))
        if body.get("voice") == "nobody":
            return self._reply(400, json.dumps({"error": {"message": "There's no voice called 'nobody'."}}).encode(), "application/json")
        self._reply(200, b"ID3 sample sound", "audio/mpeg")

    def log_message(self, *a):
        pass


def test_the_mcp_tool_lists_and_speaks(tmp_path):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Stub)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    env = {"PATH": "/usr/bin:/bin", "ASSIMILIS_SPEECH_URL": f"http://127.0.0.1:{srv.server_address[1]}/assimilis-speech/v1",
           "ASSIMILIS_SPEECH_KEY": "aspk_sample", "ASSIMILIS_SPEECH_OUT": str(tmp_path / "out")}
    msgs = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                                                                           "clientInfo": {"name": "t", "version": "1"}}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "speak", "arguments": {"text": "Hello", "voice": "Ann", "speed": 1.2}}},
            {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "speak", "arguments": {"text": "Hi", "voice": "nobody"}}},
            {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "list_voices", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 6, "method": "nope"}]
    try:
        r = subprocess.run([sys.executable, "-I", str(MCP)], input="\n".join(json.dumps(m) for m in msgs) + "\n",
                           capture_output=True, text=True, timeout=30, env=env)
    finally:
        srv.shutdown()
    out = [json.loads(x) for x in r.stdout.splitlines()]
    assert [m["id"] for m in out] == [1, 2, 3, 4, 5, 6], r.stderr       # the notification gets no answer
    assert out[0]["result"]["protocolVersion"] == "2025-06-18" and "tools" in out[0]["result"]["capabilities"]
    assert [t["name"] for t in out[1]["result"]["tools"]] == ["speak", "list_voices"]
    said = out[2]["result"]
    assert said["isError"] is False and said["content"][1] == {"type": "audio", "data": "SUQzIHNhbXBsZSBzb3VuZA==", "mimeType": "audio/mpeg"}
    saved = list((tmp_path / "out").glob("speech-*.mp3"))
    assert len(saved) == 1 and saved[0].read_bytes() == b"ID3 sample sound"
    assert out[3]["result"]["isError"] is True and "no voice called" in out[3]["result"]["content"][0]["text"]
    assert "Ann" in out[4]["result"]["content"][0]["text"]
    assert out[5]["error"]["code"] == -32601
    post = next(s for s in _Stub.seen if s[0] == "POST")
    assert post[1] == "/assimilis-speech/v1/audio/speech" and post[2] == "Bearer aspk_sample"
    assert post[3] == {"model": "assimilis", "input": "Hello", "voice": "Ann", "response_format": "mp3", "speed": 1.2}


def test_the_mcp_tool_never_sends_the_key_over_plain_http_to_another_host(tmp_path):
    env = {"PATH": "/usr/bin:/bin", "ASSIMILIS_SPEECH_URL": "http://example.com/assimilis-speech/v1", "ASSIMILIS_SPEECH_KEY": "aspk_sample"}
    msg = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "list_voices", "arguments": {}}}
    r = subprocess.run([sys.executable, "-I", str(MCP)], input=json.dumps(msg) + "\n", capture_output=True, text=True, timeout=30, env=env)
    res = json.loads(r.stdout)["result"]
    assert res["isError"] is True and "only sent over https" in res["content"][0]["text"]
