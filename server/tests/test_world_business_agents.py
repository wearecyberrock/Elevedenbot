"""DAOP phase 4, slice 1: business agents with a soul, a playbook, skills, KPIs and guardrails.

The agents live in static/assimilis-business-agents.json, written for Assimilis (no third-party text). Hiring one adds
an AI brain with the agent's prompt, wired to the records it works from. Guardrails come right after who the agent is,
so the 1500-character cut never drops them. Agents that handle money, outside people or drafts run with a narrow
toolset; the money agents' canvas changes are never applied. The Money agent's reports are read-only.

The data file is checked in Python; the prompt, KPIs, money figures and the body run in node with stubs."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
AGENTS = json.loads((STATIC / "assimilis-business-agents.json").read_text(encoding="utf-8"))
KITS = json.loads((STATIC / "assimilis-business-kits.json").read_text(encoding="utf-8"))
SECTION = JS[JS.index("// ---- Business agents (DAOP phase 4)"):JS.index("// ---- Easy Setup (DAOP phase 3)")]
SUMMARY = JS[JS.index("  function recordsSummary(tpl, rows) {"):JS.index("  function recordsCell(f, v) {")]
STUBS = """
const escHtml = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsStr = (x) => escHtml(x);   // quoted handler values; the real one: test_world_handler_strings.py
const svgIcon = () => '', refreshObjectBody = () => {}, loadBizKits = () => Promise.resolve(), saveWorld = () => {};
const fmtMoney = (n) => (Number(n) || 0).toFixed(2);
function mainUsd(v) { const n = Number(v) || 0, a = Math.abs(n); return (n < 0 ? '-$' : '$') + (a >= 100 ? Math.round(a) : a.toFixed(2)); }
const mainWhen = () => 'Mon 9:00';
const MAIN_STALE_MS = 60000, mainData = new Map();
const calls = { api: [], spawn: [], wires: [], sent: [], audit: [] };
const bizAudit = (e, t) => calls.audit.push(e + ':' + t);
const assimilisApi = (p, b) => { calls.api.push(p); return Promise.resolve({ at: 1, money: { today: { cost: 1.5 }, month: { cost: 20 }, level: 'ok' } }); };
const state = { objects: [] };
const TYPE_META = { ai: { w: 440, h: 460 } };
const findFreeSpot = (x, y) => ({ x, y });
const getObject = (id) => state.objects.find((o) => o.id === id);
const connectObjects = (a, b) => calls.wires.push([a, b]);
const renderWires = () => {}, flyToObject = () => Promise.resolve(), toast = (m) => calls.sent.push('toast:' + m);
let sendAiBrainMessage = (id, text) => calls.sent.push([id, text]);
const uid = (p) => p + '-' + (nextId++);
let nextId = 1;
const AssimilisWorld = { spawnObject: (type, x, y, extra) => { const o = Object.assign({ id: 'o' + (nextId++), type, x: x || 0, y: y || 0 }, extra);
  state.objects.push(o); calls.spawn.push([type, x, y]); return o; } };
