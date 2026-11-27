"""Regression & feature tests for JARVIS × Agentsar 3D Spatial Canvas,
Parametric CAD Engine (AssimilisCAD), WebGL2 CAD Renderer, Unified Holo Studio,
and Universal Holo Popup Entrance.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / "server" / "static"


def test_all_phase2_js_modules_syntax_valid():
    js_files = [
        STATIC / "assimilis-cad.js",
        STATIC / "assimilis-spatial-stage.js",
        STATIC / "assimilis-holo-webgl.js",
        STATIC / "assimilis-holo-studio.js",
        STATIC / "assimilis-notes.js",
        STATIC / "assimilis-holo.js",
        STATIC / "assimilis-core.js",
    ]
    for path in js_files:
        res = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        assert res.returncode == 0, f"Syntax error in {path.name}: {res.stderr}"


def test_assimilis_cad_kernel_presets_exports_and_2d_charts():
    script = r"""
const CAD = require(process.argv[1]);
const expectedPresets = ['cad-motor','cad-turbine','cad-gearbox','cad-car','cad-pcb','cad-surface','cad-bars3d'];
const report = { presets: {}, paramDeltaOk: false, customOk: false, stlOk: false, objOk: false, chartsOk: true };

for (const id of expectedPresets) {
  const pr = CAD.PRESETS[id];
  if (!pr) throw new Error('Missing preset ' + id);
  const pVals = {};
  (pr.params || []).forEach(p => { pVals[p.key] = p.val; });
  const parts = pr.build(pVals);
  if (!Array.isArray(parts) || parts.length < 2) throw new Error('Too few parts in ' + id);
  let tris = 0, edges = 0;
  for (const pt of parts) {
    const V = pt.mesh && pt.mesh.verts;
    const T = (pt.mesh && pt.mesh.tris) || [];
    const E = (pt.mesh && pt.mesh.edges) || [];
    if (!V || !V.length || (!T.length && !E.length)) throw new Error('Empty mesh in ' + id + '/' + pt.id);
    tris += T.length;
    edges += E.length;
  }
  if (tris <= 0) throw new Error('Zero tris in ' + id);
  report.presets[id] = { parts: parts.length, tris, edges };
}

// Verify parametric sliders actually alter geometry
const mLow = CAD.PRESETS['cad-motor'].build({ statorR: 0.72, fins: 8, poles: 6, length: 0.75 });
const mHigh = CAD.PRESETS['cad-motor'].build({ statorR: 0.90, fins: 20, poles: 12, length: 1.05 });
const triSum = arr => arr.reduce((a, p) => a + ((p.mesh && p.mesh.tris) ? p.mesh.tris.length : 0), 0);
report.paramDeltaOk = triSum(mHigh) > triSum(mLow);

// Verify declarative JSON CAD recipe builder
const custom = CAD.buildAssembly({
  name: 'Unit Drone Frame',
  params: [{ key: 'span', val: 1.2 }],
  parts: [
    { id: 'hub', name: 'HUB', spec: 'CARBON', role: 'c1', explode: [0,0.4,0], primitives: [{ op: 'bevelBox', w: 0.5, h: 0.14, d: 0.5 }] },
    { id: 'rotor', name: 'ROTOR', spec: '12T', role: 'hot', explode: [0,-0.3,0], primitives: [{ op: 'gear', teeth: 12, rIn: 0.25, rOut: 0.34, h: 0.1 }] }
  ]
});
report.customOk = custom.parts.length === 2 && triSum(custom.parts) > 20;

// Verify real ASCII .STL and multi-group .OBJ export
const stl = CAD.exportSTL(mLow, 0.25);
const obj = CAD.exportOBJ(mLow, 0.25);
report.stlOk = stl.startsWith('solid ') && stl.trim().endsWith('endsolid assimilis_cad') && stl.includes('facet normal ');
report.objOk = obj.includes('\no ') && obj.includes('\nv ') && obj.includes('\nf ');

