"""Assimilis builds systems: sub-canvases with inputs and outputs, blueprints with a check, recipes, custom
objects made by the AI or by people (sandboxed), and the ink toolbox (owner, 2026-11-14)."""
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")


def test_subcanvas_is_a_canvas_inside_a_canvas_with_ports():
    for t in ("subcanvas:", "port_in:", "port_out:", "custom:"):
        assert re.search(r"\n    " + t + r"\s+\{ icon:", JS), t
    assert "function enterSubcanvas(id)" in JS and "function exitSubcanvas(levels)" in JS
    assert "case 'subcanvas': return subcanvasOutput(obj, portId);" in JS and "case 'port_in': return portInValue(obj);" in JS
    assert "const SUBCANVAS_MAX_DEPTH = 6;" in JS and "stateContains(inner, state)" in JS        # depth limit, no loops
    assert "const root = rootState();" in JS                                                    # the whole canvas is saved
    assert 'id="worldCrumbs"' in HTML and "exitSubcanvas(1);" in JS                             # breadcrumbs and Esc
    assert "return rootState().objects.filter((o) => o.isConversation);" in JS                  # chats stay with the canvas


def test_blueprints_build_lay_out_check_and_report():
    assert "function applyBlueprint(rawBp)" in JS and "function layoutBlueprint(items, wires)" in JS
    assert "function verifyBuild(container, made, target)" in JS
    assert "pushHistorySnapshot('Build ' + title);" in JS                                       # one undo step
    assert "const BLUEPRINT_MAX = 40;" in JS
    assert "if ((act === 'build' || act === 'blueprint') && !autoBuildPreferred())" in JS          # plan card first
    assert "function planCardHtml(jsonStr, mut)" in JS and "AssimilisWorld.buildPlan('${key}')" in JS
    assert "Build systems without asking" in JS
    assert "!conv._autoFixed" in JS                                                             # one automatic fix round


def test_the_agent_is_taught_to_build_and_make_objects():
    assert "[Assimilis World builder playbook]" in JS
    assert '"action":"build"' in JS and '"action":"define_object"' in JS
    assert "Prefer one \\\"build\\\" over many small steps" in JS or 'Prefer one "build" over many small steps' in JS


def test_recipes_cover_common_systems():
    ids = re.findall(r"\{ id: '([a-z]+)', name: '", JS[JS.index("const RECIPES = ["):JS.index("];", JS.index("const RECIPES = ["))])
    assert {"inventory", "sales", "budget", "study", "crm", "content"} <= set(ids)


def test_custom_objects_run_sandboxed_with_ports():
    assert 'sandbox="allow-scripts"' in JS and "allow-same-origin" not in JS[JS.index("function buildCustomBodyHtml"):JS.index("function postCustomInputs")]
    assert "const CUSTOM_MAX_CODE = 60000;" in JS
    assert "e.source" in JS[JS.index("window.addEventListener('message', (e) => {"):JS.index("function openObjectMaker")]   # only its own frame
    assert "replace(/<\\/script/gi" in JS                                                       # code cannot break out of its script
    assert "Make an object…" in JS and "function openObjectMaker(defId, objId)" in JS


def test_ink_toolbox_tools_eraser_selection_duplicate_wire():
    for tool in ("pen", "pencil", "marker", "highlighter", "brush", "line", "arrow", "rect", "ellipse", "eraser", "select", "wire"):
        assert re.search(r"\n    " + tool + r":\s+\{ label:", JS), tool
    assert "function brushOutlineD(pts, width)" in JS and "function shapeOf(tool, a, b, snap)" in JS
    assert "let eraserPart = false;" in JS                                                      # whole strokes or part
    assert "function selectInPolygon(poly)" in JS and "function duplicateSelection()" in JS
    assert "function selectionToSubcanvas()" in JS
    assert "stroke.attach = host.id" in JS and "requestInkRender()" in JS                        # ink sticks to objects
    assert "ink: JSON.parse(JSON.stringify(state.ink || []))" in JS                              # ink is undoable
    assert 'id="inkToolBtn"' in HTML and 'data-tool="wire"' in HTML and 'id="inkSelBar"' in HTML
    assert "bottom: 92px;" in CSS                                                               # above the prompt bar


def test_ai_brain_passes_on_its_latest_answer():
    assert "// An AI Brain passes on its latest answer (without its canvas actions)." in JS


def test_canvases_and_object_types_sync_through_the_server(tmp_path, monkeypatch):
    import json
    from api import world_canvas as wc
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    canvas = json.dumps({"worldName": "Shop", "objects": [{"id": "obj-1", "type": "note"}], "wires": []})
    assert wc.handle({"op": "put", "id": "default", "data": canvas, "saved_at": 2000})[1] == 200
    assert wc.handle({"op": "put", "id": "default", "data": canvas, "saved_at": 1000})[1] == 409     # older copy refused
    got, status = wc.handle({"op": "get", "id": "default"})
    assert status == 200 and got["saved_at"] == 2000 and json.loads(got["data"])["worldName"] == "Shop"
    assert wc.handle({"op": "list"})[0]["canvases"][0]["objects"] == 1
    for bad in ({"op": "put", "id": "../x", "data": canvas}, {"op": "put", "id": "a", "data": "not json"}, {"op": "put", "id": "a", "data": "[]"}):
        assert wc.handle(bad)[1] == 400
    assert wc.handle({"op": "types_put", "types": [{"id": "ot-a", "name": "A"}, {"id": "evil"}]})[0] == {"stored": 1}
    assert wc.handle({"op": "types_get"})[0]["types"][0]["id"] == "ot-a"
    assert '"/api/world/canvas"' in (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert "scheduleServerSync(activeCanvasId, raw, root.savedAt, root.worldName);" in JS and "function pullServerCanvas(canvasId, onNewer)" in JS
