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

from api import agent_delegation, agent_models, agent_registry, assimilis_provider, model_catalog, openmausbot_proxy  # noqa: E402


def test_openmausbot_source_and_licenses_present():
    comp = REPO_ROOT / "components" / "openmausbot"
    assert (comp / "LICENSE").is_file()
    assert (comp / "NOTICE").is_file()
    assert (comp / "build.sh").is_file()
    assert (REPO_ROOT / "deploy" / "vps" / "build-openmausbot.sh").is_file()
    # Non-OSS enterprise folder & bloated marketing docs must not be committed
    assert not (comp / "enterprise").exists()
    assert not (comp / "docs").exists()


def test_agent_registry_separates_all_agents_by_type():
    reg = agent_registry.list_registry(include_live=False)
    cat_ids = [c["id"] for c in reg["categories"]]
    assert cat_ids == ["personal", "coding", "design"]
    assert [p["id"] for p in reg["pillars"]] == ["agent", "tool", "system", "external"]

    by_id = {a["id"]: a for a in reg["agents"]}
    assert by_id["openmausbot"]["category"] == "personal"
    assert by_id["openmausbot"]["multi_agent"] is True
    assert by_id["companion"]["category"] == "personal"
    assert by_id["botkit"]["category"] == "personal"
    assert by_id["opencode"]["category"] == "coding"
    assert by_id["t3code"]["category"] == "coding"
    assert by_id["bothq"]["category"] == "coding"
    assert by_id["bothq"]["multi_agent"] is True
    assert by_id["opendesign"]["category"] == "design"

    # Tools & Systems are separated into their own pillars (NOT agents)
    tool_ids = {t["id"] for t in reg["tools"]}
    sys_ids = {s["id"] for s in reg["systems"]}
    assert {"carmic", "higgsfield", "agent-reach"}.issubset(tool_ids)
    assert "holo-output" not in tool_ids
    assert "holo-studio" not in tool_ids
    assert {"wahgwan", "memory", "hes", "uwi", "hermes-ui"}.issubset(sys_ids)
    assert "chappa" not in by_id
    assert "chappa-v2" not in by_id
    assert "chappa" not in sys_ids
    assert "wahgwan" not in by_id
    assert "higgsfield" not in by_id

    # Alias resolution covers natural names for REAL agents only
    assert agent_registry.resolve_agent_id("mausbot") == "openmausbot"
    assert agent_registry.resolve_agent_id("Open Design") == "opendesign"
    assert agent_registry.resolve_agent_id("all-agents-in-one") == "bothq"
    assert agent_registry.resolve_agent_id("coding") == "opencode"
    assert agent_registry.resolve_agent_id("chappa") is None


