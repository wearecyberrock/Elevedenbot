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
    assert "return rootState().objects.filter((o) => o.isConversation && !o.isCore);" in JS    # the Core keeps its own (v0.49.15)                  # chats stay with the canvas


def test_blueprints_build_lay_out_check_and_report():
    assert "function applyBlueprint(rawBp)" in JS and "function layoutBlueprint(items, wires)" in JS
    assert "function verifyBuild(container, made, target)" in JS
    assert "pushHistorySnapshot('Build ' + title);" in JS                                       # one undo step
    assert "const BLUEPRINT_MAX = 40;" in JS
    assert "if ((act === 'build' || act === 'blueprint') && (approval === 'ask' || !autoBuildPreferred()))" in JS   # plan card first
    assert "function planCardHtml(jsonStr, mut)" in JS and "AssimilisWorld.buildPlan('${jsStr(key)}')" in JS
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


def test_server_runner_runs_automations_without_a_browser(tmp_path, monkeypatch):
    import json
    from datetime import datetime
    from api import world_canvas as wc, world_runner as wr
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    note = {"id": "n1", "type": "note", "title": "Orders", "books": [{"sections": [{"pages": [{"content": "<p>3 orders today</p>"}]}]}]}
    auto = {"id": "a1", "type": "automation", "title": "Morning", "prompt": "Summarise", "trigger": "schedule", "schedule": "daily 08:00", "action": "none"}
    hook = {"id": "a2", "type": "automation", "title": "Site", "prompt": "Handle", "trigger": "webhook", "hookToken": "tok" + "x" * 30}
    review = {"id": "a3", "type": "automation", "title": "Review", "prompt": "Review", "trigger": "manual", "action": "propose"}
    canvas = {"worldName": "Shop", "objects": [note, auto, hook, review], "wires": [{"from": "n1", "to": "a1"}]}
    wc.handle({"op": "put", "id": "default", "data": json.dumps(canvas), "saved_at": 1000})
    seen = []
    def complete(system, prompt):
        seen.append(prompt)
        return '[{"action":"build","title":"Better","objects":[{"key":"x","type":"note"}]}]' if "propose" in system.lower() or "JSON array" in system else "Done: 3 orders"
    assert wr.is_due("daily 08:00", 0, datetime(2026, 11, 16, 8, 1)) and not wr.is_due("daily 08:00", 0, datetime(2026, 11, 16, 7, 59))
    assert wr.is_due("every 15m", 0, datetime(2026, 11, 16, 7, 0)) and not wr.is_due("weekly mon 09:00", 0, datetime(2026, 11, 17, 10, 0))
    res, _ = wr.run(now=datetime(2026, 11, 16, 8, 5), complete=complete)
    assert [r["object"] for r in res["ran"]] == ["a1"] and "3 orders today" in seen[0]          # wired inputs reach it
    assert wr.run(now=datetime(2026, 11, 16, 8, 6), complete=complete)[0]["ran"] == []       # not twice a day
    assert wc.queue_hook("tok" + "x" * 30, {"order": 42})[1] == 202 and wc.queue_hook("nope" * 6, {})[1] == 404
    res, _ = wr.run(now=datetime(2026, 11, 16, 8, 7), complete=complete)
    assert [r["object"] for r in res["ran"]] == ["a2"] and '"order": 42' in seen[-1]
    wr.run(cid="default", only="a3", complete=complete)
    box, _ = wc.handle({"op": "inbox", "id": "default"})
    assert box["runs"]["a1"]["output"] == "Done: 3 orders" and box["proposals"][0]["mutations"][0]["action"] == "build"
    # The agent tunes (applied by the World) but cannot add or remove objects without a proposal.
    assert wc.handle({"op": "patch", "id": "default", "changes": [{"id": "a1", "set": {"schedule": "hourly"}}]})[1] == 200
    assert wc.handle({"op": "patch", "id": "default", "changes": [{"id": "a1", "set": {"type": "api"}}]})[1] == 400
    box, _ = wc.handle({"op": "inbox", "id": "default", "take_tunings": True})
    assert box["tunings"][0]["set"] == {"schedule": "hourly"} and wc.handle({"op": "inbox", "id": "default"})[0]["tunings"] == []
    summary, _ = wc.handle({"op": "summary", "id": "default"})
    assert {o["id"] for o in summary["objects"]} == {"n1", "a1", "a2", "a3"}


def test_agent_can_build_from_anywhere():
    cli = (REPO.parent / "controlplane" / "world_canvas_cli.py").read_text(encoding="utf-8")
    skill = (REPO.parent / "controlplane" / "hermes_skills" / "assimilis-world" / "SKILL.md").read_text(encoding="utf-8")
    assert '"op": "propose"' in cli and '"op": "patch"' in cli and "X-Assimilis-Owner" in cli
    assert "name: assimilis-world" in skill and "never remove or restructure without a proposal" in skill
    timer = (REPO / "deployment" / "assimilis-world-runner.timer").read_text(encoding="utf-8")
    assert "OnUnitActiveSec=1min" in timer
    for conf in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        text = (REPO / "deployment" / conf).read_text(encoding="utf-8")
        assert "location ~ ^/assimilis-hook/([A-Za-z0-9_-]{20,64})$" in text and "zone=assimilis_hooks" in text
    assert "function pollInbox()" in JS and "applyProposal(pid)" in JS and 'id="worldProposals"' in HTML


