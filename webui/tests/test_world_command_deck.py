"""The Main Object's command deck (the UI brief of 2026-11-17).

The deck shows the owner's goal, vitals, the eye with one arc for each agent at work, and the scheduled jobs as
one-click buttons with hotkeys. Every number on it is a real one: a job's usual time and cost are the median of its
own recent runs (api/main_object.py `_deck`, fed by the route's `_main_deck_job_runs`), a brain's usual time comes
from its own finished replies, and a value that isn't known isn't shown. The violet (the helper role) marks the deck.
"""
import json
import shutil
import subprocess
import sys
import types
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
SECTION = JS[JS.index("const mainData = new Map()"):JS.index("function hqReport()")]
ESC = JS[JS.index("  function escHtml(s) {"):JS.index("  // A value inside a quoted string in an inline handler")]
JSSTR = JS[JS.index("  function jsStr(v) {"):JS.index("      .replace(/\\u2029/g, '\\\\u2029'));\n  }") + len("      .replace(/\\u2029/g, '\\\\u2029'));\n  }")]
NOW_S = 1_800_000_000


# ---- the server: each job's usual time and cost come from its own runs -------------------------------------------
JOBS = [{"id": "a", "name": "Morning brief", "enabled": True, "schedule_display": "every day at 7:00", "last_status": "ok"},
        {"id": "b", "name": "Never timed", "enabled": True},
        {"id": "c", "name": "Weekly review", "state": "paused", "last_status": "error"}]


def _runs(job_id):
    if job_id == "a":
        return {"running": False, "runs": [{"duration_seconds": 40, "estimated_cost_usd": 0.02},
                                           {"duration_seconds": 50, "estimated_cost_usd": 0.04},
                                           {"duration_seconds": 300}, {"model": "x"}]}
    if job_id == "c":
        return {"running": True, "elapsed": 12.34, "runs": [{"duration_seconds": True}]}   # a bool is not a time
    return {"runs": [{"model": "only a model"}]}


def test_the_deck_gives_each_job_its_measured_usual_time_and_cost():
    from api import main_object
    deck = {j["id"]: j for j in main_object._deck(main_object._jobs(JOBS), _runs)}
    a = deck["a"]
    assert a["usual_s"] == 50 and a["timed_runs"] == 3                          # the median of 40, 50 and 300
    assert a["usual_cost"] == pytest.approx(0.03) and a["running"] is False and a["elapsed"] is None
    assert a["schedule"] == "every day at 7:00"
    b = deck["b"]
    assert b["usual_s"] is None and b["usual_cost"] is None and b["timed_runs"] == 0   # never a guessed number
    c = deck["c"]
    assert c["enabled"] is False and c["running"] is True and c["elapsed"] == 12.3 and c["usual_s"] is None
    assert "prompt" not in json.dumps(deck)


def test_the_snapshot_carries_the_deck_and_a_broken_source_never_breaks_it(monkeypatch):
    from api import main_object
    s = main_object.snapshot(JOBS, now=NOW_S, job_runs=_runs)
    assert [j["id"] for j in s["deck"]] == ["a", "b", "c"]

    def broken(job_id):
        raise OSError("disk gone")
    s = main_object.snapshot(JOBS, now=NOW_S, job_runs=broken)
    assert s["deck"] == {"unavailable": True, "error": "OSError"}
    assert "money" in s and "agents" in s                                       # the rest still comes back
    assert [j["usual_s"] for j in main_object.snapshot(JOBS, now=NOW_S)["deck"]] == [None, None, None]


def test_the_route_reads_only_the_top_of_each_run_file(monkeypatch, tmp_path):
    from api import routes
    out = tmp_path / "abc123"
    out.mkdir()
    (out / "run1.md").write_text("**Duration:** 42.5s\n**Estimated cost:** $0.03\n\n## Response\nthe secret output\n")
    (out / "run2.md").write_text("**Model:** claude-opus-5-5\n" + "x" * 9000 + "\n**Duration:** 99s\n")
    cron = types.ModuleType("cron")
    jobs = types.ModuleType("cron.jobs")
    jobs.OUTPUT_DIR = tmp_path
    monkeypatch.setitem(sys.modules, "cron", cron)
    monkeypatch.setitem(sys.modules, "cron.jobs", jobs)
    info = routes._main_deck_job_runs("abc123")
    assert info["running"] is False
    times = sorted(r.get("duration_seconds") for r in info["runs"] if "duration_seconds" in r)
    assert times == [42.5]                                                      # the 99 s line is past the top 4 KB
    assert next(r for r in info["runs"] if "duration_seconds" in r)["estimated_cost_usd"] == 0.03
    assert "secret" not in json.dumps(info)
    assert routes._main_deck_job_runs("../abc123")["runs"] == []                # never outside the output folder
    assert routes._main_deck_job_runs("..")["runs"] == []
    src = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert "main_object.snapshot(crons, job_runs=_main_deck_job_runs)" in src


# ---- the page -------------------------------------------------------------------------------------------------------
def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


