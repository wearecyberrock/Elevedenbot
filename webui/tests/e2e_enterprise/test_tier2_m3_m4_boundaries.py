"""Tier 2 Boundary & Corner Cases E2E Tests for M3 & M4 (F12-F16: MCP Server, Routes/Proxy/SSRF, Hermes Toolset Guardrails, Canvas Mutate, Simulation Scorer Anti-Cheating).

Minimum 25 tests (>= 5 per F12, F13, F14, F15, F16).
"""
from __future__ import annotations

import asyncio
import json
import unittest

from webui.tests.e2e_enterprise.harness import WEBUI_ROOT, EnterpriseTestCase
import mcp_server
from tools.assimilis_world_tool import execute_world_tool
from api import routes, world_erp
from webui.simulation.scorer import score_simulation_run


class _FakeHttpHandler:
    def __init__(self):
        self.headers = {"X-Assimilis-Owner": "SHAKIRCREATOR"}
        self.client_address = ("127.0.0.1", 12345)
        self.status = 200
        self.body = b""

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

    def json(self) -> dict:
        return json.loads(self.body.decode("utf-8") or "{}")


class TestTier2M3M4Boundaries(EnterpriseTestCase):
    # ── F12 Boundaries: `webui/mcp_server.py` Error Handling ─────────────────
    def test_f12_b01_call_unknown_mcp_tool_returns_structured_error(self):
        res = asyncio.run(mcp_server.call_tool("nonexistent_mcp_tool", {}))
        payload = json.loads(res[0].text)
        self.assertIn("error", payload)

    def test_f12_b02_jsonrpc_invalid_request_and_unknown_method(self):
        r1 = mcp_server.handle_jsonrpc_message("not-a-dict")  # type: ignore[arg-type]
        self.assertEqual(r1["error"]["code"], -32600)
        r2 = mcp_server.handle_jsonrpc_message({"jsonrpc": "2.0", "id": 5, "method": "unknown/method"})
        self.assertEqual(r2["error"]["code"], -32601)

    def test_f12_b03_jsonrpc_notification_returns_none(self):
        r = mcp_server.handle_jsonrpc_message({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.assertIsNone(r)

    def test_f12_b04_jsonrpc_tools_call_with_invalid_domain_op_sets_is_error_true(self):
        resp = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 9,
            "method": "tools/call",
            "params": {"name": "assimilis_erp", "arguments": {"op": "invalid_erp_op"}},
        })
        self.assertTrue(resp["result"]["isError"])

    def test_f12_b05_jsonrpc_tools_call_unknown_tool_sets_is_error_true(self):
        resp = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 10,
            "method": "tools/call",
            "params": {"name": "unknown_tool_xyz", "arguments": {}},
        })
        self.assertTrue(resp["result"]["isError"])

    # ── F13 Boundaries: `webui/api/routes.py` Proxy, Timeout, SSRF, Refusal ──
    def test_f13_b01_http_proxy_rejects_nan_infinity_and_negative_timeout(self):
        for bad_to in ("NaN", "Infinity", "-Infinity", -5, 0, "not-a-number"):
            h = _FakeHttpHandler()
            routes._handle_http_proxy(h, {"url": "https://example.com", "timeout": bad_to})
            resp = h.json()
            self.assertEqual(resp["status"], 400, f"Expected 400 for timeout={bad_to!r}, got {resp}")

    def test_f13_b02_http_proxy_rejects_empty_or_ssrf_loopback_url(self):
        h1 = _FakeHttpHandler()
        routes._handle_http_proxy(h1, {"url": ""})
        self.assertEqual(h1.json()["status"], 400)

        h2 = _FakeHttpHandler()
        routes._handle_http_proxy(h2, {"url": "http://127.0.0.1:8790/api/world/erp"})
        self.assertEqual(h2.json()["status"], 400)

    def test_f13_b03_http_proxy_rejects_non_dict_body(self):
        h = _FakeHttpHandler()
        routes._handle_http_proxy(h, "invalid")
        self.assertEqual(h.status, 400)

    def test_f13_b04_mcp_execute_refuses_non_mcp_builtin_hermes_tools_from_canvas(self):
        h = _FakeHttpHandler()
        routes._handle_mcp_execute(h, {"server": "", "tool": "assimilis_erp", "arguments": {"op": "state"}})
        resp = h.json()
        # Canvas MCP nodes cannot call non-mcp-* toolsets directly unless prefixed or via mcp-* server
        self.assertEqual(resp["status"], "error")
        self.assertEqual(resp["dispatched_by"], "refused")

    def test_f13_b05_mcp_execute_rejects_missing_tool_name(self):
        h = _FakeHttpHandler()
        routes._handle_mcp_execute(h, {"server": "test", "tool": ""})
        resp = h.json()
        self.assertEqual(resp["status"], "error")

    # ── F14 Boundaries: Hermes Toolset Self-Correction & Role Guardrails ─────
    def test_f14_b01_execute_world_tool_unknown_tool_returns_valid_tools_hint(self):
        res = execute_world_tool("nonexistent_domain", {"op": "state"})
        self.assertFalse(res["ok"])
        self.assertEqual(res["http_status"], 404)
        self.assertIn("assimilis_erp", res["valid_tools"])
        self.assertIn("hint", res)

    def test_f14_b02_execute_world_tool_invalid_op_returns_valid_ops_hint(self):
        res = execute_world_tool("assimilis_erp", {"op": "fly_to_mars"})
        self.assertFalse(res["ok"])
        self.assertEqual(res["http_status"], 400)
        self.assertIn("financial_statements", res["valid_ops"])
        self.assertIn("hint", res)

    def test_f14_b03_money_role_blocked_on_po_mark_paid_and_pay_run_approve(self):
        r1 = execute_world_tool("assimilis_erp", {"op": "po_mark_paid", "id": "po-1"}, role="money")
        self.assertFalse(r1["ok"])
        self.assertEqual(r1["http_status"], 403)
        r2 = execute_world_tool("assimilis_hrms", {"op": "pay_run_approve", "id": "pay-1"}, role="accountant")
        self.assertFalse(r2["ok"])
        self.assertEqual(r2["http_status"], 403)

    def test_f14_b04_marketing_drafts_only_role_blocked_on_approve_and_send(self):
        r = execute_world_tool("assimilis_messaging", {"op": "approve_and_send", "id": "msg-1"}, role="marketing")
        self.assertFalse(r["ok"])
        self.assertEqual(r["http_status"], 403)
        self.assertEqual(r["guardrail"], "drafts_only")

    def test_f14_b05_hr_role_blocked_on_outside_contact_approve_and_send(self):
        r = execute_world_tool("assimilis_messaging", {"op": "approve_and_send", "id": "msg-1"}, role="hr")
        self.assertFalse(r["ok"])
        self.assertEqual(r["http_status"], 403)

    # ── F15 Boundaries: `<CANVAS_MUTATE>` & Static Invariants ────────────────
    def test_f15_b01_sell_record_and_adjust_record_validate_missing_collection_in_js(self):
        notes_js = (WEBUI_ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
        self.assertIn("sell_record requires a collection or records object", notes_js)
        self.assertIn("adjust_record requires a collection or records object", notes_js)

    def test_f15_b02_domain_op_deletes_action_key_before_posting_to_api(self):
        notes_js = (WEBUI_ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
        self.assertIn("delete payload.action;", notes_js)

    def test_f15_b03_sw_js_and_service_worker_js_syntax_valid(self):
        import subprocess
        for fname in ("sw.js", "service_worker.js", "biz-suite-app.js"):
            proc = subprocess.run(["node", "--check", str(WEBUI_ROOT / "static" / fname)], capture_output=True, text=True, check=False)
            self.assertEqual(proc.returncode, 0, f"{fname}: {proc.stderr}")

    def test_f15_b04_service_worker_precache_includes_all_standalone_enterprise_htmls(self):
        sw_txt = (WEBUI_ROOT / "static" / "service_worker.js").read_text(encoding="utf-8")
        for page in ("notes.html", "erp.html", "hrms.html", "projects.html", "superset.html", "chatwoot.html", "openseo.html"):
            self.assertIn(page, sw_txt)

    def test_f15_b05_brand_reference_and_eye_svgs_exist(self):
        for asset in ("assimilis-brand-reference.jpg", "assimilis-eye-thinking.svg", "assimilis-eye-loading.svg", "assimilis-eye-assimilating.svg"):
            self.assertTrue((WEBUI_ROOT / "static" / "brand" / asset).is_file(), asset)

    # ── F16 Boundaries: Simulation Scorer Anti-Cheating Verification ─────────
    def test_f16_b01_scorer_returns_low_score_on_empty_unpopulated_sandbox(self):
        # Running scorer on an empty sandbox with no simulated actions MUST fail most checks (proving zero hardcoded scores!)
        empty_score = score_simulation_run({"results": {}, "artifacts": {}, "objects_exercised": [], "tools_exercised": []})
        self.assertLess(empty_score["overall_score"], 25.0)
        self.assertFalse(empty_score["beats_human"])
        self.assertFalse(empty_score["meets_target_90_100"])

    def test_f16_b02_scorer_detects_corrupted_unbalanced_gl(self):
        # Inject an intentionally unbalanced GL entry directly into ERP state file
        f = world_erp._state_file()
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps({
            "items": [], "suppliers": [], "customers": [], "sales_invoices": [], "purchase_orders": [], "purchase_requests": [],
            "gl_entries": [{"id": "gl-bad", "date": "2026-11-19", "account": "Cash & Bank", "debit": 999.0, "credit": 0.0}],
        }), encoding="utf-8")
        score = score_simulation_run({"results": {}, "artifacts": {}, "objects_exercised": [], "tools_exercised": []})
        d1 = next(d for d in score["dimensions"] if d["id"] == "accounting_gl")
        self.assertIn("ERP General Ledger is strictly balanced (total_debits == total_credits)", d1["failures"])

    def test_f16_b03_scorer_rejects_corrupted_binary_artifacts(self):
        bad_art = {
            "xlsx": {"content_b64": ""},
            "docx": {"content_b64": ""},
            "pptx": {"content_b64": ""},
            "pdf_report": {"content_b64": ""},
            "poster_campaign": {"artifacts": {}},
        }
        score = score_simulation_run({"results": {}, "artifacts": bad_art, "objects_exercised": [], "tools_exercised": []})
        d7 = next(d for d in score["dimensions"] if d["id"] == "documents_reports")
        d8 = next(d for d in score["dimensions"] if d["id"] == "design_posters")
        self.assertEqual(d7["checks_passed"], 0)
        self.assertEqual(d8["checks_passed"], 0)

    def test_f16_b04_human_baseline_weights_sum_to_100(self):
        from webui.simulation.human_baseline import get_human_baseline
        hb = get_human_baseline()
        self.assertEqual(sum(d["weight"] for d in hb["dimensions"].values()), 100)
        self.assertGreater(hb["human_baseline_score"], 75.0)
        self.assertLess(hb["human_baseline_score"], 90.0)

    def test_f16_b05_simulation_does_not_leak_files_outside_sandbox(self):
        from webui.simulation.run_enterprise_sim import run_simulation
        rep = run_simulation(cycle=99)
        self.assertEqual(rep["overall_score"], 100.0)
        # Ensure current test sandbox is still empty after run_simulation used its own temp dir
        st, _ = world_erp.handle({"op": "state"})
        self.assertEqual(len(st["customers"]), 0)


if __name__ == "__main__":
    unittest.main()
