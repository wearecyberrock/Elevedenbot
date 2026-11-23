"""DAOP phase 2: the Main Object, the dashboard every canvas starts from.

The server side is one read-only snapshot (api/main_object.py, POST /api/world/main): AI spend, agents and jobs,
today's plan, alerts and machine health. Each part is built on its own, so one broken source shows as unavailable
and never breaks the rest. The page side is a World object type that renders that snapshot."""
import re
from datetime import datetime
from pathlib import Path

import pytest

# Assimilis V2: Chappa (Sekki) comes back later. These tests fake its status, so give them a stand-in module.
import sys as _sys
import types as _types
try:
    from api import chappa as _chappa  # noqa: F401
except ImportError:
    import api as _api
    _stub = _types.ModuleType("api.chappa")
    _stub.sekki_status = lambda: {"available": False}
    _sys.modules["api.chappa"] = _stub
    _api.chappa = _stub

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")

NOON = datetime(2026, 11, 16, 12, 0, 0).timestamp()


@pytest.fixture
def mo(monkeypatch):
    from api import chappa, full_auto, main_object, usage_ledger, world_manager, world_runs
    monkeypatch.setattr(usage_ledger, "summary", lambda now=None: {
        "today": {"cost": 4.2, "tokens": 120000, "calls": 30, "extra": 1},
        "month": {"cost": 61.0, "tokens": 2_000_000, "calls": 700},
        "month_name": "2026-11", "level": "warn", "notes": ["today's spend is at 84% of your limit ($4.20 of $5.00)"],
        "limits": {"daily_usd": 5}, "last_model": "claude-opus-5-5",
        "models": [{"model": "claude-opus-5-5", "cost": 50.0, "tokens": 1_500_000, "calls": 500}]})
    monkeypatch.setattr(full_auto, "is_on", lambda: True)
    monkeypatch.setattr(chappa, "sekki_status", lambda: {"available": True, "at": "2026-11-16T06:00:00Z", "found": [],
                                                       "next": "2026-11-16T13:00:00Z"})
    monkeypatch.setattr(world_runs, "recent", lambda limit=50: [
        {"ts": NOON - 600, "kind": "http", "target": "example.com", "outcome": "error", "args": "secret"},
        {"ts": NOON - 3 * 86400, "kind": "agent", "target": "old", "outcome": "refused"},
        {"ts": NOON - 60, "kind": "agent", "target": "brief", "outcome": "ok"}])
    monkeypatch.setattr(world_manager, "status", lambda: ({
        "services": [{"unit": "assimilis-webui.service", "active": "active"},
                     {"unit": "assimilis-notes.service", "active": "failed"}],
        "devices": [{"id": "server", "name": "Server", "platform": "linux", "online": True, "token": "never-shown"}],
        "machine": {"memory": {"used_pct": 91.0}, "disk": {"used_pct": 40.0}, "load": [1.5, 1.2, 1.0], "cpus": 4},
        "alerts": [{"kind": "memory", "text": "Memory is at 91%"}]}, 200))
    return main_object


JOBS = [
    {"id": "b", "name": "Evening digest", "enabled": True, "next_run_at": datetime(2026, 11, 16, 18, 0).isoformat(),
     "prompt": "never shown"},
    {"id": "a", "name": "Lunch scout", "enabled": True, "next_run_at": NOON + 1800, "last_status": "error"},
    {"id": "c", "name": "Paused job", "state": "paused", "next_run_at": NOON + 600},
    {"id": "d", "name": "Off job", "enabled": False, "next_run_at": NOON + 600},
    {"id": "e", "name": "Tomorrow", "enabled": True, "next_run_at": NOON + 86400},
    "not a job",
]


