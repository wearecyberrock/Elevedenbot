"""Owner order 2026-11-22, item 1, second slice: every picker shows and runs the full shared list, grouped by type
(text, code, image, video, audio), through Assimilis.

What was missing: audio. The shared list's audio rows were provider names nothing here could run. This server's
speech engine (the owner's local engine, else the Edge voices) is now an audio model that every agent can run
through Assimilis: it says the words and answers with a link to the sound. And the two pickers that were not on the
shared list (a TPU's model, typed by hand; OpenCode's card, with no Auto) now are.
"""
from __future__ import annotations

import importlib.util
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import unquote

import pytest

from api import assimilis_provider as ap
from api import local_tts
from api import model_catalog as mc
from api import model_router as mr
from api import opencode_proxy as oc

REPO = Path(__file__).resolve().parents[1]
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
BOTHQ = (REPO / "static" / "bothq-app.js").read_text(encoding="utf-8")
MP3 = b"\xff\xfb\x90\x00" + b"\x00" * 600       # stands for MP3 sound


class Engine(BaseHTTPRequestHandler):
    asked: list = []

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        Engine.asked.append(json.loads(self.rfile.read(n) or b"{}"))
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(MP3)))
        self.end_headers()
        self.wfile.write(MP3)

    def log_message(self, *a):
        pass


@pytest.fixture
def lists(monkeypatch, tmp_path):
    monkeypatch.setattr(ap, "_state_dir", lambda: tmp_path)
    monkeypatch.setattr(mr, "_state_dir", lambda: tmp_path)
    monkeypatch.delenv("ASSIMILIS_PROVIDER_KEY", raising=False)
    monkeypatch.setattr(mc, "_assimilis_models", lambda: ([
        {"provider": "anthropic", "providerLabel": "Anthropic", "model": "claude-sonnet-4-6", "label": "Claude Sonnet 4.6",
         "hermes": "@anthropic:claude-sonnet-4-6"},
        {"provider": "openai-codex", "providerLabel": "OpenAI Codex", "model": "gpt-5.3-codex", "label": "GPT-5.3 Codex",
         "hermes": "@openai-codex:gpt-5.3-codex"},
        {"provider": "openai", "providerLabel": "OpenAI", "model": "tts-1", "label": "TTS 1", "hermes": "@openai:tts-1"},
    ], {"anthropic", "openai-codex", "openai"}))
    monkeypatch.setattr(mc, "_opencode_models", lambda: [])
    monkeypatch.setattr(mc, "_studio_models", lambda: (
        [{"id": "soul-2", "label": "Soul 2", "type": "image", "here": True}],
        [{"id": "ogai:kling-3", "label": "Kling 3", "type": "video", "provider": "Kling"}]))
    import api.config as cfg
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "claude-sonnet-4-6")
    for k in ("ASSIMILIS_LOCAL_TTS_URL", "ASSIMILIS_LOCAL_TTS_MODEL", "ASSIMILIS_LOCAL_TTS_VOICE", "ASSIMILIS_LOCAL_TTS_VOICES",
              "ASSIMILIS_LOCAL_TTS_KEY", "COMFYUI_BASE_URL"):
        monkeypatch.delenv(k, raising=False)
    mc._CACHE.update(at=0.0, data=None)
    yield tmp_path
    mc._CACHE.update(at=0.0, data=None)


@pytest.fixture
def engine(lists, monkeypatch):
    Engine.asked = []
    srv = HTTPServer(("127.0.0.1", 0), Engine)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", f"http://127.0.0.1:{srv.server_address[1]}")
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_MODEL", "chatterbox")
    mc._CACHE.update(at=0.0, data=None)
    yield lists
    srv.shutdown()
    srv.server_close()


def audio(cat):
    return [m for m in cat["models"] if m["type"] == "audio"]


# ---- The speech engine is an audio model ------------------------------------------------------------------------------

def test_with_no_speech_engine_the_list_is_as_it_was(lists, monkeypatch):
    monkeypatch.setattr(importlib.util, "find_spec", lambda name, *a: None if name == "edge_tts" else object())
    cat = mc.catalog(force=True)
    assert [m["label"] for m in audio(cat)] == ["TTS 1"] and "speech" not in cat["sources"]


