"""The Core (the UI reference of 2026-11-17, "the core, fully zoomed out"): the brain depth as one full-screen core.

Every memory and object is a point of light inside it, on one tilted orbit per group, with memories along spokes and a
shell of dashed arcs as big as each group. It listens, thinks, speaks and points; promises are their own orbit and a
due one pulses its node. The geometry is pure (assimilis-core.js exports it for Node); the page's adapter in
assimilis-notes.js gives it the system view's nodes, the state, the readouts and the conversation.
"""
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
CORE = STATIC / "assimilis-core.js"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
HTML = (STATIC / "notes.html").read_text(encoding="utf-8")
TOKENS = (STATIC / "brand" / "assimilis-tokens.css").read_text(encoding="utf-8")
DEPTHS = JS[JS.index("  const DEPTHS = ['room'"):JS.index("  function mainReport(obj)")]
SAY = JS[JS.index("  const CORE_SAY = "):JS.index("  // ---- Promises: kept on the server")]
GRAPH = JS[JS.index("  // The nodes, by orbit:"):JS.index("  function coreBuild() {")]


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _geom(body):
    return _node(f"const C = require({json.dumps(str(CORE))}); const G = C.geom;\n{body}")


def test_the_orbits_go_inner_to_outer_and_every_point_stays_on_its_orbit():
    out = _geom("""
const r = { ids: G.RINGS.map((g) => g.id), radii: G.RINGS.map((g) => g.r), off: 0 };
G.RINGS.forEach((g) => { for (let i = 0; i < 24; i += 1) {
  const p = G.ringPoint(g, i / 24 * Math.PI * 2);
  r.off = Math.max(r.off, Math.abs(Math.hypot(p[0], p[1], p[2]) - g.r)); } });
const g = G.RINGS[0], p = G.ringPoint(g, 1.1, 0.92);
r.scaled = Math.hypot(p[0], p[1], p[2]) / g.r;
console.log(JSON.stringify(r));
""")
    assert out["ids"] == ["promises", "brains", "memory", "tools", "records", "canvas", "server"]
    assert out["radii"] == sorted(out["radii"]) and out["radii"][-1] < 1
    assert out["off"] < 1e-9                       # tilting an orbit never changes its radius
    assert abs(out["scaled"] - 0.92) < 1e-9        # listening draws the rings in


def test_facing_turns_any_point_to_the_front_of_the_core():
    out = _geom("""
const pts = [[0.4, 0.2, 0.5], [-0.7, -0.1, 0.2], [0.1, 0.6, -0.3], [0, 0, 0.9]];
console.log(JSON.stringify(pts.map((p) => { const f = G.facing(p); const q = G.camera(p, f);
  return [Math.abs(q[0]), Math.abs(q[1]), q[2] / Math.hypot(p[0], p[1], p[2])]; })));
""")
    for x, y, z in out:
        assert x < 1e-9 and y < 1e-9 and abs(z + 1) < 1e-9     # straight ahead, nearest the viewer


def test_memories_get_one_point_each_until_the_cap_then_a_fair_share():
    out = _geom("""
const small = G.layout({ memories: [{ store: 'a', count: 640 }, { store: 'b', count: 310 }, { store: 'c', count: 95 }] });
const big = G.layout({ memories: [{ store: 'a', count: 90000 }, { store: 'b', count: 9000 }, { store: 'c', count: 3 }, { store: 'd', count: 0 }] });
const per = (l) => l.points.reduce((m, p) => { m[p.store] = (m[p.store] || 0) + 1; return m; }, {});
const radii = big.points.map((p) => Math.hypot(p.x, p.y, p.z));
console.log(JSON.stringify({ small: per(small), big: per(big), total: big.points.length, cap: G.MAX_MEMORY_POINTS,
  rmin: Math.min(...radii), rmax: Math.max(...radii), share: G.shareOut([{ count: 5 }, { count: 0 }], 10) }));
""")
    assert out["small"] == {"a": 640, "b": 310, "c": 95}
    assert out["total"] <= out["cap"] == 1600
    assert out["big"]["a"] > out["big"]["b"] > out["big"]["c"] >= 1 and "d" not in out["big"]
    assert 0.15 < out["rmin"] and out["rmax"] < 1.06          # inside the core, never on the centre
    assert out["share"] == [5, 0]


