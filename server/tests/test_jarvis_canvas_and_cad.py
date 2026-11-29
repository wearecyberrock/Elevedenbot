"""Regression & feature tests for JARVIS × Agentsar 3D Spatial Canvas,
Unified Holo 3D Left Sidebar Panel (assimilis-holo-objects.js + assimilis-holo-models.js),
and Universal Holo Popup Entrance.
"""
from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / "server" / "static"


def test_all_holo_js_modules_syntax_valid():
    js_files = [
        STATIC / "assimilis-spatial-stage.js",
        STATIC / "assimilis-holo-webgl.js",
        STATIC / "assimilis-holo-objects.js",
        STATIC / "assimilis-holo-models.js",
        STATIC / "assimilis-notes.js",
        STATIC / "assimilis-holo.js",
        STATIC / "assimilis-core.js",
    ]
    for path in js_files:
        res = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        assert res.returncode == 0, f"Syntax error in {path.name}: {res.stderr}"


def test_unified_holo3d_left_panel_and_legacy_files_deleted():
    objects_js = (STATIC / "assimilis-holo-objects.js").read_text(encoding="utf-8")
    objects_css = (STATIC / "assimilis-holo-objects.css").read_text(encoding="utf-8")
    webgl_js = (STATIC / "assimilis-holo-webgl.js").read_text(encoding="utf-8")

    # Duplicate legacy hologram files are completely deleted
    for dead in (
        "assimilis-holo-studio.js",
        "assimilis-holo-studio.css",
        "assimilis-holo-output.js",
        "assimilis-holo-output.css",
        "assimilis-cad.js",
        "assimilis-3d-world.js",
        "assimilis-holo-forge.js",
    ):
        assert not (STATIC / dead).exists(), f"Legacy duplicate still exists: {dead}"

    # Left Sidebar Holo Panel & Smoked Open-Air mode live inside AssimilisHoloObjects (holo3d)
    for sym in (
        "renderLeftPanel", "inspectObject", "spawnModel", "saveToLibrary",
        "spawnFromLibrary", "deleteFromLibrary", "exportPng", "forgeFromPrompt",
        "holo-open-air", "h3-float-grip", "h3-fg-del", "showHologram",
    ):
        assert sym in objects_js, f"Missing {sym} in assimilis-holo-objects.js"

    for css_sel in (
        ".obj.holo-open-air:not(.maximized)",
        ".h3-float-grip",
        ".h3-fg-del",
        ".hs-ctx-pop",
    ):
        assert css_sel in objects_css, f"Missing {css_sel} in assimilis-holo-objects.css"

    for sym in ("createCadRenderer", "uClipAxis", "uClipVal", "uClipOn", "fresnel"):
        assert sym in webgl_js, f"Missing {sym} in assimilis-holo-webgl.js"


def test_jarvis_agentsar_spatial_canvas_and_universal_popup_contracts():
    notes_html = (STATIC / "notes.html").read_text(encoding="utf-8")
    sw_js = (STATIC / "sw.js").read_text(encoding="utf-8")
    svc_js = (STATIC / "service_worker.js").read_text(encoding="utf-8")
    stage_js = (STATIC / "assimilis-spatial-stage.js").read_text(encoding="utf-8")
    notes_js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
    holo_css = (STATIC / "assimilis-holo.css").read_text(encoding="utf-8")
    notes_css = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
    graphite_css = (STATIC / "brand" / "assimilis-graphite.css").read_text(encoding="utf-8")

    # Active assets registered across shell & service workers; legacy files absent
    for fname in ("assimilis-spatial-stage.js", "assimilis-holo-objects.js"):
        assert fname in notes_html
        assert fname in sw_js
        assert fname in svc_js
    for dead in ("assimilis-holo-studio.js", "assimilis-holo-output.js", "assimilis-cad.js", "assimilis-3d-world.js", "assimilis-holo-forge.js"):
        assert dead not in notes_html
        assert dead not in sw_js
        assert dead not in svc_js

    # ONE Left Sidebar with Objects | Holo tabs + Spatial HUD & Stage elements
    for el_id in (
        "sidebarTabObjects", "sidebarTabHolo", "sidebarHoloCount",
        "sidebarObjectsPane", "sidebarHoloPanel",
        "worldSpatialBg", "spatial3dToggleBtn", "spatialResetBtn", "spatialCadenceBtn",
        "quickHolo3dBtn",
    ):
        assert el_id in notes_html, f"Missing {el_id} in notes.html"

    # Still 3D spatial background: ZERO idle requestAnimationFrame loops
    assert "requestAnimationFrame" not in stage_js
    assert "rgba(8,182,232" in stage_js
    assert "rgba(232,28,46" in stage_js
    assert "P.flat" in stage_js

    # Wiring inside assimilis-notes.js routes Holo tab & inspection to AssimilisHoloObjects
    for sym in (
        "toggleSpatial3D", "resetSpatialAngle", "toggleSpatialCadence",
        "nudgeObjectZ", "getIncomingWireText", "startSpatialOrbit",
        "holo-spawn-in", "holo-spawn-fx", "--obj-z",
        "AssimilisHoloObjects.inspectObject", "AssimilisHoloObjects.renderLeftPanel",
        "openCanvasObjectContextMenu", "openCanvasSpaceContextMenu",
    ):
        assert sym in notes_js, f"Missing {sym} in assimilis-notes.js"
    assert "AssimilisHoloStudio.handlePrompt" not in notes_js

    # Top-right docked .aw-hud + Graphite flat overrides
    assert "top: calc(var(--topbar-h, 52px) + 12px); bottom: auto;" in notes_css
    assert "@keyframes holoObjApproach" in holo_css
    assert ".aw-viewport.spatial-3d" in notes_css
    assert "--ag-cyan: #08b6e8" in notes_css
    assert "--ag-crimson: #e81c2e" in notes_css
    assert ':root[data-core-theme="graphite"] .aw-viewport::before' in graphite_css
    assert ':root[data-core-theme="graphite"] .aw-holo-card' in graphite_css


def test_hud_panels_accepts_cad_media():
    import sys
    sys.path.insert(0, str(ROOT / "server"))
    from api import hud_panels

    assert "cad" in hud_panels.MEDIA
    ans, status = hud_panels.summon({"media": "cad", "title": "Motor CAD", "body": "cad-motor"})
    assert status == 200
    assert ans.get("ok") is True
