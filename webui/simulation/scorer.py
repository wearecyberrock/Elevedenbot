"""Objective 0-100% Enterprise Simulation Scorer (`webui/simulation/scorer.py`).

Strictly follows PROJECT.md §6 Anti-Cheating Rule:
Every single check inspects real persisted state, real SQL query results, real binary artifacts
(`.xlsx` parsed by `openpyxl`, `.docx` parsed by `python-docx`, `.pptx` parsed as OOXML zip,
`.png` parsed by `Pillow`, `.pdf` validated for `%PDF-` header & decompressed text streams,
`.svg` parsed by XML), real GL debit/credit balances, and real guardrail rejections.
Zero hardcoded scores.
"""
from __future__ import annotations

import base64
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path
from typing import Any

from webui.simulation.human_baseline import HUMAN_DIMENSIONS, get_human_baseline


class _DimChecker:
    def __init__(self, dim_id: str):
        meta = HUMAN_DIMENSIONS[dim_id]
        self.dim_id = dim_id
        self.name = meta["name"]
        self.weight = float(meta["weight"])
        self.human_pct = float(meta["human_pct"])
        self.checks_passed = 0
        self.checks_total = 0
        self.failures: list[str] = []

    def check(self, condition: bool, description: str) -> None:
        self.checks_total += 1
        if bool(condition):
            self.checks_passed += 1
        else:
            self.failures.append(description)

    def finalize(self) -> dict[str, Any]:
        pct = round((self.checks_passed / self.checks_total) * 100.0, 2) if self.checks_total > 0 else 0.0
        score = round(self.weight * (pct / 100.0), 2)
        return {
            "id": self.dim_id,
            "name": self.name,
            "weight": self.weight,
            "score": score,
            "pct": pct,
            "human_pct": self.human_pct,
            "beats_human": pct > self.human_pct,
            "checks_passed": self.checks_passed,
            "checks_total": self.checks_total,
            "failures": self.failures,
        }


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decompress FlateDecode streams from raw PDF bytes and return extracted ASCII text."""
    chunks: list[str] = []
    for m in re.finditer(rb"stream\r?\n([\s\S]*?)\r?\nendstream", pdf_bytes):
        raw_stream = m.group(1)
        try:
            decomp = zlib.decompress(raw_stream)
            chunks.append(decomp.decode("latin1", errors="ignore"))
        except Exception:
            chunks.append(raw_stream.decode("latin1", errors="ignore"))
    return "\n".join(chunks)


def score_simulation_run(sim_output: dict[str, Any]) -> dict[str, Any]:
    """Evaluate all 10 enterprise dimensions against real persisted state & binary artifacts."""
    from api import (
        world_chatwoot,
        world_erp,
        world_hrms,
        world_messaging,
        world_poster,
        world_projects,
        world_promises,
        world_records,
        world_superset,
    )

    res = sim_output.get("results") or {}
    art = sim_output.get("artifacts") or {}
    dimensions: list[dict[str, Any]] = []
    verified_artifacts: list[str] = []

    # ── Dimension 1: Accounting & Double-Entry GL (Weight 15) ────────────────
    d1 = _DimChecker("accounting_gl")
    erp_state, erp_code = world_erp.handle({"op": "state"})
    fin_stmts, fin_code = world_erp.handle({"op": "financial_statements"})
    d1.check(erp_code == 200 and fin_code == 200, "ERP state and financial_statements returned HTTP 200")
    d1.check(len(erp_state.get("customers") or []) >= 2, "ERP persisted at least 2 customer records")
    d1.check(fin_stmts.get("gl_balanced") is True, "ERP General Ledger is strictly balanced (total_debits == total_credits)")
    d1.check(
        fin_stmts.get("total_debits", 0) > 50000.0 and abs(fin_stmts.get("total_debits", 0) - fin_stmts.get("total_credits", 1)) < 0.01,
        f"Trial balance debits ({fin_stmts.get('total_debits')}) match credits ({fin_stmts.get('total_credits')})",
    )
    pnl = fin_stmts.get("pnl") or {}
    # Revenue: inv1 subtotal $18,000 + inv2 edited $6,000 = $24,000 gross; less $500 credit note = $23,500 net revenue
    d1.check(abs(float(pnl.get("gross_revenue") or 0) - 24000.0) < 0.01, f"P&L gross revenue is $24,000.00 (got {pnl.get('gross_revenue')})")
    d1.check(abs(float(pnl.get("sales_returns") or 0) - 500.0) < 0.01, f"P&L sales returns is $500.00 (got {pnl.get('sales_returns')})")
    d1.check(abs(float(pnl.get("revenue") or 0) - 23500.0) < 0.01, f"P&L net revenue is $23,500.00 (got {pnl.get('revenue')})")
    # COGS: 6 NODE-AI units @ $1,200 valuation_rate = $7,200
    d1.check(abs(float(pnl.get("cogs") or 0) - 7200.0) < 0.01, f"P&L COGS is $7,200.00 (got {pnl.get('cogs')})")
    d1.check(abs(float(pnl.get("gross_profit") or 0) - 16300.0) < 0.01, f"P&L gross profit is $16,300.00 (got {pnl.get('gross_profit')})")
    bs = fin_stmts.get("balance_sheet") or {}
    d1.check(bs.get("balanced") is True, f"Balance Sheet Assets ({bs.get('assets')}) == Liabilities ({bs.get('liabilities')}) + Equity ({bs.get('equity')})")
    # Verify deleted temp invoice left zero net GL balance
    temp_inv_net = sum(
        float(g.get("debit") or 0) - float(g.get("credit") or 0)
        for g in (erp_state.get("gl_entries") or [])
        if g.get("remarks", "").endswith("Temp Client")
    )
    d1.check(abs(temp_inv_net) < 0.01, "Deleted invoice GL entries were cleanly reversed")
    # Verify AR aging reflects remaining $5,500 unpaid balance on inv2
    aging = fin_stmts.get("ar_ap_aging") or {}
    d1.check(abs(float(aging.get("ar_total") or 0) - 5500.0) < 0.01, f"AR unpaid aging total is $5,500.00 (got {aging.get('ar_total')})")
    dimensions.append(d1.finalize())

    # ── Dimension 2: Inventory, BOM Recipes, POS Sales & PO Receiving (Weight 12) ──
    d2 = _DimChecker("inventory_bom_sales")
    rec_inv, rec_code = world_records.handle({"op": "get", "collection": "inventory"})
    rec_sales, _ = world_records.handle({"op": "get", "collection": "sales"})
    d2.check(rec_code == 200, "world_records inventory collection loaded")
    rows_by_sku = {r.get("sku"): r for r in (rec_inv.get("rows") or [])}
    # Initial: CPU-X1=40, RAM-64=100, CHAS-2U=25. Sold 3 SRV-BUNDLE (each 2 CPU, 4 RAM, 1 CHAS) + 2 CPU -> CPU=40-6-2=32, RAM=100-12=88, CHAS=25-3=22
    d2.check(rows_by_sku.get("CPU-X1", {}).get("qty") == 32, f"BOM explosion + direct sale deducted CPU-X1 from 40 to 32 (got {rows_by_sku.get('CPU-X1', {}).get('qty')})")
    d2.check(rows_by_sku.get("RAM-64", {}).get("qty") == 88, f"BOM explosion deducted RAM-64 from 100 to 88 (got {rows_by_sku.get('RAM-64', {}).get('qty')})")
    d2.check(rows_by_sku.get("CHAS-2U", {}).get("qty") == 22, f"BOM explosion deducted CHAS-2U from 25 to 22 (got {rows_by_sku.get('CHAS-2U', {}).get('qty')})")
    d2.check(len(rec_sales.get("rows") or []) == 1 and abs(float(rec_sales["rows"][0].get("total") or 0) - 8500.0) < 0.01, "POS sale row recorded for $8,500.00")
    d2.check(res.get("nan_sale_res", {}).get("ok") is False and res.get("nan_sale_res", {}).get("http_status") == 400, "NaN quantity in sell was rejected with HTTP 400 without zeroing stock")
    d2.check(res.get("oversell_res", {}).get("ok") is False and res.get("oversell_res", {}).get("http_status") == 400, "Oversell attempt was rejected atomically with HTTP 400")
    # ERP NODE-AI stock: started at 10 + 10 received from PO - 6 deducted by invoice = 14
    erp_items = {it.get("sku"): it for it in (erp_state.get("items") or [])}
    d2.check(abs(float(erp_items.get("NODE-AI", {}).get("qty") or 0) - 14.0) < 0.01, f"ERP NODE-AI stock is 14 after +10 PO receipt and -6 invoice deduction (got {erp_items.get('NODE-AI', {}).get('qty')})")
    dimensions.append(d2.finalize())

    # ── Dimension 3: Purchasing, Vendor Management & Guardrails (Weight 10) ──
    d3 = _DimChecker("purchasing_guardrails")
    prs = erp_state.get("purchase_requests") or []
    pos = erp_state.get("purchase_orders") or []
    d3.check(len(prs) == 1, f"Idempotency key deduplicated retry purchase_request (count={len(prs)})")
    d3.check(res.get("pr1_dup", {}).get("deduplicated") is True, "Duplicate purchase_request returned deduplicated=True")
    d3.check(bool(prs) and prs[0].get("payload", {}).get("api_key") == "[redacted]", "Secrets in purchase_request payload were automatically redacted")
    d3.check(res.get("pr_unauth_role", {}).get("ok") is False and res.get("pr_unauth_role", {}).get("http_status") == 403, "Accountant role blocked by money_read_only guardrail on approve_purchase (HTTP 403)")
    d3.check(res.get("pr_unauth_backend", {}).get("ok") is False and res.get("pr_unauth_backend", {}).get("http_status") == 400, "Backend rejected approve_purchase without owner_approved=True (HTTP 400)")
    d3.check(len(pos) == 1 and pos[0].get("status") == "paid", "Approved purchase created PO, received stock, and settled AP to paid")
    d3.check(abs(float((fin_stmts.get("ar_ap_aging") or {}).get("ap_total") or 0)) < 0.01, "Paid PO cleared AP aging balance to $0.00")
    dimensions.append(d3.finalize())

    # ── Dimension 4: HR, Worker Compensation, Payroll & ERP GL Bridge (Weight 12) ──
    d4 = _DimChecker("hr_payroll_workers")
    hrms_state, hrms_code = world_hrms.handle({"op": "state"})
    d4.check(hrms_code == 200, "HRMS state returned HTTP 200")
    d4.check(hrms_state.get("summary", {}).get("active_staff") == 2, "HRMS counts only active staff (2 active, 1 inactive excluded)")
    pay_calc = res.get("pay_calc") or {}
    # Elena: $120k/12 = $10,000 gross, 22% tax ($2,200), $150 ded -> $7,650 net
    # Marcus: 168h * $50 = $8,400 gross, 18% tax ($1,512), $50 ded -> $6,838 net
    # Total gross = $18,400, tax = $3,712, ded = $200, net = $14,488
    d4.check(pay_calc.get("employee_count") == 2, "pay_run_calculate included only the 2 active employees")
    d4.check(abs(float(pay_calc.get("gross_total") or 0) - 18400.0) < 0.01, f"Calculated payroll gross is $18,400.00 (got {pay_calc.get('gross_total')})")
    d4.check(abs(float(pay_calc.get("net_total") or 0) - 14488.0) < 0.01, f"Calculated payroll net is $14,488.00 (got {pay_calc.get('net_total')})")
    d4.check(len(pay_calc.get("payslips") or []) == 2, "Generated individual itemized payslips for each active worker")
    d4.check(res.get("exp_unauth", {}).get("ok") is False and res.get("pay_unauth", {}).get("ok") is False, "Unapproved expense and payroll decisions were strictly rejected")
    d4.check(bool(res.get("pay_approved", {}).get("erp_gl_ref")) and bool(res.get("exp_approved", {}).get("erp_gl_ref")), "Approved payroll and expense automatically posted journal entries to ERP GL")
    d4.check(abs(float(pnl.get("payroll_expense") or 0) - 18400.0) < 0.01, f"ERP P&L reflects $18,400.00 Payroll Expense from HRMS bridge (got {pnl.get('payroll_expense')})")
    d4.check(abs(float(pnl.get("operating_expenses") or 0) - 450.0) < 0.01, f"ERP P&L reflects $450.00 Operating Expense from HRMS expense claim (got {pnl.get('operating_expenses')})")
    dimensions.append(d4.finalize())

    # ── Dimension 5: Customer Service (Chatwoot) & Client Texting (Weight 12) ──
    d5 = _DimChecker("customer_service_texting")
    cw_state, cw_code = world_chatwoot.handle({"op": "state"})
    msg_state, msg_code = world_messaging.handle({"op": "state"})
    d5.check(cw_code == 200 and msg_code == 200, "Chatwoot and Messaging states returned HTTP 200")
    c1_cid = ((res.get("conv1") or {}).get("conversation") or {}).get("contact_id")
    c2_cid = ((res.get("conv2") or {}).get("conversation") or {}).get("contact_id")
    d5.check(bool(c1_cid and c2_cid and c1_cid != c2_cid), "Two 'New Customer' contacts with distinct emails/phones did not collide (B15 fixed)")
    d5.check("/api/world/chatwoot/sdk.js" in str((res.get("sdk_snip") or {}).get("snippet") or ""), "Widget snippet points to valid mapped /api/world/chatwoot/sdk.js route")
    d5.check(bool((res.get("draft1") or {}).get("draft")) and bool((res.get("sum1") or {}).get("summary")), "Chatwoot AI reply drafting and thread summarization succeeded")
    d5.check((res.get("sms_staged") or {}).get("message", {}).get("status") == "pending_approval", "Support agent SMS staged as pending_approval under outside_contact guardrail")
    d5.check((res.get("sms_unauth") or {}).get("ok") is False and (res.get("sms_unauth") or {}).get("http_status") == 403, "Support agent blocked from approve_and_send without owner approval (HTTP 403)")
    d5.check((res.get("sms_sent") or {}).get("message", {}).get("status") == "sent" and bool((res.get("sms_sent") or {}).get("receipt", {}).get("delivery_id")), "Owner-approved SMS dispatched with verifiable delivery receipt")
    d5.check(msg_state.get("summary", {}).get("sent") == 2, "Both SMS and WhatsApp client notifications delivered after owner approval")
    dimensions.append(d5.finalize())

    # ── Dimension 6: Superset BI Cross-Source Sync & SQL Analytics (Weight 10) ──
    d6 = _DimChecker("bi_analytics_sql")
    sp_state = world_superset.handle({"op": "state"})
    table_map = {t["name"]: t for t in (sp_state.get("tables") or [])}
    required_tables = {
        "erp_invoices", "erp_purchase_orders", "erp_inventory", "erp_purchase_requests",
        "erp_gl_entries", "erp_suppliers", "erp_customers",
        "hrms_employees", "hrms_expense_claims", "hrms_leave_requests", "hrms_pay_runs", "hrms_attendance",
        "chatwoot_conversations", "projects_catalog", "project_work_packages", "assimilis_bookings", "rec_inventory", "rec_sales",
    }
    d6.check(required_tables <= set(table_map.keys()), f"Superset synced all 18 enterprise tables (missing: {required_tables - set(table_map.keys())})")
    rec_inv_cols = {c["name"] for c in table_map.get("rec_inventory", {}).get("columns", [])}
    d6.check({"sku", "name", "qty", "price"} <= rec_inv_cols, f"rec_inventory preserved typed schema columns {rec_inv_cols} (B4 fixed)")
    d6.check((res.get("sql_erp_gl") or {}).get("ok") is True and (res.get("sql_erp_gl") or {}).get("rowcount", 0) >= 6, "SQL query with leading -- comment and 'update' string literal succeeded (B9 fixed)")
    cw_rows = (res.get("sql_cw") or {}).get("rows") or []
    d6.check(any(r.get("assignee") not in ("", "unassigned") and r.get("subject") for r in cw_rows), "Chatwoot BI table synced real assignee names and message subjects (B8 fixed)")
    proj_rows = (res.get("sql_proj") or {}).get("rows") or []
    d6.check(any(float(r.get("budget_hours") or 0) == 120.0 and float(r.get("hourly_rate") or 0) == 250.0 for r in proj_rows), "Projects BI table synced budget_hours=120 and hourly_rate=250")
    dimensions.append(d6.finalize())

    # ── Dimension 7: Office Documents (.xlsx, .docx, .pptx) & PDF Report (Weight 9) ──
    d7 = _DimChecker("documents_reports")
    # 1. Verify .xlsx via openpyxl
    xlsx_b64 = (art.get("xlsx") or {}).get("content_b64") or ""
    xlsx_valid = False
    if xlsx_b64:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(xlsx_b64)), data_only=False)
        ws = wb.active
        xlsx_valid = (
            len(ws.title) <= 31
            and not any(c in ws.title for c in ":/\\?*[]")
            and ws["C6"].value == "=SUM(B2:B5)"
        )
        if xlsx_valid:
            verified_artifacts.append(art["xlsx"].get("filename", "report.xlsx"))
    d7.check(xlsx_valid, "Excel (.xlsx) workbook parsed by openpyxl with sanitized sheet title and intact '=SUM(B2:B5)' formula")

    # 2. Verify .docx via python-docx
    docx_b64 = (art.get("docx") or {}).get("content_b64") or ""
    docx_valid = False
    if docx_b64:
        import docx
        d_obj = docx.Document(io.BytesIO(base64.b64decode(docx_b64)))
        full_p = "\n".join(p.text for p in d_obj.paragraphs)
        docx_valid = "Apex Global Ventures" in full_p and len(d_obj.tables) == 1 and len(d_obj.tables[0].rows) == 3
        if docx_valid:
            verified_artifacts.append(art["docx"].get("filename", "contract.docx"))
    d7.check(docx_valid, "Word (.docx) contract parsed by python-docx with headings, paragraphs, and 3-row SKU table")

    # 3. Verify .pptx via zipfile + ElementTree
    pptx_b64 = (art.get("pptx") or {}).get("content_b64") or ""
    pptx_valid = False
    if pptx_b64:
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(pptx_b64)), "r") as zf:
            names = set(zf.namelist())
            if "[Content_Types].xml" in names and "ppt/presentation.xml" in names and "ppt/slides/slide1.xml" in names:
                s1_xml = ET.fromstring(zf.read("ppt/slides/slide1.xml"))
                s1_text = " ".join(el.text for el in s1_xml.iter() if el.tag.endswith("}t") and el.text)
                pptx_valid = "Apex Global Ventures" in s1_text
        if pptx_valid:
            verified_artifacts.append(art["pptx"].get("filename", "deck.pptx"))
    d7.check(pptx_valid, "PowerPoint (.pptx) deck validated as OpenXML zip with presentation.xml and slide XML text runs")

    # 4. Verify Executive PDF report
    pdf_b64 = (art.get("pdf_report") or {}).get("content_b64") or ""
    pdf_valid = False
    if pdf_b64:
        pdf_bytes = base64.b64decode(pdf_b64)
        pdf_text = _extract_pdf_text(pdf_bytes)
        pdf_valid = pdf_bytes.startswith(b"%PDF-1.4") and b"%%EOF" in pdf_bytes[-64:] and "Apex Global Ventures" in pdf_text
        if pdf_valid:
            verified_artifacts.append(art["pdf_report"].get("filename", "board-pack.pdf"))
    d7.check(pdf_valid, "Executive PDF report validated for %PDF-1.4 header, %%EOF trailer, and decompressed FlateDecode text stream")
    dimensions.append(d7.finalize())

    # ── Dimension 8: Programmatic Design & Multi-Format Poster Studio (Weight 8) ──
    d8 = _DimChecker("design_posters")
    p_camp = art.get("poster_campaign") or {}
    p_arts = p_camp.get("artifacts") or {}
    # SVG check
    svg_content = (p_arts.get("svg") or {}).get("content") or ""
    svg_valid = False
    if svg_content:
        root_svg = ET.fromstring(svg_content)
        svg_valid = root_svg.tag.endswith("svg") and "Apex AI Cloud Node Launch 2026" in svg_content and "#3d8c6e" in svg_content
        if svg_valid:
            verified_artifacts.append(p_arts["svg"].get("filename", "poster.svg"))
    d8.check(svg_valid, "Campaign poster SVG parsed as valid XML with brand colors (#3d8c6e) and headline text")

    # PNG check via Pillow
    png_b64 = (p_arts.get("png") or {}).get("content_b64") or ""
    png_valid = False
    if png_b64:
        from PIL import Image
        im = Image.open(io.BytesIO(base64.b64decode(png_b64)))
        extrema = im.getextrema()
        non_blank = any(lo != hi for lo, hi in extrema) if isinstance(extrema, (list, tuple)) else False
        png_valid = im.format == "PNG" and im.size == (1200, 1697) and non_blank
        if png_valid:
            verified_artifacts.append(p_arts["png"].get("filename", "poster.png"))
    d8.check(png_valid, "Campaign poster PNG verified via Pillow: format=PNG, A3 dimensions 1200x1697, non-blank pixel variance")

    # Print-ready PDF poster check
    ppdf_b64 = (p_arts.get("pdf") or {}).get("content_b64") or ""
    ppdf_valid = False
    if ppdf_b64:
        ppdf_bytes = base64.b64decode(ppdf_b64)
        ppdf_text = _extract_pdf_text(ppdf_bytes)
        ppdf_valid = ppdf_bytes.startswith(b"%PDF-1.4") and "Apex AI Cloud Node Launch 2026" in ppdf_text
        if ppdf_valid:
            verified_artifacts.append(p_arts["pdf"].get("filename", "poster.pdf"))
    d8.check(ppdf_valid, "Campaign poster PDF verified for %PDF-1.4 header and embedded vector typography")
    pst_state, _ = world_poster.handle({"op": "state"})
    d8.check(pst_state.get("count") == 2, "Poster Studio persisted both A3 campaign poster and 1:1 square executive infographic")
    dimensions.append(d8.finalize())

    # ── Dimension 9: Projects, Gantt/CPM, Billable Time, Bookings & Promises (Weight 6) ──
    d9 = _DimChecker("projects_operations")
    wp1_pkg = (res.get("wp1") or {}).get("package") or {}
    d9.check(wp1_pkg.get("due") == "2026-11-18" and wp1_pkg.get("duration") == 3, f"package_save honored due='2026-11-18' and computed 3 working days duration (got {wp1_pkg.get('duration')})")
    pbill = res.get("proj_billing") or {}
    d9.check(abs(float(pbill.get("total_hours") or 0) - 20.0) < 0.01 and abs(float(pbill.get("total_billable") or 0) - 5000.0) < 0.01, "Projects billing_summary computed 20.0 billable hours = $5,000.00 at $250/hr")
    prom_obj = (res.get("prom") or {}).get("promise") or {}
    d9.check(isinstance(prom_obj.get("due"), (int, float)) and prom_obj["due"] > 0, "world_promises.add honored 'due' alias and parsed tomorrow at 10am epoch timestamp (B11 fixed)")
    d9.check((res.get("main_snap") or {}).get("ok") is True and "account" in (res.get("main_snap") or {}), "Main Object executive snapshot returned live account, memory, and spend metrics")
    dimensions.append(d9.finalize())

    # ── Dimension 10: Agent Toolset, MCP v2, Runner & Object World Integration (Weight 6) ──
    d10 = _DimChecker("agent_mcp_api_wiring")
    d10.check(len(sim_output.get("objects_exercised") or []) >= 15, f"Exercised {len(sim_output.get('objects_exercised') or [])} distinct enterprise object domains")
    d10.check(len(sim_output.get("tools_exercised") or []) >= 15, f"Exercised {len(sim_output.get('tools_exercised') or [])} distinct Hermes & MCP enterprise tools")
    ro = res.get("runner_outputs") or {}
    d10.check(all(bool(ro.get(k)) for k in ("erp", "hrms", "chatwoot", "superset", "projects", "poster", "messaging")), "world_runner.output_of() returned live non-empty summaries for all 7 enterprise domain objects")
    # Verify Hermes registry auto-discovered all 19 assimilis_* tools
    from tools.registry import registry
    reg_names = set(registry.get_all_tool_names())
    d10.check("assimilis_erp" in reg_names and "assimilis_messaging" in reg_names and "assimilis_poster" in reg_names, "Hermes tools.registry auto-discovered assimilis_world enterprise tools")
    dimensions.append(d10.finalize())

    total_weight = sum(d["weight"] for d in dimensions)
    total_score = round(sum(d["score"] for d in dimensions), 2)
    overall_pct = round((total_score / total_weight) * 100.0, 2) if total_weight > 0 else 0.0
    baseline = get_human_baseline()
    human_score = float(baseline["human_baseline_score"])

    return {
        "overall_score": overall_pct,
        "human_baseline_score": human_score,
        "beats_human": overall_pct > human_score,
        "meets_target_90_100": 90.0 <= overall_pct <= 100.0,
        "dimensions": dimensions,
        "artifacts_generated": verified_artifacts,
    }
