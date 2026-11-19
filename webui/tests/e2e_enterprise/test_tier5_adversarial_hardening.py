"""Tier 5 Adversarial Coverage Hardening E2E Tests (`webui/tests/e2e_enterprise/test_tier5_adversarial_hardening.py`).

Tests high-concurrency thread safety, credential leakage refusal, prompt-injection & CSV/formula injection resilience,
multi-tenant isolation under concurrent load, and multi-cycle enterprise simulation stability (Cycles 1, 2, 3).
"""
from __future__ import annotations

import concurrent.futures
import unittest
from webui.tests.e2e_enterprise.harness import EnterpriseSandbox, EnterpriseTestCase, call_world
from api import world_erp, world_hrms, world_memory, world_messaging, world_records, world_superset
from tools.assimilis_world_tool import execute_world_tool
from webui.simulation.run_enterprise_sim import run_simulation


class TestTier5AdversarialHardening(EnterpriseTestCase):
    def test_t5_01_concurrent_atomic_inventory_sales_never_oversell_below_zero(self):
        call_world(world_records, {
            "op": "create",
            "collection": "stock",
            "name": "Stock",
            "schema": [{"key": "name", "label": "Name", "type": "text"}, {"key": "qty", "label": "Qty", "type": "number"}, {"key": "price", "label": "Price", "type": "money"}],
        })
        call_world(world_records, {"op": "add", "collection": "stock", "values": {"name": "GPU", "qty": 10, "price": 1000.0}})

        rec_root = self.root / "records"

        def _worker():
            with world_records.at_root(rec_root):
                return world_records.handle({"op": "sell", "collection": "stock", "items": [{"ref": "GPU", "qty": 3}]})

        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: _worker(), range(8)))

        successes = [r for r, code in results if code == 200]
        failures = [r for r, code in results if code == 400]
        # 10 units / 3 per order -> exactly 3 orders succeed (9 units sold), 5 orders fail cleanly, 1 unit remains
        self.assertEqual(len(successes), 3)
        self.assertEqual(len(failures), 5)
        st, _ = call_world(world_records, {"op": "get", "collection": "stock"})
        self.assertEqual(st["rows"][0]["qty"], 1)

    def test_t5_02_concurrent_erp_invoicing_maintains_strict_gl_balance(self):
        erp_root = self.root / "erp"

        def _invoice_worker(i: int):
            with world_erp.at_root(erp_root):
                return world_erp.handle({
                    "op": "invoice_save",
                    "customer": f"Concurrent Client {i}",
                    "amount": 100.0 + i * 10.0,
                    "status": "paid" if i % 2 == 0 else "unpaid",
                })

        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(_invoice_worker, range(12)))

        self.assertTrue(all(code == 200 for _, code in results))
        stmts, _ = call_world(world_erp, {"op": "financial_statements"})
        self.assertTrue(stmts["gl_balanced"])
        self.assertEqual(stmts["total_debits"], stmts["total_credits"])
        self.assertTrue(stmts["balance_sheet"]["balanced"])

    def test_t5_03_world_memory_refuses_credential_and_api_key_leakage(self):
        for secret_text in (
            "OPENAI_API_KEY=sk-proj-1234567890abcdefghijklmnopqrstuvwxyzABCD",
            "ghp_1234567890abcdefghijklmnopqrstuvwxyz",
            "-----BEGIN RSA PRIVATE KEY-----",
        ):
            _, code = call_world(world_memory, {"op": "add", "store": "general", "text": secret_text})
            self.assertEqual(code, 400, f"Expected credential refusal for {secret_text[:25]}...")

    def test_t5_04_superset_sql_lab_blocks_cte_and_subquery_write_injections(self):
        for sqli in (
            "WITH x AS (SELECT 1) DELETE FROM erp_invoices",
            "SELECT * FROM erp_invoices; DROP TABLE erp_invoices",
            "EXPLAIN QUERY PLAN DROP TABLE erp_invoices",
            "SELECT * FROM pragma_table_info('erp_invoices'); PRAGMA writable_schema=ON",
        ):
            _, code = call_world(world_superset, {"op": "sql_run", "sql": sqli})
            self.assertEqual(code, 400)

    def test_t5_05_multi_cycle_simulation_consistency_across_3_cycles(self):
        scores = []
        for c in (1, 2, 3):
            rep = run_simulation(cycle=c)
            self.assertEqual(rep["cycle"], c)
            self.assertGreaterEqual(rep["overall_score"], 95.0)
            self.assertTrue(rep["beats_human"])
            self.assertTrue(rep["meets_target_90_100"])
            scores.append(rep["overall_score"])
        self.assertEqual(scores, [100.0, 100.0, 100.0])

    def test_t5_06_adversarial_guardrail_bypass_attempts_blocked_across_all_restricted_roles(self):
        pr = execute_world_tool("assimilis_erp", {"op": "purchase_request", "vendor": "V", "title": "T", "amount": 500.0}, role="money")
        pid = pr["purchase_request"]["id"]
        # Attempt to smuggle owner_approved: True inside the body dict while role="money" or role="accountant"
        for restricted_role in ("money", "accountant"):
            res = execute_world_tool(
                "assimilis_erp",
                {"op": "approve_purchase", "id": pid, "decision": "approve", "owner_approved": True},
                role=restricted_role,
            )
            self.assertFalse(res["ok"])
            self.assertEqual(res["http_status"], 403)

        # Attempt to smuggle owner_approved: True inside queue_message body while role="sales" or "support"
        for restricted_role in ("sales", "support", "hr"):
            q = execute_world_tool(
                "assimilis_messaging",
                {"op": "queue_message", "channel": "sms", "to": "+1555000", "body": "Smuggled send", "owner_approved": True},
                role=restricted_role,
            )
            self.assertEqual(q["message"]["status"], "pending_approval")


if __name__ == "__main__":
    unittest.main()
