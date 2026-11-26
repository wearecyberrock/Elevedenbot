"""Owner order 2026-11-22, item 1 (plan section 4, item 4): Assimilis picks a model by the kind of task, and the
owner can override the choice.

api/model_router.py is the one place that decides. These tests cover: which task a message is, which model the
automatic pick gives for each task, the owner's own choice (kept on disk, so it survives a restart), and the three
callers: POST /api/models/route, /api/chat/start and the Assimilis provider ("auto" as a model id).
"""
from __future__ import annotations

import importlib
import io
import json
import stat
from pathlib import Path

import pytest

from api import assimilis_provider as ap
from api import model_catalog as mc
from api import model_router as mr
from api import opencode_proxy as oc

REPO = Path(__file__).resolve().parents[1]
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")

LLM = [
    ("anthropic", "Anthropic", "claude-sonnet-4-6", "Claude Sonnet 4.6"),
    ("anthropic", "Anthropic", "claude-opus-4-6", "Claude Opus 4.6"),
    ("anthropic", "Anthropic", "claude-haiku-4-5", "Claude Haiku 4.5"),
    ("anthropic", "Anthropic", "claude-3-5-haiku-20241022", "Claude 3.5 Haiku"),
    ("openai-codex", "OpenAI Codex", "gpt-5.3-codex", "GPT-5.3 Codex"),
    ("openai-codex", "OpenAI Codex", "gpt-5-codex", "GPT-5 Codex"),
    ("deepseek", "DeepSeek", "deepseek-chat", "DeepSeek Chat"),
    ("deepseek", "DeepSeek", "deepseek-reasoner", "DeepSeek Reasoner"),
    ("custom:local", "Local", "deepseek-r1-abliterated", "DeepSeek R1 Abliterated"),
    ("openai", "OpenAI", "gpt-5-mini", "GPT-5 Mini"),
    ("openai", "OpenAI", "tts-1", "TTS 1"),
]


@pytest.fixture
def world(monkeypatch, tmp_path):
    """A shared list with text, code, image, video and audio models, and an empty state folder."""
    from api import provider_health
    provider_health.clear()
    monkeypatch.setattr(mr, "_state_dir", lambda: tmp_path)
    monkeypatch.delenv("ASSIMILIS_LOCAL_TTS_URL", raising=False)
    monkeypatch.delenv("COMFYUI_BASE_URL", raising=False)
    monkeypatch.setattr(mc, "_speech_models", lambda: [])
    monkeypatch.setattr(mc, "_openmausbot_models", lambda: [])
    monkeypatch.setattr(mc, "_assimilis_models", lambda: (
        [{"provider": p, "providerLabel": pl, "model": m, "label": lab, "hermes": f"@{p}:{m}"} for p, pl, m, lab in LLM],
        {p for p, _, _, _ in LLM}))
    monkeypatch.setattr(mc, "_opencode_models", lambda: [
        {"oc": "opencode", "ocLabel": "OpenCode Zen", "model": "big-pickle", "label": "Big Pickle", "hint": None}])
    monkeypatch.setattr(mc, "_studio_models", lambda: (
        [{"id": "soul-2", "label": "Soul 2", "type": "image", "here": True},
         {"id": "far-away", "label": "Far Away", "type": "image", "here": False},
         {"id": "veo-x", "label": "Veo X", "type": "video", "here": True}],
        [{"id": "ogai:kling-3", "label": "Kling 3", "type": "video", "provider": "Kling"}]))
    import api.config as cfg
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "claude-sonnet-4-6")
    monkeypatch.setattr(mr, "_active_provider_id", lambda: "")
    mc._CACHE.update(at=0.0, data=None)
    yield mc.catalog(force=True)
    mc._CACHE.update(at=0.0, data=None)
    provider_health.clear()


# ---- Which task a message is ----------------------------------------------------------------------------------------

