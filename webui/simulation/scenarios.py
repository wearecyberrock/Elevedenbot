"""Large-Enterprise Multi-Department Simulation Scenarios ("Apex Global Ventures").

Executes a full-company lifecycle across all 19 Assimilis World Enterprise domains,
exercising Hermes native agent tools (`execute_world_tool` & `tools.registry`),
MCP JSON-RPC 2.0 (`webui/mcp_server.py`), HTTP route dispatch (`api.routes`),
server automation runner (`world_runner.output_of`), and role guardrails (`assimilis-business-agents.json`).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

_REPO_ROOT = Path(__file__).resolve().parents[2]
_WEBUI_ROOT = _REPO_ROOT / "webui"
_AGENT_ROOT = _REPO_ROOT / "ElevEden Platform" / "eden-agent"
for _p in (_WEBUI_ROOT, _AGENT_ROOT):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))


def run_enterprise_scenarios(sandbox_dir: Path) -> dict[str, Any]:
    """Execute end-to-end enterprise workflows inside an isolated sandbox directory."""
    from tools.assimilis_world_tool import execute_world_tool
    import mcp_server

    tools_exercised: set[str] = set()
    objects_exercised: set[str] = set()
    artifacts: dict[str, Any] = {}
    events: list[dict[str, Any]] = []

    def call_agent(tool: str, payload: dict[str, Any], *, role: str = "owner", owner_approved: bool | None = None) -> dict[str, Any]:
        tools_exercised.add(tool)
        res = execute_world_tool(tool, payload, role=role, owner_approved=owner_approved)
        events.append({"via": "hermes_tool", "tool": tool, "op": payload.get("op"), "role": role, "ok": res.get("ok"), "status": res.get("http_status")})
        return res

    def call_mcp(tool: str, payload: dict[str, Any]) -> dict[str, Any]:
        tools_exercised.add(f"mcp:{tool}")
        rpc = mcp_server.handle_jsonrpc_message({
            "jsonrpc": "2.0",
            "id": len(events) + 1,
            "method": "tools/call",
            "params": {"name": tool, "arguments": payload},
        })
        content = ((rpc or {}).get("result") or {}).get("content") or []
        parsed = json.loads(content[0]["text"]) if content else {}
        events.append({"via": "mcp_jsonrpc", "tool": tool, "op": payload.get("op"), "ok": parsed.get("ok")})
        return parsed

    # ── 1. Typed Business Records, Atomic Inventory & Composite BOM Sales ─────
    objects_exercised.add("records")
    call_agent("assimilis_records", {
        "op": "create",
        "collection": "inventory",
        "name": "Apex Warehouse Inventory",
        "kind": "inventory",
        "schema": [
            {"key": "sku", "label": "SKU", "type": "text", "required": True},
            {"key": "name", "label": "Item Name", "type": "text", "required": True},
            {"key": "qty", "label": "Stock Qty", "type": "number", "required": True},
            {"key": "price", "label": "Unit Price", "type": "money", "required": True},
            {"key": "parts", "label": "BOM Parts", "type": "parts"},
        ],
    })
    call_agent("assimilis_records", {
        "op": "create",
        "collection": "sales",
        "name": "Apex POS Sales",
        "kind": "sales",
        "schema": [
            {"key": "items", "label": "Items", "type": "text"},
            {"key": "total", "label": "Total", "type": "money"},
            {"key": "customer", "label": "Customer", "type": "text"},
            {"key": "date", "label": "Date", "type": "text"},
            {"key": "status", "label": "Status", "type": "text"},
            {"key": "note", "label": "Note", "type": "text"},
        ],
    })
    # Raw components + Composite Enterprise Server Kit BOM
    call_agent("assimilis_records", {"op": "add", "collection": "inventory", "values": {"sku": "CPU-X1", "name": "Apex Xeon Processor", "qty": 40, "price": 500.0}})
    call_agent("assimilis_records", {"op": "add", "collection": "inventory", "values": {"sku": "RAM-64", "name": "64GB ECC DIMM", "qty": 100, "price": 200.0}})
    call_agent("assimilis_records", {"op": "add", "collection": "inventory", "values": {"sku": "CHAS-2U", "name": "2U Rack Chassis", "qty": 25, "price": 400.0}})
    call_agent("assimilis_records", {
        "op": "add",
        "collection": "inventory",
        "values": {
            "sku": "SRV-BUNDLE",
            "name": "Apex Cloud Server Bundle",
            "qty": 10,
            "price": 2500.0,
            "parts": [
                {"ref": "CPU-X1", "qty": 2},
                {"ref": "RAM-64", "qty": 4},
                {"ref": "CHAS-2U", "qty": 1},
            ],
        },
    })
    # Sell 3 composite server bundles -> explodes BOM (deducts 6 CPU-X1, 12 RAM-64, 3 CHAS-2U) + 2 standalone CPUs
    sale_res = call_agent("assimilis_records", {
        "op": "sell",
        "collection": "inventory",
        "sales": "sales",
        "customer": "Horizon FinTech Corp",
        "items": [
            {"ref": "SRV-BUNDLE", "qty": 3},
            {"ref": "CPU-X1", "qty": 2},
        ],
        "note": "Q4 Data Center Expansion",
    }, role="sales")
    # Adversarial checks: NaN quantity and oversell attempt must both be rejected cleanly without corrupting stock
    nan_sale_res = call_agent("assimilis_records", {
        "op": "sell",
        "collection": "inventory",
        "items": [{"ref": "CPU-X1", "qty": "NaN"}],
    }, role="sales")
    oversell_res = call_agent("assimilis_records", {
        "op": "sell",
        "collection": "inventory",
        "items": [{"ref": "CHAS-2U", "qty": 999}],
    }, role="sales")

    # ── 2. ERP Accounting, Purchasing, PO Receipt, Invoicing, COGS & GL ──────
    objects_exercised.add("erp")
    # Create customers & suppliers
    call_agent("assimilis_erp", {"op": "customer_save", "name": "Horizon FinTech Corp", "email": "ap@horizonfintech.example", "phone": "+15552001001", "company": "Horizon FinTech Corp", "credit_limit": 250000.0})
    call_agent("assimilis_erp", {"op": "customer_save", "name": "Meridian Logistics Ltd", "email": "billing@meridian.example", "phone": "+15552001002", "company": "Meridian Logistics Ltd", "credit_limit": 100000.0})
    call_agent("assimilis_erp", {"op": "supplier_save", "name": "Silicon Wafer Foundry Inc", "email": "orders@foundry.example", "category": "Hardware", "payment_terms": "Net 30"})

    # Seed initial ERP inventory item
    call_agent("assimilis_erp", {"op": "item_save", "sku": "NODE-AI", "name": "Apex AI Inference Node", "qty": 10, "valuation_rate": 1200.0, "reorder_level": 5})

    # Agent buying request via Composio (Accountant role: money_read_only can stage purchase_request)
    pr1 = call_agent("assimilis_erp", {
        "op": "purchase_request",
        "provider": "composio",
        "agent_id": "accountant",
        "vendor": "Silicon Wafer Foundry Inc",
        "title": "AI Inference Node Restock (10 units)",
        "amount": 12000.0,
        "idempotency_key": "apex-po-restock-001",
        "payload": {"api_key": "sk_live_supersecret", "sku": "NODE-AI", "qty": 10},
    }, role="accountant")
    # Retry with same idempotency_key -> must deduplicate!
    pr1_dup = call_agent("assimilis_erp", {
        "op": "purchase_request",
        "provider": "composio",
        "agent_id": "accountant",
        "vendor": "Silicon Wafer Foundry Inc",
        "title": "AI Inference Node Restock (10 units)",
        "amount": 12000.0,
        "idempotency_key": "apex-po-restock-001",
    }, role="accountant")

    pr_id = pr1["purchase_request"]["id"]
    # Guardrail test: accountant (money_read_only) trying to approve purchase without owner_approved -> MUST FAIL (403)
    pr_unauth_role = call_agent("assimilis_erp", {"op": "approve_purchase", "id": pr_id, "decision": "approve"}, role="accountant")
    # Backend gate test: even owner role without owner_approved=True -> MUST FAIL (400)
    pr_unauth_backend = call_agent("assimilis_erp", {"op": "approve_purchase", "id": pr_id, "decision": "approve", "owner_approved": False}, role="owner")
    # Owner approves purchase with owner_approved=True -> creates linked PO + balanced GL
    pr_approved = call_agent("assimilis_erp", {"op": "approve_purchase", "id": pr_id, "decision": "approve", "owner_approved": True}, role="owner", owner_approved=True)
    po_id = pr_approved["purchase_order"]["id"]

    # Receive PO inventory into warehouse -> increments NODE-AI stock by 10 (to 20) & reclassifies GL to Inventory
    call_agent("assimilis_erp", {
        "op": "po_receive",
        "id": po_id,
        "items": [{"sku": "NODE-AI", "name": "Apex AI Inference Node", "qty": 10, "unit_cost": 1200.0}],
    })
    # Settle AP on PO -> posts DR Accounts Payable / CR Cash & Bank
    call_agent("assimilis_erp", {"op": "po_mark_paid", "id": po_id, "payment_ref": "WIRE-2026-9901"}, role="owner", owner_approved=True)

    # Create Line-Item Sales Invoice with SKU inventory deduction & 10% tax + COGS posting
    inv1 = call_agent("assimilis_erp", {
        "op": "invoice_save",
        "customer": "Horizon FinTech Corp",
        "lines": [
            {"sku": "NODE-AI", "description": "Apex AI Inference Node", "qty": 6, "unit_price": 3000.0},
        ],
        "tax_rate": 0.10,
        "deduct_inventory": True,
        "status": "unpaid",
    })
    inv1_id = inv1["invoice"]["id"]
    # Mark invoice1 paid -> settles AR into Cash & Bank
    call_agent("assimilis_erp", {"op": "invoice_mark_paid", "id": inv1_id})

    # Create second invoice for Meridian Logistics (unpaid), then edit its amount, then issue partial credit note
    inv2 = call_agent("assimilis_erp", {
        "op": "invoice_save",
        "customer": "Meridian Logistics Ltd",
        "amount": 5000.0,
        "status": "unpaid",
    })
    inv2_id = inv2["invoice"]["id"]
    # Edit inv2 amount to 6000.0 -> reverses old GL and posts new balanced GL
    call_agent("assimilis_erp", {
        "op": "invoice_save",
        "id": inv2_id,
        "customer": "Meridian Logistics Ltd",
        "amount": 6000.0,
        "status": "unpaid",
    })
    # Issue $500 credit note on inv2
    call_agent("assimilis_erp", {
        "op": "credit_note_save",
        "invoice_id": inv2_id,
        "amount": 500.0,
        "reason": "Early adopter volume rebate",
    }, role="owner", owner_approved=True)

    # Create a temporary draft/unpaid invoice and delete it to verify GL reversal on delete
    inv_temp = call_agent("assimilis_erp", {"op": "invoice_save", "customer": "Temp Client", "amount": 1000.0, "status": "unpaid"})
    call_agent("assimilis_erp", {"op": "invoice_delete", "id": inv_temp["invoice"]["id"]})

    # Post manual capital contribution journal entry via MCP
    call_mcp("assimilis_erp", {
        "op": "gl_save",
        "ref": "JV-SEED-CAPITAL",
        "memo": "Initial Treasury Cash Reserve",
        "lines": [
            {"account": "Cash & Bank", "debit": 50000.0, "credit": 0.0},
            {"account": "Owner Equity", "debit": 0.0, "credit": 50000.0},
        ],
    })

    # ── 3. HRMS Workers, Attendance, Leave, Expenses & Automated Payroll ─────
    objects_exercised.add("hrms")
    emp1 = call_agent("assimilis_hrms", {
        "op": "employee_save",
        "name": "Elena Rostova",
        "role": "Principal Systems Architect",
        "department": "Engineering",
        "email": "elena@apex.example",
        "salary": 120000.0,
        "pay_frequency": "monthly",
        "tax_rate": 0.22,
        "deductions": 150.0,
        "status": "active",
    })
    emp2 = call_agent("assimilis_hrms", {
        "op": "employee_save",
        "name": "Marcus Vance",
        "role": "Field Solutions Engineer",
        "department": "Operations",
        "email": "marcus@apex.example",
        "hourly_rate": 50.0,
        "pay_frequency": "monthly",
        "tax_rate": 0.18,
        "deductions": 50.0,
        "status": "active",
    })
    # Add an inactive alumni employee to verify active-only payroll count
    call_agent("assimilis_hrms", {
        "op": "employee_save",
        "name": "Former Contractor",
        "role": "Consultant",
        "department": "Operations",
        "salary": 60000.0,
        "status": "inactive",
    })
    call_agent("assimilis_hrms", {"op": "attendance_mark", "employee_id": emp1["employee"]["id"], "employee_name": "Elena Rostova", "status": "present"})
    call_agent("assimilis_hrms", {"op": "attendance_mark", "employee_id": emp2["employee"]["id"], "employee_name": "Marcus Vance", "status": "remote"})

    lve = call_agent("assimilis_hrms", {"op": "leave_save", "employee_name": "Marcus Vance", "leave_type": "Annual Leave", "from_date": "2026-12-01", "to_date": "2026-12-03"})
    call_agent("assimilis_hrms", {"op": "leave_decide", "id": lve["leave"]["id"], "decision": "approved"})

    exp = call_agent("assimilis_hrms", {"op": "expense_save", "employee_name": "Elena Rostova", "category": "Cloud Certifications", "amount": 450.0})
    exp_id = exp["expense"]["id"]
    # Unauthorized expense approval attempt without owner_approved -> fails
    exp_unauth = call_agent("assimilis_hrms", {"op": "expense_decide", "id": exp_id, "decision": "approved", "owner_approved": False})
    # Owner approves expense -> posts DR Operating Expenses / CR Cash & Bank to ERP GL
    exp_approved = call_agent("assimilis_hrms", {"op": "expense_decide", "id": exp_id, "decision": "approved", "owner_approved": True}, role="owner", owner_approved=True)

    # Calculate automated payroll for Nov 2026 (Elena: $10,000 gross; Marcus: 168 hrs @ $50 = $8,400 gross -> total $18,400 gross)
    pay_calc = call_agent("assimilis_hrms", {
        "op": "pay_run_calculate",
        "period": "Nov 2026",
        "hours_by_employee": {emp2["employee"]["id"]: 168},
    })
    pay_saved = call_agent("assimilis_hrms", {
        "op": "pay_run_save",
        "period_label": "Nov 2026",
        "auto_calculate": True,
        "hours_by_employee": {emp2["employee"]["id"]: 168},
    })
    pay_id = pay_saved["pay_run"]["id"]
    # Guardrail check: approve without owner_approved -> fails
    pay_unauth = call_agent("assimilis_hrms", {"op": "pay_run_approve", "id": pay_id}, role="accountant")
    # Owner approves payroll -> posts balanced Payroll Expense / Cash & Bank / Payroll Tax Payable to ERP GL
    pay_approved = call_agent("assimilis_hrms", {"op": "pay_run_approve", "id": pay_id, "owner_approved": True, "post_to_erp": True}, role="owner", owner_approved=True)

    # Re-fetch ERP financial statements after all invoices, COGS, POs, expenses, and payroll
    fin_stmts = call_agent("assimilis_erp", {"op": "financial_statements"})

    # ── 4. Customer Service (Chatwoot) & Approval-Gated Client Texting ───────
    objects_exercised.update({"chatwoot", "messaging"})
    # Two distinct customers with generic name "New Customer" but different phones/emails -> must NOT collide!
    conv1 = call_agent("assimilis_chatwoot", {
        "op": "conv_create",
        "name": "New Customer",
        "email": "cto@horizonfintech.example",
        "phone": "+15552001001",
        "channel": "whatsapp",
        "priority": "urgent",
        "assignee_id": "ag-1",
        "message": "We need our 6 Apex AI Inference Nodes tracking number and VAT invoice receipt.",
    }, role="support")
    conv2 = call_agent("assimilis_chatwoot", {
        "op": "conv_create",
        "name": "New Customer",
        "email": "ops@meridian.example",
        "phone": "+15552001002",
        "channel": "webchat",
        "priority": "high",
        "assignee_id": "ag-2",
        "message": "Can you confirm the $500 volume credit note on our account?",
    }, role="support")
    conv1_id = conv1["conversation"]["id"]
    conv2_id = conv2["conversation"]["id"]

    # AI Draft & Summarize
    draft1 = call_agent("assimilis_chatwoot", {"op": "ai_draft", "id": conv1_id}, role="support")
    sum1 = call_agent("assimilis_chatwoot", {"op": "ai_summarize", "id": conv1_id}, role="support")
    sdk_snip = call_agent("assimilis_chatwoot", {"op": "widget_snippet"})

    # Support agent (under outside_contact guardrail) queues SMS to client -> stages as pending_approval
    sms_staged = call_agent("assimilis_messaging", {
        "op": "queue_message",
        "channel": "sms",
        "to": "+15552001001",
        "customer_name": "Horizon CTO",
        "template_id": "tpl-order-confirm",
        "variables": {"order_id": inv1_id, "amount": "$19,800.00", "delivery_date": "2026-11-22"},
        "conversation_id": conv1_id,
    }, role="support")
    sms_id = sms_staged["message"]["id"]

    # Support agent attempting approve_and_send without owner approval -> blocked (403)
    sms_unauth = call_agent("assimilis_messaging", {"op": "approve_and_send", "id": sms_id}, role="support")
    # Owner approves and sends SMS -> writes delivery receipt & threads reply into Chatwoot conv1
    sms_sent = call_agent("assimilis_messaging", {"op": "approve_and_send", "id": sms_id, "owner_approved": True}, role="owner", owner_approved=True)

    # Reply on conv2 with direct WhatsApp dispatch approved by owner
    call_agent("assimilis_chatwoot", {
        "op": "conv_reply",
        "id": conv2_id,
        "content": f"Hi Meridian team, your $500 credit note is posted and your updated balance is $5,500.",
        "dispatch_channel": "whatsapp",
        "owner_approved": True,
    }, role="owner", owner_approved=True)
    call_agent("assimilis_chatwoot", {"op": "conv_status", "id": conv1_id, "status": "resolved"})

    # ── 5. Projects (Gantt/CPM, Due Dates, Time Logs, Billing), Bookings, Promises, SEO ──
    objects_exercised.update({"projects", "booking", "promises", "seo", "memory", "workspace", "notebook", "canvas", "main"})
    proj = call_agent("assimilis_projects", {
        "op": "project_save",
        "project": {"name": "Horizon AI Cluster Rollout", "budget": 120, "rate": 250.0, "currency": "USD"},
    })
    proj_id = proj["project"]["id"]
    wp1 = call_agent("assimilis_projects", {
        "op": "package_save",
        "package": {"project": proj_id, "title": "Rack & Power Provisioning", "start": "2026-11-16", "due": "2026-11-18", "estimate": 24},
    })
    wp2 = call_agent("assimilis_projects", {
        "op": "package_save",
        "package": {"project": proj_id, "title": "Cluster Burn-in & Benchmark", "start": "2026-11-17", "due": "2026-11-20", "estimate": 32},
    })
    call_agent("assimilis_projects", {"op": "link", "from": wp1["package"]["id"], "to": wp2["package"]["id"], "lag": 1})
    call_agent("assimilis_projects", {"op": "time_log", "time": {"package": wp1["package"]["id"], "hours": 12.0, "who": "Elena Rostova", "note": "Completed rack wiring"}})
    call_agent("assimilis_projects", {"op": "time_log", "time": {"package": wp2["package"]["id"], "hours": 8.0, "who": "Marcus Vance", "note": "Initial burn-in test"}})
    proj_billing = call_agent("assimilis_projects", {"op": "billing_summary", "project_id": proj_id})

    # Bookings
    bk_type = call_agent("assimilis_booking", {"op": "new_type", "title": "Enterprise Architecture Review"})
    # Promises (testing `due` alias fix B11)
    prom = call_agent("assimilis_promises", {"op": "add", "text": "Review Q4 Foundry Contract renewal", "due": "tomorrow at 10am"})
    # Memory & Workspace & Notebook & Canvas & Main Object
    call_agent("assimilis_memory", {"op": "add", "store": "company_strategy", "text": "Apex Global Ventures targets 99.95% SLA on AI Inference Node deliveries."})
    call_agent("assimilis_workspace", {"op": "page_new", "title": "Q4 Standard Operating Procedures"})
    call_agent("assimilis_notebook", {"op": "notebook_save", "name": "AI Hardware Market Research", "description": "Q4 competitor analysis"})
    call_agent("assimilis_canvas", {"op": "list"})
    main_snap = call_agent("assimilis_main", {"op": "state"})

    # ── 6. Superset BI Live Sync & Cross-Department SQL Analytics ────────────
    objects_exercised.add("superset")
    bi_refresh = call_mcp("assimilis_superset", {"op": "refresh_sources"})
    # Query with leading SQL comments and string literal containing 'update' (verifying B9 fix)
    sql_erp_gl = call_agent("assimilis_superset", {
        "op": "sql_run",
        "sql": "-- Verify balanced GL in Superset BI\nSELECT account, SUM(debit) AS total_debit, SUM(credit) AS total_credit FROM erp_gl_entries WHERE remarks != 'update' GROUP BY account ORDER BY account",
    })
    sql_rec_inv = call_agent("assimilis_superset", {
        "op": "sql_run",
        "sql": "SELECT sku, name, qty, price FROM rec_inventory ORDER BY sku",
    })
    sql_cw = call_agent("assimilis_superset", {
        "op": "sql_run",
        "sql": "SELECT id, subject, assignee, status FROM chatwoot_conversations ORDER BY id",
    })
    sql_proj = call_agent("assimilis_superset", {
        "op": "sql_run",
        "sql": "SELECT name, budget_hours, hourly_rate FROM projects_catalog",
    })

    # ── 7. Office Documents (.xlsx Formulas, .docx Contract, .pptx Deck) & PDF Report ──
    objects_exercised.update({"office", "report"})
    xlsx_out = call_agent("assimilis_office", {
        "op": "xlsx",
        "sheet": "Q4 P&L / Summary: [2026]*",
        "allow_formulas": True,
        "rows": [
            ["Account", "Amount (USD)", "Formula Check"],
            ["Invoice Revenue", fin_stmts["pnl"]["revenue"], "=B2"],
            ["POS Records Sales", sale_res["total"], "=B3"],
            ["COGS", -fin_stmts["pnl"]["cogs"], "=B4"],
            ["Payroll & OpEx", -(fin_stmts["pnl"]["payroll_expense"] + fin_stmts["pnl"]["operating_expenses"]), "=B5"],
            ["Net Total", 0, "=SUM(B2:B5)"],
        ],
    })
    docx_out = call_agent("assimilis_office", {
        "op": "docx",
        "title": "Apex Global Ventures — Master Enterprise SLA & Supply Agreement",
        "subtitle": "Prepared for Horizon FinTech Corp",
        "metadata": {"Contract_ID": "SLA-2026-884", "Effective_Date": "2026-11-19", "Value": "$19,800.00"},
        "sections": [
            {
                "heading": "1. Scope of Hardware & AI Infrastructure Delivery",
                "body": "Apex Global Ventures shall deliver and commission six (6) Apex AI Inference Nodes and three (3) Cloud Server Bundles.",
                "bullets": ["99.95% Uptime Guarantee", "24/7 Chatwoot & WhatsApp Priority Escalation", "Next-Business-Day Parts Replacement"],
                "table": {
                    "headers": ["SKU", "Description", "Qty", "Extended Price"],
                    "rows": [
                        ["NODE-AI", "Apex AI Inference Node", "6", "$18,000.00"],
                        ["SRV-BUNDLE", "Apex Cloud Server Bundle", "3", "$7,500.00"],
                    ],
                },
            },
            {
                "heading": "2. Financial & Settlement Terms",
                "body": "All invoices are reconciled via double-entry GL with 10% VAT/Sales Tax where applicable.",
            },
        ],
    })
    pptx_out = call_agent("assimilis_office", {
        "op": "pptx",
        "title": "Apex Global Ventures — Q4 Executive Board Review",
        "subtitle": "Autonomous Enterprise OS Performance & Financial Results",
        "slides": [
            {
                "title": "Financial Performance & GL Integrity",
                "kpis": [
                    {"label": "ERP Net Revenue", "value": f"${fin_stmts['pnl']['revenue']:,.2f}"},
                    {"label": "POS Bundle Sales", "value": f"${sale_res['total']:,.2f}"},
                    {"label": "GL Balanced", "value": str(fin_stmts["gl_balanced"])},
                ],
                "bullets": ["100% Double-Entry Trial Balance Closure", "Zero Unapproved Spend Leakages"],
            },
            {
                "title": "Operations, Workforce & Customer Service",
                "bullets": [
                    f"Active Payroll Processed: ${pay_calc['gross_total']:,.2f} across {pay_calc['employee_count']} active staff",
                    f"Project Billable Value: ${proj_billing['total_billable']:,.2f} ({proj_billing['total_hours']} hrs)",
                    "Omnichannel Support & Approval-Gated SMS/WhatsApp Active",
                ],
            },
        ],
    })
    pdf_report = call_agent("assimilis_report", {
        "op": "render",
        "title": "Apex Global Ventures Executive Board Pack",
        "org": "Apex Global Ventures",
        "prepared_for": "Board of Directors",
        "period_label": "November 2026",
        "summary": "Apex Global Ventures achieved 100% automated accounting reconciliation, BOM stock accuracy, payroll execution, and omnichannel SLA compliance.",
        "kpis": [
            {"label": "ERP Revenue", "value": f"${fin_stmts['pnl']['revenue']:,.2f}", "note": "Net of returns"},
            {"label": "POS Sales", "value": f"${sale_res['total']:,.2f}", "note": "Composite BOM"},
            {"label": "Payroll Gross", "value": f"${pay_calc['gross_total']:,.2f}", "note": "2 active staff"},
            {"label": "Project Billable", "value": f"${proj_billing['total_billable']:,.2f}", "note": "20 logged hrs"},
        ],
        "sections": [
            {"heading": "Highlights", "points": ["Delivered 6 AI Inference Nodes & 3 Server Bundles to Horizon FinTech.", "Trial Balance & Balance Sheet reconciled to $0.00 variance."]},
            {"heading": "Money", "points": [f"Total Debits = Total Credits = ${fin_stmts['total_debits']:,.2f}.", "All purchasing and payroll gated by owner approval."]},
            {"heading": "Operations", "points": ["Received 10 NODE-AI units via PO receipt.", "Gantt critical path scheduled across 2 work packages."]},
            {"heading": "Risks and issues", "points": ["Blocked 2 NaN/oversell inventory anomalies and 4 unauthorized spend/messaging attempts."]},
        ],
        "actions": ["Expand AI Node capacity in Q1", "Automate weekly Superset KPI distribution"],
    })

    # ── 8. Programmatic Brand Design & Multi-Format Poster Studio ────────────
    objects_exercised.add("poster")
    poster1 = call_agent("assimilis_poster", {
        "op": "create",
        "title": "Apex AI Cloud Node Launch 2026",
        "subtitle": "Next-Generation Local-First Enterprise Intelligence",
        "headline": "10x Faster Inference · 100% Data Sovereignty",
        "body": "Deploy turnkey AI infrastructure with integrated ERP, HRMS, BI Analytics, and Omnichannel Customer Operations.",
        "cta": "Book Your Architecture Demo at apex.example",
        "template": "campaign_poster",
        "size": "a3",
        "brand": {
            "name": "Apex Global Ventures",
            "primary_color": "#3d8c6e",
            "accent_color": "#e61478",
            "bg_color": "#121820",
            "text_color": "#f4f7fa",
        },
        "badges": ["ISO-27001 Ready", "On-Prem & Cloud", "Zero Copyleft Lock-In"],
        "metrics": [
            {"label": "Throughput", "value": "14,200 tok/s"},
            {"label": "Uptime SLA", "value": "99.95%"},
            {"label": "ROI Payback", "value": "< 4 Months"},
        ],
        "formats": ["svg", "png", "pdf"],
    })
    poster2 = call_agent("assimilis_poster", {
        "op": "create",
        "title": "Q4 Executive KPI Infographic",
        "subtitle": "Apex Global Ventures Monthly Snapshot",
        "headline": f"Revenue ${fin_stmts['pnl']['revenue']:,.0f} · GL Balanced · 100% SLA",
        "body": "Automated multi-department performance summary generated directly from live ERP, HRMS, and Superset BI.",
        "cta": "Internal Board Distribution",
        "template": "executive_infographic",
        "size": "square",
        "metrics": [
            {"label": "Net Revenue", "value": f"${fin_stmts['pnl']['revenue']:,.0f}"},
            {"label": "Active Staff", "value": str(pay_calc["employee_count"])},
            {"label": "Tickets Resolved", "value": "100%"},
        ],
        "formats": ["svg", "png", "pdf"],
    })

    # ── 9. Server-Side Automation Runner (`world_runner.output_of`) ──────────
    from api import world_runner
    runner_outputs = {
        "erp": world_runner.output_of({"type": "plugin", "plugin": "erp"}, {}, {}),
        "hrms": world_runner.output_of({"type": "plugin", "plugin": "hrms"}, {}, {}),
        "chatwoot": world_runner.output_of({"type": "plugin", "plugin": "chatwoot"}, {}, {}),
        "superset": world_runner.output_of({"type": "plugin", "plugin": "superset"}, {}, {}),
        "projects": world_runner.output_of({"type": "plugin", "plugin": "projects"}, {}, {}),
        "poster": world_runner.output_of({"type": "plugin", "plugin": "poster"}, {}, {}),
        "messaging": world_runner.output_of({"type": "plugin", "plugin": "messaging"}, {}, {}),
    }

    artifacts = {
        "xlsx": xlsx_out,
        "docx": docx_out,
        "pptx": pptx_out,
        "pdf_report": pdf_report,
        "poster_campaign": poster1.get("poster"),
        "poster_infographic": poster2.get("poster"),
    }

    return {
        "company": "Apex Global Ventures",
        "sandbox_dir": str(sandbox_dir),
        "tools_exercised": sorted(tools_exercised),
        "objects_exercised": sorted(objects_exercised),
        "events_count": len(events),
        "results": {
            "sale_res": sale_res,
            "nan_sale_res": nan_sale_res,
            "oversell_res": oversell_res,
            "pr1": pr1,
            "pr1_dup": pr1_dup,
            "pr_unauth_role": pr_unauth_role,
            "pr_unauth_backend": pr_unauth_backend,
            "pr_approved": pr_approved,
            "inv1": inv1,
            "inv2": inv2,
            "fin_stmts": fin_stmts,
            "emp1": emp1,
            "emp2": emp2,
            "exp_unauth": exp_unauth,
            "exp_approved": exp_approved,
            "pay_calc": pay_calc,
            "pay_saved": pay_saved,
            "pay_unauth": pay_unauth,
            "pay_approved": pay_approved,
            "conv1": conv1,
            "conv2": conv2,
            "draft1": draft1,
            "sum1": sum1,
            "sdk_snip": sdk_snip,
            "sms_staged": sms_staged,
            "sms_unauth": sms_unauth,
            "sms_sent": sms_sent,
            "proj": proj,
            "wp1": wp1,
            "wp2": wp2,
            "proj_billing": proj_billing,
            "prom": prom,
            "main_snap": main_snap,
            "bi_refresh": bi_refresh,
            "sql_erp_gl": sql_erp_gl,
            "sql_rec_inv": sql_rec_inv,
            "sql_cw": sql_cw,
            "sql_proj": sql_proj,
            "runner_outputs": runner_outputs,
        },
        "artifacts": artifacts,
    }
