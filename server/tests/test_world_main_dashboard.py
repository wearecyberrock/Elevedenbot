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
    used = set(re.findall(r"\bmdash-[a-z-]+", SECTION)) - {"mdash-list-", "mdash-log-", "mdash-side-", "mdash-rows-"}
    missing = sorted(c for c in used if "." + c not in CSS)
    assert not missing, missing
    assert "@container (max-width: 760px)" in CSS and ".main-shell { container-type: inline-size; }" in CSS
    assert "@media (prefers-reduced-motion: reduce) { .mdash-dot.working { animation: none; }" in CSS


def test_all_agents_in_one_notice_is_kept():
    lic = (REPO / "static" / "third_party" / "ALL-AGENTS-IN-ONE-LICENSE").read_text(encoding="utf-8")
    assert lic.startswith("MIT License") and "Copyright (c) 2026 Nick Vasilescu" in lic
    assert "The above copyright notice and this permission notice shall be included" in lic
    assert "third_party/ALL-AGENTS-IN-ONE-LICENSE" in (ROOT / "NOTICE.md").read_text(encoding="utf-8")
    assert "server/static/third_party/ALL-AGENTS-IN-ONE-LICENSE" in SECTION and "none of its artwork or look is used" in SECTION


# ---- all-agents-in-one's own code in the dashboard, and the dashboard as the Main Object's first view (2026-11-17)
AAIO = Path(__file__).resolve().parents[2] / "components" / "all-agents-in-one"
AAIO_JS = Path(__file__).resolve().parents[1] / "static" / "vendor" / "all-agents-in-one" / "all-agents-in-one.js"


def test_the_status_words_come_from_bot_hqs_own_code():
    out = _node(HARNESS + "global.window = { AllAgentsInOne: require(" + json.dumps(str(AAIO_JS)) + ") };" + SECTION + SNAPSHOT + """
    const b1 = getObject('b1'), step = (name, done) => ({ id: 't', name, done: !!done, startedAt: 1 });
    const says = (tools) => { b1.messages[1].tools = tools; return [mainAgentStatus(b1).word, mainAgentPreview(b1)]; };
    console.log(JSON.stringify({
      thinking: says([]), searching: says([step('web_search')]), commands: says([step('web_search', true), step('terminal')]),
      writing: says([step('write_file')]), other: says([step('some_new_tool')]), done: says([step('web_search', true)]),
      needs: [mainAgentStatus(getObject('b2')).word, mainAgentPreview(getObject('b2'))],
      idle: mainAgentStatus(getObject('b3')).word, key: mainAgentStatus(b1).key,
      list: mainDashListHtml(getObject('m1')) }));
    """)
    assert out["thinking"][0] == "Thinking" and out["thinking"][1].rstrip("…") in ("Thinking it through", "Mulling it over", "Putting it together")
    assert out["searching"] == ["Searching", "Digging around…"]
    assert out["commands"] == ["Running commands", "Running a few commands…"]            # the step still running, not the finished one
    assert out["writing"] == ["Writing", "Jotting it down…"]
    assert out["other"][0] == "Working" and out["done"][0] == "Thinking"                  # an unknown step, and none running
    assert out["needs"] == ["Needs you", "Waiting for you: approve or decline"]
    assert out["idle"] == "Idle" and out["key"] == "working"
    assert "Thinking" in out["list"] or "Working" in out["list"]


def test_a_main_object_starts_on_the_dashboard_with_assimiliss_functions_beside_its_chat():
    out = _node(HARNESS + SECTION + """
    mainData.set('m1', { at: 1, _at: Date.now(), plan: [{ name: 'Morning report', at: 1794900000 }],
      alerts: [{ level: 'over', text: 'Security check found 1 issue: SSH' }],
      money: { today: { cost: 1.5, tokens: 1200 }, month: { cost: 30, tokens: 900000 }, top_models: [], agents: [] },
      agents: { full_auto: true, jobs: 2, jobs_on: 1, runs: [] },
      health: { services: 3, services_up: 3, services_failed: [], devices: [{ name: 'Laptop', online: true }] },
      security: { available: true, at: '2026-11-16T06:00:00Z', next: null, found: ['SSH allows passwords'], found_count: 1 } });
    const m = getObject('m1'); delete m.mainView;
    const defaultBody = buildMainBodyHtml(m);
    const defaultView = m.mainView;
    m.mainView = 'agents';
    const body = buildMainBodyHtml(m);
    const side = mainDashSideHtml(m, mainData.get('m1'));
    m.mainAgent = 'b1'; buildMainBodyHtml(m); const brain = mainDashSideHtml(m, mainData.get('m1'));
    console.log(JSON.stringify({ defaultView, defaultBody, view: m.mainView, body, side, brain, sw: mainViewSwitchHtml(m) }));
    """)
    # One Command Office only: it lives in the Delegation Hub. The Main Object opens on its Overview and links there.
    assert out["defaultView"] == "overview" and 'class="main-grid' not in out["body"] and "main-grid" in out["defaultBody"]
    assert "moffice" not in out["defaultBody"]
    assert out["sw"].index("Overview") < out["sw"].index("Dashboard") < out["sw"].index("Deck") < out["sw"].index("Command Office")
    assert "mainOpen('delegation')" in out["sw"]
    assert 'class="mdash' in out["body"] and "Security check found 1 issue: SSH" in out["body"]     # alerts above it
    side = out["side"]
    for heading in ("Money", "Agents and jobs", "Security", "Today's plan", "Connections", "Start from a template"):
        assert f"<h5>{heading}</h5>" in side, heading
    assert "$1.50" in side and "Full Auto" in side and ">On<" in side          # spend from the ledger, Full Auto's state
    assert "1 found" in side and "SSH allows passwords" in side and "Morning report" in side
    assert "3 of 3 running" in side and "Laptop" in side and "buildRecipe('crm')" in side
    assert "<h5>Money</h5>" not in out["brain"]                                # a brain's panel is about that brain


