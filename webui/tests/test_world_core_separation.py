"""Separate input, output, session, and explicit cross-channel read between Assimilis World and Assimilis Core."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
HTML = (STATIC / "notes.html").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")


def _run_vm(body: str):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    script = f"""
const fs = require('fs');
const vm = require('vm');
const jsCode = fs.readFileSync({json.dumps(str(STATIC / "assimilis-notes.js"))}, 'utf8');
const elements = new Map();
function makeEl(tag, id) {{
  const el = {{
    tagName: (tag || 'DIV').toUpperCase(), id: id || '', className: '',
    style: {{ setProperty: () => {{}} }}, dataset: {{}}, innerHTML: '', textContent: '', value: '',
    children: [], attributes: {{}}, hidden: false, scrollHeight: 40, scrollTop: 0, clientHeight: 200,
    setAttribute(k, v) {{ this.attributes[k] = String(v); }},
    getAttribute(k) {{ return this.attributes[k] ?? null; }},
    removeAttribute(k) {{ delete this.attributes[k]; }},
    getElementById(id2) {{ return elements.get(id2) || makeEl('div', id2); }},
    closest() {{ return null; }},
    focus() {{}}, blur() {{}},
    parentElement: {{ getBoundingClientRect() {{ return {{ left: 0, top: 0, width: 1200, height: 800 }}; }}, querySelector() {{ return null; }} }},
    classList: {{
      _set: new Set(['hidden']),
      add(...c) {{ c.forEach(x => this._set.add(x)); }},
      remove(...c) {{ c.forEach(x => this._set.delete(x)); }},
      toggle(c, force) {{
        if (force === undefined) {{
          if (this._set.has(c)) {{ this._set.delete(c); return false; }}
          this._set.add(c); return true;
        }}
        if (force) this._set.add(c); else this._set.delete(c);
        return !!force;
      }},
      contains(c) {{ return this._set.has(c); }}
    }},
    appendChild(child) {{ child.parentElement = this; this.children.push(child); return child; }},
    prepend(child) {{ return this.appendChild(child); }},
    remove() {{}},
    getBoundingClientRect() {{ return {{ left: 0, top: 0, width: 1200, height: 800 }}; }},
    addEventListener() {{}}, removeEventListener() {{}},
    querySelector() {{ return null; }}, querySelectorAll() {{ return []; }},
    getContext() {{
      return {{
        setTransform() {{}}, clearRect() {{}}, beginPath() {{}}, moveTo() {{}}, lineTo() {{}}, stroke() {{}},
        arc() {{}}, fill() {{}}, fillRect() {{}}, strokeRect() {{}}, roundRect() {{}}, fillText() {{}},
        measureText() {{ return {{ width: 40 }}; }}, drawImage() {{}},
        createLinearGradient() {{ return {{ addColorStop() {{}} }}; }},
        createRadialGradient() {{ return {{ addColorStop() {{}} }}; }},
        save() {{}}, restore() {{}}, translate() {{}}
      }};
    }}
  }};
  if (id) elements.set(id, el);
  return el;
}}
[
  'worldPlane','zoomLabel','worldViewport','sidebarTree','sidebarStats','worldSidebar','sidebarBackdrop',
  'worldNameInput','canvasMenuBtn','canvasMenuBtnLbl','sidebarCanvasesList','worldWiresSvg','worldInkSvg',
  'worldEmptyState','worldObjectsLayer','menuHost','modalHost','maximizedHost','cmdFiles','cmdInput',
  'cmdPanel','cmdLog','cmdSend','cmdHint','cmdReadCoreBtn','cmdConvTitle','cmdPin',
  'awCoreThread','awCoreMsgs','coreInput','coreSend','coreReadWorldBtn','coreMic','awCompInput'
].forEach(id => makeEl('div', id));

const storageMap = new Map();
const apiCalls = [];
let sessCounter = 0;
let streamCounter = 0;

