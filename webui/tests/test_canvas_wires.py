"""End-to-end verification of Assimilis Personal OS unified canvas, wires, port compatibility, and data propagation."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOTES_JS = ROOT / "webui" / "static" / "assimilis-notes.js"
DEFAULT_CANVAS = Path("/root/.local/state/assimilis-webui/world_canvases/default.json")


def test_unified_canvas_topology_and_ports():
    assert DEFAULT_CANVAS.exists(), f"Missing canvas file: {DEFAULT_CANVAS}"
    canvases_dir = DEFAULT_CANVAS.parent
    extra_canvases = [p.name for p in canvases_dir.glob("canvas_*.json")]
    assert not extra_canvases, f"Expected single unified canvas, found extra: {extra_canvases}"

    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    objects = data.get("objects", [])
    wires = data.get("wires", [])
    groups = data.get("groups", [])

    by_id = {o["id"]: o for o in objects}
    assert len(objects) >= 50, f"Expected unified OS objects, got {len(objects)}"
    assert len(wires) >= 60, f"Expected >= 60 wires, got {len(wires)}"
    assert len(groups) == 8, f"Expected 8 domain groups, got {len(groups)}"

    connected = set()
    for w in wires:
        assert w["from"] in by_id, f"Dangling wire source: {w}"
        assert w["to"] in by_id, f"Dangling wire target: {w}"
        assert w["from"] != w["to"], f"Self-wire: {w}"
        connected.add(w["from"])
        connected.add(w["to"])

    isolated = [oid for oid in by_id if oid not in connected]
    assert not isolated, f"Isolated objects found: {isolated}"


def test_js_engine_propagation_and_compatibility():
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
    getContext(){return new Proxy({},{get:(_,k)=>{if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>({addColorStop(){}});if(k==='measureText')return ()=>({width:10});return ()=>({width:10});}});},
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
assert(W, 'AssimilisWorld exported');

const objA = { id: 't-a', type: 'mcp', title: 'MCP A', ports: { out: { mode: 'out', type: 'json' } } };
const objB = { id: 't-b', type: 'records', title: 'Rec B', ports: { in: { mode: 'in', type: 'table' } } };
const objC = { id: 't-c', type: 'code', title: 'Code C', ports: { trig: { mode: 'in', type: 'signal' } } };
const portsA = W.getObjectPorts(objA);
assert(portsA.in && portsA.out, 'getObjectPorts supplies fallback in/out');
assert(W.wireCompatibility(objA, 'out', objB, 'in').ok, 'json -> table accepted');
assert(W.wireCompatibility(objA, 'out', objC, 'trig').ok, 'json -> signal accepted');
assert(!W.wireCompatibility(objC, 'trig', objA, 'out').ok, 'signal -> out rejected');
assert(!W.wireCompatibility(objB, 'in', objC, 'in').ok, 'in -> in rejected');
assert(W.wireCompatibility(objB, 'in', objC, 'in', true).ok, 'explicit bidirectional accepted');

const st = W.getState();
const byId = Object.fromEntries(st.objects.map(o => [o.id, o]));

// Propagate from domain sources across the entire unified Personal OS graph
const comms = byId['obj-comms-wahgwan'];
comms.commSnap = { status: 'ok', chats: [{ name: 'JPS Alert', channel: 'wa', last_text: 'Bill due Friday', stage: 'new' }] };
W.propagateDownstreamFrom('obj-comms-wahgwan');
W.propagateDownstreamFrom('obj-app-uwi');
W.propagateDownstreamFrom('obj-records-bills');
W.propagateDownstreamFrom('obj-app-quantgent');
W.propagateDownstreamFrom('obj-plugin-openseo');
W.propagateDownstreamFrom('obj-note-master');
W.propagateDownstreamFrom('obj-math-calc');
W.propagateDownstreamFrom('obj-plugin-higgsfield');

const expectedReceivers = [
  'obj-ai-triage',
  'obj-records-crm',
  'obj-ai-ikoa2csf7',
  'obj-ai-inqtpdnvp',
  'obj-sysmap-personal',
  'obj-main-personal',
  'obj-app-bothq',
  'obj-app-opencode',
  'obj-arci-runner',
  'obj-ai-tutor',
  'obj-ppu-study',
  'obj-quiz-study',
  'obj-records-study',
  'obj-automation-bills',
  'obj-records-ledger',
  'obj-plugin-superset',
  'obj-report-finance',
  'obj-ai-marketer',
  'obj-fanout-marketing',
  'obj-doc-deck',
  'obj-app-carmic',
  'obj-records-campaigns',
  'obj-image-creative',
  'obj-graph-plot',
  'obj-code-asci',
  'obj-mpu-memory',
  'obj-tpu-context',
];
const missing = expectedReceivers.filter(id => {
  const o = byId[id];
  return !o || !o._wiredInputs || !Object.keys(o._wiredInputs).length;
});
assert.deepStrictEqual(missing, [], 'Missing propagated inputs on: ' + missing.join(', '));
console.log('JS_OK', JSON.stringify({ objects: st.objects.length, wires: st.wires.length }));
"""
    res = subprocess.run(
        ["node", "-e", js_test],
        env={"PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "NOTES_JS": str(NOTES_JS)},
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Node test failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "JS_OK" in res.stdout, res.stdout


def test_world_runner_bidi_inputs():
    sys.path.insert(0, str(ROOT / "webui"))
    from api import world_runner

    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    levels = world_runner._levels(data)
    bills = next(o for o in data["objects"] if o["id"] == "obj-records-bills")
    auto = next(o for o in data["objects"] if o["id"] == "obj-automation-bills")
    assert bills["id"] in levels
    assert auto["id"] in levels
    inp = world_runner.inputs_of(auto, levels, {})
    assert isinstance(inp, str)


if __name__ == "__main__":
    test_unified_canvas_topology_and_ports()
    test_js_engine_propagation_and_compatibility()
    test_world_runner_bidi_inputs()
    print("ALL UNIFIED PERSONAL OS CANVAS TESTS PASSED")
