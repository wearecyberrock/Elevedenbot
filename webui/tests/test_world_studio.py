"""The studio (Open Higgsfield · assimilated) and the Image object's real Generate (2026-11-17).

The server module runs here with the agent's image and video tools swapped for stand-ins, so nothing is paid for.
"""
import json
import sys
import threading
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))


@pytest.fixture()
def studio(tmp_path, monkeypatch):
    calls = {"image": [], "video": []}
    gate = {"hold": None}
    ig = types.ModuleType("tools.image_generation_tool")

    def image_generate_tool(prompt, aspect_ratio="landscape", seed=None, **_):
        calls["image"].append({"prompt": prompt, "shape": aspect_ratio, "seed": seed})
        if gate["hold"]:
            gate["hold"].wait(5)
        if prompt.startswith("fail"):
            return json.dumps({"success": False, "error": "The model refused"})
        where = "https://cdn.example/x.png" if "web" in prompt else str(tmp_path / "out.png")
        return json.dumps({"success": True, "image": where, "model": "sample-model"})

    ig.image_generate_tool = image_generate_tool
    ig.check_image_generation_requirements = lambda: True
    vg = types.ModuleType("tools.video_generation_tool")
    vg.check_video_generation_requirements = lambda: True

    def handle_video(args, **_):
        calls["video"].append(args)
        return json.dumps({"success": True, "video": "https://cdn.example/v.mp4", "model": "sample-video"})

    vg._handle_video_generate = handle_video
    pkg = types.ModuleType("tools")
    pkg.image_generation_tool, pkg.video_generation_tool = ig, vg
    monkeypatch.setitem(sys.modules, "tools", pkg)
    monkeypatch.setitem(sys.modules, "tools.image_generation_tool", ig)
    monkeypatch.setitem(sys.modules, "tools.video_generation_tool", vg)
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path))
    from api import world_studio
    return world_studio, calls, gate, ig


def test_an_image_is_made_by_the_agents_own_tool_and_kept_in_the_gallery(studio):
    ws, calls, _, _ = studio
    out, code = ws.handle({"op": "image", "prompt": "  a lighthouse   at dawn ", "aspect": "9:16", "seed": 7})
    assert code == 200 and out["ok"]
    run = out["run"]
    assert calls["image"] == [{"prompt": "a lighthouse at dawn", "shape": "portrait", "seed": 7}]
    assert run["kind"] == "image" and run["aspect"] == "9:16" and run["model"] == "sample-model"
    assert run["url"].startswith("api/media?path=%2F") and run["url"].endswith("out.png")   # a file here: through /api/media
    web, _ = ws.handle({"op": "image", "prompt": "on the web", "aspect": "1:1"})
    assert web["run"]["url"] == "https://cdn.example/x.png"
    g, _ = ws.handle({"op": "gallery"})
    assert [r["prompt"] for r in g["runs"]] == ["on the web", "a lighthouse at dawn"]       # newest first
    gone, _ = ws.handle({"op": "forget", "id": run["id"]})
    assert gone == {"ok": True}
    assert [r["prompt"] for r in ws.handle({"op": "gallery"})[0]["runs"]] == ["on the web"]
    assert ws.handle({"op": "forget", "id": run["id"]})[1] == 400


def test_what_the_studio_refuses(studio):
    ws, calls, _, _ = studio
    assert ws.handle({"op": "image", "prompt": "   "}) == ({"error": "Say what to make"}, 400)
    assert ws.handle({"op": "image", "prompt": "x", "aspect": "7:3"})[1] == 400
    assert ws.handle({"op": "video", "prompt": "x", "aspect": "16:9", "resolution": "4k"})[1] == 400
    assert ws.handle({"op": "image", "prompt": "fail please"}) == ({"error": "The model refused"}, 400)
    assert ws.handle({"op": "nope"})[1] == 400 and ws.handle("text")[1] == 400
    assert ws.browser_url("http://plain.example/x.png") == ""          # only https or a file on this server
    assert ws.browser_url("javascript:alert(1)") == ""
    assert len(calls["image"]) == 1                                     # only the one that reached the backend


def test_a_video_goes_to_the_agents_video_tool(studio):
    ws, calls, _, _ = studio
    out, code = ws.handle({"op": "video", "prompt": "waves", "aspect": "9:16", "resolution": "1080p", "duration": 6})
    assert code == 200 and out["run"]["url"] == "https://cdn.example/v.mp4" and out["run"]["kind"] == "video"
    assert calls["video"] == [{"prompt": "waves", "aspect_ratio": "9:16", "resolution": "1080p", "duration": 6}]