@pytest.mark.parametrize("text,task", [
    ("Fix the bug in this function:\n```python\ndef add(a, b): return a - b\n```", "coding"),
    ("Write a Python script that renames every file in a folder", "coding"),
    ("Traceback (most recent call last):\n  File \"x.py\", line 3\nTypeError: bad operand", "coding"),
    ("why does server.py crash on start?", "coding"),
    ("Write code in Python to generate an image thumbnail", "coding"),        # code wins over "generate an image"
    ("Make a picture of a red fox in the snow", "image"),
    ("design a logo for a coffee shop", "image"),
    ("Create a 5 second video of waves at sunset", "video"),
    ("Animate this into a short clip", "video"),
    ("Read this aloud: welcome to the show", "audio"),
    ("Make a voice-over for the intro", "audio"),
    ("Think step by step: which of these three plans has the best trade-offs?", "reasoning"),
    ("Write a long-form essay on the fall of Rome", "reasoning"),
    ("tl;dr of this in one line", "fast"),
    ("hi", "fast"),
    ("Translate 'good morning' into French", "fast"),
    ("What should I cook for dinner tonight with rice and eggs?", "general"),
    ("", "general"),
])
def test_the_task_of_a_message(text, task):
    assert mr.classify(text)["task"] == task


def test_an_attached_picture_is_vision_unless_a_video_is_asked_for():
    assert mr.classify("what is in this?", has_image=True)["task"] == "vision"
    assert mr.classify("fix the bug in this screenshot", has_image=True)["task"] == "vision"   # it must be seen first
    assert mr.classify("animate this into a video", has_image=True)["task"] == "video"
    assert all(mr.classify(t)["why"] for t in ("hi", "make a picture of a cat", "x"))


def test_auto_ids():
    for ok in ("auto", "Auto", "assimilis-auto", "auto:coding", "auto:video"):
        assert mr.is_auto(ok), ok
    for no in ("", None, "automatic", "@anthropic:claude-x", "auto:", "autos", "auto:coding:x"):
        assert not mr.is_auto(no), no
    assert mr.auto_task("auto:coding") == "coding"
    assert mr.auto_task("auto") == "" and mr.auto_task("auto:nonsense") == ""


# ---- Which model does a task ----------------------------------------------------------------------------------------

def test_the_automatic_pick_for_every_task(world):
    pick = {t: mr.auto_pick(t, world) for t in mr.TASK_IDS}
    assert pick["general"]["model"] == "@anthropic:claude-sonnet-4-6"       # the model set in Settings
    assert pick["coding"]["model"] == "@openai-codex:gpt-5.3-codex"         # a code model, the newest by name
    assert pick["reasoning"]["model"] == "@anthropic:claude-opus-4-6"       # reasoning tier, the default's provider
    assert pick["fast"]["model"] == "@anthropic:claude-haiku-4-5"           # small tier, the default's provider, newest
    assert pick["vision"]["model"] == "@anthropic:claude-sonnet-4-6"        # the default reads pictures: keep it
    assert pick["image"]["model"] == "higgsfield:soul-2"                    # runs on this server ("far-away" does not)
    assert pick["video"]["model"] == "higgsfield:veo-x"
    assert pick["audio"]["model"] == "@anthropic:claude-sonnet-4-6"         # no audio model runs here: say so
    assert "No audio model runs on this server" in pick["audio"]["why"]
    assert [pick[t]["via"] for t in ("general", "coding", "image", "video")] == ["chat", "chat", "complete", "complete"]
    assert all(p["why"] and p["label"] for p in pick.values())
    # No price and no speed is claimed anywhere.
    blob = json.dumps(pick).lower()
    assert not any(w in blob for w in ("cheap", "price", "cost", "$", "faster", "fastest", "tokens per"))


