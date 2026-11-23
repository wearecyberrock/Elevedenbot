"""The model layer (owner, 2026-11-14): backup models tried in order when one fails (an expired key must not stop
Assimilis), local models (Ollama, LM Studio) set up from the World, and plain-word key errors."""
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


@pytest.fixture
def cfg_file(tmp_path, monkeypatch):
    from api import config
    path = tmp_path / "config.yaml"
    path.write_text(yaml.safe_dump({"model": {"default": "gpt-x", "provider": "openai"}}), encoding="utf-8")
    monkeypatch.setattr(config, "_get_config_path", lambda: path)
    monkeypatch.setattr(config, "reload_config", lambda: None)
    return path


def test_backup_chain_saves_in_order_and_hermes_reads_it(cfg_file):
    from api import config
    res = config.set_fallback_chain([
        {"provider": "OpenRouter", "model": "deepseek/deepseek-chat"},
        {"provider": "ollama", "model": "llama3.1:8b", "base_url": "http://localhost:11434/v1"},
        {"provider": "openrouter", "model": "deepseek/deepseek-chat"},          # duplicate dropped
        {"provider": "", "model": "x"},                                         # empty dropped
    ])
    assert [e["provider"] for e in res["chain"]] == ["openrouter", "ollama"]
    saved = yaml.safe_load(cfg_file.read_text(encoding="utf-8"))
    assert saved["fallback_providers"][1] == {"provider": "ollama", "model": "llama3.1:8b", "base_url": "http://localhost:11434/v1"}
    assert saved["model"]["default"] == "gpt-x"                                 # nothing else touched
    assert config.get_fallback_chain_settings()["chain"] == res["chain"]
    config.set_fallback_chain([])
    assert "fallback_providers" not in yaml.safe_load(cfg_file.read_text(encoding="utf-8"))


@pytest.mark.parametrize("bad", [
    "not a list",
    [{"provider": "bad provider!", "model": "x"}],
    [{"provider": "ollama", "model": "m", "base_url": "file:///etc/passwd"}],
    [{"provider": "p%d" % i, "model": "m"} for i in range(6)],
])
def test_backup_chain_refuses_bad_input(cfg_file, bad):
    from api import config
    with pytest.raises(ValueError):
        config.set_fallback_chain(bad)


def test_world_settings_offer_backups_and_local_models():
    assert "function fallbackHtml(" in JS and "/api/fallback-chain" in JS
    assert "function localModelHtml(" in JS and "/api/providers/self-hosted" in JS
    assert "async saveFallbackChain() {" in JS and "async connectLocalModel(use) {" in JS
    assert "function friendlyModelError(" in JS


def test_chat_and_voice_errors_use_plain_words():
    assert "'**Error:** ' + friendlyModelError(d.error, 'answers')" in JS
    assert "friendlyModelError(err.message, 'answers')" in JS
    assert "friendlyModelError(e.message || 'Transcription failed', 'voice (speech to text)')" in JS
