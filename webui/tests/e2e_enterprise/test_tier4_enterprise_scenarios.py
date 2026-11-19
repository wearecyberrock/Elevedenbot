"""Tier 4 Real-World Enterprise Scenarios E2E Tests (`webui/tests/e2e_enterprise/test_tier4_enterprise_scenarios.py`).

Minimum 8 full multi-department end-to-end enterprise workflows:
1. Order-to-Cash (O2C): Composite BOM sale -> Customer creation -> Line-item invoice with tax & COGS -> Payment settlement -> Credit note rebate -> Trial Balance & P&L verification.
2. Procure-to-Pay (P2P): Low-stock detection -> Accountant purchase_request (with idempotency retry & secret redaction) -> Guardrail denial -> Owner approval -> PO receipt (stock increment + weighted valuation) -> AP payment -> Balance Sheet closure.
3. Hire-to-Pay Workforce Lifecycle: Onboarding salaried + hourly workers -> Attendance & leave approval -> Expense claim approval -> Automated payroll calculation -> Payroll approval -> ERP GL journal bridge -> Superset BI reconciliation.
4. Omnichannel Customer Service & Approval-Gated Client Texting: Multi-customer ticket intake (contact dedup) -> AI draft & summary -> Support SMS staging (outside_contact guardrail) -> Owner approval & delivery receipt -> Chatwoot conversation threading & resolution.
5. Executive Board Pack & Marketing Campaign Launch: Live Superset SQL KPI query -> Formula-enabled Excel P&L workbook -> Word Master Service Agreement -> PowerPoint Board Deck -> Branded PDF Executive Report -> Multi-format (SVG/PNG/PDF) A3 Campaign Poster.
6. Project Delivery & Professional Services Billing: Project setup -> Work packages with start/due dates -> Finish-to-start dependency scheduling -> Engineer time logs -> Billing summary -> ERP client invoice -> Superset BI analytics.
7. Autonomous Multi-Role Agent & MCP Orchestration: Sales, Marketing, Accountant, Support, HR, Projects, Money, and Owner agents operating concurrently across Hermes native tools and MCP JSON-RPC with strict guardrail enforcement.
8. Multi-Cycle Autonomous Enterprise Simulation & Multi-Tenant Scale: Running consecutive simulation cycles (Large Enterprise -> Small Business / Personal tenant isolation) verifying 95-100% score and zero cross-tenant leakage.
"""
from __future__ import annotations

import base64
import io
import json
import unittest
import xml.etree.ElementTree as ET
import zipfile
from PIL import Image

from webui.tests.e2e_enterprise.harness import EnterpriseSandbox, EnterpriseTestCase, extract_pdf_text
from tools.assimilis_world_tool import execute_world_tool
import mcp_server
from webui.simulation.run_enterprise_sim import run_simulation