def test_status_says_what_this_server_can_make(studio):
    ws, _, _, ig = studio
    assert ws.handle({"op": "status"})[0] == {"image": True, "video": True, "why": ""}
    ig.check_image_generation_requirements = lambda: False
    ig._build_no_backend_setup_message = lambda: "Set FAL_KEY or pick a provider"
    st = ws.handle({"op": "status"})[0]
    assert st["image"] is False and st["why"] == "Set FAL_KEY or pick a provider"


def test_two_runs_at_most_so_a_double_click_never_pays_twice(studio):
    ws, calls, gate, _ = studio
    gate["hold"] = threading.Event()
    started = [threading.Thread(target=ws.handle, args=({"op": "image", "prompt": f"slow {i}"},)) for i in range(2)]
    for t in started:
        t.start()
    while len(calls["image"]) < 2:
        pass
    third = ws.handle({"op": "image", "prompt": "third"})
    gate["hold"].set()
    for t in started:
        t.join(5)
    assert third == ({"error": "Two runs are going already. Wait for one to finish."}, 400)
    assert len(calls["image"]) == 2


def test_the_route_and_the_catalog():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/studio":' in routes and "world_studio.handle(body)" in routes
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "open-higgsfield")
    assert spec["native"] == "studio" and spec["comes_in"] == "code" and spec["licence"] == "none"
    notice = (ROOT.parent / "NOTICE.md").read_text(encoding="utf-8")
    assert "Open Higgsfield (the idea of the World's studio" in notice and "none of its code copied" in notice


def test_a_card_is_its_assimilis_version_until_the_owner_runs_the_original():
    assert "return spec && spec.native && PLUG_NATIVE[spec.native] && !plugAddress(spec.id) ? PLUG_NATIVE[spec.native] : null;" in JS
    body = JS[JS.index("  function buildPluginBodyHtml(obj) {"):JS.index("  if (typeof fetch === 'function' && typeof document !== 'undefined' && document.querySelector) loadPlugins()")]
    assert body.index("const native = plugNative(spec);") < body.index("const gui = plugGuiUrl(spec);")
    run = JS[JS.index("  async function pluginRun(obj) {"):JS.index("  function pluginReport(obj) {")]
    assert "if (plugNative(spec)) return;" in run                     # a wired flow never makes paid images by itself
    assert "if (native) native.mount(obj); else pluginRefresh(obj);" in JS
    assert "PLUG_NATIVE.studio = {" in JS and "fetch('assimilis-plugins.json?v=2')" in JS
    studio = JS[JS.index("  function studioHtml(obj, spec, full) {"):JS.index("  async function studioMake(objId) {")]
    assert "${escHtml(obj.studioPrompt || '')}" in studio and "${escHtml(note)}" in studio
    assert "Run your own ${escHtml(spec.software)} instead" in studio
    assert "const studioBusy = new Set();" in JS and "studioBusy.has(obj.id)" in JS


def test_the_image_objects_generate_is_real_or_says_it_is_a_sketch():
    gen = JS[JS.index("  async function generateImageOnNode(objId, opts) {"):JS.index("  function imageBusy(obj, on) {")]
    assert "assimilisApi('/api/world/studio', { op: 'image'" in gen
    assert "toast(!prompt ? 'A sketch: write what to make, then Generate' : 'A sketch: no image model is set up on this server" in gen
    assert "Generated ${obj.aspect}" not in JS                        # the old message claimed an image it never made
    assert "const imageGenBusy = new Set();" in JS and "obj.genBusy" not in JS     # never saved with the canvas
    assert "generateImageOnNode(obj.id, { sketchOnly: true });" in JS              # agent edits: the free sketch only
    assert "await generateImageOnNode(node.id);" in JS                             # batch: one paid run at a time
    assert "if (/^api\\/media\\?path=/.test(s)) return apiRoot() + s;" in JS


def test_the_studio_styles_use_tokens_only():
    block = CSS[CSS.index("/* Assimilis versions of plugin tools"):CSS.index(".plug-card .app-tile .plug-mark")]
    assert "#" not in block and "animation" not in block and "transition" not in block
    assert ".studio-grid { display: grid;" in block


def _wait_jobs(ws, ids, until=("done", "failed", "canceled")):
    import time as _t
    for _ in range(200):
        js = ws.handle({"op": "jobs", "ids": ids})[0]["jobs"]
        if all(j["status"] in until for j in js):
            return js
        _t.sleep(0.02)
    raise AssertionError(js)