def test_each_orbit_is_capped_and_the_shell_is_as_big_as_each_group():
    out = _geom("""
const rings = { tools: Array.from({ length: 500 }, (_, i) => ({ id: 't' + i, label: 'T' + i })),
                promises: [{ id: 'p1', label: 'Call Sam' }], brains: [{ label: 'no id' }] };
const l = G.layout({ rings });
const arcs = G.shellArcs({ tools: 90, promises: 1, memory: 9 });
const len = (a) => a.to - a.from;
console.log(JSON.stringify({ per: l.nodes.reduce((m, n) => { m[n.ring] = (m[n.ring] || 0) + 1; return m; }, {}),
  arcs: arcs.map((a) => [a.id, a.count]), longest: arcs.slice().sort((a, b) => len(b) - len(a))[0].id,
  sliver: Math.min(...arcs.map(len)), sum: arcs.reduce((s, a) => s + len(a), 0) + 0.05 * arcs.length,
  overlap: arcs.some((a, i) => i && a.from < arcs[i - 1].to), empty: G.shellArcs({}),
  zoom: [G.clampZoom(0.2), G.clampZoom(2), G.clampZoom(9)], label: G.LABEL_ZOOM }));
""")
    assert out["per"] == {"promises": 1, "tools": 160}          # nodes without an id are left out
    assert out["arcs"] == [["promises", 1], ["memory", 9], ["tools", 90]]
    assert out["longest"] == "tools" and out["sliver"] > 0.05   # a group of one is still visible
    assert abs(out["sum"] - 2 * math.pi) < 1e-9 and out["overlap"] is False and out["empty"] == []
    assert out["zoom"] == [1, 2, 3.2] and 1 < out["label"] < 3.2


def test_the_colours_come_from_the_tokens_with_the_same_fallbacks():
    out = _geom("""
const tokens = { '--as-core-violet': '#102030', '--as-core-magenta': '#405060', '--as-core-hot': '#ffffff', '--as-core-bg': '#010203' };
const read = (k) => tokens[k] || '';
const a = G.themeColors('violet', read), b = G.themeColors('amber', () => ''), c = G.themeColors('nope', () => '');
console.log(JSON.stringify({ a: [a.line, a.glow, a.hot, a.bg, a.rings[0], a.rings[6]], b: [b.name, b.line, b.glow, b.hot],
  c: c.name, magenta: b.magenta, hex: [G.hexRgb('#e61478'), G.hexRgb('nope')] }));
""")
    assert out["a"] == [[16, 32, 48], [64, 80, 96], [255, 255, 255], [1, 2, 3], [64, 80, 96], [16, 32, 48]]
    assert out["b"] == ["amber", [232, 137, 42], [255, 179, 71], [255, 244, 224]]
    assert out["c"] == "violet" and out["magenta"] == [230, 20, 120]
    assert out["hex"] == [[230, 20, 120], None]
    for name in ("bg", "violet", "magenta", "hot", "amber", "amber-glow", "amber-hot", "cyan", "cyan-glow", "cyan-hot"):
        assert re.search(rf"--as-core-{name}: #[0-9a-f]{{6}};", TOKENS), name


def test_saying_a_node_finds_the_closest_name():
    out = _node("""
let coreView = { nodes: () => [{ id: 'tool:sales', label: 'Sales tracker' }, { id: 'tool:sales-old', label: 'Sales tracker (old)' },
  { id: 'mem', label: 'Memory' }, { id: 'promise:1', label: 'Call Sam' }] };
const picked = [];
const coreWanted = () => true, coreSysmap = () => null, smRt = () => ({ byId: new Map() });
const corePick = (n) => picked.push(n.id);
""" + SAY + """
const r = { phrases: ['open the sales tracker', 'Show me Memory.', 'where is call sam?', 'point at memory', 'tell me a joke',
  'open nothing-like-this'].map((t) => coreSay(t)), picked };
console.log(JSON.stringify(r));
""")
    assert out["phrases"] == ["Opened Sales tracker", "There: Memory", "There: Call Sam", "There: Memory", "", ""]
    assert out["picked"] == ["tool:sales", "mem", "promise:1", "mem"]        # the shorter, closer name wins


def test_the_system_view_s_stars_land_on_their_orbits_with_promises_and_memories():
    out = _node("""
const objs = { a1: { id: 'a1', type: 'ai', busy: true }, r1: { id: 'r1', type: 'records' }, n1: { id: 'n1', type: 'notes' } };
const getObject = (id) => objs[id] || null;
const rt = { nodes: [
  { id: 'core', kind: 'core' }, { id: 'hub:tools', kind: 'hub', group: 'tools' }, { id: 'srv', kind: 'hub', group: 'server', label: 'Server' },
  { id: 'srv:none', group: 'server' }, { id: 'tool:x', group: 'tools', label: 'X' }, { id: 'store:s', group: 'memory', label: 'Notes' },
  { id: 'mem:1', group: 'memory', label: 'a memory' }, { id: 'conv:c', group: 'convos', label: 'Chat' },
  { id: 'obj:a1', group: 'world', objId: 'a1', label: 'Brain' }, { id: 'obj:r1', group: 'world', objId: 'r1', label: 'Sales' },
  { id: 'obj:n1', group: 'world', objId: 'n1', label: 'Notes page' }, { id: 'obj:gone', group: 'world', objId: 'gone' }], sig: 's' };
const smRt = () => rt, smWorldSig = () => 's', sysmapBuildGraph = () => {};
const CORE_RECORDS = new Set(['records', 'people', 'hq']);
const corePromises = [{ id: 'p1', text: 'Call Sam', due: 0 }, { id: 'p2', text: 'Old', done: true }];
const memStoresCache = [{ store: 's', name: 'Notes', count: 12 }];
const coreWhen = () => 'today';
""" + GRAPH + """
const g = coreGraph({});
const ids = {}; Object.keys(g.rings).forEach((k) => { ids[k] = g.rings[k].map((n) => n.id); });
console.log(JSON.stringify({ ids, busy: g.rings.brains.find((n) => n.id === 'obj:a1').busy, memories: g.memories }));
""")
    assert out["ids"] == {"promises": ["promise:p1"], "brains": ["conv:c", "obj:a1"], "memory": ["store:s"],
                          "tools": ["tool:x"], "records": ["obj:r1"], "canvas": ["obj:n1"], "server": ["srv"]}
    assert out["busy"] is True
    assert out["memories"] == [{"store": "s", "label": "Notes", "count": 12}]


