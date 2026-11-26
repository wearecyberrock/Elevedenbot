"""Tests for Item 2: Every model in every agent (owner, 2026-11-21).

Covers:
1. Assimilis loopback OpenAI-compatible provider (/api/public/assimilis/v1/models & /chat/completions,
   both JSON and SSE streaming, Bearer key auth, subscription models like Antigravity & Codex,
   studio image/video models, OpenCode-only models, gateway probe).
2. OpenCode custom provider sync (grouped by type: assimilis-text, assimilis-code, assimilis-image, etc.,
   runtime opencode.json mode 0600, subscription model mapping, no feedback loop in model_catalog).
3. Open Higgsfield platform backend (GET /models shared catalog, POST /assimilis/run text answers)
   + world_studio text runs + install-time patch-shared-models.py on a scratch copy of components/open-higgsfield.
"""
from __future__ import annotations

import importlib.util
import io
import json
import shutil
import stat
import time
from pathlib import Path

import pytest

from api import assimilis_provider as ap
from api import model_catalog as mc
from api import opencode_proxy as oc
from api import world_studio as ws
from api.open_higgsfield import platform as ohf_platform

REPO = Path(__file__).resolve().parents[2]


class _FakeHandler:
    def __init__(self, headers=None, command="POST"):
        self.headers = headers or {}
        self.command = command
        self.status = None
        self.resp_headers = {}
        self.wfile = io.BytesIO()

    def send_response(self, status):
        self.status = status

    def send_header(self, k, v):
        self.resp_headers[k.lower()] = v

    def end_headers(self):
        pass


@pytest.fixture
def patched_catalog(monkeypatch, tmp_path):
    monkeypatch.setattr(ap, "_state_dir", lambda: tmp_path)
    monkeypatch.delenv("ASSIMILIS_PROVIDER_KEY", raising=False)
    monkeypatch.setattr(mc, "_assimilis_models", lambda: ([
        {"provider": "antigravity", "providerLabel": "Google Antigravity (OAuth)", "model": "claude-sonnet-4-6",
         "label": "Claude Sonnet 4.6", "hermes": "@antigravity:claude-sonnet-4-6"},
        {"provider": "openai-codex", "providerLabel": "OpenAI Codex", "model": "gpt-5.3-codex",
         "label": "GPT-5.3 Codex", "hermes": "@openai-codex:gpt-5.3-codex"},
        {"provider": "anthropic", "providerLabel": "Anthropic", "model": "claude-opus-4-6",
         "label": "Claude Opus 4.6", "hermes": "@anthropic:claude-opus-4-6"},
    ], {"antigravity", "openai-codex", "anthropic"}))
    monkeypatch.setattr(mc, "_opencode_models", lambda: [
        {"oc": "opencode", "ocLabel": "OpenCode Zen", "model": "big-pickle", "label": "Big Pickle", "hint": None},
    ])
    monkeypatch.setattr(mc, "_studio_models", lambda: (
        [{"id": "soul-2", "label": "Soul 2", "type": "image", "here": True}],
        [{"id": "ogai:kling-3", "label": "Kling 3", "type": "video", "provider": "Kling"}],
    ))
    mc._CACHE.update(at=0.0, data=None)
    return mc.catalog(force=True)


def test_provider_key_created_0600_and_enforced(patched_catalog, tmp_path):
    k1 = ap.key()
    k2 = ap.key()
    assert k1 == k2 and k1.startswith("asim_")
    kf = tmp_path / "assimilis-provider-key.json"
    assert stat.S_IMODE(kf.stat().st_mode) == 0o600

    bad = _FakeHandler(headers={"Authorization": "Bearer wrong"}, command="GET")
    ap.handle_http("GET", "/models", bad)
    assert bad.status == 401

    good = _FakeHandler(headers={"Authorization": f"Bearer {k1}"}, command="GET")
    ap.handle_http("GET", "/models", good)
    assert good.status == 200
    payload = json.loads(good.wfile.getvalue())
    ids = {m["id"] for m in payload["data"]}
    assert "@antigravity:claude-sonnet-4-6" in ids
    assert "@openai-codex:gpt-5.3-codex" in ids
    assert "higgsfield:soul-2" in ids
    assert "ogai:kling-3" in ids
    assert "opencode:opencode/big-pickle" in ids


