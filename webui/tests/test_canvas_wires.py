"""End-to-end verification of Assimilis Personal OS modular sub-canvas layout, zero overlaps, wires, and propagation."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOTES_JS = ROOT / "webui" / "static" / "assimilis-notes.js"
DEFAULT_CANVAS = Path("/root/.local/state/assimilis-webui/world_canvases/default.json")


def _assert_no_overlaps_and_connected(label, objects, wires):
    by_id = {o["id"]: o for o in objects}
    assert len(objects) > 0, f"{label}: empty objects"

    # 1. Zero bounding-box overlaps (cards have >= 40px breathing room)
    for i, a in enumerate(objects):
        ax0, ay0 = a["x"], a["y"]
        ax1, ay1 = ax0 + a.get("w", 400), ay0 + a.get("h", 300)
        for b in objects[i + 1:]:
            bx0, by0 = b["x"], b["y"]
            bx1, by1 = bx0 + b.get("w", 400), by0 + b.get("h", 300)
            overlap = (ax0 < bx1 and ax1 > bx0 and ay0 < by1 and ay1 > by0)
            assert not overlap, f"{label}: overlap between {a['id']} ({ax0},{ay0},{ax1},{ay1}) and {b['id']} ({bx0},{by0},{bx1},{by1})"

    # 2. Valid wires & zero isolated objects
    connected = set()
    for w in wires:
        assert w["from"] in by_id, f"{label}: dangling source {w}"
        assert w["to"] in by_id, f"{label}: dangling target {w}"
        assert w["from"] != w["to"], f"{label}: self-wire {w}"
        connected.add(w["from"])
        connected.add(w["to"])
    isolated = [oid for oid in by_id if oid not in connected]
    assert not isolated, f"{label}: isolated objects {isolated}"


def test_modular_subcanvas_topology_and_layout():
    assert DEFAULT_CANVAS.exists(), f"Missing canvas file: {DEFAULT_CANVAS}"
    extra = [p.name for p in DEFAULT_CANVAS.parent.glob("canvas_*.json")]
    assert not extra, f"Expected single unified canvas, found extra: {extra}"

    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    objects = data.get("objects", [])
    wires = data.get("wires", [])

    assert len(objects) == 14, f"Expected 14 tidy top-level objects, got {len(objects)}"
    _assert_no_overlaps_and_connected("outer", objects, wires)

    subs = [o for o in objects if o.get("type") == "subcanvas"]
    assert len(subs) == 7, f"Expected 7 domain sub-canvases, got {len(subs)}"
    for sub in subs:
        inner = sub.get("inner") or {}
        _assert_no_overlaps_and_connected(sub["id"], inner.get("objects", []), inner.get("wires", []))


def test_js_engine_subcanvas_propagation():
    js_test = r"""
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const defaultJson = JSON.parse(fs.readFileSync('/root/.local/state/assimilis-webui/world_canvases/default.json', 'utf8'));
const store = new Map();
store.set('assimilis_world_state_v0_10', defaultJson.data);

const elements = new Map();
function makeEl(tag = 'div', id = '') {
  return {
    tagName: tag.toUpperCase(), id, className: '', innerHTML: '', textContent: '', value: '',
    style: { setProperty() {}, removeProperty() {} }, dataset: {}, children: [],
    classList: { _s: new Set(), add(...c){c.forEach(x=>this._s.add(x))}, remove(...c){c.forEach(x=>this._s.delete(x))}, toggle(c,f){if(f===undefined){if(this._s.has(c))this._s.delete(c);else this._s.add(c)}else if(f)this._s.add(c);else this._s.delete(c)}, contains(c){return this._s.has(c)} },
    appendChild(c){this.children.push(c); if(c.id)elements.set(c.id,c); return c;},
    removeChild(c){return c;}, insertBefore(c){return c;}, remove(){},
    setAttribute(k,v){this[k]=v; if(k==='id')elements.set(v,this);}, getAttribute(k){return this[k]||null;}, removeAttribute(){},
    addEventListener(){}, removeEventListener(){}, getElementById(id){return makeEl('g',id);},
    querySelector(){return makeEl();}, querySelectorAll(){return [];},
    getBoundingClientRect(){return {left:0,top:0,width:1200,height:800,right:1200,bottom:800};},
    getContext(){return new Proxy({},{get:(_,k)=>{if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>({addColorStop(){}});return ()=>({width:10});}});},
    focus(){}, blur(){}, scrollIntoView(){}, contains(){return false;}, closest(){return null;}
  };
}