const sandbox = {{
  window: null,
  __HERMES_CONFIG__: {{ csrfToken: 'test-csrf' }},
  URL: {{ createObjectURL: () => 'blob:mock', revokeObjectURL: () => {{}} }},
  document: {{
    readyState: 'complete',
    documentElement: {{ dataset: {{ theme: 'dark', skin: 'default' }}, style: {{ setProperty() {{}} }}, classList: {{ toggle() {{}} }} }},
    body: makeEl('body', 'body'),
    getElementById(id) {{ if (!elements.has(id)) makeEl('div', id); return elements.get(id); }},
    createElement(tag) {{ return makeEl(tag); }},
    createElementNS(ns, tag) {{ return makeEl(tag); }},
    querySelector() {{ return null; }},
    querySelectorAll() {{ return []; }},
    addEventListener() {{}}
  }},
  localStorage: {{
    getItem(k) {{ return storageMap.has(k) ? storageMap.get(k) : null; }},
    setItem(k, v) {{ storageMap.set(k, String(v)); }},
    removeItem(k) {{ storageMap.delete(k); }},
    clear() {{ storageMap.clear(); }}
  }},
  location: {{ pathname: '/static/notes.html', origin: 'https://elevedenbot.tech' }},
  requestAnimationFrame: () => 1,
  performance: {{ now: () => Date.now() }},
  setTimeout: (fn, delay) => {{ if (!delay || delay < 1000) fn(); return 1; }},
  clearTimeout: () => {{}}, setInterval: () => 1, clearInterval: () => {{}},
  EventSource: function(url) {{ return {{ url, addEventListener() {{}}, close() {{}} }}; }},
  fetch: async (url, opts) => {{
    let parsed = null;
    try {{ parsed = opts && opts.body ? JSON.parse(opts.body) : null; }} catch (_) {{}}
    apiCalls.push({{ url: String(url), method: (opts && opts.method) || 'GET', body: parsed }});
    const mk = (obj) => ({{ ok: true, status: 200, text: async () => JSON.stringify(obj), json: async () => obj }});
    if (String(url).endsWith('/api/session/new')) {{
      sessCounter += 1;
      return mk({{ session: {{ session_id: 'sess-' + sessCounter }} }});
    }}
    if (String(url).endsWith('/api/chat/start')) {{
      streamCounter += 1;
      return mk({{ stream_id: 'str-' + streamCounter }});
    }}
    return mk({{}});
  }},
  console
}};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {{}};
sandbox.window.removeEventListener = () => {{}};
sandbox.window.matchMedia = () => ({{ matches: true }});
sandbox.window.fetch = sandbox.fetch;
vm.createContext(sandbox);
vm.runInContext(jsCode, sandbox);
(async () => {{
  const AW = sandbox.window.AssimilisWorld;
  const doc = sandbox.document;
  {body}
}})().catch((err) => {{ console.error(err); process.exit(1); }});
"""
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr + "\nSTDOUT:\n" + out.stdout
    return json.loads(out.stdout)


def test_core_and_world_have_separate_ui_surfaces_and_read_toggles():
    assert 'id="cmdReadCoreBtn"' in HTML
    assert "AssimilisWorld.toggleCrossRead('world')" in HTML
    assert "body.core-on:not(.core-panel) .aw-command { display: none !important; }" in CSS
    assert ".core-compose {" in CSS
    for token in ('id="awCoreCompose"', 'id="coreInput"', 'id="coreSend"', 'id="coreMic"', 'id="coreReadWorldBtn"', 'id="coreNewBtn"'):
        assert token in JS


def test_world_and_core_use_separate_sessions_inputs_outputs_and_reduced_core_tokens():
    out = _run_vm("""
  // 1) World message creates a World conversation + sess-1, without creating or mutating Core
  await AW.submitCommand('Outline a weekly sales plan on the canvas');
  const worldConv = AW.getState().objects.find(o => o.isConversation && !o.isCore);
  const coreBefore = AW.coreConversation(false);
  const worldStarts = apiCalls.filter(c => c.url.endsWith('/api/chat/start'));

  // Simulate World reply completing
  worldConv.busy = false;
  worldConv.messages[worldConv.messages.length - 1].streaming = false;
  worldConv.messages[worldConv.messages.length - 1].content = 'Created your weekly sales plan outline.';

  // 2) Core message creates a separate Core conversation + sess-2 with lean prompt
  await AW.submitCoreCommand('What is the server load today?');
  const coreConv = AW.coreConversation(false);
  const coreStarts = apiCalls.filter(c => c.url.endsWith('/api/chat/start'));
  const worldStart = worldStarts[0];
  const coreStart = coreStarts[1];

  // Clear Core busy flag and send from Companion (#awCompInput) -> must reuse coreConv (sess-2)
  coreConv.busy = false;
  coreConv.messages[coreConv.messages.length - 1].streaming = false;
  coreConv.messages[coreConv.messages.length - 1].content = 'Server load is 12% across 4 CPUs.';
  doc.getElementById('awCompInput').value = 'Check memory stores';
  AW.companionAsk();
  await new Promise(r => setTimeout(r, 20));
  const afterCompStarts = apiCalls.filter(c => c.url.endsWith('/api/chat/start'));

  console.log(JSON.stringify({
    coreBefore: !!coreBefore,
    worldId: worldConv.id,
    coreId: coreConv.id,
    worldSess: worldConv.sessionId,
    coreSess: coreConv.sessionId,
    startCountAfterWorld: worldStarts.length,
    startCountAfterCore: coreStarts.length,
    startCountAfterComp: afterCompStarts.length,
    worldPromptLen: worldStart.body.message.length,
    corePromptLen: coreStart.body.message.length,
    worldHasPlaybook: worldStart.body.message.includes('Canvas objects (id | type | title)'),
    coreHasPlaybook: coreStart.body.message.includes('Canvas objects (id | type | title)'),
    coreHasCoreNote: coreStart.body.message.includes('[Assimilis Core — Direct HUD & Voice Session]'),
    compSess: afterCompStarts[2].body.session_id,
    worldMsgCount: worldConv.messages.length,
    coreMsgCount: coreConv.messages.length,
    worldHasCrossLeak: worldStart.body.message.includes('[Cross-Channel Read'),
    coreHasCrossLeak: coreStart.body.message.includes('[Cross-Channel Read')
  }));
