"""End-to-end verification of Assimilis Object World canvas wires, port compatibility, and data propagation."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOTES_JS = ROOT / "server" / "static" / "assimilis-notes.js"
DEFAULT_CANVAS = Path("/root/.local/state/assimilis-webui/world_canvases/default.json")


def test_canvas_topology_and_ports():
    assert DEFAULT_CANVAS.exists(), f"Missing canvas file: {DEFAULT_CANVAS}"
    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    objects = data.get("objects", [])
    wires = data.get("wires", [])

    by_id = {o["id"]: o for o in objects}
    assert len(objects) == 16, f"Expected 16 objects, got {len(objects)}"
    assert len(wires) >= 21, f"Expected >= 21 wires, got {len(wires)}"

    connected = set()
    for w in wires:
        assert w["from"] in by_id, f"Dangling wire source: {w}"
        assert w["to"] in by_id, f"Dangling wire target: {w}"
        assert w["from"] != w["to"], f"Self-wire: {w}"
        connected.add(w["from"])
        connected.add(w["to"])

    isolated = [oid for oid in by_id if oid not in connected]
    assert not isolated, f"Isolated objects found: {isolated}"

    def has_edge(a, b, bidi=False):
        for w in wires:
            if w["from"] == a and w["to"] == b and (not bidi or w.get("bidirectional")):
                return True
            if w.get("bidirectional") and w["from"] == b and w["to"] == a:
                return True
        return False

    assert has_edge("obj-comms-7joio9jw1", "obj-ai-faqlrvjw1"), "Wha Gwan -> Triage missing"
    assert has_edge("obj-plugin-fbb6jyjw1", "obj-ai-faqlrvjw1"), "Chatwoot -> Triage missing"
    assert has_edge("obj-ai-faqlrvjw1", "obj-ai-6lxk6ajw1"), "Triage -> Support missing"
    assert has_edge("obj-ai-faqlrvjw1", "obj-ai-j8f3lqjw1"), "Triage -> Partnerships missing"
    assert has_edge("obj-ai-6lxk6ajw1", "obj-records-bnv9krjw1"), "Support -> CRM missing"
    assert has_edge("obj-ai-j8f3lqjw1", "obj-records-bnv9krjw1"), "Partnerships -> CRM return wire missing"
    assert has_edge("obj-ai-q5lnna0n3", "obj-records-bnv9krjw1"), "Urgent Drafter -> CRM missing"
    assert has_edge("obj-records-bnv9krjw1", "obj-automation-5yc7fljw2"), "CRM -> Automation missing"
    assert has_edge("obj-records-bnv9krjw1", "obj-report-xaqq9wjw2"), "CRM -> Report missing"
    assert has_edge("obj-ai-ikoa2csf7", "obj-records-bnv9krjw1", bidi=True), "AI Brain <-> CRM bidi missing"
    assert has_edge("obj-ai-ikoa2csf7", "obj-ai-faqlrvjw1", bidi=True), "AI Brain <-> Triage bidi missing"
    assert has_edge("obj-ai-inqtpdnvp", "obj-ai-ikoa2csf7", bidi=True), "Core <-> AI Brain bidi missing"
    assert has_edge("obj-sysmap-7ca91qff6", "obj-ai-inqtpdnvp", bidi=True), "Memory <-> Core bidi missing"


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
    getContext(){return new Proxy({},{get:()=>()=>({width:10})});},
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

const check = (() => {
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

  // Simulate data propagation from Wha Gwan across the entire Communication graph
  const st = W.getState();
  const byId = Object.fromEntries(st.objects.map(o => [o.id, o]));
  const comms = byId['obj-comms-7joio9jw1'];
  comms.commSnap = { status: 'ok', chats: [{ name: 'Alice', channel: 'wa', last_text: 'Need enterprise pricing', stage: 'new' }] };
  W.propagateDownstreamFrom('obj-comms-7joio9jw1');

  const expectedReceivers = [
    'obj-ai-faqlrvjw1',
    'obj-ai-6lxk6ajw1',
    'obj-ai-j8f3lqjw1',
    'obj-records-bnv9krjw1',
    'obj-automation-5yc7fljw2',
    'obj-report-xaqq9wjw2',
    'obj-ai-q5lnna0n3',
    'obj-ai-t3at75k7a',
    'obj-ai-ikoa2csf7',
    'obj-app-jinqmk7l1',
    'obj-ai-inqtpdnvp',
    'obj-sysmap-7ca91qff6',
    'obj-main-9jrlwvtha'
  ];
  const missing = expectedReceivers.filter(id => {
    const o = byId[id];
    return !o || !o._wiredInputs || !Object.keys(o._wiredInputs).length;
  });
  // Verify connectObjects() + saveWorld() persistence
  const connOk = W.connectObjects('obj-note-gsd85jjw1', 'obj-ai-ikoa2csf7', 'out', 'in', false);
  assert(connOk === true, 'connectObjects should succeed for Note -> AI Brain');
  const savedRaw = sandbox.localStorage.getItem('assimilis_world_state_v0_10');
  assert(savedRaw && savedRaw.includes('obj-note-gsd85jjw1'), 'saveWorld persisted new wire to localStorage');

  return { missing, totalObjects: st.objects.length, totalWires: st.wires.length };
})();

assert.deepStrictEqual(check.missing, [], 'Missing propagated inputs on: ' + check.missing.join(', '));
console.log('JS_OK', JSON.stringify(check));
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
    sys.path.insert(0, str(ROOT / "server"))
    from api import world_runner

    raw = json.loads(DEFAULT_CANVAS.read_text(encoding="utf-8"))
    data = json.loads(raw["data"]) if isinstance(raw.get("data"), str) else raw["data"]
    levels = world_runner._levels(data)
    crm = next(o for o in data["objects"] if o["id"] == "obj-records-bnv9krjw1")
    auto = next(o for o in data["objects"] if o["id"] == "obj-automation-5yc7fljw2")
    assert crm["id"] in levels
    assert auto["id"] in levels
    # Even if CRM has 0 rows yet, inputs_of should traverse wires without error
    inp = world_runner.inputs_of(auto, levels, {})
    assert isinstance(inp, str)


if __name__ == "__main__":
    test_canvas_topology_and_ports()
    test_js_engine_propagation_and_compatibility()
    test_world_runner_bidi_inputs()
    print("ALL CANVAS WIRE TESTS PASSED")
