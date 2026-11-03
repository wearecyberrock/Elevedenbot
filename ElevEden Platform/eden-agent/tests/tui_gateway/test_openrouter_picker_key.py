"""OpenRouter's special setup flow must also work in the TUI picker."""
from unittest.mock import Mock, patch

from hermes_cli.inventory import _apply_picker_hints
from tui_gateway import server


def test_unconfigured_openrouter_advertises_inline_key_entry():
    rows = [{"slug": "openrouter", "name": "OpenRouter", "models": [], "source": "canonical"}]
    _apply_picker_hints(rows)
    assert rows[0]["authenticated"] is False
    assert rows[0]["auth_type"] == "api_key"
    assert rows[0]["key_env"] == "OPENROUTER_API_KEY"


def test_openrouter_save_key_is_supported_without_provider_registry_entry(tmp_path, monkeypatch):
    monkeypatch.setenv("HERMES_HOME", str(tmp_path))
    (tmp_path / "config.yaml").write_text("model:\n  provider: openai-codex\n  default: fixture-model\n")
    (tmp_path / ".env").write_text("")
    monkeypatch.setattr(server, "_hermes_home", tmp_path)
    monkeypatch.setattr(server, "_cfg_cache", None)
    monkeypatch.setattr(server, "_cfg_sig", None)
    monkeypatch.setattr(server, "_cfg_path", None)
    saved = Mock()
    with patch("hermes_cli.config.is_managed", return_value=False), \
         patch("hermes_cli.credential_lifecycle.save_provider_env_credential", saved), \
         patch("hermes_cli.observability.shared_metrics_setup.record_provider_setup_done"), \
         patch("hermes_cli.free_tier_bootstrap.reconcile_record"), \
         patch("hermes_cli.inventory.build_models_payload", return_value={"providers": []}):
        result = server._methods["model.save_key"]("test", {"slug": "openrouter", "api_key": "fixture-only-key"})
    assert "result" in result, result
    saved.assert_called_once_with("OPENROUTER_API_KEY", "fixture-only-key")
    assert result["result"]["provider"]["authenticated"] is True
