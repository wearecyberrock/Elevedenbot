"""Tier 3 Cross-Feature Pairwise Interactions E2E Tests (`webui/tests/e2e_enterprise/test_tier3_pairwise.py`).

Minimum 16 pairwise interaction tests across modules:
Records↔ERP, ERP↔HRMS GL, All Sources↔Superset BI, Chatwoot↔Messaging, Projects↔ERP,
ERP/Poster↔Office/Report, Runner↔Domains, MCP/Hermes/Routes/CLI↔World.
"""
from __future__ import annotations

import base64
import io
import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

from webui.tests.e2e_enterprise.harness import EnterpriseTestCase, call_world, extract_pdf_text
from api import (
    world_booking,
    world_chatwoot,
    world_erp,
    world_hrms,
    world_messaging,
    world_office,
    world_poster,
    world_projects,
    world_promises,
    world_records,
    world_report,
    world_runner,
    world_superset,
)
import mcp_server
import world_canvas_cli
from tools.assimilis_world_tool import execute_world_tool


class TestTier3Pairwise(EnterpriseTestCase):
    def test_t3_01_records_sales_to_erp_invoice_and_gl_reconciliation(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Server Rack", "qty": 10, "price": 1200.0}})
        sale, _ = call_world(world_records, {"op": "sell", "collection": "inv", "items": [{"ref": "Server Rack", "qty": 2}]})
        inv, code = call_world(world_erp, {"op": "invoice_save", "customer": "Rack Buyer", "amount": sale["total"], "status": "paid"})
        self.assertEqual(code, 200)
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["revenue"], 2400.0)
        self.assertTrue(stmts["gl_balanced"])

    def test_t3_02_hrms_payroll_and_expenses_bridge_into_erp_pnl_and_balance_sheet(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "Big Client", "amount": 20000.0, "status": "paid"})
        call_world(world_hrms, {"op": "employee_save", "name": "Eng 1", "salary": 96000.0, "tax_rate": 0.20, "status": "active"})
        pr, _ = call_world(world_hrms, {"op": "pay_run_save", "period_label": "Nov 2026", "auto_calculate": True})
        call_world(world_hrms, {"op": "pay_run_approve", "id": pr["pay_run"]["id"], "owner_approved": True})
        exp, _ = call_world(world_hrms, {"op": "expense_save", "employee_name": "Eng 1", "amount": 500.0})
        call_world(world_hrms, {"op": "expense_decide", "id": exp["expense"]["id"], "decision": "approved", "owner_approved": True})

        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["revenue"], 20000.0)
        self.assertEqual(stmts["pnl"]["payroll_expense"], 8000.0)
        self.assertEqual(stmts["pnl"]["operating_expenses"], 500.0)
        self.assertEqual(stmts["pnl"]["net_income"], 11500.0)
        self.assertTrue(stmts["balance_sheet"]["balanced"])

    def test_t3_03_erp_po_receive_to_line_item_invoice_cogs_to_superset_sql(self):
        po, _ = call_world(world_erp, {"op": "po_save", "supplier": "VendorX", "item": "Switch", "sku": "SW-48", "qty": 10, "unit_cost": 300.0, "status": "ordered"})
        call_world(world_erp, {"op": "po_receive", "id": po["purchase_order"]["id"]})
        call_world(world_erp, {
            "op": "invoice_save",
            "customer": "NetClient",
            "lines": [{"sku": "SW-48", "qty": 4, "unit_price": 750.0}],
            "deduct_inventory": True,
            "status": "paid",
        })
        call_world(world_superset, {"op": "refresh_sources"})
        res, code = call_world(world_superset, {"op": "sql_run", "sql": "SELECT qty, valuation_rate FROM erp_inventory WHERE sku = 'SW-48'"})
        self.assertEqual(code, 200)
        self.assertEqual(float(res["rows"][0]["qty"]), 6.0)
        self.assertEqual(float(res["rows"][0]["valuation_rate"]), 300.0)

    def test_t3_04_chatwoot_conversation_and_messaging_bidirectional_sync(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Mia", "phone": "+15556667777", "message": "Need help with my order"})
        cid = c["conversation"]["id"]
        q, _ = call_world(world_messaging, {
            "op": "queue_message",
            "channel": "whatsapp",
            "to": "+15556667777",
            "customer_name": "Mia",
            "body": "We are on it, {customer_name}!",
            "conversation_id": cid,
        })
        call_world(world_messaging, {"op": "approve_and_send", "id": q["message"]["id"], "owner_approved": True})
        cg, _ = call_world(world_chatwoot, {"op": "conv_get", "id": cid})
        self.assertTrue(any("We are on it, Mia!" in m.get("content", "") for m in cg["conversation"]["messages"]))

    def test_t3_05_projects_time_logs_and_billing_summary_to_erp_invoice(self):
        pr, _ = call_world(world_projects, {"op": "project_save", "project": {"name": "Cloud Audit", "budget": 40, "rate": 200.0}})
        pid = pr["project"]["id"]
        wp, _ = call_world(world_projects, {"op": "package_save", "package": {"project": pid, "title": "PenTest", "start": "2026-11-16", "due": "2026-11-18"}})
        call_world(world_projects, {"op": "time_log", "time": {"package": wp["package"]["id"], "hours": 10.0}})
        bsum, _ = call_world(world_projects, {"op": "billing_summary", "project_id": pid})
        inv, code = call_world(world_erp, {
            "op": "invoice_save",
            "customer": "Audit Client",
            "lines": [{"description": bsum["projects"][0]["name"], "qty": bsum["total_hours"], "unit_price": 200.0}],
            "status": "unpaid",
        })
        self.assertEqual(code, 200)
        self.assertEqual(inv["invoice"]["amount"], 2000.0)

    def test_t3_06_erp_financial_statements_to_formula_xlsx_and_pdf_report(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "C1", "amount": 4000.0, "status": "paid"})
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        x_res, x_code = call_world(world_office, {
            "op": "xlsx",
            "sheet": "P&L Statement",
            "allow_formulas": True,
            "rows": [["Line", "Value"], ["Revenue", stmts["pnl"]["revenue"]], ["Net", "=SUM(B2:B2)"]],
        })
        self.assertEqual(x_code, 200)
        p_res, p_code = call_world(world_report, {
            "op": "render",
            "title": "Financial Pack",
            "kpis": [{"label": "Revenue", "value": f"${stmts['pnl']['revenue']:,.2f}"}],
        })
        self.assertEqual(p_code, 200)
        self.assertIn("4,000.00", extract_pdf_text(base64.b64decode(p_res["content_b64"])))

    def test_t3_07_superset_cross_join_sql_across_erp_and_hrms(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "Acme", "amount": 5000.0, "status": "paid"})
        call_world(world_hrms, {"op": "employee_save", "name": "Bob", "salary": 60000.0, "status": "active"})
        call_world(world_superset, {"op": "refresh_sources"})
        res, code = call_world(world_superset, {
            "op": "sql_run",
            "sql": "SELECT (SELECT SUM(amount) FROM erp_invoices) AS total_rev, (SELECT COUNT(*) FROM hrms_employees WHERE status='active') AS headcount",
        })
        self.assertEqual(code, 200)
        self.assertEqual(float(res["rows"][0]["total_rev"]), 5000.0)
        self.assertEqual(int(res["rows"][0]["headcount"]), 1)

    def test_t3_08_superset_syncs_bookings_projects_and_records_simultaneously(self):
        call_world(world_booking, {"op": "new_type", "title": "Consult"})
        call_world(world_projects, {"op": "project_save", "project": {"name": "ProjX", "budget": 25, "rate": 100}})
        call_world(world_records, {"op": "create", "collection": "leads", "name": "Leads", "schema": [{"key": "company", "label": "Company", "type": "text"}]})
        call_world(world_records, {"op": "add", "collection": "leads", "values": {"company": "LeadCo"}})
        snap, code = call_world(world_superset, {"op": "refresh_sources"})
        self.assertEqual(code, 200)
        self.assertEqual(snap["synced"]["projects_catalog"], 1)
        self.assertEqual(snap["synced"]["rec_leads"], 1)

    def test_t3_09_hermes_tool_and_mcp_server_share_live_tenant_state(self):
        r1 = execute_world_tool("assimilis_erp", {"op": "customer_save", "name": "Shared Customer"})
        self.assertTrue(r1["ok"])
        rpc = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "assimilis_erp", "arguments": {"op": "state"}},
        })
        state_from_mcp = json.loads(rpc["result"]["content"][0]["text"])
        self.assertEqual(len(state_from_mcp["customers"]), 1)
        self.assertEqual(state_from_mcp["customers"][0]["name"], "Shared Customer")

    def test_t3_10_poster_metrics_driven_by_superset_chart_data(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "C1", "amount": 9500.0, "status": "paid"})
        call_world(world_superset, {"op": "refresh_sources"})
        cd, _ = call_world(world_superset, {
            "op": "chart_data",
            "table": "erp_invoices",
            "viz_type": "big_number",
            "metric_col": "amount",
            "aggregate": "SUM",
            "metric_alias": "rev",
        })
        rev_val = cd["rows"][0]["rev"]
        pst, code = call_world(world_poster, {
            "op": "create",
            "title": "Revenue Milestone Poster",
            "template": "executive_infographic",
            "metrics": [{"label": "Total Revenue", "value": f"${rev_val:,.2f}"}],
            "formats": ["svg"],
        })
        self.assertEqual(code, 200)
        self.assertIn("$9,500.00", pst["artifacts"]["svg"]["content"])

    def test_t3_11_world_runner_wired_canvas_flow_reads_erp_and_hrms_inputs(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "FlowCust", "amount": 1200.0, "status": "unpaid"})
        call_world(world_hrms, {"op": "employee_save", "name": "FlowEmp", "status": "active"})
        canvas = {
            "objects": [
                {"id": "obj-erp", "type": "plugin", "plugin": "erp", "title": "ERP Node"},
                {"id": "obj-hrms", "type": "plugin", "plugin": "hrms", "title": "HRMS Node"},
                {"id": "obj-rep", "type": "report", "title": "Exec Report"},
            ],
            "wires": [
                {"from": "obj-erp", "to": "obj-rep"},
                {"from": "obj-hrms", "to": "obj-rep"},
            ],
        }
        levels = world_runner._levels(canvas)
        wired_text = world_runner.inputs_of(canvas["objects"][2], levels, {})
        self.assertIn("receivables=1200.0", wired_text)
        self.assertIn("active_staff=1", wired_text)

    def test_t3_12_world_canvas_cli_against_ephemeral_loopback_http_server(self):
        class _LoopbackHandler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                path = urlsplit(self.path).path
                if path == "/api/world/erp":
                    payload, status = world_erp.handle(body)
                elif path == "/api/world/poster":
                    payload, status = world_poster.handle(body)
                else:
                    payload, status = {"error": "not mounted"}, 404
                raw = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), _LoopbackHandler)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        try:
            base_url = f"http://127.0.0.1:{port}"
            out_erp = world_canvas_cli.call({"op": "customer_save", "name": "CLI Loopback Cust"}, endpoint="/api/world/erp", base_url=base_url)
            self.assertTrue(out_erp["ok"])
            rc = world_canvas_cli.main(["poster", "--base-url", base_url, "--op", "templates"])
            self.assertEqual(rc, 0)
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_t3_13_hermes_execute_world_tool_over_http_transport_mode(self):
        class _LoopbackHandler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                pass

            def do_POST(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                payload, status = world_messaging.handle(body)
                raw = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        httpd = ThreadingHTTPServer(("127.0.0.1", 0), _LoopbackHandler)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        try:
            res = execute_world_tool(
                "assimilis_messaging",
                {"op": "queue_message", "channel": "sms", "to": "+1555999", "body": "HTTP transport test"},
                http_base_url=f"http://127.0.0.1:{port}",
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["message"]["status"], "pending_approval")
        finally:
            httpd.shutdown()
            httpd.server_close()

    def test_t3_14_promises_scan_and_due_check_integration(self):
        now = 1800000000.0
        scan_res, scode = call_world(world_promises, {"op": "scan", "text": "Remind me in 10 minutes to approve the foundry purchase order."},)
        self.assertEqual(scode, 200)
        self.assertEqual(len(scan_res["added"]), 1)
        # Advance clock past due time
        due_res, dcode = world_promises.handle({"op": "due"}, now=now + 86400 * 365 * 20)
        self.assertEqual(dcode, 200)
        self.assertGreaterEqual(len(due_res["due"]), 1)

    def test_t3_15_office_multi_sheet_xlsx_export_and_read_verification(self):
        x_res, code = call_world(world_office, {
            "op": "xlsx",
            "allow_formulas": True,
            "sheets": [
                {"name": "ERP Summary", "rows": [["Metric", "Amount"], ["Revenue", 12000], ["Expenses", 4000]]},
                {"name": "HR Roster", "rows": [["Name", "Role"], ["Elena", "Architect"]]},
            ],
            "filename": "multi_dept.xlsx",
        })
        self.assertEqual(code, 200)
        read_res, rcode = call_world(world_office, {"op": "read", "name": "multi_dept.xlsx", "data": x_res["content_b64"]})
        self.assertEqual(rcode, 200)
        self.assertEqual(len(read_res["sheets"]), 2)
        self.assertEqual(read_res["sheets"][0]["name"], "ERP Summary")
        self.assertEqual(read_res["sheets"][1]["name"], "HR Roster")

    def test_t3_16_multi_module_at_root_context_syncs_cleanly_into_scoped_superset(self):
        tenant_dir = self.root / "isolated_tenant_xyz"
        with world_erp.at_root(tenant_dir / "erp"), world_hrms.at_root(tenant_dir / "hrms"), world_records.at_root(tenant_dir / "rec"), world_superset.at_root(tenant_dir / "bi"):
            call_world(world_erp, {"op": "customer_save", "name": "Scoped Tenant Cust"})
            call_world(world_hrms, {"op": "employee_save", "name": "Scoped Tenant Emp"})
            call_world(world_records, {"op": "create", "collection": "items", "name": "Items", "schema": [{"key": "title", "label": "Title", "type": "text"}]})
            call_world(world_records, {"op": "add", "collection": "items", "values": {"title": "Scoped Item"}})
            call_world(world_superset, {"op": "refresh_sources"})
            r_cust, _ = call_world(world_superset, {"op": "sql_run", "sql": "SELECT name FROM erp_customers"})
            self.assertEqual(r_cust["rows"][0]["name"], "Scoped Tenant Cust")
            r_item, _ = call_world(world_superset, {"op": "sql_run", "sql": "SELECT title FROM rec_items"})
            self.assertEqual(r_item["rows"][0]["title"], "Scoped Item")


if __name__ == "__main__":
    unittest.main()