const mainBizMoney = () => ({ today: 0, month: 120, costs: 30, sources: 1 });
"""


def run_node(script, agents=AGENTS):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    load = (f"let bizKits = {json.dumps({'templates': KITS['templates']})};\n" + SUMMARY + SECTION +
            f"\nbizAgents = {json.dumps(agents)};\n")
    out = subprocess.run(["node", "-e", STUBS + load + script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_agents_file_is_complete_and_points_at_real_records():
    ids = [a["id"] for a in AGENTS["agents"]]
    assert ids == ["sales", "marketing", "accountant", "it", "soc", "hr", "support", "projects", "research", "money"]
    templates = KITS["templates"]
    for a in AGENTS["agents"]:
        assert re.fullmatch(r"[a-z]+", a["id"]), a["id"]                  # safe inside onclick
        for key in ("name", "title", "soul"):
            assert a[key].strip(), (a["id"], key)
        assert a["playbook"] and a["kpis"] and a["guardrails"], a["id"]
        assert all(s in AGENTS["skills"] for s in a["skills"]), a["id"]
        assert all(g in AGENTS["guardrails"] for g in a["guardrails"]), a["id"]
        assert all(t in templates for t in a["inputs"]), a["id"]
        for k in a["kpis"] + a.get("report_figures", []):
            if "template" in k:                                             # the same figure the records object shows
                assert k["summary"] in [s["label"] for s in templates[k["template"]]["summary"]], (a["id"], k)
            elif "world" in k:
                assert k["world"] in ("ai_spend_today", "ai_spend_month", "takings_month", "costs_month",
                                      "security_findings", "services_failed", "brains_working"), (a["id"], k)


def test_guardrails_follow_the_owner_rules():
    by = {a["id"]: a for a in AGENTS["agents"]}
    g = AGENTS["guardrails"]
    contact = g["outside_contact"]["text"]                                  # JOBS_FIRST job 7
    assert "contact the business first" in contact and "AI assistant" in contact
    assert all(w in contact for w in ("hire", "rate", "start date"))
    money = g["money_read_only"]["text"]
    assert "read-only" in money and all(w in money for w in ("move money", "send anything", "commit", "owner's yes"))
    for agent in ("sales", "support", "hr"):                                # anyone who may talk to outside people
        assert "outside_contact" in by[agent]["guardrails"], agent
    for agent in ("money", "accountant"):
        assert "money_read_only" in by[agent]["guardrails"], agent
    assert "drafts_only" in by["marketing"]["guardrails"]
    assert AGENTS["read_only_for"] == ["money_read_only"]
    assert set(AGENTS["narrow_for"]) == {"money_read_only", "outside_contact", "drafts_only"}
    narrow = AGENTS["narrow_toolsets"]                                      # nothing that acts outside the chat
    assert not set(narrow) & {"terminal", "file", "code_execution", "cronjob", "webhook", "browser", "delegation"}
    assert by["money"]["reports"] == ["day", "week"]
    text = json.dumps(AGENTS).lower()                                       # nothing personal or private in the file
    for word in ("cashflow", "payroll", "salary", "password", "api key", "token\":"):
        assert word not in text, word


def test_every_prompt_keeps_its_rules_inside_the_cut():
    out = run_node("""
    const res = bizAgents.agents.map((a) => ({ id: a.id, p: agentPrompt(a), flags: agentFlags(a) }));
    console.log(JSON.stringify(res));
    """)
    by = {r["id"]: r for r in out}
    for r in out:
        a = next(x for x in AGENTS["agents"] if x["id"] == r["id"])
        assert len(r["p"]) <= 1500, r["id"]
        assert r["p"].startswith(f"You are the {a['name']} for this business")
        for g in a["guardrails"]:
            assert AGENTS["guardrails"][g]["text"] in r["p"], (r["id"], g)
        assert "You are measured on: " + a["kpis"][0]["label"] in r["p"], r["id"]
    assert by["money"]["flags"] == {"narrow": True, "readOnly": True}
    assert by["sales"]["flags"] == {"narrow": True, "readOnly": False}
    assert by["it"]["flags"] == {"narrow": False, "readOnly": False}


def test_kpis_come_from_the_records_and_the_main_object():
    out = run_node("""
    state.objects.push({ id: 'r1', type: 'records', template: 'leads', rows: [{ stage: 'New', value: 100 }, { stage: 'Won', value: 40 }] },
      { id: 'r2', type: 'records', template: 'leads', rows: [{ stage: 'Qualified', value: 50 }] },
      { id: 'b1', type: 'ai', busy: true });
    const snap = { money: { today: { cost: 1.5 }, month: { cost: 20 }, level: 'over' }, health: { services_failed: ['x.service'] },
      security: { available: true, found_count: 2 } };
    const k = (id, s) => agentKpis(bizAgents.agents.find((a) => a.id === id), state.objects, s, mainBizMoney());
    console.log(JSON.stringify({ sales: k('sales', snap), money: k('money', snap), it: k('it', snap), soc: k('soc', snap),
      socNone: k('soc', null), hr: k('hr', null) }));
    """)
    sales = {x["label"]: x for x in out["sales"]}
    assert sales["Pipeline"]["text"] == "150.00" and sales["Won"]["text"] == "40.00"   # both leads objects counted
    assert sales["Takings"] == {"label": "Takings", "text": "no records yet", "none": True}
    money = {x["label"]: x for x in out["money"]}
    assert money["Takings this month"]["text"] == "$120" and money["Costs this month"]["text"] == "$30.00"
    assert money["AI this month"] == {"label": "AI this month", "text": "$20.00", "bad": True}
    assert {x["label"]: x["text"] for x in out["it"]} == {"Services stopped": "1", "Brains working": "1"}
    assert out["soc"][0]["bad"] and out["socNone"][0]["none"]
    assert all(x.get("goal") for x in out["hr"])


def test_hiring_adds_one_wired_brain_per_agent():
    out = run_node("""
    state.objects.push({ id: 'crew', type: 'crew', x: 100, y: 50, w: 640 },
      { id: 's1', type: 'records', template: 'sales', rows: [] }, { id: 'e1', type: 'records', template: 'expenses', rows: [] },
      { id: 'l1', type: 'records', template: 'jobs', rows: [] }, { id: 'm1', type: 'main' });
    (async () => {
      const b = await hireAgent('money', { near: 'crew' });
      const again = await hireAgent('money', { near: 'crew' });
      const sales = await hireAgent('sales');
      const it = await hireAgent('it');
      const none = await hireAgent('nobody');
      console.log(JSON.stringify({ b, same: again.id === b.id, sales, it, none, calls,
        words: ['the accountant', 'security agent', 'Customer Support', 'a money agent', 'cashier'].map((w) => (agentForWords(w) || {}).id || null) }));
    })();
    """)
    b = out["b"]
    assert b["type"] == "ai" and b["title"] == "Money agent" and b["agentId"] == "money" and b["readOnly"] is True
    assert b["toolsets"] == AGENTS["narrow_toolsets"] and b["rolePrompt"].startswith("You are the Money agent")
    assert out["same"] and [s[0] for s in out["calls"]["spawn"]] == ["ai", "ai", "ai"]     # hiring twice adds no copy
    assert out["calls"]["spawn"][0][1:] == [800, 50]                                        # beside the agents object
    assert ["s1", b["id"]] in out["calls"]["wires"] and ["e1", b["id"]] in out["calls"]["wires"]
    assert ["m1", b["id"]] in out["calls"]["wires"] and ["l1", b["id"]] not in out["calls"]["wires"]
    assert out["sales"]["readOnly"] is False and out["sales"]["toolsets"] == AGENTS["narrow_toolsets"]
    assert out["it"]["toolsets"] is None and out["none"] is None
    assert out["calls"]["audit"] == ["hire:Money agent", "hire:Salesperson", "hire:IT"]       # in the activity log, once each
    assert out["words"] == ["accountant", "soc", "support", "money", None]


def test_the_money_report_is_read_only_and_shows_its_figures():
    out = run_node("""
    const now = new Date(2026, 10, 16, 12).getTime();
    state.objects.push({ id: 'crew', type: 'crew', x: 0, y: 0 },
      { id: 's1', type: 'records', template: 'sales', rows: [{ date: '2026-11-16', status: 'Paid', total: 50 },
        { date: '2026-11-12', status: 'paid', total: 25 }, { date: '2026-11-01', status: 'paid', total: 999 }, { date: '2026-11-16', status: 'unpaid', total: 7 }] },
      { id: 'e1', type: 'records', template: 'expenses', rows: [{ date: '2026-11-15', amount: 10 }] },
      { id: 'q1', type: 'records', template: 'quotes', rows: [{ status: 'Sent', total: 300 }] });
    const money = bizAgents.agents.find((a) => a.id === 'money');
    const snap = { money: { today: { cost: 1.5 }, month: { cost: 20 } } };
    const day = moneyReportFigures(money, 'day', state.objects, snap, mainBizMoney(), now);
    const week = moneyReportFigures(money, 'week', state.objects, snap, mainBizMoney(), now);
    (async () => {
      await crewMoneyReport('crew', 'week');
      console.log(JSON.stringify({ day, week, prompt: moneyReportPrompt('week', week), empty: moneyReportPrompt('day', []),
        sent: calls.sent, audit: calls.audit, last: getObject('crew').lastReport, html: buildCrewBodyHtml(getObject('crew')) }));
    })();
    """)
    day, week = dict(out["day"]), dict(out["week"])
    assert day["Takings, today"] == "$50.00 (1 paid)" and week["Takings, last 7 days"] == "$75.00 (2 paid)"
    assert week["Costs, last 7 days"] == "$10.00" and week["AI spend this month"] == "$20.00"
    assert week["Quotes waiting"] == "300.00" and "Pipeline" not in week                  # no leads records: left out
    p = out["prompt"]
    assert "weekly money report" in p and "read-only" in p and "do not send, pay, book or promise anything" in p
    assert "- Takings, last 7 days: $75.00 (2 paid)" in p and "expected value" in p and "how sure you are" in p
    assert "No business records on this canvas yet" in out["empty"]
    brain_id, text = out["sent"][0]
    assert text.startswith("Write the weekly money report") and out["last"]["period"] == "week"
    assert out["audit"] == ["hire:Money agent", "report.week:Money agent"]
    html = out["html"]
    assert html.count('class="crew-card') == 10 and "Open</button>" in html and "Hire</button>" in html
    assert "Read-only on money" in html and "Inbound only, says it is an AI" in html
    assert "AssimilisWorld.crewMoneyReport('crew','day')" in html and "Last weekly money report" in html


def test_a_role_that_cannot_add_brains_hires_nothing():
    out = run_node("""
    AssimilisWorld.spawnObject = () => { throw new Error('Your role does not allow adding AI Brain objects'); };
    (async () => { console.log(JSON.stringify({ b: await hireAgent('sales'), audit: calls.audit, wires: calls.wires })); })();
    """)
    assert out == {"b": None, "audit": [], "wires": []}


def test_read_only_agents_never_change_the_canvas_and_get_their_toolset():
    loop = JS[JS.index("  function processAiStreamMutations(aiObj, assistantMsg) {"):]
    loop = loop[:loop.index("pushHistorySnapshot('AI Mutation")]
    assert "if (aiObj.readOnly) { appliedList.push(`Not applied: the ${aiObj.title} reports and drafts only`); continue; }" in loop
    send = JS[JS.index("  async function sendAiBrainMessage(objId, rawText, opts) {"):JS.index("const fullOutgoingPrompt")]
    assert "const mutationInstructions = (aiObj.readOnly || teamTurns.has(aiObj.id)) ? READ_ONLY_NOTE" in send      # not told how to change it
    assert "if (aiObj.readOnly || form === 'companion') {\n      aiObj._doItForMe = false;" in send   # the companion too, since
    sess = JS[JS.index("  async function ensureAiBrainSession(aiObj) {"):JS.index("  async function sendAiBrainMessage(")]
    assert "payload.enabled_toolsets = aiObj.toolsets.slice(0, 20)" in sess


def test_business_agents_is_an_object_you_can_add_type_and_hire_from():
    assert "crew:        { icon: '💼', label: 'Business agents'," in JS and "crew: 'user'," in JS
    assert "case 'crew':        return buildCrewBodyHtml(obj);" in JS and "case 'crew': { return crewReport(obj); }" in JS
    assert "AssimilisWorld.spawnObject('crew')" in JS
    assert "[/^(business agents|my agents|agent team|ai team|ai staff|crew)$/, 'crew']" in JS
    assert "['people', 'hq', 'comms', 'main', 'crew'].includes(kind[1])" in JS
    local = JS[JS.index("  function runLocalCommand(text) {"):JS.index("    const kitM = /^(?:set ?up|start")]
    assert "/^hire\\s+(.{2,60})$/i" in local and "hireAgent(agent.id)" in local and "To add a staff position, open People." in local
    for name in ("hireAgent(agentId, nearId)", "crewMoneyReport(id, period)", "crewRefresh(id)"):
        assert "    " + name + " {" in JS, name
    for cls in ("crew-list", "crew-card", "crew-kpis", "crew-kpi", "crew-guard", "crew-state"):
        assert "." + cls in CSS, cls