def test_the_default_is_kept_when_it_fits_and_left_when_it_does_not(world, monkeypatch):
    import api.config as cfg
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "@deepseek:deepseek-chat")
    assert mr.auto_pick("general", world)["model"] == "@deepseek:deepseek-chat"
    assert mr.auto_pick("reasoning", world)["model"] == "@deepseek:deepseek-reasoner"     # the same provider first
    assert mr.auto_pick("vision", world)["model"].startswith("@anthropic:claude-")        # DeepSeek Chat reads no pictures
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "@openai-codex:gpt-5-codex")
    assert mr.auto_pick("coding", world)["model"] == "@openai-codex:gpt-5-codex"          # already a code model
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "something-not-in-the-list")
    general = mr.auto_pick("general", world)
    assert general["model"] == "" and general["label"] == "Default model" and general["via"] == "chat"


def test_a_video_from_a_picture_takes_a_model_that_starts_from_one(world):
    models = world["models"] + [{"key": "comfyui:wan-i2v", "label": "Wan picture to video", "type": "video",
                                 "provider": "ComfyUI", "sources": ["ComfyUI"], "here": True, "local": True,
                                 "needs_image": True,
                                 "runs": {"studio": "comfyui:wan-i2v", "assimilis": "comfyui:wan-i2v"}}]
    cat = {"models": models}
    assert mr.auto_pick("video", cat)["model"] == "higgsfield:veo-x"                       # no picture: not that one
    with_picture = mr.auto_pick("video", cat, has_image=True)
    assert with_picture["model"] == "comfyui:wan-i2v" and "your own ComfyUI" in with_picture["why"]


# ---- The owner's own choice -----------------------------------------------------------------------------------------

def test_the_owners_choice_wins_and_survives_a_restart(world, tmp_path):
    assert mr.route("auto", "think step by step about this plan")["model"] == "@anthropic:claude-opus-4-6"
    mr.set_override("reasoning", "@custom:local:deepseek-r1-abliterated")       # plan 4.4: the local worker
    mr.set_override("general", "@anthropic:claude-sonnet-4-6")                  # ...and the steady tool caller
    got = mr.route("auto", "think step by step about this plan")
    assert (got["task"], got["model"], got["by"]) == ("reasoning", "@custom:local:deepseek-r1-abliterated", "owner")
    assert mr.route("auto", "what is for dinner?")["model"] == "@anthropic:claude-sonnet-4-6"

    f = tmp_path / "model-routing.json"
    assert stat.S_IMODE(f.stat().st_mode) == 0o600
    assert json.loads(f.read_text())["overrides"]["reasoning"] == "@custom:local:deepseek-r1-abliterated"

    fresh = importlib.reload(mr)                                                # a new process reads the same file
    try:
        fresh._state_dir = lambda: tmp_path
        again = fresh.route("auto", "think step by step about this plan")
        assert (again["model"], again["by"]) == ("@custom:local:deepseek-r1-abliterated", "owner")
        row = next(t for t in fresh.table()["tasks"] if t["id"] == "reasoning")
        assert row["override"]["label"] == "DeepSeek R1 Abliterated"
        assert row["chosen"]["model"] == "@custom:local:deepseek-r1-abliterated"
        assert row["auto"]["model"] == "@anthropic:claude-opus-4-6"             # the automatic pick is still shown

        fresh.set_override("reasoning", "")                                     # back to the automatic pick
        assert fresh.route("auto", "think step by step")["by"] == "auto"
        assert "reasoning" not in json.loads(f.read_text())["overrides"]
    finally:
        importlib.reload(mr)


def test_a_choice_must_be_a_listed_model_of_the_right_type_that_runs(world):
    with pytest.raises(mr.RoutingError, match="Unknown task"):
        mr.set_override("poetry", "@anthropic:claude-opus-4-6")
    with pytest.raises(mr.RoutingError, match="not in the shared list"):
        mr.set_override("coding", "@nobody:nothing")
    with pytest.raises(mr.RoutingError, match="is a image model"):
        mr.set_override("coding", "higgsfield:soul-2")
    with pytest.raises(mr.RoutingError, match="nothing on this server runs it"):
        mr.set_override("audio", "@openai:tts-1")
    assert mr.load()["overrides"] == {}
    mr.set_override("image", "higgsfield:far-away")                 # a listed picture model is the owner's to choose
    assert mr.route("auto", "make a picture of a cat")["model"] == "higgsfield:far-away"


