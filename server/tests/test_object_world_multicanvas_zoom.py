"""Tests for Assimilis Object World Multi-Canvas Architecture and Deep Zoom Out."""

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


def test_multicanvas_and_zoom_elements_registered():
    """Verify top bar canvas button, sidebar canvases section, and zoom limits exist."""
    assert 'id="canvasMenuBtn"' in NOTES_HTML
    assert 'id="sidebarCanvasesList"' in NOTES_HTML
    assert "MIN_CANVAS_ZOOM = 0.05" in NOTES_JS
    assert "MAX_CANVAS_ZOOM = 3.0" in NOTES_JS
    assert "AssimilisWorld.openCanvasMenu" in NOTES_HTML or "openCanvasMenu" in NOTES_JS
    assert "AssimilisWorld.createCanvasPrompt" in NOTES_HTML
    assert "loadBurmonteDerivPreset" in NOTES_JS
    assert ".aw-canvases-list" in NOTES_CSS
    assert ".aw-canvas-item" in NOTES_CSS


def test_headless_multicanvas_and_deep_zoom_harness():
    """Execute assimilis-notes.js in a headless DOM harness to verify:
    1. Deep Zoom Out to 0.05 (5%) and proportional stepping.
    2. fitWorld() on an ultra-wide pipeline zooming down below 0.25.
    3. Multi-Canvas creation, switching, isolation, duplication, renaming, and deletion.
    4. Burmonte x Deriv affiliate ad engine preset loading (10 images, PPU, Fan-Out, Frame).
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
      getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800 }; },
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
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getContext() {
      return {
        setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        stroke() {}, arc() {}, fill() {}, fillRect() {}, strokeRect() {}, roundRect() {},
        fillText() {}, measureText() { return { width: 40 }; },
        drawImage() {}, createLinearGradient() {
          return { addColorStop() {} };
        }, createRadialGradient() {
          return { addColorStop() {} };
        }, save() {}, restore() {}, translate() {}
      };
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
 'worldSidebar', 'sidebarBackdrop', 'worldNameInput', 'canvasMenuBtn', 'canvasMenuBtnLbl',
 'sidebarCanvasesList', 'worldWiresSvg', 'worldInkSvg', 'worldEmptyState',
 'worldObjectsLayer', 'menuHost', 'modalHost', 'maximizedHost'
].forEach(id => makeEl('div', id));

const storageMap = new Map();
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
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(k, String(v)); },
    removeItem(k) { storageMap.delete(k); },
    clear() { storageMap.clear(); }
  },
  location: { pathname: '/static/notes.html', origin: 'https://elevedenbot.tech' },
  requestAnimationFrame: fn => fn(),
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
if (!AW) throw new Error('AssimilisWorld API not attached');

// 1. Test Deep Zoom Out
AW.resetView();
if (AW.getState().zoom !== 1) throw new Error('Reset view zoom should be 1');

// Zoom out multiple steps
for (let i = 0; i < 15; i++) {
  AW.zoomBy(-0.15);
}
const deepZoom = AW.getState().zoom;
if (deepZoom > 0.15) {
  throw new Error('Deep zoom out failed, expected <= 0.15, got: ' + deepZoom);
}
if (deepZoom < 0.05) {
  throw new Error('Deep zoom out breached minimum 0.05, got: ' + deepZoom);
}

// 2. Test Ultra-Wide Pipeline fitWorld()
// Spawn objects spanning 6000px horizontally
const note1 = AW.spawnObject('note', 0, 0);
const note2 = AW.spawnObject('note', 6000, 3000);
AW.fitWorld();
const fitZoom = AW.getState().zoom;
if (fitZoom >= 0.28) {
  throw new Error('fitWorld() on 6000px wide canvas should zoom below 0.28, got: ' + fitZoom);
}
if (fitZoom < 0.05) {
  throw new Error('fitWorld() breached MIN_ZOOM 0.05, got: ' + fitZoom);
}

// 3. Test Multi-Canvas Architecture
const initialCanvases = AW.getCanvases();
if (!Array.isArray(initialCanvases) || initialCanvases.length < 1) {
  throw new Error('Initial canvases list should contain default canvas');
}

// Create Canvas 2
const canvas2Id = AW.createCanvas('Deriv Scalping Lab');
if (AW.getActiveCanvasId() !== canvas2Id) {
  throw new Error('Active canvas did not switch to newly created canvas');
}
if (AW.getState().worldName !== 'Deriv Scalping Lab') {
  throw new Error('New canvas name mismatch: ' + AW.getState().worldName);
}
// DAOP phase 2: a new canvas starts with its Main Object and nothing else.
if (AW.getState().objects.length !== 1 || AW.getState().objects[0].type !== 'main') {
  throw new Error('New canvas should start with only its Main Object');
}

// Add object on Canvas 2
const ppuObj = AW.spawnObject('ppu', 200, 200);
if (AW.getState().objects.length !== 2) {
  throw new Error('Canvas 2 should now have its Main Object and the PPU');
}

// Switch back to Default Canvas
AW.switchCanvas('default');
if (AW.getActiveCanvasId() !== 'default') {
  throw new Error('Failed to switch back to default canvas');
}
if (AW.getState().objects.length !== 2) {
  throw new Error('Default canvas objects were not isolated/preserved');
}

// Duplicate Canvas
const dupId = AW.duplicateCanvas();
if (!dupId) throw new Error('duplicateCanvas failed');
if (!AW.getState().worldName.includes('(Copy)')) {
  throw new Error('Duplicate canvas name should include (Copy)');
}

// Rename Canvas
AW.renameCanvas(dupId, 'Renamed Sandbox');
if (AW.getState().worldName !== 'Renamed Sandbox') {
  throw new Error('Rename canvas failed, got: ' + AW.getState().worldName);
}

// Delete Duplicate Canvas
const delOk = AW.deleteCanvas(dupId);
if (!delOk) throw new Error('deleteCanvas should succeed');
if (AW.getCanvases().some(c => c.id === dupId)) {
  throw new Error('Deleted canvas still present in canvases list');
}

// 4. Test Burmonte x Deriv Campaign Preset
AW.loadBurmonteDerivPreset();
const derivState = AW.getState();
if (derivState.worldName !== 'Burmonte x Deriv Campaign') {
  throw new Error('Preset worldName mismatch: ' + derivState.worldName);
}
if (derivState.objects.length !== 14) {
  throw new Error('Expected 14 objects (1 frame + 1 note + 1 ppu + 1 fanout + 10 images), got: ' + derivState.objects.length);
}
const images = derivState.objects.filter(o => o.type === 'image');
if (images.length !== 10) {
  throw new Error('Expected 10 image nodes, got: ' + images.length);
}
if (!images[0].imageUrl.includes('ad_01_mt5_margin_boost.png')) {
  throw new Error('Image 1 missing correct imageUrl: ' + images[0].imageUrl);
}
if (derivState.wires.length !== 12) {
  throw new Error('Expected 12 wires (note->ppu, ppu->fanout, fanout->10 images), got: ' + derivState.wires.length);
}

console.log('MULTICANVAS_AND_DEEP_ZOOM_TESTS_PASSED');
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV)
    assert res.returncode == 0, f"Headless multi-canvas tests failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "MULTICANVAS_AND_DEEP_ZOOM_TESTS_PASSED" in res.stdout


if __name__ == "__main__":
    test_multicanvas_and_zoom_elements_registered()
    test_headless_multicanvas_and_deep_zoom_harness()
    print("All multi-canvas and deep zoom tests passed successfully!")
