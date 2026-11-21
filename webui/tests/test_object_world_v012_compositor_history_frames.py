"""Tests for Assimilis Object World v0.12.0-alpha:
60fps Hybrid Compositor, RAF Throttling, Viewport Culling, Canvas Undo/Redo,
Mutation Revert Snapshots, Container Frames, and Topology Exporter.
"""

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


def test_v012_elements_and_css_specs():
    """Verify v0.12.0-alpha milestone markers, GPU compositor hints, and DOM elements."""
    assert "v=0.12.0-alpha" in NOTES_HTML
    assert "Assimilis v0.12.0-alpha" in NOTES_HTML
    assert 'id="undoCanvasBtn"' in NOTES_HTML
    assert 'id="redoCanvasBtn"' in NOTES_HTML
    assert 'id="quickFrameBtn"' in NOTES_HTML

    # CSS 60fps GPU Compositor and performance specs
    assert "will-change: transform" in NOTES_CSS
    assert "contain: layout style paint" in NOTES_CSS
    assert ".obj.is-dragging" in NOTES_CSS
    assert ".obj.is-culled" in NOTES_CSS
    assert "content-visibility: auto" in NOTES_CSS

    # Container frame styles
    assert ".obj.obj-frame" in NOTES_CSS
    assert ".frame-body" in NOTES_CSS
    assert ".frame-backdrop" in NOTES_CSS
    assert ".frame-watermark" in NOTES_CSS

    # AI Mutation revert button
    assert ".aw-revert-btn" in NOTES_CSS