def test_a_choice_that_left_the_list_falls_back_and_says_so(world, tmp_path):
    (tmp_path / "model-routing.json").write_text(json.dumps(
        {"overrides": {"coding": "@gone:model-x", "bogus": "x", "fast": 7}, "auto_default": True}))
    assert mr.load() == {"overrides": {"coding": "@gone:model-x"}, "auto_default": True}
    got = mr.route("auto", "write a python script")
    assert got["model"] == "@openai-codex:gpt-5.3-codex" and got["by"] == "auto"
    assert "@gone:model-x, is not in the list now" in got["why"]
    row = next(t for t in mr.table()["tasks"] if t["id"] == "coding")
    assert row["override_missing"] is True and row["chosen"]["model"] == "@openai-codex:gpt-5.3-codex"
    (tmp_path / "model-routing.json").write_text("not json")
    assert mr.load() == {"overrides": {}, "auto_default": False}


def test_auto_for_chats_with_no_model_is_off_until_the_owner_turns_it_on(world):
    assert mr.table()["auto_default"] is False
    mr.set_auto_default(True)
    assert mr.table()["auto_default"] is True and mr.load()["overrides"] == {}
    mr.set_override("fast", "@openai:gpt-5-mini")
    mr.set_auto_default(False)
    assert mr.load() == {"overrides": {"fast": "@openai:gpt-5-mini"}, "auto_default": False}


def test_the_table_lists_every_task_the_owner_asked_for(world):
    t = mr.table()
    assert [r["id"] for r in t["tasks"]] == ["general", "coding", "reasoning", "fast", "vision", "image", "video", "audio"]
    assert {"coding", "vision", "video", "audio", "fast", "reasoning"} <= {r["id"] for r in t["tasks"]}
    assert all(r["chosen"] == r["auto"] and r["override"] is None for r in t["tasks"])


def test_a_named_task_skips_the_guess(world):
    got = mr.route("auto:coding", "what is for dinner?")
    assert (got["task"], got["model"], got["task_why"]) == ("coding", "@openai-codex:gpt-5.3-codex", "The task was named")


# ---- The callers ----------------------------------------------------------------------------------------------------

