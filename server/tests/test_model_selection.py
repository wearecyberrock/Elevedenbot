"""End-to-end tests for the unified Assimilis model selection system (Issue #139 Phase 2).

Covers:
  1. Unified catalog (`model_catalog.build`) grouping across text/code/image/video/audio/embedding
     with provider readiness (`ready` vs `needs_setup`), ready-first sorting, and baseline models
     even on a fresh install with zero configured API keys.
  2. Default model persistence (`set_hermes_default_model` -> `config.yaml`) with display-label
     provider normalization, invalid-provider rejection, cache invalidation, and immediate
     reflection in `get_effective_default_model()` without server restart.
  3. Per-agent model assignment (`handle_post_agent_model` -> `agent_models.json`) with canonical
     `provider_id` validation (400 on invalid provider, 422 on unconfigured provider when
     `validate_ready=True`) and immediate reflection in `model_for()` and
     `agent_delegation._effective_model_for()`.
  4. Antigravity OAuth credential discovery when `HOME` is redirected to an isolated `./data/`
     directory (`ANTIGRAVITY_HOME` / real user home fallback).
  5. MCP Bot Server model tools (`assimilis_list_models`, `assimilis_get_model_status`,
     `assimilis_set_model`) via direct handlers and JSON-RPC stdio dispatch.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from unittest import mock

import pytest

SERVER_DIR = Path(__file__).resolve().parent.parent
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))


@pytest.fixture
def isolated_hermes_home(tmp_path, monkeypatch):
    """Redirect HERMES_HOME / config.yaml / agent_models.json to a clean temp dir."""
    hermes_home = tmp_path / "hermes_home"
    hermes_home.mkdir(parents=True, exist_ok=True)
    config_file = hermes_home / "config.yaml"
    config_file.write_text("model:\n  default: ''\n  provider: ''\n", encoding="utf-8")

    monkeypatch.setenv("HERMES_HOME", str(hermes_home))
    monkeypatch.setenv("HERMES_CONFIG_PATH", str(config_file))
    # Clear common provider API keys so fresh-install readiness is deterministic.
    for env_key in (
        "OPENROUTER_API_KEY",
        "OPENAI_API_KEY",
        "ANTHROPIC_API_KEY",
        "GOOGLE_API_KEY",
        "GEMINI_API_KEY",
        "XAI_API_KEY",
        "DEEPSEEK_API_KEY",
        "ZAI_API_KEY",
        "ZHIPU_API_KEY",
        "MINIMAX_API_KEY",
        "KIMI_API_KEY",
        "MOONSHOT_API_KEY",
        "DASHSCOPE_API_KEY",
        "MISTRAL_API_KEY",
        "OLLAMA_HOST",
    ):
        monkeypatch.delenv(env_key, raising=False)

    from api import agent_models, config, model_catalog

    monkeypatch.setattr(agent_models, "_path", lambda: hermes_home / "agent_models.json")
    config.reload_config()
    config.invalidate_models_cache()
    model_catalog.invalidate()
    yield hermes_home
    config.invalidate_models_cache()
    model_catalog.invalidate()


class TestProviderNormalizationAndDefaultModel:
    def test_normalize_provider_id_accepts_labels_and_canonical_ids(self):
        from api import config

        assert config.normalize_provider_id("OpenAI") == "openai"
        assert config.normalize_provider_id("Google Gemini") == "gemini"
        assert config.normalize_provider_id("Antigravity (Google)") == "antigravity"
        assert config.normalize_provider_id("OpenRouter") == "openrouter"
        assert config.normalize_provider_id("Anthropic") == "anthropic"
        assert config.normalize_provider_id("openai-codex") == "openai-codex"
        assert config.normalize_provider_id("custom:my-vllm") == "custom:my-vllm"
        assert config.normalize_provider_id("") == ""

    def test_normalize_provider_id_rejects_bogus_provider(self):
        from api import config

        with pytest.raises(ValueError, match="Unsupported or invalid provider"):
            config.normalize_provider_id("Not A Real Provider!!!")

    def test_set_default_model_persists_and_reloads_immediately(self, isolated_hermes_home):
        from api import config, model_catalog

        res = config.set_hermes_default_model("anthropic/claude-sonnet-4", provider="OpenRouter")
        assert res["ok"] is True
        assert res["model"] == "anthropic/claude-sonnet-4"
        assert res["provider"] == "openrouter"

        # Immediately reflected without restart
        assert config.get_effective_default_model() == "anthropic/claude-sonnet-4"
        saved_text = (isolated_hermes_home / "config.yaml").read_text(encoding="utf-8")
        assert "anthropic/claude-sonnet-4" in saved_text
        assert "openrouter" in saved_text

        # Catalog cache was invalidated and reflects new default
        cat = model_catalog.catalog(force=False)
        assert cat["default_model"] == "anthropic/claude-sonnet-4"
        assert cat["active_provider"] == "openrouter"

    def test_set_default_model_rejects_invalid_provider(self, isolated_hermes_home):
        from api import config

        with pytest.raises(ValueError, match="Unsupported or invalid provider"):
            config.set_hermes_default_model("gpt-5", provider="Bogus Provider !!!")


class TestUnifiedModelCatalog:
    def test_catalog_groups_types_and_annotates_readiness_on_fresh_install(
        self, isolated_hermes_home, monkeypatch
    ):
        from api import model_catalog

        # Prevent slow external/local probes (opencode CLI, studio, speech) during unit test.
        monkeypatch.setattr(model_catalog, "_opencode_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_openmausbot_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_studio_models", lambda: ([], []))
        monkeypatch.setattr(model_catalog, "_speech_models", lambda: [])

        cat = model_catalog.catalog(force=True)
        type_ids = [t["id"] for t in cat["types"]]
        assert type_ids == ["text", "code", "image", "video", "audio", "embedding"]
        assert isinstance(cat["providers"], dict) and len(cat["providers"]) > 0
        assert isinstance(cat["models"], list) and len(cat["models"]) > 0

        # Every model carries ready boolean and status label
        for m in cat["models"]:
            assert "ready" in m and isinstance(m["ready"], bool)
            assert m["status"] in ("ready", "needs_setup")
            assert m.get("provider_id")

        # Ready models appear before unconfigured models within each type
        seen_unready_types = set()
        for m in cat["models"]:
            t = m.get("type", "text")
            if not m["ready"]:
                seen_unready_types.add(t)
            else:
                assert t not in seen_unready_types, f"Ready model appeared after needs_setup in type {t}"

    def test_catalog_marks_provider_ready_when_api_key_present(
        self, isolated_hermes_home, monkeypatch
    ):
        from api import model_catalog

        monkeypatch.setenv("OPENAI_API_KEY", "sk-test-fake-key-1234567890")
        monkeypatch.setattr(model_catalog, "_opencode_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_openmausbot_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_studio_models", lambda: ([], []))
        monkeypatch.setattr(model_catalog, "_speech_models", lambda: [])

        cat = model_catalog.catalog(force=True)
        assert cat["providers"]["openai"]["ready"] is True
        assert cat["providers"]["openai"]["status"] == "ready"
        openai_models = [m for m in cat["models"] if m.get("provider_id") == "openai"]
        assert openai_models and all(m["ready"] is True for m in openai_models)


class TestPerAgentModelSelection:
    def test_agent_model_roundtrip_and_delegation_routing(self, isolated_hermes_home):
        from api import agent_delegation, agent_models, config

        config.set_hermes_default_model("openai/gpt-5", provider="openrouter")
        # Before per-agent override, delegation uses "auto" (delegates to default chat model)
        assert agent_delegation._effective_model_for("opencode") == "auto"

        # Assign specific model using display label -> normalized to canonical provider_id
        body, status = agent_models.handle(
            {"agent": "opencode", "model": "claude-sonnet-4-6", "provider": "Anthropic"}
        )
        assert status == 200
        assert body["ok"] is True
        assert body["agents"]["opencode"]["model"] == "claude-sonnet-4-6"
        assert body["agents"]["opencode"]["provider"] == "anthropic"

        # Immediate reflection in both model_for and delegation router
        assert agent_models.model_for("opencode")["model"] == "claude-sonnet-4-6"
        assert agent_delegation._effective_model_for("opencode") == "claude-sonnet-4-6"

        # Reset agent model back to default
        body2, status2 = agent_models.handle({"agent": "opencode", "model": ""})
        assert status2 == 200
        assert body2["ok"] is True
        assert agent_models.model_for("opencode")["model"] == ""
        assert agent_delegation._effective_model_for("opencode") == "auto"

    def test_agent_model_rejects_invalid_and_unconfigured_provider(self, isolated_hermes_home):
        from api import agent_models

        body, status = agent_models.handle(
            {"agent": "opencode", "model": "foo-1", "provider": "not-a-provider-zzz"}
        )
        assert status == 400
        assert body["ok"] is False

        # Explicit readiness validation returns 422 when provider has no key
        body2, status2 = agent_models.handle(
            {
                "agent": "opencode",
                "model": "gpt-5",
                "provider": "openai",
                "validate_ready": True,
            }
        )
        assert status2 == 422
        assert body2["ok"] is False
        assert body2.get("status") == "needs_setup"


class TestAntigravityCredentialDiscovery:
    def test_finds_antigravity_creds_via_env_even_when_home_is_isolated(
        self, tmp_path, monkeypatch
    ):
        from api import oauth

        isolated_home = tmp_path / "data_home"
        isolated_home.mkdir()
        ag_dir = tmp_path / "real_ag_home"
        token_file = ag_dir / ".gemini" / "antigravity-cli" / "antigravity-oauth-token"
        token_file.parent.mkdir(parents=True, exist_ok=True)
        token_file.write_text(
            json.dumps({"access_token": "ya29.test-token", "email": "owner@example.com"}),
            encoding="utf-8",
        )

        monkeypatch.setenv("HOME", str(isolated_home))
        monkeypatch.setenv("ANTIGRAVITY_HOME", str(ag_dir))

        creds = oauth._read_antigravity_credentials()
        assert creds is not None
        assert creds["access_token"] == "ya29.test-token"
        assert creds["email"] == "owner@example.com"


class TestMcpModelTools:
    def test_mcp_list_status_and_set_model_tools(self, isolated_hermes_home, monkeypatch):
        import mcp_server
        from api import agent_models, config, model_catalog

        monkeypatch.setattr(model_catalog, "_opencode_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_openmausbot_models", lambda: [])
        monkeypatch.setattr(model_catalog, "_studio_models", lambda: ([], []))
        monkeypatch.setattr(model_catalog, "_speech_models", lambda: [])

        # Ensure tools are registered in TOOLS list
        tool_names = {t.name for t in mcp_server.TOOLS}
        assert "assimilis_list_models" in tool_names
        assert "assimilis_get_model_status" in tool_names
        assert "assimilis_set_model" in tool_names

        import asyncio

        def _call(name, args):
            res = asyncio.run(mcp_server.HANDLERS[name](args))
            assert isinstance(res, list) and len(res) >= 1
            return json.loads(res[0].text)

        # 1. List models
        listed = _call("assimilis_list_models", {"type": "text", "refresh": True})
        assert listed["ok"] is True
        assert listed["count"] > 0
        assert isinstance(listed["providers"], dict)

        # 2. Set default chat model via MCP
        set_def = _call(
            "assimilis_set_model", {"model": "openai/gpt-5", "provider": "OpenRouter"}
        )
        assert set_def["ok"] is True
        assert set_def["effective_default_model"] == "openai/gpt-5"
        assert set_def["provider"] == "openrouter"
        assert config.get_effective_default_model() == "openai/gpt-5"

        # 3. Set per-agent model via MCP
        set_agent = _call(
            "assimilis_set_model",
            {"agent": "opencode", "model": "claude-sonnet-4-6", "provider": "Anthropic"},
        )
        assert set_agent["ok"] is True
        assert set_agent["status_code"] == 200
        assert set_agent["agents"]["opencode"]["model"] == "claude-sonnet-4-6"
        assert agent_models.model_for("opencode")["model"] == "claude-sonnet-4-6"

        # 4. Get model status
        status = _call("assimilis_get_model_status", {})
        assert status["ok"] is True
        assert status["default_model"] == "openai/gpt-5"
        assert status["active_provider"] == "openrouter"
        assert status["agent_models"]["opencode"]["model"] == "claude-sonnet-4-6"

        # 5. JSON-RPC dispatch roundtrip
        rpc_resp = mcp_server.handle_jsonrpc_message(
            {
                "jsonrpc": "2.0",
                "id": 42,
                "method": "tools/call",
                "params": {"name": "assimilis_get_model_status", "arguments": {}},
            }
        )
        assert rpc_resp["id"] == 42
        payload = json.loads(rpc_resp["result"]["content"][0]["text"])
        assert payload["default_model"] == "openai/gpt-5"