def test_snapshot_gathers_every_part(mo):
    s = mo.snapshot(JOBS, now=NOON)
    assert s["money"]["today"] == {"cost": 4.2, "tokens": 120000, "calls": 30}          # only the figures it shows
    assert s["money"]["top_models"] == [{"model": "claude-opus-5-5", "cost": 50.0, "tokens": 1_500_000}]
    assert s["agents"]["full_auto"] is True and s["agents"]["jobs"] == 5 and s["agents"]["jobs_on"] == 3
    assert [r["result"] for r in s["agents"]["runs"]] == ["error", "refused", "ok"]
    assert [p["name"] for p in s["plan"]] == ["Lunch scout", "Evening digest"]          # today, enabled, in order
    h = s["health"]
    assert (h["services"], h["services_up"], h["services_failed"]) == (2, 1, ["assimilis-notes.service"])
    assert h["devices"] == [{"name": "Server", "platform": "linux", "online": True}] and h["memory_pct"] == 91.0
    assert (h["load"], h["cpus"]) == (1.5, 4)                                           # the Core's load readout


def test_alerts_cover_spend_machine_jobs_and_todays_failed_runs(mo):
    alerts = mo.snapshot(JOBS, now=NOON)["alerts"]
    assert [a["source"] for a in alerts] == ["spend", "machine", "jobs", "runs"]
    assert alerts[2]["text"] == "Last run failed: Lunch scout"
    assert alerts[3]["text"] == "1 object run failed today"                            # the 3-day-old one is left out


def test_secrets_never_leave_the_server(mo):
    text = repr(mo.snapshot(JOBS, now=NOON))
    for secret in ("never shown", "never-shown", "secret"):
        assert secret not in text


def test_a_broken_source_shows_as_unavailable(mo, monkeypatch):
    from api import usage_ledger, world_manager

    def boom(*a, **k):
        raise RuntimeError("ledger is gone")
    monkeypatch.setattr(usage_ledger, "summary", boom)
    monkeypatch.setattr(world_manager, "status", boom)
    s = mo.snapshot(JOBS, now=NOON)
    assert s["money"] == {"unavailable": True, "error": "RuntimeError"}
    assert s["health"] == {"unavailable": True, "error": "RuntimeError"}
    assert s["agents"]["jobs"] == 5 and [p["id"] for p in s["plan"]] == ["a", "b"]    # the rest still works
    assert [a["source"] for a in s["alerts"]] == ["jobs", "runs"]


def test_no_jobs_and_odd_times(mo):
    assert mo.snapshot(None, now=NOON)["plan"] == []
    assert mo._when("2026-11-16T12:00:00Z") == datetime.fromisoformat("2026-11-16T12:00:00+00:00").timestamp()
    assert mo._when(1700000000) == 1700000000.0 and mo._when("soon") is None and mo._when(True) is None


def test_route_is_wired_after_the_manager():
    i = ROUTES.index('if parsed.path == "/api/world/manager"')
    j = ROUTES.index('if parsed.path == "/api/world/main"')
    assert j > i and "main_object.snapshot(crons, job_runs=_main_deck_job_runs)" in ROUTES[j:j + 600]


def test_security_findings_show_on_the_card_and_as_an_alert(mo, monkeypatch):
    from api import chappa
    found = ["SSH allows passwords", "Port 8080 is open to everyone"] + [f"finding {i}" for i in range(6)]
    monkeypatch.setattr(chappa, "sekki_status", lambda: {"available": True, "at": "2026-11-16T06:00:00Z", "found": found,
                                                       "next": None})
    s = mo.snapshot(JOBS, now=NOON)
    assert s["security"]["found_count"] == 8 and len(s["security"]["found"]) == mo.MAX_FINDINGS
    alerts = s["alerts"]
    assert [a["source"] for a in alerts] == ["spend", "machine", "security", "jobs", "runs"]
    assert alerts[2] == {"level": "over", "source": "security", "text": "Security check found 8 issues: SSH allows passwords"}
    assert mo.snapshot(JOBS, now=NOON)["security"]["available"] is True


