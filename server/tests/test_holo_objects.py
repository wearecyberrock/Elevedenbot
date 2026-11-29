"""Holo objects on the canvas: data feeds, sound effects, the agent browser door and the plugin that uses it."""
import http.server
import importlib.util
import json
import os
import re
import shutil
import subprocess
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STATIC = ROOT / "server" / "static"


def _serve(handler_cls):
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


class HoloDataTest(unittest.TestCase):
    def test_fetch_json_and_text(self):
        from api import holo_data

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                body = b'{"cpu": {"percent": 42}}' if self.path == "/j" else b"plain words"
                self.send_response(200)
                self.send_header("Content-Type", "application/json" if self.path == "/j" else "text/plain")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        srv, base = _serve(H)
        try:
            out, code = holo_data.handle({"op": "fetch", "url": base + "/j"})
            self.assertEqual(code, 200)
            self.assertEqual(out["data"]["cpu"]["percent"], 42)
            out, code = holo_data.handle({"op": "fetch", "url": base + "/t"})
            self.assertEqual((code, out["json"], out["data"]), (200, False, "plain words"))
        finally:
            srv.shutdown()

    def test_refuses_other_schemes_and_needs_a_key_for_described_sounds(self):
        from api import holo_data, world_voice
        out, code = holo_data.handle({"op": "fetch", "url": "file:///etc/passwd"})
        self.assertEqual(code, 400)
        if not world_voice.eleven_key():
            out, code = holo_data.handle({"op": "sfx", "text": "a door slams"})
            self.assertEqual(code, 400)
            self.assertIn("ElevenLabs", out["error"])
        out, code = holo_data.handle({"op": "nope"})
        self.assertEqual(code, 400)


