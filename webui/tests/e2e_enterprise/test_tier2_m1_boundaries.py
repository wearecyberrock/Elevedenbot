"""Tier 2 Boundary & Corner Cases E2E Tests for M1 Core (F1-F5: Records, ERP, HRMS, Superset BI).

Minimum 25 tests (>= 5 per F1, F2, F3, F4, F5).
"""
from __future__ import annotations

import unittest
from webui.tests.e2e_enterprise.harness import EnterpriseTestCase, call_world
from api import world_erp, world_hrms, world_records, world_superset


class TestTier2M1Boundaries(EnterpriseTestCase):
    # ── F1 Boundaries: `world_records` NaN, Infinity, Oversell, Unknown Fields ──
    def test_f1_b01_sell_rejects_nan_quantity_without_wiping_stock(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Widget", "qty": 50, "price": 10.0}})
        res, code = call_world(world_records, {"op": "sell", "collection": "inv", "items": [{"ref": "Widget", "qty": "NaN"}]})
        self.assertEqual(code, 400)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        self.assertEqual(inv["rows"][0]["qty"], 50)

    def test_f1_b02_sell_rejects_infinity_and_negative_quantity(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Widget", "qty": 50, "price": 10.0}})
        for bad_qty in ("inf", "-inf", 0, -5):
            _, code = call_world(world_records, {"op": "sell", "collection": "inv", "items": [{"ref": "Widget", "qty": bad_qty}]})
            self.assertEqual(code, 400)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        self.assertEqual(inv["rows"][0]["qty"], 50)

    def test_f1_b03_adjust_rejects_nan_infinity_and_negative_overflow(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Bolt", "qty": 10}})
        for bad_delta in ("NaN", "Infinity", "-Infinity", -25):
            _, code = call_world(world_records, {"op": "adjust", "collection": "inv", "ref": "Bolt", "field": "qty", "delta": bad_delta})
            self.assertEqual(code, 400)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        self.assertEqual(inv["rows"][0]["qty"], 10)

    def test_f1_b04_bom_oversell_rolls_back_all_parts_atomically(self):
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
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "PartA", "qty": 10, "price": 5.0}})
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "PartB", "qty": 2, "price": 5.0}})
        call_world(world_records, {
            "op": "add",
            "collection": "inv",
            "values": {"name": "Bundle", "qty": 5, "price": 25.0, "parts": [{"ref": "PartA", "qty": 1}, {"ref": "PartB", "qty": 1}]},
        })
        _, code = call_world(world_records, {"op": "sell", "collection": "inv", "items": [{"ref": "Bundle", "qty": 3}]})
        self.assertEqual(code, 400)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        by_name = {r["name"]: r["qty"] for r in inv["rows"]}
        self.assertEqual(by_name["PartA"], 10)
        self.assertEqual(by_name["PartB"], 2)

    def test_f1_b05_sell_with_missing_sales_collection_does_not_deduct_stock(self):
        call_world(world_records, {
            "op": "create",
            "collection": "inv",
            "name": "Inv",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "inv", "values": {"name": "Item1", "qty": 10, "price": 10.0}})
        _, code = call_world(world_records, {"op": "sell", "collection": "inv", "sales": "nonexistent_sales", "items": [{"ref": "Item1", "qty": 2}]})
        self.assertEqual(code, 400)
        inv, _ = call_world(world_records, {"op": "get", "collection": "inv"})
        self.assertEqual(inv["rows"][0]["qty"], 10)

    # ── F2 Boundaries: `world_erp` Invoicing, GL Balance, Credit Notes, Non-Finite ──
    def test_f2_b01_erp_rejects_nan_and_infinity_numbers(self):
        for bad_val in ("nan", "inf", "-inf", -10):
            _, code = call_world(world_erp, {"op": "item_save", "name": "BadItem", "qty": bad_val, "valuation_rate": 10})
            self.assertEqual(code, 400)

    def test_f2_b02_unbalanced_gl_save_is_rejected(self):
        res, code = call_world(world_erp, {
            "op": "gl_save",
            "ref": "JV-BAD",
            "lines": [
                {"account": "Cash & Bank", "debit": 500.0, "credit": 0.0},
                {"account": "Sales Revenue", "debit": 0.0, "credit": 450.0},
            ],
        })
        self.assertEqual(code, 400)
        self.assertIn("Unbalanced", res["error"])

    def test_f2_b03_invoice_deduct_inventory_insufficient_stock_rejected(self):
        call_world(world_erp, {"op": "item_save", "sku": "LIMITED", "name": "Limited Item", "qty": 2, "valuation_rate": 50.0})
        res, code = call_world(world_erp, {
            "op": "invoice_save",
            "customer": "Cust",
            "lines": [{"sku": "LIMITED", "qty": 5, "unit_price": 100.0}],
            "deduct_inventory": True,
        })
        self.assertEqual(code, 400)
        self.assertIn("Insufficient stock", res["error"])
        st, _ = call_world(world_erp, {"op": "state"})
        self.assertEqual(st["items"][0]["qty"], 2.0)

    def test_f2_b04_credit_note_exceeding_invoice_amount_rejected(self):
        inv, _ = call_world(world_erp, {"op": "invoice_save", "customer": "Cust", "amount": 300.0})
        res, code = call_world(world_erp, {"op": "credit_note_save", "invoice_id": inv["invoice"]["id"], "amount": 350.0})
        self.assertEqual(code, 400)
        self.assertIn("exceed", res["error"])

    def test_f2_b05_cancelled_invoice_reverses_gl_and_restores_stock(self):
        call_world(world_erp, {"op": "item_save", "sku": "CHIP-1", "name": "Chip", "qty": 10, "valuation_rate": 20.0})
        inv, _ = call_world(world_erp, {
            "op": "invoice_save",
            "customer": "Cust",
            "lines": [{"sku": "CHIP-1", "qty": 4, "unit_price": 50.0}],
            "deduct_inventory": True,
            "status": "unpaid",
        })
        iid = inv["invoice"]["id"]
        # Cancel invoice
        canc, code = call_world(world_erp, {"op": "invoice_save", "id": iid, "customer": "Cust", "status": "cancelled"})
        self.assertEqual(code, 200)
        self.assertEqual(canc["state"]["items"][0]["qty"], 10.0)
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertEqual(stmts["pnl"]["revenue"], 0.0)
        self.assertTrue(stmts["gl_balanced"])

    # ── F3 Boundaries: `world_erp` Purchasing Guardrails & PO State Guards ────
    def test_f3_b01_approve_purchase_without_owner_approved_rejected(self):
        pr, _ = call_world(world_erp, {"op": "purchase_request", "vendor": "V", "title": "T", "amount": 200.0})
        res, code = call_world(world_erp, {"op": "approve_purchase", "id": pr["purchase_request"]["id"], "decision": "approve"})
        self.assertEqual(code, 400)
        self.assertIn("Owner approval required", res["error"])

    def test_f3_b02_double_approve_purchase_request_rejected(self):
        pr, _ = call_world(world_erp, {"op": "purchase_request", "vendor": "V", "title": "T", "amount": 200.0})
        pid = pr["purchase_request"]["id"]
        _, c1 = call_world(world_erp, {"op": "approve_purchase", "id": pid, "decision": "approve", "owner_approved": True})
        self.assertEqual(c1, 200)
        res2, c2 = call_world(world_erp, {"op": "approve_purchase", "id": pid, "decision": "approve", "owner_approved": True})
        self.assertEqual(c2, 400)
        self.assertIn("already approved", res2["error"])

    def test_f3_b03_double_receive_or_pay_po_rejected(self):
        po, _ = call_world(world_erp, {"op": "po_save", "supplier": "S", "item": "I", "qty": 2, "unit_cost": 50.0, "status": "ordered"})
        poid = po["purchase_order"]["id"]
        _, c1 = call_world(world_erp, {"op": "po_receive", "id": poid})
        self.assertEqual(c1, 200)
        _, c2 = call_world(world_erp, {"op": "po_receive", "id": poid})
        self.assertEqual(c2, 400)
        _, c3 = call_world(world_erp, {"op": "po_mark_paid", "id": poid})
        self.assertEqual(c3, 200)
        _, c4 = call_world(world_erp, {"op": "po_mark_paid", "id": poid})
        self.assertEqual(c4, 400)

    def test_f3_b04_purchase_request_redacts_secret_payload_fields(self):
        pr, code = call_world(world_erp, {
            "op": "purchase_request",
            "vendor": "V",
            "title": "T",
            "amount": 50.0,
            "payload": {"api_key": "secret123", "card_cvv": "999", "normal": "visible"},
        })
        self.assertEqual(code, 200)
        pl = pr["purchase_request"]["payload"]
        self.assertEqual(pl["api_key"], "[redacted]")
        self.assertEqual(pl["card_cvv"], "[redacted]")
        self.assertEqual(pl["normal"], "visible")

    def test_f3_b05_export_csv_escapes_formula_injection_cells(self):
        call_world(world_erp, {"op": "invoice_save", "customer": "=CMD|' /C calc'!A0", "amount": 100.0})
        csv_res, code = call_world(world_erp, {"op": "export_csv", "kind": "invoices"})
        self.assertEqual(code, 200)
        self.assertIn("'=CMD", csv_res["csv"])

    # ── F4 Boundaries: `world_hrms` State Transition Guards & Bounds ─────────
    def test_f4_b01_employee_tax_rate_out_of_bounds_rejected(self):
        _, code1 = call_world(world_hrms, {"op": "employee_save", "name": "BadTax", "tax_rate": 0.85})
        self.assertEqual(code1, 400)
        _, code2 = call_world(world_hrms, {"op": "employee_save", "name": "NegTax", "tax_rate": -0.1})
        self.assertEqual(code2, 400)

    def test_f4_b02_pay_run_approve_without_owner_approved_rejected(self):
        pr, _ = call_world(world_hrms, {"op": "pay_run_save", "period_label": "Nov 2026", "gross_total": 5000.0})
        res, code = call_world(world_hrms, {"op": "pay_run_approve", "id": pr["pay_run"]["id"]})
        self.assertEqual(code, 400)
        self.assertIn("Owner approval required", res["error"])

    def test_f4_b03_double_approve_pay_run_rejected(self):
        pr, _ = call_world(world_hrms, {"op": "pay_run_save", "period_label": "Nov 2026", "gross_total": 5000.0})
        pid = pr["pay_run"]["id"]
        _, c1 = call_world(world_hrms, {"op": "pay_run_approve", "id": pid, "owner_approved": True})
        self.assertEqual(c1, 200)
        res2, c2 = call_world(world_hrms, {"op": "pay_run_approve", "id": pid, "owner_approved": True})
        self.assertEqual(c2, 400)
        self.assertIn("already approved", res2["error"])

    def test_f4_b04_double_decide_expense_claim_rejected(self):
        exp, _ = call_world(world_hrms, {"op": "expense_save", "employee_name": "E1", "amount": 100.0})
        eid = exp["expense"]["id"]
        _, c1 = call_world(world_hrms, {"op": "expense_decide", "id": eid, "decision": "approved", "owner_approved": True})
        self.assertEqual(c1, 200)
        res2, c2 = call_world(world_hrms, {"op": "expense_decide", "id": eid, "decision": "rejected"})
        self.assertEqual(c2, 400)
        self.assertIn("already approved", res2["error"])

    def test_f4_b05_double_decide_leave_request_rejected(self):
        lve, _ = call_world(world_hrms, {"op": "leave_save", "employee_name": "E1"})
        lid = lve["leave"]["id"]
        _, c1 = call_world(world_hrms, {"op": "leave_decide", "id": lid, "decision": "approved"})
        self.assertEqual(c1, 200)
        res2, c2 = call_world(world_hrms, {"op": "leave_decide", "id": lid, "decision": "rejected"})
        self.assertEqual(c2, 400)
        self.assertIn("already approved", res2["error"])

    # ── F5 Boundaries: `world_superset` SQL Injection, Destructive Ops, Collision Guard ──
    def test_f5_b01_sql_run_blocks_destructive_statements_even_with_leading_comments(self):
        for bad_sql in (
            "-- comment\nDROP TABLE erp_invoices",
            "/* comment */ DELETE FROM erp_invoices",
            "UPDATE erp_invoices SET amount = 0",
            "INSERT INTO erp_invoices VALUES ('1','A',0,'USD','paid','')",
            "ATTACH DATABASE ':memory:' AS x",
            "PRAGMA writable_schema = 1",
        ):
            _, code = call_world(world_superset, {"op": "sql_run", "sql": bad_sql})
            self.assertEqual(code, 400, f"Expected 400 for destructive SQL: {bad_sql}")

    def test_f5_b02_sql_run_blocks_multi_statement_batches(self):
        _, code = call_world(world_superset, {"op": "sql_run", "sql": "SELECT 1; SELECT 2"})
        self.assertEqual(code, 400)

    def test_f5_b03_upload_csv_prefixes_erp_and_hrms_table_names_to_prevent_collision(self):
        up1, c1 = call_world(world_superset, {"op": "upload_csv", "table": "erp_invoices", "csv": "a,b\n1,2\n"})
        self.assertEqual(c1, 200)
        self.assertEqual(up1["uploaded_table"], "csv_erp_invoices")
        up2, c2 = call_world(world_superset, {"op": "upload_csv", "table": "hrms_employees", "csv": "a,b\n1,2\n"})
        self.assertEqual(c2, 200)
        self.assertEqual(up2["uploaded_table"], "csv_hrms_employees")

    def test_f5_b04_table_drop_refuses_to_drop_synced_system_tables(self):
        call_world(world_superset, {"op": "refresh_sources"})
        _, code = call_world(world_superset, {"op": "table_drop", "table": "erp_invoices"})
        self.assertEqual(code, 400)

    def test_f5_b05_dashboard_delete_refuses_to_delete_last_remaining_dashboard(self):
        st, _ = call_world(world_superset, {"op": "state"})
        did = st["dashboards"][0]["id"]
        _, code = call_world(world_superset, {"op": "dashboard_delete", "id": did})
        self.assertEqual(code, 400)


if __name__ == "__main__":
    unittest.main()
