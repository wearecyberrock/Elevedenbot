"""Assimilis World step 1: zoom levels, camera and search, layers.

The behaviour was checked in a real browser (see the commit message); these
tests keep the contracts in place: the zoom thresholds, hidden bodies at far
zoom, paused animation off screen, readable summaries, the search palette and
AI "focus" action, and layers that persist with the world.
"""
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")


def block(src, start, end):
    i = src.index(start)
    return src[i:src.index(end, i)]


def test_three_zoom_levels_with_fixed_thresholds():
    assert "const LOD_UNIVERSE_BELOW = 0.3;" in JS
    assert "const LOD_SYSTEM_BELOW = 0.6;" in JS
    fn = block(JS, "function lodLevelFor(zoom)", "\n  }\n")
    assert "'universe'" in fn and "'system'" in fn and "'object'" in fn
    # the level is applied on every camera change
    assert "lodLevelFor(state.zoom)" in block(JS, "function applyWorldTransform()", "\n  function ")


def test_far_zoom_hides_object_bodies_so_the_browser_skips_them():
    rule = CSS[CSS.index(".aw-viewport.lod-universe #worldObjectsLayer .obj:not(.keep-detail)"):]
    rule = rule[:rule.index("}")]
    assert ".obj-body" in rule and "display: none" in rule
    # summaries are laid out at screen size so they stay readable
    assert "transform: scale(var(--lod-scale, 1))" in CSS
    assert "--lod-scale" in JS


def test_keep_detail_pin_overrides_zoom_levels_and_persists():
    assert ".obj:not(.keep-detail)" in CSS
    assert "obj.keepDetail = !obj.keepDetail" in JS
    assert "(obj.keepDetail ? ' keep-detail' : '')" in JS


def test_animation_loops_pause_when_not_visible():
    for loop in ("function animateAudioWaveform(obj)", "function runVideoLoop(obj)"):
        body = block(JS, loop, "\n  }\n")
        assert "isObjectDetailVisible(obj)" in body


def test_camera_flights_can_be_interrupted():
    assert "function animateCamera(" in JS and "function flyToObject(" in JS
    assert "vp.addEventListener('wheel', cancelCameraFlight" in JS
    assert "vp.addEventListener('pointerdown', cancelCameraFlight" in JS


def test_search_palette_and_shortcuts():
    assert 'id="searchBtn"' in HTML and "AssimilisWorld.openSearch()" in HTML
    keys = block(JS, "const typing = e.target", "if (ci) ci.focus();")
    assert "'k'" in keys and "openSearch();" in keys            # Ctrl+K: search
    # "/" focuses the prompt bar, but not while typing in a field
    assert "!typing && e.key === '/'" in keys and "getElementById('cmdInput')" in keys


def test_ai_can_take_the_user_to_an_object():
    case = block(JS, "case 'focus':", "break;")
    assert "searchObjects(rawMut.query)" in case and "flyToObject(" in case
    assert '"action":"focus"' in JS  # documented in the AI's mutation protocol


def test_layers_are_saved_with_the_world_and_hide_wires():
    assert "state.layers" in JS
    assert re.search(r"groups\[groupId\]\s*=\s*value", JS)
    wires = block(JS, "function renderWiresNow(", "\n  }\n")
    assert "layerStateOf(fromObj.groupId) === 'hidden'" in wires
    assert "wireLayerVisible(sigWire ? 'signal' : 'data')" in wires
    assert ".obj.layer-hidden { display: none !important; }" in CSS