def test_bot_hqs_code_is_copied_in_recorded_and_loaded():
    src = json.loads((AAIO / "SOURCE.json").read_text(encoding="utf-8"))
    assert src["commit"] == "decf9a215cddd8792a5f20f4a11a87d4dffa6d15" and src["licence"].startswith("MIT")
    assert (AAIO / "LICENSE").read_text(encoding="utf-8").startswith("MIT License")
    assert (AAIO / "THIRD_PARTY_NOTICES.md").exists() and (AAIO / "web" / "src" / "lib" / "phrases.ts").exists()
    assert (AAIO / "server" / "src" / "engine.ts").exists() and (AAIO / "web" / "src" / "components" / "Sidebar.tsx").exists()
    # The artwork its own notices keep out of the MIT licence is not here, and no .env file or big recording.
    for left_out in ("assets", "web/artwork", "web/public", "web/src/avatar/shapes.gen.ts", ".env.example", "tests/ask-weather.wav"):
        assert not (AAIO / left_out).exists(), left_out
    check = subprocess.run(["node", str(Path(__file__).resolve().parents[1] / "scripts" / "gen_all_agents_in_one.mjs"), "--check"],
                           capture_output=True, text=True)
    assert check.returncode == 0, check.stdout                                  # the World's copy is made from the original
    made = AAIO_JS.read_text(encoding="utf-8")
    assert "Copyright (c) 2026 Nick Vasilescu" in made and src["commit"] in made
    static = Path(__file__).resolve().parents[1] / "static"
    notes = (static / "notes.html").read_text(encoding="utf-8")
    assert notes.index("vendor/all-agents-in-one/all-agents-in-one.js") < notes.index('src="assimilis-notes.js')
    assert "vendor/all-agents-in-one/all-agents-in-one.js" in (static / "service_worker.js").read_text(encoding="utf-8")
    assert "vendor/all-agents-in-one/all-agents-in-one.js" in (static / "sw.js").read_text(encoding="utf-8")
    notice = (Path(__file__).resolve().parents[2] / "NOTICE.md").read_text(encoding="utf-8")
    assert "components/all-agents-in-one/" in notice


# ---- The rest of Bot HQ's interface in the dashboard: its thinking block, search and task list, and a Full Auto switch
WITH_AAIO = HARNESS + "global.window = { AllAgentsInOne: require(" + json.dumps(str(AAIO_JS)) + ") };" + SECTION + SNAPSHOT


def test_the_thinking_block_says_what_the_agent_is_doing_and_for_how_long():
    out = _node(WITH_AAIO + """
    const m = getObject('m1'), b1 = getObject('b1'), now = Date.now();
    m.mainAgent = 'b1';
    b1.messages[1].ts = now - 83000;
    b1.messages[1].tools = [{ id: 't1', name: 'web_search', done: true, startedAt: now - 80000 }, { id: 't2', name: 'terminal', done: false, startedAt: now - 5000 }];
    const working = mainThinkHtml(m);
    m.mainAgent = 'b2'; const waiting = mainThinkHtml(m);
    m.mainAgent = 'b3'; const idle = mainThinkHtml(m);
    console.log(JSON.stringify({ working, waiting, idle, layout: mainDashHtml(getObject('m1'), mainData.get('m1')) }));
    """)
    w = out["working"]
    assert "<b>Sales brain</b><i>Running commands</i>" in w and "Running a few commands" in w      # Bot HQ's own words
    assert "Working for 1m 23s · 2 steps" in w                                                     # and its timer text
    assert 'class="mdash-think waiting"' in out["waiting"] and "<i>Needs you</i>" in out["waiting"]
    assert "Waiting for you: approve or decline" in out["waiting"]
    assert out["idle"] == ""                                                                       # nothing while idle
    assert 'id="mdash-think-m1"' in out["layout"]
    tick = JS[JS.index("function mainThinkTick()"):JS.index("// Bot HQ's task list")]
    assert "!document.hidden" in tick and "if (live) mainThinkTimer = setTimeout(run, 1000);" in tick   # it stops when nothing is working, or the page is hidden


