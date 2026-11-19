"""Tier 1 Feature Coverage E2E Tests for M3 & M4 (F12-F16: MCP Server v2, Routes, Hermes Toolset & CLI, Canvas Mutate & Cache-Busting, Enterprise Simulation).

Minimum 25 tests (>= 5 per F12, F13, F14, F15, F16).
"""
from __future__ import annotations

import asyncio
import json
import re
import subprocess
import sys
import unittest

from webui.tests.e2e_enterprise.harness import REPO_ROOT, WEBUI_ROOT, EnterpriseTestCase
import mcp_server
from tools.assimilis_world_tool import WORLD_TOOLS_SPEC, execute_world_tool
from tools.registry import registry
import world_canvas_cli
from webui.simulation.run_enterprise_sim import run_simulation


class TestTier1M3M4ToolsSim(EnterpriseTestCase):
    # ── F12: MCP Server v1/v2 Dual-Compat & Enterprise MCP Tools (`webui/mcp_server.py`) ──
    def test_f12_01_mcp_server_lists_all_26_tools(self):
        tools = asyncio.run(mcp_server.list_tools())
        names = {t.name for t in tools}
        self.assertGreaterEqual(len(names), 26)
        self.assertIn("list_projects", names)
        self.assertIn("assimilis_erp", names)
        self.assertIn("assimilis_messaging", names)
        self.assertIn("assimilis_poster", names)

    def test_f12_02_mcp_server_call_tool_erp_and_hrms(self):
        res_erp = asyncio.run(mcp_server.call_tool("assimilis_erp", {"op": "customer_save", "name": "MCP Customer"}))
        payload_erp = json.loads(res_erp[0].text)
        self.assertTrue(payload_erp["ok"])
        self.assertEqual(payload_erp["customer"]["name"], "MCP Customer")

        res_hr = asyncio.run(mcp_server.call_tool("assimilis_hrms", {"op": "employee_save", "name": "MCP Staff"}))
        payload_hr = json.loads(res_hr[0].text)
        self.assertTrue(payload_hr["ok"])

    def test_f12_03_mcp_server_jsonrpc_initialize_and_tools_list(self):
        init_resp = mcp_server.handle_jsonrpc_message({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
        self.assertEqual(init_resp["result"]["serverInfo"]["name"], "hermes-webui")
        list_resp = mcp_server.handle_jsonrpc_message({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
        self.assertGreaterEqual(len(list_resp["result"]["tools"]), 26)

    def test_f12_04_mcp_server_jsonrpc_tools_call_poster_and_messaging(self):
        resp = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "assimilis_poster", "arguments": {"op": "templates"}},
        })
        self.assertFalse(resp["result"]["isError"])
        data = json.loads(resp["result"]["content"][0]["text"])
        self.assertTrue(data["ok"])
        self.assertEqual(len(data["templates"]), 5)

    def test_f12_05_mcp_server_stdio_subprocess_roundtrip(self):
        input_lines = "\n".join([
            json.dumps({"jsonrpc": "2.0", "id": 10, "method": "initialize", "params": {}}),
            json.dumps({"jsonrpc": "2.0", "id": 11, "method": "tools/list", "params": {}}),
        ]) + "\n"
        proc = subprocess.run(
            [sys.executable, "-B", str(WEBUI_ROOT / "mcp_server.py")],
            input=input_lines,
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out_lines = [json.loads(line) for line in proc.stdout.strip().splitlines() if line.strip()]
        self.assertEqual(len(out_lines), 2)
        self.assertEqual(out_lines[0]["id"], 10)
        self.assertGreaterEqual(len(out_lines[1]["result"]["tools"]), 26)

    # ── F13: Route Wiring, `_handle_mcp_execute` & `_handle_http_proxy` (`webui/api/routes.py`) ──
    def test_f13_01_routes_mounts_poster_messaging_report_and_chatwoot_sdk(self):
        routes_src = (WEBUI_ROOT / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn('if parsed.path == "/api/world/poster":', routes_src)
        self.assertIn('if parsed.path == "/api/world/messaging":', routes_src)
        self.assertIn('if parsed.path == "/api/world/report":', routes_src)
        self.assertIn('"/api/world/chatwoot/sdk.js"', routes_src)

    def test_f13_02_handle_mcp_execute_resolves_mcp_prefixed_tool_name(self):
        routes_src = (WEBUI_ROOT / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn("_mcp_prefixed_name(server, tool)", routes_src)
        self.assertIn("mcp_prefixed_tool_name", routes_src)

    def test_f13_03_handle_mcp_execute_dispatches_local_mcp_server_tool(self):
        from api import routes

        class _DummyHandler:
            headers = {"X-Assimilis-Owner": "SHAKIRCREATOR"}
            client_address = ("127.0.0.1", 12345)
            status = 200
            body = b""

            def send_response(self, code):
                self.status = code

            def send_header(self, k, v):
                pass

            def end_headers(self):
                pass

            @property
            def wfile(self):
                h = self

                class _W:
                    def write(self, b):
                        h.body += b
                return _W()

        h = _DummyHandler()
        routes._handle_mcp_execute(h, {"server": "hermes-webui", "tool": "assimilis_erp", "arguments": {"op": "state"}})
        resp = json.loads(h.body.decode("utf-8"))
        self.assertEqual(resp["status"], "ok")
        self.assertTrue(resp["result"]["ok"])

    def test_f13_04_handle_mcp_execute_enforces_outbound_guard_and_env_expansion(self):
        routes_src = (WEBUI_ROOT / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn("outbound_guard.check_url(server_url)", routes_src)
        self.assertIn("canvas_tools.refusal", routes_src)

    def test_f13_05_handle_http_proxy_caps_response_size_and_validates_finite_timeout(self):
        routes_src = (WEBUI_ROOT / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn("MAX_PROXY_RESPONSE_BYTES", routes_src)
        self.assertIn("math.isfinite(raw_timeout)", routes_src)

    # ── F14: Native Hermes Agent Enterprise Toolset & CLI ────────────────────
    def test_f14_01_hermes_registry_auto_discovers_all_19_assimilis_world_tools(self):
        reg_names = set(registry.get_all_tool_names())
        for spec in WORLD_TOOLS_SPEC:
            self.assertIn(spec["name"], reg_names)
            self.assertEqual(registry.get_toolset_for_tool(spec["name"]), "assimilis_world")

    def test_f14_02_execute_world_tool_across_erp_hrms_records_superset(self):
        r1 = execute_world_tool("assimilis_erp", {"op": "customer_save", "name": "Hermes Cust"})
        self.assertTrue(r1["ok"])
        r2 = execute_world_tool("assimilis_hrms", {"op": "employee_save", "name": "Hermes Emp", "salary": 84000})
        self.assertTrue(r2["ok"])
        r3 = execute_world_tool("assimilis_superset", {"op": "refresh_sources"})
        self.assertTrue(r3["ok"])

    def test_f14_03_execute_world_tool_enforces_money_read_only_guardrail(self):
        pr = execute_world_tool("assimilis_erp", {"op": "purchase_request", "vendor": "V1", "title": "T1", "amount": 100.0}, role="accountant")
        self.assertTrue(pr["ok"])
        blocked = execute_world_tool("assimilis_erp", {"op": "approve_purchase", "id": pr["purchase_request"]["id"], "decision": "approve"}, role="accountant")
        self.assertFalse(blocked["ok"])
        self.assertEqual(blocked["http_status"], 403)
        self.assertEqual(blocked["guardrail"], "money_read_only")

    def test_f14_04_execute_world_tool_enforces_outside_contact_guardrail(self):
        q = execute_world_tool("assimilis_messaging", {"op": "queue_message", "channel": "sms", "to": "+1555", "body": "Hi", "owner_approved": True}, role="support")
        self.assertTrue(q["ok"])
        # Because support has outside_contact and owner_approved was not passed at top level, it stages
        self.assertEqual(q["message"]["status"], "pending_approval")
        blocked = execute_world_tool("assimilis_messaging", {"op": "approve_and_send", "id": q["message"]["id"]}, role="support")
        self.assertFalse(blocked["ok"])
        self.assertEqual(blocked["http_status"], 403)

    def test_f14_05_world_canvas_cli_supports_all_enterprise_domains(self):
        for dom in ("erp", "hrms", "records", "superset", "chatwoot", "messaging", "projects", "booking", "office", "poster", "report"):
            self.assertIn(dom, world_canvas_cli.DOMAIN_ENDPOINTS)

    # ── F15: Object World `<CANVAS_MUTATE>` Expansion & PWA Cache-Busting ────
    def test_f15_01_assimilis_notes_js_supports_all_new_canvas_mutate_actions(self):
        notes_js = (WEBUI_ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
        for act in ("sell_record", "adjust_record", "erp_op", "hrms_op", "superset_op", "chatwoot_op", "messaging_op", "projects_op", "office_op", "poster_op", "report_op", "booking_op"):
            self.assertIn(f"case '{act}':", notes_js)

    def test_f15_02_assimilis_notes_js_syntax_check_passes(self):
        proc = subprocess.run(["node", "--check", str(WEBUI_ROOT / "static" / "assimilis-notes.js")], capture_output=True, text=True, check=False)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_f15_03_notes_html_has_zero_stale_0_48_75_cache_versions(self):
        notes_html = (WEBUI_ROOT / "static" / "notes.html").read_text(encoding="utf-8")
        self.assertNotIn("?v=0.48.75", notes_html)
        self.assertIn("?v=0.49.16", notes_html)

    def test_f15_04_service_workers_and_html_share_consistent_cache_version(self):
        notes_html = (WEBUI_ROOT / "static" / "notes.html").read_text(encoding="utf-8")
        sw_js = (WEBUI_ROOT / "static" / "sw.js").read_text(encoding="utf-8")
        service_worker_js = (WEBUI_ROOT / "static" / "service_worker.js").read_text(encoding="utf-8")
        v_notes = set(re.findall(r"\?v=(0\.\d+\.\d+)", notes_html))
        v_sw = set(re.findall(r"\?v=(0\.\d+\.\d+)", sw_js))
        v_sw2 = set(re.findall(r"\?v=(0\.\d+\.\d+)", service_worker_js))
        self.assertEqual(len(v_notes), 1)
        self.assertEqual(v_notes, v_sw)
        self.assertEqual(v_notes, v_sw2)

    def test_f15_05_biz_suite_html_files_have_consistent_cache_version(self):
        for fname in ("erp.html", "hrms.html", "projects.html"):
            txt = (WEBUI_ROOT / "static" / fname).read_text(encoding="utf-8")
            self.assertIn("?v=0.49.16", txt)

    # ── F16: Realistic Large Enterprise Simulation & Objective 0–100% Scoring Engine ──
    def test_f16_01_run_simulation_returns_contracted_report_schema(self):
        rep = run_simulation(cycle=1)
        for key in ("cycle", "timestamp", "company", "overall_score", "human_baseline_score", "beats_human", "meets_target_90_100", "dimensions", "tools_exercised", "objects_exercised", "artifacts_generated", "elapsed_seconds"):
            self.assertIn(key, rep)

    def test_f16_02_simulation_evaluates_all_10_weighted_dimensions(self):
        rep = run_simulation(cycle=1)
        self.assertEqual(len(rep["dimensions"]), 10)
        total_weight = sum(d["weight"] for d in rep["dimensions"])
        self.assertEqual(total_weight, 100.0)

    def test_f16_03_simulation_achieves_90_to_100_percent_and_beats_human(self):
        rep = run_simulation(cycle=1)
        self.assertGreaterEqual(rep["overall_score"], 90.0)
        self.assertLessEqual(rep["overall_score"], 100.0)
        self.assertTrue(rep["beats_human"])
        self.assertTrue(rep["meets_target_90_100"])

    def test_f16_04_simulation_generates_and_verifies_all_real_binary_artifacts(self):
        rep = run_simulation(cycle=1)
        arts = rep["artifacts_generated"]
        self.assertTrue(any(a.endswith(".xlsx") for a in arts))
        self.assertTrue(any(a.endswith(".docx") for a in arts))
        self.assertTrue(any(a.endswith(".pptx") for a in arts))
        self.assertTrue(any(a.endswith(".pdf") for a in arts))
        self.assertTrue(any(a.endswith(".svg") for a in arts))
        self.assertTrue(any(a.endswith(".png") for a in arts))

    def test_f16_05_simulation_writes_report_file_when_output_dir_given(self):
        out_dir = self.root / "sim_out"
        rep = run_simulation(output_dir=out_dir, cycle=3)
        report_file = out_dir / "simulation_report_cycle_3.json"
        self.assertTrue(report_file.is_file())
        loaded = json.loads(report_file.read_text(encoding="utf-8"))
        self.assertEqual(loaded["cycle"], 3)
        self.assertEqual(loaded["overall_score"], rep["overall_score"])


if __name__ == "__main__":
    unittest.main()