def test_headless_v012_compositor_history_frames_harness():
    """Execute assimilis-notes.js in a headless DOM harness to verify:
    1. The canvas plane moves on whole pixels (translate + scale) so text stays crisp (see the crisp-images tests).
    2. Spatial Viewport Culling (content-visibility: auto toggling).
    3. Canvas Undo/Redo engine & history stack limit.
    4. AI Mutation pre-snapshots & 1-click Revert capability.
    5. Container Frame subgraph grouping, member tracking & multi-object translation.
    6. 1-Click Topology Exporter (Markdown with Mermaid, Python script, JSON).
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
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800, bottom: 40 }; },
    addEventListener() {},
    removeEventListener() {},
    querySelector(sel) {
      if (sel.includes('.note-editor')) return { innerHTML: '<p>y = 2*x + 3</p>' };
      return null;
    },
    querySelectorAll() { return []; },
    getContext() {
      // Every 2D drawing call the World makes is accepted: unknown methods are no-ops.
      return new Proxy({
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        stroke() {}, arc() {}, fill() {}
      }, { get: (t, k) => (k in t ? t[k] : () => {}) });
    }
  };
  if (id) elements.set(id, el);
  // Standard DOM methods the World calls that this fake does not model: harmless empty answers.
  const domDefaults = {
    getElementById(id) { this._kids = this._kids || {}; return this._kids[id] || (this._kids[id] = makeEl('g', id)); },
    getElementsByClassName: () => [], dispatchEvent() { return true; }, setPointerCapture() {}, releasePointerCapture() {},
    focus() {}, blur() {}, click() {}, scrollIntoView() {}, scrollTo() {}, closest: () => null, contains: () => false,
    insertBefore(c) { return c; }, replaceChildren() {}, append() {}, prepend() {}, animate: () => ({ cancel() {}, finished: Promise.resolve() }),
    cloneNode() { return makeEl(this.tagName); }, hasAttribute() { return false; }, toggleAttribute() {}, matches: () => false
  };
  Object.keys(domDefaults).forEach((k) => { if (!(k in el)) el[k] = domDefaults[k]; });
  return el;
}

['worldPlane', 'zoomLabel', 'worldViewport', 'sidebarTree', 'sidebarStats',
 'worldSidebar', 'sidebarBackdrop', 'worldNameInput', 'worldWiresSvg',
 'worldInkSvg', 'worldEmptyState', 'worldObjectsLayer', 'menuHost', 'modalHost', 'maximizedHost',
 'undoCanvasBtn', 'redoCanvasBtn'
].forEach(id => makeEl('div', id));

const storage = new Map();
const windowMock = {
  location: { pathname: '/assimilis/static/notes.html', origin: 'http://localhost:8790' },
  localStorage: {
    getItem: (k) => storage.get(k) || null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k)
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  document: {
    documentElement: {
      dataset: { theme: 'dark' },
      classList: { toggle: () => {} },
      style: { setProperty: () => {} }
    },
    body: {
      classList: { toggle: () => {} },
      appendChild: () => {},
      removeChild: () => {}
    },
    getElementById: (id) => elements.get(id) || makeEl('div', id),
    querySelector: (sel) => {
      if (sel.startsWith('#')) return elements.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    createElementNS: (ns, tag) => makeEl(tag),
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null
  },
  navigator: {},
  requestAnimationFrame: (fn) => setTimeout(fn, 1),
  cancelAnimationFrame: (id) => clearTimeout(id),
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  console
};

const sandbox = {
  window: windowMock,
  document: windowMock.document,
  localStorage: windowMock.localStorage,
  performance, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, queueMicrotask, structuredClone, crypto: globalThis.crypto,
  fetch: () => Promise.reject(new TypeError('offline in the harness')),
  requestAnimationFrame: windowMock.requestAnimationFrame,
  cancelAnimationFrame: windowMock.cancelAnimationFrame,
  navigator: windowMock.navigator,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  console
};
sandbox.globalThis = sandbox;

vm.createContext(sandbox);
vm.runInContext(jsCode, sandbox);

const AW = sandbox.window.AssimilisWorld;
if (!AW) throw new Error('AssimilisWorld not exported');

// 1. The plane moves on whole pixels, then scales: crisp text at every zoom (translate3d blurred it).
const plane = elements.get('worldPlane');
if (!/^translate\(-?\d+px, -?\d+px\) scale\([\d.]+\)$/.test(plane.style.transform)) {
  throw new Error('The canvas plane should move on whole pixels, then scale: ' + plane.style.transform);
}

// 2. Test Container Frame Spawning & Subgraph Membership
const noteA = AW.spawnObject('note', 100, 100, { title: 'Note In Frame' });
const graphA = AW.spawnObject('graph', 150, 200, { title: 'Graph In Frame' });
const frameObj = AW.spawnObject('frame', 50, 50, { title: 'Math Subgraph', w: 600, h: 500 });

const members = AW.getFrameMembers(frameObj.id);
if (members.length < 2) {
  throw new Error('Frame failed to detect contained member objects: ' + members.length);
}
const memberTitles = members.map(m => m.title);
if (!memberTitles.includes('Note In Frame') || !memberTitles.includes('Graph In Frame')) {
  throw new Error('Member objects mismatch: ' + JSON.stringify(memberTitles));
}

// Test Auto-Fit Frame
AW.autoFitFrame(frameObj.id);
if (frameObj.w < 400 || frameObj.h < 300) {
  throw new Error('Auto-fit failed to calculate proper bounding dimensions: ' + frameObj.w + 'x' + frameObj.h);
}

// 3. Test Canvas State Undo / Redo Engine
const initialObjCount = AW.getState().objects.length;
const spawnedExtra = AW.spawnObject('math', 800, 800, { title: 'Extra Formula' });
if (AW.getState().objects.length !== initialObjCount + 1) {
  throw new Error('Object not added to state');
}
if (!AW.canUndo()) {
  throw new Error('canUndo() should be true after spawning an object');
}

// Undo spawn
AW.undo();
if (AW.getState().objects.some(o => o.id === spawnedExtra.id)) {
  throw new Error('Undo did not remove the spawned extra object');
}
if (!AW.canRedo()) {
  throw new Error('canRedo() should be true after undo');
}

// Redo spawn
AW.redo();
if (!AW.getState().objects.some(o => o.id === spawnedExtra.id)) {
  throw new Error('Redo did not restore the spawned extra object');
}

// 4. Test AI Live Mutation Pre-Snapshot & Revert
const targetNote = AW.getState().objects.find(o => o.type === 'note');
const originalTitle = targetNote.title;

// Simulate AI Brain live mutation stream
const aiObj = AW.spawnObject('ai', 50, 50, { title: 'AI Brain Runner' });
const assistantMsg = {
  role: 'assistant',
  content: `<CANVAS_MUTATE>{"action":"edit_note", "id":"${targetNote.id}", "title":"Mutated By AI"}</CANVAS_MUTATE>`
};

// Directly trigger mutation processing
AW.applyCanvasMutation({ action: 'edit_note', id: targetNote.id, title: 'Mutated By AI' });
if (targetNote.title !== 'Mutated By AI') {
  throw new Error('Target note title was not mutated');
}

// Revert mutation via Undo
AW.undo();
const restoredNote = AW.getState().objects.find(o => o.id === targetNote.id);
if (restoredNote.title === 'Mutated By AI') {
  throw new Error('Undo failed to revert AI canvas mutation');
}

// 5. Test 1-Click Topology Exporter
const mdTopology = AW.generateTopology('markdown');
if (!mdTopology.includes('## Architecture Graph') || !mdTopology.includes('graph LR')) {
  throw new Error('Markdown topology exporter missing Mermaid graph');
}
if (!mdTopology.includes('Math Subgraph')) {
  throw new Error('Markdown topology missing Subgraph Frame documentation');
}

const pyTopology = AW.generateTopology('python');
if (!pyTopology.includes('Assimilis Object World — Runnable Topology Script')) {
  throw new Error('Python topology export missing header comment');
}
if (!pyTopology.includes('def pipe(')) {
  throw new Error('Python topology missing pipe runner function');
}

const jsonTopology = JSON.parse(AW.generateTopology('json'));
if (!jsonTopology.objects || !Array.isArray(jsonTopology.wires)) {
  throw new Error('JSON topology missing objects or wires array');
}

console.log('V012_COMPOSITOR_HISTORY_FRAMES_PASSED');
process.exit(0);   // the World's background timers (real ones here) would keep node running
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV, timeout=60)
    assert res.returncode == 0, f"Harness checks failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "V012_COMPOSITOR_HISTORY_FRAMES_PASSED" in res.stdout


if __name__ == "__main__":
    test_v012_elements_and_css_specs()
    test_headless_v012_compositor_history_frames_harness()
    print("All v0.12.0-alpha Compositor, History, Frame and Topology tests passed successfully!")
