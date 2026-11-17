"""B1: the canvas is the chat. Plain commands act without a model call;
everything else goes to a conversation (an AI Brain object) that sees a
compact index of the canvas."""
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")


def block(start, end="\n  }\n"):
    i = JS.index(start)
    return JS[i:JS.index(end, i)]


def test_prompt_bar_is_on_the_page():
    for el in ('id="worldCommand"', 'id="cmdInput"', 'id="cmdPanel"', 'id="cmdLog"', 'id="cmdSend"'):
        assert el in HTML
    assert "AssimilisWorld.commandSendOrStop()" in HTML


def test_local_commands_run_before_any_model_call():
    submit = block("async function submitCommand(raw")
    assert submit.index("runLocalCommand(text)") < submit.index("sendAiBrainMessage(")
    local = block("function runLocalCommand(text)")
    for verb in ("open", "go to", "new", "show everything"):
        assert verb in local
    assert "replace(/^\\/+\\s*/, '')" in local      # "/open x" works too
    assert "return null;   // let the agent work it out" in local


def test_conversations_reuse_the_ai_brain_pipeline_and_see_the_canvas():
    assert "sendAiBrainMessage(conv.id, text, { attachments" in JS
    send = block("async function sendAiBrainMessage(objId, rawText, opts)", "const fullOutgoingPrompt")
    assert "if (aiObj.isConversation)" in send and "Canvas objects (id | type | title)" in send
    assert '"action":"spawn"' in JS and '"action":"focus"' in JS


def test_one_message_renderer_for_objects_and_the_panel():
    assert "function aiLogHtml(aiObj, compact)" in JS
    assert JS.count("aiLogHtml(") >= 3   # definition, AI Brain object, prompt panel


def test_send_button_stops_a_running_answer():
    send_or_stop = block("    commandSendOrStop() {", "\n    },")
    assert "stopAiBrainStream(conv.id)" in send_or_stop


def test_typing_during_an_answer_steers_and_empty_send_stops():
    send_or_stop = block("    commandSendOrStop() {", "\n    },")
    assert "conv.busy && !text.trim()" in send_or_stop and "stopAiBrainStream(conv.id)" in send_or_stop
    submit = block("async function submitCommand(raw")
    assert "steerConversation(conv0, text)" in submit
    assert "'/api/chat/steer'" in block("async function steerConversation(conv, text)")


def test_attachments_upload_then_ride_on_the_message():
    up = block("async function uploadStagedFiles(sessionId)")
    assert "'api/upload'" in up and "X-Hermes-CSRF-Token" in up
    assert "startBody.attachments = attachments" in JS


def test_conversations_stay_off_the_canvas_unless_pinned():
    assert "(obj.isConversation && !obj.pinned ? ' conv-unpinned' : '')" in JS
    css = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
    assert ".obj.conv-unpinned:not(.maximized) { display: none !important; }" in css


def test_fresh_start_hides_and_indexes_but_deletes_nothing():
    fresh = block("async function confirmFreshStart()")
    assert "archived: true" in fresh and "createCanvas('Assimilis')" in fresh
    assert "store: 'history-chats'" in fresh and "assimilis-history-cutoff" in fresh
    for word in ("deleteCanvas", "removeItem", "op: 'forget'", "/api/session/delete"):
        assert word not in fresh
    # The past-chats list (showPastChats draws it, loadPastChats fills it) still offers the hidden chats.
    past = block("async function showPastChats(includeArchived)") + block("async function loadPastChats(query)")
    assert "include_archived" in past and "from before the fresh start" in past


