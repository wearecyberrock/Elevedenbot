"""One memory every Assimilis agent uses (api/memory_hub.py, owner 2026-11-29)."""
import json
import sys
from pathlib import Path
from unittest import mock

import pytest

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / "server"
sys.path.insert(0, str(SERVER))

from api import agent_hub, agent_runtimes, memory_hub, world_memory  # noqa: E402


@pytest.fixture
def mem(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_FACTS_DIR", str(tmp_path / "facts"))
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
    monkeypatch.setattr(memory_hub, "SOCKET", str(tmp_path / "no.sock"))
    monkeypatch.setattr(world_memory, "_root", lambda: tmp_path / "world_memory", raising=False)
    memory_hub._LOCAL.clear()
    (tmp_path / "vault").mkdir()
    (tmp_path / "vault" / "Clients.md").write_text("# Clients\n\n## Acme\nAcme pays invoices on the 15th and wants weekly reports by email.\n")
    agent_hub._RECOVERED[0] = True
    yield tmp_path
    memory_hub._LOCAL.clear()


def test_facts_notes_and_canvas_memory_come_back_as_one(mem):
    assert memory_hub.backend() == "local"  # no accounts service here: this server holds the facts itself
    out = memory_hub.remember("Shakir's company bills clients monthly in Jamaican dollars", why="pricing work", source="hermes")
    assert out["ok"] and out["backend"] == "local"
    world_memory.add(world_memory.MAIN_STORE, "Acme invoice reminder sent on Monday", kind="episodic")
    found = memory_hub.recall("How should Acme invoices and clients be billed?")
    assert "Jamaican dollars" in found["facts"]
    assert any("Acme pays invoices" in n["text"] for n in found["notes"])
    assert any("Acme invoice reminder" in e["text"] for e in found["canvas"])
    block = memory_hub.context_block("How should Acme invoices and clients be billed?")
    assert block.startswith("[Assimilis memory") and "Jamaican dollars" in block and "Clients" in block


def test_keys_never_go_into_memory(mem):
    with pytest.raises(memory_hub.MemoryRefused):
        memory_hub.remember("the OpenAI key is sk-proj-abcdefghijklmnopqrstuvwx1234")
    out, code = memory_hub.handle({"op": "remember", "text": "api_key = hunter2secret"})
    assert code == 400 and "key vault" in out["error"]


def test_every_agent_gets_memory_with_its_task_and_what_it_did_is_remembered(mem):
    memory_hub.remember("The production server is the VPS at elevedenbot.tech", why="deploys")
    seen = {}

    def fake_hermes(prompt, **kw):
        seen["prompt"] = prompt
        return {"text": "Checked the production server: healthy", "via": "hermes-agent"}

    with mock.patch.object(agent_runtimes, "run_hermes_agent", side_effect=fake_hermes):
        agent_runtimes.run("hermes", "Check the production server health", run_id="hub_0123456789ab", workdir=str(mem))
    assert "[Assimilis memory" in seen["prompt"] and "elevedenbot.tech" in seen["prompt"]
    assert "recall" in seen["prompt"] and "remember" in seen["prompt"]  # told how to use the one memory
    episodes = world_memory.search(world_memory.MAIN_STORE, "production server health")
    assert any("hermes did: Check the production server health" in e["text"] for e in episodes)


def test_agents_reach_memory_through_the_hub_door_and_hermes_through_its_provider(mem):
    out, code = agent_hub.handle({"op": "remember", "text": "Weekly reports go out on Fridays", "why": "client promise"}, caller="opencode")
    assert code == 200 and out["ok"]
    out, code = agent_hub.handle({"op": "recall", "query": "when do weekly reports go out"}, caller="t3code")
    assert code == 200 and "Fridays" in out["block"]
    # Hermes's Assimilis memory provider: same protocol as the VPS accounts service, answered by this server
    sys.path.insert(0, str(ROOT / "controlplane"))
    sys.path.insert(0, str(ROOT / "controlplane" / "hermes_plugins"))
    try:
        import importlib
        prov = importlib.import_module("assimilis")
    except Exception:
        pytest.skip("Hermes agent package not importable here")
    ans = prov.ask({"op": "recall", "text": "weekly reports"}, path=str(mem / "no.sock"))
    assert ans["ok"] and "Fridays" in ans["block"]
    ans = prov.ask({"op": "learn", "text": "```remember\nThe owner prefers short answers\nwhy: style\n```"}, path=str(mem / "no.sock"))
    assert ans["ok"]
    assert any("short answers" in f["content"] for f in memory_hub.facts())


def test_mcp_and_hermes_tools_include_the_one_memory():
    src = (SERVER / "mcp" / "assimilis_hub_mcp.py").read_text()
    assert '"name": "recall"' in src and '"name": "remember"' in src
    sys.path.insert(0, str(SERVER / "hermes-plugins"))
    import agent_delegation as plug
    names = {}

    class Ctx:
        def register_tool(self, **k):
            names[k["name"]] = k

    plug.register(Ctx())
    assert {"memory_recall", "memory_remember"} <= set(names)