def test_no_security_check_yet_is_not_an_alert(mo, monkeypatch):
    from api import chappa
    monkeypatch.setattr(chappa, "sekki_status", lambda: {"available": False, "at": None, "found": [], "next": None})
    s = mo.snapshot(JOBS, now=NOON)
    assert s["security"] == {"available": False, "at": None, "next": None, "found": [], "found_count": 0}
    assert "security" not in [a["source"] for a in s["alerts"]]
    monkeypatch.setattr(chappa, "sekki_status", lambda: 1 / 0)
    assert mo.snapshot(JOBS, now=NOON)["security"] == {"unavailable": True, "error": "ZeroDivisionError"}


def test_world_has_a_main_object_type():
    assert re.search(r"main:\s*\{ icon: '◉', label: 'Main Object',\s+group: 'grp-biz'", JS)
    assert re.search(r"case 'main':\s+return buildMainBodyHtml\(obj\);", JS)
    assert re.search(r"case 'main': \{\s+return mainReport\(obj\);", JS)
    assert "assimilisApi('/api/world/main', { op: 'snapshot' })" in JS
    assert "AssimilisWorld.spawnObject('main')" in JS                                   # spawn menu
    assert "[/^(main|main object|home base)$/, 'main']" in JS                            # prompt bar


def test_only_new_canvases_start_with_a_main_object():
    # A canvas loaded from storage or the server (initialData) is never changed on load, so sync can't clobber it.
    assert "if (!initialData) { try { this.spawnObject('main'); } catch (_) {} }" in JS


def test_every_main_class_the_page_uses_is_styled():
    used = set(re.findall(r"\bmain-[a-z-]+", JS[JS.index("const mainData = new Map()"):JS.index("function hqReport()")]))
    used -= {"main-shell"}                                                               # styled through .main-shell .main-alerts
    missing = sorted(c for c in used if "." + c not in CSS)
    assert not missing, missing


# ---- Slice 2: takings and costs, live brains, security, "Do it for me" ---------------------------------------------
def _node(script):
    import json
    import shutil
    import subprocess
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_takings_and_costs_come_from_the_canvas_records():
    fn = JS[JS.index("function mainBizMoney(now) {"):JS.index('// "Do it for me" (on by default)')]
    out = _node("""
    const state = { objects: [
      { type: 'records', template: 'sales', rows: [
        { date: '2026-11-16', total: 40, status: 'paid' }, { date: '2026-11-16', total: 9, status: 'Unpaid' },
        { date: '2026-11-02', total: 100, status: 'PAID' }, { date: '2026-10-30', total: 500, status: 'paid' },
        { total: 7, status: 'paid' }] },
      { type: 'records', template: 'invoices', rows: [{ issued: '2026-11-03', total: 250, status: 'Paid' },
        { issued: '2026-11-16', total: 80, status: 'Sent' }] },
      { type: 'records', template: 'expenses', rows: [{ date: '2026-11-05', amount: 60 }, { date: '2026-10-01', amount: 999 },
        { date: '2026-11-09', amount: 'x' }] },
      { type: 'records', template: 'inventory', rows: [{ qty: 3, cost: 5 }] }, { type: 'note' }] };
    """ + fn + """
    console.log(JSON.stringify([mainBizMoney(new Date(2026, 10, 16, 12).getTime()), (() => { state.objects = []; return mainBizMoney(); })()]));
    """)
    assert out[0] == {"today": 40, "month": 390, "costs": 60, "sources": 3}
    assert out[1] == {"today": 0, "month": 0, "costs": 0, "sources": 0}          # no money records: nothing to show


def test_main_object_shows_security_live_brains_and_takings():
    body = JS[JS.index("function buildMainBodyHtml(obj)"):JS.index("function mainReport(obj)")]
    assert "${mainCard('Security', 'shield', security)}" in body and "AssimilisWorld.spawnApp('chappa')" in body
    assert "const bm = mainBizMoney();" in body and "After costs and AI this month" in body
    assert "brains.filter((o) => o.busy)" in body and "AI brains on this canvas" in body
    report = JS[JS.index("function mainReport(obj)"):JS.index("function hqReport()")]
    assert "Takings today" in report and "d.security.found_count" in report


