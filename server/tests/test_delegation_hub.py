"""Tests for the Live Multi-Agent Delegation Object (Manager selection, real-time
SSE event bus, multi-agent auto-run orchestration, agent thoughts & work summaries,
cross-chat delegation visibility, and Canvas + HUD frontend wiring).
"""
from __future__ import annotations

import queue
import sys
from pathlib import Path
from unittest import mock

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, agent_registry, agent_runtimes, assimilis_provider, world_studio  # noqa: E402


def _drain_events(sub_q: queue.Queue) -> list[dict]:
    out = []
    while True:
        try:
            out.append(sub_q.get_nowait())
        except queue.Empty:
            break
    return out


def test_every_agent_has_icon_and_accent_for_delegation_roster(monkeypatch):
    from api import cli_engines
    monkeypatch.setattr(cli_engines, "detect", lambda force=False: {})   # no coding CLIs on this machine
    reg = agent_registry.list_registry(include_live=False)
    assert reg["total"] == 4
    agent_ids = {a["id"] for a in reg["agents"]}
    assert agent_ids == {"hermes", "coder", "bothq", "companion"}
    for non_agent in ("chappa", "chappa-v2", "wahgwan", "carmic", "higgsfield", "hes", "uwi", "hermes-ui", "agent-reach", "holo-studio", "holo-output"):
        assert non_agent not in agent_ids
    for a in reg["agents"]:
        assert a.get("kind") == "agent"
        assert a.get("icon"), f"missing icon for {a['id']}"
        assert str(a.get("accent", "")).startswith("#"), f"missing accent for {a['id']}"


