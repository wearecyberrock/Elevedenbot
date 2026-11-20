"""The four depths (the UI brief of 2026-11-17, slice 2): room, deck, canvas and brain, one place joined by zoom.

Room is the Main Object's Agents view, deck its Deck view, canvas the World, brain the system view. The rail at the
end of the zoom controls, Alt+Up and Alt+Down, and zooming out past the canvas's smallest zoom move between them. The
rail, with the eye on its Deck (home) button, holds its spot through all four. With reduced motion the zoom is a
cross-fade.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
SECTION = JS[JS.index("  const DEPTHS = ['room'"):JS.index("  function mainReport(obj)")]

HARNESS = """
let maximizedObjId = null, maximizedSide = true, saved = 0, rendered = 0, synced = [];
const state = { objects: [{ id: 'w1', type: 'notes' }] };
const getObject = (id) => state.objects.find((o) => o.id === id) || null;
const renderAllObjects = () => { rendered += 1; };
const saveWorld = () => { saved += 1; };
const syncActiveInputToState = (id) => { synced.push(id); };
const AssimilisWorld = { spawnObject(type) { const o = { id: type + (state.objects.length + 1), type }; state.objects.push(o); return o; } };
"""

DOC = """
const listeners = {}, attrs = {}, buttons = ['room', 'deck', 'canvas', 'brain'].map((d) => ({
  d, cls: new Set(), aria: null, getAttribute: () => d,
  classList: { toggle(c, on) { if (on) this.o.cls.add(c); else this.o.cls.delete(c); } },
  setAttribute(k, v) { this.aria = v; }, removeAttribute() { this.aria = null; } }));
buttons.forEach((b) => { b.classList.o = b; });
let vtCount = 0, reduced = false, finish;
const matchMedia = () => ({ matches: reduced });
const document = {
  addEventListener(t, f) { listeners[t] = f; },
  querySelectorAll: () => buttons,
  documentElement: { setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; },
                     toggleAttribute(k, on) { if (on) attrs[k] = ''; else delete attrs[k]; } },
  startViewTransition(cb) { vtCount += 1; cb(); return { finished: new Promise((r) => { finish = r; }) }; },
};
"""


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_each_depth_is_read_from_what_is_in_full_view():
    out = _node(HARNESS + SECTION + """
const o = (x) => { state.objects.push(x); return x.id; };
const r = { none: depthNow() };
maximizedObjId = o({ id: 'm', type: 'main', mainView: 'agents' }); r.agents = depthNow();
getObject('m').mainView = 'deck'; r.deck = depthNow();
getObject('m').mainView = 'overview'; r.overview = depthNow();
maximizedObjId = o({ id: 's', type: 'sysmap' }); r.sysmap = depthNow();
maximizedObjId = 'w1'; r.other = depthNow();
console.log(JSON.stringify(r));
""")
    assert out == {"none": "canvas", "agents": "room", "deck": "deck", "overview": "deck", "sysmap": "brain",
                   "other": "canvas"}


def test_going_to_a_depth_opens_its_object_and_makes_one_when_there_is_none():
    out = _node(HARNESS + SECTION + """
const r = {};
r.room = [depthGo('room'), maximizedObjId, getObject(maximizedObjId).mainView, depthNow(), maximizedSide];
r.deck = [depthGo('deck'), maximizedObjId, getObject(maximizedObjId).mainView, depthNow()];
r.mains = state.objects.filter((x) => x.type === 'main').length;   // the room and the deck share one Main Object
r.brain = [depthGo('brain'), depthNow()];
const sys = maximizedObjId;
r.canvas = [depthGo('canvas'), maximizedObjId, depthNow()];
r.brainAgain = [depthGo('brain'), maximizedObjId === sys];        // the existing system view, not a second one
r.nowhere = depthGo('attic');
r.same = depthGo('brain');
r.saved = saved; r.rendered = rendered; r.synced = synced;
console.log(JSON.stringify(r));
""")
    assert out["room"] == [True, "main2", "agents", "room", False]
    assert out["deck"] == [True, "main2", "deck", "deck"]
    assert out["mains"] == 1
    assert out["brain"] == [True, "brain"]
    assert out["canvas"] == [True, None, "canvas"]
    assert out["brainAgain"] == [True, True]
    assert out["nowhere"] is False and out["same"] is True
    assert out["saved"] == 5 and out["rendered"] == 5
    assert out["synced"] == ["main2", "main2", "sysmap3"]    # what was typed in full view is kept before it closes


def test_steps_stop_at_the_room_and_the_brain():
    out = _node(HARNESS + SECTION + """
const r = { up: [depthStep(-1), depthNow()] };
r.up2 = [depthStep(-1), depthNow()];
r.top = depthStep(-1);
r.down = [depthStep(1), depthStep(1), depthStep(1), depthNow()];
r.bottom = depthStep(1);
console.log(JSON.stringify(r));
""")
    assert out == {"up": [True, "deck"], "up2": [True, "room"], "top": False,
                   "down": [True, True, True, "brain"], "bottom": False}


def test_zooming_out_past_the_smallest_zoom_goes_to_the_brain():
    out = _node(HARNESS + SECTION + """
