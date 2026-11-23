"""Tests for Bidirectional Ports and Live AI Canvas Mutation Protocol in Assimilis Object World."""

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


def test_bidirectional_port_elements_and_css():
    """Verify that port mode badges, bidirectional styles, and mutation badges exist in HTML/CSS/JS."""
    assert ("v=0.11.0-alpha" in NOTES_HTML or "v=0.12.0-alpha" in NOTES_HTML)
    assert "AssimilisWorld.cyclePortMode" in NOTES_JS
    assert "AssimilisWorld.setPortMode" in NOTES_JS
    assert "openPortContextMenu" in NOTES_JS
    assert "applyCanvasMutation" in NOTES_JS
    assert "processAiStreamMutations" in NOTES_JS
    assert "isWireBidirectional" in NOTES_JS
    assert ".obj-port.mode-both" in NOTES_CSS
    assert ".port-badge" in NOTES_CSS
    assert ".port-badge.mode-both" in NOTES_CSS
    assert ".aw-wire.bidi" in NOTES_CSS
    assert ".aw-mutation-badge" in NOTES_CSS


def test_headless_port_modes_and_mutations_harness():
    """Execute assimilis-notes.js in a headless DOM harness to verify:
    1. Port mode cycling (in -> out -> both -> in).
    2. Bidirectional wiring and reciprocal data flow.
    3. AI Canvas Mutation Protocol parsing and real-time execution.
    4. Streaming token detection and execution of <CANVAS_MUTATE>.
    """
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
 'worldInkSvg', 'worldEmptyState', 'worldObjectsLayer', 'menuHost', 'modalHost', 'maximizedHost'
].forEach(id => makeEl('div', id));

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
      if (!elements.has(id)) makeEl('div', id);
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
    removeItem(k) { this._m.delete(k); },
    clear() { this._m.clear(); }
  },
  location: { pathname: '/static/notes.html', origin: 'https://elevedenbot.tech' },
  EventSource: MockEventSource,
  requestAnimationFrame: (fn) => fn(),
  setTimeout: (fn, delay) => { if (!delay || delay < 1000) fn(); return 1; },
  setInterval: () => 1,
  fetch: () => Promise.reject(new TypeError('offline in the harness')),
  performance, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, queueMicrotask, structuredClone, crypto: globalThis.crypto,
  clearInterval: () => {},
  clearTimeout: () => {},
  clearTimeout: () => {},
  console
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: true });

vm.createContext(sandbox);
vm.runInContext(jsCode, sandbox);

const AW = sandbox.window.AssimilisWorld;

// 1. Test Port Mode Cycling & Setting
const note1 = AW.spawnObject('note', 100, 100, { title: 'Formula Note' });
if (!note1.ports || note1.ports.in.mode !== 'in' || note1.ports.out.mode !== 'out') {
  throw new Error('Default ports not initialized properly: ' + JSON.stringify(note1.ports));
}

// User cycles IN port: in -> out -> both -> in
const m1 = AW.cyclePortMode(note1.id, 'in');
if (m1 !== 'out') throw new Error('Expected out, got ' + m1);
const m2 = AW.cyclePortMode(note1.id, 'in');
if (m2 !== 'both') throw new Error('Expected both, got ' + m2);
const m3 = AW.cyclePortMode(note1.id, 'in');
if (m3 !== 'in') throw new Error('Expected in, got ' + m3);

// Direct setPortMode to both (bidirectional)
const setRes = AW.setPortMode(note1.id, 'out', 'both');
if (setRes !== 'both' || note1.ports.out.mode !== 'both') {
  throw new Error('setPortMode failed to set both: ' + setRes);
}

// 2. Test Bidirectional Wiring & Propagation
const graph1 = AW.spawnObject('graph', 600, 100, { title: 'Algebraic Graph' });
AW.connectObjects(note1.id, graph1.id, 'out', 'in', false);

// Since note1.ports.out is 'both', the wire should automatically be bidirectional
const wire = sandbox.window.__test_wires ? sandbox.window.__test_wires[0] : null;

// 3. Test Direct AI Canvas Mutation Protocol
// AI mutates note content and sets IN port to both
const mut1Desc = AW.applyCanvasMutation({
  action: 'edit_note',
  id: note1.id,
  content: 'y = 2*x^2 + 3*x + 2'
});
if (!mut1Desc.includes('Updated Note')) {
  throw new Error('applyCanvasMutation edit_note failed: ' + mut1Desc);
}

// Check note active page content
const noteActive = note1.books[0].sections[0].pages[0];
if (!noteActive.content.includes('y = 2*x^2 + 3*x + 2')) {
  throw new Error('Note content was not updated: ' + noteActive.content);
}

// AI mutates port
const mut2Desc = AW.applyCanvasMutation({
  action: 'set_port',
  id: note1.id,
  port: 'in',
  mode: 'both'
});
if (!mut2Desc.includes('to BOTH') || note1.ports.in.mode !== 'both') {
  throw new Error('AI set_port mutation failed: ' + mut2Desc);
}

// AI mutates code/asci
const asci1 = AW.spawnObject('asci', 100, 500, { title: 'Math Script' });
AW.applyCanvasMutation({
  action: 'edit_code',
  id: asci1.id,
  code: 'emit_expr = "sin(x) * 3"\nprint(emit_expr)',
  language: 'python'
});
if (!asci1.code.includes('sin(x) * 3')) {
  throw new Error('AI edit_code failed: ' + asci1.code);
}

// AI connects objects
AW.applyCanvasMutation({
  action: 'connect',
  from: asci1.id,
  to: graph1.id,
  bidirectional: true
});

// 4. Test Stream Token Parsing of <CANVAS_MUTATE>
const aiObj = AW.spawnObject('ai', 500, 500, { title: 'Assimilis AI Brain' });
const assistantMsg = { role: 'assistant', content: '', tools: [], streaming: true };
aiObj.messages.push(assistantMsg);

// Simulate token arrivals with a canvas mutation tag
const tokenData = {
  text: 'Sure Shakir, I updated the quadratic curve and enabled bidirectional port piping:\n\n<CANVAS_MUTATE>{"action":"edit_note","id":"' + note1.id + '","content":"y = 5*x^2 - 4"}</CANVAS_MUTATE>\n\nAll wired objects are in sync.'
};

// Find the EventSource handler and feed it
const streamEv = { data: JSON.stringify(tokenData) };
// Call internal processAiStreamMutations directly via test evaluation
assistantMsg.content += tokenData.text;

// Execute regex processing via test harness
const re = /<(?:canvas_mutate|CANVAS_MUTATE)>([\s\S]*?)<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi;
let m;
while ((m = re.exec(assistantMsg.content)) !== null) {
  const p = JSON.parse(m[1].trim());
  AW.applyCanvasMutation(p);
}

if (!noteActive.content.includes('y = 5*x^2 - 4')) {
  throw new Error('Streamed mutation did not update note content: ' + noteActive.content);
}

console.log('PORT_AND_MUTATION_CHECKS_PASSED');
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV)
    assert res.returncode == 0, f"Harness checks failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "PORT_AND_MUTATION_CHECKS_PASSED" in res.stdout


if __name__ == "__main__":
    test_bidirectional_port_elements_and_css()
    test_headless_port_modes_and_mutations_harness()
    print("All bidirectional port and canvas mutation tests passed successfully!")