HARNESS = ESC + JSSTR + """
const svgIcon = (n) => '<svg data-i="' + n + '"></svg>', typeIcon = (t) => '<svg data-t="' + t + '"></svg>';
const recordsSummary = () => [], recordsTemplate = () => null, hqReport = () => '';
const RECIPES = []; let businessCtx = null;
const localStorage = { getItem: () => null };
const assimilisApi = () => new Promise(() => {}), refreshObjectBody = () => {}, renderChatDiagrams = () => {};
const formatModelName = (m) => String(m || ''), getUpstreamObjects = () => [], aiLogHtml = () => '';
const evil = '"><img src=x onerror=alert(1)>\\')-alert(2)-(\\'';
const NOW = Date.now();
const state = { objects: [
  { id: 'c1', type: 'ai', isConversation: true, title: 'Conversation 1', messages: [] },
  { id: 'b1', type: 'ai', title: 'Sales brain', busy: true, messages: [
    { role: 'assistant', content: 'a', ts: NOW - 900000, ms: 40000 }, { role: 'assistant', content: 'b', ts: NOW - 800000, ms: 60000 },
    { role: 'user', content: 'find leads', ts: NOW - 30000 }, { role: 'assistant', content: '', streaming: true, ts: NOW - 25000 }] },
  { id: 'b2', type: 'ai', title: evil, pendingApproval: { id: 'x' }, messages: [] },
  { id: 'b3', type: 'ai', title: 'New brain', busy: true, messages: [{ role: 'assistant', content: '', streaming: true, ts: NOW - 5000 }] },
  { id: 'b4', type: 'ai', title: 'Quiet brain', messages: [] },
  { id: 'b5', type: 'ai', title: 'Broke brain', messages: [{ role: 'assistant', content: 'x', error: true, ts: NOW - 60000 }] },
  { id: 'm1', type: 'main', title: 'Main', mainView: 'deck' }] };
const getObject = (id) => state.objects.find((o) => o.id === id) || null;
const rootState = () => state;
const activeConversation = () => getObject('c1');
"""

SNAP = """
mainData.set('m1', { at: 1, _at: NOW, plan: [], alerts: [],
  money: { today: { cost: 0.42, tokens: 1000 }, month: { cost: 12.5, tokens: 90000 }, top_models: [], agents: [] },
  agents: { full_auto: false, jobs: 3, jobs_on: 2, runs: [] },
  health: { services: 3, services_up: 3, services_failed: [], devices: [], memory_pct: 41.4, disk_pct: 52 },
  security: { available: false },
  deck: [
    { id: 'j2', name: 'Weekly review', enabled: false, usual_s: null, usual_cost: null, running: false, last_status: '' },
    { id: 'j1', name: evil, enabled: true, usual_s: 50, usual_cost: 0.03, running: true, elapsed: 10, last_status: 'ok' },
    { id: 'j0', name: 'Brief me', enabled: true, usual_s: null, usual_cost: null, running: false, last_status: 'ok', next_run: 1800000000 }] });
"""


def test_the_deck_draws_one_arc_per_agent_at_work():
    out = _node(HARNESS + SECTION + SNAP + """
    const m = getObject('m1'), d = mainData.get('m1');
    const w = deckWorkers(m, d, NOW);
    console.log(JSON.stringify({ w, svg: deckArcsSvg(m, w), list: deckWorkersHtml(m, w), body: buildMainBodyHtml(m) }));
    """)
    by = {x["key"]: x for x in out["w"]}
    assert list(by) == ["brain:b2", "brain:b1", "brain:b3", "job:j1", "brain:b5"]   # needs you first, then working
    assert by["brain:b1"]["usual"] == 50000 and abs(by["brain:b1"]["progress"] - 0.5) < 0.01   # 25 s of a usual 50 s
    assert by["brain:b3"]["progress"] is None                                   # no past replies: no guessed length
    assert by["job:j1"]["usual"] == 50000 and by["brain:b5"]["state"] == "stopped"
    assert "brain:b4" not in by and "brain:c1" not in by                        # idle agents get no arc
    svg = out["svg"]
    assert svg.count('class="mdeck-arc ') == 5
    assert 'stroke-dasharray="50 50"' in svg and 'class="mdeck-turn spin"' in svg   # a turning arc for the new brain
    assert "st-needs" in svg and "st-stopped" in svg and 'aria-hidden="true"' in svg
    assert "<img src=x" not in svg and "<img src=x" not in out["list"]           # names are escaped
    assert "of usually 50 s" in out["list"] and "no usual time yet" in out["list"]
    assert "AssimilisWorld.mainPick('m1','b1')" in out["list"] and "AssimilisWorld.mainOpen('tasks')" in out["list"]
    body = out["body"]
    assert 'aria-pressed="true"' in body and ">Deck</button>" in body and 'class="mdeck"' in body
    assert 'class="main-chat"' not in body                                       # the deck replaces the Overview