const r = {};
r.slow = [depthWheelOut(1000), depthWheelOut(2000), depthWheelOut(3000), depthWheelOut(4000), depthNow()];
r.fast = [depthWheelOut(5000), depthWheelOut(5100), depthWheelOut(5200), depthWheelOut(5300), depthNow()];
console.log(JSON.stringify(r));
""")
    assert out["slow"] == [False, False, False, False, "canvas"]     # turns far apart never add up
    assert out["fast"] == [False, False, False, True, "brain"]
    wheel = JS[JS.index("    vp.addEventListener('wheel', (e) => {"):][:2500]           # the canvas's own zoom
    assert re.search(r"factor < 1 && state\.zoom <= MIN_CANVAS_ZOOM \+ 1e-6 && !maximizedObjId\) \{ depthWheelOut\(\); return; \}", wheel)


def test_the_zoom_runs_as_a_view_transition_with_a_direction_and_a_cross_fade_for_reduced_motion():
    out = _node(HARNESS + DOC + SECTION + """
(async () => {
  const r = {};
  depthGo('deck'); r.inDir = Object.assign({}, attrs); finish(); await new Promise((x) => setTimeout(x, 0));
  r.cleared = Object.assign({}, attrs);
  reduced = true;
  depthGo('brain'); r.outDir = Object.assign({}, attrs); finish(); await new Promise((x) => setTimeout(x, 0));
  r.vt = vtCount;
  r.rail = buttons.map((b) => [b.d, b.cls.has('on'), b.aria]);
  console.log(JSON.stringify(r));
})();
""")
    assert out["inDir"] == {"data-depth-dir": "in"}
    assert out["cleared"] == {}
    assert out["outDir"] == {"data-depth-dir": "out", "data-depth-still": ""}
    assert out["vt"] == 2
    assert out["rail"] == [["room", False, None], ["deck", False, None], ["canvas", False, None],
                           ["brain", True, "location"]]


def test_alt_up_and_alt_down_move_between_depths_but_never_while_typing():
    out = _node(HARNESS + DOC + SECTION + """
const key = (k, extra) => { let stopped = false;
  listeners.keydown(Object.assign({ key: k, altKey: true, target: { tagName: 'DIV' }, preventDefault() { stopped = true; } }, extra || {}));
  return [depthNow(), stopped]; };
const r = {};
r.typing = key('ArrowDown', { target: { tagName: 'TEXTAREA' } });
r.editable = key('ArrowDown', { target: { tagName: 'DIV', isContentEditable: true } });
r.ctrl = key('ArrowDown', { ctrlKey: true });
r.noAlt = key('ArrowDown', { altKey: false });
r.down = key('ArrowDown');
r.pastBrain = key('ArrowDown');
r.up = key('ArrowUp');
console.log(JSON.stringify(r));
""")
    assert out["typing"] == ["canvas", False] and out["editable"] == ["canvas", False]
    assert out["ctrl"] == ["canvas", False] and out["noAlt"] == ["canvas", False]
    assert out["down"] == ["brain", True]
    assert out["pastBrain"] == ["brain", False]        # nothing below the brain, so the key is left alone
    assert out["up"] == ["canvas", True]


def test_the_rail_has_four_depths_in_order_with_the_eye_as_home():
    hud = HTML[HTML.index('<div class="aw-hud">'):HTML.index('<div id="maximizedHost"')]
    rail = hud[hud.index('<nav class="aw-depths" id="worldDepths"'):hud.index("</nav>")]
    assert re.findall(r'data-depth="([a-z]+)"', rail) == ["room", "deck", "canvas", "brain"]
    assert re.findall(r"AssimilisWorld\.depth\('([a-z]+)'\)", rail) == ["room", "deck", "canvas", "brain"]
    assert 'aria-label="Depth: room, deck, canvas, brain (Alt+Up, Alt+Down)"' in rail
    assert 'id="depthHome"' in rail and 'id="depthEye"' in rail and 'aria-label="Deck (home)"' in rail
    assert hud.index("AssimilisWorld.fitWorld()") < hud.index('<nav class="aw-depths"')   # last, so it holds its spot
    orb = JS[JS.index("  function orbSync() {"):JS.index("  function orbSync() {") + 2400]
    assert "document.getElementById('depthEye')" in orb and "for (const orb of [helperOrb, depthOrb])" in orb
    assert "      return depthGo(String(name || ''));\n    }," in JS
    assert "if (SOLO && String(name) === 'canvas'" in JS             # a solo navbar tab hands "canvas" to the bar
    assert JS.count("depthSync();") >= 4      # full view, the Main Object's views and every render keep the rail right


def test_the_styles_hold_the_rail_still_and_reduce_the_zoom_to_a_fade():
    assert re.search(r"\.aw-depths \{[^}]*view-transition-name: assimilis-eye;", CSS)
    assert re.search(r"\.aw-depths \{[^}]*min-height: 32px;", CSS)
    assert "body:has(#maximizedHost:not(.hidden)) .aw-hud { z-index: 4001; }" in CSS
    assert "body:has(#maximizedHost:not(.hidden)) .aw-hud > :not(.aw-depths) { display: none; }" in CSS
    assert "animation-duration: var(--as-dur-slow); animation-timing-function: var(--as-ease-out);" in CSS
    assert re.search(r":root\[data-depth-still\]::view-transition-old\(root\), :root\[data-depth-still\]::view-transition-new\(root\) "
                     r"\{ animation-duration: 200ms;", CSS)
    for name in ("aw-depth-old-in", "aw-depth-new-in", "aw-depth-old-out", "aw-depth-new-out", "aw-depth-fade-out",
                 "aw-depth-fade-in"):
        assert f"@keyframes {name} " in CSS
    block = CSS[CSS.index("/* The four depths (the UI brief, slice 2)"):CSS.index("@keyframes aw-depth-fade-in")]
    assert "#" not in re.sub(r"#(maximizedHost|depthHome)", "", block)            # colours are tokens only
    assert "backdrop-filter" not in block
