"""ICM stage runs (api/icm_runner.py): one stage per run with only its declared inputs, skip what has not changed,
re-run only the failed stage, and count the owner's edits per stage and agent."""
from __future__ import annotations

import json
import textwrap

import pytest

from api import agent_delegation, delegation_board as board, icm_runner


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(text).lstrip(), encoding="utf-8")


@pytest.fixture
def ws(tmp_path, monkeypatch):
    """A two-stage pipeline: 01_draft (checked by a person) and 02_check (checked by a script)."""
    monkeypatch.setattr(agent_delegation, "_state_dir", lambda: tmp_path / "state")
    remembered = []
    from api import memory_hub
    monkeypatch.setattr(memory_hub, "remember", lambda text, **kw: remembered.append((text, kw)) or {"ok": True})
    root = tmp_path / "job"
    _write(root / "AGENTS.md", "# Job\n")
    _write(root / "CONTEXT.md", "# Job contract\nMake a short note.\n")
    _write(root / "notes" / "facts.md", "The sky is blue.\n")
    _write(root / "notes" / "unrelated.md", "SECRET PLANS nobody should load\n")
    _write(root / "01_draft" / "CONTEXT.md", """
        # 01_draft
        ## Inputs
        - Working: `../notes/facts.md`
        - Example (optional): `../notes/missing.md`
        Do NOT load: `../notes/unrelated.md`
        ## Process
        Write the note.
        ## Outputs
        - `output/note.md`
        ## Check
        The owner reads it and writes output/check.md.
        """)
    _write(root / "02_check" / "CONTEXT.md", """
        # 02_check
        Agent: coder
        ## Inputs
        - `../01_draft/output/note.md`
        ## Process
        Run `python check.py 02_check/output/final.md`.
        ## Check
        `check.py` passes.
        """)
    _write(root / "check.py", """
        import sys, pathlib
        p = pathlib.Path(sys.argv[1])
        sys.exit(0 if p.is_file() and "blue" in p.read_text() else 1)
        """)
    return {"root": root, "remembered": remembered}


def test_a_stage_run_carries_only_its_declared_inputs_and_logs_their_size(ws):
    info = icm_runner.stage_prompt(ws["root"], task="Note card")
    assert info["stage"] == "01_draft" and info["reason"] == "not checked yet"
    assert "The sky is blue." in info["prompt"] and "SECRET PLANS" not in info["prompt"]
    assert "02_check" not in info["prompt"].split("## Stage contract", 1)[1]
    ledger = {e["path"]: e for e in info["ledger"]}
    assert ledger["../notes/facts.md"]["loaded"] and ledger["../notes/facts.md"]["tokens_est"] == 5
    assert ledger["../notes/missing.md"] == {"path": "../notes/missing.md", "chars": 0, "tokens_est": 0,
                                             "loaded": False, "why": "missing"}
    assert "../notes/unrelated.md" not in ledger          # prose ("Do NOT load") is not an input
    assert info["tokens_est"] > 0 and info["agent"] == "" and info["attempt"] == 1


def test_inputs_outside_the_workspace_are_never_loaded(ws, tmp_path):
    _write(tmp_path / "outside.md", "do not leak\n")
    ctx = ws["root"] / "01_draft" / "CONTEXT.md"
    ctx.write_text(ctx.read_text().replace("- Working: `../notes/facts.md`", "- `../../outside.md`"), encoding="utf-8")
    info = icm_runner.stage_prompt(ws["root"])
    assert "do not leak" not in info["prompt"]
    assert info["ledger"][0]["why"] == "outside the workspace"


def test_passed_stages_are_skipped_and_a_changed_input_reruns_only_that_stage(ws):
    root = ws["root"]
    info = icm_runner.stage_prompt(root)
    _write(root / "01_draft" / "output" / "note.md", "The sky is blue.\n")
    assert icm_runner.record_run(root, info, agent="hermes", ok=True)["next"] == "review"   # a person checks
    _write(root / "01_draft" / "output" / "check.md", "pass\n")
    nxt = icm_runner.stage_prompt(root)
    assert nxt["stage"] == "02_check" and nxt["skipped"] == ["01_draft"] and nxt["agent"] == "coder"
    _write(root / "02_check" / "output" / "final.md", "blue\n")
    res = icm_runner.record_run(root, nxt, agent="coder", ok=True)
    assert res["next"] == "continue" and res["check"] == "pass"
    assert icm_runner.stage_prompt(root) is None          # every stage passed
    # The owner changes 01's input after it passed: 01 runs again, and nothing before it.
    _write(root / "notes" / "facts.md", "The sky is blue at noon.\n")
    again = icm_runner.stage_prompt(root)
    assert again["stage"] == "01_draft" and again["reason"] == "its inputs changed after it passed"
    assert icm_runner.overview(root)["stages"][0]["stale"] is True