def test_manager_selection_persists_and_broadcasts_live_event(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    sub = agent_delegation.subscribe()
    try:
        assert agent_delegation.get_manager() == "hermes"
        res, status = agent_delegation.set_manager("bothq")
        assert status == 200
        assert res["ok"] is True
        assert res["manager"] == "bothq"
        assert agent_delegation.get_manager() == "bothq"

        events = _drain_events(sub)
        assert any(e["type"] == "manager.changed" and e["data"]["manager"] == "bothq" for e in events)

        # Retired agent names degrade cleanly to Hermes
        alias_res, alias_status = agent_delegation.set_manager("botkit")
        assert alias_status == 200 and alias_res["manager"] == "hermes"

        bad, bad_status = agent_delegation.set_manager("nonexistent-agent-xyz")
        assert bad_status == 400
        assert bad["ok"] is False
    finally:
        agent_delegation.unsubscribe(sub)


def test_thought_and_summary_extractor_handles_structured_and_think_tags():
    raw = (
        "<think>Comparing layout grids and contrast ratios.</think>\n"
        "THOUGHT: I will define a glass card layout and responsive spacing tokens.\n"
        "SUMMARY: Produced a 3-column dashboard design system with WCAG AA tokens.\n"
        "RESULT:\n# Dashboard Design System\n\nComplete tokens and layout spec."
    )
    thought, summary, output = agent_delegation._extract_thought_and_summary(raw)
    assert "Comparing layout grids" in thought
    assert "glass card layout" in thought
    assert "3-column dashboard design system" in summary
    assert "# Dashboard Design System" in output


def test_orchestrate_run_streams_manager_plan_agent_thoughts_and_summaries(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_AGENT_MODELS_FILE", str(tmp_path / "agent_models.json"))
    agent_delegation.set_manager("bothq")

    def fake_complete(model, messages, system_prompt=""):
        if "Delegation Manager" in system_prompt and "subtasks" in system_prompt:
            return {
                "model": "@antigravity:gemini-4-argon-high",
                "text": (
                    '{"thought":"This needs UI direction from the designer and React code from the Coder.",'
                    '"plan_summary":"Design + Coder in parallel",'
                    '"subtasks":['
                    # "opendesign" is a saved name: Open Design was removed and design work runs as Hermes
                    '{"agent":"opendesign","task":"Design the telemetry card UI","reason":"Visual & token system"},'
                    '{"agent":"coder","task":"Build the React TelemetryCard component","reason":"Frontend code"}]}'
                ),
            }
        if system_prompt == "You are Hermes":
            return {
                "model": "@antigravity:gemini-4-argon-high",
                "text": (
                    "THOUGHT: Choosing crisp 12px radius cards with high-contrast status pills.\n"
                    "SUMMARY: Created glass & graphite UI brief for TelemetryCard.\n"
                    "RESULT:\n# TelemetryCard Brief\n- Clean typography and status badges."
                ),
            }
        if "Coder" in system_prompt:
            return {
                "model": "@antigravity:claude-opus-5-5-high",
                "text": (
                    "THOUGHT: Structuring a reusable stateless React component with accessible aria roles.\n"
                    "SUMMARY: Implemented TelemetryCard.tsx with live status indicator.\n"
                    "RESULT:\n```tsx\nexport function TelemetryCard() { return <section />; }\n```"
                ),
            }
        return {
            "model": "@antigravity:gemini-4-argon-high",
            "text": (
                "SUMMARY: Hermes drafted the UI brief and the Coder implemented TelemetryCard.tsx.\n"
                "RESULT:\nCombined design brief and React implementation are ready."
            ),
        }

    def fake_runtime(agent, task, **kw):
        # each specialist runs its REAL runtime (api/agent_runtimes.py); here a stand-in answers per agent
        persona = {"hermes": "You are Hermes", "coder": "You are the Coder"}[agent]
        return dict(fake_complete("m", [], system_prompt=persona), via=agent)

    sub = agent_delegation.subscribe()
    try:
        with (
            mock.patch.object(assimilis_provider, "complete_text", side_effect=fake_complete),
            mock.patch.object(agent_runtimes, "run", side_effect=fake_runtime),
        ):
            res, status = agent_delegation.orchestrate_run(
                "Design and build a live telemetry card in React",
                manager="bothq",
                source="delegation-object",
                wait=True,
            )

        assert status == 200
        assert res["ok"] is True
        run = res["run"]
        assert run["manager"] == "bothq"
        assert run["status"] == "done"
        assert len(run["steps"]) == 2
        agents_used = {s["agent"] for s in run["steps"]}
        assert agents_used == {"hermes", "coder"}

        for st in run["steps"]:
            assert st["status"] == "done"
            assert st["thoughts"], f"expected live thoughts for {st['agent']}"
            assert st["summary"], f"expected work summary for {st['agent']}"
            assert st["output"], f"expected output for {st['agent']}"

        assert "TelemetryCard" in run["final_summary"]

        events = _drain_events(sub)
        ev_types = [e["type"] for e in events]
        assert "run.started" in ev_types
        assert "manager.thinking" in ev_types
        assert "manager.plan" in ev_types
        assert "agent.thought" in ev_types
        assert "agent.summary" in ev_types
        assert "run.synthesizing" in ev_types
        assert "run.completed" in ev_types
    finally:
        agent_delegation.unsubscribe(sub)


def test_single_delegate_and_external_chat_events_stream_into_live_state(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    sub = agent_delegation.subscribe()
    try:
        with mock.patch.object(
            agent_runtimes,
            "run",
            return_value={"text": "# Command Deck UI Brief\n\nClean holographic glass tokens.", "model": "auto", "via": "hermes"},
        ):
            res, status = agent_delegation.delegate(
                "opendesign",                     # a saved name: it runs as Hermes
                "Design a holographic command deck UI brief",
                delegated_by="hermes",
            )
        assert status == 200
        assert res["agent"] == "hermes"

        # External chat bridge (e.g., Canvas AI -> the Coder)
        ext1, st1 = agent_delegation.record_external_event({
            "run_id": "ext_test_1",
            "agent": "coder",
            "manager": "hermes",
            "task": "Fix navbar CSS alignment",
            "status": "thinking",
            "thought": "Inspecting assimilis-shell.css flex layout",
            "source": "canvas-ai",
        })
        assert st1 == 200
        ext2, st2 = agent_delegation.record_external_event({
            "run_id": "ext_test_1",
            "agent": "coder",
            "status": "done",
            "summary": "Aligned navbar icons cleanly",
            "output": "Updated flex gap in assimilis-shell.css",
            "source": "canvas-ai",
        })
        assert st2 == 200
        assert ext2["run"]["status"] == "done"

        state = agent_delegation.get_live_state(limit=10)
        run_ids = [r["id"] for r in state["runs"]]
        assert res["id"] in run_ids
        assert "ext_test_1" in run_ids

        events = _drain_events(sub)
        assert any(e["type"] == "agent.summary" and e["data"].get("agent") == "hermes" for e in events)
        assert any(e["type"] == "run.completed" and e["data"].get("id") == "ext_test_1" for e in events)
    finally:
        agent_delegation.unsubscribe(sub)


def test_frontend_delegation_object_and_hud_wiring():
    static = SERVER_DIR / "static"
    notes_html = (static / "notes.html").read_text(encoding="utf-8")
    shell_html = (static / "assimilis-shell.html").read_text(encoding="utf-8")
    notes_js = (static / "assimilis-notes.js").read_text(encoding="utf-8")
    cmd_js = (static / "assimilis-command.js").read_text(encoding="utf-8")

    assert (static / "assimilis-delegation.js").is_file()
    assert (static / "assimilis-delegation.css").is_file()
    # Graphite must load AFTER assimilis-delegation.css
    assert notes_html.index("assimilis-delegation.css") < notes_html.index("brand/assimilis-graphite.css")
    assert "assimilis-delegation.js" in notes_html
    assert "assimilis-delegation.js" in shell_html
    assert "worldDelegHudBtn" in notes_html
    assert "asDelegBtn" in shell_html
    assert "delegation:  { type: 'delegation' }" in notes_js
    assert "AssimilisDelegation.mount(obj)" in notes_js
    assert "AssimilisDelegation.toggleHud()" in cmd_js


def test_delegate_never_role_plays_an_agent_that_cannot_run(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    with mock.patch.object(agent_runtimes, "run", side_effect=agent_runtimes.AgentUnavailable(
            "coder", "no coding CLI is installed", "install Claude Code once")), \
            mock.patch.object(assimilis_provider, "complete_text", side_effect=AssertionError("no role-play")):
        res, status = agent_delegation.delegate("coder", "Build a card", delegated_by="hermes")
    assert status == 502 and res["ok"] is False
    assert "no coding CLI" in res["error"] and "install Claude Code once" in res["error"]