def test_provider_completions_json_and_sse_and_routing(patched_catalog, monkeypatch):
    seen = {}

    def fake_hermes(model_ref, messages, system_prompt=""):
        seen["hermes"] = (model_ref, messages)
        return {"text": f"Hello from {model_ref}", "model": model_ref, "via": "hermes"}

    def fake_studio(studio_model, media_type, prompt):
        seen["studio"] = (studio_model, media_type, prompt)
        return {"text": f"![{prompt}](/media/out.png)", "model": studio_model, "media_url": "/media/out.png", "media_kind": media_type}

    def fake_oc(oc_ref, prompt, system_prompt=""):
        seen["opencode"] = (oc_ref, prompt)
        return {"text": f"OpenCode answer for {oc_ref}", "model": oc_ref}

    monkeypatch.setattr(ap, "_run_hermes_inprocess", fake_hermes)
    monkeypatch.setattr(ap, "_run_studio", fake_studio)
    monkeypatch.setattr(ap, "_run_opencode", fake_oc)

    k = ap.key()
    # 1. Subscription model via typed OpenCode prefix (stream=false JSON)
    h1 = _FakeHandler(headers={"Authorization": f"Bearer {k}"})
    ap.handle_http("POST", "/chat/completions", h1, {
        "model": "assimilis-code/@openai-codex:gpt-5.3-codex",
        "messages": [{"role": "user", "content": "Write fib"}],
    })
    assert h1.status == 200
    d1 = json.loads(h1.wfile.getvalue())
    assert d1["choices"][0]["message"]["content"] == "Hello from @openai-codex:gpt-5.3-codex"
    assert seen["hermes"][0] == "@openai-codex:gpt-5.3-codex"

    # 2. Antigravity subscription model with SSE streaming (stream=true)
    h2 = _FakeHandler(headers={"Authorization": f"Bearer {k}"})
    ap.handle_http("POST", "/chat/completions", h2, {
        "model": "@antigravity:claude-sonnet-4-6",
        "stream": True,
        "messages": [{"role": "user", "content": "Hi"}],
    })
    assert h2.status == 200
    assert "text/event-stream" in h2.resp_headers["content-type"]
    sse = h2.wfile.getvalue().decode("utf-8")
    assert "Hello from @antigravity:claude-sonnet-4-6" in sse
    assert "data: [DONE]" in sse

    # 3. Studio image model called from a chat / OpenCode client
    h3 = _FakeHandler(headers={"Authorization": f"Bearer {k}"})
    ap.handle_http("POST", "/chat/completions", h3, {
        "model": "assimilis-image/higgsfield:soul-2",
        "messages": [{"role": "user", "content": "neon skyline"}],
    })
    assert h3.status == 200
    assert "/media/out.png" in json.loads(h3.wfile.getvalue())["choices"][0]["message"]["content"]
    assert seen["studio"] == ("soul-2", "image", "neon skyline")

    # 4. OpenCode-only model called from another agent
    res4 = ap.complete_text("opencode:opencode/big-pickle", [{"role": "user", "content": "test"}])
    assert res4["text"] == "OpenCode answer for opencode/big-pickle"
    assert seen["opencode"] == ("opencode/big-pickle", "test")

    # 5. Inline <think> blocks / reasoning stream as OpenAI reasoning_content SSE chunks
    monkeypatch.setattr(ap, "_run_hermes_inprocess", lambda m, msgs, system_prompt="": {
        "text": "The answer is 391.",
        "reasoning": "17 * 20 = 340, 17 * 3 = 51, 340 + 51 = 391.",
        "model": m,
        "via": "hermes",
    })
    h5 = _FakeHandler(headers={"Authorization": f"Bearer {k}"})
    ap.handle_http("POST", "/chat/completions", h5, {
        "model": "assimilis-code/@openai-codex:gpt-5.3-codex",
        "stream": True,
        "messages": [{"role": "user", "content": "17 * 23"}],
    })
    assert h5.status == 200
    sse5 = h5.wfile.getvalue().decode("utf-8")
    assert '"reasoning_content": "17 * 20 = 340' in sse5
    assert '"content": "The answer is 391."' in sse5