const sandbox = {
  console, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
  addEventListener(){}, removeEventListener(){}, dispatchEvent(){},
  setTimeout: () => 1, clearTimeout(){}, setInterval: () => 1, clearInterval(){},
  requestAnimationFrame: () => 1, cancelAnimationFrame(){},
  performance: { now: () => Date.now() },
  localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k,v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
  sessionStorage: { getItem: () => null, setItem(){}, removeItem(){} },
  location: { href: 'https://elevedenbot.tech/assimilis/', pathname: '/assimilis/', search: '', hash: '', origin: 'https://elevedenbot.tech', host: 'elevedenbot.tech', protocol: 'https:', reload(){} },
  history: { replaceState(){}, pushState(){} },
  navigator: { userAgent: 'Mozilla/5.0', onLine: true, serviceWorker: { register: () => Promise.resolve({ addEventListener(){} }), addEventListener(){} }, clipboard: { writeText: () => Promise.resolve() } },
  matchMedia: () => ({ matches: false, addEventListener(){} }),
  ResizeObserver: class { observe(){} unobserve(){} disconnect(){} },
  MutationObserver: class { observe(){} disconnect(){} },
  IntersectionObserver: class { observe(){} disconnect(){} },
  BroadcastChannel: class { postMessage(){} close(){} addEventListener(){} },
  WebSocket: class { close(){} send(){} addEventListener(){} },
  EventSource: class { close(){} addEventListener(){} },
  AudioContext: class {}, Image: class {},
  URL, URLSearchParams, Blob, AbortController,
  FileReader: class {}, FormData: class {},
  CustomEvent: class { constructor(t,o){this.type=t;this.detail=o&&o.detail;} },
  Event: class { constructor(t){this.type=t;} },
  Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
  fetch: () => Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ ok: true, canvas: defaultJson, templates: { custom: { name: 'Custom', glyph: 'table', fields: [] } }, kits: {}, records: [], items: [], sessions: [], models: [] }), text: () => Promise.resolve('') }),
  document: {
    readyState: 'complete', title: '', body: makeEl('body'), head: makeEl('head'), documentElement: makeEl('html'),
    createElement: t => makeEl(t), createElementNS: (ns,t) => makeEl(t), createTextNode: t => ({nodeType:3,textContent:t}),
    createDocumentFragment: () => makeEl('fragment'),
    getElementById: id => { if (!elements.has(id)) elements.set(id, makeEl('div', id)); return elements.get(id); },
    querySelector: () => makeEl('div'), querySelectorAll: () => [],
    addEventListener(){}, removeEventListener(){}
  }
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(process.env.NOTES_JS, 'utf8'), sandbox, { filename: 'assimilis-notes.js' });

const W = sandbox.AssimilisWorld;
const st = W.getState();
const byId = Object.fromEntries(st.objects.map(o => [o.id, o]));

// Propagate from AI Brain out to ALL 7 sub-canvases and Core/Main/Swarm
W.propagateDownstreamFrom('obj-ai-ikoa2csf7');

for (const id of ['sub-school', 'sub-hes', 'sub-comms', 'sub-house', 'sub-dev', 'sub-marketing', 'sub-finance', 'obj-ai-inqtpdnvp', 'obj-main-personal', 'obj-app-bothq']) {
  assert(byId[id] && byId[id]._wiredInputs && Object.keys(byId[id]._wiredInputs).length > 0, `No wired input received on ${id}`);
}

// Verify sub-canvas internal propagation reached inner objects (e.g. UWI tutor, Utility Bill Monitor, Accounting Ledger)
const schoolTutor = byId['sub-school'].inner.objects.find(o => o.id === 'obj-ai-tutor');
const houseAuto = byId['sub-house'].inner.objects.find(o => o.id === 'obj-automation-bills');
const financeLedger = byId['sub-finance'].inner.objects.find(o => o.id === 'obj-records-ledger');
assert(schoolTutor && schoolTutor._wiredInputs && Object.keys(schoolTutor._wiredInputs).length > 0, 'Inner UWI tutor did not receive sub-canvas input');
assert(houseAuto && houseAuto._wiredInputs && Object.keys(houseAuto._wiredInputs).length > 0, 'Inner House automation did not receive sub-canvas input');
assert(financeLedger && financeLedger._wiredInputs && Object.keys(financeLedger._wiredInputs).length > 0, 'Inner Finance ledger did not receive sub-canvas input');

// Verify summarizeObjectForAi works on subcanvas
const sum = W.summarizeObjectForAi(byId['sub-school']);
assert(sum.includes('School & UWI Mona') && sum.includes('UWI Academic'), 'summarizeObjectForAi should describe subcanvas contents');
console.log('JS_SUBCANVAS_OK');
"""
    res = subprocess.run(
        ["node", "-e", js_test],
        env={"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "NOTES_JS": str(NOTES_JS)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Node test failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "JS_SUBCANVAS_OK" in res.stdout, res.stdout


def test_world_runner_subcanvases():
    sys.path.insert(0, str(ROOT / "webui"))
    from api import world_runner

    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    levels = world_runner._levels(data)
    assert "sub-house" in levels
    assert "obj-automation-bills" in levels
    assert "obj-report-finance" in levels
    auto = next(o for o in next(s for s in data["objects"] if s["id"] == "sub-house")["inner"]["objects"] if o["id"] == "obj-automation-bills")
    inp = world_runner.inputs_of(auto, levels, {})
    assert isinstance(inp, str)


if __name__ == "__main__":
    test_modular_subcanvas_topology_and_layout()
    test_js_engine_subcanvas_propagation()
    test_world_runner_subcanvases()
    print("ALL MODULAR SUB-CANVAS OS TESTS PASSED")