def test_every_readout_is_a_real_value_or_absent():
    out = _node(HARNESS + SECTION + SNAP + """
    const m = getObject('m1'), d = mainData.get('m1'), w = deckWorkers(m, d, NOW);
    const full = { readout: deckReadoutHtml(d, w), vitals: deckVitalsHtml(d) };
    const bare = { at: 1, money: { unavailable: true }, agents: { unavailable: true }, health: { unavailable: true }, security: { unavailable: true }, deck: { unavailable: true } };
    console.log(JSON.stringify({ full, bareReadout: deckReadoutHtml(bare, []), bareVitals: deckVitalsHtml(bare),
      bareJobs: deckJobsHtml(m, bare), loading: deckVitalsHtml(undefined) }));
    """)
    r = out["full"]["readout"]
    assert "<small>Memory</small><b>41%</b>" in r and "<small>Running</small><b>3</b>" in r
    assert "<small>Needs you</small><b>1</b>" in r and "<small>Spend today</small><b>$0.42</b>" in r
    v = out["full"]["vitals"]
    assert "$12.50" in v and "2 of 3" in v and "3 of 3" in v and "52%" in v
    assert out["bareReadout"] == "<span><small>Running</small><b>0</b></span>"   # no memory or spend it doesn't know
    assert "No figures on this machine yet" in out["bareVitals"]
    assert "aren’t available on this machine" in out["bareJobs"] and "Loading" in out["loading"]


def test_jobs_are_one_click_with_a_steady_hotkey_and_their_measured_time():
    out = _node(HARNESS + SECTION + SNAP + """
    const m = getObject('m1'), d = mainData.get('m1');
    console.log(JSON.stringify({ html: deckJobsHtml(m, d), order: deckJobs(d).map((j) => j.id) }));
    """)
    assert out["order"] == ["j1", "j0", "j2"] or out["order"] == ["j0", "j1", "j2"]
    html = out["html"]
    assert 'aria-keyshortcuts="Alt+1"' in html and 'aria-keyshortcuts="Alt+3"' in html
    assert "usually 50 s · $0.03" in html and "not timed yet" in html            # never a made-up time or cost
    assert "Running · " in html and 'aria-busy="true"' in html and "Paused" in html
    assert "AssimilisWorld.mainRunJob('m1','j0')" in html
    assert "<img src=x" not in html


def test_the_goal_shows_its_number_only_when_it_is_measured():
    out = _node(HARNESS + SECTION + SNAP + """
    const m = getObject('m1');
    const none = deckGoalHtml(m);
    m.goal = { label: 'Road to 10k', target: 10000, source: 'takings_month' };
    const unmeasured = deckGoalHtml(m);
    m.goal = { label: evil, target: 10000, source: 'manual', value: 2340 };
    const manual = deckGoalHtml(m);
    m.goalEditing = true;
    const form = deckGoalHtml(m);
    console.log(JSON.stringify({ none, unmeasured, manual, form }));
    """)
    assert "No goal set." in out["none"] and "Set a goal" in out["none"]
    assert "Not measured yet: add Sales or Invoices records" in out["unmeasured"] and "progressbar" not in out["unmeasured"]
    manual = out["manual"]
    assert "2,340 of 10,000 · 23.4%" in manual and 'aria-valuenow="23.4"' in manual and "width:23.4%" in manual
    assert "<img src=x" not in manual
    assert 'class="mdeck-goal-form manual"' in out["form"] and 'value="2340"' in out["form"]


def test_a_finished_reply_records_how_long_it_worked():
    done = JS[JS.index("source.addEventListener('done', (e) => {"):]
    done = done[:done.index("source.addEventListener('cancel'")]
    assert "assistantMsg.ms = Math.max(0, Date.now() - assistantMsg.ts)" in done


def test_the_deck_is_styled_with_the_helper_violet_and_respects_reduced_motion():
    import re
    used = set(re.findall(r'class="(mdeck[a-z-]*)', SECTION)) | set(re.findall(r"'(mdeck-[a-z-]*[a-z])'", SECTION))
    for cls in used:
        assert "." + cls in CSS, cls
    deck_css = CSS[CSS.index("/* The Main Object's command deck"):]
    deck_css = deck_css[:deck_css.index(".aw-canvas-row")]
    assert "var(--as-helper)" in deck_css and "var(--as-brand-magenta)" in deck_css
    assert not re.search(r"#[0-9a-fA-F]{3,8}\b", deck_css)                        # colours are tokens only
    reduced = deck_css[deck_css.index("@media (prefers-reduced-motion: reduce)"):]
    assert ".mdeck-turn.spin" in reduced and "animation: none" in reduced and "transition: none" in reduced
    assert "@container (max-width: 760px)" in deck_css
    # Only the arcs that turn (no usual time yet) animate without end; idle decks schedule no timer.
    assert re.findall(r"infinite", deck_css) == ["infinite"]
    kick = SECTION[SECTION.index("function deckKick()"):SECTION.index("if (typeof document !== 'undefined' && document.addEventListener)")]
    assert "if (!busy) return;" in kick and "document.hidden" in kick
