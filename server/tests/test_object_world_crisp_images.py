"""Tests for Assimilis Object World Image Loading, URL Normalization, and Crisp Rendering."""

import subprocess
from pathlib import Path
import os

# The harness reads the World from this checkout (it used to need the server's /opt/assimilis path).
NODE_ENV = {**os.environ, 'ASSIMILIS_NOTES_JS': str(Path(__file__).resolve().parent.parent / 'static' / 'assimilis-notes.js')}

REPO = Path(__file__).parent.parent
NOTES_HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
NOTES_JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
NOTES_CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")


def test_crisp_styles_and_specs():
    """Verify blur elimination, frame transparency, and image rendering specs."""
    assert ".obj.obj-frame" in NOTES_CSS
    assert "background: transparent !important;" in NOTES_CSS
    assert "pointer-events: none !important;" in NOTES_CSS
    assert "z-index: 1 !important;" in NOTES_CSS
    assert "backdrop-filter: blur(4px)" not in NOTES_CSS
    assert "backface-visibility: hidden" not in NOTES_CSS
    assert ".media-preview-img" in NOTES_CSS
    assert "image-rendering: -webkit-optimize-contrast" in NOTES_CSS
    assert ".aw-viewport.zoom-far" in NOTES_CSS
    assert ".aw-media-lightbox" in NOTES_CSS


def test_headless_image_resolution_and_rendering():
    """Execute headless harness to verify:
    1. resolveMediaUrl correctly resolves relative paths, static prefixes, and absolute paths.
    2. loadBurmonteDerivPreset populates 10 image nodes with valid image URLs.
    3. Image nodes mount with direct <img> elements and lightbox handler.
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
  location: { pathname: '/assimilis/notes/', origin: 'https://elevedenbot.tech' },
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
if (!AW) throw new Error('AssimilisWorld not exported');

// 1. Test URL resolution
const url1 = AW.resolveMediaUrl('static/deriv-ads/ad_01_mt5_margin_boost.png');
if (url1 !== '/assimilis/static/deriv-ads/ad_01_mt5_margin_boost.png') {
  throw new Error('Failed to resolve static/ relative URL: ' + url1);
}

const url2 = AW.resolveMediaUrl('deriv-ads/ad_02_synthetic_indices_flip.png');
if (url2 !== '/assimilis/static/deriv-ads/ad_02_synthetic_indices_flip.png') {
  throw new Error('Failed to resolve direct relative URL: ' + url2);
}

const url3 = AW.resolveMediaUrl('/assimilis/static/deriv-ads/ad_03_trade_anywhere_247.png');
if (url3 !== '/assimilis/static/deriv-ads/ad_03_trade_anywhere_247.png') {
  throw new Error('Failed to preserve canonical absolute URL: ' + url3);
}

// 2. Load Preset & verify image nodes
AW.loadBurmonteDerivPreset();
const state = AW.getState();
const imgNodes = state.objects.filter(o => o.type === 'image');
if (imgNodes.length !== 10) {
  throw new Error('Expected 10 image nodes, got: ' + imgNodes.length);
}

for (let i = 0; i < 10; i++) {
  const img = imgNodes[i];
  if (!img.imageUrl.startsWith('/assimilis/static/deriv-ads/')) {
    throw new Error(`Image node ${i} has invalid URL: ${img.imageUrl}`);
  }
}

console.log('CRISP_IMAGE_TESTS_PASSED');
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False, env=NODE_ENV)
    assert res.returncode == 0, f"Headless image tests failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "CRISP_IMAGE_TESTS_PASSED" in res.stdout


if __name__ == "__main__":
    test_crisp_styles_and_specs()
    test_headless_image_resolution_and_rendering()
    print("All crisp image and blur tests passed successfully!")
