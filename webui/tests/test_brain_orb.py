"""DAOP Phase 7, slice 4 (2026-11-17): the helper's voice orb at the brain's centre, and the stars a reply used.
The core star is the same Assimilis eye as the prompt bar's mic. It listens, thinks and speaks with the helper, and
follows the core as the view pans and zooms. When a reply finishes, the stars it named or touched light up in the eye's
magenta, with a beam from the orb, for 12 seconds. A line in the brain's stats names them for screen readers."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
START = JS.index("  // ---- The helper at the brain's centre (DAOP Phase 7, slice 4) ----")
SECTION = JS[START:JS.index("  let smLogo = null;", START)]
STAT = JS[JS.index("  function smLitStatHtml(obj) {"):JS.index("  function buildSysmapBodyHtml(obj) {")]
ESC = JS[JS.index("  function escHtml(s) {"):JS.index("  // A value inside a quoted string in an inline handler")]

HARNESS = ESC + """
const smRuntime = new Map(), calls = { chrome: [], kick: [], mounts: [] };
let orbNow = 'idle';
const orbStateNow = () => orbNow;
const getObject = (id) => (id === 'gone' ? null : { id });
const updateSysmapChrome = (o) => calls.chrome.push(o.id);
const sysmapKick = (o) => calls.kick.push(o.id);
const hosts = {};
function makeHost(id) { return hosts[id] = { id, textContent: 'x', style: {}, querySelector: () => ({ setAttribute() {} }) }; }
const document = { getElementById: (id) => hosts[id] || null, documentElement: {} };
function getComputedStyle() { return { getPropertyValue: () => ' #e61478 ' }; }
function matchMedia() { return { matches: false }; }
const window = { AssimilisEye: { mount(host, opts) { const eye = { host, opts, thinking: null, mood: null,
  setThinking(b) { this.thinking = b; }, setMood(m) { this.mood = m; } }; calls.mounts.push(eye); return eye; } } };
