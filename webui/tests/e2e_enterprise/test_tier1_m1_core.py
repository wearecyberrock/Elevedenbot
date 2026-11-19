"""Tier 1 Feature Coverage E2E Tests for M1 Core (F1-F5: Records, ERP, HRMS, Superset BI).

Minimum 25 tests (>= 5 per F1, F2, F3, F4, F5).
"""
from __future__ import annotations

import unittest
from webui.tests.e2e_enterprise.harness import EnterpriseTestCase, call_world
from api import world_erp, world_hrms, world_records, world_superset, world_chatwoot, world_projects, world_booking


class TestTier1M1Core(EnterpriseTestCase):
    # ── F1: Atomic Inventory, Sales & BOM Safety (`world_records`) ───────────
    def test_f1_01_create_and_list_typed_collection(self):
        out, code = call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Warehouse Inventory",
            "kind": "inventory",
            "schema": [
                {"key": "sku", "label": "SKU", "type": "text", "required": True},
                {"key": "qty", "label": "Qty", "type": "number", "required": True},
                {"key": "price", "label": "Price", "type": "money", "required": True},
                {"key": "parts", "label": "Parts", "type": "parts"},
            ],
        })
        self.assertEqual(code, 200)
        self.assertEqual(out["collection"], "inv")
        lst, lcode = call_world(world_records, {"op": "list"})
        self.assertEqual(lcode, 200)
        self.assertEqual(len(lst["collections"]), 1)

    def test_f1_02_add_update_and_get_records(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        added, code = call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Router", "qty": 15, "price": 120.5}})
        self.assertEqual(code, 200)
        rid = added["row"]["id"]
        upd, ucode = call_world(world_records, {"op": "update", "collection": "inv", "id": rid, "values": {"price": 135.0}})
        self.assertEqual(ucode, 200)
        self.assertEqual(upd["row"]["price"], 135.0)

    def test_f1_03_adjust_stock_positive_and_negative(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Cable", "qty": 20}})
        adj1, code1 = call_world(world_records, {"op": "adjust", "collection": "inv", "ref": "Cable", "field": "qty", "delta": 10})
        self.assertEqual(code1, 200)
        self.assertEqual(adj1["row"]["qty"], 30)
        adj2, code2 = call_world(world_records, {"op": "adjust", "collection": "inv", "ref": "Cable", "field": "qty", "delta": -5})
        self.assertEqual(code2, 200)
        self.assertEqual(adj2["row"]["qty"], 25)

    def test_f1_04_sell_direct_items_and_record_sale_row(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {
            "op": "create",
            "collection": "sales",
            "name": "Sales",
            "schema": [{"key": "items", "label": "Items", "type": "text"}, {"key": "total", "label": "Total", "type": "money"}, {"key": "customer", "label": "Customer", "type": "text"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Monitor", "qty": 10, "price": 250.0}})
        sale, scode = call_world(world_records, {
            "op": "sell",
            "collection": "inv",
            "sales": "sales",
            "customer": "Acme Corp",
            "items": [{"ref": "Monitor", "qty": 3}],
        })
        self.assertEqual(scode, 200)
        self.assertEqual(sale["total"], 750.0)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        self.assertEqual(inv["rows"][0]["qty"], 7)

    def test_f1_05_sell_composite_bom_recipe_explodes_parts(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [
                {"key": "name", "label": "Name", "type": "text"},
                {"key": "qty", "label": "Qty", "type": "number"},
                {"key": "price", "label": "Price", "type": "money"},
                {"key": "parts", "label": "Parts", "type": "parts"},
            ],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Board", "qty": 20, "price": 50.0}})
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "PSU", "qty": 10, "price": 80.0}})
        call_world(world_records, {
            "op": "add",
            "collection": "inv",
            "values": {"name": "Kit", "qty": 5, "price": 200.0, "parts": [{"ref": "Board", "qty": 2}, {"ref": "PSU", "qty": 1}]},
        })
        sale, code = call_world(world_records, {"op": "sell", "collection": "inv", "items": [{"ref": "Kit", "qty": 3}]})
        self.assertEqual(code, 200)
        self.assertEqual(sale["total"], 600.0)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        by_name = {r["name"]: r["qty"] for r in inv["rows"]}
        self.assertEqual(by_name["Board"], 14)
        self.assertEqual(by_name["PSU"], 7)

    # ── F2: ERP Double-Entry Accounting & Invoicing (`world_erp`) ────────────
    def test_f2_01_customer_crud(self):
        res, code = call_world(world_erp, {
            "op": "customer_save",
            "name": "Global Tech Inc",
            "email": "ap@globaltech.example",
            "phone": "+15551112222",
            "company": "Global Tech",
            "credit_limit": 50000.0,
        })
        self.assertEqual(code, 200)
        cid = res["customer"]["id"]
        self.assertEqual(len(res["state"]["customers"]), 1)
        dres, dcode = call_world(world_erp, {"op": "customer_delete", "id": cid})
        self.assertEqual(dcode, 200)
        self.assertEqual(len(dres["state"]["customers"]), 0)

    def test_f2_02_line_item_invoice_with_tax_and_inventory_cogs(self):
        call_world(world_erp, {"op": "item_save", "sku": "GPU-A100", "name": "GPU Card", "qty": 10, "valuation_rate": 1000.0})
        inv, code = call_world(world_erp, {
            "op": "invoice_save",
            "customer": "AI Labs",
            "lines": [{"sku": "GPU-A100", "description": "GPU Card", "qty": 4, "unit_price": 2500.0}],
            "tax_rate": 0.10,
            "deduct_inventory": True,
            "status": "unpaid",
        })
        self.assertEqual(code, 200)
        self.assertEqual(inv["invoice"]["subtotal"], 10000.0)
        self.assertEqual(inv["invoice"]["tax_amount"], 1000.0)
        self.assertEqual(inv["invoice"]["amount"], 11000.0)
        self.assertEqual(inv["invoice"]["cogs_amount"], 4000.0)
        self.assertEqual(inv["state"]["items"][0]["qty"], 6.0)
        self.assertTrue(inv["state"]["summary"]["gl_balanced"])

    def test_f2_03_invoice_edit_and_direct_paid_settlement_gl(self):
        r1, _ = call_world(world_erp, {"op": "invoice_save", "customer": "Client A", "amount": 1000.0, "status": "unpaid"})
        iid = r1["invoice"]["id"]
        # Update amount to 1500 and status to paid via invoice_save
        r2, code = call_world(world_erp, {"op": "invoice_save", "id": iid, "customer": "Client A", "amount": 1500.0, "status": "paid"})
        self.assertEqual(code, 200)
        self.assertEqual(r2["state"]["summary"]["collected"], 1500.0)
        self.assertEqual(r2["state"]["summary"]["receivables"], 0.0)
        self.assertTrue(r2["state"]["summary"]["gl_balanced"])
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["revenue"], 1500.0)
        self.assertEqual(stmts["balance_sheet"]["assets_breakdown"].get("Cash & Bank"), 1500.0)

    def test_f2_04_credit_note_reverses_revenue_and_reduces_ar(self):
        r1, _ = call_world(world_erp, {"op": "invoice_save", "customer": "Client B", "amount": 2000.0, "status": "unpaid"})
        iid = r1["invoice"]["id"]
        cn, code = call_world(world_erp, {"op": "credit_note_save", "invoice_id": iid, "amount": 400.0, "reason": "Damaged unit"})
        self.assertEqual(code, 200)
        self.assertEqual(cn["invoice"]["amount"], 1600.0)
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["gross_revenue"], 2000.0)
        self.assertEqual(stmts["pnl"]["sales_returns"], 400.0)
        self.assertEqual(stmts["pnl"]["revenue"], 1600.0)
        self.assertTrue(stmts["gl_balanced"])

    def test_f2_05_manual_balanced_gl_save_and_invoice_delete_reversal(self):
        gl_res, code = call_world(world_erp, {
            "op": "gl_save",
            "ref": "JV-100",
            "memo": "Capital injection",
            "lines": [
                {"account": "Cash & Bank", "debit": 25000.0, "credit": 0.0},
                {"account": "Owner Capital", "debit": 0.0, "credit": 25000.0},
            ],
        })
        self.assertEqual(code, 200)
        self.assertTrue(gl_res["state"]["summary"]["gl_balanced"])
        inv, _ = call_world(world_erp, {"op": "invoice_save", "customer": "Temp", "amount": 800.0, "status": "unpaid"})
        del_res, dcode = call_world(world_erp, {"op": "invoice_delete", "id": inv["invoice"]["id"]})
        self.assertEqual(dcode, 200)
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["revenue"], 0.0)
        self.assertTrue(stmts["gl_balanced"])

    # ── F3: ERP Purchasing, Inventory Receipt & Financial Statements (`world_erp`) ──
    def test_f3_01_po_receive_increments_stock_and_posts_ap_gl(self):
        po, _ = call_world(world_erp, {"op": "po_save", "supplier": "ChipCo", "item": "NVMe 2TB", "sku": "NVME-2T", "qty": 20, "unit_cost": 150.0, "status": "ordered"})
        rec, code = call_world(world_erp, {"op": "po_receive", "id": po["purchase_order"]["id"]})
        self.assertEqual(code, 200)
        self.assertEqual(rec["purchase_order"]["status"], "received")
        items = rec["state"]["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["qty"], 20.0)
        self.assertTrue(rec["state"]["summary"]["gl_balanced"])

    def test_f3_02_po_mark_paid_settles_ap_and_credits_cash(self):
        po, _ = call_world(world_erp, {"op": "po_save", "supplier": "ChipCo", "item": "NVMe 2TB", "sku": "NVME-2T", "qty": 10, "unit_cost": 100.0, "status": "ordered"})
        call_world(world_erp, {"op": "po_receive", "id": po["purchase_order"]["id"]})
        paid, code = call_world(world_erp, {"op": "po_mark_paid", "id": po["purchase_order"]["id"], "payment_ref": "ACH-77"})
        self.assertEqual(code, 200)
        self.assertEqual(paid["purchase_order"]["status"], "paid")
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["ar_ap_aging"]["ap_total"], 0.0)
        self.assertTrue(stmts["gl_balanced"])

    def test_f3_03_purchase_request_idempotency_dedup(self):
        r1, c1 = call_world(world_erp, {"op": "purchase_request", "provider": "stripe", "vendor": "AWS", "title": "Compute", "amount": 500.0, "idempotency_key": "idem-aws-1"})
        r2, c2 = call_world(world_erp, {"op": "purchase_request", "provider": "stripe", "vendor": "AWS", "title": "Compute", "amount": 500.0, "idempotency_key": "idem-aws-1"})
        self.assertEqual(c1, 200)
        self.assertEqual(c2, 200)
        self.assertTrue(r2["deduplicated"])
        self.assertEqual(r1["purchase_request"]["id"], r2["purchase_request"]["id"])
        self.assertEqual(len(r2["state"]["purchase_requests"]), 1)

    def test_f3_04_financial_statements_trial_balance_pnl_balance_sheet(self):
        call_world(world_erp, {"op": "gl_save", "ref": "JV-1", "lines": [{"account": "Cash & Bank", "debit": 10000.0, "credit": 0.0}, {"account": "Owner Equity", "debit": 0.0, "credit": 10000.0}]})
        call_world(world_erp, {"op": "invoice_save", "customer": "C1", "amount": 3000.0, "status": "paid"})
        stmts, code = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(code, 200)
        self.assertTrue(stmts["gl_balanced"])
        self.assertEqual(stmts["pnl"]["revenue"], 3000.0)
        self.assertEqual(stmts["pnl"]["net_income"], 3000.0)
        self.assertTrue(stmts["balance_sheet"]["balanced"])

    def test_f3_05_erp_at_root_tenant_isolation(self):
        call_world(world_erp, {"op": "customer_save", "name": "Tenant A Customer"})
        with world_erp.at_root(self.root / "tenant_b"):
            st_b, _ = call_world(world_erp, {"op": "state"})
            self.assertEqual(len(st_b["customers"]), 0)
            call_world(world_erp, {"op": "customer_save", "name": "Tenant B Customer"})
        st_a, _ = call_world(world_erp, {"op": "state"})
        self.assertEqual(len(st_a["customers"]), 1)
        self.assertEqual(st_a["customers"][0]["name"], "Tenant A Customer")

    # ── F4: HRMS Worker Compensation, Payroll & ERP GL Bridge (`world_hrms`) ──
    def test_f4_01_employee_compensation_fields_saved(self):
        res, code = call_world(world_hrms, {
            "op": "employee_save",
            "name": "Alice Smith",
            "role": "Lead Designer",
            "department": "Design",
            "salary": 96000.0,
            "pay_frequency": "monthly",
            "tax_rate": 0.25,
            "deductions": 100.0,
            "payment_method": "direct_deposit",
            "bank_ref": "DD-001",
        })
        self.assertEqual(code, 200)
        emp = res["employee"]
        self.assertEqual(emp["salary"], 96000.0)
        self.assertEqual(emp["tax_rate"], 0.25)
        self.assertEqual(emp["deductions"], 100.0)

    def test_f4_02_pay_run_calculate_salaried_and_hourly_active_only(self):
        call_world(world_hrms, {"op": "employee_save", "name": "Salaried Worker", "salary": 60000.0, "pay_frequency": "monthly", "tax_rate": 0.20, "deductions": 50.0, "status": "active"})
        e2, _ = call_world(world_hrms, {"op": "employee_save", "name": "Hourly Worker", "hourly_rate": 40.0, "pay_frequency": "monthly", "tax_rate": 0.15, "deductions": 0.0, "status": "active"})
        call_world(world_hrms, {"op": "employee_save", "name": "Inactive Worker", "salary": 120000.0, "status": "inactive"})
        calc, code = call_world(world_hrms, {
            "op": "pay_run_calculate",
            "period": "Nov 2026",
            "hours_by_employee": {e2["employee"]["id"]: 100},
        })
        self.assertEqual(code, 200)
        self.assertEqual(calc["employee_count"], 2)
        # Salaried: 5000 gross, 1000 tax, 50 ded -> 3950 net. Hourly: 4000 gross, 600 tax, 0 ded -> 3400 net
        self.assertEqual(calc["gross_total"], 9000.0)
        self.assertEqual(calc["tax_total"], 1600.0)
        self.assertEqual(calc["net_total"], 7350.0)

    def test_f4_03_pay_run_approve_posts_balanced_erp_gl(self):
        call_world(world_hrms, {"op": "employee_save", "name": "Dev", "salary": 72000.0, "tax_rate": 0.20, "status": "active"})
        pr, _ = call_world(world_hrms, {"op": "pay_run_save", "period_label": "Nov 2026", "auto_calculate": True})
        app, code = call_world(world_hrms, {"op": "pay_run_approve", "id": pr["pay_run"]["id"], "owner_approved": True, "post_to_erp": True})
        self.assertEqual(code, 200)
        self.assertTrue(bool(app.get("erp_gl_ref")))
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["payroll_expense"], 6000.0)
        self.assertTrue(stmts["gl_balanced"])

    def test_f4_04_expense_decide_posts_erp_operating_expense_gl(self):
        exp, _ = call_world(world_hrms, {"op": "expense_save", "employee_name": "Dev", "category": "Hardware", "amount": 320.0})
        dec, code = call_world(world_hrms, {"op": "expense_decide", "id": exp["expense"]["id"], "decision": "approved", "owner_approved": True})
        self.assertEqual(code, 200)
        self.assertTrue(bool(dec.get("erp_gl_ref")))
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["operating_expenses"], 320.0)
        self.assertTrue(stmts["gl_balanced"])

    def test_f4_05_hrms_at_root_tenant_isolation(self):
        call_world(world_hrms, {"op": "employee_save", "name": "Staff A"})
        with world_hrms.at_root(self.root / "hrms_b"):
            st_b, _ = call_world(world_hrms, {"op": "state"})
            self.assertEqual(len(st_b["employees"]), 0)
        st_a, _ = call_world(world_hrms, {"op": "state"})
        self.assertEqual(len(st_a["employees"]), 1)

    # ── F5: Superset BI Cross-Source Live Sync & SQL Engine (`world_superset`) ──
    def test_f5_01_sync_world_records_schema_columns(self):
        call_world(world_records, {
            "op": "create",
            "collection": "products",
            "name": "Products",
            "schema": [{"key": "sku", "label": "SKU", "type": "text"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "products", "values": {"sku": "P-100", "price": 49.99}})
        call_world(world_superset, {"op": "refresh_sources"})
        res, code = call_world(world_superset, {"op": "sql_run", "sql": "SELECT sku, price FROM rec_products"})
        self.assertEqual(code, 200)
        self.assertEqual(res["rowcount"], 1)
        self.assertEqual(res["rows"][0]["sku"], "P-100")
        self.assertAlmostEqual(float(res["rows"][0]["price"]), 49.99, places=2)

    def test_f5_02_sync_erp_gl_customers_suppliers_and_hrms_pay_runs(self):
        call_world(world_erp, {"op": "customer_save", "name": "Cust 1"})
        call_world(world_erp, {"op": "supplier_save", "name": "Supp 1"})
        call_world(world_erp, {"op": "invoice_save", "customer": "Cust 1", "amount": 500.0, "status": "paid"})
        call_world(world_hrms, {"op": "pay_run_save", "period_label": "Oct 2026", "gross_total": 3000.0})
        snap, code = call_world(world_superset, {"op": "refresh_sources"})
        self.assertEqual(code, 200)
        tnames = {t["name"] for t in snap["tables"]}
        self.assertTrue({"erp_gl_entries", "erp_customers", "erp_suppliers", "hrms_pay_runs", "hrms_attendance", "hrms_openings"} <= tnames)

    def test_f5_03_sync_chatwoot_assignee_subject_and_projects_budget_rate(self):
        call_world(world_chatwoot, {"op": "conv_create", "name": "Jane", "email": "jane@example.com", "assignee_id": "ag-1", "message": "Need enterprise quote"})
        call_world(world_projects, {"op": "project_save", "project": {"name": "Migration", "budget": 80, "rate": 175.0}})
        call_world(world_superset, {"op": "refresh_sources"})
        cw, _ = call_world(world_superset, {"op": "sql_run", "sql": "SELECT subject, assignee FROM chatwoot_conversations WHERE subject LIKE '%enterprise quote%'"})
        self.assertEqual(cw["rowcount"], 1)
        self.assertNotEqual(cw["rows"][0]["assignee"], "unassigned")
        pr, _ = call_world(world_superset, {"op": "sql_run", "sql": "SELECT budget_hours, hourly_rate FROM projects_catalog WHERE name = 'Migration'"})
        self.assertEqual(pr["rowcount"], 1)
        self.assertEqual(float(pr["rows"][0]["budget_hours"]), 80.0)
        self.assertEqual(float(pr["rows"][0]["hourly_rate"]), 175.0)

    def test_f5_04_sql_run_allows_comments_and_write_keywords_inside_string_literals(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "Update Corp", "amount": 100.0})
        call_world(world_superset, {"op": "refresh_sources"})
        res, code = call_world(world_superset, {
            "op": "sql_run",
            "sql": "-- Comment before query\n/* block comment */\nSELECT customer, amount FROM erp_invoices WHERE customer != 'delete' AND customer = 'Update Corp'",
        })
        self.assertEqual(code, 200)
        self.assertEqual(res["rowcount"], 1)

    def test_f5_05_auto_sync_on_empty_db_for_sql_run(self):
        call_world(world_erp, {"op": "customer_save", "name": "AutoSync Customer"})
        res, code = call_world(world_superset, {"op": "sql_run", "sql": "SELECT name FROM erp_customers"})
        self.assertEqual(code, 200)
        self.assertEqual(res["rowcount"], 1)
        self.assertEqual(res["rows"][0]["name"], "AutoSync Customer")


if __name__ == "__main__":
    unittest.main()