def test_search_finds_agents_by_name_and_by_what_was_said():
    out = _node(WITH_AAIO + """
    const m = getObject('m1');
    const order = (q) => { mainDashQ.set('m1', q); return [...mainDashRowsHtml(m).matchAll(/mainPick\\('m1','([^']*)'\\)/g)].map((x) => x[1]); };
    const first = (q) => { mainDashQ.set('m1', q); const f = mainSearchHits(m); return f.assimilis ? 'assimilis' : f.brains[0] && f.brains[0].id; };
    mainDashQ.set('m1', 'zzz-nothing'); const none = mainDashRowsHtml(m);
    mainDashQ.set('m1', '<img src=x>'); const markup = mainDashRowsHtml(m);
    console.log(JSON.stringify({ all: order(''), name: order('SALES'), chat: order('find leads'), assimilis: order('hi there'), none,
      evil: markup, first: first('quiet'), box: (mainDashQ.set('m1', 'sal'), mainDashListHtml(m)) }));
    """)
    assert out["all"][:4] == ["assimilis", "b1", "b2", "b3"]
    assert out["name"] == ["b1"] and out["chat"] == ["b1"]                    # by name without case, and by its chat
    assert out["assimilis"] == ["assimilis"] and out["first"] == "b3"
    assert "No agents match “zzz-nothing”" in out["none"]
    assert "<img" not in out["evil"] and "&lt;img" in out["evil"]
    assert 'value="sal"' in out["box"] and 'placeholder="Search agents and chats"' in out["box"] and 'id="mdash-rows-m1"' in out["box"]
    touch = JS[JS.index("function mainDashTouch(force)"):JS.index("// ---- The command deck")]
    assert "classList.contains('mdash-q')" in touch                           # typing in the box is never redrawn


def test_an_agents_requests_are_its_tasks_in_bot_hqs_order_and_words():
    out = _node(WITH_AAIO + """
    const now = Date.now(), m = getObject('m1');
    const o = { id: 'x', type: 'ai', busy: true, messages: [
      { role: 'user', content: 'Price the autumn menu', ts: now - 3 * 3600e3 },
      { role: 'assistant', content: 'Done', tools: [1, 2], ts: now - 3 * 3600e3 + 60e3 },
      { role: 'user', content: 'Find three   suppliers', ts: now - 90e3 },
      { role: 'assistant', content: '', streaming: true, tools: [1], ts: now - 30e3 }] };
    const tasks = mainAgentTasks(o);
    const waiting = mainAgentTasks(Object.assign({}, o, { busy: false, pendingApproval: { id: 'a' } }));
    m.dashTasks = undefined; const open = mainTasksHtml(m, o);
    m.dashTasks = 'done'; const done = mainTasksHtml(m, o);
    m.dashTasks = 'all'; const all = mainTasksHtml(m, o);
    const none = mainTasksHtml(m, { messages: [] });
    console.log(JSON.stringify({ tasks: tasks.map((t) => [t.title, t.state, t.note, mainTaskWhen(t)]), waiting: waiting[0].state + '|' + mainTaskWhen(waiting[0]), open, done, all, none }));
    """)
    assert out["tasks"] == [["Find three suppliers", "working", "1 step", "Updated just now"],
                            ["Price the autumn menu", "done", "2 steps", "Completed 2h ago"]]
    assert out["waiting"] == "needs_input|Asked just now"
    assert ">In progress 1<" in out["open"] and "Find three suppliers" in out["open"] and "Price the autumn menu" not in out["open"]
    assert "Working on it" in out["open"] and "Price the autumn menu" in out["done"] and ">Done<" in out["done"]
    assert out["all"].index("Find three suppliers") < out["all"].index("Price the autumn menu")
    assert "Nothing finished yet" in out["none"] or "Nothing in progress" in out["none"]


def test_full_auto_can_be_switched_from_the_dashboard():
    out = _node(HARNESS + SECTION + """
    const snap = (on) => mainData.set('m1', { at: 1, _at: Date.now(), plan: [], alerts: [], money: { unavailable: true },
      agents: { full_auto: on, jobs: 0, jobs_on: 0, runs: [] }, health: { unavailable: true }, security: { available: false } });
    const m = getObject('m1'); m.mainAgent = 'assimilis';
    snap(false); buildMainBodyHtml(m); const off = mainDashSideHtml(m, mainData.get('m1'));
    snap(true); buildMainBodyHtml(m); const on = mainDashSideHtml(m, mainData.get('m1'));
    console.log(JSON.stringify({ off, on }));
    """)
    assert "mainFullAuto('m1',true)" in out["off"] and "Turn Full Auto on" in out["off"]
    assert "mainFullAuto('m1',false)" in out["on"] and "Turn Full Auto off" in out["on"] and 'aria-pressed="true"' in out["on"]
    api = JS[JS.index("async mainFullAuto(objId, on) {"):JS.index("async mainFullAuto(objId, on) {") + 300]
    assert "await AssimilisWorld.setFullAuto(!!on);" in api                   # the same switch as Settings, which asks first
    assert "confirm('Turn on Full Auto?" in JS