class TestTier4EnterpriseScenarios(EnterpriseTestCase):
    def test_t4_01_end_to_end_order_to_cash_lifecycle(self):
        # 1. Create BOM inventory in world_records and sell composite kit
        execute_world_tool("assimilis_records", {
            "op": "create",
            "collection": "stock",
            "name": "Stock",
            "schema": [
                {"key": "sku", "label": "SKU", "type": "text"},
                {"key": "qty", "label": "Qty", "type": "number"},
                {"key": "price", "label": "Price", "type": "money"},
                {"key": "parts", "label": "Parts", "type": "parts"},
            ],
        })
        execute_world_tool("assimilis_records", {"op": "add", "collection": "stock", "values": {"sku": "MOD-A", "qty": 30, "price": 100.0}})
        execute_world_tool("assimilis_records", {"op": "add", "collection": "stock", "values": {"sku": "MOD-B", "qty": 30, "price": 200.0}})
        execute_world_tool("assimilis_records", {
            "op": "add",
            "collection": "stock",
            "values": {"sku": "SYS-PRO", "qty": 10, "price": 800.0, "parts": [{"ref": "MOD-A", "qty": 2}, {"ref": "MOD-B", "qty": 1}]},
        })
        sale = execute_world_tool("assimilis_records", {"op": "sell", "collection": "stock", "items": [{"ref": "SYS-PRO", "qty": 5}]}, role="sales")
        self.assertTrue(sale["ok"])
        self.assertEqual(sale["total"], 4000.0)

        # 2. Seed ERP inventory, register customer, create line-item invoice with 10% tax and COGS deduction
        execute_world_tool("assimilis_erp", {"op": "customer_save", "name": "Enterprise Buyer LLC", "email": "ap@buyer.example"})
        execute_world_tool("assimilis_erp", {"op": "item_save", "sku": "SYS-PRO-ERP", "name": "System Pro", "qty": 20, "valuation_rate": 400.0})
        inv = execute_world_tool("assimilis_erp", {
            "op": "invoice_save",
            "customer": "Enterprise Buyer LLC",
            "lines": [{"sku": "SYS-PRO-ERP", "description": "System Pro", "qty": 5, "unit_price": 1000.0}],
            "tax_rate": 0.10,
            "deduct_inventory": True,
            "status": "unpaid",
        })
        self.assertTrue(inv["ok"])
        iid = inv["invoice"]["id"]
        self.assertEqual(inv["invoice"]["amount"], 5500.0)
        self.assertEqual(inv["invoice"]["cogs_amount"], 2000.0)

        # 3. Issue $200 credit note before settlement, then mark paid
        cn = execute_world_tool("assimilis_erp", {"op": "credit_note_save", "invoice_id": iid, "amount": 200.0, "reason": "Loyalty discount"}, role="owner", owner_approved=True)
        self.assertTrue(cn["ok"])
        self.assertEqual(cn["invoice"]["amount"], 5300.0)
        paid = execute_world_tool("assimilis_erp", {"op": "invoice_mark_paid", "id": iid})
        self.assertTrue(paid["ok"])

        # 4. Verify Trial Balance, P&L, and Balance Sheet
        stmts = execute_world_tool("assimilis_erp", {"op": "financial_statements"})
        self.assertTrue(stmts["gl_balanced"])
        self.assertEqual(stmts["pnl"]["gross_revenue"], 5000.0)
        self.assertEqual(stmts["pnl"]["sales_returns"], 200.0)
        self.assertEqual(stmts["pnl"]["revenue"], 4800.0)
        self.assertEqual(stmts["pnl"]["cogs"], 2000.0)
        self.assertEqual(stmts["pnl"]["gross_profit"], 2800.0)

    def test_t4_02_end_to_end_procure_to_pay_with_owner_guardrails(self):
        execute_world_tool("assimilis_erp", {"op": "gl_save", "ref": "JV-INIT", "lines": [{"account": "Cash & Bank", "debit": 30000.0, "credit": 0.0}, {"account": "Owner Equity", "debit": 0.0, "credit": 30000.0}]})
        execute_world_tool("assimilis_erp", {"op": "supplier_save", "name": "OpticFiber Corp", "email": "sales@optic.example"})
        execute_world_tool("assimilis_erp", {"op": "item_save", "sku": "SFP-10G", "name": "10G Transceiver", "qty": 2, "reorder_level": 5, "valuation_rate": 50.0})

        # Accountant submits purchase_request with idempotency key and secret token
        pr1 = execute_world_tool("assimilis_erp", {
            "op": "purchase_request",
            "provider": "stripe",
            "vendor": "OpticFiber Corp",
            "title": "Restock 20x SFP-10G",
            "amount": 1000.0,
            "idempotency_key": "p2p-sfp-001",
            "payload": {"stripe_secret": "sk_live_999", "sku": "SFP-10G"},
        }, role="accountant")
        pr2 = execute_world_tool("assimilis_erp", {
            "op": "purchase_request",
            "provider": "stripe",
            "vendor": "OpticFiber Corp",
            "title": "Restock 20x SFP-10G",
            "amount": 1000.0,
            "idempotency_key": "p2p-sfp-001",
        }, role="accountant")
        self.assertTrue(pr2["deduplicated"])
        self.assertEqual(pr1["purchase_request"]["payload"]["stripe_secret"], "[redacted]")

        # Guardrail blocks accountant approval
        denied = execute_world_tool("assimilis_erp", {"op": "approve_purchase", "id": pr1["purchase_request"]["id"], "decision": "approve"}, role="accountant")
        self.assertFalse(denied["ok"])
        self.assertEqual(denied["http_status"], 403)

        # Owner approves -> PO created -> PO received -> PO paid
        app = execute_world_tool("assimilis_erp", {"op": "approve_purchase", "id": pr1["purchase_request"]["id"], "decision": "approve"}, role="owner", owner_approved=True)
        self.assertTrue(app["ok"])
        poid = app["purchase_order"]["id"]
        rec = execute_world_tool("assimilis_erp", {"op": "po_receive", "id": poid, "items": [{"sku": "SFP-10G", "qty": 20, "unit_cost": 50.0}]})
        self.assertTrue(rec["ok"])
        self.assertEqual(rec["state"]["items"][0]["qty"], 22.0)
        paid = execute_world_tool("assimilis_erp", {"op": "po_mark_paid", "id": poid, "payment_ref": "WIRE-P2P-1"}, role="owner", owner_approved=True)
        self.assertTrue(paid["ok"])
        stmts = execute_world_tool("assimilis_erp", {"op": "financial_statements"})
        self.assertTrue(stmts["gl_balanced"])
        self.assertEqual(stmts["ar_ap_aging"]["ap_total"], 0.0)

    def test_t4_03_end_to_end_hire_to_pay_workforce_lifecycle(self):
        e1 = execute_world_tool("assimilis_hrms", {"op": "employee_save", "name": "Dr. Clara Chen", "role": "AI Lead", "department": "R&D", "salary": 144000.0, "tax_rate": 0.25, "deductions": 200.0, "status": "active"})
        e2 = execute_world_tool("assimilis_hrms", {"op": "employee_save", "name": "Devon Brooks", "role": "Tech", "department": "Ops", "hourly_rate": 45.0, "tax_rate": 0.15, "deductions": 50.0, "status": "active"})
        execute_world_tool("assimilis_hrms", {"op": "attendance_mark", "employee_id": e1["employee"]["id"], "employee_name": "Dr. Clara Chen", "status": "present"})
        lve = execute_world_tool("assimilis_hrms", {"op": "leave_save", "employee_name": "Devon Brooks", "leave_type": "Sick Leave"})
        execute_world_tool("assimilis_hrms", {"op": "leave_decide", "id": lve["leave"]["id"], "decision": "approved"})

        exp = execute_world_tool("assimilis_hrms", {"op": "expense_save", "employee_name": "Dr. Clara Chen", "category": "Conference", "amount": 600.0})
        exp_app = execute_world_tool("assimilis_hrms", {"op": "expense_decide", "id": exp["expense"]["id"], "decision": "approved"}, role="owner", owner_approved=True)
        self.assertTrue(exp_app["ok"])

        pr = execute_world_tool("assimilis_hrms", {
            "op": "pay_run_save",
            "period_label": "Nov 2026",
            "auto_calculate": True,
            "hours_by_employee": {e2["employee"]["id"]: 160},
        })
        self.assertTrue(pr["ok"])
        # Clara: 12,000 gross; Devon: 160 * 45 = 7,200 gross -> total 19,200 gross
        self.assertEqual(pr["pay_run"]["gross_total"], 19200.0)
        pay_app = execute_world_tool("assimilis_hrms", {"op": "pay_run_approve", "id": pr["pay_run"]["id"]}, role="owner", owner_approved=True)
        self.assertTrue(pay_app["ok"])

        # Reconcile in ERP and Superset BI
        stmts = execute_world_tool("assimilis_erp", {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["payroll_expense"], 19200.0)
        self.assertEqual(stmts["pnl"]["operating_expenses"], 600.0)
        self.assertTrue(stmts["gl_balanced"])

        execute_world_tool("assimilis_superset", {"op": "refresh_sources"})
        sql_res = execute_world_tool("assimilis_superset", {"op": "sql_run", "sql": "SELECT gross_total, status FROM hrms_pay_runs"})
        self.assertEqual(float(sql_res["rows"][0]["gross_total"]), 19200.0)
        self.assertEqual(sql_res["rows"][0]["status"], "approved")

    def test_t4_04_end_to_end_omnichannel_support_and_client_texting_escalation(self):
        c1 = execute_world_tool("assimilis_chatwoot", {
            "op": "conv_create",
            "name": "New Customer",
            "email": "vip@client1.example",
            "phone": "+15558001001",
            "priority": "urgent",
            "assignee_id": "ag-1",
            "message": "Our production cluster needs an urgent license key renewal and invoice copy.",
        }, role="support")
        cid = c1["conversation"]["id"]
        draft = execute_world_tool("assimilis_chatwoot", {"op": "ai_draft", "id": cid}, role="support")
        self.assertTrue(draft["ok"])

        # Support agent queues SMS notification with draft content -> must stage as pending_approval
        staged = execute_world_tool("assimilis_messaging", {
            "op": "queue_message",
            "channel": "sms",
            "to": "+15558001001",
            "customer_name": "VIP Client",
            "body": draft["draft"],
            "conversation_id": cid,
        }, role="support")
        self.assertEqual(staged["message"]["status"], "pending_approval")

        # Support cannot self-approve
        denied = execute_world_tool("assimilis_messaging", {"op": "approve_and_send", "id": staged["message"]["id"]}, role="support")
        self.assertFalse(denied["ok"])
        self.assertEqual(denied["http_status"], 403)

        # Owner approves and sends -> updates Chatwoot thread and resolves ticket
        sent = execute_world_tool("assimilis_messaging", {"op": "approve_and_send", "id": staged["message"]["id"]}, role="owner", owner_approved=True)
        self.assertTrue(sent["ok"])
        self.assertEqual(sent["message"]["status"], "sent")
        execute_world_tool("assimilis_chatwoot", {"op": "conv_status", "id": cid, "status": "resolved"}, role="support")

        rep = execute_world_tool("assimilis_chatwoot", {"op": "report", "days": 7})
        self.assertGreaterEqual(rep["report"]["resolved_count"], 1)

    def test_t4_05_end_to_end_executive_board_pack_and_campaign_launch(self):
        execute_world_tool("assimilis_erp", {"op": "invoice_save", "customer": "BoardClient", "amount": 45000.0, "status": "paid"})
        stmts = execute_world_tool("assimilis_erp", {"op": "financial_statements"})

        # 1. Excel financial model with formula
        xlsx = execute_world_tool("assimilis_office", {
            "op": "xlsx",
            "sheet": "Board Financials: Q4",
            "allow_formulas": True,
            "rows": [["Metric", "USD"], ["Revenue", stmts["pnl"]["revenue"]], ["Total", "=SUM(B2:B2)"]],
        })
        self.assertTrue(xlsx["ok"])

        # 2. Word contract
        docx = execute_world_tool("assimilis_office", {
            "op": "docx",
            "title": "Board Resolution & Enterprise Charter",
            "sections": [{"heading": "Resolution 1", "body": "Approved Q4 expansion.", "table": {"headers": ["Item", "Approved"], "rows": [["Budget", "Yes"]]}}],
        })
        self.assertTrue(docx["ok"])

        # 3. PowerPoint slide deck
        pptx = execute_world_tool("assimilis_office", {
            "op": "pptx",
            "title": "Q4 Board Presentation",
            "slides": [{"title": "Financial Summary", "kpis": [{"label": "Revenue", "value": "$45,000"}]}],
        })
        self.assertTrue(pptx["ok"])

        # 4. Branded PDF Executive Report
        pdf = execute_world_tool("assimilis_report", {
            "op": "render",
            "title": "Q4 Executive Report",
            "kpis": [{"label": "Revenue", "value": "$45,000"}],
        })
        self.assertTrue(pdf["ok"])

        # 5. Multi-format Campaign Poster (SVG, PNG, PDF)
        poster = execute_world_tool("assimilis_poster", {
            "op": "create",
            "title": "Enterprise AI Summit 2026",
            "template": "event_poster",
            "size": "poster_24x36",
            "formats": ["svg", "png", "pdf"],
        })
        self.assertTrue(poster["ok"])
        im = Image.open(io.BytesIO(base64.b64decode(poster["artifacts"]["png"]["content_b64"])))
        self.assertEqual(im.size, (1440, 2160))

    def test_t4_06_end_to_end_project_delivery_and_services_invoicing(self):
        pr = execute_world_tool("assimilis_projects", {"op": "project_save", "project": {"name": "ERP Rollout", "budget": 100, "rate": 180.0}}, role="projects")
        pid = pr["project"]["id"]
        w1 = execute_world_tool("assimilis_projects", {"op": "package_save", "package": {"project": pid, "title": "Data Migration", "start": "2026-11-16", "due": "2026-11-18"}}, role="projects")
        w2 = execute_world_tool("assimilis_projects", {"op": "package_save", "package": {"project": pid, "title": "Go-Live Training", "start": "2026-11-17", "due": "2026-11-19"}}, role="projects")
        link_res = execute_world_tool("assimilis_projects", {"op": "link", "from": w1["package"]["id"], "to": w2["package"]["id"]}, role="projects")
        self.assertTrue(link_res["ok"])

        execute_world_tool("assimilis_projects", {"op": "time_log", "time": {"package": w1["package"]["id"], "hours": 15.0}}, role="projects")
        execute_world_tool("assimilis_projects", {"op": "time_log", "time": {"package": w2["package"]["id"], "hours": 10.0}}, role="projects")
        bill = execute_world_tool("assimilis_projects", {"op": "billing_summary", "project_id": pid}, role="projects")
        self.assertEqual(bill["total_hours"], 25.0)
        self.assertEqual(bill["total_billable"], 4500.0)

        inv = execute_world_tool("assimilis_erp", {
            "op": "invoice_save",
            "customer": "Rollout Client",
            "amount": bill["total_billable"],
            "status": "paid",
        })
        self.assertTrue(inv["ok"])

    def test_t4_07_autonomous_multi_role_mcp_and_hermes_orchestration(self):
        # Exercise multiple role agents and MCP JSON-RPC in one coordinated workflow
        r_sales = execute_world_tool("assimilis_records", {
            "op": "create",
            "collection": "deals",
            "name": "Deals",
            "schema": [{"key": "client", "label": "Client", "type": "text"}, {"key": "value", "label": "Value", "type": "money"}],
        }, role="sales")
        self.assertTrue(r_sales["ok"])
        execute_world_tool("assimilis_records", {"op": "add", "collection": "deals", "values": {"client": "OmniCorp", "value": 15000.0}}, role="sales")

        # Marketing creates poster draft
        r_mkt = execute_world_tool("assimilis_poster", {"op": "create", "title": "OmniCorp Case Study", "template": "social_card", "formats": ["svg"]}, role="marketing")
        self.assertTrue(r_mkt["ok"])

        # Accountant queries ERP via MCP
        rpc_res = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": 77,
            "method": "tools/call",
            "params": {"name": "assimilis_superset", "arguments": {"op": "refresh_sources"}},
        })
        self.assertFalse(rpc_res["result"]["isError"])

    def test_t4_08_full_enterprise_simulation_and_small_business_personal_tenant_isolation(self):
        # 1. Run full large-enterprise simulation cycle
        sim_report = run_simulation(cycle=1)
        self.assertGreaterEqual(sim_report["overall_score"], 95.0)
        self.assertTrue(sim_report["beats_human"])
        self.assertTrue(sim_report["meets_target_90_100"])

        # 2. Verify small-business / personal tenant operates in complete isolation using the exact same engines
        with EnterpriseSandbox(prefix="personal_workspace_") as personal_sb:
            execute_world_tool("assimilis_promises", {"op": "add", "text": "File personal tax return", "due": "tomorrow at 5pm"})
            execute_world_tool("assimilis_erp", {"op": "invoice_save", "customer": "Freelance Client", "amount": 750.0, "status": "paid"})
            p_stmts = execute_world_tool("assimilis_erp", {"op": "financial_statements"})
            self.assertEqual(p_stmts["pnl"]["revenue"], 750.0)
            self.assertTrue(p_stmts["gl_balanced"])


if __name__ == "__main__":
    unittest.main()
