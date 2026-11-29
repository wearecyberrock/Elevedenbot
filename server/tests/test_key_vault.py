"""One encrypted key vault every agent can read (api/key_vault.py, owner 2026-11-29)."""
import json
import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / "server"
sys.path.insert(0, str(SERVER))

from api import agent_hub, key_vault, providers  # noqa: E402


@pytest.fixture
def vault(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_VAULT_DIR", str(tmp_path / "vault"))
    monkeypatch.delenv("ASSIMILIS_VAULT_KEY", raising=False)
    home = tmp_path / "hermes"
    home.mkdir()
    (home / ".env").write_text("# my keys\nOPENROUTER_API_KEY=sk-or-existing-1234567890\nHERMES_WEBUI_PORT=8787\n")
    monkeypatch.setattr(providers, "_get_hermes_home", lambda: home)
    monkeypatch.setattr(key_vault, "apply_mcp_everywhere", lambda: {"test": "skipped"})
    return tmp_path


def test_keys_are_encrypted_imported_from_hermes_and_kept_in_sync(vault):
    names = [k["name"] for k in key_vault.list_keys()]
    assert names == ["OPENROUTER_API_KEY"]            # brought in from Hermes's .env; the port is not a secret
    key_vault.set_key("GITHUB_TOKEN", "ghp_" + "a" * 36, note="repos")
    raw = (vault / "vault" / "vault.enc").read_bytes()
    assert b"ghp_" not in raw and b"sk-or-existing" not in raw  # encrypted at rest
    assert oct((vault / "vault" / "master.key").stat().st_mode & 0o777) == "0o600"
    env = (vault / "hermes" / ".env").read_text()
    assert "GITHUB_TOKEN=ghp_" in env and env.startswith("# my keys")  # Hermes sees the same key
    listed = {k["name"]: k for k in key_vault.list_keys()}
    assert listed["GITHUB_TOKEN"]["preview"].startswith("ghp_") and "aaaaaaaaaaaa" not in listed["GITHUB_TOKEN"]["preview"]
    assert key_vault.delete_key("GITHUB_TOKEN") and "GITHUB_TOKEN" not in (vault / "hermes" / ".env").read_text()
    # a vault opened with the wrong master key says so instead of returning garbage
    os.environ["ASSIMILIS_VAULT_KEY"] = "x" * 43 + "="
    try:
        with pytest.raises(Exception):
            key_vault.list_keys()
    finally:
        os.environ.pop("ASSIMILIS_VAULT_KEY")


def test_every_agent_can_read_every_key_reads_are_logged_and_only_the_owner_changes_them(vault):
    key_vault.set_key("ELEVENLABS_API_KEY", "el-1234567890abcdef")
    out, code = agent_hub.handle({"op": "list_keys"}, caller="opencode")
    assert code == 200 and {"ELEVENLABS_API_KEY", "OPENROUTER_API_KEY"} <= {k["name"] for k in out["keys"]}
    assert all("value" not in k for k in out["keys"])
    out, code = agent_hub.handle({"op": "get_key", "name": "elevenlabs_api_key"}, caller="t3code")
    assert code == 200 and out["value"] == "el-1234567890abcdef"
    out, code = agent_hub.handle({"op": "set_key", "name": "X_KEY", "value": "y"}, caller="hermes")
    assert code == 400 or code == 403  # agents cannot change keys (the hub does not even route set_key)
    out, code = key_vault.handle({"op": "set_key", "name": "X_KEY", "value": "y"}, caller="hermes", owner=False)
    assert code == 403
    log = key_vault.audit()
    assert log[0]["who"] == "t3code" and log[0]["action"] == "read" and log[0]["name"] == "ELEVENLABS_API_KEY"


def test_mcp_servers_are_added_once_and_reach_every_agent(vault, tmp_path, monkeypatch):
    key_vault.set_key("NOTION_TOKEN", "secret_notion_1234567890")
    key_vault.add_mcp_server("notion", {"command": "npx", "args": ["-y", "@notionhq/notion-mcp-server"],
                                        "env": {"NOTION_TOKEN": "${vault:NOTION_TOKEN}"}})
    key_vault.add_mcp_server("docs", {"url": "https://docs.example.com/mcp", "headers": {"Authorization": "Bearer ${vault:NOTION_TOKEN}"}})
    with pytest.raises(key_vault.VaultError):
        key_vault.add_mcp_server("assimilis-hub", {"command": "x"})
    servers = key_vault.mcp_servers()
    assert servers["notion"]["env"]["NOTION_TOKEN"] == "secret_notion_1234567890"   # vault references filled in
    assert key_vault.mcp_servers(resolved=False)["notion"]["env"]["NOTION_TOKEN"] == "${vault:NOTION_TOKEN}"
    # OpenCode
    from api import opencode_proxy
    cfg = tmp_path / "opencode.json"
    monkeypatch.setattr(opencode_proxy, "_runtime_config_path", lambda: cfg)
    opencode_proxy.write_runtime_opencode_config(providers={})
    mcp = json.loads(cfg.read_text())["mcp"]
    assert mcp["notion"]["command"][:2] == ["npx", "-y"] and mcp["notion"]["environment"]["NOTION_TOKEN"].startswith("secret_")
    assert mcp["docs"]["type"] == "remote" and "assimilis-hub" in mcp
    # OpenMausBot
    from api import openmausbot_proxy
    monkeypatch.setattr(openmausbot_proxy, "data_dir", lambda: tmp_path / "omb")
    (tmp_path / "omb").mkdir()
    monkeypatch.setattr(openmausbot_proxy, "_read_assimilis_env_keys", lambda: {})
    openmausbot_proxy._seed_config_before_boot()
    omb = json.loads((tmp_path / "omb" / "config.json").read_text())["mcpServers"]
    assert omb["notion"]["enabled"] is True and omb["docs"]["type"] == "http" and "assimilis-hub" in omb
    # removed in the vault -> removed from OpenMausBot on its next start
    key_vault.remove_mcp_server("docs")
    openmausbot_proxy._seed_config_before_boot()
    assert "docs" not in json.loads((tmp_path / "omb" / "config.json").read_text())["mcpServers"]
    # agents see the servers but not their secrets
    out, _ = agent_hub.handle({"op": "list_mcp"}, caller="hermes")
    assert out["mcp_servers"]["notion"] == {"command": "npx", "args": ["-y", "@notionhq/notion-mcp-server"]}


def test_hermes_gets_the_vault_mcp_servers_in_its_config(vault, tmp_path, monkeypatch):
    home = tmp_path / "hermes-home"
    home.mkdir()
    (home / "config.yaml").write_text("mcp_servers:\n  mine:\n    command: echo\n")
    monkeypatch.setenv("HERMES_HOME", str(home))
    try:
        import hermes_cli.config  # noqa: F401
    except Exception:
        pytest.skip("Hermes agent package not importable here")
    key_vault.add_mcp_server("notion", {"command": "npx", "args": ["notion-mcp"]})
    assert key_vault._apply_to_hermes() == "ok"
    import yaml
    cfg = yaml.safe_load((home / "config.yaml").read_text())
    assert cfg["mcp_servers"]["mine"]["command"] == "echo"           # the owner's own servers stay
    assert cfg["mcp_servers"]["notion"]["args"] == ["notion-mcp"]
    key_vault.remove_mcp_server("notion")
    key_vault._apply_to_hermes()
    cfg = yaml.safe_load((home / "config.yaml").read_text())
    assert "notion" not in cfg["mcp_servers"] and "mine" in cfg["mcp_servers"]
