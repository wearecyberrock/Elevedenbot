"""Tests for OpenMausBot integration, unified cross-agent model sharing (incl. Antigravity),
canonical agent-type separation, and universal multi-agent task delegation.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import pytest

SERVER_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVER_DIR.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, agent_models, agent_registry, assimilis_provider, model_catalog  # noqa: E402


def test_retired_components_are_removed_from_repo():
    for name in ("openmausbot", "botkit", "all-agents-in-one"):
        assert not (REPO_ROOT / "components" / name).exists(), name
    assert not (REPO_ROOT / "deploy" / "vps" / "build-openmausbot.sh").exists()
    assert not (REPO_ROOT / "deploy" / "vps" / "build-botkit.sh").exists()


def test_agent_registry_separates_all_agents_by_type():
    reg = agent_registry.list_registry(include_live=False)
    cat_ids = [c["id"] for c in reg["categories"]]
    assert cat_ids == ["personal", "coding"]
    assert [p["id"] for p in reg["pillars"]] == ["agent", "tool", "system", "external"]

    by_id = {a["id"]: a for a in reg["agents"]}
    assert "openmausbot" not in by_id
    assert "botkit" not in by_id
    assert by_id["companion"]["category"] == "personal"
    assert by_id["coder"]["category"] == "coding"
    assert "opencode" not in by_id and "t3code" not in by_id
    assert by_id["bothq"]["category"] == "coding"
    assert by_id["bothq"]["multi_agent"] is True
    assert "opendesign" not in by_id                 # Open Design was removed: design work goes to Hermes

    # Tools & Systems are separated into their own pillars (NOT agents)
    tool_ids = {t["id"] for t in reg["tools"]}
    sys_ids = {s["id"] for s in reg["systems"]}
    assert {"voicestudio", "openwhispr", "cap", "agent-reach"}.issubset(tool_ids)
    assert "holo-output" not in tool_ids
    assert "holo-studio" not in tool_ids
    assert {"wahgwan", "memory", "hes", "uwi", "hermes-ui"}.issubset(sys_ids)
    assert "chappa" not in by_id
    assert "chappa-v2" not in by_id
    assert "chappa" not in sys_ids
    assert "wahgwan" not in by_id
    assert "higgsfield" not in by_id

    # Alias resolution covers natural names & retired aliases for REAL agents only
    assert agent_registry.resolve_agent_id("openmausbot") == "hermes"
    assert agent_registry.resolve_agent_id("mausbot") == "hermes"
    assert agent_registry.resolve_agent_id("botkit") == "hermes"
    assert agent_registry.resolve_agent_id("Open Design") == agent_registry.resolve_agent_id("designer") == "hermes"
    assert agent_registry.resolve_agent_id("all-agents-in-one") == "bothq"
    assert agent_registry.resolve_agent_id("coding") == "coder"
    assert agent_registry.resolve_agent_id("opencode") == agent_registry.resolve_agent_id("t3code") == "coder"   # saved names
    assert agent_registry.resolve_agent_id("chappa") is None


def test_unified_model_catalog_merges_assimilis_and_antigravity():
    fake_assimilis = (
        [
            {"provider": "antigravity", "providerLabel": "Google Antigravity (OAuth)", "model": "gemini-4-argon-high", "label": "Gemini 4 Argon (High)", "hermes": "@antigravity:gemini-4-argon-high"},
            {"provider": "openai", "providerLabel": "OpenAI", "model": "gpt-5-codex", "label": "GPT-5 Codex", "hermes": "@openai:gpt-5-codex"},
        ],
        {"antigravity", "openai"},
    )

    with (
        mock.patch.object(model_catalog, "_assimilis_models", return_value=fake_assimilis),
        mock.patch.object(model_catalog, "_studio_models", return_value=([{"id": "flux-2", "label": "Flux 2", "type": "image", "here": True}], [])),
        mock.patch.object(model_catalog, "_speech_models", return_value=[]),
    ):
        model_catalog.invalidate()
        cat = model_catalog.build()

    assert cat["sources"]["assimilis"]["ok"] is True
    assert "opencode" not in cat["sources"]
    assert "openmausbot" not in cat["sources"]

    by_key = {m["key"]: m for m in cat["models"]}
    ag = by_key["assimilis:antigravity:gemini-4-argon-high"]
    assert "Antigravity" in ag["sources"]
    assert ag["runs"]["hermes"] == "@antigravity:gemini-4-argon-high"
    assert "openmausbot" not in ag["runs"]


def test_assimilis_provider_resolves_antigravity_and_remaps_retired_openmausbot_models():
    t_ag = assimilis_provider.resolve_target("@antigravity:claude-opus-5-5-high")
    assert t_ag["kind"] == "antigravity"
    assert t_ag["model"] == "@antigravity:claude-opus-5-5-high"

    t_ag2 = assimilis_provider.resolve_target("assimilis-text/@antigravity:gemini-4-argon-high")
    assert t_ag2["kind"] == "antigravity"
    assert t_ag2["model"] == "@antigravity:gemini-4-argon-high"

    # Legacy openmausbot:* model IDs remap cleanly to Hermes
    t_omb = assimilis_provider.resolve_target("openmausbot:claude/claude-sonnet-4-6")
    assert t_omb["kind"] == "hermes"
    assert t_omb["model"] == "@claude:claude-sonnet-4-6"


def test_agent_delegation_auto_routing_and_execution(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_AGENT_MODELS_FILE", str(tmp_path / "agent_models.json"))

    assert agent_delegation.choose_agent_for_task("Refactor the Python API and fix unit test bugs")[0] == "coder"
    assert agent_delegation.choose_agent_for_task("Create a dark glass UI design brief and brand kit")[0] == "hermes"
    assert agent_delegation.choose_agent_for_task("Generate an image brief for a holographic sports car")[0] == "hermes"
    assert agent_delegation.choose_agent_for_task("Have a multi-agent team of specialists plan and review this")[0] == "bothq"
    assert agent_delegation.choose_agent_for_task("Run my morning routine and check WhatsApp")[0] == "hermes"
    assert agent_delegation.choose_agent_for_task("Draft email follow-up for a client")[0] == "hermes"
    assert agent_delegation.choose_agent_for_task("Run an OSINT security audit in Chappa mode")[0] == "hermes"

    # Saved "opendesign", "openmausbot" and "botkit" delegations run cleanly as Hermes
    agent_models.handle({"agent": "hermes", "model": "@antigravity:gemini-4-argon-high", "provider": "antigravity"})
    from api import agent_runtimes
    for alias in ("opendesign", "openmausbot", "botkit"):
        with mock.patch.object(
            agent_runtimes,
            "run",
            return_value={"text": "# Result\n\nHandled by Hermes.", "via": "hermes"},
        ) as m_run:
            res, status = agent_delegation.delegate(alias, f"Handle legacy {alias} task")
        assert status == 200
        assert res["ok"] is True
        assert res["agent"] == "hermes"
        assert res["model"] == "@antigravity:gemini-4-argon-high"
        assert m_run.call_args[0][0] == "hermes"
        assert m_run.call_args[1]["model"] == "@antigravity:gemini-4-argon-high"

    # Delegation log recorded it
    hist = agent_delegation.list_delegations()
    assert hist["count"] >= 3
    assert hist["items"][0]["agent"] == "hermes"


def test_hermes_agent_delegation_plugin_registers_tools():
    plugin_dir = SERVER_DIR / "hermes-plugins" / "agent_delegation"
    assert (plugin_dir / "plugin.yaml").is_file()
    sys.path.insert(0, str(plugin_dir.parent))
    try:
        import agent_delegation as plug  # type: ignore[import-not-found]
        registered = {}

        class FakeCtx:
            def register_tool(self, *, name, toolset, schema, handler):
                registered[name] = (toolset, schema, handler)

        plug.register(FakeCtx())
        assert set(registered.keys()) == {"list_assimilis_agents", "delegate_to_agent", "check_agent_run",
                                          "post_run_note", "read_run_notes", "memory_recall", "memory_remember",
                                          "vault_list_keys", "vault_get_key"}
        out = json.loads(registered["list_assimilis_agents"][2]({"category": "personal"}))
        assert out["ok"] is True
        assert any(a["id"] == "companion" for a in out["agents"])
    finally:
        if str(plugin_dir.parent) in sys.path:
            sys.path.remove(str(plugin_dir.parent))


def test_auth_allowlist_permits_loopback_provider_and_delegation_doors():
    auth_src = (SERVER_DIR / "api" / "auth.py").read_text(encoding="utf-8")
    assert "/api/public/assimilis/v1/" in auth_src
    assert "/api/public/agents/" in auth_src
    nginx_src = (REPO_ROOT / "deploy" / "vps" / "nginx-site.conf").read_text(encoding="utf-8")
    assert "location ^~ /api/public/agents/ { return 404; }" in nginx_src
    assert "location ^~ /api/public/assimilis/v1/ { return 404; }" in nginx_src
