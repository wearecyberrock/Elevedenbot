"""The Command Office at any size: the floor plus Standby dock, subagent lineage, crews and spawn links."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from unittest import mock

import pytest

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, agent_hub  # noqa: E402

STATIC = SERVER_DIR / "static"


def _step(res: dict, step_id: str) -> dict:
    return next(s for s in res["run"]["steps"] if s["step_id"] == step_id)


def test_a_subagent_step_carries_its_lineage():
    run_id = "lin_" + uuid.uuid4().hex[:8]
    res, code = agent_delegation.record_external_event({
        "run_id": run_id, "step_id": "p1", "agent": "hermes", "task": "Research the market", "status": "working",
    })
    assert code == 200
    res, code = agent_delegation.record_external_event({
        "run_id": run_id, "step_id": "c1", "agent": "hermes", "status": "working", "task": "Find 5 competitors",
        "parent_step": "p1", "parent_agent": "hermes", "subagent": "Researcher", "depth": 1,
    })
    assert code == 200
    child = _step(res, "c1")
    assert child["parent_step"] == "p1" and child["parent_agent"] == "hermes"
    assert child["subagent"] == "Researcher" and child["depth"] == 1
    # The parent step has no lineage of its own
    assert _step(res, "p1")["parent_agent"] == "" and _step(res, "p1")["subagents"] == []


def test_a_worker_that_is_not_an_agent_becomes_a_subagent_of_its_parent():
    run_id = "lin_" + uuid.uuid4().hex[:8]
    res, code = agent_delegation.record_external_event({
        "run_id": run_id, "step_id": "b1", "agent": "researcher-bot-7", "parent_agent": "bothq", "status": "working",
        "task": "Look up prices",
    })
    assert code == 200
    st = _step(res, "b1")
    assert st["agent"] == "bothq"                 # drawn on Bot HQ's pod...
    assert st["subagent"] == "researcher-bot-7"   # ...as a satellite with the worker's own name


def test_a_crew_update_and_bad_lineage_are_handled():
    run_id = "lin_" + uuid.uuid4().hex[:8]
    agent_delegation.record_external_event({"run_id": run_id, "step_id": "q1", "agent": "bothq", "status": "working",
                                            "depth": "not a number", "parent_agent": "no-such-agent"})
    res, _ = agent_delegation.record_external_event({"run_id": run_id, "step_id": "q1", "agent": "bothq",
                                                     "status": "working", "subagents": ["Lead", "Coder", "", 7]})
    st = _step(res, "q1")
    assert st["subagents"] == ["Lead", "Coder", "7"]
    assert st["depth"] == 0 and st["parent_agent"] == ""


def test_live_state_names_each_multi_bot_agents_crew():
    with mock.patch("api.cli_engines.detect", return_value={}):
        state = agent_delegation.get_live_state()
    assert state["crews"]["bothq"] == ["Lead", "Coder", "Researcher", "Reviewer"]
    json.dumps(state)  # stays serialisable


def test_the_hub_tells_the_office_who_spawned_a_run():
    run = {"id": "hub_child", "root": "hub_root", "parent": "hub_root", "depth": 1, "from": "claude",
           "agent": "codex", "task": "Write the tests", "source": "agent-hub", "model": "", "created": 1.0,
           "started": 1.0, "finished": 0, "bots": []}
    with mock.patch.object(agent_delegation, "record_external_event") as rec:
        agent_hub._show(run, "working", thought="started")
    body = rec.call_args[0][0]
    assert body["parent_step"] == "hub_root" and body["parent_agent"] == "claude" and body["depth"] == 1
    # A run the owner started has no parent agent
    with mock.patch.object(agent_delegation, "record_external_event") as rec:
        agent_hub._show({**run, "parent": "", "depth": 0, "from": "owner", "bots": ["Lead"]}, "working")
    body = rec.call_args[0][0]
    assert body["parent_agent"] == "" and body["subagents"] == ["Lead"]


def test_office_frontend_scales_with_a_floor_and_a_standby_dock():
    js = (STATIC / "assimilis-command-office.js").read_text(encoding="utf-8")
    css = (STATIC / "assimilis-command-office.css").read_text(encoding="utf-8")
    assert "POD_SLOTS" not in js                  # no fixed seat table any more
    for needle in ("const FLOOR_MAX = 12", "function floorSpots(", "function layoutPods(", "function syncDock(",
                   "data-hco-standby", "data-hco-dock-agent", "data-hco-dock-toggle", "spawnLinks", "live.crews",
                   "Subagent satellites", "SAT_MAX", "reducedMotion() ? 1 : 0.14"):
        assert needle in js, needle
    # The Standby dock must not reuse the memory dock's hook
    assert js.count("data-hco-standby") >= 2 and '<div class="hco-memory-dock" data-hco-dock hidden>' in js
    for needle in (".hco-dock {", ".hco-dock-chips", ".hco-dock-chip", '[data-core-theme="graphite"] .hco-dock-chips'):
        assert needle in css, needle


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_floor_spots_never_overlap_for_any_floor_size():
    js = (STATIC / "assimilis-command-office.js").read_text(encoding="utf-8")
    start = js.index("  const FLOOR_MAX = 12;")
    end = js.index("  // Places every pod:")
    script = js[start:end] + """
const out = [];
for (let n = 1; n <= FLOOR_MAX; n++) {
  const s = floorSpots(n);
  let min = Infinity;
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) min = Math.min(min, Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z));
  out.push({ n, count: s.length, min: s.length > 1 ? min : 99, maxX: Math.max(...s.map((p) => Math.abs(p.x))) });
}
console.log(JSON.stringify(out));
"""
    res = subprocess.run(["node", "-e", "const TAU = Math.PI * 2;\n" + script], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    for row in json.loads(res.stdout):
        assert row["count"] == row["n"], row           # every agent on the floor gets a spot
        assert row["min"] >= 1.19, row                  # pods (0.72 rings) never sit on each other
        assert row["maxX"] <= 3.0, row                  # and stay clear of the memory towers (x = +-4.45)
