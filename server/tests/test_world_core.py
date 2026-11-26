"""The Core (the UI reference of 2026-11-17, "the core, fully zoomed out"): the brain depth as one full-screen core.

Every memory and object is a point of light inside it, on one tilted orbit per group and a thinner one per sub-group,
with every memory a point on a spoke, the system view's links as lines through the core, and three rings of dashed arcs
(groups, sub-groups, memory stores) as big as what they count. It listens, thinks, speaks and points; promises are their own orbit and a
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
GRAPH = JS[JS.index("  // A promise's day, for its sub-group orbit."):JS.index("  function coreBuild() {")]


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
const spokes = small.spokes.reduce((m, k) => { m[k.store] = (m[k.store] || 0) + 1; return m; }, {});
const per = (l) => l.points.reduce((m, p) => { m[p.store] = (m[p.store] || 0) + 1; return m; }, {});
const radii = big.points.map((p) => Math.hypot(p.x, p.y, p.z));
console.log(JSON.stringify({ small: per(small), big: per(big), total: big.points.length, cap: G.MAX_MEMORY_POINTS,
  rmin: Math.min(...radii), rmax: Math.max(...radii), share: G.shareOut([{ count: 5 }, { count: 0 }], 10), spokes,
  per: G.SPOKE_POINTS }));
""")
    assert out["small"] == {"a": 640, "b": 310, "c": 95}
    assert out["total"] <= out["cap"] == 4000
    assert out["big"]["a"] > out["big"]["b"] > out["big"]["c"] >= 1 and "d" not in out["big"]
    assert 0.15 < out["rmin"] and out["rmax"] < 1.06          # inside the core, never on the centre
    assert out["share"] == [5, 0]
    # one spoke per SPOKE_POINTS memories of a store
    assert out["spokes"] == {k: -(-n // out["per"]) for k, n in {"a": 640, "b": 310, "c": 95}.items()}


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


def test_each_sub_group_has_its_own_orbit_inside_its_group_s_band():
    out = _geom("""
const sub = (ring, n, subs) => Array.from({ length: n }, (_, i) => ({ id: ring + i, label: ring + i, sub: subs[i % subs.length] }));
const rings = { server: sub('s', 12, ['Web', 'Gateway', 'Jobs', 'Memory']), tools: sub('t', 6, ['Live']),
  canvas: sub('c', 20, Array.from({ length: 11 }, (_, i) => 'g' + i)), promises: [{ id: 'p', label: 'p' }] };
const l = G.layout({ rings });
const orbit = new Map(G.RINGS.map((g) => [g.id, g]).concat(l.orbits.map((o) => [o.id, o])));
const off = Math.max(...l.nodes.map((n) => { const o = orbit.get(n.orbit), p = G.ringPoint(o, n.theta0);
  return Math.abs(Math.hypot(p[0], p[1], p[2]) - o.r); }));
const band = {}; l.orbits.forEach((o) => { const b = band[o.ring] || (band[o.ring] = [9, 0]); b[0] = Math.min(b[0], o.r); b[1] = Math.max(b[1], o.r); });
const step = G.RINGS.slice(1).map((g, i) => g.r - G.RINGS[i].r);
console.log(JSON.stringify({ orbits: l.orbits.map((o) => [o.ring, o.sub]), off, band, step: Math.min(...step),
  onMain: l.nodes.filter((n) => n.orbit === n.ring).map((n) => n.ring).sort().filter((r, i, a) => a.indexOf(r) === i),
  subs: l.subs.server, canvasSubs: l.subs.canvas.length, max: G.MAX_SUBS, half: G.SUB_STEP * (G.MAX_SUBS - 1) / 2 }));
""")
    assert [o for o in out["orbits"] if o[0] == "server"] == [["server", s] for s in ("Web", "Gateway", "Jobs", "Memory")]
    assert sum(1 for r, _ in out["orbits"] if r == "canvas") == out["max"] == 8        # capped per group
    assert out["off"] < 1e-9                                  # every node sits on its own orbit
    assert out["onMain"] == ["canvas", "promises", "tools"]   # one sub-group alone, none, or past the cap: the group's orbit
    assert out["subs"] == [{"id": s, "label": s, "count": 3} for s in ("Web", "Gateway", "Jobs", "Memory")]
    assert out["canvasSubs"] == 11                            # the arcs still count every sub-group
    assert 2 * out["half"] < out["step"]                       # two groups' bands never meet


def test_the_inner_arcs_split_each_group_and_the_stores_and_the_links_are_real():
    out = _geom("""
const arcs = G.shellArcs({ server: 12, tools: 6 });
const subs = G.subArcs(arcs, { server: [{ id: 'a', label: 'A', count: 9 }, { id: 'b', label: 'B', count: 3 }] });
const inside = subs.every((s) => { const a = arcs.find((x) => x.id === s.ring); return s.from >= a.from - 1e-9 && s.to <= a.to + 1e-9; });
const stores = G.storeArcs([{ store: 'n', label: 'Notes', count: 600 }, { store: 'c', label: 'Clients', count: 200 }, { store: 'z', count: 0 }]);
const len = (a) => a.to - a.from;
const l = G.layout({ rings: { server: [{ id: 'x', label: 'x' }, { id: 'y', label: 'y' }] }, links: [
  { a: 'x', b: 'y', kind: 'contains' }, { a: 'x', b: 'gone' }, { a: 'x', b: 'x' }, { a: 'y', b: 'x', kind: 'flow' }] });
console.log(JSON.stringify({ subs: subs.map((s) => [s.ring, s.label, s.count]), inside, ratio: len(subs[1]) / len(subs[2]),
  stores: stores.map((s) => [s.id, s.label, s.count]), sratio: len(stores[0]) / len(stores[1]), links: l.links,
  desk: G.frame(1440, 900), phone: G.frame(375, 812), shell: G.SHELL_R, inner: [G.INNER_R, G.STORE_R] }));
""")
    assert out["subs"] == [["tools", "Tools", 6], ["server", "A", 9], ["server", "B", 3]]   # no sub-groups: one arc
    assert out["inside"] is True and 2.5 < out["ratio"] < 3.5   # inside the group's arc, as long as each is big
    assert out["stores"] == [["n", "Notes", 600], ["c", "Clients", 200]] and 2.5 < out["sratio"] < 3.5
    assert out["links"] == [{"a": "x", "b": "y", "kind": "contains"}, {"a": "y", "b": "x", "kind": "flow"}]
    shell = 2 * out["desk"]["R"] * out["shell"] / 900
    assert 0.78 <= shell <= 0.86                                # the core fills about 80% of the height
    assert 2 * out["phone"]["R"] * out["shell"] <= 375          # and fits a phone's width
    assert out["phone"]["cy"] - out["phone"]["R"] * out["shell"] > 160      # under the phone's readouts
    assert out["shell"] > out["inner"][0] > 0.95 and 0.27 < out["inner"][1] < 0.42   # inside the shell, close round the centre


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
const TYPE_META = { records: { label: 'Records' }, notes: { label: 'Notes' } };
const rt = { nodes: [
  { id: 'core', kind: 'core' }, { id: 'hub:tools', kind: 'hub', group: 'tools' }, { id: 'srv', kind: 'hub', group: 'server', label: 'Server', parent: 'core' },
  { id: 'srv:web', group: 'server', label: 'Web app', parent: 'srv' },
  { id: 'srv:none', group: 'server' }, { id: 'tool:x', group: 'tools', label: 'X', state: 'ok' }, { id: 'tool:y', group: 'tools', label: 'Y' },
  { id: 'store:s', group: 'memory', label: 'Notes', storeId: 's' },
  { id: 'mem:1', group: 'memory', label: 'a memory' }, { id: 'conv:c', group: 'convos', label: 'Chat' },
  { id: 'obj:a1', group: 'world', objId: 'a1', label: 'Brain' }, { id: 'obj:r1', group: 'world', objId: 'r1', label: 'Sales' },
  { id: 'grp:g', kind: 'hub', group: 'world', label: 'Launch' },
  { id: 'obj:n1', group: 'world', objId: 'n1', label: 'Notes page', parent: 'grp:g' }, { id: 'obj:gone', group: 'world', objId: 'gone' }], sig: 's',
  links: [{ a: 'srv', b: 'srv:web', kind: 'contains' }, { a: 'tools', b: 'tool:x', kind: 'contains' }, { a: 'obj:a1', b: 'obj:n1', kind: 'wire' },
    { a: 'tool:x', b: 'srv:web', kind: 'runs' }] };
rt.byId = new Map(rt.nodes.map((n) => [n.id, n]));
const smRt = () => rt, smWorldSig = () => 's', sysmapBuildGraph = () => {};
const CORE_RECORDS = new Set(['records', 'people', 'hq']);
const corePromises = [{ id: 'p1', text: 'Call Sam', due: 0 }, { id: 'p2', text: 'Old', done: true },
  { id: 'p3', text: 'Ship it', due: Date.now() / 1000 + 60 }];
const memStoresCache = [{ store: 's', name: 'Notes', count: 12 }];
const coreWhen = () => 'today';
""" + GRAPH + """
const g = coreGraph({});
const ids = {}, subs = {};
Object.keys(g.rings).forEach((k) => { ids[k] = g.rings[k].map((n) => n.id); subs[k] = g.rings[k].map((n) => n.sub); });
console.log(JSON.stringify({ ids, subs, busy: g.rings.brains.find((n) => n.id === 'obj:a1').busy, memories: g.memories,
  store: g.rings.memory[0].store, links: g.links }));
""")
    assert out["ids"] == {"promises": ["promise:p1", "promise:p3"], "brains": ["conv:c", "obj:a1"], "memory": ["store:s"],
                          "tools": ["tool:x", "tool:y"], "records": ["obj:r1"], "canvas": ["obj:n1"], "server": ["srv", "srv:web"],
                          "external": []}
    assert out["busy"] is True
    assert out["memories"] == [{"store": "s", "label": "Notes", "count": 12}]
    # each node's sub-group: a promise's day, a tool's state, a server part, a canvas group, a kind of record
    p3_day = out["subs"]["promises"][1]
    assert out["subs"]["promises"][0] == "No time set" and p3_day in ("Due today", "This week")
    assert out["subs"]["tools"] == ["Reporting live", "Ready to add"] and out["subs"]["server"] == ["Server", "Server"]
    assert out["subs"]["canvas"] == ["Launch"] and out["subs"]["records"] == ["Records"]
    assert out["subs"]["brains"] == ["Conversations", "On this canvas"] and out["store"] == "s"
    # only links with both ends in the Core (the tools hub is not in it)
    assert out["links"] == [{"a": "srv", "b": "srv:web", "kind": "contains"}, {"a": "obj:a1", "b": "obj:n1", "kind": "wire"},
                            {"a": "tool:x", "b": "srv:web", "kind": "runs"}]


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
    # the bloom: drawn again at a quarter of the size, blurred (or a soft cross without a canvas filter), added back
    assert "const BLOOM_DIV = 4;" in src and "blur: typeof bctx.filter === 'string'" in src
    assert "ctx.drawImage(B.b, 0, 0, S.w, S.h);" in src
    # idle frames slow down when a frame costs more
    assert "Math.min(400, Math.max(IDLE_MS, Math.round(S.stats.recent * 12)))" in src
    assert "eyeHost.style.visibility = 'hidden';" in src and "eyeHost.style.visibility = '';" in src


def test_the_prompt_bar_takes_the_core_s_accent():
    marks = JS[JS.index("  function coreThemeMarks() {"):][:900]
    assert "document.documentElement.dataset.coreTheme = now;" in marks
    for theme in ("amber", "cyan"):
        rule = re.search(r':root\[data-core="on"\]\[data-core-theme="%s"\] \{([^}]*)\}' % theme, CSS)
        assert rule and f"--core-glow: var(--as-core-{theme}-glow)" in rule.group(1) and "--core-on: var(--as-core-bg)" in rule.group(1)
    send = re.search(r'body\.core-on \.aw-cmd-send \{([^}]*)\}', CSS).group(1)
    assert "var(--core-line), var(--core-glow)" in send and "color: var(--core-on);" in send
    assert "accent" not in send                                 # not the canvas's green
    assert re.search(r'body\.core-on \.aw-cmd-bar:focus-within \{[^}]*var\(--core-glow\)', CSS)
