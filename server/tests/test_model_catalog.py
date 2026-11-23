"""DAOP2 step 3 (owner, 2026-11-20): one model list for every agent, grouped by type.

"Within every agent's model list they have access to all other agents' models... every model is grouped by type."
"""
import re
from pathlib import Path

import pytest

from api import model_catalog as mc

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
BOTHQ = (REPO / "static" / "bothq-app.js").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")


@pytest.fixture
def sources(monkeypatch):
    monkeypatch.setattr(mc, "_assimilis_models", lambda: ([
        {"provider": "anthropic", "providerLabel": "Anthropic", "model": "claude-x", "label": "Claude X", "hermes": "@anthropic:claude-x"},
        {"provider": "openai", "providerLabel": "OpenAI", "model": "gpt-image-1", "label": "GPT Image 1", "hermes": "@openai:gpt-image-1"},
        {"provider": "bedrock", "providerLabel": "AWS Bedrock", "model": "titan-embed", "label": "Titan Embed", "hermes": "titan-embed"},
    ], {"anthropic", "openai", "bedrock"}))
    monkeypatch.setattr(mc, "_opencode_models", lambda: [
        {"oc": "anthropic", "ocLabel": "Anthropic", "model": "claude-x", "label": "Claude X", "hint": None},
        {"oc": "deepseek", "ocLabel": "DeepSeek", "model": "deepseek-coder", "label": "DeepSeek Coder", "hint": None},
        {"oc": "opencode", "ocLabel": "OpenCode Zen", "model": "big-pickle", "label": "Big Pickle", "hint": None},
    ])
    monkeypatch.setattr(mc, "_studio_models", lambda: (
        [{"id": "soul-2", "label": "Soul 2", "type": "image", "here": True}],
        [{"id": "ogai:kling-3", "label": "Kling 3", "type": "video", "provider": "KLING_AI"}],
    ))
    return mc.build()


def by_label(data, label):
    return next(m for m in data["models"] if m["label"] == label)


def test_every_agents_models_are_in_one_list_grouped_by_type(sources):
    assert [t["id"] for t in sources["types"]] == ["text", "code", "image", "video", "audio", "embedding"]
    types = [m["type"] for m in sources["models"]]
    assert types == sorted(types, key=[t["id"] for t in mc.TYPES].index)          # grouped by type, in order
    assert {m["label"] for m in sources["models"]} == {"Claude X", "GPT Image 1", "Titan Embed", "DeepSeek Coder",
                                                       "Big Pickle", "Soul 2", "Kling 3"}
    assert all(s["ok"] for s in sources["sources"].values())


def test_the_same_model_from_two_agents_is_one_entry_that_runs_in_both(sources):
    claude = by_label(sources, "Claude X")
    assert claude["sources"] == ["Assimilis", "OpenCode"]
    assert claude["runs"]["hermes"] == "@anthropic:claude-x"
    assert claude["runs"]["opencode"] == "anthropic/claude-x"
    assert claude["runs"]["assimilis"] == "@anthropic:claude-x"
    assert sum(1 for m in sources["models"] if m["label"] == "Claude X") == 1


def test_bridges_follow_the_keys_each_side_has(sources):
    # OpenCode's DeepSeek: Assimilis has no DeepSeek key, so direct runs are OpenCode, plus Assimilis bridge.
    ds = by_label(sources, "DeepSeek Coder")
    assert ds["type"] == "code" and ds["runs"]["opencode"] == "deepseek/deepseek-coder"
    assert ds["runs"]["assimilis"] == "opencode:deepseek/deepseek-coder"
    # OpenCode's own provider has no Assimilis counterpart, still reachable via Assimilis bridge.
    assert by_label(sources, "Big Pickle")["runs"]["opencode"] == "opencode/big-pickle"
    assert by_label(sources, "Big Pickle")["runs"]["assimilis"] == "opencode:opencode/big-pickle"
    # Image and embedding models route through Assimilis into OpenCode too; studio models run in the studio.
    assert by_label(sources, "GPT Image 1")["type"] == "image" and "hermes" not in by_label(sources, "GPT Image 1")["runs"]
    assert by_label(sources, "Titan Embed")["type"] == "embedding"
    assert by_label(sources, "Soul 2")["runs"]["studio"] == "soul-2"
    assert by_label(sources, "Soul 2")["runs"]["opencode"] == "assimilis-image/higgsfield:soul-2"
    assert by_label(sources, "Kling 3")["runs"]["studio"] == "ogai:kling-3" and by_label(sources, "Kling 3")["type"] == "video"
    assert by_label(sources, "Kling 3")["provider"] == "Kling Ai"                 # KLING_AI, made readable