""")
    assert out["coreBefore"] is False
    assert out["worldId"] != out["coreId"]
    assert out["worldSess"] != out["coreSess"]
    assert out["startCountAfterWorld"] == 1
    assert out["startCountAfterCore"] == 2
    assert out["startCountAfterComp"] == 3
    assert out["compSess"] == out["coreSess"]
    assert out["worldMsgCount"] == 2
    assert out["coreMsgCount"] == 4
    assert out["worldHasPlaybook"] is True
    assert out["coreHasPlaybook"] is False
    assert out["coreHasCoreNote"] is True
    # Core prompt skips the ~8.5 KB World canvas/builder playbook and 80-object dump
    assert out["corePromptLen"] < out["worldPromptLen"] / 4
    assert out["worldHasCrossLeak"] is False
    assert out["coreHasCrossLeak"] is False


def test_explicit_cross_channel_read_and_false_positive_protection():
    out = _run_vm("""
  // False-positive checks: normal uses of "world" or "core" must NOT cross-read
  const negatives = [
    AW.wantsCrossChannelRead('world', 'hello world, summarize this document'),
    AW.wantsCrossChannelRead('world', 'explain CPU core temperature spikes'),
    AW.wantsCrossChannelRead('world', 'teach me core principles of accounting'),
    AW.wantsCrossChannelRead('core', 'summarize the world economy news today'),
    AW.wantsCrossChannelRead('core', 'what is the largest country in the world?'),
  ];

  // Positive phrase detection
  const posWorldToCore = AW.wantsCrossChannelRead('world', 'read what Assimilis Core just replied');
  const posWorldToCore2 = AW.wantsCrossChannelRead('world', "check the core's input draft");
  const posCoreToWorld = AW.wantsCrossChannelRead('core', 'read Assimilis World last output');
  const posCoreToWorld2 = AW.wantsCrossChannelRead('core', 'check what I typed in the prompt bar');

  // Seed both channels + unsent drafts
  await AW.submitCommand('Build a CRM pipeline object');
  const worldConv = AW.getState().objects.find(o => o.isConversation && !o.isCore);
  worldConv.busy = false;
  worldConv.messages[worldConv.messages.length - 1].streaming = false;
  worldConv.messages[worldConv.messages.length - 1].content = 'CRM pipeline spawned on canvas.';

  await AW.submitCoreCommand('Any alerts right now?');
  const coreConv = AW.coreConversation(false);
  coreConv.busy = false;
  coreConv.messages[coreConv.messages.length - 1].streaming = false;
  coreConv.messages[coreConv.messages.length - 1].content = 'All 3 background workers are healthy.';

  doc.getElementById('coreInput').value = 'unsent core draft about latency';

  // One-shot button toggle in World -> reads Core once, then resets
  const toggledWorld = AW.toggleCrossRead('world');
  await AW.submitCommand('Summarize the status here');
  const worldCrossStart = apiCalls.filter(c => c.url.endsWith('/api/chat/start')).pop();

  worldConv.busy = false;
  worldConv.messages[worldConv.messages.length - 1].streaming = false;
  await AW.submitCommand('Normal World follow up message');
  const worldNormalStart = apiCalls.filter(c => c.url.endsWith('/api/chat/start')).pop();

  // Explicit text request in Core -> reads World's draft + messages
  doc.getElementById('cmdInput').value = 'unsent world draft about invoices';
  await AW.submitCoreCommand("Read Assimilis World's input and output and compare");
  const coreCrossStart = apiCalls.filter(c => c.url.endsWith('/api/chat/start')).pop();

  console.log(JSON.stringify({
    negatives,
    posWorldToCore,
    posWorldToCore2,
    posCoreToWorld,
    posCoreToWorld2,
    toggledWorld,
    btnAfterSend: doc.getElementById('cmdReadCoreBtn').classList.contains('on'),
    worldCrossHasCoreSnap: worldCrossStart.body.message.includes('[Cross-Channel Read — Assimilis Core'),
    worldCrossHasCoreDraft: worldCrossStart.body.message.includes('unsent core draft about latency'),
    worldCrossHasCoreReply: worldCrossStart.body.message.includes('All 3 background workers are healthy.'),
    worldNormalHasCross: worldNormalStart.body.message.includes('[Cross-Channel Read'),
    coreCrossHasWorldSnap: coreCrossStart.body.message.includes('[Cross-Channel Read — Assimilis World'),
    coreCrossHasWorldDraft: coreCrossStart.body.message.includes('unsent world draft about invoices'),
    coreCrossHasWorldReply: coreCrossStart.body.message.includes('CRM pipeline spawned on canvas.')
  }));
""")
    assert out["negatives"] == [None, None, None, None, None]
    assert out["posWorldToCore"] == "core"
    assert out["posWorldToCore2"] == "core"
    assert out["posCoreToWorld"] == "world"
    assert out["posCoreToWorld2"] == "world"
    assert out["toggledWorld"] is True
    assert out["btnAfterSend"] is False
    assert out["worldCrossHasCoreSnap"] is True
    assert out["worldCrossHasCoreDraft"] is True
    assert out["worldCrossHasCoreReply"] is True
    assert out["worldNormalHasCross"] is False
    assert out["coreCrossHasWorldSnap"] is True
    assert out["coreCrossHasWorldDraft"] is True
    assert out["coreCrossHasWorldReply"] is True
