"""Unit + MCP + Real Headless Chromium E2E tests for Assimilis Business OS
(world_departments.py, /api/world/departments, 4-tier scoped memory, 3-level model cascade,
all 8 built-in departments including Personal & HES and UWI Research & Learning,
0-token cross-department handoffs, and live Department Dashboard GUI).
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

from api import world_departments  # noqa: E402
import mcp_server  # noqa: E402


class _ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def _start_bos_test_server(dept_dir: Path):
    streams: dict[str, dict] = {}
    lock = threading.Lock()

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def _json(self, payload: dict, status: int = 200):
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
                with lock:
                    info = streams.get(sid, {"message": ""})
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "close")
                self.end_headers()
                reply = "Personal & HES live reply: Your UWI Calculus quest is logged (+50 XP)!"
                self.wfile.write(f"event: token\ndata: {json.dumps({'text': reply[:25]})}\n\n".encode("utf-8"))
                self.wfile.flush()
                time.sleep(0.02)
                self.wfile.write(f"event: token\ndata: {json.dumps({'text': reply[25:]})}\n\n".encode("utf-8"))
                self.wfile.flush()
                done = {"session": {"session_id": info.get("session_id", "s1"), "messages": [{"role": "assistant", "content": reply}]}}
                self.wfile.write(f"event: done\ndata: {json.dumps(done)}\n\n".encode("utf-8"))
                self.wfile.flush()
                return
            if path in ("/api/csrf", "/api/auth/csrf"):
                return self._json({"csrf_token": "bos-csrf"})
            if path.startswith("/api/"):
                return self._json({"ok": True, "items": [], "rows": [], "sessions": []})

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
            if path == "/api/world/departments":
                old = os.environ.get("ASSIMILIS_WORLD_DEPARTMENTS_DIR")
                os.environ["ASSIMILIS_WORLD_DEPARTMENTS_DIR"] = str(dept_dir)
                try:
                    res, st = world_departments.handle(body)
                finally:
                    if old is None:
                        os.environ.pop("ASSIMILIS_WORLD_DEPARTMENTS_DIR", None)
                    else:
                        os.environ["ASSIMILIS_WORLD_DEPARTMENTS_DIR"] = old
                return self._json(res, st)
            if path == "/api/session/new":
                return self._json({"session": {"session_id": f"sess-bos-{int(time.time() * 1000)}"}})
            if path == "/api/chat/start":
                sid = f"str-bos-{int(time.time() * 1000000)}"
                with lock:
                    streams[sid] = {"session_id": body.get("session_id", "s1"), "message": body.get("message", "")}
                return self._json({"stream_id": sid})
            return self._json({"ok": True, "rows": [], "entries": []})

    srv = _ThreadedHTTPServer(("127.0.0.1", 0), Handler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, port


class TestWorldDepartmentsBusinessOS(unittest.TestCase):
    def setUp(self):
        self._td = tempfile.TemporaryDirectory()
        self._old = os.environ.get("ASSIMILIS_WORLD_DEPARTMENTS_DIR")
        os.environ["ASSIMILIS_WORLD_DEPARTMENTS_DIR"] = self._td.name

    def tearDown(self):
        if self._old is None:
            os.environ.pop("ASSIMILIS_WORLD_DEPARTMENTS_DIR", None)
        else:
            os.environ["ASSIMILIS_WORLD_DEPARTMENTS_DIR"] = self._old
        self._td.cleanup()

    def test_01_all_8_builtin_departments_plus_custom_lab_in_catalog(self):
        res, st = world_departments.handle({"op": "catalog"})
        self.assertEqual(st, 200)
        ids = {d["template_id"] for d in res["departments"]}
        expected = {
            "personal_hes",
            "research_learning",
            "sales_comms",
            "finance_ops",
            "people_hr",
            "it_engineering",
            "media_growth",
            "projects_bi",
            "custom_lab",
        }
        self.assertEqual(ids, expected)

    def test_02_four_tier_memory_sharing_and_cross_business_isolation(self):
        # Business A (Personal & UWI, global memory ON)
        a_res, st = world_departments.handle({"op": "create_business", "name": "Personal UWI", "preset": "personal_uwi", "allow_global_memory": True})
        self.assertEqual(st, 200)
        biz_a = a_res["business"]
        uwi_dept = next(d for d in biz_a["departments"] if d["template_id"] == "research_learning")
        solver = uwi_dept["workers"][0]
        swarm = uwi_dept["workers"][1]

        # Business B (Separate Client Enterprise, global memory OFF)
        b_res, st = world_departments.handle({"op": "create_business", "name": "Client Beta LLC", "preset": "full_enterprise", "allow_global_memory": False})
        self.assertEqual(st, 200)
        biz_b = b_res["business"]
        b_uwi = next(d for d in biz_b["departments"] if d["template_id"] == "research_learning")

        # Secret refusal check
        bad, st = world_departments.handle({"op": "memory_write", "business_id": biz_a["id"], "department_id": uwi_dept["id"], "scope": "department", "text": "my key is sk-live-1234567890abcdefghij"})
        self.assertEqual(st, 400)
        self.assertIn("Secrets Vault", bad["error"])

        # Write across all 4 tiers in Business A
        world_departments.handle({"op": "memory_write", "business_id": biz_a["id"], "department_id": uwi_dept["id"], "agent_id": solver["id"], "scope": "agent", "text": "Solver private scratchpad: check boundary conditions"})
        world_departments.handle({"op": "memory_write", "business_id": biz_a["id"], "department_id": uwi_dept["id"], "scope": "department", "text": "UWI MATH2401 syllabus: Laplace transforms on Friday"})
        world_departments.handle({"op": "memory_write", "business_id": biz_a["id"], "scope": "business", "text": "Business A secret rate card: $500/hr"})
        world_departments.handle({"op": "memory_write", "business_id": biz_a["id"], "scope": "global", "text": "Owner prefers concise bullet points"})

        # Sibling worker (Research Swarm) inside SAME UWI dept sees Department Shared + Business + Global, NOT Solver's private memory!
        rec_swarm, st = world_departments.handle({"op": "memory_recall", "business_id": biz_a["id"], "department_id": uwi_dept["id"], "agent_id": swarm["id"], "query": "Laplace"})
        self.assertEqual(st, 200)
        self.assertEqual(rec_swarm["agent_private"], [])
        self.assertTrue(any("Laplace" in e["text"] for e in rec_swarm["department_shared"]))
        self.assertTrue(any("500/hr" in e["text"] for e in rec_swarm["business_shared"]))
        self.assertTrue(any("concise bullet" in e["text"] for e in rec_swarm["owner_global"]))

        # Business B MUST NOT see Business A's department, business, or global memory!
        rec_b, st = world_departments.handle({"op": "memory_recall", "business_id": biz_b["id"], "department_id": b_uwi["id"], "agent_id": b_uwi["manager"]["id"]})
        self.assertEqual(st, 200)
        self.assertEqual(rec_b["department_shared"], [])
        self.assertEqual(rec_b["business_shared"], [])
        self.assertEqual(rec_b["owner_global"], [])

    def test_03_three_level_model_cascade_and_zero_token_handoffs(self):
        b_res, _ = world_departments.handle({"op": "create_business", "name": "CyberRock Corp", "preset": "full_enterprise"})
        biz = b_res["business"]
        it_dept = next(d for d in biz["departments"] if d["template_id"] == "it_engineering")
        opencode_w = it_dept["workers"][0]

        # 1. Global default
        r1, _ = world_departments.handle({"op": "resolve_model", "business_id": biz["id"], "department_id": it_dept["id"], "agent_id": opencode_w["id"]})
        self.assertEqual(r1["resolved"]["source"], "global_default")
        self.assertEqual(r1["resolved"]["native_engine"], "opencode")
        self.assertTrue(r1["resolved"]["hermes_backbone"])

        # 2. Business default
        world_departments.handle({"op": "update_business", "business_id": biz["id"], "default_model": "gemini-2.5-flash"})
        r2, _ = world_departments.handle({"op": "resolve_model", "business_id": biz["id"], "department_id": it_dept["id"], "agent_id": opencode_w["id"]})
        self.assertEqual(r2["resolved"]["model"], "gemini-2.5-flash")
        self.assertEqual(r2["resolved"]["source"], "business_default")

        # 3. Department default overrides Business default
        world_departments.handle({"op": "update_department", "business_id": biz["id"], "department_id": it_dept["id"], "default_model": "gpt-4.1"})
        r3, _ = world_departments.handle({"op": "resolve_model", "business_id": biz["id"], "department_id": it_dept["id"], "agent_id": opencode_w["id"]})
        self.assertEqual(r3["resolved"]["model"], "gpt-4.1")
        self.assertEqual(r3["resolved"]["source"], "department_default")

        # 4. Agent override wins over Department default
        world_departments.handle({"op": "update_worker", "business_id": biz["id"], "department_id": it_dept["id"], "agent_id": opencode_w["id"], "model_override": "claude-sonnet-4"})
        r4, _ = world_departments.handle({"op": "resolve_model", "business_id": biz["id"], "department_id": it_dept["id"], "agent_id": opencode_w["id"]})
        self.assertEqual(r4["resolved"]["model"], "claude-sonnet-4")
        self.assertEqual(r4["resolved"]["source"], "agent_override")

        # 5. Hardcoded 0-token handoff: IT -> Sales & Comms + Research -> Personal & HES
        h1, st = world_departments.handle({
            "op": "handoff",
            "business_id": biz["id"],
            "from_template": "it_engineering",
            "to_template": "sales_comms",
            "kind": "release_notify",
            "note": "Checkout fix v2.1 deployed and verified by Swarm System Check",
        })
        self.assertEqual(st, 200)
        self.assertEqual(h1["handoff"]["tokens_used"], 0)
        comms_dept = next(d for d in h1["business"]["departments"] if d["template_id"] == "sales_comms")
        rec, _ = world_departments.handle({"op": "memory_recall", "business_id": biz["id"], "department_id": comms_dept["id"], "agent_id": comms_dept["manager"]["id"]})
        self.assertTrue(any("Checkout fix v2.1" in e["text"] for e in rec["department_shared"]))

        # Verify Personal & HES lightweight chat brief stays compact
        hes_dept = next(d for d in biz["departments"] if d["template_id"] == "personal_hes")
        brief, st = world_departments.handle({"op": "manager_brief", "business_id": biz["id"], "department_id": hes_dept["id"], "agent_id": hes_dept["manager"]["id"], "query": "hey"})
        self.assertEqual(st, 200)
        self.assertNotIn("Department Workers:", brief["prompt_prefix"])

    def test_04_mcp_tool_registration_and_jsonrpc_call(self):
        tools_resp = mcp_server.handle_jsonrpc_message({"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}})
        names = {t["name"] for t in tools_resp["result"]["tools"]}
        self.assertIn("assimilis_departments", names)

        call_resp = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "assimilis_departments", "arguments": {"op": "catalog"}},
        })
        self.assertFalse(call_resp["result"]["isError"])
        data = json.loads(call_resp["result"]["content"][0]["text"])
        self.assertEqual(len(data["departments"]), 9)

    def test_04b_batch_brief_and_multi_assimilis_collaboration(self):
        b_res, st = world_departments.handle({"op": "create_business", "name": "Collab Enterprise", "preset": "full_enterprise"})
        self.assertEqual(st, 200)
        biz = b_res["business"]

        # 1. Batch brief across all 8 departments in one call
        bb, st = world_departments.handle({"op": "batch_brief", "business_id": biz["id"], "query": "Q4 campaign launch"})
        self.assertEqual(st, 200)
        self.assertEqual(bb["count"], 8)

        # 2. Scoped Peer Assimilis invite (restricted to media_growth and sales_comms)
        inv_res, st = world_departments.handle({
            "op": "collab_invite",
            "business_id": biz["id"],
            "label": "Partner Assimilis Node",
            "role": "peer_assimilis",
            "allowed_departments": ["media_growth", "sales_comms"],
        })
        self.assertEqual(st, 200)
        code = inv_res["invite"]["code"]

        # 3. Peer Assimilis joins via code and receives ONLY scoped departments
        join_res, st = world_departments.handle({
            "op": "collab_join",
            "code": code,
            "actor_name": "Darnell Assimilis",
            "actor_kind": "assimilis_peer",
        })
        self.assertEqual(st, 200)
        self.assertEqual(join_res["collaborator"]["kind"], "assimilis_peer")
        self.assertEqual({d["template_id"] for d in join_res["departments"]}, {"media_growth", "sales_comms"})

        # 4. Presence heartbeat
        pres_res, st = world_departments.handle({
            "op": "collab_presence",
            "business_id": biz["id"],
            "actor_id": join_res["collaborator"]["id"],
            "actor_name": "Darnell Assimilis",
            "actor_kind": "assimilis_peer",
            "view": "canvas",
            "cursor": {"x": 320, "y": 480},
        })
        self.assertEqual(st, 200)
        self.assertEqual(len(pres_res["presence"]), 1)

        # 5. Revoke invite & verify code can no longer join
        rev_res, st = world_departments.handle({"op": "collab_revoke", "business_id": biz["id"], "id": inv_res["invite"]["id"]})
        self.assertEqual(st, 200)
        self.assertTrue(rev_res["revoked"])
        bad_join, st = world_departments.handle({"op": "collab_join", "code": code, "actor_name": "Latecomer"})
        self.assertEqual(st, 404)

    def test_05_real_chromium_browser_business_os_e2e(self):
        srv, port = _start_bos_test_server(Path(self._td.name))
        try:
            proc = subprocess.run(
                ["node", str(REPO_ROOT / "tests" / "browser_departments_e2e.mjs"), "--base-url", f"http://127.0.0.1:{port}"],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                timeout=90,
            )
            if proc.returncode != 0:
                self.fail(f"Business OS Chromium E2E failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
            payload = json.loads(proc.stdout)
            self.assertTrue(payload["ok"], f"Unexpected E2E payload: {payload}")
            self.assertEqual(len(payload["deptTemplates"]), 8)
            self.assertEqual(payload["persistedBiz"], "CyberRock Enterprise")
            self.assertEqual(payload["phase2"]["broadcastSent"], 8)
            self.assertEqual(payload["phase2"]["batchOutputCount"], 30)
            self.assertEqual(payload["phase2"]["systemMap"]["departmentNodes"], 8)
            self.assertGreaterEqual(payload["phase2"]["systemMap"]["handoffWires"], 5)
            self.assertTrue(payload["phase2"]["collabConnected"])
            self.assertEqual(payload["exceptions"], [])
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