""" + SECTION + STAT + """
function rtWith(nodes) {
  const rt = { nodes, byId: new Map(nodes.map((n) => [n.id, n])) };
  return rt;
}
const NODES = [
  { id: 'core', label: 'Assimilis', kind: 'core' },
  { id: 'tools', label: 'Tools', kind: 'hub' },
  { id: 'obj:ai1', label: 'Research brain', kind: 'leaf', objId: 'ai1' },
  { id: 'obj:o1', label: 'Invoice tracker', kind: 'leaf', objId: 'obj-7f3a' },
  { id: 'obj:o2', label: 'Note', kind: 'leaf', objId: 'obj-99' },
  { id: 'obj:o3', label: 'Tax', kind: 'leaf', objId: 'obj-3' },
  { id: 'conv:c1', label: 'Weekly plan', kind: 'leaf', convId: 'conv-1' },
  { id: 'store:s1', label: 'Client list', kind: 'leaf', storeId: 'clients-db' },
  { id: 'tool:gmail', label: 'Gmail', kind: 'leaf', appId: 'gmail' },
  { id: 'obj:o4', label: '<img src=x onerror=alert(1)>', kind: 'leaf', objId: 'obj-evil' },
];
"""


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_the_stars_a_reply_used():
    out = _node(HARNESS + """
    const rt = rtWith(NODES);
    const text = 'I updated the invoice tracker and checked clients-db. Also a note about Tax, and gmailbox is not Gmail? ' +
      'obj-7f3ab is not obj-7f3a.';
    const used = smUsedIds(rt, text, { id: 'ai1', title: 'Research brain' });
    const plain = smUsedIds(rt, 'nothing here', null);
    const many = rtWith([{ id: 'core', kind: 'core' }].concat(Array.from({ length: 40 }, (_, i) => ({ id: 'obj:' + i, label: 'Project number ' + i, kind: 'leaf' }))));
    const capped = smUsedIds(many, Array.from({ length: 40 }, (_, i) => 'Project number ' + i).join(', '), null);
    const conv = smUsedIds(rt, 'see the weekly plan', { id: 'c1', isConversation: true, title: 'Weekly plan' });
    console.log(JSON.stringify({ used, plain, capped: capped.length, conv }));
    """)
    # its own brain first, then the stars named (by name or id); short names and words like "Note" don't count
    assert out["used"] == ["obj:ai1", "obj:o1", "store:s1", "tool:gmail"]
    assert out["plain"] == []
    assert out["capped"] == 24
    assert out["conv"] == ["conv:c1"]


def test_a_finished_reply_lights_every_brain_view_and_names_them():
    out = _node(HARNESS + """
    smRuntime.set('b1', rtWith(NODES));
    smRuntime.set('b2', rtWith([{ id: 'core', kind: 'core' }]));       // nothing to light here
    smRuntime.set('gone', rtWith(NODES));                              // its object was deleted
    const before = Date.now();
    const n = smLightFromReply({ id: 'zz', title: 'Helper <b>' }, {
      content: '<think>the Client list</think>Done: the invoice tracker and the <img src=x onerror=alert(1)> card.',
      tools: [{ name: 'gmail', arg: 'send a draft' }] });
    const rt = smRuntime.get('b1');
    const lit = Array.from(rt.lit.ids);
    const stat = smLitStatHtml({ id: 'b1' });
    const errorReply = smLightFromReply({ id: 'zz' }, { error: 'x', content: 'invoice tracker' });
    rt.lit.until = Date.now() - 1;
    const afterExpiry = smLitStatHtml({ id: 'b1' });
    console.log(JSON.stringify({ n, lit, until: smRuntime.get('gone').lit ? 1 : 0, stat, chrome: calls.chrome, kick: calls.kick,
      errorReply, afterExpiry, expired: rt.lit === null, b2: smRuntime.get('b2').lit || null, window12: true }));
    """)
    assert out["lit"] == ["obj:o1", "tool:gmail", "obj:o4"]           # the thinking text doesn't count
    assert out["n"] == 6                                                 # 3 in b1 and 3 in the deleted one's view
    assert out["chrome"] == ["b1"] and out["kick"] == ["b1"]             # only views whose object still exists redraw
    stat = out["stat"]
    assert 'class="sm-stat eye" role="status"' in stat
    assert "Helper &lt;b&gt; used: Invoice tracker, Gmail, &lt;img src=x onerror=alert(1)&gt;" in stat
    assert "<img" not in stat and "<b>" not in stat
    assert out["errorReply"] == 0
    assert out["afterExpiry"] == "" and out["expired"] is True
    assert out["b2"] is None


def test_the_orb_mounts_once_follows_the_core_and_mirrors_the_helper():
    out = _node(HARNESS + """
    const rt = rtWith(NODES);
    makeHost('sm-orb-b1');
    orbNow = 'speaking';
    const first = smOrbMount({ id: 'b1' }, rt);
    const again = smOrbMount({ id: 'b1' }, rt);
    const mood1 = first.mood, think1 = first.thinking;
    smRuntime.set('b1', rt);
    orbNow = 'thinking'; smOrbsSync();
    const think2 = first.thinking, mood2 = first.mood;
    smOrbPlace(rt, 200, 150, 20);
    const s1 = Object.assign({}, rt.orbHost.style);
    rt.orbHost.style.width = 'touched'; smOrbPlace(rt, 200, 150, 20);
    const untouched = rt.orbHost.style.width;
    smOrbPlace(rt, 10, 10, 1); const small = rt.orbHost.style.width;
    smOrbPlace(rt, 10, 10, 500); const big = rt.orbHost.style.width;
    makeHost('sm-orb-b1');                                // the card was redrawn: a new host
    const remount = smOrbMount({ id: 'b1' }, rt) !== first;
    const none = smOrbMount({ id: 'nope' }, rtWith([]));
    console.log(JSON.stringify({ same: first === again, mounts: calls.mounts.length, opts: calls.mounts[0].opts, mood1, think1,
      think2, mood2, s1, untouched, small, big, remount, none, cleared: hosts['sm-orb-b1'].textContent }));
    """)
    assert out["same"] is True and out["opts"] == {"look": "orb", "hud": True, "idleStill": True}
    assert out["mood1"] == "speaking" and out["think1"] is False
    assert out["think2"] is True and out["mood2"] == ""
    assert out["s1"] == {"width": "68px", "height": "68px", "transform": "translate(166px,116px)"}
    assert out["untouched"] == "touched"                                  # unchanged position: the style isn't touched
    assert out["small"] == "40px" and out["big"] == "140px"
    assert out["remount"] is True and out["mounts"] == 2
    assert out["none"] is None
    assert out["cleared"] == ""


def test_wired_into_the_brain():
    assert "try { smLightFromReply(aiObj, assistantMsg); } catch (_) {" in JS          # every finished reply
    assert "try { smOrbsSync(); } catch (_) {" in JS                                   # follows the mic's orb
    assert '<div class="sm-orb" id="sm-orb-${obj.id}" aria-hidden="true"></div>' in JS
    assert "if (smOrbMount(obj, rt)) { ctx.restore(); return; }" in JS                # the logo stays as the fallback
    assert "rt.dragNode || !!rt.lit ||" in JS                                          # keeps drawing while lit, then stops
    assert "const pr = r + 5 + (still ? 1.5 : 3 * (0.5 + 0.5 * Math.sin(t * 3)));" in JS   # no pulse with reduced motion
    assert "#e61478" not in SECTION                                                    # the colour comes from the tokens
    orb = CSS[CSS.index(".sm-orb {"):CSS.index("}", CSS.index(".sm-orb {"))]
    assert "pointer-events: none" in orb
    assert ".sm-stage { position: relative; flex: 1; min-height: 0; background: var(--as-stage-bg); overflow: hidden;" in CSS   # the orb sits on the dark stage
    assert ".sm-stat.eye {" in CSS and "var(--as-brand-magenta)" in CSS


DRAW = JS[JS.index("  const SM_SAFE_COLOR"):JS.index("  // Frame the whole galaxy in view")]


def test_the_brain_draws_with_the_orb_and_lit_stars():
    """Runs the real sysmapDraw on a stand-in canvas: lit stars, their beams, the orb placed over the core."""
    out = _node(ESC + """
    const smRuntime = new Map(), calls = { chrome: 0, strokes: [] };
    const orbStateNow = () => 'idle', getObject = (id) => ({ id }), sysmapKick = () => {};
    const updateSysmapChrome = () => { calls.chrome += 1; };
    const STATE_COLORS = { active: 'green', down: 'red', warning: 'amber', ok: 'green', off: 'grey' };
    const SM_GROUP_COLORS = { core: 'g', world: 'w', tools: 't' };
    const state = { zoom: 1 }; let maximizedObjId = null;
    const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 })
      : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'stroke' ? () => calls.strokes.push(o.strokeStyle) : () => {}),
      set: (o, k, v) => { o[k] = v; return true; } });
    const canvas = { clientWidth: 400, clientHeight: 300, width: 0, height: 0, getContext: () => ctx };
    const hosts = { 'sm-canvas-b1': canvas };
    const orbHost = { textContent: '', style: {}, querySelector: () => null };
    const document = { getElementById: (id) => (id === 'sm-orb-b1' ? orbHost : hosts[id] || null), documentElement: {} };
    function getComputedStyle() { return { getPropertyValue: () => '#e61478' }; }
    function matchMedia() { return { matches: true }; }
    const window = { devicePixelRatio: 1, AssimilisEye: { mount: () => ({ setThinking() {}, setMood() {} }) } };
    function Image() { this.complete = false; }
    """ + DRAW + """
    const nodes = [
      { id: 'core', label: 'Assimilis', kind: 'core', group: 'core', x: 0, y: 0, r: 20 },
      { id: 'obj:o1', label: 'Invoice tracker', kind: 'leaf', group: 'world', x: 80, y: 40, r: 6, objId: 'o1' },
      { id: 'obj:o2', label: 'Other', kind: 'leaf', group: 'world', x: -80, y: 40, r: 6, state: 'active' },
    ];
    const rt = { nodes, links: [{ a: 'core', b: 'obj:o1', kind: 'contains' }], byId: new Map(nodes.map((n) => [n.id, n])),
      panX: 0, panY: 0, zoom: 1, t0: Date.now(), stars: [[0.5, 0.5, 1]], hover: null, selected: null };
    smRuntime.set('b1', rt);
    const n = smLightFromReply({ id: 'x', title: 'Helper' }, { content: 'I checked the invoice tracker.' });
    const drew = sysmapDraw({ id: 'b1' }, rt);
    const magenta = calls.strokes.filter((c) => c === '#e61478').length;
    rt.lit.until = Date.now() - 1;
    sysmapDraw({ id: 'b1' }, rt);
    console.log(JSON.stringify({ n, drew, magenta, orb: orbHost.style, expired: rt.lit, chrome: calls.chrome }));
    """)
    assert out["n"] == 1 and out["drew"] is True
    assert out["magenta"] == 2                                  # one beam from the orb and one halo
    assert out["orb"] == {"width": "68px", "height": "68px", "transform": "translate(166px,116px)"}   # over the core
    assert out["expired"] is None and out["chrome"] == 2        # the stats line is shown, then cleared with the stars