def test_the_edge_voices_are_listed_when_the_package_is_there(lists, monkeypatch):
    monkeypatch.setattr(importlib.util, "find_spec", lambda name, *a: object())
    row = next(m for m in audio(mc.catalog(force=True)) if m["key"] == "speech:edge")
    assert row["label"] == "Edge voices" and row["runs"]["speech"] == "speech:edge" and "local" not in row


def test_the_owners_local_engine_is_listed_and_named(engine):
    cat = mc.catalog(force=True)
    row = next(m for m in audio(cat) if m["key"] == "speech:local")
    assert row["label"] == "Local speech (chatterbox)" and row["provider"] == "Local speech engine"
    assert row["runs"] == {
        "speech": "speech:local",
        "assimilis": "speech:local",
        "opencode": "assimilis-audio/speech:local",
        "openmausbot": "openai-compat-assimilis/speech:local",
    }
    assert row["local"] is True and row["here"] is True and cat["sources"]["speech"] == {"ok": True, "count": 1}
    types = [m["type"] for m in cat["models"]]                                    # still grouped by type, in order
    assert types == sorted(types, key=[t["id"] for t in mc.TYPES].index)
    assert {"text", "code", "image", "video", "audio"} <= set(types)


def test_every_agent_is_offered_it_through_assimilis(engine):
    data = ap.list_openai_models(force=True)["data"]
    mine = next(m for m in data if m["id"] == "speech:local")
    assert mine["assimilis_type"] == "audio" and mine["owned_by"] == "Local speech engine"
    assert {m["assimilis_type"] for m in data} >= {"text", "code", "image", "video", "audio"}
    provs = oc.build_assimilis_providers(base_url="http://127.0.0.1:1/api/public/assimilis/v1", api_key="k")
    assert "speech:local" in provs["assimilis-audio"]["models"]
    assert set(provs) >= {"assimilis-text", "assimilis-code", "assimilis-image", "assimilis-video", "assimilis-audio"}


def test_it_says_the_words_and_answers_with_a_link_to_the_sound(engine):
    res = ap.complete_text("speech:local", [{"role": "user", "content": "Welcome to the show."}])
    assert Engine.asked[-1]["input"] == "Welcome to the show." and Engine.asked[-1]["model"] == "chatterbox"
    assert res["media_kind"] == "audio" and res["model"] == "speech:local"
    assert res["media_url"].startswith("api/media?path=") and res["media_url"].endswith(".mp3")
    assert f"[Listen]({res['media_url']})" in res["text"]
    kept = Path(unquote(res["media_url"][len("api/media?path="):]))
    assert kept.read_bytes() == MP3 and kept.parent.parent == engine / "assimilis-speech"
    assert ap.resolve_target("assimilis-audio/speech:local")["kind"] == "speech"   # OpenCode's own name for it
    with pytest.raises(ap.ProviderError, match="Words to say are needed"):
        ap.complete_text("speech:local", [{"role": "user", "content": "   "}])


def test_a_named_speech_model_says_everything_auto_leaves_the_instruction_out(engine):
    ap.complete_text("speech:local", [{"role": "user", "content": "Read this aloud: welcome to the show"}])
    assert Engine.asked[-1]["input"] == "Read this aloud: welcome to the show"
    res = ap.complete_text("auto", [{"role": "user", "content": "Read this aloud: welcome to the show"}])
    assert Engine.asked[-1]["input"] == "welcome to the show"
    assert res["routed"]["task"] == "audio" and res["routed"]["model"] == "speech:local" and res["routed"]["say"] == "welcome to the show"
    assert res["media_kind"] == "audio"