def test_opencode_assimilis_providers_grouped_by_type_with_subscriptions(patched_catalog, monkeypatch, tmp_path):
    cfg_path = tmp_path / "opencode.json"
    monkeypatch.setenv("ASSIMILIS_CODE_RUNTIME_CONFIG", str(cfg_path))
    calls = []

    def fake_internal(method, path, body=None):
        calls.append((method, path, body))
        return 200, {"ok": True}

    monkeypatch.setattr(oc, "_internal_call", fake_internal)
    info = oc.sync_assimilis_provider()

    assert "assimilis-text" in info["providers"]
    assert "assimilis-code" in info["providers"]
    assert "assimilis-image" in info["providers"]
    assert "assimilis-video" in info["providers"]
    assert info["live_patched"] is True
    assert cfg_path.is_file()
    assert stat.S_IMODE(cfg_path.stat().st_mode) == 0o600

    doc = json.loads(cfg_path.read_text(encoding="utf-8"))
    assert doc["permission"]["bash"] == "ask"
    assert doc["provider"]["assimilis-text"]["npm"] == "@ai-sdk/openai-compatible"
    assert doc["provider"]["assimilis-text"]["name"] == "Assimilis · Text"
    assert "@antigravity:claude-sonnet-4-6" in doc["provider"]["assimilis-text"]["models"]
    assert "@openai-codex:gpt-5.3-codex" in doc["provider"]["assimilis-code"]["models"]
    assert "higgsfield:soul-2" in doc["provider"]["assimilis-image"]["models"]
    assert any(m == "PATCH" and p == "/config" for m, p, _ in calls)
    assert any(m == "PUT" and p == "/auth/assimilis-code" for m, p, _ in calls)


def test_model_catalog_ignores_echoed_assimilis_providers_from_opencode(monkeypatch):
    monkeypatch.setattr(oc, "call", lambda m, p, b=None, q=None: (200, {
        "providers": [
            {"id": "assimilis-text", "name": "Assimilis · Text", "models": {"@antigravity:x": {"id": "@antigravity:x", "name": "X"}}},
            {"id": "deepseek", "name": "DeepSeek", "models": {"deepseek-coder": {"id": "deepseek-coder", "name": "DeepSeek Coder"}}},
        ]
    }))
    rows = mc._opencode_models()
    assert [r["oc"] for r in rows] == ["deepseek"]


def test_opencode_assimilis_model_handles_subscription_default(monkeypatch):
    from api import config as cfg_api
    monkeypatch.setattr(cfg_api, "get_effective_default_model", lambda: "@openai-codex:gpt-5.3-codex")
    monkeypatch.setattr(cfg_api, "resolve_model_provider", lambda m: ("gpt-5.3-codex", "openai-codex", ""))
    res = oc.assimilis_model()
    assert res["opencode"] == "assimilis-code/@openai-codex:gpt-5.3-codex"