def test_the_provider_runs_auto_through_the_router(world, monkeypatch):
    ran = []
    monkeypatch.setattr(ap, "_run_hermes_inprocess",
                        lambda model, messages, system_prompt="": ran.append(("hermes", model)) or {"text": "ok", "model": model})
    monkeypatch.setattr(ap, "_run_studio",
                        lambda model, kind, prompt: ran.append(("studio", model, kind)) or {"text": "![x](u)", "model": model})

    res = ap.complete_text("auto", [{"role": "user", "content": "Write a Python script that sorts a list"}])
    assert ran[-1] == ("hermes", "@openai-codex:gpt-5.3-codex")
    assert res["routed"]["task"] == "coding" and res["routed"]["label"] == "GPT-5.3 Codex"

    ap.complete_text("assimilis-text/auto", [{"role": "user", "content": "Make a picture of a fox"}])
    assert ran[-1] == ("studio", "soul-2", "image")
    ap.complete_text("auto", [{"role": "user", "content": "create a short video of rain"}])
    assert ran[-1] == ("studio", "veo-x", "video")
    ap.complete_text("auto", [{"role": "user", "content": [
        {"type": "text", "text": "what is this?"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,AA"}}]}])
    assert ran[-1] == ("hermes", "@anthropic:claude-sonnet-4-6")              # vision: the default reads pictures
    ap.complete_text("auto:fast", [{"role": "user", "content": "anything at all"}])
    assert ran[-1] == ("hermes", "@anthropic:claude-haiku-4-5")

    mr.set_override("coding", "@deepseek:deepseek-chat")
    res = ap.complete_text("auto", [{"role": "user", "content": "refactor this function"}])
    assert ran[-1] == ("hermes", "@deepseek:deepseek-chat") and res["routed"]["by"] == "owner"

    plain = ap.complete_text("@anthropic:claude-opus-4-6", [{"role": "user", "content": "write a python script"}])
    assert ran[-1] == ("hermes", "@anthropic:claude-opus-4-6") and "routed" not in plain    # a named model is left alone


def test_auto_with_no_default_in_the_list_runs_the_settings_model(world, monkeypatch):
    import api.config as cfg
    monkeypatch.setattr(cfg, "get_effective_default_model", lambda *a, **k: "not-listed")
    ran = []
    monkeypatch.setattr(ap, "_run_hermes_inprocess",
                        lambda model, messages, system_prompt="": ran.append(model) or {"text": "ok", "model": model})
    res = ap.complete_text("auto", [{"role": "user", "content": "what is for dinner?"}])
    assert ran == [""] and res["routed"]["task"] == "general"


class _Handler:
    def __init__(self, headers):
        self.headers, self.command, self.status, self.wfile = headers, "POST", None, io.BytesIO()

    def send_response(self, status):
        self.status = status

    def send_header(self, k, v):
        pass

    def end_headers(self):
        pass


def test_the_openai_endpoint_lists_auto_and_says_which_model_answered(world, monkeypatch, tmp_path):
    monkeypatch.setattr(ap, "_state_dir", lambda: tmp_path)
    monkeypatch.delenv("ASSIMILIS_PROVIDER_KEY", raising=False)
    monkeypatch.setattr(ap, "_run_hermes_inprocess", lambda model, messages, system_prompt="": {"text": "done", "model": model})
    ids = [m["id"] for m in ap.list_openai_models(force=True)["data"]]
    assert ids[0] == "auto" and ids.count("auto") == 1 and "@anthropic:claude-opus-4-6" in ids

    h = _Handler({"Authorization": "Bearer " + ap.key()})
    ap.handle_http("POST", "chat/completions", h, {"model": "auto", "messages": [{"role": "user", "content": "fix this bug in app.py"}]})
    out = json.loads(h.wfile.getvalue())
    assert h.status == 200 and out["choices"][0]["message"]["content"] == "done"
    assert out["assimilis_routed"]["task"] == "coding" and out["assimilis_routed"]["model"] == "@openai-codex:gpt-5.3-codex"

    h = _Handler({"Authorization": "Bearer " + ap.key()})
    ap.handle_http("POST", "chat/completions", h, {"model": "@anthropic:claude-opus-4-6", "messages": [{"role": "user", "content": "hi"}]})
    assert "assimilis_routed" not in json.loads(h.wfile.getvalue())


def test_opencode_is_offered_auto_in_its_text_block(world, monkeypatch, tmp_path):
    monkeypatch.setattr(ap, "_state_dir", lambda: tmp_path)
    provs = oc.build_assimilis_providers(base_url="http://127.0.0.1:1/api/public/assimilis/v1", api_key="k")
    assert list(provs["assimilis-text"]["models"])[0] == "auto"
    assert "@anthropic:claude-sonnet-4-6" in provs["assimilis-text"]["models"]
    assert "auto" not in provs["assimilis-image"]["models"]


def test_the_routes_use_the_router_and_nothing_else_decides():
    # The table, the owner's choice and one request's route are all answered by api/model_router.py.
    assert ROUTES.count('if parsed.path == "/api/models/routing":') == 2          # GET and POST
    assert 'if parsed.path == "/api/models/route":' in ROUTES
    assert "model_router.set_override(" in ROUTES and "model_router.set_auto_default(" in ROUTES
    start = ROUTES[ROUTES.index("def _handle_chat_start("):ROUTES.index("def _resolve_chat_workspace_with_recovery(")]
    assert "model_router.is_auto(requested_model)" in start and "model_router.route(" in start
    assert 'body.get("route_text")' in start                                      # the person's own words decide
