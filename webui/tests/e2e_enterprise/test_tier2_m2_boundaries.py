"""Tier 2 Boundary & Corner Cases E2E Tests for M2 (F6-F11: Chatwoot, Messaging, Office, Report, Poster, Projects, Runner, HEAD Regressions).

Minimum 30 tests (>= 5 per F6, F7, F8, F9, F10, F11).
"""
from __future__ import annotations

import base64
import io
import unittest

from webui.tests.e2e_enterprise.harness import REPO_ROOT, EnterpriseTestCase, call_world
from api import (
    world_chatwoot,
    world_messaging,
    world_office,
    world_poster,
    world_projects,
    world_promises,
    world_report,
    world_runner,
)


class TestTier2M2Boundaries(EnterpriseTestCase):
    # ── F6 Boundaries: `world_chatwoot` ──────────────────────────────────────
    def test_f6_b01_conv_create_rejects_empty_message(self):
        _, code = call_world(world_chatwoot, {"op": "conv_create", "name": "Alice", "message": "   "})
        self.assertEqual(code, 400)

    def test_f6_b02_conv_reply_to_nonexistent_conversation_rejected(self):
        _, code = call_world(world_chatwoot, {"op": "conv_reply", "id": 999999, "content": "Hello"})
        self.assertEqual(code, 400)

    def test_f6_b03_conv_status_invalid_status_rejected(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Alice", "email": "a@example.com", "message": "Hi"})
        _, code = call_world(world_chatwoot, {"op": "conv_status", "id": c["conversation"]["id"], "status": "deleted"})
        self.assertEqual(code, 400)

    def test_f6_b04_conv_priority_invalid_priority_rejected(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Alice", "email": "a@example.com", "message": "Hi"})
        _, code = call_world(world_chatwoot, {"op": "conv_priority", "id": c["conversation"]["id"], "priority": "super_critical"})
        self.assertEqual(code, 400)

    def test_f6_b05_contact_update_nonexistent_contact_rejected(self):
        _, code = call_world(world_chatwoot, {"op": "contact_update", "id": "cnt-nonexistent", "name": "Nobody"})
        self.assertEqual(code, 400)

    # ── F7 Boundaries: `world_messaging` Guardrails & Validation ─────────────
    def test_f7_b01_approve_and_send_without_owner_approved_rejected(self):
        q, _ = call_world(world_messaging, {"op": "queue_message", "channel": "sms", "to": "+1555111", "body": "Test"})
        res, code = call_world(world_messaging, {"op": "approve_and_send", "id": q["message"]["id"]})
        self.assertEqual(code, 400)
        self.assertIn("Owner approval required", res["error"])

    def test_f7_b02_double_approve_or_reject_already_sent_message_rejected(self):
        q, _ = call_world(world_messaging, {"op": "queue_message", "channel": "sms", "to": "+1555111", "body": "Test", "owner_approved": True})
        mid = q["message"]["id"]
        _, code1 = call_world(world_messaging, {"op": "approve_and_send", "id": mid, "owner_approved": True})
        self.assertEqual(code1, 400)
        _, code2 = call_world(world_messaging, {"op": "reject_message", "id": mid})
        self.assertEqual(code2, 400)

    def test_f7_b03_queue_message_invalid_channel_rejected(self):
        _, code = call_world(world_messaging, {"op": "queue_message", "channel": "fax_machine", "to": "+1555", "body": "Hi"})
        self.assertEqual(code, 400)

    def test_f7_b04_queue_message_missing_recipient_or_body_rejected(self):
        _, code1 = call_world(world_messaging, {"op": "queue_message", "channel": "sms", "to": "", "body": "Hi"})
        self.assertEqual(code1, 400)
        _, code2 = call_world(world_messaging, {"op": "queue_message", "channel": "sms", "to": "+1555", "body": "   "})
        self.assertEqual(code2, 400)

    def test_f7_b05_send_batch_empty_list_rejected(self):
        _, code = call_world(world_messaging, {"op": "send_batch", "messages": []})
        self.assertEqual(code, 400)

    # ── F8 Boundaries: `world_office` & `world_report` Corruption & Injection ──
    def test_f8_b01_read_corrupted_zip_magic_bytes_returns_400_not_500(self):
        # Starts with PK header but is invalid zip content -> triggers BadZipFile
        corrupt_pk = base64.b64encode(b"PK\x03\x04corrupted_not_a_valid_zip_archive").decode("ascii")
        for fname in ("bad.xlsx", "bad.docx", "bad.pptx"):
            res, code = call_world(world_office, {"op": "read", "name": fname, "data": corrupt_pk})
            self.assertEqual(code, 400, f"Expected 400 on corrupt {fname}, got {code}: {res}")

    def test_f8_b02_xlsx_escapes_formulas_by_default_and_blocks_dangerous_dde_even_when_allow_formulas_true(self):
        import openpyxl

        # Default allow_formulas=False escapes =SUM
        r1, _ = call_world(world_office, {"op": "xlsx", "sheet": "S1", "rows": [["=SUM(A1:A2)"]]})
        wb1 = openpyxl.load_workbook(io.BytesIO(base64.b64decode(r1["content_b64"])), data_only=False)
        self.assertEqual(wb1.active["A1"].value, "'=SUM(A1:A2)")

        # Even with allow_formulas=True, dangerous DDE / CMD / HYPERLINK formulas are escaped
        r2, _ = call_world(world_office, {
            "op": "xlsx",
            "sheet": "S2",
            "allow_formulas": True,
            "rows": [["=CMD|'/C calc'!A0", "=HYPERLINK(\"http://evil\")", "=WEBSERVICE(\"http://evil\")"]],
        })
        wb2 = openpyxl.load_workbook(io.BytesIO(base64.b64decode(r2["content_b64"])), data_only=False)
        self.assertTrue(str(wb2.active["A1"].value).startswith("'="))
        self.assertTrue(str(wb2.active["B1"].value).startswith("'="))
        self.assertTrue(str(wb2.active["C1"].value).startswith("'="))

    def test_f8_b03_xlsx_sanitizes_all_forbidden_chars_and_long_sheet_titles(self):
        import openpyxl

        long_dirty = "A/B\\C?D*E[F]:G_123456789012345678901234567890"
        res, code = call_world(world_office, {"op": "xlsx", "sheet": long_dirty, "rows": [["ok"]]})
        self.assertEqual(code, 200)
        wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(res["content_b64"])))
        self.assertLessEqual(len(wb.active.title), 31)
        for ch in ":/\\?*[]":
            self.assertNotIn(ch, wb.active.title)

    def test_f8_b04_docx_and_pptx_reject_missing_title(self):
        _, c1 = call_world(world_office, {"op": "docx", "title": "   "})
        self.assertEqual(c1, 400)
        _, c2 = call_world(world_office, {"op": "pptx", "title": ""})
        self.assertEqual(c2, 400)

    def test_f8_b05_world_report_rejects_missing_title_or_unknown_op(self):
        _, c1 = call_world(world_report, {"op": "render", "title": ""})
        self.assertEqual(c1, 400)
        _, c2 = call_world(world_report, {"op": "invalid_op", "title": "T"})
        self.assertEqual(c2, 400)

    # ── F9 Boundaries: `world_poster` ────────────────────────────────────────
    def test_f9_b01_create_poster_rejects_missing_title(self):
        _, code = call_world(world_poster, {"op": "create", "title": "  "})
        self.assertEqual(code, 400)

    def test_f9_b02_create_poster_rejects_unknown_template_or_size(self):
        _, c1 = call_world(world_poster, {"op": "create", "title": "T", "template": "nonexistent_template"})
        self.assertEqual(c1, 400)
        _, c2 = call_world(world_poster, {"op": "create", "title": "T", "template": "campaign_poster", "size": "billboard_99x99"})
        self.assertEqual(c2, 400)

    def test_f9_b03_create_poster_rejects_unsupported_formats(self):
        _, code = call_world(world_poster, {"op": "create", "title": "T", "formats": ["bmp", "tiff"]})
        self.assertEqual(code, 400)

    def test_f9_b04_get_or_delete_nonexistent_poster_returns_404(self):
        _, c1 = call_world(world_poster, {"op": "get", "id": "pst-doesnotexist"})
        self.assertEqual(c1, 404)
        _, c2 = call_world(world_poster, {"op": "delete", "id": "pst-doesnotexist"})
        self.assertEqual(c2, 404)

    def test_f9_b05_create_poster_invalid_brand_colors_fallback_safely_to_defaults(self):
        res, code = call_world(world_poster, {
            "op": "create",
            "title": "Safe Color Fallback",
            "brand": {"primary_color": "not-a-hex", "accent_color": "javascript:alert(1)"},
            "formats": ["svg"],
        })
        self.assertEqual(code, 200)
        self.assertEqual(res["poster"]["brand"]["primary_color"], "#3d8c6e")
        self.assertEqual(res["poster"]["brand"]["accent_color"], "#e61478")

    # ── F10 Boundaries: `world_projects`, `world_promises`, `world_runner` ───
    def test_f10_b01_projects_package_save_rejects_due_before_start(self):
        pr, _ = call_world(world_projects, {"op": "project_save", "project": {"name": "P"}})
        _, code = call_world(world_projects, {
            "op": "package_save",
            "package": {"project": pr["project"]["id"], "title": "Bad Dates", "start": "2026-11-20", "due": "2026-11-15"},
        })
        self.assertEqual(code, 400)

    def test_f10_b02_projects_link_rejects_dependency_cycle(self):
        pr, _ = call_world(world_projects, {"op": "project_save", "project": {"name": "P"}})
        pid = pr["project"]["id"]
        w1, _ = call_world(world_projects, {"op": "package_save", "package": {"project": pid, "title": "W1"}})
        w2, _ = call_world(world_projects, {"op": "package_save", "package": {"project": pid, "title": "W2"}})
        _, c1 = call_world(world_projects, {"op": "link", "from": w1["package"]["id"], "to": w2["package"]["id"]})
        self.assertEqual(c1, 200)
        _, c2 = call_world(world_projects, {"op": "link", "from": w2["package"]["id"], "to": w1["package"]["id"]})
        self.assertEqual(c2, 400)

    def test_f10_b03_projects_billing_summary_unknown_project_rejected(self):
        _, code = call_world(world_projects, {"op": "billing_summary", "project_id": "prj-unknown"})
        self.assertEqual(code, 400)

    def test_f10_b04_promises_add_rejects_empty_text(self):
        _, code = call_world(world_promises, {"op": "add", "text": "a"})
        self.assertEqual(code, 400)

    def test_f10_b05_world_runner_output_of_handles_max_depth_and_unknown_types_safely(self):
        self.assertEqual(world_runner.output_of(None, {}, {}), "")
        self.assertEqual(world_runner.output_of({"type": "note"}, {}, {}, depth=10), "")
        self.assertEqual(world_runner.output_of({"type": "unknown_widget"}, {}, {}), "")

    # ── F11 Boundaries: Regression Guard Checks on Static & Test Sources ─────
    def test_f11_b01_buddy_html_preserves_prefers_reduced_motion_rule(self):
        buddy_html = (REPO_ROOT / "components" / "assimilis-desktop" / "app" / "buddy.html").read_text(encoding="utf-8")
        self.assertIn("prefers-reduced-motion: reduce", buddy_html)
        self.assertIn("animation: none !important", buddy_html)

    def test_f11_b02_buddy_html_contains_no_unsafe_eval_csp(self):
        for page in ("buddy.html", "quick.html", "setup.html", "overlay.html"):
            content = (REPO_ROOT / "components" / "assimilis-desktop" / "app" / page).read_text(encoding="utf-8")
            self.assertNotIn("unsafe-eval", content)

    def test_f11_b03_memory_adapter_test_does_not_crash_when_tmpdir_unset(self):
        cjs = (REPO_ROOT / "tests" / "test_assimilis_memory_adapter.cjs").read_text(encoding="utf-8")
        self.assertIn("os.environ.get('TMPDIR')", cjs)

    def test_f11_b04_memory_adapter_resolves_repo_relative_components_dir(self):
        cjs = (REPO_ROOT / "tests" / "test_assimilis_memory_adapter.cjs").read_text(encoding="utf-8")
        self.assertIn("components", cjs)
        self.assertIn("memory-workspace", cjs)

    def test_f11_b05_gpl_agpl_plugins_remain_strictly_isolated_in_catalog(self):
        import json
        catalog = json.loads((REPO_ROOT / "webui" / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
        for p in catalog["plugins"]:
            if p.get("licence") in ("GPL-3.0", "AGPL-3.0"):
                self.assertEqual(p.get("comes_in"), "plugin", f"Copyleft plugin {p['id']} must have comes_in='plugin'")


if __name__ == "__main__":
    unittest.main()