def test_do_it_for_me_builds_without_the_plan_card_for_that_turn():
    assert 'name="doit" ${mainDoIt() ? \'checked\' : \'\'}' in JS                       # on by default, per browser
    assert "submitCommand(q, { doItForMe: Boolean(form.doit ? form.doit.checked : mainDoIt()) });" in JS
    assert "async function submitCommand(raw, opts) {" in JS
    assert "sendAiBrainMessage(conv.id, text, { attachments, doItForMe: Boolean(opts && opts.doItForMe) });" in JS
    assert "aiObj._doItForMe = Boolean(opts && opts.doItForMe);" in JS
    assert "tpuLoopNudge(aiObj) + (aiObj._doItForMe ? DO_IT_FOR_ME : '') +" in JS     # the agent is told to act
    loop = JS[JS.index("function processAiStreamMutations(aiObj, assistantMsg) {"):JS.index("function noteObjectsChanged(")]
    assert loop.index("autoBuildTurn = Boolean(aiObj && aiObj._doItForMe);") < loop.index("autoBuildPreferred()")
    assert "    autoBuildTurn = false;\n  }\n" in loop                                   # reset when the reply is done
    assert "function autoBuildPreferred() { if (autoBuildTurn) return true;" in JS


def test_main_object_renders_every_state():
    section = JS[JS.index("const mainData = new Map()"):JS.index("function hqReport()")]
    out = _node("""
    const state = { objects: [{ id: 'b1', type: 'ai', title: 'Sales brain', busy: true }, { id: 'c1', type: 'ai', isConversation: true, busy: true },
      { id: 'r1', type: 'records', template: 'sales', title: 'Sales', rows: [{ date: '2026-11-16', total: 5, status: 'paid' }] }] };
    const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
    const svgIcon = () => '', recordsSummary = () => [], recordsTemplate = () => null, hqReport = () => '';
    const RECIPES = [{ id: 'crm', name: 'CRM', description: 'x' }]; let businessCtx = null;
    const localStorage = { getItem: () => null };
    const assimilisApi = () => new Promise(() => {}), refreshObjectBody = () => {};
    global.setTimeout = () => 0;
    const rootState = () => state, formatModelName = (m) => m;   // the spend-by-agent card (test_world_main_dashboard.py)
    """ + section + """
    const obj = { id: 'm1', title: 'Main Object', mainView: 'overview' };   // the Overview's states (an unset view is the dashboard)
    const html = [];
    html.push(buildMainBodyHtml(obj));                                      // loading
    mainData.set('m1', { at: 1, _at: Date.now(), money: { unavailable: true }, agents: { unavailable: true }, plan: [],
      alerts: [], health: { unavailable: true }, security: { available: false } });
    html.push(buildMainBodyHtml(obj));
    mainData.set('m1', { at: 1, _at: Date.now(), plan: [], alerts: [{ level: 'over', text: 'Security check found 1 issue: SSH' }],
      money: { today: { cost: 1, tokens: 10 }, month: { cost: 30, tokens: 900 }, top_models: [] },
      agents: { full_auto: true, jobs: 1, jobs_on: 1, runs: [] }, health: { services: 1, services_up: 1, services_failed: [], devices: [] },
      security: { available: true, at: '2026-11-16T06:00:00Z', next: null, found: ['SSH allows passwords'], found_count: 1 } });
    html.push(buildMainBodyHtml(obj), mainReport(obj));
    console.log(JSON.stringify(html));
    """)
    loading, empty, full, report = out
    assert "Loading" in loading and 'name="doit" checked' in loading
    assert "No security check has run on this machine yet" in empty and "Not available on this machine" in empty
    assert "1 found" in full and "SSH allows passwords" in full and "Open Sekki" in full
    assert "1 · 2 working now" in full and "Sales brain" in full and "answering" in full
    assert "After costs and AI this month" in full and "-$" in full                    # $5 takings - $30 AI
    assert "Security check found 1 issue(s)." in report and "Takings today" in report
