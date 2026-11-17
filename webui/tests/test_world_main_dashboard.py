"""DAOP 8.7 and 6.5: the Main Object's Agents view, for people who come from ordinary agent apps, and spend per agent.

The Agents view lists Assimilis (pinned) and every AI brain on the canvas with a live status, shows the chosen agent's
chat with a box to message it, and its engine, spend and inputs beside it. Spend per agent comes from the usage
ledger, which records each turn's chat session (tests/test_usage_ledger.py). The layout and status wording follow
all-agents-in-one (MIT), so its licence and a NOTICE row ship with it."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
ROOT = REPO.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
SECTION = JS[JS.index("const mainData = new Map()"):JS.index("function hqReport()")]
ESC = JS[JS.index("  function escHtml(s) {"):JS.index("  // A value inside a quoted string in an inline handler")]
JSSTR = JS[JS.index("  function jsStr(v) {"):JS.index("      .replace(/\\u2029/g, '\\\\u2029'));\n  }") + len("      .replace(/\\u2029/g, '\\\\u2029'));\n  }")]


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


HARNESS = ESC + JSSTR + """
const svgIcon = (n) => '<svg data-i="' + n + '"></svg>', typeIcon = (t) => '<svg data-t="' + t + '"></svg>';
const recordsSummary = () => [], recordsTemplate = () => null, hqReport = () => '';
const RECIPES = [{ id: 'crm', name: 'CRM', description: 'x' }]; let businessCtx = null;
const localStorage = { getItem: () => null };
const assimilisApi = () => new Promise(() => {}), refreshObjectBody = () => {}, renderChatDiagrams = () => {};
const formatModelName = (m) => String(m || '').replace('claude-', 'Claude ');
const getUpstreamObjects = (id) => id === 'b1' ? [{ id: 'n1', title: 'Price list', type: 'note' }] : [];
const aiLogHtml = (o) => '<div class="ai-log-of">' + escHtml(o.id) + ':' + (o.messages || []).length + '</div>';
global.setTimeout = () => 0;
const evil = '"><img src=x onerror=alert(1)>\\')-alert(2)-(\\'';
const state = { objects: [
  { id: 'c1', type: 'ai', isConversation: true, title: 'Conversation 1', sessionId: 'sess_conv',
    messages: [{ role: 'user', content: 'hello', ts: 5 }, { role: 'assistant', content: 'Hi there', ts: 6 }] },
  { id: 'b1', type: 'ai', title: 'Sales brain', busy: true, sessionId: 'sess_b1', modelLabel: 'claude-opus-5-5',
    messages: [{ role: 'user', content: 'find leads', ts: 30 }, { role: 'assistant', content: '', streaming: true, ts: 31 }] },
  { id: 'b2', type: 'ai', title: evil, sessionId: 'sess_b2', pendingApproval: { id: 'x' },
    messages: [{ role: 'user', content: 'post it', ts: 20 }, { role: 'assistant', content: 'Ready', tools: [1, 2, 3], ts: 21 }] },
  { id: 'b3', type: 'ai', title: 'Quiet brain', messages: [] },
  { id: 'm1', type: 'main', title: 'Main', mainView: 'agents' }] };
const getObject = (id) => state.objects.find((o) => o.id === id) || null;
const rootState = () => state;
const activeConversation = () => getObject('c1');
"""

SNAPSHOT = """
mainData.set('m1', { at: 1, _at: Date.now(), plan: [], alerts: [], agents: { unavailable: true }, health: { unavailable: true },
  security: { available: false },
  money: { today: { cost: 1, tokens: 10 }, month: { cost: 9, tokens: 900 }, top_models: [], agents: [
    { kind: 'session', id: 'sess_b1', source: 'chat', model: 'claude-opus-5-5', tokens: 5000, cost: 2.5, calls: 4, today_tokens: 1200, today_cost: 0.6 },
    { kind: 'session', id: 'sess_gone', source: 'chat', model: 'm', tokens: 700, cost: 0.1, calls: 2, today_tokens: 0, today_cost: 0 },
    { kind: 'session', id: 'sess_gone2', source: 'chat', model: 'm', tokens: 300, cost: 0.2, calls: 1, today_tokens: 0, today_cost: 0 },
    { kind: 'source', id: 'chat', source: 'chat', model: 'm', tokens: 2000, cost: 0, calls: 9, today_tokens: 0, today_cost: 0 },
    { kind: 'agent', id: 'Desk helper', source: 'desktop', model: 'local', tokens: 60, cost: 0, calls: 1, today_tokens: 60, today_cost: 0 },
    { kind: 'session', id: 'sess_conv', source: 'chat', model: 'm', tokens: 400, cost: 0.04, calls: 2, today_tokens: 400, today_cost: 0.04 }] } });
"""


def test_agents_view_lists_every_agent_with_its_live_status():
    out = _node(HARNESS + SECTION + SNAPSHOT + """
    const m = getObject('m1');
    const list = mainDashListHtml(m);
    console.log(JSON.stringify({ list, order: [...list.matchAll(/mainPick\\('m1','([^']*)'\\)/g)].map((x) => x[1]),
      body: buildMainBodyHtml(m) }));
    """)
    assert out["order"][:4] == ["assimilis", "b1", "b2", "b3"]               # Assimilis pinned, then the latest first
    list_ = out["list"]
    assert "Working</small>" in list_ and "Needs you</small>" in list_ and "Idle</small>" in list_
    assert "Waiting for you: approve or decline" in list_ and "Working…" in list_ and "No messages yet" in list_
    assert "Hi there" in list_                                               # Assimilis' last line
    assert "New agent" in list_ and "Hire a business agent" in list_
    body = out["body"]
    assert 'class="mdash"' in body and 'id="mdash-log-m1"' in body and 'class="ai-log-of">c1:2' in body
    assert "Do it for me" in body and 'aria-pressed="true"' in body             # the pinned agent keeps "Do it for me"
    assert '<form class="main-chat"' not in body and "main-grid" not in body     # the Agents view replaces the cards


def test_a_brain_shows_its_engine_spend_and_inputs():
    out = _node(HARNESS + SECTION + SNAPSHOT + """
    const m = getObject('m1');
    m.mainAgent = 'b1'; const b1 = mainDashSideHtml(m, mainData.get('m1')); const b1body = buildMainBodyHtml(m);
    m.mainAgent = 'b2'; const b2 = mainDashSideHtml(m, mainData.get('m1'));
    m.mainAgent = 'b3'; const b3 = mainDashSideHtml(m, mainData.get('m1'));
    m.mainAgent = 'gone'; const gone = mainDashAgent(m).id;
    console.log(JSON.stringify({ b1, b1body, b2, b3, gone }));
    """)
    assert "Claude opus-5-5" in out["b1"] and "1k · $0.60" in out["b1"] and "5k · $2.50" in out["b1"] and ">4<" in out["b1"]
    assert "Price list" in out["b1"] and "Show on canvas" in out["b1"]
    assert 'class="ai-log-of">b1:2' in out["b1body"] and "Do it for me" not in out["b1body"]
    assert "3 steps" in out["b2"] and "Needs you" in out["b2"]
    assert "0 · $0.00" in out["b2"]                                            # a session with no spend this month yet
    assert "Shows after its first reply" in out["b3"] and "Nothing wired in" in out["b3"]
    assert out["gone"] == "assimilis"                                         # a deleted brain falls back to Assimilis


def test_spend_by_agent_names_each_session_from_the_canvas():
    out = _node(HARNESS + SECTION + SNAPSHOT + """
    const m = getObject('m1'); m.mainView = 'overview';
    console.log(JSON.stringify({ rows: mainSpendRows(mainData.get('m1')).map((r) => [r.name, r.tokens, r.agentId || null]),
      card: mainSpendCardHtml(m, mainData.get('m1')), body: buildMainBodyHtml(m),
      none: mainSpendCardHtml(m, { at: 1, money: { agents: [] } }), off: mainSpendCardHtml(m, { at: 1, money: { unavailable: true } }) }));
    """)
    assert out["rows"] == [["Sales brain", 5000, "b1"], ["Chats from before agent tracking", 2000, None],
                           ["Chats on other canvases or closed", 1000, None], ["Assimilis · Conversation 1", 400, "assimilis"],
                           ["Desk helper · Desktop", 60, None]]
    assert "AssimilisWorld.mainPick('m1','b1')" in out["card"] and "<th scope=\"col\">This month</th>" in out["card"]
    assert "Spend by agent this month" in out["body"] and '<form class="main-chat"' in out["body"]
    assert "No AI use recorded this month yet" in out["none"] and "Not available on this machine" in out["off"]


def test_agent_names_cannot_inject_markup_or_break_a_handler():
    out = _node(HARNESS + SECTION + SNAPSHOT + """
    const m = getObject('m1'); m.mainAgent = 'b2';
    console.log(JSON.stringify(buildMainBodyHtml(m) + mainDashListHtml(m)));
    """)
    assert "<img src=x" not in out and "&lt;img src=x onerror=alert(1)&gt;" in out
    assert "')-alert(2)-('" not in out


def test_sending_goes_to_the_chosen_agent():
    out = _node(HARNESS + SECTION + SNAPSHOT + """
    const sent = [];
    const submitCommand = (q, opts) => sent.push(['assimilis', q, opts.doItForMe]);
    const sendAiBrainMessage = (id, q) => sent.push([id, q]);
    const send = (form, objId) => {
      const o = getObject(objId); if (!o || !form || !form.q) return;
      const q = String(form.q.value || '').trim(); if (!q) return;
      form.q.value = '';
      const a = mainDashAgent(o);
      if (a.pinned) submitCommand(q, { doItForMe: Boolean(form.doit ? form.doit.checked : mainDoIt()) });
      else sendAiBrainMessage(a.id, q);
    };
    const m = getObject('m1');
    send({ q: { value: ' build a shop ' }, doit: { checked: false } }, 'm1');
    m.mainAgent = 'b1'; const f = { q: { value: 'more leads' } }; send(f, 'm1'); send({ q: { value: '   ' } }, 'm1');
    console.log(JSON.stringify({ sent, cleared: f.q.value }));
    """)
    assert out["sent"] == [["assimilis", "build a shop", False], ["b1", "more leads"]] and out["cleared"] == ""
    api = JS[JS.index("    mainDashSend(form, objId) {"):JS.index("    mainAsk(form) {")]
    assert "submitCommand(q, { doItForMe: Boolean(form.doit ? form.doit.checked : mainDoIt()) });" in api
    assert "else sendAiBrainMessage(a.id, q);" in api                          # the test's copy matches the real one


def test_live_updates_redraw_only_the_three_panes():
    touch = JS[JS.index("  function mainDashTouch(force) {"):JS.index("  function mainReport(obj) {")]
    assert "}, 250);" in touch and "refreshObjectBody" not in touch            # the message box is never redrawn
    assert "if (side && !side.contains(document.activeElement))" in touch      # nor the agent page while typing
    for pane in ("mdash-list-", "mdash-log-", "mdash-side-"):
        assert f"document.getElementById('{pane}' + m.id)" in touch
    upd = JS[JS.index("  function updateAiBrainDom(aiObj) {"):JS.index("    const logEl = document.getElementById('ai-log-' + aiObj.id);")]
    assert "mainDashTouch();" in upd


def test_every_dashboard_class_is_styled_and_motion_respects_reduced_motion():
    import re
    used = set(re.findall(r"\bmdash-[a-z-]+", SECTION)) - {"mdash-list-", "mdash-log-", "mdash-side-"}
    missing = sorted(c for c in used if "." + c not in CSS)
    assert not missing, missing
    assert "@container (max-width: 760px)" in CSS and ".main-shell { container-type: inline-size; }" in CSS
    assert "@media (prefers-reduced-motion: reduce) { .mdash-dot.working { animation: none; }" in CSS


def test_all_agents_in_one_notice_is_kept():
    lic = (REPO / "static" / "third_party" / "ALL-AGENTS-IN-ONE-LICENSE").read_text(encoding="utf-8")
    assert lic.startswith("MIT License") and "Copyright (c) 2026 Nick Vasilescu" in lic
    assert "The above copyright notice and this permission notice shall be included" in lic
    assert "third_party/ALL-AGENTS-IN-ONE-LICENSE" in (ROOT / "NOTICE.md").read_text(encoding="utf-8")
    assert "webui/static/third_party/ALL-AGENTS-IN-ONE-LICENSE" in SECTION and "none of its artwork or look is used" in SECTION