def test_openmausbot_config_preseed_preserves_default_fleet_and_completes_onboarding(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_MAUSBOT_DATA_DIR", str(tmp_path / "omb"))
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test-key-1234567890")

    res = openmausbot_proxy._seed_config_before_boot(default_model="@antigravity:gemini-4-argon-high")
    cfg_path = Path(res["config_path"])
    assert cfg_path.is_file()
    assert (cfg_path.stat().st_mode & 0o777) == 0o600

    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    # Must NOT overwrite instances before first boot so OpenMausBot keeps its full 32-engine default fleet!
    assert "instances" not in cfg
    assert cfg["onboarding"]["completedAt"]
    assert cfg["openrouter"]["key"] == "sk-or-test-key-1234567890"


def test_openmausbot_html_rewrite_keeps_all_paths_under_mausbot_prefix():
    raw = b'<!doctype html><html><head><link rel="stylesheet" href="/assets/app.css"><script src="/assets/app.js"></script></head><body></body></html>'
    out = openmausbot_proxy._rewrite_html(raw, "csrf-xyz").decode("utf-8")
    assert 'href="/mausbot/assets/app.css"' in out
    assert 'src="/mausbot/assets/app.js"' in out
    assert 'id="assimilis-mausbot-bridge"' in out
    assert "csrf-xyz" in out


def test_unified_model_catalog_merges_assimilis_antigravity_openmausbot_and_opencode():
    fake_assimilis = (
        [
            {"provider": "antigravity", "providerLabel": "Google Antigravity (OAuth)", "model": "gemini-4-argon-high", "label": "Gemini 4 Argon (High)", "hermes": "@antigravity:gemini-4-argon-high"},
            {"provider": "openai", "providerLabel": "OpenAI", "model": "gpt-5-codex", "label": "GPT-5 Codex", "hermes": "@openai:gpt-5-codex"},
        ],
        {"antigravity", "openai"},
    )
    fake_opencode = [
        {"oc": "deepseek", "ocLabel": "DeepSeek", "model": "deepseek-coder", "label": "DeepSeek Coder", "hint": "code"},
    ]
    fake_omb = [
        {"instance": "claude", "driver": "claudeAgent", "providerLabel": "Claude (OpenMausBot)", "model": "claude-sonnet-4-6", "label": "Claude Sonnet 4.6"},
    ]

    with (
        mock.patch.object(model_catalog, "_assimilis_models", return_value=fake_assimilis),
        mock.patch.object(model_catalog, "_opencode_models", return_value=fake_opencode),
        mock.patch.object(model_catalog, "_openmausbot_models", return_value=fake_omb),
        mock.patch.object(model_catalog, "_studio_models", return_value=([{"id": "flux-2", "label": "Flux 2", "type": "image", "here": True}], [])),
        mock.patch.object(model_catalog, "_speech_models", return_value=[]),
    ):
        model_catalog.invalidate()
        cat = model_catalog.build()

    assert cat["sources"]["assimilis"]["ok"] is True
    assert cat["sources"]["opencode"]["ok"] is True
    assert cat["sources"]["openmausbot"]["ok"] is True

    by_key = {m["key"]: m for m in cat["models"]}
    # Antigravity is tagged and runnable from Hermes, OpenCode, AND OpenMausBot!
    ag = by_key["assimilis:antigravity:gemini-4-argon-high"]
    assert "Antigravity" in ag["sources"]
    assert ag["runs"]["hermes"] == "@antigravity:gemini-4-argon-high"
    assert ag["runs"]["opencode"] == "assimilis-text/@antigravity:gemini-4-argon-high"
    assert ag["runs"]["openmausbot"] == "openai-compat-assimilis/@antigravity:gemini-4-argon-high"

    # OpenMausBot model is runnable from Assimilis, OpenCode, AND OpenMausBot!
    omb_m = by_key["openmausbot:claude:claude-sonnet-4-6"]
    assert "OpenMausBot" in omb_m["sources"]
    assert omb_m["runs"]["openmausbot"] == "claude/claude-sonnet-4-6"
    assert omb_m["runs"]["assimilis"] == "openmausbot:claude/claude-sonnet-4-6"
    assert omb_m["runs"]["opencode"] == "assimilis-text/openmausbot:claude/claude-sonnet-4-6"


def test_openmausbot_list_models_skips_echoed_assimilis_instance(monkeypatch):
    monkeypatch.setenv("ASSIMILIS_PROVIDER_BASE_URL", "http://127.0.0.1:8790/api/public/assimilis/v1")
    fake_instances = {
        "instances": [
            {
                "instanceId": openmausbot_proxy.ASSIMILIS_INSTANCE_ID,
                "driverKind": "openai-compat",
                "displayName": "Assimilis",
                "url": "http://127.0.0.1:8790/api/public/assimilis/v1",
                "snapshot": {"state": "available"},
                "models": {"default": "auto", "options": [{"id": "auto", "label": "Auto"}]},
            },
            {
                "instanceId": "claude",
                "driverKind": "claudeAgent",
                "displayName": "Claude",
                "snapshot": {"state": "available"},
                "models": {"default": "claude-opus-4-6", "options": [{"id": "claude-opus-4-6", "label": "Claude Opus 4.6"}]},
            },
            {
                "instanceId": "codex",
                "driverKind": "codex",
                "displayName": "Codex",
                "snapshot": {"state": "unavailable"},
                "models": {"default": "gpt-5-codex", "options": [{"id": "gpt-5-codex", "label": "GPT-5 Codex"}]},
            },
        ]
    }
    with (
        mock.patch.object(openmausbot_proxy, "_port_open", return_value=True),
        mock.patch.object(openmausbot_proxy, "internal_call", return_value=(200, fake_instances)),
    ):
        rows = openmausbot_proxy.list_models()
    assert len(rows) == 1
    assert rows[0]["instance"] == "claude"
    assert rows[0]["model"] == "claude-opus-4-6"


def test_assimilis_provider_resolves_antigravity_and_openmausbot_targets():
    t_ag = assimilis_provider.resolve_target("@antigravity:claude-opus-5-5-high")
    assert t_ag["kind"] == "antigravity"
    assert t_ag["model"] == "@antigravity:claude-opus-5-5-high"

    t_ag2 = assimilis_provider.resolve_target("assimilis-text/@antigravity:gemini-4-argon-high")
    assert t_ag2["kind"] == "antigravity"
    assert t_ag2["model"] == "@antigravity:gemini-4-argon-high"

    t_omb = assimilis_provider.resolve_target("openmausbot:claude/claude-sonnet-4-6")
    assert t_omb["kind"] == "openmausbot"
    assert t_omb["openmausbot_ref"] == "claude/claude-sonnet-4-6"


def test_agent_delegation_auto_routing_and_execution(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_AGENT_MODELS_FILE", str(tmp_path / "agent_models.json"))

    assert agent_delegation.choose_agent_for_task("Refactor the Python API and fix unit test bugs")[0] == "opencode"
    assert agent_delegation.choose_agent_for_task("Create a dark glass UI design brief and brand kit")[0] == "opendesign"
    assert agent_delegation.choose_agent_for_task("Generate an image brief for a holographic sports car")[0] == "opendesign"
    assert agent_delegation.choose_agent_for_task("Have a multi-agent team of specialists plan and review this")[0] == "bothq"
    assert agent_delegation.choose_agent_for_task("Ask MausBot to run my morning routine")[0] == "openmausbot"
    assert agent_delegation.choose_agent_for_task("Draft email follow-up in Bot Kit")[0] == "botkit"
    assert agent_delegation.choose_agent_for_task("Run an OSINT security audit in Chappa mode")[0] == "hermes"

    # Set a custom Antigravity model for Open Design and verify delegation runs Open Design itself with it
    agent_models.handle({"agent": "opendesign", "model": "@antigravity:gemini-4-argon-high", "provider": "antigravity"})
    from api import agent_runtimes
    with mock.patch.object(
        agent_runtimes,
        "run",
        return_value={"text": "# Glass UI System\n\nClean design tokens.", "via": "opendesign"},
    ) as m_run:
        res, status = agent_delegation.delegate("opendesign", "Design a sleek analytics dashboard")
    assert status == 200
    assert res["ok"] is True
    assert res["agent"] == "opendesign"
    assert res["category"] == "design"
    assert res["model"] == "@antigravity:gemini-4-argon-high"
    assert Path(res["brief_path"]).is_file()
    assert m_run.call_args[0][0] == "opendesign"
    assert m_run.call_args[1]["model"] == "@antigravity:gemini-4-argon-high"

    # Delegation log recorded it
    hist = agent_delegation.list_delegations()
    assert hist["count"] >= 1
    assert hist["items"][0]["agent"] == "opendesign"


def test_agent_delegation_routes_to_openmausbot_with_bot_name(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    with (
        mock.patch.object(openmausbot_proxy, "status", return_value={"built": True, "available": True}),
        mock.patch.object(
            openmausbot_proxy,
            "delegate_to_bot",
            return_value={"ok": True, "bot_id": "b1", "bot_name": "Scout", "thread_id": "t1", "text": "Done!", "pending": False},
        ) as m_del,
    ):
        res, status = agent_delegation.delegate("mausbot", "Check my calendar", bot_name="Scout")
    assert status == 200
    assert res["agent"] == "openmausbot"
    assert res["bot_name"] == "Scout"
    assert res["text"] == "Done!"
    m_del.assert_called_once()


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
        assert any(a["id"] == "openmausbot" for a in out["agents"])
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