def test_pasting_images_into_world_chat_stages_previews_and_uploads():
    import subprocess
    assert 'onpaste="AssimilisWorld.commandPaste(event)"' in HTML
    assert "onpaste=\"AssimilisWorld.onAiPaste('${jsStr(obj.id)}', event)\"" in JS
    script = f"""
const fs = require('fs');
const vm = require('vm');
const jsCode = fs.readFileSync({repr(str(REPO / "static" / "assimilis-notes.js"))}, 'utf8');
const elements = new Map();
function makeEl(tag, id) {{
  const el = {{
    tagName: (tag || 'DIV').toUpperCase(), id: id || '', className: '',
    style: {{ setProperty: () => {{}} }}, dataset: {{}}, innerHTML: '', textContent: '', value: '',
    children: [], attributes: {{}}, hidden: false,
    setAttribute(k, v) {{ this.attributes[k] = String(v); }},
    getAttribute(k) {{ return this.attributes[k] ?? null; }},
    removeAttribute(k) {{ delete this.attributes[k]; }},
    getElementById(id2) {{ return makeEl('g', id2); }},
    closest() {{ return null; }},
    focus() {{}},
    parentElement: {{ getBoundingClientRect() {{ return {{ left: 0, top: 0, width: 1200, height: 800 }}; }}, querySelector() {{ return null; }} }},
    classList: {{ _set: new Set(['hidden']), add(...c) {{ c.forEach(x => this._set.add(x)); }}, remove(...c) {{ c.forEach(x => this._set.delete(x)); }}, toggle(c, force) {{ if (force === undefined) {{ if (this._set.has(c)) {{ this._set.delete(c); return false; }} this._set.add(c); return true; }} if (force) this._set.add(c); else this._set.delete(c); return !!force; }}, contains(c) {{ return this._set.has(c); }} }},
    appendChild(child) {{ child.parentElement = this; this.children.push(child); return child; }},
    prepend(child) {{ return this.appendChild(child); }},
    remove() {{}},
    getBoundingClientRect() {{ return {{ left: 0, top: 0, width: 1200, height: 800 }}; }},
    addEventListener() {{}}, removeEventListener() {{}}, querySelector() {{ return null; }}, querySelectorAll() {{ return []; }},
    getContext() {{ return {{ setTransform() {{}}, clearRect() {{}}, beginPath() {{}}, moveTo() {{}}, lineTo() {{}}, stroke() {{}}, arc() {{}}, fill() {{}}, fillRect() {{}}, strokeRect() {{}}, roundRect() {{}}, fillText() {{}}, measureText() {{ return {{ width: 40 }}; }}, drawImage() {{}}, createLinearGradient() {{ return {{ addColorStop() {{}} }}; }}, createRadialGradient() {{ return {{ addColorStop() {{}} }}; }}, save() {{}}, restore() {{}}, translate() {{}} }}; }}
  }};
  if (id) elements.set(id, el);
  return el;
}}
['worldPlane','zoomLabel','worldViewport','sidebarTree','sidebarStats','worldSidebar','sidebarBackdrop','worldNameInput','canvasMenuBtn','canvasMenuBtnLbl','sidebarCanvasesList','worldWiresSvg','worldInkSvg','worldEmptyState','worldObjectsLayer','menuHost','modalHost','maximizedHost','cmdFiles','cmdInput','cmdPanel','cmdLog','cmdSend','cmdHint'].forEach(id => makeEl('div', id));
const storageMap = new Map();
const calls = [];
class FakeFile {{
  constructor(parts, name, opts) {{ this.parts = parts; this.name = name; this.type = (opts && opts.type) || ''; this.size = 4; }}
}}
class FakeFormData {{
  constructor() {{ this.entries = []; }}
  append(k, v, n) {{ this.entries.push([k, v, n]); }}
}}
const revoked = [];
const sandbox = {{
  window: null,
  __HERMES_CONFIG__: {{ csrfToken: 'test-csrf' }},
  File: FakeFile,
  FormData: FakeFormData,
  URL: {{ createObjectURL: (f) => 'blob:mock/' + f.name, revokeObjectURL: (u) => revoked.push(u) }},
  document: {{ readyState: 'complete', documentElement: {{ dataset: {{ theme: 'dark', skin: 'default' }}, style: {{ setProperty() {{}} }}, classList: {{ toggle() {{}} }} }}, body: makeEl('body', 'body'), getElementById(id) {{ if (!elements.has(id)) makeEl('div', id); return elements.get(id); }}, createElement(tag) {{ return makeEl(tag); }}, createElementNS(ns, tag) {{ return makeEl(tag); }}, querySelector() {{ return null; }}, querySelectorAll() {{ return []; }}, addEventListener() {{}} }},
  localStorage: {{ getItem(k) {{ return storageMap.has(k) ? storageMap.get(k) : null; }}, setItem(k, v) {{ storageMap.set(k, String(v)); }}, removeItem(k) {{ storageMap.delete(k); }}, clear() {{ storageMap.clear(); }} }},
  location: {{ pathname: '/static/notes.html', origin: 'https://elevedenbot.tech' }},
  requestAnimationFrame: () => 1,
  performance: {{ now: () => Date.now() }},
  setTimeout: (fn, delay) => {{ if (!delay || delay < 1000) fn(); return 1; }},
  clearTimeout: () => {{}}, setInterval: () => 1, clearInterval: () => {{}},
  EventSource: function() {{ return {{ addEventListener() {{}}, close() {{}} }}; }},
  fetch: async (url, opts) => {{
    calls.push({{ url, body: opts && opts.body }});
    const mk = (obj) => ({{ ok: true, status: 200, text: async () => JSON.stringify(obj), json: async () => obj }});
    if (url.endsWith('/api/session/new')) return mk({{ session: {{ session_id: 'sess-1' }} }});
    if (url.endsWith('/api/upload')) return mk({{ filename: 'pasted-1.png', path: '/tmp/pasted-1.png', mime: 'image/png', size: 4, is_image: true }});
    if (url.endsWith('/api/chat/start')) return mk({{ stream_id: 'str-1' }});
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
  let prevented = false;
  const img1 = new FakeFile(['x'], 'image.png', {{ type: 'image/png' }});
  const ok = AW.commandPaste({{
    clipboardData: {{ items: [{{ kind: 'file', getAsFile: () => img1 }}], getData: () => '' }},
    preventDefault() {{ prevented = true; }}
  }});
  if (!ok || !prevented) throw new Error('expected image paste to stage and prevent default');
  // Text-only paste must leave clipboard intact
  let textPrevented = false;
  const okText = AW.commandPaste({{
    clipboardData: {{ items: [{{ kind: 'string', getAsFile: () => null }}], getData: () => 'hello' }},
    preventDefault() {{ textPrevented = true; }}
  }});
  if (okText || textPrevented) throw new Error('text paste should not be intercepted');
  const box = elements.get('cmdFiles');
  if (!box.innerHTML.includes('cmd-file-thumb') || !box.innerHTML.includes('cmd-file img') || !box.innerHTML.includes('pasted-image-')) {{
    throw new Error('missing staged image preview card: ' + box.innerHTML);
  }}
  AW.previewImageUrl('blob:mock/test.png', 'test.png');
  const modal = elements.get('modalHost');
  if (!modal.innerHTML.includes('aw-img-preview') || !modal.innerHTML.includes('blob:mock/test.png')) {{
    throw new Error('missing preview modal: ' + modal.innerHTML);
  }}
  AW.commandSendOrStop();
  for (let i = 0; i < 60; i++) await Promise.resolve();
  const up = calls.find(c => c.url.endsWith('/api/upload'));
  const start = calls.find(c => c.url.endsWith('/api/chat/start'));
  if (!up || !start) throw new Error('expected upload and chat/start calls: ' + JSON.stringify(calls.map(c => c.url)));
  const startBody = JSON.parse(start.body);
  if (!startBody.attachments || !startBody.attachments[0] || !startBody.attachments[0].is_image) {{
    throw new Error('missing image attachment on /api/chat/start: ' + start.body);
  }}
  const log = elements.get('cmdLog');
  if (!log.innerHTML.includes('ai-msg-img') || !log.innerHTML.includes('/api/file/raw?session_id=sess-1&amp;path=pasted-1.png')) {{
    throw new Error('missing sent chat image preview: ' + log.innerHTML);
  }}
  if (!revoked.length) throw new Error('expected object URL cleanup on upload');
  console.log('PASTE_IMAGE_OK');
}})().catch(e => {{ console.error(e); process.exit(1); }});
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False)
    assert res.returncode == 0, f"STDOUT: {res.stdout}\nSTDERR: {res.stderr}"
    assert "PASTE_IMAGE_OK" in res.stdout