def test_a_depth_asked_for_while_the_tab_is_not_drawn_still_happens_once():
    out = _node("""
let maximizedObjId = null, maximizedSide = true, rendered = 0;
const state = { objects: [] };
const getObject = (id) => state.objects.find((o) => o.id === id) || null;
const renderAllObjects = () => { rendered += 1; };
const saveWorld = () => {}, syncActiveInputToState = () => {};
const AssimilisWorld = { spawnObject(type) { const o = { id: type + (state.objects.length + 1), type }; state.objects.push(o); return o; } };
const matchMedia = () => ({ matches: false });
let held = null, rejected = false;
const document = { addEventListener() {}, querySelectorAll: () => [],
  documentElement: { setAttribute() {}, removeAttribute() {}, toggleAttribute() {} },
  // a hidden tab: the update is held until the page is drawn again, and ready rejects
  startViewTransition(cb) { held = cb; return { finished: Promise.resolve(), ready: Promise.reject(new Error('hidden')).catch((e) => { rejected = true; throw e; }) }; } };
""" + DEPTHS + """
(async () => {
  const r = { went: depthGo('brain'), before: [depthNow(), rendered] };
  await new Promise((x) => setTimeout(x, 700));
  r.after = [depthNow(), rendered];
  held(); r.late = rendered;                     // the held update running later changes nothing more
  r.rejected = rejected;
  console.log(JSON.stringify(r));
})();
""")
    assert out["went"] is True and out["before"] == ["canvas", 0]
    assert out["after"] == ["brain", 1] and out["late"] == 1 and out["rejected"] is True


def test_the_page_loads_the_core_and_hands_it_the_brain_depth():
    assert HTML.index('src="assimilis-core.js?v=') < HTML.index('src="assimilis-notes.js?v=')
    version = re.search(r'assimilis-notes\.js\?v=([0-9.]+)"', HTML).group(1)
    assert f'assimilis-core.js?v={version}"' in HTML
    for worker in ("service_worker.js", "sw.js"):
        assert f"assimilis-core.js?v={version}'" in (STATIC / worker).read_text(encoding="utf-8")
    assert "o.type === 'sysmap' && !maximizedSide" in JS[JS.index("  function coreWanted() {"):][:300]
    assert "try { coreSync(); } catch (e) {" in JS
    build = JS[JS.index("  function coreBuild() {"):JS.index("  function mountCore() {")]
    assert "catch (e) { coreEl.remove(); coreEl = null; coreView = null; throw e; }" in build
    # what the helper reads lights the same stars in the Core, and its voice beats the core
    assert "if (typeof coreLit === 'function') coreLit(objId, ids);" in JS and "coreView.beat(0.7)" in JS
    assert "objId !== maximizedObjId" in JS[JS.index("  function coreLit(objId, ids) {"):][:200]
    # the prompt bar stays the Core's input: a node's name pulls it forward before the message goes anywhere
    submit = JS[JS.index("  async function submitCommand("):][:4000]
    assert submit.index("coreSay(") < submit.index("runLocalCommand(")
    assert "promisesScan(" in submit


def test_the_chrome_fades_at_full_zoom_out_and_the_core_respects_reduced_motion():
    assert re.search(r':root\[data-core="on"\][^{]*\.aw-topbar', CSS)
    assert re.search(r':root\[data-core="on"\]\[data-core-chrome="on"\][^{]*\.aw-topbar', CSS)
    assert "body.core-on:not(.core-panel) .aw-cmd-panel" in CSS
    card = CSS[CSS.index(".core-card {"):][:400]
    assert "top: min(calc(20% + 184px), calc(100% - 300px)); right: 20px;" in card    # under the readouts, never over them
    assert "@media (prefers-reduced-motion: reduce)" in CSS[CSS.index(".core-layer"):]
    src = CORE.read_text(encoding="utf-8")
    assert "if (reduced()) return;" in src                      # no frame loop: a still picture, redrawn on state
    assert "ctx.globalCompositeOperation = 'lighter';" in src   # additive light
    assert "eyeHost.style.visibility = 'hidden';" in src and "eyeHost.style.visibility = '';" in src