def test_background_runs_a_batch_of_four_and_a_failed_tile_to_retry(studio):
    ws, calls, _, _ = studio
    out, code = ws.handle({"op": "start", "kind": "image", "prompt": "a red kite", "aspect": "16:9", "count": 4})
    assert code == 200 and len(out["jobs"]) == 4 and {j["status"] for j in out["jobs"]} <= {"queued", "running"}
    js = _wait_jobs(ws, [j["id"] for j in out["jobs"]])
    assert [j["status"] for j in js] == ["done"] * 4 and all(j["run"]["aspect"] == "16:9" for j in js)
    assert len({c["seed"] for c in calls["image"]}) == 4                  # four different pictures
    bad = ws.handle({"op": "start", "kind": "image", "prompt": "fail this one", "aspect": "1:1"})[0]["jobs"][0]
    js = _wait_jobs(ws, [bad["id"]])
    assert js[0]["status"] == "failed" and js[0]["error"] == "The model refused"
    tile = ws.handle({"op": "gallery"})[0]["runs"][0]
    assert tile["status"] == "refused" and tile["error"] == "The model refused" and tile["url"] == ""
    assert tile["prompt"] == "fail this one" and tile["aspect"] == "1:1"   # what a retry needs
    assert ws.handle({"op": "start", "kind": "image", "prompt": "x", "count": 9})[0]["jobs"].__len__() == 4
    _wait_jobs(ws, [j["id"] for j in ws.handle({"op": "jobs", "ids": []})[0]["jobs"]])
    assert ws.handle({"op": "jobs", "ids": ["job-gone"]})[0]["jobs"][0]["status"] == "lost"


def test_cancel_stops_waiting_and_a_late_result_is_still_kept(studio):
    ws, calls, gate, _ = studio
    gate["hold"] = threading.Event()
    job = ws.handle({"op": "start", "kind": "image", "prompt": "slow one"})[0]["jobs"][0]
    while not calls["image"]:
        pass
    c = ws.handle({"op": "cancel", "id": job["id"]})[0]
    assert c["job"]["status"] == "canceled"
    gate["hold"].set()
    js = _wait_jobs(ws, [job["id"]], until=("canceled",))
    import time as _t
    for _ in range(100):
        runs = ws.handle({"op": "gallery"})[0]["runs"]
        if runs and runs[0].get("late"):
            break
        _t.sleep(0.02)
    assert runs[0]["prompt"] == "slow one" and runs[0]["late"] is True    # paid for, so not thrown away
    assert runs[1]["status"] == "canceled" and runs[1]["url"] == "" and runs[1]["prompt"] == "slow one"
    assert ws.handle({"op": "cancel", "id": "job-nope"})[1] == 400


def test_too_many_waiting_is_refused(studio):
    ws, calls, gate, _ = studio
    gate["hold"] = threading.Event()
    ids = []
    for _ in range(2):
        ids += [j["id"] for j in ws.handle({"op": "start", "kind": "image", "prompt": "hold", "count": 4})[0]["jobs"]]
    refused = ws.handle({"op": "start", "kind": "image", "prompt": "one more"})
    gate["hold"].set()
    _wait_jobs(ws, ids)
    assert refused[1] == 400 and "waiting already" in refused[0]["error"]


def test_favorites_bulk_forget_and_the_cap(studio, monkeypatch):
    ws, _, _, _ = studio
    monkeypatch.setattr(ws, "MAX_GALLERY", 3)
    made = [ws.handle({"op": "image", "prompt": f"p{i}"})[0]["run"]["id"] for i in range(3)]
    assert ws.handle({"op": "favorite", "ids": [made[0]], "on": True})[0] == {"ok": True, "changed": 1}
    for i in range(3, 6):
        ws.handle({"op": "image", "prompt": f"p{i}"})
    runs = ws.handle({"op": "gallery", "limit": 50})[0]["runs"]
    assert [r["prompt"] for r in runs] == ["p5", "p4", "p3", "p0"]          # p0 is a favorite: kept past the cap
    assert runs[-1]["fav"] is True
    ws.handle({"op": "favorite", "ids": [made[0]], "on": False})          # no longer a favorite: the cap applies
    assert [r["prompt"] for r in ws.handle({"op": "gallery"})[0]["runs"]] == ["p5", "p4", "p3"]
    ids = [r["id"] for r in runs[:2]]
    assert ws.handle({"op": "forget", "ids": ids})[0] == {"ok": True}
    assert [r["prompt"] for r in ws.handle({"op": "gallery"})[0]["runs"]] == ["p3"]
