"""Claude Code, Codex and Antigravity join the delegation loop only where they are installed and signed in."""
from __future__ import annotations

import pytest

from api import agent_delegation, agent_hub, agent_registry, agent_runtimes, cli_engines


@pytest.fixture
def machine(monkeypatch):
    """Pretend which CLIs are on this machine: {"claude": "ready" | "sign-in"}; anything not named is missing."""
    have: dict[str, str] = {}
    bins = {"claude": "claude", "codex": "codex", "agy": "antigravity"}

    def find_bin(names):
        return next((f"/usr/bin/{n}" for n in names if bins.get(n) in have), "")

    monkeypatch.setattr(cli_engines, "find_bin", find_bin)
    monkeypatch.setattr(cli_engines, "_signed_in", lambda cli: have.get(cli) == "ready")
    cli_engines.forget()
    yield have
    cli_engines.forget()


def _ids(reg):
    return [a["id"] for a in reg["agents"]]


def test_a_machine_without_coding_clis_keeps_the_eight_agents(machine):
    reg = agent_registry.list_registry(include_live=False)
    assert reg["total"] == 8 and not {"claude", "codex", "antigravity"} & set(_ids(reg))
    assert {e["id"]: e["state"] for e in cli_engines.status()}["claude"] == "missing"
    assert not agent_registry.is_delegatable("claude")


def test_detected_and_signed_in_clis_join_the_roster_the_office_and_the_manager(machine):
    machine.update(claude="ready", codex="ready", antigravity="sign-in")
    cli_engines.forget()
    reg = agent_registry.list_registry(include_live=False)
    assert _ids(reg)[-2:] == ["claude", "codex"] and "antigravity" not in _ids(reg)
    claude = next(a for a in reg["agents"] if a["id"] == "claude")
    assert claude["detected"] and claude["kind"] == "agent" and claude["accent"].startswith("#") and "bins" not in claude
    coding = next(c for c in reg["categories"] if c["id"] == "coding")
    assert "codex" in [a["id"] for a in coding["agents"]]
    state = {e["id"]: e["state"] for e in cli_engines.status()}
    assert state == {**state, "claude": "ready", "codex": "ready", "antigravity": "sign-in", "hermes": "ready"}
    roster = [a["id"] for a in agent_registry.delegatable_agents()]
    assert roster[-2:] == ["claude", "codex"] and len(roster) == 10
    assert [a["id"] for a in agent_hub.agents()][-2:] == ["claude", "codex"]
    assert agent_registry.resolve_agent_id("Claude Code") == "claude" and agent_registry.resolve_agent_id("agy") == "antigravity"
    assert agent_registry.is_delegatable("codex") and not agent_registry.is_delegatable("antigravity")


def test_a_task_that_names_a_detected_cli_goes_to_it_and_otherwise_to_t3_code(machine):
    machine.update(codex="ready")
    cli_engines.forget()
    assert agent_delegation.choose_agent_for_task("have codex write the tests")[0] == "codex"
    assert agent_delegation.choose_agent_for_task("ask claude code to fix it")[0] == "t3code"   # not on this machine
    assert agent_delegation.choose_agent_for_task("use antigravity for this")[0] != "antigravity"


def test_each_cli_runs_its_own_runtime_with_a_model_it_understands(machine, monkeypatch):
    seen = []
    monkeypatch.setattr(agent_runtimes, "run_claude_code", lambda t, **k: seen.append(("claude", k["model"], k["hub_agent"])) or {"text": "c"})
    monkeypatch.setattr(agent_runtimes, "run_codex", lambda t, **k: seen.append(("codex", k["model"], k["hub_agent"])) or {"text": "x"})
    monkeypatch.setattr(agent_runtimes, "run_antigravity", lambda t, **k: seen.append(("antigravity", k["model"], "")) or {"text": "a"})
    kw = dict(run_id="r1", bot_name="", bots=None, note=None, workdir="/tmp", post=None, board=None)
    agent_runtimes._dispatch("claude", "t", "p", model="@anthropic:claude-opus-5", **kw)
    agent_runtimes._dispatch("codex", "t", "p", model="glm-5", **kw)             # a Hermes model: Codex uses its own
    agent_runtimes._dispatch("antigravity", "t", "p", model="", **kw)
    assert seen == [("claude", "claude-opus-5", "claude"), ("codex", "", "codex"), ("antigravity", "", "")]
    assert agent_runtimes.cli_model("ollama:qwen3", "codex") == "ollama:qwen3"


def test_antigravity_says_what_is_missing(machine):
    with pytest.raises(agent_runtimes.AgentUnavailable) as err:
        agent_runtimes.run_antigravity("hi", workdir="/tmp")
    assert "not installed" in str(err.value.reason if hasattr(err.value, "reason") else err.value)
