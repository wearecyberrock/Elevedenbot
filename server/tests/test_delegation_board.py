"""The Delegation Hub's Board: agents pull tasks from To do; goal cards keep going until the goal is met."""
from __future__ import annotations

import pytest

from api import agent_delegation, delegation_board as board


@pytest.fixture
def hub(tmp_path, monkeypatch):
    monkeypatch.setattr(agent_delegation, "_state_dir", lambda: tmp_path)
    started = []

    def starter(prompt, agents, context, workdir):
        started.append({"prompt": prompt, "agents": agents, "context": context, "workdir": workdir})
        return f"run_{len(started)}"

    monkeypatch.setattr(board, "_starter", starter)
    return started


def _col(name):
    return [t["title"] for t in board.board()["columns"][name]]


def test_agents_pull_tasks_two_at_a_time_and_the_next_starts_when_one_ends(hub):
    for title in ("Write the landing page", "Fix the login bug", "Research competitors"):
        res, code = board.add(title)
        assert code == 200 and res["ok"]
    assert _col("running") and len(_col("running")) == 2 and _col("todo") == ["Research competitors"]
    assert [s["prompt"].split("\n")[0] for s in hub] == ["Write the landing page", "Fix the login bug"] and hub[0]["agents"] is None
    board.on_run_completed({"id": "run_1", "ok": True, "final_summary": "Page written", "final_output": "Done"})
    assert _col("done") == ["Write the landing page"] and "Research competitors" in _col("running")
    assert board.board()["columns"]["done"][0]["summary"] == "Page written"
    board.on_run_completed({"id": "run_2", "ok": False, "status": "error", "error": "Codex: usage limit reached"})
    assert _col("failed") == ["Fix the login bug"] and "usage limit" in board.board()["columns"]["failed"][0]["error"]


def test_a_goal_card_keeps_going_until_the_agent_says_goal_met(hub):
    board.add("Get 10 people on the waitlist", goal=True)
    assert "GOAL MODE" in hub[0]["prompt"] and "GOAL MET" in hub[0]["prompt"]
    board.on_run_completed({"id": "run_1", "ok": True, "final_output": "Posted on 2 forums. 4 sign-ups so far."})
    assert _col("running") == ["Get 10 people on the waitlist"] and "4 sign-ups" in hub[1]["context"]
    assert board.board()["columns"]["running"][0]["rounds"] == 2
    board.on_run_completed({"id": "run_2", "ok": True, "final_output": "11 sign-ups.\nGOAL MET"})
    done = board.board()["columns"]["done"][0]
    assert done["goal_met"] is True and len(hub) == 2


def test_cards_for_one_agent_only_name_agents_that_can_work_here(hub, monkeypatch):
    from api import cli_engines
    monkeypatch.setattr(cli_engines, "detect", lambda force=False: {})
    res, code = board.add("Refactor it", agent="codex")
    assert code == 400 and "codex" in res["error"]
    res, code = board.add("Refactor it", agent="OpenCode")        # a retired agent's name lands on the coding route
    assert code == 200 and hub[-1]["agents"] == ["coder"]


def test_the_owner_moves_and_deletes_cards_and_a_restart_requeues_lost_runs(hub, monkeypatch):
    board.add("A")
    tid = board.board()["columns"]["running"][0]["id"]
    assert board.move(tid, "todo")[1] == 409                      # running: stop it in the hub first
    monkeypatch.setattr(agent_delegation, "get_run", lambda rid: None)   # the server restarted: run_1 is gone
    board.reconcile()
    assert _col("running") == ["A"] and len(hub) == 2              # back in the queue, pulled again
    assert board.move(tid, "done")[1] == 200 and _col("done") == ["A"]
    assert board.move(tid, "delete")[1] == 200 and board.board()["counts"]["done"] == 0
    assert board.add("   ")[1] == 400 and board.move("nope", "done")[1] == 404


def test_a_run_ending_in_the_hub_settles_its_card(hub, monkeypatch):
    seen = []
    monkeypatch.setattr(board, "on_run_completed", lambda run: seen.append(run["id"]))
    monkeypatch.setattr(agent_delegation.threading, "Thread",
                        lambda target, **k: type("T", (), {"start": lambda self: target()})())
    agent_delegation._emit("run.completed", {"id": "run_9", "ok": True})
    assert seen == ["run_9"]


def test_the_hub_shows_engines_a_swarm_counter_board_routines_missions_and_goal_mode():
    from pathlib import Path
    static = Path(__file__).resolve().parents[1] / "static"
    js = (static / "assimilis-delegation.js").read_text(encoding="utf-8")
    css = (static / "assimilis-delegation.css").read_text(encoding="utf-8")
    for needle in ('data-dl-mode="${key}"', "modeBtn('board', 'Board')", "modeBtn('routines', 'Routines')",
                   "/api/agents/delegation/board", "/api/crons/run", "data-dl-board-goal", "data-dl-goal",
                   "osStripHtml", "done today", "payload.engines", "MISSIONS"):
        assert needle in js, needle
    for cls in (".dl-os", ".dl-engine", ".dl-swarm", ".dl-cols", ".dl-card", ".dl-routine", ".dl-mission"):
        assert cls in css, cls
    assert "prefers-reduced-motion" in css.split("Agent OS")[1]          # the new pulse stops for reduced motion


def test_every_card_works_in_its_own_icm_workspace_and_each_round_lands_on_disk(hub):
    from pathlib import Path
    board.add("Get 10 people on the waitlist", goal=True)
    ws = Path(hub[0]["workdir"])
    assert ws.name.startswith("bt_") and ws.parent == board.workspace_root()
    assert {p.name for p in ws.iterdir()} == {"AGENTS.md", "CONTEXT.md", "status.md", "rounds", "output"}
    agents_md = (ws / "AGENTS.md").read_text()
    assert agents_md.startswith("# Get 10 people on the waitlist") and "icm-architect" in agents_md and "Goal" in agents_md
    assert board.ICM_SKILL.is_file() and str(board.ICM_SKILL) in agents_md
    assert "## Inputs" in (ws / "CONTEXT.md").read_text() and "GOAL MET" in (ws / "CONTEXT.md").read_text()
    assert "read AGENTS.md" in hub[0]["prompt"] and str(ws) in hub[0]["prompt"]
    (ws / "status.md").write_text("in progress\n4 of 10 so far\n")                      # an agent updates its state
    board.on_run_completed({"id": "run_1", "ok": True, "final_output": "Posted on 2 forums. 4 sign-ups."})
    assert "4 sign-ups" in (ws / "rounds" / "round-01.md").read_text()
    assert hub[1]["workdir"] == str(ws)                                                 # round 2: the same folder
    assert (ws / "status.md").read_text().startswith("in progress")                     # never overwritten