def test_a_source_that_is_down_never_hides_the_others(monkeypatch):
    monkeypatch.setattr(mc, "_assimilis_models", lambda: ([{"provider": "openai", "providerLabel": "OpenAI", "model": "gpt-5",
                                                             "label": "GPT-5", "hermes": "@openai:gpt-5"}], {"openai"}))
    def down():
        raise RuntimeError("OpenCode is not running on this server")
    monkeypatch.setattr(mc, "_opencode_models", down)
    monkeypatch.setattr(mc, "_studio_models", lambda: ([], []))
    d = mc.build()
    assert d["sources"]["opencode"] == {"ok": False, "count": 0, "error": "OpenCode is not running on this server"}
    gpt = by_label(d, "GPT-5")
    assert gpt["runs"]["hermes"] == "@openai:gpt-5"
    assert gpt["runs"]["opencode"] == "openai/gpt-5"    # shared with OpenCode on pick
    assert gpt["runs"]["assimilis"] == "@openai:gpt-5"


@pytest.mark.parametrize("mid,label,kind", [
    ("claude-sonnet", "Claude Sonnet", "text"), ("qwen3-coder", "Qwen3 Coder", "code"), ("gpt-5-codex", "", "code"),
    ("dall-e-3", "", "image"), ("gemini-2.5-flash-image", "", "image"), ("veo-3", "", "video"),
    ("whisper-1", "", "audio"), ("eleven-tts", "", "audio"), ("text-embedding-3", "", "embedding"),
])
def test_kind_of(mid, label, kind):
    assert mc.kind_of(mid, label) == kind


def test_every_picker_uses_the_shared_list():
    assert 'if parsed.path == "/api/models/all":' in ROUTES
    assert "registerModelPicker('conv', sharedPicker('hermes', 'text', {" in JS            # the chat bar
    assert "return modelButtonHtml('ai-' + obj.id, sharedPicker('hermes', 'text', {" in JS  # every AI Brain
    assert "const picker = sharedPicker('opencode', 'code', {" in JS                       # every OpenCode
    assert "sharedPicker('hermes', 'text', {" in JS and "aaioBotModelButtonHtml(obj, selBot, curModel)" in JS  # canvas Bot HQ
    assert "models (${list.length}) · via Assimilis" in JS and "answers in text" in JS     # the studio groups and runs the rest
    assert "BotHQApp.setBotEngine('${jsStr(selBot.id)}','hermes',this.value)" in BOTHQ    # the Bot HQ tab
    assert "<span>Provider</span>" not in BOTHQ and "<span>Provider</span>" not in JS
    # Every model is selectable across agents (not disabled/greyed out) via Assimilis.
    assert "disabled: false" in JS
    assert "<option disabled>" not in BOTHQ
    # A Brain's pick is used: it goes through routeModel (a named model comes back as it is; "Auto" is routed).
    assert "const route = await routeModel(tpuModel || aiObj.modelOverride, userText, attachments);" in JS
    assert "if (pickedModel) startBody.model = pickedModel;" in JS
    # Picking an Assimilis model in OpenCode shares that key with OpenCode first (server to server).
    assert "!connected.has(v) ? API.ocShareKeys(obj.id) : Promise.resolve()" in JS


def test_a_studio_model_not_on_this_server_says_so():
    assert "(m.here === false ? ' · not on this server' : '')" in JS
