"""Standalone verification suite for Assimilis Object World canvas wiring,
downstream propagation, Bot HQ named SSE streaming, and real headless Chromium
all-50-object E2E verification.
"""
from __future__ import annotations

import http.server
import json
import mimetypes
import os
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO_ROOT = Path(__file__).resolve().parent.parent
WEBUI_DIR = REPO_ROOT / "webui"
STATIC_DIR = WEBUI_DIR / "static"

if str(WEBUI_DIR) not in sys.path:
    sys.path.insert(0, str(WEBUI_DIR))

from api import world_canvas, world_runner  # noqa: E402


def _make_comms_crm_canvas() -> dict:
    """Build a realistic Communication + CRM + Automation canvas mirroring production IDs."""
    return {
        "worldName": "Communication & CRM",
        "objects": [
            {
                "id": "obj-comms-whagwan1",
                "type": "comms",
                "title": "Wha Gwan Inbound",
                "wiredInput": "Inbound WhatsApp from Apex Labs: Need urgent partnership pricing & support.",
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
            {
                "id": "obj-ai-faqlrvjw1",
                "type": "ai",
                "title": "Inbound Comms Triage",
                "messages": [
                    {
                        "role": "assistant",
                        "content": "TRIAGE: Routed Apex Labs inquiry to Support, Partnerships, and Urgent.",
                    }
                ],
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
            {
                "id": "obj-ai-6lxk6ajw1",
                "type": "ai",
                "title": "Support Specialist Brain",
                "messages": [{"role": "assistant", "content": "SUPPORT: Created ticket #401 for Apex Labs."}],
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
            {
                "id": "obj-ai-j8f3lqjw1",
                "type": "ai",
                "title": "Client Partnerships & Outreach",
                "messages": [{"role": "assistant", "content": "PARTNERSHIPS: Sent enterprise tier proposal to Apex Labs."}],
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
            {
                "id": "obj-ai-q5lnna0n3",
                "type": "ai",
                "title": "Urgent Escalations Brain",
                "messages": [{"role": "assistant", "content": "URGENT: Flagged SLA priority P1 for Apex Labs."}],
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
            {
                "id": "obj-records-bnv9krjw1",
                "type": "records",
                "title": "Customer & Conversation CRM",
                "rows": [
                    {"id": "r1", "customer": "Apex Labs", "stage": "Partnership", "priority": "P1", "value": 25000}
                ],
                "ports": {"in": {"mode": "both"}, "out": {"mode": "both"}},
            },
            {
                "id": "obj-ai-ikoa2csf7",
                "type": "ai",
                "title": "AI Brain (Assimilis Chat)",
                "messages": [{"role": "assistant", "content": "MAIN_AI: Executive digest synchronized with CRM."}],
                "ports": {"in": {"mode": "both"}, "out": {"mode": "both"}},
            },
            {
                "id": "obj-ai-inqtpdnvp",
                "type": "ai",
                "title": "Assimilis Core",
                "messages": [{"role": "assistant", "content": "CORE: Overseeing canvas health and specialist routing."}],
                "ports": {"in": {"mode": "both"}, "out": {"mode": "both"}},
            },
            {
                "id": "obj-automation-crm1",
                "type": "automation",
                "title": "CRM Pipeline Automation",
                "trigger": "manual",
                "prompt": "Generate follow-up tasks from wired CRM records.",
                "ports": {"in": {"mode": "in"}, "out": {"mode": "out"}},
            },
        ],
        "wires": [
            {"id": "conn-1", "from": "obj-comms-whagwan1", "to": "obj-ai-faqlrvjw1", "fromPort": "out", "toPort": "in"},
            {"id": "conn-2", "from": "obj-ai-faqlrvjw1", "to": "obj-ai-6lxk6ajw1", "fromPort": "out", "toPort": "in"},
            {"id": "conn-3", "from": "obj-ai-faqlrvjw1", "to": "obj-ai-j8f3lqjw1", "fromPort": "out", "toPort": "in"},
            {"id": "conn-4", "from": "obj-ai-faqlrvjw1", "to": "obj-ai-q5lnna0n3", "fromPort": "out", "toPort": "in"},
            {"id": "conn-5", "from": "obj-ai-6lxk6ajw1", "to": "obj-records-bnv9krjw1", "fromPort": "out", "toPort": "in"},
            {"id": "conn-6", "from": "obj-ai-j8f3lqjw1", "to": "obj-records-bnv9krjw1", "fromPort": "out", "toPort": "in"},
            {"id": "conn-7", "from": "obj-ai-q5lnna0n3", "to": "obj-records-bnv9krjw1", "fromPort": "out", "toPort": "in"},
            {
                "id": "conn-8",
                "from": "obj-ai-ikoa2csf7",
                "to": "obj-records-bnv9krjw1",
                "fromPort": "out",
                "toPort": "in",
                "bidirectional": True,
            },
            {
                "id": "conn-9",
                "from": "obj-ai-ikoa2csf7",
                "to": "obj-ai-faqlrvjw1",
                "fromPort": "out",
                "toPort": "in",
                "bidirectional": True,
            },
            {
                "id": "conn-10",
                "from": "obj-ai-inqtpdnvp",
                "to": "obj-ai-ikoa2csf7",
                "fromPort": "out",
                "toPort": "in",
                "bidirectional": True,
            },
            {"id": "conn-11", "from": "obj-records-bnv9krjw1", "to": "obj-automation-crm1", "fromPort": "out", "toPort": "in"},
        ],
    }


class _ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _start_test_server(canvas_dir: Path):
    """Serve webui/static + real world_canvas API + realistic named-SSE /api/chat/stream."""
    streams: dict[str, dict] = {}
    stream_lock = threading.Lock()

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def _send_json(self, payload: dict, status: int = 200):
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            parsed = urlparse(self.path)
            path = parsed.path

            if path == "/api/chat/stream":
                qs = parse_qs(parsed.query)
                sid = (qs.get("stream_id") or [""])[0]
                with stream_lock:
                    info = streams.get(sid, {"message": ""})
                msg_text = str(info.get("message") or "")
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "close")
                self.end_headers()

                def emit(event: str, data: dict):
                    frame = f"event: {event}\ndata: {json.dumps(data)}\n\n".encode("utf-8")
                    self.wfile.write(frame)
                    self.wfile.flush()

                if "TRIGGER_APPERROR" in msg_text:
                    emit("apperror", {"type": "quota_exhausted", "message": "Simulated provider quota limit"})
                    return

                if "whats your purpose" in msg_text.lower():
                    reply = "My purpose is automating your workspace and helping you execute tasks reliably."
                else:
                    reply = "Hello from Hermes SSE! I received your message loud and clear."

                # Stream named SSE events identical to webui/api/streaming.py!
                for chunk in [reply[:20], reply[20:]]:
                    emit("token", {"text": chunk})
                    time.sleep(0.02)
                emit(
                    "done",
                    {
                        "session": {
                            "session_id": info.get("session_id", "sess-test"),
                            "messages": [
                                {"role": "user", "content": msg_text},
                                {"role": "assistant", "content": reply},
                            ],
                        },
                        "usage": {"input_tokens": 12, "output_tokens": 18},
                    },
                )
                return

            if path in ("/api/csrf", "/api/auth/csrf"):
                return self._send_json({"csrf_token": "test-csrf"})
            if path.startswith("/api/"):
                return self._send_json({"ok": True, "items": [], "rows": [], "sessions": [], "models": []})

            rel = path.lstrip("/") or "notes.html"
            if rel.startswith("assimilis/static/"):
                rel = rel[len("assimilis/static/"):]
            elif rel.startswith("static/"):
                rel = rel[len("static/"):]
            fpath = (STATIC_DIR / rel).resolve()
            if not str(fpath).startswith(str(STATIC_DIR.resolve())) or not fpath.is_file():
                self.send_response(404)
                self.end_headers()
                return
            data = fpath.read_bytes()
            ctype, _ = mimetypes.guess_type(str(fpath))
            self.send_response(200)
            self.send_header("Content-Type", ctype or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            parsed = urlparse(self.path)
            path = parsed.path
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception:
                body = {}

            if path == "/api/world/canvas":
                old = os.environ.get("ASSIMILIS_WORLD_CANVAS_DIR")
                os.environ["ASSIMILIS_WORLD_CANVAS_DIR"] = str(canvas_dir)
                try:
                    res, status = world_canvas.handle(body)
                finally:
                    if old is None:
                        os.environ.pop("ASSIMILIS_WORLD_CANVAS_DIR", None)
                    else:
                        os.environ["ASSIMILIS_WORLD_CANVAS_DIR"] = old
                return self._send_json(res, status)

            if path == "/api/session/new":
                return self._send_json({"session": {"session_id": f"sess-{int(time.time() * 1000)}"}})
            if path == "/api/session/rename":
                return self._send_json({"ok": True})
            if path == "/api/chat/start":
                stream_id = f"str-{int(time.time() * 1000000)}"
                with stream_lock:
                    streams[stream_id] = {
                        "session_id": body.get("session_id", "sess-test"),
                        "message": body.get("message", ""),
                    }
                return self._send_json({"stream_id": stream_id, "session_id": body.get("session_id", "sess-test")})

            return self._send_json({"ok": True, "rows": [], "entries": [], "items": []})

    server = _ThreadedHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


class TestCanvasWiresAndBrowserE2E(unittest.TestCase):
    def test_01_server_topology_audit_and_persistence(self):
        with tempfile.TemporaryDirectory() as td:
            os.environ["ASSIMILIS_WORLD_CANVAS_DIR"] = td
            try:
                canvas = _make_comms_crm_canvas()
                res, st = world_canvas.handle(
                    {"op": "put", "id": "default", "name": canvas["worldName"], "data": json.dumps(canvas), "saved_at": int(time.time() * 1000)}
                )
                self.assertEqual(st, 200)
                self.assertTrue(res["stored"])

                audit, st = world_canvas.handle({"op": "audit", "id": "default"})
                self.assertEqual(st, 200)
                self.assertTrue(audit["ok"])
                self.assertEqual(audit["invalid_wires"], [])
                self.assertEqual(audit["isolated"], [])
                self.assertEqual(audit["object_count"], 9)
                self.assertEqual(audit["wire_count"], 11)

                # Verify audit catches broken/dangling wires and signal-source violations
                broken = json.loads(json.dumps(canvas))
                broken["wires"].append({"id": "bad-1", "from": "obj-missing", "to": "obj-records-bnv9krjw1"})
                broken["wires"].append({"id": "bad-2", "from": "obj-ai-faqlrvjw1", "to": "obj-records-bnv9krjw1", "fromPort": "trig", "toPort": "in"})
                bad_audit = world_canvas.audit_topology(broken)
                self.assertFalse(bad_audit["ok"])
                self.assertEqual(len(bad_audit["invalid_wires"]), 2)
            finally:
                os.environ.pop("ASSIMILIS_WORLD_CANVAS_DIR", None)

    def test_02_server_runner_propagation_and_bidirectional_flow(self):
        canvas = _make_comms_crm_canvas()
        levels = world_runner._levels(canvas)
        by_id = {o["id"]: o for o in canvas["objects"]}
        runs: dict = {}

        # Inbound Triage receives Wha Gwan AND bidirectional Main AI Brain
        triage_in = world_runner.inputs_of(by_id["obj-ai-faqlrvjw1"], levels, runs)
        self.assertIn("MAIN_AI", triage_in)

        # Partnerships Brain receives Inbound Triage
        partner_in = world_runner.inputs_of(by_id["obj-ai-j8f3lqjw1"], levels, runs)
        self.assertIn("TRIAGE", partner_in)

        # CRM receives ALL three Specialist Brains (including Partnerships return path!) + Main AI Brain
        crm_in = world_runner.inputs_of(by_id["obj-records-bnv9krjw1"], levels, runs)
        self.assertIn("SUPPORT:", crm_in)
        self.assertIn("PARTNERSHIPS:", crm_in)
        self.assertIn("URGENT:", crm_in)
        self.assertIn("MAIN_AI:", crm_in)

        # Main AI Brain receives CRM back across the bidirectional wire AND Assimilis Core
        main_ai_in = world_runner.inputs_of(by_id["obj-ai-ikoa2csf7"], levels, runs)
        self.assertIn("Apex Labs", main_ai_in)
        self.assertIn("CORE:", main_ai_in)

        # Automation receives wired CRM records
        auto_in = world_runner.inputs_of(by_id["obj-automation-crm1"], levels, runs)
        self.assertIn("Apex Labs", auto_in)
        self.assertIn("25000", auto_in)

    def test_03_real_chromium_browser_bothq_and_all_50_objects_e2e(self):
        with tempfile.TemporaryDirectory() as td:
            server, port = _start_test_server(Path(td))
            try:
                proc = subprocess.run(
                    ["node", str(REPO_ROOT / "tests" / "browser_all_objects_e2e.mjs"), "--base-url", f"http://127.0.0.1:{port}"],
                    cwd=str(REPO_ROOT),
                    capture_output=True,
                    text=True,
                    timeout=90,
                )
                if proc.returncode != 0:
                    self.fail(f"Real Chromium E2E failed (rc={proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
                payload = json.loads(proc.stdout)
                self.assertTrue(payload["ok"], f"Failures: {payload.get('failures')}")
                self.assertGreaterEqual(payload["report"]["bothq"]["agentCount"], 2)
                self.assertGreaterEqual(payload["report"]["canvas"]["totalTypes"], 50)
                self.assertEqual(payload["report"]["canvas"]["failedConnections"], [])
                self.assertEqual(payload["report"]["canvas"]["missingDataTypes"], [])
                self.assertEqual(
                    payload["report"]["persistence"]["afterReload"]["wireCount"],
                    payload["report"]["canvas"]["wireCount"],
                )
                self.assertTrue(payload["report"]["persistence"]["serverAudit"]["ok"])
            finally:
                server.shutdown()
                server.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
