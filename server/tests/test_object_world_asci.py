"""Tests for ASCI (Agent Simulated Compiler & Interpreter) in Assimilis Object World."""

import json
import subprocess
from pathlib import Path
import os

# The harness reads the World from this checkout (it used to need the server's /opt/assimilis path).
NODE_ENV = {**os.environ, 'ASSIMILIS_NOTES_JS': str(Path(__file__).resolve().parent.parent / 'static' / 'assimilis-notes.js')}

REPO = Path(__file__).parent.parent
NOTES_HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
NOTES_JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
NOTES_CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")


def test_asci_registered_in_html_js_css():
    assert 'id="quickAsciBtn"' in NOTES_HTML
    assert "AssimilisWorld.spawnObject('asci')" in NOTES_HTML
    assert "ASCI (Learn: AI explains & simulates code)" in NOTES_JS
    assert "ASCI_LANGUAGES" in NOTES_JS
    assert "runAsciCompiler" in NOTES_JS
    assert "highlightCodeWithGuides" in NOTES_JS
    assert "buildLineNumbersHtml" in NOTES_JS
    assert "formatAsciOutputHtml" in NOTES_JS
    assert ".asci-status" in NOTES_CSS
    assert ".asci-subbar" in NOTES_CSS
    assert ".asci-foot" in NOTES_CSS
    assert ".asci-editor-shell" in NOTES_CSS
    assert ".asci-gutter" in NOTES_CSS
    assert ".asci-line-num" in NOTES_CSS
    assert ".asci-indent-guide" in NOTES_CSS
    assert ".hl-kw" in NOTES_CSS
    assert ".hl-bracket" in NOTES_CSS
    assert ".asci-expl-box" in NOTES_CSS


