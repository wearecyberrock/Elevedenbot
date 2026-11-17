"""Open Generative AI in the studio (copy-first, 2026-11-17): its own MuAPI client and model catalog, run on the server.

Every run here goes to a stand-in MuAPI on this machine (ASSIMILIS_MUAPI_TEST_BASE), never to MuAPI itself, so
nothing is paid for. The stand-in answers as MuAPI's API does in Open Generative AI's own client: a submit that gives
a request id, then a result to poll.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "static" / "assimilis-plugins.json").read_text())["plugins"]}
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed: Open Generative AI's client runs in Node")
KEY = "test-muapi-key-not-real"


class StandIn:
    def __init__(self):
        self.calls, self.fail = [], False
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, body):
                data = json.dumps(body).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n) or b"{}")
                outer.calls.append({"method": "POST", "path": self.path, "key": self.headers.get("x-api-key"), "body": body})
                self._send(200, {"request_id": "req-1", "status": "processing"})

            def do_GET(self):
                outer.calls.append({"method": "GET", "path": self.path, "key": self.headers.get("x-api-key")})
                if outer.fail:
                    self._send(200, {"status": "failed", "error": "The model refused the prompt"})
                else:
                    ext = "mp4" if any("t2v" in c["path"] or "video" in c["path"] for c in outer.calls if c["method"] == "POST") else "png"
                    self._send(200, {"status": "completed", "outputs": [f"https://cdn.example.com/out.{ext}"]})

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"


@pytest.fixture()
def muapi(monkeypatch, tmp_path):
    s = StandIn()
    monkeypatch.setenv("ASSIMILIS_STUDIO_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_MUAPI_TEST_BASE", s.base)
    monkeypatch.setenv("MUAPI_API_KEY", KEY)
    yield s
    s.server.shutdown()


def _wait(world_studio, job_id, limit=60):
    end = time.time() + limit
    while time.time() < end:
        j = world_studio.jobs([job_id])["jobs"][0]
        if j["status"] not in ("queued", "running"):
            return j
        time.sleep(0.2)
    raise AssertionError("the run didn't finish")


def test_the_engine_is_the_original_unchanged():
    out = subprocess.run([NODE or "node", str(ROOT / "scripts" / "gen_open_generative_ai.mjs"), "--check"],
                         capture_output=True, text=True, cwd=str(REPO))
    assert out.returncode == 0, out.stderr
    src = json.loads((REPO / "components" / "open-generative-ai" / "SOURCE.json").read_text())
    gen = json.loads((ROOT / "api" / "open_generative_ai" / "engine" / "GENERATED.json").read_text())
    assert gen["source"]["commit"] == src["commit"] == "b57f02f7ad7712dc5f611f2c4e792d28269e94ab"
    assert (ROOT / "api" / "open_generative_ai" / "engine" / "LICENSE").read_text().startswith("MIT License")
    for f in gen["files"]:
        assert (ROOT / "api" / "open_generative_ai" / "engine" / f).read_bytes() == \
            (REPO / "components" / "open-generative-ai" / "packages" / "studio" / "src" / f).read_bytes(), f


@needs_node
def test_its_catalog_runs_here():
    from api import open_generative_ai as ogai
    cat = ogai.catalog()
    assert len(cat["image"]) == 91 and len(cat["video"]) == 121
    nano = next(m for m in cat["image"] if m["id"] == "nano-banana")
    assert nano["name"] == "Nano Banana" and "16:9" in nano["aspects"]
    lite = next(m for m in cat["video"] if m["id"] == "seedance-lite-t2v")
    assert 8 in lite["durations"] and "720p" in lite["resolutions"]


@needs_node
def test_an_image_runs_through_its_own_client_with_the_key_from_the_server(muapi, tmp_path):
    from api import world_studio
    payload, code = world_studio.handle({"op": "start", "prompt": "a lighthouse at dusk", "model": "ogai:nano-banana",
                                         "settings": {"aspect_ratio": "16:9", "not_an_input": "x"}})
    assert code == 200, payload
    j = _wait(world_studio, payload["jobs"][0]["id"])
    assert j["status"] == "done", j
    post = next(c for c in muapi.calls if c["method"] == "POST")
    assert post["path"] == "/api/v1/nano-banana" and post["key"] == KEY
    assert post["body"]["prompt"] == "a lighthouse at dusk" and post["body"]["aspect_ratio"] == "16:9"
    assert "not_an_input" not in post["body"]
    assert any(c["path"] == "/api/v1/predictions/req-1/result" and c["key"] == KEY for c in muapi.calls if c["method"] == "GET")
    run = j["run"]
    assert run["url"] == "https://cdn.example.com/out.png" and run["ogai"] == "nano-banana" and "MuAPI" in run["label"]
    # The key never reaches the gallery, the job or the status.
    assert KEY not in (tmp_path / "assimilis-studio.json").read_text()
    assert KEY not in json.dumps(j) and KEY not in json.dumps(world_studio.status())


@needs_node
def test_a_video_takes_the_models_own_lengths_and_resolutions(muapi):
    from api import world_studio
    payload, code = world_studio.handle({"op": "start", "prompt": "waves on a reef", "model": "ogai:seedance-lite-t2v",
                                         "settings": {"duration": 8, "resolution": "720p", "aspect_ratio": "9:16"}})
    assert code == 200, payload
    assert payload["jobs"][0]["kind"] == "video"
    j = _wait(world_studio, payload["jobs"][0]["id"])
    assert j["status"] == "done", j
    body = next(c for c in muapi.calls if c["method"] == "POST")["body"]
    assert body["duration"] == 8 and body["resolution"] == "720p" and body["aspect_ratio"] == "9:16"
    # A length the model doesn't offer is dropped before it is sent.
    from api import open_generative_ai as ogai
    _, lite = ogai.get_model("ogai:seedance-lite-t2v")
    assert "duration" not in ogai.clean_settings(lite, "video", {"duration": 99})


@needs_node
def test_a_failed_run_is_a_tile_with_muapis_reason(muapi):
    from api import world_studio
    muapi.fail = True
    payload, _ = world_studio.handle({"op": "start", "prompt": "a red bicycle", "model": "ogai:nano-banana"})
    j = _wait(world_studio, payload["jobs"][0]["id"])
    assert j["status"] == "failed" and "refused the prompt" in j["error"]
    tile = world_studio.gallery()["runs"][0]
    assert tile["url"] == "" and tile["status"] == "refused" and tile["ogai"] == "nano-banana"


@needs_node
def test_without_a_key_it_says_so_and_sends_nothing(muapi, monkeypatch):
    from api import world_studio
    monkeypatch.delenv("MUAPI_API_KEY")
    payload, code = world_studio.handle({"op": "start", "prompt": "x", "model": "ogai:nano-banana"})
    assert code == 400 and "MUAPI_API_KEY" in payload["error"]
    st = world_studio.ogai_status()
    assert st["ready"] is False and st["image"] == 91 and "MUAPI_API_KEY" in st["why"]
    assert muapi.calls == []
    payload, code = world_studio.handle({"op": "start", "prompt": "x", "model": "ogai:no-such-model"})
    assert code == 400 and "no model" in payload["error"]


def test_the_worker_reaches_only_muapi():
    run = (ROOT / "api" / "open_generative_ai" / "run.mjs").read_text()
    assert "if (!url.startsWith(MUAPI + '/')) throw" in run and "redirect: 'manual'" in run
    init = (ROOT / "api" / "open_generative_ai" / "__init__.py").read_text()
    assert 'KEEP_ENV = ("PATH", "HOME"' in init          # the worker gets no other settings from the server


def test_the_card_and_the_catalog():
    assert CATALOG["open-generative-ai"]["native"] == "studio" == CATALOG["open-higgsfield"]["native"]
    assert "components/open-generative-ai/" in CATALOG["open-generative-ai"]["licence_note"]
    for name in ("function studioOgaiLoad", "function studioOgaiSettingsHtml", "function studioOgaiMoreHtml",
                 "studioOgaiSet(objId, key, value)", "op: 'ogai_catalog'", "Needs a MuAPI key"):
        assert name in JS, name
    assert "o.pluginId === 'open-generative-ai'" in JS
