"""Tests for the 1,200-2,400 particle murmuration Core center, 3D morphs, live charts,
Image-to-3D-Hologram, 3D annotations, Holo Studio (holo_morph) Canvas object, Hermes core_react tool,
and assimilis-holo-lab skill.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
SERVER_DIR = REPO_ROOT / "server"
STATIC_DIR = SERVER_DIR / "static"
PLUGIN_DIR = SERVER_DIR / "hermes-plugins" / "hud_display"
SKILL_PATH = REPO_ROOT / "hermes-agent" / "skills" / "creative" / "assimilis-holo-lab" / "SKILL.md"

if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))


def test_particle_core_geom_3d_models_charts_custom_spec_and_image_hologram():
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    script = f"""
const E = require({json.dumps(str(STATIC_DIR / 'assimilis-holo-engine.js'))});
const C = require({json.dumps(str(STATIC_DIR / 'assimilis-core.js'))});
const G = C.geom;

// Verify all 17 built-in 3D models produce valid 3D point clouds
const modelCounts = {{}};
E.MODELS_3D.forEach((m) => {{
  const pts = E.buildBuiltinModel(m, 300);
  modelCounts[m] = pts.length;
}});

// Verify live charts + custom AI wireframe spec auto-normalization
const linePts = E.buildChartModel('line-chart', [10, 40, 25, 90, 65], 240);
const barPts = E.buildChartModel('bar-chart', [10, 40, 25, 90, 65], 240);
const customPts = E.buildCustomSpec({{
  segments: [[-10, 0, 0, 10, 0, 0, 1.5, 1]],
  circles: [[0, 0, 0, 8, 'xz', 20, 1.2, 1]],
  boxes: [[-4, -4, -4, 4, 4, 4, 1.0, 0]]
}}, 240);
const maxCoord = Math.max(...customPts.flatMap((p) => [Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])]));

// Verify Sobel Image-to-3D-Hologram sampling with uniform background knockout
const W = 40, H = 40;
const rgba = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) {{
  for (let x = 0; x < W; x++) {{
    const i = (y * W + x) * 4;
    const inside = Math.hypot(x - 20, y - 20) < 12;
    rgba[i] = inside ? 255 : 10;
    rgba[i + 1] = inside ? 120 : 10;
    rgba[i + 2] = inside ? 220 : 12;
    rgba[i + 3] = 255;
  }}
}}
const imgPts = E.sampleImagePixels(rgba, W, H, 320, {{ depth: 0.5, edgeWeight: 0.65, bgCutout: true }});
const edgeCount = imgPts.filter((p) => p[3] === 1).length;
const hasRgb = imgPts.every((p) => p.length === 7 && p[4] > 100);

// Verify 3D projection + inverse unprojection roundtrip
const p3d = [0.42, -0.28, 0.15];
const proj = E.project3D(p3d, 0.5, -0.25, 200, 180, 120, 3.1);
const unp = E.unprojectToModel(260, 140, 0.5, -0.25, 200, 180, 120);