def test_asci_runtime_ai_compiler_and_multi_language_piping():
    """Execute assimilis-notes.js in a headless DOM harness and verify AI streaming compilation + multi-language support."""
    script = r"""
const fs = require('fs');
const vm = require('vm');

const jsCode = fs.readFileSync(process.env.ASSIMILIS_NOTES_JS, 'utf8');

const elements = new Map();
function makeEl(tag, id) {
  const el = {
    tagName: (tag || 'DIV').toUpperCase(),
    id: id || '',
    className: '',
    style: { setProperty: () => {} },
    dataset: {},
    innerHTML: '',
    textContent: '',
    setAttribute(k, v) { (this._attrs = this._attrs || {})[k] = String(v); },
    getAttribute(k) { return (this._attrs && k in this._attrs) ? this._attrs[k] : null; },
    removeAttribute(k) { if (this._attrs) delete this._attrs[k]; },
    value: '',
    children: [],
    parentElement: {
      getBoundingClientRect() { return { left: 0, top: 0, width: 460, height: 320 }; },
      querySelector() { return null; }
    },
    classList: {
      _set: new Set(),
      add(...c) { c.forEach(x => this._set.add(x)); },
      remove(...c) { c.forEach(x => this._set.delete(x)); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) { this._set.delete(c); return false; }
          this._set.add(c); return true;
        }
        if (force) this._set.add(c); else this._set.delete(c);
        return !!force;
      },
      contains(c) { return this._set.has(c); }
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      if (child.id) elements.set(child.id, child);
      return child;
    },
    remove() {
      if (this.id) elements.delete(this.id);
    },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 700, bottom: 40 }; },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getContext() {
      // Every 2D drawing call the World makes is accepted: unknown methods are no-ops.
      return new Proxy({
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        stroke() {}, arc() {}, fill() {}, measureText: () => ({ width: 0 })
      }, { get: (t, k) => (k in t ? t[k] : () => {}) });
    }
  };
  if (id) elements.set(id, el);
  // Standard DOM methods the World calls that this fake does not model: harmless empty answers.
  const domDefaults = {
    getElementById(id) { this._kids = this._kids || {}; return this._kids[id] || (this._kids[id] = makeEl('g', id)); }, querySelector: () => null, querySelectorAll: () => [], getElementsByClassName: () => [],
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, setPointerCapture() {}, releasePointerCapture() {},
    focus() {}, blur() {}, click() {}, scrollIntoView() {}, scrollTo() {}, remove() {}, closest: () => null, contains: () => false,
    insertBefore(c) { return c; }, replaceChildren() {}, append() {}, prepend() {}, getContext: () => null, animate: () => ({ cancel() {}, finished: Promise.resolve() }),
    cloneNode() { return makeEl(this.tagName); }, hasAttribute() { return false; }, toggleAttribute() {}, matches: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 })
  };
  Object.keys(domDefaults).forEach((k) => { if (!(k in el)) el[k] = domDefaults[k]; });
  return el;
}

['worldPlane', 'zoomLabel', 'worldViewport', 'sidebarTree', 'sidebarStats',
 'worldSidebar', 'sidebarBackdrop', 'worldNameInput', 'worldWiresSvg',
 'worldInkSvg', 'worldEmptyState', 'worldObjectsLayer', 'menuHost', 'modalHost'
].forEach(id => makeEl('div', id));

const fetchCalls = [];
let mockBackendOnline = true;
const eventSources = [];

class MockEventSource {
  constructor(url) {
    this.url = url;
    this.listeners = {};
    eventSources.push(this);
  }
  addEventListener(type, fn) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(fn);
  }
  emit(type, dataObj) {
    const fns = this.listeners[type] || [];
    const ev = { data: typeof dataObj === 'string' ? dataObj : JSON.stringify(dataObj) };
    fns.forEach(fn => fn(ev));
  }
  close() { this.closed = true; }
}

const sandbox = {
  window: null,
  document: {
    readyState: 'complete',
    documentElement: {
      dataset: { theme: 'dark', skin: 'default' },
      style: { setProperty() {} },
      classList: { toggle() {} }
    },
    body: makeEl('body', 'body'),
    getElementById(id) {
      if (!elements.has(id)) {
        // Dynamically create sub-elements when queried by ID
        makeEl('div', id);
      }
      return elements.get(id);
    },
    createElement(tag) { return makeEl(tag); },
    createElementNS(ns, tag) { return makeEl(tag); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}
  },
  localStorage: {
    _m: new Map(),
    getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
    setItem(k, v) { this._m.set(k, String(v)); },
    removeItem(k) { this._m.delete(k); }
  },
  location: { pathname: '/assimilis/static/notes.html', origin: 'https://elevedenbot.tech' },
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 1,
  requestAnimationFrame: (fn) => fn(),
  setTimeout: (fn, delay) => { if (!delay || delay < 1000) { fn(); } return 1; },
  setInterval: () => 1,
  clearInterval: () => {},
  clearTimeout: () => {},
  performance, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, queueMicrotask, structuredClone, crypto: globalThis.crypto,
  clearTimeout: () => {},
  EventSource: MockEventSource,
  fetch: async (url, opts) => {
    const body = opts && opts.body ? JSON.parse(opts.body) : null;
    fetchCalls.push({ url, body, method: opts && opts.method });
    if (!mockBackendOnline) {
      throw new Error('Network offline');
    }
    if (url.endsWith('/api/session/new')) {
      return { ok: true, status: 200, json: async () => ({ session: { session_id: 'sess-asci-123' } }) };
    }
    if (url.endsWith('/api/session/rename')) {
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (url.endsWith('/api/chat/start')) {
      return { ok: true, status: 200, json: async () => ({ stream_id: 'stream-asci-999' }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  },
  console
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: true });

vm.createContext(sandbox);
vm.runInContext(jsCode, sandbox);

(async () => {
  const AW = sandbox.window.AssimilisWorld;
  // 1. Spawn ASCI via 'asci' alias, plus a Graph, a Table, and an AI Brain
  const asciObj = AW.spawnObject('asci', 100, 100);
  const graphObj = AW.spawnObject('graph', 600, 100);
  const tableObj = AW.spawnObject('table', 600, 520);
  const brainObj = AW.spawnObject('ai', 1100, 100);

  AW.connectObjects(asciObj.id, graphObj.id);
  AW.connectObjects(asciObj.id, tableObj.id);
  AW.connectObjects(asciObj.id, brainObj.id);

  // Verify default ASCI properties
  if (asciObj.type !== 'code') throw new Error('Expected asci alias to normalize to code type');
  if (asciObj.title !== 'ASCI (Learn: AI explains & simulates code)') throw new Error('Unexpected title: ' + asciObj.title);
  if (asciObj.language !== 'python') throw new Error('Expected default python');

  // 2. Switch language to Java, then to Custom ("Zig")
  AW.setAsciLanguage(asciObj.id, 'java');
  if (!asciObj.code.includes('public class Main')) throw new Error('Java template not loaded');

  AW.setAsciLanguage(asciObj.id, 'custom');
  AW.setAsciCustomLanguage(asciObj.id, 'Zig 0.13');
  AW.setAsciStdin(asciObj.id, '42');
  AW.onCodeEdit(asciObj.id, 'const std = @import("std");\nconst emit_expr = "x^2 - 5";\npub fn main() void {}');

  // 3. Click Compile & Run (live AI compiler path)
  const runPromise = AW.runCode(asciObj.id);
  await runPromise;

  const startCall = fetchCalls.find(c => c.url.endsWith('/api/chat/start'));
  if (!startCall) throw new Error('Expected /api/chat/start to be called');
  if (!startCall.body.message.includes('Target Programming Language: Zig 0.13')) {
    throw new Error('Prompt missing custom language Zig 0.13');
  }
  if (!startCall.body.message.includes('Standard Input (stdin):\n42')) {
    throw new Error('Prompt missing stdin');
  }

  if (!startCall.body.message.includes('[EXPLANATION]')) {
    throw new Error('Prompt missing [EXPLANATION] requirement');
  }

  const es = eventSources[eventSources.length - 1];
  if (!es) throw new Error('Expected EventSource stream');

  es.emit('token', { text: '[COMPILER & RUNTIME STATUS]: SUCCESS (Exit Code: 0)\n[DIAGNOSTICS]:\n0 errors, 0 warnings\n[STDOUT]:\nx=-2, y=-1\nx=0, y=-5\n[EXPLANATION]:\nSimulated Zig compile and evaluation trace.\n' });
  es.emit('token', { text: '<ASCI_PIPE>{"status":"ok","exit_code":0,"emit_expr":"x^2 - 5","points":[[-2,-1,"Z1"],[0,-5,"Z2"],[2,-1,"Z3"]]}</ASCI_PIPE>' });
  es.emit('done', {});

  if (asciObj.compileStatus !== 'ok') throw new Error('Expected compileStatus ok, got ' + asciObj.compileStatus);
  if (asciObj.lastEngine !== 'assimilis-ai') throw new Error('Expected assimilis-ai engine');
  if (asciObj.emitExpr !== 'x^2 - 5') throw new Error('Expected emitExpr x^2 - 5, got ' + asciObj.emitExpr);
  if (asciObj.output.includes('<ASCI_PIPE>')) throw new Error('Output should strip <ASCI_PIPE> tag');
  if (!asciObj.output.includes('[EXPLANATION]')) throw new Error('Output should retain [EXPLANATION] section');
  if (tableObj.rows.length !== 3 || tableObj.rows[1][1] !== '-5') {
    throw new Error('Expected table rows to be updated from ASCI points: ' + JSON.stringify(tableObj.rows));
  }

  // 4. Test offline fallback simulation & syntax error detection
  mockBackendOnline = false;
  AW.setAsciLanguage(asciObj.id, 'rust');
  AW.onCodeEdit(asciObj.id, 'fn main() { let x = (1 + 2; }'); // Unclosed '('
  await AW.runCode(asciObj.id);
  if (asciObj.compileStatus !== 'error' || !asciObj.output.includes('SyntaxError')) {
    throw new Error('Expected offline syntax error detection, got: ' + asciObj.output);
  }

  // 5. Test C program in offline/fallback mode does NOT invent bogus Python NameError
  AW.setAsciLanguage(asciObj.id, 'c');
  AW.onCodeEdit(asciObj.id, '#include <stdio.h>\nint main() { int factorial[200]; int product = factorial[0] * 2; return 0; }');
  await AW.runCode(asciObj.id);
  if (asciObj.output.includes('NameError')) {
    throw new Error('C code should never produce a Python NameError: ' + asciObj.output);
  }

  // 6. Test C program in online AI mode compiles, streams explanation, and simulates execution
  mockBackendOnline = true;
  AW.onCodeEdit(asciObj.id, '#include <stdio.h>\nint main() {\n    int factorial[200];\n    // Calculate 100!\n    return 0;\n}');
  const cPromise = AW.runCode(asciObj.id);
  await cPromise;
  const cCall = fetchCalls[fetchCalls.length - 1];
  if (!cCall || !cCall.body.message.includes('Target Programming Language: C (GCC C17)')) {
    throw new Error('Expected online C compilation to target C17 via AI engine');
  }
  const cStream = eventSources[eventSources.length - 1];
  cStream.emit('token', { text: '[COMPILER & RUNTIME STATUS]: SUCCESS (Exit Code: 0)\n[DIAGNOSTICS]:\n0 errors, 0 warnings (C17 AST check passed)\n[STDOUT]:\n100! = 93326215443944152681699238856266700490715968264381621468592963895217599993229915608941463976156518286253697920827223758251185210916864000000000000000000000000\n[EXPLANATION]:\n1. Validated C17 array buffer allocation.\n2. Iterative carry propagation steps verified.\n' });
  cStream.emit('done', {});
  if (asciObj.compileStatus !== 'ok' || !asciObj.output.includes('100! = 93326215443944152681699238856266700490715968264381621468592963895217599993229915608941463976156518286253697920827223758251185210916864000000000000000000000000')) {
    throw new Error('Expected AI simulation output for 100! in C program');
  }
  if (!asciObj.output.includes('[EXPLANATION]')) {
    throw new Error('Expected [EXPLANATION] in AI simulation output');
  }

  console.log('ALL_ASCI_CHECKS_PASSED');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV)
    assert res.returncode == 0, f"Node harness failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "ALL_ASCI_CHECKS_PASSED" in res.stdout


def test_asci_native_backend_refused_unless_switched_on(monkeypatch):
    """Native runs execute real code, so they are refused until an operator switches them on."""
    import sys
    sys.path.insert(0, str(REPO))
    from api.routes import _handle_asci_run
    import api.routes
    from api import asci_sandbox

    monkeypatch.delenv(asci_sandbox.NATIVE_FLAG, raising=False)
    monkeypatch.setattr(api.routes, "j", lambda h, payload, status=200: (status, payload))
    status_code, res = _handle_asci_run(None, {"language": "python", "code": "print(1)"})
    assert status_code == 200
    assert res["supported"] is False
    assert res["status"] == "disabled"
    assert asci_sandbox.NATIVE_FLAG in res["error"]


def test_asci_native_backend_c_compiler(monkeypatch):
    """Verify backend _handle_asci_run compiles and executes C factorial program cleanly, in the sandbox."""
    import sys
    import pytest
    sys.path.insert(0, str(REPO))
    from api.routes import _handle_asci_run
    import api.routes
    from api import asci_sandbox

    monkeypatch.setenv(asci_sandbox.NATIVE_FLAG, "1")
    if asci_sandbox.refusal():
        pytest.skip(f"native sandbox unavailable here: {asci_sandbox.refusal()}")
    monkeypatch.setattr(api.routes, "j", lambda h, payload, status=200: (status, payload))

    c_code = (
        "#include <stdio.h>\n"
        "int main() {\n"
        "    int factorial[200];\n"
        "    int size = 1;\n"
        "    factorial[0] = 1;\n"
        "    for (int i = 2; i <= 100; i++) {\n"
        "        int carry = 0;\n"
        "        for (int j = 0; j < size; j++) {\n"
        "            int product = factorial[j] * i + carry;\n"
        "            factorial[j] = product % 10;\n"
        "            carry = product / 10;\n"
        "        }\n"
        "        while (carry > 0) {\n"
        "            factorial[size] = carry % 10;\n"
        "            carry /= 10;\n"
        "            size++;\n"
        "        }\n"
        "    }\n"
        "    printf(\"100! = \");\n"
        "    for (int i = size - 1; i >= 0; i--) {\n"
        "        printf(\"%d\", factorial[i]);\n"
        "    }\n"
        "    printf(\"\\n\");\n"
        "    return 0;\n"
        "}\n"
    )

    status_code, res = _handle_asci_run(None, {"language": "c", "code": c_code})
    assert status_code == 200
    assert res["supported"] is True
    assert res["status"] == "ok"
    assert res["exit_code"] == 0
    assert "100! = 93326215443944152681699238856266700490715968264381621468592963895217599993229915608941463976156518286253697920827223758251185210916864000000000000000000000000" in res["stdout"]


def test_asci_ide_line_numbers_bracket_guides_syntax_highlighting():
    """Verify that assimilis-notes.js exports IDE editor line numbers, indent guides, and syntax tokens."""
    script = r"""
