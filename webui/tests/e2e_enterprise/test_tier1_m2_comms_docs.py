"""Tier 1 Feature Coverage E2E Tests for M2 (F6-F11: Chatwoot, Messaging, Office, Report, Poster, Projects, Runner, HEAD Regressions).

Minimum 30 tests (>= 5 per F6, F7, F8, F9, F10, F11).
"""
from __future__ import annotations

import base64
import io
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from PIL import Image

from webui.tests.e2e_enterprise.harness import REPO_ROOT, EnterpriseTestCase, call_world, extract_pdf_text
from api import (
    main_object,
    world_booking,
    world_chatwoot,
    world_erp,
    world_hrms,
    world_memory,
    world_messaging,
    world_office,
    world_poster,
    world_projects,
    world_promises,
    world_report,
    world_runner,
)


class TestTier1M2CommsDocs(EnterpriseTestCase):
    # ── F6: Customer Service Helpdesk & Contact Deduplication (`world_chatwoot`) ──
    def test_f6_01_conv_create_matches_email_and_phone_without_colliding_generic_name(self):
        c1, code1 = call_world(world_chatwoot, {"op": "conv_create", "name": "New Customer", "email": "a@example.com", "phone": "+15550001111", "message": "Hello A"})
        c2, code2 = call_world(world_chatwoot, {"op": "conv_create", "name": "New Customer", "email": "b@example.com", "phone": "+15550002222", "message": "Hello B"})
        self.assertEqual(code1, 200)
        self.assertEqual(code2, 200)
        self.assertNotEqual(c1["conversation"]["contact_id"], c2["conversation"]["contact_id"])

    def test_f6_02_conv_create_reuses_contact_on_matching_phone(self):
        c1, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "John", "phone": "+1 (555) 333-4444", "message": "First"})
        c2, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "New Customer", "phone": "+15553334444", "message": "Second"})
        self.assertEqual(c1["conversation"]["contact_id"], c2["conversation"]["contact_id"])

    def test_f6_03_widget_snippet_uses_mapped_sdk_route(self):
        res, code = call_world(world_chatwoot, {"op": "widget_snippet", "base_url": "https://assimilis.example"})
        self.assertEqual(code, 200)
        self.assertIn("/api/world/chatwoot/sdk.js", res["snippet"])

    def test_f6_04_ai_draft_and_ai_summarize(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Sarah", "email": "sarah@example.com", "message": "Can I get a VAT invoice receipt?"})
        cid = c["conversation"]["id"]
        dr, dcode = call_world(world_chatwoot, {"op": "ai_draft", "id": cid})
        sm, scode = call_world(world_chatwoot, {"op": "ai_summarize", "id": cid})
        self.assertEqual(dcode, 200)
        self.assertEqual(scode, 200)
        self.assertIn("Sarah", dr["draft"])
        self.assertIn("Sarah", sm["summary"])

    def test_f6_05_conv_reply_with_dispatch_channel_bridges_to_world_messaging(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Leo", "phone": "+15557778888", "message": "Status check?"})
        cid = c["conversation"]["id"]
        rep, code = call_world(world_chatwoot, {
            "op": "conv_reply",
            "id": cid,
            "content": "Hi {name}, your order has shipped!",
            "dispatch_channel": "sms",
            "owner_approved": True,
        })
        self.assertEqual(code, 200)
        self.assertIn("dispatched_message", rep)
        self.assertEqual(rep["dispatched_message"]["status"], "sent")

    # ── F7: Unified Client Texting & Messaging Engine (`world_messaging`) ────
    def test_f7_01_queue_message_stages_pending_approval_by_default(self):
        res, code = call_world(world_messaging, {
            "op": "queue_message",
            "channel": "sms",
            "to": "+15551234567",
            "customer_name": "Nina",
            "body": "Hello {customer_name}, your quote is ready.",
        })
        self.assertEqual(code, 200)
        self.assertTrue(res["requires_owner_approval"])
        self.assertEqual(res["message"]["status"], "pending_approval")
        self.assertIn("Hello Nina", res["message"]["body"])

    def test_f7_02_approve_and_send_dispatches_and_writes_receipt(self):
        q, _ = call_world(world_messaging, {"op": "queue_message", "channel": "whatsapp", "to": "+15559876543", "body": "Payment link"})
        mid = q["message"]["id"]
        sent, code = call_world(world_messaging, {"op": "approve_and_send", "id": mid, "owner_approved": True})
        self.assertEqual(code, 200)
        self.assertEqual(sent["message"]["status"], "sent")
        self.assertTrue(bool(sent["receipt"]["delivery_id"]))

    def test_f7_03_reject_message_updates_status_and_audit_log(self):
        q, _ = call_world(world_messaging, {"op": "queue_message", "channel": "email", "to": "client@example.com", "body": "Draft email"})
        rej, code = call_world(world_messaging, {"op": "reject_message", "id": q["message"]["id"], "reason": "Wrong pricing"})
        self.assertEqual(code, 200)
        self.assertEqual(rej["message"]["status"], "rejected")
        self.assertEqual(rej["message"]["rejection_reason"], "Wrong pricing")

    def test_f7_04_send_batch_and_list_messages_filter(self):
        batch, code = call_world(world_messaging, {
            "op": "send_batch",
            "owner_approved": True,
            "messages": [
                {"channel": "sms", "to": "+1555001", "customer_name": "C1", "body": "Hi {name}"},
                {"channel": "whatsapp", "to": "+1555002", "customer_name": "C2", "body": "Hi {name}"},
            ],
        })
        self.assertEqual(code, 200)
        self.assertEqual(batch["count"], 2)
        lst, lcode = call_world(world_messaging, {"op": "list_messages", "channel": "whatsapp", "status": "sent"})
        self.assertEqual(lcode, 200)
        self.assertEqual(lst["count"], 1)

    def test_f7_05_delivery_report_and_chatwoot_threading(self):
        c, _ = call_world(world_chatwoot, {"op": "conv_create", "name": "Dana", "phone": "+15554445555", "message": "Ping"})
        cid = c["conversation"]["id"]
        call_world(world_messaging, {
            "op": "queue_message",
            "channel": "sms",
            "to": "+15554445555",
            "body": "Pong from SMS",
            "conversation_id": cid,
            "owner_approved": True,
        })
        rep, code = call_world(world_messaging, {"op": "delivery_report"})
        self.assertEqual(code, 200)
        self.assertEqual(rep["delivered_count"], 1)
        conv_get, _ = call_world(world_chatwoot, {"op": "conv_get", "id": cid})
        msgs = conv_get["conversation"]["messages"]
        self.assertTrue(any("Pong from SMS" in m.get("content", "") for m in msgs))

    # ── F8: Office Documents (`.xlsx`, `.docx`, `.pptx`) & Branded PDF Reports ──
    def test_f8_01_xlsx_sanitizes_sheet_title_and_supports_allow_formulas(self):
        res, code = call_world(world_office, {
            "op": "xlsx",
            "sheet": "Revenue / Q4: [2026]*?\\",
            "allow_formulas": True,
            "rows": [["Item", "Amount"], ["A", 100], ["B", 200], ["Total", "=SUM(B2:B3)"]],
        })
        self.assertEqual(code, 200)
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(res["content_b64"])), data_only=False)
        ws = wb.active
        self.assertLessEqual(len(ws.title), 31)
        self.assertEqual(ws["B4"].value, "=SUM(B2:B3)")

    def test_f8_02_docx_generates_valid_word_document_with_tables(self):
        res, code = call_world(world_office, {
            "op": "docx",
            "title": "Enterprise Proposal",
            "subtitle": "Prepared for Acme",
            "sections": [
                {
                    "heading": "Executive Summary",
                    "body": "Proposal overview text.",
                    "bullets": ["Point 1", "Point 2"],
                    "table": {"headers": ["Phase", "Fee"], "rows": [["Phase 1", "$5,000"], ["Phase 2", "$10,000"]]},
                }
            ],
        })
        self.assertEqual(code, 200)
        import docx
        d = docx.Document(io.BytesIO(base64.b64decode(res["content_b64"])))
        self.assertTrue(any("Enterprise Proposal" in p.text for p in d.paragraphs))
        self.assertEqual(len(d.tables), 1)
        self.assertEqual(len(d.tables[0].rows), 3)

    def test_f8_03_pptx_generates_and_reads_valid_openxml_presentation(self):
        res, code = call_world(world_office, {
            "op": "pptx",
            "title": "Q4 Board Deck",
            "subtitle": "Financial Highlights",
            "slides": [
                {"title": "Revenue Growth", "kpis": [{"label": "ARR", "value": "$2.4M"}], "bullets": ["Up 40% YoY"]},
            ],
        })
        self.assertEqual(code, 200)
        self.assertGreaterEqual(res["slide_count"], 2)
        read_res, rcode = call_world(world_office, {"op": "read", "name": "deck.pptx", "data": res["content_b64"]})
        self.assertEqual(rcode, 200)
        self.assertEqual(read_res["kind"], "powerpoint")
        self.assertIn("Revenue Growth", read_res["text"])

    def test_f8_04_read_xlsx_and_docx_roundtrip(self):
        x_res, _ = call_world(world_office, {"op": "xlsx", "sheet": "Data", "rows": [["Col1", "Col2"], ["Val1", "Val2"]]})
        xr, x_code = call_world(world_office, {"op": "read", "name": "data.xlsx", "data": x_res["content_b64"]})
        self.assertEqual(x_code, 200)
        self.assertEqual(xr["sheets"][0]["rows"][1], ["Val1", "Val2"])

        d_res, _ = call_world(world_office, {"op": "docx", "title": "Memo", "sections": [{"heading": "H1", "body": "Hello World"}]})
        dr, d_code = call_world(world_office, {"op": "read", "name": "memo.docx", "data": d_res["content_b64"]})
        self.assertEqual(d_code, 200)
        self.assertIn("Hello World", dr["text"])

    def test_f8_05_world_report_renders_valid_pdf_with_kpis_and_sections(self):
        res, code = call_world(world_report, {
            "op": "render",
            "title": "Monthly Operations Report",
            "org": "Apex Corp",
            "summary": "All systems operational.",
            "kpis": [{"label": "Revenue", "value": "$50,000"}],
            "sections": [{"heading": "Highlights", "points": ["Zero downtime"]}],
            "actions": ["Scale cluster"],
        })
        self.assertEqual(code, 200)
        pdf_bytes = base64.b64decode(res["content_b64"])
        self.assertTrue(pdf_bytes.startswith(b"%PDF-1.4"))
        txt = extract_pdf_text(pdf_bytes)
        self.assertIn("Monthly Operations Report", txt)

    # ── F9: Programmatic Design & Poster Composer (`world_poster`) ───────────
    def test_f9_01_list_poster_templates_and_sizes(self):
        res, code = call_world(world_poster, {"op": "templates"})
        self.assertEqual(code, 200)
        tpl_ids = {t["id"] for t in res["templates"]}
        self.assertEqual(tpl_ids, {"campaign_poster", "product_flyer", "social_card", "event_poster", "executive_infographic"})

    def test_f9_02_create_campaign_poster_generates_valid_svg_png_pdf(self):
        res, code = call_world(world_poster, {
            "op": "create",
            "title": "Grand Opening 2026",
            "subtitle": "Downtown Flagship",
            "headline": "50% Off Launch Week",
            "body": "Join us for live demos and enterprise workshops.",
            "cta": "RSVP Today",
            "template": "campaign_poster",
            "size": "a3",
            "brand": {"name": "Assimilis", "primary_color": "#3d8c6e", "accent_color": "#e61478"},
            "badges": ["VIP Access"],
            "metrics": [{"label": "Speakers", "value": "12"}],
            "formats": ["svg", "png", "pdf"],
        })
        self.assertEqual(code, 200)
        arts = res["artifacts"]
        # Validate SVG XML
        svg_root = ET.fromstring(arts["svg"]["content"])
        self.assertTrue(svg_root.tag.endswith("svg"))
        # Validate PNG via Pillow
        im = Image.open(io.BytesIO(base64.b64decode(arts["png"]["content_b64"])))
        self.assertEqual(im.format, "PNG")
        self.assertEqual(im.size, (1200, 1697))
        # Validate PDF
        pdf_bytes = base64.b64decode(arts["pdf"]["content_b64"])
        self.assertTrue(pdf_bytes.startswith(b"%PDF-1.4"))
        self.assertIn("Grand Opening 2026", extract_pdf_text(pdf_bytes))

    def test_f9_03_get_and_list_created_posters(self):
        c, _ = call_world(world_poster, {"op": "create", "title": "Flyer 1", "template": "product_flyer", "size": "letter"})
        pid = c["poster"]["id"]
        got, gcode = call_world(world_poster, {"op": "get", "id": pid})
        self.assertEqual(gcode, 200)
        self.assertEqual(got["poster"]["title"], "Flyer 1")
        lst, lcode = call_world(world_poster, {"op": "list"})
        self.assertEqual(lcode, 200)
        self.assertEqual(lst["count"], 1)

    def test_f9_04_delete_poster(self):
        c, _ = call_world(world_poster, {"op": "create", "title": "Temp Card", "template": "social_card"})
        pid = c["poster"]["id"]
        dres, dcode = call_world(world_poster, {"op": "delete", "id": pid})
        self.assertEqual(dcode, 200)
        self.assertEqual(dres["state"]["count"], 0)

    def test_f9_05_poster_at_root_tenant_isolation(self):
        call_world(world_poster, {"op": "create", "title": "Tenant A Poster"})
        with world_poster.at_root(self.root / "poster_b"):
            lst_b, _ = call_world(world_poster, {"op": "list"})
            self.assertEqual(lst_b["count"], 0)
        lst_a, _ = call_world(world_poster, {"op": "list"})
        self.assertEqual(lst_a["count"], 1)

    # ── F10: Projects, Bookings, Promises, Main Object & Automation Runner ──
    def test_f10_01_projects_package_save_honors_due_date(self):
        pr, _ = call_world(world_projects, {"op": "project_save", "project": {"name": "Alpha", "budget": 100, "rate": 200.0}})
        pid = pr["project"]["id"]
        wp, code = call_world(world_projects, {
            "op": "package_save",
            "package": {"project": pid, "title": "Design Spec", "start": "2026-11-16", "due": "2026-11-19"},
        })
        self.assertEqual(code, 200)
        self.assertEqual(wp["package"]["due"], "2026-11-19")
        self.assertEqual(wp["package"]["duration"], 4)

    def test_f10_02_projects_billing_summary_computes_billable_hours_and_amount(self):
        pr, _ = call_world(world_projects, {"op": "project_save", "project": {"name": "Client Build", "budget": 50, "rate": 150.0}})
        pid = pr["project"]["id"]
        wp, _ = call_world(world_projects, {"op": "package_save", "package": {"project": pid, "title": "API Dev", "start": "2026-11-16", "duration": 3}})
        call_world(world_projects, {"op": "time_log", "time": {"package": wp["package"]["id"], "hours": 6.5}})
        bsum, code = call_world(world_projects, {"op": "billing_summary", "project_id": pid})
        self.assertEqual(code, 200)
        self.assertEqual(bsum["total_hours"], 6.5)
        self.assertEqual(bsum["total_billable"], 975.0)

    def test_f10_03_promises_add_accepts_due_alias(self):
        res, code = call_world(world_promises, {"op": "add", "text": "Send contract to client", "due": "tomorrow at 9am"})
        self.assertEqual(code, 200)
        self.assertIsNotNone(res["promise"]["due"])
        self.assertGreater(res["promise"]["due"], 0)

    def test_f10_04_main_object_skips_meta_json_files(self):
        call_world(world_memory, {"op": "add", "store": "notes_store", "text": "First memory entry"})
        # Write a synthetic .meta.json sidecar in world_memory root
        mem_dir = world_memory._root()
        (mem_dir / "notes_store.meta.json").write_text('{"owner": "test"}', encoding="utf-8")
        snap = main_object.snapshot([], job_runs=lambda: {})
        self.assertEqual(snap["account"]["memory_stores"], 1)
        self.assertEqual(snap["account"]["memory_total"], 1)

    def test_f10_05_world_runner_output_of_reads_all_enterprise_domains(self):
        call_world(world_erp, {"op": "customer_save", "name": "C1"})
        call_world(world_hrms, {"op": "employee_save", "name": "E1"})
        call_world(world_chatwoot, {"op": "conv_create", "name": "U1", "email": "u1@example.com", "message": "Hi"})
        call_world(world_projects, {"op": "project_save", "project": {"name": "P1"}})
        call_world(world_poster, {"op": "create", "title": "Post1"})
        call_world(world_messaging, {"op": "queue_message", "channel": "sms", "to": "+1555", "body": "Hi"})
        for dom in ("erp", "hrms", "chatwoot", "superset", "projects", "poster", "messaging"):
            out_txt = world_runner.output_of({"type": "plugin", "plugin": dom}, {}, {})
            self.assertTrue(bool(out_txt.strip()), f"Expected non-empty runner output for {dom}")

    # ── F11: HEAD Test Regressions & Portability Fixes ───────────────────────
    def test_f11_01_desktop_talk_test_passes(self):
        proc = subprocess.run(
            ["node", "--test", str(REPO_ROOT / "components" / "assimilis-desktop" / "test" / "talk.test.js")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_f11_02_root_memory_adapter_test_passes_outside_vps(self):
        proc = subprocess.run(
            ["node", "--test", str(REPO_ROOT / "tests" / "test_assimilis_memory_adapter.cjs")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_f11_03_jarvis_frontend_node_test_passes(self):
        proc = subprocess.run(
            ["node", "--test", str(REPO_ROOT / "webui" / "tests" / "test_jarvis_frontend.test.js")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_f11_04_owner_gate_node_test_passes(self):
        proc = subprocess.run(
            ["node", "--test", str(REPO_ROOT / "webui" / "tests" / "test_owner_gate.mjs")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_f11_05_design_tokens_build_check_passes(self):
        proc = subprocess.run(
            ["node", str(REPO_ROOT / "design" / "build_tokens.mjs"), "--check"],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()