def test_microsoft_files_read_and_export():
    import base64, io
    import openpyxl
    from api import world_office
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Stock"; ws.append(["Name", "Qty"]); ws.append(["Rice", 3])
    buf = io.BytesIO(); wb.save(buf)
    res, status = world_office.handle({"op": "read", "name": "stock.xlsx", "data": base64.b64encode(buf.getvalue()).decode()})
    assert status == 200 and res["sheets"][0]["rows"] == [["Name", "Qty"], ["Rice", "3"]]
    out, status = world_office.handle({"op": "xlsx", "sheet": "Out", "rows": [["a", "=cmd()"]]})
    back = openpyxl.load_workbook(io.BytesIO(base64.b64decode(out["data"])))
    assert status == 200 and back.active["B1"].value == "'=cmd()"                      # no formula injection
    assert world_office.handle({"op": "read", "name": "x.exe", "data": base64.b64encode(b"MZ").decode()})[1] == 400


def test_engine_object_runs_only_remote_targets(monkeypatch, tmp_path):
    import types
    from api import world_engine
    monkeypatch.setenv("ASSIMILIS_REPORTS", str(tmp_path))
    for bad in ("/etc/passwd", "file:///etc", "http://insecure.example", "ftp://x"):
        assert world_engine.handle({"target": bad})[1] == 400
    (tmp_path / "assimilation-roamies.json").write_text('{"stage":"blocked at triage","licence":{"spdx":"AGPL-3.0","verdict":"block","why":"Clean-room it"}}')
    (tmp_path / "assimilation-roamies.md").write_text("# report")
    calls = []
    res, status = world_engine.handle({"target": "https://github.com/KenKaiii/Roamies"},
                                      run=lambda args, **kw: calls.append(args) or types.SimpleNamespace(returncode=0, stdout="", stderr=""))
    assert status == 200 and res["verdict"] == "block" and calls[0][2] == "assimilate"


def test_landing_pages_are_rendered_from_fields_and_sandboxed(tmp_path, monkeypatch):
    from api import world_canvas as wc
    monkeypatch.setenv("ASSIMILIS_WORLD_CANVAS_DIR", str(tmp_path))
    assert wc.handle({"op": "page_put", "slug": "Bad Slug!", "page": {"name": "x"}})[1] == 400
    res, status = wc.handle({"op": "page_put", "slug": "jerk-centre", "page": {"name": "Jerk <script>alert(1)</script> Centre", "whatsapp": "+1 876 555 0100", "about": "Best jerk"}})
    assert status == 200 and res["url"] == "/p/jerk-centre"
    page = wc.page_html("jerk-centre")
    assert "<script>" not in page and "&lt;script&gt;" in page and "https://wa.me/18765550100" in page
    routes = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert '"sandbox allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation; default-src \'none\'' in routes
    for conf in ("nginx-site.conf", "assimilis-nginx-site.conf"):
        assert "location ~ ^/p/([a-z0-9][a-z0-9-]{1,39})$" in (REPO / "deployment" / conf).read_text(encoding="utf-8")


def test_business_objects_and_tpu_upgrade():
    for t in ("bizhub:", "website:", "office:", "engine:", "automation:"):
        assert re.search(r"\n    " + t + r"\s+\{ icon:", JS), t
    assert "const HUB_STEPS = [" in JS and "Wha Gwan is the hub" in JS
    for step in ("'whatsapp'", "'gmail'", "'workspace'", "'microsoft'", "'website'", "'payments'"):
        assert "id: " + step in JS
    assert "function tpuPrune(text, userText)" in JS and "function tpuLoopNudge(aiObj)" in JS
    assert "tpuPrune(mutationInstructions, userText) + tpuLoopNudge(aiObj)" in JS
    assert "TokenEconomizer" in (REPO.parent / "NOTICE.md").read_text(encoding="utf-8")


def test_whatsapp_reads_proof_images_and_refuses_random_ones():
    link = (REPO.parent / "organelle" / "channels" / "wahgwan" / "link" / "link.cjs").read_text(encoding="utf-8")
    assert "Kind: payment receipt | bank transfer confirmation | ID document" in link and "Concerns:" in link
    py = (REPO.parent / "controlplane" / "wahgwan_link.py").read_text(encoding="utf-8")
    assert "Never say yes to a random" in py and "purpose='owner' if own else 'evidence'" in py
    media = (REPO.parent / "controlplane" / "owner_media.py").read_text(encoding="utf-8")
    assert "openai-codex','nous','xai-oauth'" not in media and "EVIDENCE_PROMPT" in media


def test_closed_subcanvases_still_compute_custom_objects_and_can_run_inside():
    # Custom objects inside a closed sub-canvas run in hidden sandboxed frames, so its outputs are real.
    assert "function runHeadlessCustoms(sub)" in JS and "const headless = new Map();" in JS
    assert "setTimeout(() => runHeadlessCustoms(obj), 0)" in JS
    assert "hidden = [...headless.values()].find(" in JS
    # "Run inside" goes in and runs the steps its inputs feed.
    assert "async runSubcanvas(id) {" in JS and "AssimilisWorld.runSubcanvas('${jsStr(obj.id)}')" in JS