// Verify reaction normalization including 3D models, charts, specs, and annotations
console.log(JSON.stringify({{
  count: G.PARTICLE_COUNT,
  models3d: E.MODELS_3D.length,
  modelCounts,
  lineLen: linePts.length,
  barLen: barPts.length,
  customLen: customPts.length,
  maxCoord,
  imgLen: imgPts.length,
  edgeCount,
  hasRgb,
  projLen: proj.length,
  unpLen: unp.length,
  q: G.normalizeReaction('?'),
  car: G.normalizeReaction('supercar'),
  chart: G.normalizeReaction({{ reaction: 'bars', data: [12, 48, 88] }}),
  ann: G.normalizeReaction({{ reaction: 'gear', annotations: [
    {{ kind: 'number', num: 1, text: 'HUB', pos: [0,0,0] }},
    {{ kind: 'line', from: [-0.5,0,0], to: [0.5,0,0], text: '12cm' }},
    {{ kind: 'shape', shape: 'reticle', pos: [0,0,0], r: 0.25, text: 'BORE' }},
    {{ kind: 'text', text: 'STEEL', pos: [0,-0.4,0] }}
  ] }})
}}));
"""
    res = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=20)
    assert res.returncode == 0, res.stderr
    out = json.loads(res.stdout)
    assert out["count"] >= 1200
    assert out["models3d"] >= 17
    assert all(v == 300 for v in out["modelCounts"].values())
    assert out["lineLen"] == 240 and out["barLen"] == 240 and out["customLen"] == 240
    assert 0.5 < out["maxCoord"] <= 1.05
    assert out["imgLen"] == 320 and out["edgeCount"] > 40 and out["hasRgb"] is True
    assert out["projLen"] == 4 and out["unpLen"] == 3
    assert out["q"]["mode"] == "question"
    assert out["car"]["mode"] == "car"
    assert out["chart"]["mode"] == "bar-chart" and out["chart"]["data"] == [12, 48, 88]
    assert len(out["ann"]["annotations"]) == 4
    assert [a["kind"] for a in out["ann"]["annotations"]] == ["number", "line", "shape", "text"]


def test_hud_panels_queues_extended_core_react_events():
    from api import hud_panels

    before = hud_panels.poll(-1)["seq"]
    ans, status = hud_panels.summon({
        "action": "core_react",
        "reaction": "custom",
        "data": [15, 42, 88],
        "spec": {"boxes": [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5]]},
        "annotations": [{"kind": "number", "num": 1, "text": "CORE", "pos": [0, 0, 0]}],
        "duration_ms": 9000,
    })
    assert status == 200 and ans["ok"] is True
    polled = hud_panels.poll(before)
    events = [e for e in polled["events"] if e.get("type") == "core_react"]
    assert events, "expected core_react event in HUD poll queue"
    ev = events[-1]
    assert ev["reaction"] == "custom"
    assert ev["data"] == [15.0, 42.0, 88.0]
    assert ev["spec"]["boxes"] == [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5]]
    assert ev["annotations"][0]["text"] == "CORE"
    assert ev["ms"] == 9000


def test_hud_display_plugin_registers_extended_core_react_and_posts():
    if str(PLUGIN_DIR.parent) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR.parent))
    import hud_display
    from hud_display import tools

    registered = {}

    class FakeCtx:
        def register_tool(self, *, name, toolset, schema, handler):
            registered[name] = (toolset, schema, handler)

    hud_display.register(FakeCtx())
    assert {"hud_display", "hud_dismiss", "core_react", "holo_model"} <= set(registered)
    props = registered["core_react"][1]["parameters"]["properties"]
    assert {"reaction", "text", "data"} <= set(props)
    # Objects are shown with holo_model now; the orb's crude model morphs are no longer advertised to agents.
    assert "car" not in props["reaction"]["enum"] and "custom" not in props["reaction"]["enum"]
    assert "holo_model" in registered["core_react"][1]["description"]

    posted = []
    with patch.object(tools, "_post", side_effect=lambda p: (posted.append(p), json.dumps({"ok": True, **p}))[1]):
        raw = tools.core_react({
            "reaction": "car",
            "annotations": [{"kind": "number", "num": 1, "text": "TURBO", "pos": [0.5, 0, 0]}],
            "duration_ms": 12000,
        })
    assert json.loads(raw)["ok"] is True
    assert posted[-1]["reaction"] == "car"
    assert posted[-1]["annotations"][0]["text"] == "TURBO"


def test_frontend_wires_holo_studio_and_core_engine():
    html = (STATIC_DIR / "notes.html").read_text(encoding="utf-8")
    core_js = (STATIC_DIR / "assimilis-core.js").read_text(encoding="utf-8")
    holo_js = (STATIC_DIR / "assimilis-holo.js").read_text(encoding="utf-8")
    notes_js = (STATIC_DIR / "assimilis-notes.js").read_text(encoding="utf-8")
    cmd_js = (STATIC_DIR / "assimilis-command.js").read_text(encoding="utf-8")
    tools_json = (STATIC_DIR / "assimilis-tools.json").read_text(encoding="utf-8")

    assert html.index("assimilis-holo-engine.js") < html.index("assimilis-core.js")
    assert "assimilis-holo-studio.css" in html and "assimilis-holo-studio.js" in html
    assert "quickHoloStudioBtn" in html
    assert "AssimilisHoloEngine" in core_js
    assert "e.type === 'core_react'" in holo_js and "AssimilisWorld.coreReact" in holo_js
    assert "holo_morph:  { type: 'holo_morph' }" in notes_js
    assert "AssimilisHoloStudio.buildBodyHtml" in notes_js and "AssimilisHoloStudio.mount" in notes_js
    assert "../world?solo=holo_morph" in cmd_js and "/world?solo=holo_morph" in tools_json
    for worker in ("service_worker.js", "sw.js"):
        w = (STATIC_DIR / worker).read_text(encoding="utf-8")
        assert "assimilis-holo-engine.js" in w and "assimilis-holo-studio.js" in w


def test_assimilis_holo_lab_skill_meets_hermes_authoring_standards():
    assert SKILL_PATH.is_file(), f"Missing skill file at {SKILL_PATH}"
    text = SKILL_PATH.read_text(encoding="utf-8")
    fm_match = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    assert fm_match, "SKILL.md must start with YAML frontmatter"
    fm = fm_match.group(1)
    desc_match = re.search(r'^description:\s*"([^"]+)"', fm, re.M)
    assert desc_match, "SKILL.md must declare a quoted description"
    desc = desc_match.group(1)
    assert len(desc) <= 60, f"description too long ({len(desc)} > 60): {desc!r}"
    assert desc.endswith("."), f"description must end with a period: {desc!r}"
    for heading in ("## When to Use", "## Prerequisites", "## How to Run", "## Quick Reference", "## Procedure", "## Pitfalls", "## Verification"):
        assert heading in text, f"Missing required Hermes skill heading: {heading}"
    assert "`hud_display`" in text and "`core_react`" in text and "`holo_model`" in text
    # the reference-first method is the heart of the skill
    for must in ("reference", "dimensions", "REF ✓", "smooth", "inside-out", "holo_preview.mjs"):
        assert must.lower() in text.lower(), must


def test_holo_engine_3d_cad_parsers_and_webgl_wiring():
    engine_path = STATIC_DIR / "assimilis-holo-engine.js"
    webgl_path = STATIC_DIR / "assimilis-holo-webgl.js"
    assert webgl_path.exists()
    assert "assimilis-holo-webgl.js" in (STATIC_DIR / "notes.html").read_text(encoding="utf-8")
    assert "assimilis-holo-webgl.js" in (STATIC_DIR / "service_worker.js").read_text(encoding="utf-8")
    assert "assimilis-holo-webgl.js" in (STATIC_DIR / "sw.js").read_text(encoding="utf-8")

    js = f"""
    const E = require({json.dumps(str(engine_path))});

    // 1. High-density cap & built-in CAD wireframe output
    if (E.PARTICLE_MAX !== 25000) throw new Error('expected PARTICLE_MAX=25000');
    const car = E.buildBuiltinModel('car', 8000);
    if (car.length !== 8000) throw new Error('car count mismatch');
    if (!(car.wire instanceof Float32Array) || car.wire.length < 64) throw new Error('car missing CAD wireframe buffer');

    // 2. OBJ parser (quad + triangle cube faces, negative indices)
    const objTxt = [
      'v -1 -1 -1', 'v 1 -1 -1', 'v 1 1 -1', 'v -1 1 -1',
      'v -1 -1  1', 'v 1 -1  1', 'v 1 1  1', 'v -1 1  1',
      'f 1 2 3 4', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8'
    ].join('\\n');
    const objMesh = E.parseModelFile('cube.obj', objTxt);
    if (!objMesh || objMesh.triCount !== 12 || objMesh.edgeCount < 12) {{
      throw new Error('OBJ parse failed: ' + JSON.stringify(objMesh && {{t:objMesh.triCount, e:objMesh.edgeCount}}));
    }}
    const objPts = E.sampleMeshToHologram(objMesh, 25000);
    if (objPts.length !== 25000 || !(objPts.wire instanceof Float32Array)) throw new Error('OBJ sampling failed');

    // 3. Binary STL parser (2 triangles)
    const stlBuf = new ArrayBuffer(84 + 2 * 50);
    const sdv = new DataView(stlBuf);
    sdv.setUint32(80, 2, true);
    const writeTri = (idx, verts) => {{
      const base = 84 + idx * 50 + 12;
      verts.forEach((v, k) => {{
        sdv.setFloat32(base + k * 12, v[0], true);
        sdv.setFloat32(base + k * 12 + 4, v[1], true);
        sdv.setFloat32(base + k * 12 + 8, v[2], true);
      }});
    }};
    writeTri(0, [[0,0,0], [2,0,0], [1,2,1]]);
    writeTri(1, [[0,0,0], [1,2,1], [0,2,0]]);
    const stlMesh = E.parseModelFile('part.stl', stlBuf);
    if (!stlMesh || stlMesh.triCount !== 2 || stlMesh.edgeCount < 4) throw new Error('Binary STL parse failed');

    // 4. ASCII STL parser
    const asciiStl = 'solid t\\nfacet normal 0 0 1\\nouter loop\\nvertex 0 0 0\\nvertex 1 0 0\\nvertex 0 1 1\\nendloop\\nendfacet\\nendsolid t';
    const astlMesh = E.parseModelFile('ascii.stl', Buffer.from(asciiStl).buffer);
    if (!astlMesh || astlMesh.triCount !== 1) throw new Error('ASCII STL parse failed');

    // 5. Real GLB (glTF 2.0 binary) parser with node translation + indexed triangles
    const posArr = new Float32Array([0,0,0, 1,0,0, 0,1,0, 0,0,1]);
    const idxArr = new Uint16Array([0,1,2, 0,2,3, 0,3,1, 1,3,2]);
    const binBytes = new Uint8Array(posArr.byteLength + idxArr.byteLength);
    binBytes.set(new Uint8Array(posArr.buffer), 0);
    binBytes.set(new Uint8Array(idxArr.buffer), posArr.byteLength);
    const binPad = (4 - (binBytes.byteLength % 4)) % 4;
    const gltf = {{
      asset: {{ version: '2.0' }},
      scene: 0,
      scenes: [{{ nodes: [0] }}],
      nodes: [{{ mesh: 0, translation: [0, 0.5, 0] }}],
      meshes: [{{ primitives: [{{ attributes: {{ POSITION: 0 }}, indices: 1 }}] }}],
      buffers: [{{ byteLength: binBytes.byteLength }}],
      bufferViews: [
        {{ buffer: 0, byteOffset: 0, byteLength: posArr.byteLength }},
        {{ buffer: 0, byteOffset: posArr.byteLength, byteLength: idxArr.byteLength }}
      ],
      accessors: [
        {{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }},
        {{ bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' }}
      ]
    }};
    const jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const totalLen = 12 + 8 + jsonBytes.byteLength + jsonPad + 8 + binBytes.byteLength + binPad;
    const glb = new ArrayBuffer(totalLen);
    const gdv = new DataView(glb);
    const gu8 = new Uint8Array(glb);
    gdv.setUint32(0, 0x46546C67, true);
    gdv.setUint32(4, 2, true);
    gdv.setUint32(8, totalLen, true);
    gdv.setUint32(12, jsonBytes.byteLength + jsonPad, true);
    gdv.setUint32(16, 0x4E4F534A, true);
    gu8.set(jsonBytes, 20);
    for (let k = 0; k < jsonPad; k += 1) gu8[20 + jsonBytes.byteLength + k] = 0x20;
    const binChunkOff = 20 + jsonBytes.byteLength + jsonPad;
    gdv.setUint32(binChunkOff, binBytes.byteLength + binPad, true);
    gdv.setUint32(binChunkOff + 4, 0x004E4942, true);
    gu8.set(binBytes, binChunkOff + 8);
    const glbMesh = E.parseModelFile('tetra.glb', glb);
    if (!glbMesh || glbMesh.triCount !== 4 || glbMesh.edgeCount !== 6) {{
      throw new Error('GLB parse failed: ' + JSON.stringify(glbMesh && {{t:glbMesh.triCount, e:glbMesh.edgeCount}}));
    }}

    console.log(JSON.stringify({{ ok: true, objTris: objMesh.triCount, stlTris: stlMesh.triCount, glbTris: glbMesh.triCount, glbEdges: glbMesh.edgeCount }}));
    """
    proc = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True)
    data = json.loads(proc.stdout.strip())
    assert data["ok"] is True
    assert data["glbTris"] == 4 and data["glbEdges"] == 6



def test_holo_model_posts_a_hologram_spec_and_the_queue_validates_it():
    if str(PLUGIN_DIR.parent) not in sys.path:
        sys.path.insert(0, str(PLUGIN_DIR.parent))
    from hud_display import tools
    from api import hud_panels

    posted = []
    with patch.object(tools, "_post", side_effect=lambda p: (posted.append(p), json.dumps({"ok": True}))[1]):
        assert json.loads(tools.holo_model({"model": "sportscar"}))["ok"] is True
        spec = {"title": "Coupe", "reference": {"dimensions": {"length": 4.8}}, "parts": [{"shape": "body", "length": 4.8}]}
        assert json.loads(tools.holo_model({"spec": spec, "replace": True}))["ok"] is True
        assert "error" in json.loads(tools.holo_model({}))
    assert posted[0]["media"] == "hologram" and json.loads(posted[0]["body"])["model"] == "sportscar"
    body = json.loads(posted[1]["body"])
    assert body["replace"] is True and body["parts"][0]["shape"] == "body"

    ok, code = hud_panels.summon({"media": "hologram", "title": "x", "body": posted[1]["body"]})
    assert code == 200 and ok["ok"] is True
    bad, code = hud_panels.summon({"media": "hologram", "title": "x", "body": "not json"})
    assert code == 400 and "JSON object" in bad["error"]