def test_an_engine_that_is_off_says_so_by_name(lists, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_LOCAL_TTS_URL", "http://127.0.0.1:9")
    mc._CACHE.update(at=0.0, data=None)
    with pytest.raises(ap.ProviderError) as e:
        ap.complete_text("speech:local", [{"role": "user", "content": "Hello."}])
    assert e.value.status == 502 and "local speech engine at" in e.value.message and "did not answer" in e.value.message


def test_a_server_with_no_engine_says_there_is_none(lists):
    with pytest.raises(ap.ProviderError) as e:
        ap._run_speech("speech:edge", "Hello.", speak=False)
    assert e.value.status == 503 and "no speech engine" in e.value.message


# ---- Routing: the audio task now has a model that runs -----------------------------------------------------------------

def test_an_audio_task_goes_to_the_speech_engine(engine):
    pick = mr.auto_pick("audio", mc.catalog(force=True))
    assert (pick["model"], pick["via"], pick["type"]) == ("speech:local", "complete", "audio")
    assert pick["why"] == "Audio model: runs on your own speech engine"
    got = mr.route("auto", 'Make a voice-over that says "Three, two, one, go"')
    assert (got["task"], got["model"], got["say"]) == ("audio", "speech:local", "Three, two, one, go")
    assert "say" not in mr.route("auto", "write a python script")
    mr.set_override("audio", "speech:local")                       # it can be the owner's choice too
    assert mr.table()["tasks"][-1]["override"]["label"] == "Local speech (chatterbox)"
    with pytest.raises(mr.RoutingError, match="nothing on this server runs it"):
        mr.set_override("audio", "@openai:tts-1")                  # a provider's name for a model nothing here runs


@pytest.mark.parametrize("text,say", [
    ("Read this aloud: welcome to the show", "welcome to the show"),
    ("Please say this out loud:\nLine one.\nLine two.", "Line one.\nLine two."),
    ('Make a voice-over that says "Hello there"', "Hello there"),
    ("Narrate: the fox crossed the snow", "the fox crossed the snow"),
    ("text to speech for the intro", "text to speech for the intro"),     # nothing to cut: say it all
    ("Welcome to the show.", "Welcome to the show."),
])
def test_the_words_to_say(text, say):
    assert mr.spoken_text(text) == say


# ---- The pickers ------------------------------------------------------------------------------------------------------

def test_every_picker_is_on_the_shared_list():
    for call in ("registerModelPicker('conv', sharedPicker('hermes', 'text', {",          # the chat bar
                 "return modelButtonHtml('ai-' + obj.id, sharedPicker('hermes', 'text', {",  # every AI Brain
                 "return modelButtonHtml('aaio-' + obj.id + '-' + bot.id, sharedPicker('hermes', 'text', {",  # the Bot HQ card
                 "const picker = sharedPicker('opencode', 'code', {",                      # every OpenCode card
                 "return modelButtonHtml('tpu-' + obj.id, sharedPicker('hermes', 'text', {",  # a TPU
                 "const base = sharedPicker('hermes', t.types[0], {"):                     # the routing panel's rows
        assert call in JS, call
    assert "hermesApi('/api/models/all', undefined, 'GET')" in BOTHQ                      # Bot HQ's own page
    assert "models (${list.length}) · via Assimilis" in JS                                # the studio card: the other types
    # A TPU's model was a box to type a name into.
    assert 'placeholder="default model" onchange="AssimilisWorld.tpuSet(' not in JS
    # OpenCode's card offers Auto as Assimilis's own model for it.
    assert "{ id: 'assimilis-text/auto', label: 'Auto'" in JS
    # Nothing is greyed: a model another agent owns runs through Assimilis.
    assert "disabled: false" in JS and "<option disabled>" not in BOTHQ


def test_a_speech_model_runs_from_every_chat_picker():
    # The World and Bot HQ's page hand a speech model to /api/world/models/complete, with the person's words only.
    assert "complete: /^(higgsfield|ogai|comfyui|opencode|openmausbot|speech):/.test(want)" in JS
    assert "if (/^speech:/.test(route.model)) return (route.routed && route.routed.say) || own;" in JS
    assert "/^(higgsfield|ogai|comfyui|speech):/.test(String(id || ''))" in BOTHQ
    assert "says the words you type" in JS and "function studioSpokenHtml(text)" in JS    # the studio card