const fs = require('fs');
const vm = require('vm');
const jsCode = fs.readFileSync(process.env.ASSIMILIS_NOTES_JS, 'utf8');

const elements = new Map();
function makeEl(tag, id) {
  const el = {
    tagName: (tag || 'DIV').toUpperCase(),
    id: id || '',
    className: '',
    style: { setProperty: () => {} },
    dataset: {},
    innerHTML: '',
    textContent: '',
    setAttribute(k, v) { (this._attrs = this._attrs || {})[k] = String(v); },
    getAttribute(k) { return (this._attrs && k in this._attrs) ? this._attrs[k] : null; },
    removeAttribute(k) { if (this._attrs) delete this._attrs[k]; },
    value: '',
    children: [],
    parentElement: {
      getBoundingClientRect() { return { left: 0, top: 0, width: 460, height: 320 }; },
      querySelector() { return null; }
    },
    classList: {
      _set: new Set(),
      add(...c) { c.forEach(x => this._set.add(x)); },
      remove(...c) { c.forEach(x => this._set.delete(x)); },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) { this._set.delete(c); return false; }
          this._set.add(c); return true;
        }
        if (force) this._set.add(c); else this._set.delete(c);
        return !!force;
      },
      contains(c) { return this._set.has(c); }
    },
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 700, bottom: 40 }; },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  if (id) elements.set(id, el);
  // Standard DOM methods the World calls that this fake does not model: harmless empty answers.
  const domDefaults = {
    getElementById(id) { this._kids = this._kids || {}; return this._kids[id] || (this._kids[id] = makeEl('g', id)); }, querySelector: () => null, querySelectorAll: () => [], getElementsByClassName: () => [],
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, setPointerCapture() {}, releasePointerCapture() {},
    focus() {}, blur() {}, click() {}, scrollIntoView() {}, scrollTo() {}, remove() {}, closest: () => null, contains: () => false,
    insertBefore(c) { return c; }, replaceChildren() {}, append() {}, prepend() {}, getContext: () => null, animate: () => ({ cancel() {}, finished: Promise.resolve() }),
    cloneNode() { return makeEl(this.tagName); }, hasAttribute() { return false; }, toggleAttribute() {}, matches: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 })
  };
  Object.keys(domDefaults).forEach((k) => { if (!(k in el)) el[k] = domDefaults[k]; });
  return el;
}