def test_higgsfield_platform_models_and_text_answer(patched_catalog, monkeypatch, tmp_path):
    monkeypatch.setattr(ws, "_state_file", lambda: tmp_path / "studio.json")
    monkeypatch.setattr(ap, "complete_text", lambda model_id, messages, system_prompt="": {
        "text": f"Text reply from {model_id}: {messages[-1]['content']}",
        "model": model_id,
    })

    pkey = ohf_platform.key()
    headers = {"Authorization": f"Key {pkey}"}

    # 1. GET /models returns the grouped shared catalog
    cat, st = ohf_platform.handle("GET", "/models", headers)
    assert st == 200
    assert any(m["runs"].get("assimilis") == "@antigravity:claude-sonnet-4-6" for m in cat["models"])

    # 2. POST /assimilis/run with a text model answers in text
    queued, st2 = ohf_platform.handle("POST", "/assimilis/run", headers, {
        "model": "@antigravity:claude-sonnet-4-6",
        "prompt": "Give me 3 color palettes",
    })
    assert st2 == 200
    rid = queued["request_id"]

    # Poll until the background thread finishes
    final = {}
    for _ in range(50):
        final, st3 = ohf_platform.handle("GET", f"/requests/{rid}/status", headers)
        assert st3 == 200
        if final["status"] != "in_progress":
            break
        time.sleep(0.02)
    assert final["status"] == "completed"
    assert "Text reply from @antigravity:claude-sonnet-4-6: Give me 3 color palettes" in final["text"]

    # 3. world_studio.start also handles text models and saves a text tile in the gallery
    started = ws.start({"kind": "text", "model": "@openai-codex:gpt-5.3-codex", "prompt": "Hello studio"})
    jid = started["jobs"][0]["id"]
    for _ in range(50):
        info = ws.jobs([jid])["jobs"][0]
        if info["status"] not in ("queued", "running"):
            break
        time.sleep(0.02)
    assert info["status"] == "done"
    assert info["run"]["kind"] == "text"
    assert "Hello studio" in info["run"]["text"]


def test_higgsfield_install_patcher_groups_and_makes_all_models_selectable(tmp_path):
    src = REPO / "components" / "open-higgsfield"
    dest = tmp_path / "ohf-build"
    shutil.copytree(src, dest)

    patch_script = REPO / "server" / "deployment" / "assimilis-open-higgsfield" / "patch-shared-models.py"
    spec = importlib.util.spec_from_file_location("ohf_patch", patch_script)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    # First run + idempotent second run
    assert "patched" in mod.apply(dest)
    assert "patched" in mod.apply(dest)

    picker = (dest / "src/openhiggsfield/model-picker.tsx").read_text(encoding="utf-8")
    assert "getSharedModels" in picker
    assert "data-model-group" in picker
    assert "disabled" not in picker
    assert "aria-disabled" not in picker

    actions = (dest / "src/generation/actions.ts").read_text(encoding="utf-8")
    assert "submitAssimilis" in actions
    assert "getSharedModels" in actions

    gallery = (dest / "src/openhiggsfield/gallery.tsx").read_text(encoding="utf-8")
    assert "ohf-text-answer" in gallery


def test_a_studio_picture_comes_back_as_markup_a_page_can_draw(monkeypatch):
    """Bot HQ's prompt starts with "[... Swarm ...]" and runs over several lines. The first 80 characters are the
    picture's alt text, so a bracket or a line break left in them ends "![...]" early and the page shows plain text."""
    monkeypatch.setattr(ws, "make_image", lambda body: {"url": "api/media?path=%2Ftmp%2Fout.png", "label": "Flux.1 dev"})
    monkeypatch.setattr(ws, "make_video", lambda body: {"url": "api/media?path=%2Ftmp%2Fout.mp4", "label": "Wan 2.1"})
    prompt = '[All Agents in One · Bot HQ Swarm "Swarm Room"]\nYou are Manager (Lead).\nGoal:\na red [fox] in snow'
    res = ap._run_studio("comfyui:flux-dev", "image", prompt)
    line = res["text"].split("\n\n")[1]
    assert line == '![All Agents in One · Bot HQ Swarm "Swarm Room" You are Manager (Lead). Goal: a](api/media?path=%2Ftmp%2Fout.png)'
    assert ap._run_studio("comfyui:flux-dev", "image", "[a] red [fox]\nin snow")["text"].split("\n\n")[1].startswith("![a red fox in snow](")
    assert res["media_url"] == "api/media?path=%2Ftmp%2Fout.png" and res["media_kind"] == "image"
    plain = ap._run_studio("comfyui:flux-dev", "image", "a red fox in snow")
    assert "![a red fox in snow](api/media?path=%2Ftmp%2Fout.png)" in plain["text"]      # an ordinary prompt is unchanged
    video = ap._run_studio("comfyui:wan-2.1-t2v", "video", prompt)
    assert "[Open generated video](api/media?path=%2Ftmp%2Fout.mp4)" in video["text"]
