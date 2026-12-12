"""Tests for All Agents in One (Bot HQ, MIT) canvas object, spawn menu categorization,
and wire-inferred delegation & object interaction across the canvas."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPOROOT = Path(__file__).resolve().parent.parent
JS = (REPOROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPOROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
BOTHQ_CSS = (REPOROOT / "static" / "vendor" / "all-agents-in-one" / "bothq.css").read_text(encoding="utf-8")
BOTHQ_SCOPED_CSS = (REPOROOT / "static" / "vendor" / "all-agents-in-one" / "bothq-scoped.css").read_text(encoding="utf-8")
BOTHQ_HTML = (REPOROOT / "static" / "bothq.html").read_text(encoding="utf-8")
BOTHQ_APP_JS = (REPOROOT / "static" / "bothq-app.js").read_text(encoding="utf-8")
ROUTES_PY = (REPOROOT / "api" / "routes.py").read_text(encoding="utf-8")
REPO = REPOROOT
AAIO_JS = REPO / "static" / "vendor" / "all-agents-in-one" / "all-agents-in-one.js"


def _extract(name):
    marker = "  function " + name + "("
    i = JS.index(marker)
    depth = 0
    for k in range(JS.index("{", i), len(JS)):
        if JS[k] == "{":
            depth += 1
        elif JS[k] == "}":
            depth -= 1
            if depth == 0:
                return JS[i:k + 1]
    raise AssertionError(name)


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)


def test_bot_hq_vendor_bundle_exports_phrases_time_colors_and_computer():
    check = subprocess.run(
        ["node", str(REPO / "scripts" / "gen_all_agents_in_one.mjs"), "--check"],
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert check.returncode == 0, check.stdout + check.stderr
    out = _node(f"""
    const lib = require({json.dumps(str(AAIO_JS))});
    console.log(JSON.stringify({{
      keys: Object.keys(lib),
      cyan: lib.palette('cyan').fill,
      green: lib.palette('green').fill,
      orderLen: lib.COLOR_ORDER.length,
      status: lib.activityStatus({{ isRunning: true, waiting: null, activity: {{ kind: 'coding', startedAt: Date.now() }} }}),
      dur: lib.duration(83000),
      compStatus: lib.computerStatusText({{ status: 'running', screens: [{{ botId: 'bot-manager', width: 1280, height: 800 }}] }}),
      screenSz: lib.screenSize({{ status: 'running', screens: [{{ botId: 'bot-manager', width: 1280, height: 800 }}] }}, 'bot-manager')
    }}));
    """)
    assert out["cyan"] == "#13B7A2"
    assert out["green"] == "#14C16F"
    assert out["orderLen"] >= 10
    assert out["dur"] == "1m 23s"
    assert out["status"]
    assert out["compStatus"] == "Awake"
    assert out["screenSz"] == {"width": 1280, "height": 800}


def test_all_agents_in_one_object_is_registered_and_renders_bot_hq_3pane_gui():
    assert "'all-agents-in-one': { name: 'All Agents in One · assimilated'" in JS
    assert "const AGENT_APP_ORDER = ['openmausbot', 'botkit', 'all-agents-in-one', 'coder'];" in JS
    assert "if (obj.appId === 'all-agents-in-one') return buildAllAgentsHtml(obj);" in JS
    assert "if (obj.appId === 'all-agents-in-one') { aaioRender(obj); return; }" in JS
    # Exact Bot HQ CSS lives in vendor/all-agents-in-one/bothq.css & bothq-scoped.css, not hand-rolled in assimilis-notes.css
    assert ".aaio-hq .sidebar {" not in CSS
    assert ".aaio-hq .app" in BOTHQ_SCOPED_CSS
    assert ".aaio-hq .sidebar" in BOTHQ_SCOPED_CSS
    assert ".aaio-hq .chat" in BOTHQ_SCOPED_CSS
    assert ".aaio-hq .details" in BOTHQ_SCOPED_CSS
    assert ".modal-root" in BOTHQ_CSS and ".cfg-nav" in BOTHQ_CSS

    esc = _extract("escHtml")
    js_str = _extract("jsStr")
    section = JS[JS.index("  const AAIO_PICKER_SHAPES = ["):JS.index("  // ---- Quantgent: Deriv trading desk")]
    app_report = _extract("appReport")
    out = _node(f"""
    global.window = {{ AllAgentsInOne: require({json.dumps(str(AAIO_JS))}) }};
    {esc}
    {js_str}
    let seq = 0;
    const uid = (p) => (p || 'id') + '-' + (++seq);
    const getPreferredModel = () => ({{ model: 'claude-3-7-sonnet', model_provider: 'openrouter' }});
    const getObject = () => null;
    const toast = () => {{}};
    const saveWorld = () => {{}};
    const propagateDownstreamFrom = () => {{}};
    const summarizeObjectForAi = (o) => o.title;
    const svgIcon = (n) => '<svg data-i="' + n + '"></svg>';
    const renderMarkdownSafe = (s) => '<p>' + escHtml(s) + '</p>';
    // The shared model list (DAOP2 step 3) lives outside this section.
    let sharedModels = {{ types: [], models: [] }};
    const loadSharedModels = () => Promise.resolve(sharedModels);
    const sharedPicker = (agent, kind, base) => Object.assign({{ list: [], typed: true, agent }}, base);
    const modelExtras = (label) => [{{ id: '', label }}, {{ id: 'auto', label: 'Auto' }}];
    const modelButtonHtml = (key) => '<button class="aw-model-btn" id="mp-' + key + '"></button>';
    const APP_SPECS = {{
      'all-agents-in-one': {{ name: 'All Agents in One · assimilated', tagline: 'Multi-agent team room (Bot HQ, MIT)' }},
      coder: {{ name: 'Coder', tagline: 'Coding agent (Claude Code, Codex or the Antigravity CLI)' }}
    }};
    const STATE_WORDS = {{ active: 'Working now', ok: 'Running', idle: 'Idle' }};
    const state = {{ objects: [{{ id: 'ai-1', type: 'ai', title: 'Security Reviewer', rolePrompt: 'Audit OWASP risks', sessionId: 's-sec' }}], wires: [] }};
    const getUpstreamObjects = (id) => id === 't1' ? [{{ id: 'n1', title: 'Spec Note', type: 'note' }}] : [];
    const getDownstreamObjects = (id) => id === 't1' ? [{{ id: 'oc1', title: 'Coder', type: 'app', appId: 'coder' }}] : [];
    {section}
    {app_report}
    const obj = {{ id: 't1', type: 'app', appId: 'all-agents-in-one', title: 'All Agents in One · assimilated' }};
    const team = aaioTeamState(obj);
    team.tasks.push({{
      id: 'task1', goal: 'Design & implement caching layer', status: 'done', mode: 'swarm',
      delegatedBy: 'AI Brain', startedAt: Date.now() - 5000, doneAt: Date.now(),
      roomLog: [{{ botId: 'bot-coder', from: 'Coder', role: 'Software Engineer', color: 'green', text: 'LRU cache code ready', ts: Date.now() }}],
      final: 'Use an LRU cache with 5m TTL and unit tests.'
    }});
    aaioAppendTranscript(obj, 'room-swarm', {{
      type: 'message', id: 'm-final', sender: 'bot', senderBotId: 'bot-manager', senderName: 'Manager', senderColor: 'cyan',
      text: 'Use an LRU cache with 5m TTL and unit tests.', taskId: 'task1', timestamp: Date.now()
    }});
    const html = buildAllAgentsHtml(obj);
    team.selectedBotId = 'bot-manager';
    const htmlWithBot = buildAllAgentsHtml(obj);
    team.selectedBotId = 'room-swarm';
    // Test VoiceCallBar & ComputerViewer & TasksView & CreateBotModal & BotSettingsModal
    const rt = aaioRt(obj);
    rt.voiceCall = {{ botId: 'room-swarm', state: 'listening', muted: false, transcript: 'Audit the caching layer' }};
    const htmlWithVoice = buildAllAgentsHtml(obj);
    rt.viewer = {{ botId: 'bot-manager', mode: 'control' }};
    const htmlWithViewer = buildAllAgentsHtml(obj);
    rt.viewer = null;
    rt.modal = 'create-bot';
    const htmlWithCreateModal = buildAllAgentsHtml(obj);
    rt.modal = 'bot-settings';
    const htmlWithBotSettings = buildAllAgentsHtml(obj);
    rt.modal = null;
    team.view = 'tasks';
    const htmlTasksView = buildAllAgentsHtml(obj);
    const syncedCount = aaioSyncCanvasAgents(obj, true);
    const reportTeam = appReport(obj);
    const reportCode = appReport({{ id: 'oc1', type: 'app', appId: 'coder', lastOutput: 'Fixed auth race condition in src/auth.js' }});
    console.log(JSON.stringify({{
      html, htmlWithBot, htmlWithVoice, htmlWithViewer, htmlWithCreateModal, htmlWithBotSettings, htmlTasksView,
      syncedCount, reportTeam, reportCode,
      bots: team.bots.map((b) => b.name)
    }}));
    """)
    assert "Manager" in out["bots"]
    assert "Swarm HQ" in out["bots"]
    assert "System Check" in out["bots"]
    assert "Correction" in out["bots"]
    assert "Coder" in out["bots"]
    assert "Researcher" in out["bots"]
    assert "Security Reviewer" in out["bots"] and out["syncedCount"] == 1
    assert 'class="aaio-hq"' in out["html"] and '<div class="app">' in out["html"]
    assert 'class="sidebar"' in out["html"]
    assert 'class="chat"' in out["html"]
    assert 'class="details"' in out["html"]
    assert 'class="details__identity"' in out["html"]
    assert 'class="screen screen--panel' in out["htmlWithBot"]
    assert 'class="mini-select mini-select--native' in out["html"]
    assert 'Full GUI' in out["html"] and 'bothq?obj=' in out["html"]
    assert "Hermes · profile" in out["html"]
    assert "▶ Wired (1)" in out["html"]
    assert "→ 1 wired" in out["html"]
    assert "Use an LRU cache with 5m TTL and unit tests." in out["html"]
    assert "aaioSendToCoder" in out["html"]
    assert 'class="vcall is-listening"' in out["htmlWithVoice"] and "Audit the caching layer" in out["htmlWithVoice"]
    assert 'class="viewer"' in out["htmlWithViewer"] and "Hand back" in out["htmlWithViewer"]
    assert 'class="modal-root"' in out["htmlWithCreateModal"]
    assert 'class="modal-scrim"' in out["htmlWithCreateModal"]
    assert 'class="modal create-modal"' in out["htmlWithCreateModal"]
    assert "modal-backdrop" not in out["htmlWithCreateModal"]
    assert 'class="cfg-nav"' in out["htmlWithBotSettings"]
    assert "bot-settings__nav" not in out["htmlWithBotSettings"]
    assert 'class="chat tasks-view"' in out["htmlTasksView"]
    assert "Team Final Output:" in out["reportTeam"] and "LRU cache with 5m TTL" in out["reportTeam"]
    assert "Fixed auth race condition" in out["reportCode"] and "src/auth.js" in out["reportCode"]


def test_standalone_bothq_gui_and_route():
    assert 'vendor/all-agents-in-one/bothq.css' in BOTHQ_HTML
    assert 'vendor/all-agents-in-one/all-agents-in-one.js' in BOTHQ_HTML
    assert 'bothq-app.js' in BOTHQ_HTML
    assert 'window.BotHQApp' in BOTHQ_APP_JS or 'root.BotHQApp = API;' in BOTHQ_APP_JS
    assert "BroadcastChannel('assimilis-aaio')" in BOTHQ_APP_JS
    assert '"/bothq"' in ROUTES_PY and "bothq.html" in ROUTES_PY
    assert 'aaioOpenFullGui' in JS and 'aaioApplyTeamState' in JS


def test_spawn_menu_groups_all_agents_and_teams_together_at_top():
    menu_start = JS.index("    openSpawnMenu(ev) {")
    menu_end = JS.index("    openWorldMenu(ev) {", menu_start)
    menu = JS[menu_start:menu_end]
    assert "Agents &amp; Agent Teams" in menu
    assert menu.index("Agents &amp; Agent Teams") < menu.index("Processing &amp; Compute Units")
    assert menu.index("Processing &amp; Compute Units") < menu.index("Tools of Assimilis")
    assert "AGENT_APP_ORDER.map" in menu
    assert "const toolAppOrder = APP_ORDER.filter((id) => !AGENT_APP_ORDER.includes(id));" in menu
    assert "toolAppOrder.map" in menu


def test_wire_topology_inference_and_delegation_prefer_wired_agents():
    topo = _extract("describeCanvasTopology")
    resolve = _extract("resolveDelegationTarget")
    wire_fn = _extract("wireDelegationIfNeeded")
    out = _node(f"""
    const APP_SPECS = {{
      coder: {{ name: 'Coder', tagline: 'Coding agent' }},
      'all-agents-in-one': {{ name: 'All Agents in One · assimilated', tagline: 'Multi-agent team' }}
    }};
    const state = {{
      objects: [
        {{ id: 'ai1', type: 'ai', title: 'Main Brain' }},
        {{ id: 'oc_free', type: 'app', appId: 'coder', title: 'Other Coder' }},
        {{ id: 'oc_wired', type: 'app', appId: 'coder', title: 'Wired Coder' }},
        {{ id: 'team1', type: 'app', appId: 'all-agents-in-one', title: 'All Agents in One' }},
        {{ id: 'n1', type: 'note', title: 'Requirements' }}
      ],
      wires: [
        {{ from: 'n1', to: 'ai1', fromPort: 'out', toPort: 'in' }},
        {{ from: 'ai1', to: 'oc_wired', fromPort: 'out', toPort: 'in' }}
      ]
    }};
    const getObject = (id) => state.objects.find((o) => o.id === id) || null;
    const isWireBidirectional = (w) => Boolean(w.bidirectional);
    const getUpstreamObjects = (id) => state.wires.filter((w) => w.to === id).map((w) => getObject(w.from)).filter(Boolean);
    const getDownstreamObjects = (id) => state.wires.filter((w) => w.from === id).map((w) => getObject(w.to)).filter(Boolean);
    const spawned = [];
    const spawnApp = (appId) => {{ const o = {{ id: 'spawn_' + appId, type: 'app', appId, title: APP_SPECS[appId].name }}; state.objects.push(o); spawned.push(o.id); return o; }};
    // Open Design was removed: design work goes to a Designer AI Brain (Hermes), spawned when none is on the canvas.
    const spawnDesignerBrain = () => {{ const o = {{ id: 'spawn_designer', type: 'ai', designer: true, title: 'Designer' }}; state.objects.push(o); spawned.push(o.id); return o; }};
    const connected = [];
    const connectObjects = (a, b, fp, tp, bi) => {{ state.wires.push({{ from: a, to: b, fromPort: fp, toPort: tp, bidirectional: bi }}); connected.push([a, b, bi]); }};
    const searchObjects = (q) => state.objects.filter((o) => o.title.toLowerCase().includes(String(q).toLowerCase())).map((o) => ({{ o }}));
    {topo}
    {resolve}
    {wire_fn}
    const ai = getObject('ai1');
    const summary = describeCanvasTopology(ai);
    const pickedCode = resolveDelegationTarget('opencode', null, ai);   // a retired agent's name finds the Coder
    const pickedTeam = resolveDelegationTarget('all-agents-in-one', null, ai);
    const pickedDesign = resolveDelegationTarget('opendesign', null, ai);   // a saved name finds the Designer
    const pickedDesignAgain = resolveDelegationTarget('designer', null, ai);
    wireDelegationIfNeeded(ai, pickedTeam, {{ wire: true }});
    wireDelegationIfNeeded(ai, pickedCode, {{ wire: true }});
    console.log(JSON.stringify({{
      summary,
      pickedCode: pickedCode.id,
      pickedTeam: pickedTeam.id,
      pickedDesign: pickedDesign.id,
      pickedDesignAgain: pickedDesignAgain.id,
      spawned,
      connected
    }}));
    """)
    assert out["pickedCode"] == "oc_wired"      # prefers the wired Coder over an unwired one
    assert out["pickedTeam"] == "team1"         # reuses existing All Agents in One
    assert out["pickedDesign"] == "spawn_designer"     # spawns a Designer brain when none exists
    assert out["pickedDesignAgain"] == "spawn_designer"  # and reuses it after that
    assert out["spawned"] == ["spawn_designer"]
    assert out["connected"] == [["ai1", "team1", True]]  # auto-wired team1, did not duplicate oc_wired wire
    assert "Wired Coder" in out["summary"]
    assert "app:coder" in out["summary"]
    assert "app:all-agents-in-one" in out["summary"]
    assert "wired downstream" in out["summary"]


def test_mutation_protocol_and_local_commands_support_agent_delegation():
    assert '"action":"delegate"' in JS
    assert '"action":"interact_object"' in JS
    assert "case 'delegate':" in JS
    assert "case 'interact_object':" in JS
    assert "const desc = applyCanvasMutation(mut, aiObj);" in JS
    assert "const delCode =" in JS and "const delTeam =" in JS
    # Since 2026-11-20 (0b4fb818) every app refreshes the same way, not only the three agents.
    assert "} else if (target.type === 'app') {\n        updateAppDom(target);" in JS
