"""Live Browser objects: a real Chromium tab streamed into the canvas, driven by clicks, typing and agents."""
import http.server
import os
import shutil
import tempfile
import threading
import time
import unittest

from api import holo_browser as hb

PAGE = b"""<!doctype html><html><head><title>Holo Test</title></head>
<body style="margin:0">
<button id="b" style="position:absolute;left:10px;top:10px;width:200px;height:60px"
  onclick="document.getElementById('out').textContent='clicked'">Press</button>
<input id="i" style="position:absolute;left:10px;top:100px;width:300px;height:40px">
<div id="out" style="position:absolute;left:10px;top:180px">waiting</div>
</body></html>"""


class SafeUrlTest(unittest.TestCase):
    def test_only_http_and_https(self):
        self.assertEqual(hb.safe_url("example.com"), "https://example.com")
        self.assertTrue(hb.safe_url("best pizza near me").startswith("https://duckduckgo.com/?q="))
        self.assertEqual(hb.safe_url(""), "about:blank")
        for bad in ("file:///etc/passwd", "javascript:alert(1)", "chrome://settings", "data:text/html,hi"):
            with self.assertRaises(hb.BrowserError):
                hb.safe_url(bad)

    def test_bad_ids_and_unknown_ops_are_refused(self):
        out, code = hb.handle({"op": "open", "id": "../x", "url": "https://example.com"})
        self.assertEqual(code, 400)
        out, code = hb.handle({"op": "click", "id": "nope"})
        self.assertEqual(code, 400)


@unittest.skipUnless(hb._chromium_executable(), "needs Chromium")
class LiveTabTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        os.environ["ASSIMILIS_STATE_DIR_OVERRIDE_FOR_TESTS"] = cls.tmp

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Type", "text/html")
                self.send_header("Content-Length", str(len(PAGE)))
                self.end_headers()
                self.wfile.write(PAGE)

        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_address[1]}/"

    @classmethod
    def tearDownClass(cls):
        hb.HUB.stop()
        cls.srv.shutdown()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def _wait(self, pred, timeout=15):
        end = time.time() + timeout
        while time.time() < end:
            if pred():
                return True
            time.sleep(0.2)
        return False

    def test_open_stream_click_type_read(self):
        st, code = hb.handle({"op": "open", "id": "t1", "url": self.url, "width": 800, "height": 600})
        self.assertEqual(code, 200, st)
        self.assertTrue(self._wait(lambda: hb.HUB.state("t1")["title"] == "Holo Test"))
        data, seq = hb.HUB.frame("t1", 0)
        self.assertGreater(seq, 0)
        self.assertEqual(data[:3], b"\xff\xd8\xff")  # a JPEG frame of the page
        _, code = hb.handle({"op": "click", "id": "t1", "x": 100, "y": 40})
        self.assertEqual(code, 200)
        self.assertTrue(self._wait(lambda: "clicked" in hb.handle({"op": "read", "id": "t1"})[0]["text"]))
        hb.handle({"op": "click", "id": "t1", "x": 100, "y": 120})
        hb.handle({"op": "type", "id": "t1", "text": "hello holo"})
        val = hb.HUB._send("Runtime.evaluate", {"expression": "document.getElementById('i').value", "returnByValue": True},
                           session=hb.HUB.tabs["t1"].session)
        self.assertEqual(val["result"]["value"], "hello holo")
        out, code = hb.handle({"op": "navigate", "id": "t1", "url": "file:///etc/passwd"})
        self.assertEqual(code, 400)
        hb.handle({"op": "close", "id": "t1"})
        self.assertNotIn("t1", hb.HUB.tabs)


if __name__ == "__main__":
    unittest.main()