['worldPlane', 'zoomLabel', 'worldViewport', 'sidebarTree', 'sidebarStats',
 'worldSidebar', 'sidebarBackdrop', 'worldNameInput', 'worldWiresSvg',
 'worldInkSvg', 'worldEmptyState', 'worldObjectsLayer', 'menuHost', 'modalHost'
].forEach(id => makeEl('div', id));

const sandbox = {
  window: null,
  document: {
    readyState: 'complete',
    documentElement: { dataset: {}, style: { setProperty() {} }, classList: { toggle() {} } },
    body: makeEl('body', 'body'),
    getElementById: (id) => elements.get(id) || makeEl('div', id),
    createElement: (tag) => makeEl(tag),
    createElementNS: (ns, tag) => makeEl(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  location: { pathname: '/static/notes.html', origin: 'https://elevedenbot.tech' },
  requestAnimationFrame: fn => fn(),
  setTimeout: (fn, delay) => { if (!delay || delay < 1000) fn(); return 1; },
  setInterval: () => 1,
  clearInterval: () => {},
  clearTimeout: () => {},
  performance, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, queueMicrotask, structuredClone, crypto: globalThis.crypto,
  fetch: () => Promise.reject(new TypeError('offline in the harness')),
  console
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: true });

vm.createContext(sandbox);
vm.runInContext(jsCode, sandbox);

const AW = sandbox.window.AssimilisWorld;
const asciObj = AW.spawnObject('asci', 100, 100);
AW.setAsciLanguage(asciObj.id, 'c');
AW.onCodeEdit(asciObj.id, '#include <stdio.h>\nint main() {\n    // Print 100!\n    int factorial[200];\n    for (int i = 2; i <= 100; i++) {\n        int carry = 0;\n    }\n    return 0;\n}');

// Verify IDE functions on AssimilisWorld
const linesHtml = AW.buildLineNumbersHtml(asciObj.code, 2);
if (!linesHtml.includes('class="asci-line-num active" data-line="2">2</div>')) {
  throw new Error('Active line number 2 not rendered properly: ' + linesHtml);
}
if (!linesHtml.includes('data-line="8">8</div>')) {
  throw new Error('8 lines expected: ' + linesHtml);
}

const hlHtml = AW.highlightCodeWithGuides(asciObj.code, 'c');
if (!hlHtml.includes('asci-indent-guide')) {
  throw new Error('Indent guides missing: ' + hlHtml);
}
if (!hlHtml.includes('hl-directive') || !hlHtml.includes('#include')) {
  throw new Error('#include directive token missing: ' + hlHtml);
}
if (!hlHtml.includes('hl-kw') || !hlHtml.includes('int')) {
  throw new Error('Keyword token missing: ' + hlHtml);
}
if (!hlHtml.includes('hl-bracket')) {
  throw new Error('Bracket token missing: ' + hlHtml);
}

const outFormatted = AW.formatAsciOutputHtml('[COMPILER & RUNTIME STATUS]: SUCCESS (Exit Code: 0)\\n[DIAGNOSTICS]:\\n0 errors\\n[STDOUT]:\\n100! = 9332\\n[EXPLANATION]:\\nStep 1: Loop\\nStep 2: Carry');
if (!outFormatted.includes('asci-out-status ok') || !outFormatted.includes('asci-expl-box')) {
  throw new Error('Formatted output missing explanation box: ' + outFormatted);
}

console.log('IDE_EDITOR_CHECKS_PASSED');
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV)
    assert res.returncode == 0, f"IDE checks failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "IDE_EDITOR_CHECKS_PASSED" in res.stdout


if __name__ == "__main__":
    test_asci_registered_in_html_js_css()
    test_asci_runtime_ai_compiler_and_multi_language_piping()
    test_asci_ide_line_numbers_bracket_guides_syntax_highlighting()
    test_asci_native_backend_c_compiler()
    print("All ASCI tests passed successfully!")