class AgentDoorTest(unittest.TestCase):
    def test_agent_ops_are_browsing_only_and_the_door_is_public_with_a_token(self):
        from api import holo_browser
        self.assertEqual(holo_browser.AGENT_OPS, {"open", "navigate", "read", "click", "type", "key", "scroll", "back",
                                                  "forward", "reload", "state", "close"})
        auth = (ROOT / "server" / "api" / "auth.py").read_text(encoding="utf-8")
        self.assertIn("parsed.path == '/api/public/holo/browser'", auth)
        routes = (ROOT / "server" / "api" / "routes.py").read_text(encoding="utf-8")
        door = routes[routes.index('if parsed.path == "/api/public/holo/browser":'):][:1400]
        self.assertIn('"Loopback only"', door)
        self.assertIn("hud_panels.token_ok", door)
        self.assertIn("holo_browser.AGENT_OPS", door)

    def test_plugin_posts_with_the_hud_token_and_installs_everywhere(self):
        seen = {}

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                n = int(self.headers.get("Content-Length") or 0)
                seen["body"] = json.loads(self.rfile.read(n))
                seen["token"] = self.headers.get("X-Assimilis-Hud-Token")
                out = json.dumps({"id": "agent", "url": "https://example.com/", "title": "Example", "text": "x" * 13000}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

        srv, base = _serve(H)
        os.environ["ASSIMILIS_HOLO_BROWSER_URL"] = base + "/api/public/holo/browser"
        os.environ["ASSIMILIS_HUD_TOKEN"] = "tok-123"
        try:
            spec = importlib.util.spec_from_file_location("acb_tools", ROOT / "server" / "hermes-plugins" / "assimilis_canvas" / "tools.py")
            tools = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(tools)
            res = json.loads(tools.canvas_browser({"op": "read"}))
            self.assertEqual(seen["token"], "tok-123")
            self.assertEqual(seen["body"], {"op": "read", "id": "agent"})
            self.assertTrue(res["truncated"])
            self.assertEqual(len(res["text"]), 12000)
        finally:
            srv.shutdown()
            os.environ.pop("ASSIMILIS_HOLO_BROWSER_URL", None)
            os.environ.pop("ASSIMILIS_HUD_TOKEN", None)
        for f in ("start.sh", "deploy/vps/deploy.sh", "deploy/vps/switch-to-v2.sh", "desktop/main.js"):
            self.assertIn("assimilis_canvas", (ROOT / f).read_text(encoding="utf-8"), f)


class WorldWiringTest(unittest.TestCase):
    def test_world_loads_the_module_and_keeps_scheduled_tasks(self):
        html = (STATIC / "notes.html").read_text(encoding="utf-8")
        self.assertLess(html.index("assimilis-holo-objects.js"), html.index("assimilis-notes.js?"))
        self.assertIn("assimilis-holo-objects.css", html)
        js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
        self.assertIn("window.AssimilisHoloObjects.has(obj.type)) return window.AssimilisHoloObjects.buildBodyHtml(obj);", js)
        self.assertIn("window.AssimilisHoloObjects.unmount(obj)", js)
        # The existing Scheduled Tasks object keeps its own type name.
        self.assertIn("tasks:       { icon: '⏰', label: 'Scheduled Tasks'", js)
        self.assertIn("mission:     { icon: '🗂️', label: 'Mission Control", js)
        self.assertNotIn("tasks:       { icon: '🗂️'", js)
        for v in ("three-0.187.0", "hls-1.7.4"):
            self.assertTrue((STATIC / "vendor" / v / "LICENSE").is_file(), v)

    @unittest.skipUnless(shutil.which("node"), "node is needed")
    def test_widget_detection_and_value_paths(self):
        script = r"""
global.window = global; global.document = { currentScript: null, documentElement: { dataset: {} }, body: { classList: { toggle() {} } } };
require(process.argv[1]);
const T = window.AssimilisHoloObjects._test;
console.log(JSON.stringify({
  types: window.AssimilisHoloObjects.menu().map((m) => m.type),
  num: T.detectWidget(4), bars: T.detectWidget([1, 2]), globe: T.detectWidget([{ lat: 1, lon: 2 }]),
  graph: T.detectWidget({ nodes: [], links: [] }), table: T.detectWidget([{ a: 1 }]), text: T.detectWidget('hi'),
  path: T.getPath({ a: { b: [5, { c: 7 }] } }, 'a.b.1.c'),
}));
"""
        r = subprocess.run(["node", "-e", script, str(STATIC / "assimilis-holo-objects.js")], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertEqual(out["types"], ["browser", "datafeed", "holo3d", "soundlab", "stream", "mission"])
        self.assertEqual([out[k] for k in ("num", "bars", "globe", "graph", "table", "text")],
                         ["gauge", "bars", "globe", "graph", "table", "text"])
        self.assertEqual(out["path"], 7)


class HoloModelsTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node"), "node is needed")
    def test_builtins_mesh_and_the_coupe_keeps_real_dimensions(self):
        script = r"""
const M = require(process.argv[1]);
const out = {};
for (const k of ['human', 'armor', 'batsignal']) { const m = M.meshOf(M.resolve(k)); out[k] = m.positions.length / 3; }
let lo = [9, 9, 9], hi = [-9, -9, -9];
for (let i = 0; i <= 200; i++) for (const p of M.coupeSection(i / 200)) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
out.car = { w: hi[0] * 2, h: hi[1], l: hi[2] - lo[2] };
// a different vehicle comes from numbers alone (the skill's workflow): a 4.2 m hatch with its own wheelbase and roof
const hatch = M.makeBody({ shape: 'body', length: 4.2, wheels: { at: [0.8, 3.45], radius: 0.31 }, profile: { top: [[0, 0.75], [0.3, 0.95], [0.45, 1.45], [0.85, 1.42], [1, 1.1]] } });
let hl = [9, 9, 9], hh = [-9, -9, -9];
for (let i = 0; i <= 200; i++) for (const p of M.bodySection(hatch, i / 200)) for (let a = 0; a < 3; a++) { hl[a] = Math.min(hl[a], p[a]); hh[a] = Math.max(hh[a], p[a]); }
out.hatch = { l: hh[2] - hl[2], h: hh[1], wheels: hatch.wheels.map((u) => +(u * 4.2).toFixed(3)) };
const s = M.resolve({ model: 'human', title: 'x', parts: [{ shape: 'sphere', at: [0, 2, 0], r: 0.1 }] });
out.merged = s.parts.length > M.resolve('human').parts.length;
console.log(JSON.stringify(out));
"""
        r = subprocess.run(["node", "-e", script, str(STATIC / "assimilis-holo-models.js")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout.strip().splitlines()[-1])
        for k in ("human", "armor", "batsignal"):
            self.assertGreater(out[k], 5000, k)
        # BMW M4 (G82): 4.794 m long, 1.887 m wide, 1.393 m tall
        self.assertAlmostEqual(out["car"]["h"], 1.393, delta=0.03)
        self.assertAlmostEqual(out["car"]["w"], 1.887, delta=0.03)
        self.assertAlmostEqual(out["car"]["l"], 4.794, delta=0.05)
        self.assertTrue(out["merged"])
        self.assertAlmostEqual(out["hatch"]["l"], 4.2, delta=0.05)
        self.assertAlmostEqual(out["hatch"]["h"], 1.45, delta=0.03)
        self.assertEqual(out["hatch"]["wheels"], [0.8, 3.45])


if __name__ == "__main__":
    unittest.main()