def test_a_failed_script_check_reruns_the_same_stage_once_with_the_reason(ws):
    root = ws["root"]
    _write(root / "01_draft" / "output" / "check.md", "pass\n")
    info = icm_runner.stage_prompt(root)
    assert info["stage"] == "02_check"
    first = icm_runner.record_run(root, info, agent="coder", ok=True)       # wrote nothing: the script fails
    assert first["next"] == "retry" and first["check"].startswith("fail")
    retry = icm_runner.stage_prompt(root)
    assert retry["stage"] == "02_check" and retry["attempt"] == 2 and "Fix only that" in retry["prompt"]
    assert icm_runner.record_run(root, retry, agent="coder", ok=True)["next"] == "failed"   # twice: stop


def test_owner_edits_are_recorded_remembered_and_steer_who_runs_the_stage(ws):
    root = ws["root"]
    info = icm_runner.stage_prompt(root)
    _write(root / "01_draft" / "output" / "note.md", "The sky is green.\n")
    icm_runner.record_run(root, info, agent="hermes", ok=True)
    _write(root / "01_draft" / "output" / "note.md", "The sky is blue.\n")       # the owner fixes it
    events = icm_runner.detect_human_edits(root)
    assert [e["files"] for e in events] == [["output/note.md"]] and events[0]["agent"] == "hermes"
    assert "+The sky is blue." in events[0]["diff"] and "-The sky is green." in events[0]["diff"]
    assert icm_runner.detect_human_edits(root) == []                             # counted once per run
    edits = [json.loads(x) for x in (root / ".icm" / "edits.jsonl").read_text().splitlines()]
    assert edits[0]["stage"] == "01_draft"
    text, kw = ws["remembered"][0]
    assert "The sky is blue." in text and kw["source"] == "icm-edit" and "owner-edit" in kw["tags"]
    assert icm_runner.edit_rates("01_draft")["01_draft"]["hermes"] == {"runs": 1, "edited": 1, "rate": 1.0}
    # Routing needs evidence: three runs each, then the agent the owner edits least wins.
    for _ in range(2):
        icm_runner._bump("01_draft", "hermes", run=1, edited=1)
    for _ in range(3):
        icm_runner._bump("01_draft", "botkit", run=1)
    assert icm_runner.pick_agent("01_draft") == "botkit"
    assert icm_runner.pick_agent("01_draft", ["hermes"]) == "hermes"
    assert icm_runner.pick_agent("02_check") == ""
    runs = [json.loads(x) for x in (root / ".icm" / "runs.jsonl").read_text().splitlines()]
    assert runs[0]["inputs"][0]["path"] == "../notes/facts.md" and runs[0]["tokens_est"] == info["tokens_est"]


def test_the_board_runs_a_staged_card_stage_by_stage(ws, monkeypatch):
    started = []
    monkeypatch.setattr(board, "_starter", lambda p, a, c, w: started.append((p, a, w)) or f"run_{len(started)}")
    root = ws["root"]
    res, code = board.add("Write the note", workdir=str(root), label="Note")
    assert code == 200
    prompt, agents, workdir = started[0]
    assert "Run ONE stage: 01_draft" in prompt and agents == ["hermes"] and workdir == str(root)
    _write(root / "01_draft" / "output" / "note.md", "The sky is blue.\n")
    board.on_run_completed({"id": "run_1", "ok": True, "final_output": "done"})
    card = board.board()["columns"]["review"][0]
    _write(root / "01_draft" / "output" / "check.md", "pass\n")
    board.move(card["id"], "todo")
    assert "Run ONE stage: 02_check" in started[1][0] and started[1][1] == ["coder"]   # the stage's own agent
    _write(root / "02_check" / "output" / "final.md", "blue\n")
    board.on_run_completed({"id": "run_2", "ok": True, "final_output": "done"})       # script passed: next
    assert board.board()["columns"]["done"][0]["summary"] == "Every stage passed its check."
    assert len(started) == 2


def test_workbench_stages_show_their_check_and_the_api_gives_the_overview(ws):
    import io
    from urllib.parse import urlparse

    from api import icm_workbench, routes

    root = ws["root"]
    _write(root / "01_draft" / "output" / "check.md", "pass\n")
    res, code = icm_workbench.create_workbench(name="Note job", path=str(root), scaffold_icm=False)
    assert code == 200, res
    wid = res["workbench"]["id"]
    meta = icm_workbench.get_workbench(wid)
    assert [(s["name"], s["check"]) for s in meta["stages"]] == [("01_draft", "pass"), ("02_check", "")]

    class H:
        def __init__(self):
            self.wfile, self.headers, self.status = io.BytesIO(), {}, None

        def send_response(self, code):
            self.status = code

        def send_header(self, *_):
            pass

        def end_headers(self):
            pass

    h = H()
    routes.handle_get(h, urlparse(f"/api/workbenches/{wid}/stages"))
    body = json.loads(h.wfile.getvalue().decode("utf-8"))
    assert h.status == 200 and body["staged"] and body["next"] == "02_check"
    assert [s["stage"] for s in body["stages"]] == ["01_draft", "02_check"]
    assert body["stages"][1]["script_check"] is True and body["stages"][1]["agent"] == "coder"