// Verify CSV / Markdown Table / JSON parser & all 6 2D SVG chart types
const csvParsed = CAD.parseTableOrData('Month,Rev,Cost\nJan,20,12\nFeb,45,18\nMar,72,26');
const mdParsed = CAD.parseTableOrData('| Q | Val |\n|---|---|\n| Q1 | 10 |\n| Q2 | 30 |');
if (!csvParsed || csvParsed.series.length !== 2 || !mdParsed || mdParsed.series[0].values[1] !== 30) {
  report.chartsOk = false;
}
for (const kind of ['line','bar','area','scatter','donut','pie']) {
  for (const theme of ['violet','cyan','graphite']) {
    const svg = CAD.build2DChartSvg({ kind, title: 'Test ' + kind, raw: 'A,V\nX,12\nY,44\nZ,82' }, theme);
    if (!svg.startsWith('<svg ') || !svg.includes('</svg>')) report.chartsOk = false;
  }
}

console.log(JSON.stringify(report));
"""
    res = subprocess.run(
        ["node", "-e", script, str(STATIC / "assimilis-cad.js")],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(res.stdout)
    assert data["paramDeltaOk"] is True
    assert data["customOk"] is True
    assert data["stlOk"] is True
    assert data["objOk"] is True
    assert data["chartsOk"] is True
    assert data["presets"]["cad-motor"]["parts"] == 5
    assert data["presets"]["cad-car"]["parts"] == 6
    assert data["presets"]["cad-gearbox"]["tris"] > 500


def test_unified_holo_studio_and_webgl_cad_contracts():
    studio_js = (STATIC / "assimilis-holo-studio.js").read_text(encoding="utf-8")
    webgl_js = (STATIC / "assimilis-holo-webgl.js").read_text(encoding="utf-8")

    # All 6 unified modes exist in Holo Studio
    for tab in ("'cad'", "'graph3d'", "'chart2d'", "'code'", "'media'", "'swarm'"):
        assert tab in studio_js
    # Sandboxed code execution NEVER uses allow-same-origin
    assert 'sandbox="allow-scripts"' in studio_js
    assert "allow-same-origin" not in studio_js
    # Parametric CAD + Frameless Float + STL/OBJ + Wire Pull + Callouts + 12fps cadence
    for sym in (
        "setCadPreset", "setCadParam", "setCadExplode", "setCadClipAxis",
        "selectCadPart", "toggleFrameless", "exportCad", "saveCurrentToLibrary",
        "set2DChartKind", "export2DSvg", "pullWiredData", "cadOnTwos",
        "drawCallouts", "drawCad2DFallback", "projectToCore", "receivePayload",
    ):
        assert sym in studio_js, f"Missing {sym} in assimilis-holo-studio.js"
    # WebGL2 Fresnel + Laser Cross-Section CAD renderer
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

    # Asset registration across shell & service workers
    for fname in ("assimilis-cad.js", "assimilis-spatial-stage.js"):
        assert fname in notes_html
        assert fname in sw_js
        assert fname in svc_js

    # Spatial HUD & Stage elements
    for el_id in ("worldSpatialBg", "spatial3dToggleBtn", "spatialResetBtn", "spatialCadenceBtn"):
        assert el_id in notes_html

    # Still 3D spatial background: ZERO idle requestAnimationFrame loops, clean Agentsar CMYK axes & Graphite flat
    assert "requestAnimationFrame" not in stage_js
    assert "rgba(8,182,232" in stage_js
    assert "rgba(232,28,46" in stage_js
    assert "P.flat" in stage_js

    # Open-air 3D objects + Right-click holographic inspector popups
    studio_js = (STATIC / "assimilis-holo-studio.js").read_text(encoding="utf-8")
    assert "openContextInspector" in studio_js
    assert "closeContextInspector" in studio_js
    assert "hs-float-grip" in studio_js
    assert "hs-ctx-pop" in studio_js

    # 3D Spatial Canvas camera + Z-depth + Universal Holo Popup Entrance + Right-Click Space & Object Menus
    for sym in (
        "toggleSpatial3D", "resetSpatialAngle", "toggleSpatialCadence",
        "nudgeObjectZ", "getIncomingWireText", "startSpatialOrbit",
        "holo-spawn-in", "holo-spawn-fx", "--obj-z",
        "openContextInspector", "openCanvasObjectContextMenu", "openCanvasSpaceContextMenu",
    ):
        assert sym in notes_js, f"Missing {sym} in assimilis-notes.js"

    # Holo popup approach keyframes & Agentsar CMYK styles
    assert "@keyframes holoObjApproach" in holo_css
    assert ".aw-viewport.spatial-3d" in notes_css
    assert "--ag-cyan: #08b6e8" in notes_css
    assert "--ag-crimson: #e81c2e" in notes_css

    # Graphite strips spatial glow, halftone, and spawn animations cleanly
    assert ':root[data-core-theme="graphite"] .aw-viewport::before' in graphite_css
    assert ':root[data-core-theme="graphite"] .obj.holo-spawn-in' in graphite_css


def test_hud_panels_accepts_cad_media():
    import sys
    sys.path.insert(0, str(ROOT / "server"))
    from api import hud_panels

    assert "cad" in hud_panels.MEDIA
    ans, status = hud_panels.summon({"media": "cad", "title": "Motor CAD", "body": "cad-motor"})
    assert status == 200
    assert ans.get("ok") is True


def test_unified_holo_forge_worlds_signs_and_right_inspector():
    notes_html = (STATIC / "notes.html").read_text(encoding="utf-8")
    sw_js = (STATIC / "sw.js").read_text(encoding="utf-8")
    svc_js = (STATIC / "service_worker.js").read_text(encoding="utf-8")
    forge_js = (STATIC / "assimilis-holo-forge.js").read_text(encoding="utf-8")
    notes_js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
    notes_css = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
    graphite_css = (STATIC / "brand" / "assimilis-graphite.css").read_text(encoding="utf-8")

    # Duplicate free-space 3D overlay removed (3 -> 1 fusion)
    assert not (STATIC / "assimilis-3d-world.js").exists()
    assert "assimilis-3d-world.js" not in notes_html
    assert "assimilis-holo-forge.js" in notes_html
    assert "assimilis-holo-forge.js" in sw_js
    assert "assimilis-holo-forge.js" in svc_js

    # Left Creations vault + Right Stark-Lab Inspector Drawer
    for el_id in (
        "sidebarTabObjects", "sidebarTabCreations", "sidebarCreationsCount",
        "sidebarObjectsPane", "sidebarCreationsPanel",
        "worldRightInspector", "worldRightInspectorBody", "rightInspectorToggleBtn",
    ):
        assert el_id in notes_html, f"Missing {el_id} in notes.html"

    # 4 Interactive 3D Worlds + Animated Sign Studio + Downloads + AI Remix + Creations Vault
    for sym in (
        "window.AssimilisHoloForge", "world-earth", "world-cybercity",
        "world-island", "world-blackhole", "buildWorldHtml", "buildSignHtml",
        "spawnWorld", "spawnSign", "spawnCad", "inspectObject",
        "saveObjectToLibrary", "spawnFromCreation", "handlePrompt",
        "remixObject", "exportHtml", "exportPng", "toggleRecordWebm",
    ):
        assert sym in forge_js, f"Missing {sym} in assimilis-holo-forge.js"

    # Wiring inside assimilis-notes.js (click hologram -> Right Inspector, prompt -> Holo Forge)
    assert "AssimilisHoloForge.inspectObject" in notes_js
    assert "AssimilisHoloForge.handlePrompt" in notes_js
    assert "AssimilisHoloForge.spawnWorld(" in notes_js

    # Right Inspector & Transparent-OLED CSS + Graphite flat zero-glow overrides
    assert ".aw-right-inspector" in notes_css
    assert ".aw-forge-headcard" in notes_css
    assert '.obj:not(.hs-frameless):not(.maximized)' in notes_css
    assert ':root[data-core-theme="graphite"] .aw-right-inspector' in graphite_css
    assert ':root[data-core-theme="graphite"] .aw-forge-headcard' in graphite_css


