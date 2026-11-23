"""Native Hermes Agent Enterprise Toolset for Assimilis World (`assimilis_world`).

Auto-discovered by `ElevEden Platform/eden-agent/tools/registry.py` at import time.
Exposes all 19 Assimilis World Enterprise domains (ERP, HRMS, Records, Superset BI, Chatwoot Helpdesk,
Messaging/Client Texting, Projects, Booking, Office Docs, Poster Studio, PDF Reports, OpenSEO,
AI Media Studio, Workspace, Notebook, Promises, Memory, Canvas, and Main Object) as schema-validated
Hermes agent tools with role guardrail enforcement (`assimilis-business-agents.json`) and
self-correcting error diagnostics.
"""
from __future__ import annotations

import importlib
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

# Ensure `<repo>/webui` is on sys.path so `from api import world_*` resolves to the canonical singleton modules
_THIS_FILE = Path(__file__).resolve()
_REPO_ROOT = _THIS_FILE.parents[3]
_WEBUI_ROOT = _REPO_ROOT / "webui"
if _WEBUI_ROOT.is_dir() and str(_WEBUI_ROOT) not in sys.path:
    sys.path.insert(0, str(_WEBUI_ROOT))

TOOLSET_NAME = "assimilis_world"

# Load business role agent definitions & guardrails from webui/static/assimilis-business-agents.json
_AGENTS_JSON_PATH = _WEBUI_ROOT / "static" / "assimilis-business-agents.json"


def _load_role_guardrails() -> dict[str, list[str]]:
    try:
        raw = json.loads(_AGENTS_JSON_PATH.read_text(encoding="utf-8"))
        out: dict[str, list[str]] = {}
        for ag in raw.get("agents", []):
            if isinstance(ag, dict) and ag.get("id"):
                out[str(ag["id"]).lower()] = [str(g) for g in (ag.get("guardrails") or [])]
        return out
    except Exception:
        return {
            "sales": ["outside_contact"],
            "marketing": ["drafts_only"],
            "accountant": ["money_read_only"],
            "it": ["ask_before_changes"],
            "soc": ["ask_before_changes"],
            "hr": ["outside_contact", "drafts_only"],
            "support": ["outside_contact"],
            "projects": ["ask_before_changes"],
            "research": ["cite_sources"],
            "money": ["money_read_only"],
        }


ROLE_GUARDRAILS = _load_role_guardrails()

# Operations that move money or approve financial commitments (blocked for money_read_only unless owner_approved=True)
MONEY_MOVEMENT_OPS: dict[str, set[str]] = {
    "assimilis_erp": {"approve_purchase", "po_mark_paid", "credit_note_save"},
    "assimilis_hrms": {"pay_run_approve", "expense_decide"},
}

# Operations that send external messages to clients (blocked or staged under outside_contact unless owner_approved=True)
OUTSIDE_CONTACT_SEND_OPS: dict[str, set[str]] = {
    "assimilis_messaging": {"approve_and_send"},
}

WORLD_TOOLS_SPEC: list[dict[str, Any]] = [
    {
        "name": "assimilis_erp",
        "module": "world_erp",
        "endpoint": "/api/world/erp",
        "emoji": "💼",
        "description": "Operate Assimilis ERP & Accounting (ERPNext · assimilated): double-entry GL, customers, inventory items, suppliers, sales invoices (with SKU stock deduction & COGS), credit notes, purchase orders (receive & pay), owner-gated purchase requests, and financial statements (Trial Balance, P&L, Balance Sheet, AR/AP aging).",
        "ops": ["state", "financial_statements", "customer_save", "customer_delete", "item_save", "item_delete", "supplier_save", "supplier_delete", "invoice_save", "invoice_mark_paid", "invoice_delete", "credit_note_save", "po_save", "po_receive", "po_mark_paid", "po_delete", "gl_save", "purchase_request", "approve_purchase", "export_csv", "upstream_status", "upstream_sync"],
    },
    {
        "name": "assimilis_hrms",
        "module": "world_hrms",
        "endpoint": "/api/world/hrms",
        "emoji": "👥",
        "description": "Operate Assimilis HR & Payroll (Frappe HRMS · assimilated): employees (with salary/hourly_rate/tax_rate), attendance, leave requests/decisions, owner-gated expense claims, automated pay_run_calculate & owner-gated payroll approval (with ERP GL bridge), and job openings.",
        "ops": ["state", "employee_save", "employee_delete", "attendance_mark", "leave_save", "leave_decide", "expense_save", "expense_decide", "pay_run_calculate", "pay_run_save", "pay_run_approve", "opening_save", "opening_delete", "upstream_status", "upstream_sync"],
    },
    {
        "name": "assimilis_records",
        "module": "world_records",
        "endpoint": "/api/world/records",
        "emoji": "📦",
        "description": "Operate Assimilis Typed Business Records & Atomic Inventory/BOM Sales: create/list/get collections, add/update/delete rows, adjust stock, and atomic sell with composite recipe/kit parts explosion.",
        "ops": ["create", "list", "get", "add", "update", "delete", "adjust", "sell"],
    },
    {
        "name": "assimilis_superset",
        "module": "world_superset",
        "endpoint": "/api/world/superset",
        "emoji": "📊",
        "description": "Operate Assimilis Business Intelligence & SQL Lab (Apache Superset · assimilated): auto-synced SQLite analytics across ERP, HRMS, Records, Chatwoot, Projects, Bookings, OpenSEO & AI usage. Execute read-only SELECT/WITH SQL queries, build charts/dashboards, and upload/export CSV.",
        "ops": ["state", "refresh_sources", "sql_run", "chart_data", "chart_save", "chart_delete", "dashboard_save", "dashboard_delete", "query_save", "query_delete", "upload_csv", "table_drop", "export_csv"],
    },
    {
        "name": "assimilis_chatwoot",
        "module": "world_chatwoot",
        "endpoint": "/api/world/chatwoot",
        "emoji": "💬",
        "description": "Operate Assimilis Customer Service Helpdesk (Chatwoot · assimilated): omnichannel inbox, conversations, contact deduplication, replies (with outbound messaging bridge), status/priority/labels/assignment, canned replies, business hours, KPI reports, and AI reply drafting/summarization.",
        "ops": ["state", "report", "conv_get", "conv_create", "simulate_customer", "conv_reply", "conv_status", "conv_assign", "conv_priority", "conv_labels", "conv_attr", "contact_update", "save_view", "delete_view", "mentions_read", "save_settings", "save_labels", "save_canned", "save_attributes", "save_hours", "save_rules", "save_inbox", "widget_snippet", "ai_draft", "ai_summarize"],
    },
    {
        "name": "assimilis_messaging",
        "module": "world_messaging",
        "endpoint": "/api/world/messaging",
        "emoji": "📱",
        "description": "Operate Assimilis Unified Client Texting & Outbound Messaging: approval-gated (outside_contact guardrail) SMS, WhatsApp, Email, and Telegram client texting, templates, batch sending, delivery receipts, and Chatwoot conversation threading.",
        "ops": ["state", "template_save", "queue_message", "approve_and_send", "reject_message", "send_batch", "list_messages", "delivery_report"],
    },
    {
        "name": "assimilis_projects",
        "module": "world_projects",
        "endpoint": "/api/world/projects",
        "emoji": "📅",
        "description": "Operate Assimilis Project Management & Gantt/CPM Scheduling (OpenProject · assimilated): projects, work packages (with start/due/duration), finish-to-start links, critical-path scheduling, sprints, versions, time logs, billing_summary, and CSV export.",
        "ops": ["state", "project_save", "project_delete", "package_save", "package_delete", "link", "unlink", "schedule", "version_save", "version_delete", "sprint_save", "sprint_delete", "time_log", "time_delete", "billing_summary", "export"],
    },
    {
        "name": "assimilis_booking",
        "module": "world_booking",
        "endpoint": "/api/world/booking",
        "emoji": "🗓️",
        "description": "Operate Assimilis Scheduling & Bookings (Cal.com · assimilated): event types, availability slots, booking links, and booking confirmation/cancellation.",
        "ops": ["state", "new_type", "save_type", "delete_type", "new_link", "set_booking", "preview"],
    },
    {
        "name": "assimilis_office",
        "module": "world_office",
        "endpoint": "/api/world/office",
        "emoji": "📄",
        "description": "Operate Assimilis Office Document Suite: read .xlsx/.xlsm/.docx/.pptx/.accdb, generate formula-capable Excel (.xlsx) workbooks, styled Word (.docx) business documents, and native PowerPoint (.pptx) slide decks.",
        "ops": ["read", "xlsx", "docx", "pptx"],
    },
    {
        "name": "assimilis_poster",
        "module": "world_poster",
        "endpoint": "/api/world/poster",
        "emoji": "🎨",
        "description": "Operate Assimilis Programmatic Design & Poster Composer: author enterprise campaign posters, product flyers, social cards, event posters, and executive infographics with brand tokens in SVG, high-res PNG, and print-ready PDF formats.",
        "ops": ["state", "templates", "create", "list", "get", "delete"],
    },
    {
        "name": "assimilis_report",
        "module": "world_report",
        "endpoint": "/api/world/report",
        "emoji": "📑",
        "description": "Operate Assimilis Branded Executive PDF Reports: compile KPI cards, structured sections, and action items into a print-ready A4 PDF report.",
        "ops": ["render", "pdf", "run", "preview"],
    },
    {
        "name": "assimilis_seo",
        "module": "world_seo",
        "endpoint": "/api/world/seo",
        "emoji": "🔍",
        "description": "Operate Assimilis SEO & Marketing Audits (OpenSEO · assimilated): website crawl audits, page checks, speed checks, AI visibility tracking, and audit history.",
        "ops": ["audit", "page", "speed", "ask", "visibility", "history", "forget"],
    },
    {
        "name": "assimilis_studio",
        "module": "world_studio",
        "endpoint": "/api/world/studio",
        "emoji": "🎬",
        "description": "Operate Assimilis AI Media Studio (Open Higgsfield & Open Generative AI · assimilated): image and video generation jobs, model catalog, and gallery management.",
        "ops": ["status", "image", "video", "start", "jobs", "cancel", "gallery", "favorite", "forget", "ogai_catalog"],
    },
    {
        "name": "assimilis_workspace",
        "module": "world_workspace",
        "endpoint": "/api/world/workspace",
        "emoji": "🗂️",
        "description": "Operate Assimilis Docs & Databases Workspace (AppFlowy · assimilated): hierarchical pages, blocks, databases, views, rows, comments, templates, and Markdown/CSV import/export.",
        "ops": ["state", "page_new", "page_save", "page_delete", "db_new", "row_new", "row_set", "row_delete", "search"],
    },
    {
        "name": "assimilis_notebook",
        "module": "world_notebook",
        "endpoint": "/api/world/notebook",
        "emoji": "📓",
        "description": "Operate Assimilis Research Notebooks (Open Notebook · assimilated): sources, notes, transformations, Q&A, and podcast transcripts.",
        "ops": ["state", "notebook_save", "source_add", "note_save", "ask"],
    },
    {
        "name": "assimilis_promises",
        "module": "world_promises",
        "endpoint": "/api/world/promises",
        "emoji": "🤝",
        "description": "Operate Assimilis Promises & Commitments Tracker: list, scan natural language for promises, add promises with due dates, check due reminders, and mark done/snooze.",
        "ops": ["list", "scan", "add", "due", "done", "undo", "forget", "snooze"],
    },
    {
        "name": "assimilis_memory",
        "module": "world_memory",
        "endpoint": "/api/world/memory",
        "emoji": "🧠",
        "description": "Operate Assimilis MPU Memory Stores: add, search, edit, forget, pin, merge, and inspect role-scoped persistent memories with credential refusal.",
        "ops": ["add", "search", "forget", "edit", "changes", "merge", "pin", "stats", "list", "describe", "recall"],
    },
    {
        "name": "assimilis_canvas",
        "module": "world_canvas",
        "endpoint": "/api/world/canvas",
        "emoji": "🗺️",
        "description": "Operate Assimilis World Spatial Canvases: list canvases, read summaries, propose mutations, patch objects, and inspect canvas inbox.",
        "ops": ["list", "get", "save", "summary", "propose", "patch", "inbox"],
    },
    {
        "name": "assimilis_main",
        "module": "main_object",
        "endpoint": "/api/world/main",
        "emoji": "🏛️",
        "description": "Read Assimilis Main Object Executive Command Deck: enterprise snapshot covering AI spend, agents, scheduled jobs, machine health, memory stores, and security findings.",
        "ops": ["state", "snapshot"],
    },
]

TOOLS_BY_NAME: dict[str, dict[str, Any]] = {spec["name"]: spec for spec in WORLD_TOOLS_SPEC}


def _build_tool_schema(spec: dict[str, Any]) -> dict[str, Any]:
    return {
        "name": spec["name"],
        "description": spec["description"],
        "parameters": {
            "type": "object",
            "properties": {
                "op": {
                    "type": "string",
                    "description": f"Operation to run on {spec['name']}. Valid operations: {', '.join(spec['ops'])}",
                    "enum": spec["ops"],
                },
                "role": {
                    "type": "string",
                    "description": "Optional business agent role id (e.g. accountant, sales, marketing, hr, support, projects, money, owner) for guardrail enforcement.",
                },
                "owner_approved": {
                    "type": "boolean",
                    "description": "Explicit owner sign-off flag required for money movement or outside_contact send operations.",
                },
            },
            "required": ["op"],
            "additionalProperties": True,
        },
    }


def execute_world_tool(
    tool_name: str,
    args: dict[str, Any] | None = None,
    *,
    role: str | None = None,
    owner_approved: bool | None = None,
    http_base_url: str | None = None,
) -> dict[str, Any]:
    """Execute an Assimilis World Enterprise tool with role guardrail validation and self-correcting error hints."""
    raw_name = str(tool_name or "").strip().lower()
    if not raw_name.startswith("assimilis_") and f"assimilis_{raw_name}" in TOOLS_BY_NAME:
        raw_name = f"assimilis_{raw_name}"
    spec = TOOLS_BY_NAME.get(raw_name)
    if not spec:
        return {
            "ok": False,
            "http_status": 404,
            "error": f"Unknown Assimilis World tool: {tool_name!r}",
            "valid_tools": sorted(TOOLS_BY_NAME.keys()),
            "hint": f"Choose one of: {', '.join(sorted(TOOLS_BY_NAME.keys()))}",
        }

    body = dict(args or {})
    if isinstance(body.get("payload"), dict) and ("op" not in body or "op" in body["payload"]):
        payload_dict = dict(body.pop("payload"))
        body = {**payload_dict, **body}

    effective_role = str(role if role is not None else (body.get("role") or "")).strip().lower()
    guardrails = ROLE_GUARDRAILS.get(effective_role, [])
    if guardrails:
        # For a role subject to guardrails, only an explicit top-level owner_approved=True parameter authorizes bypass
        effective_approved = owner_approved is True
    else:
        effective_approved = (
            owner_approved
            if owner_approved is not None
            else (body.get("owner_approved") is True)
        )
    if owner_approved is not None:
        body["owner_approved"] = bool(owner_approved)

    op = str(body.get("op") or "").strip()
    valid_ops = spec["ops"]
    if not op or op not in valid_ops:
        return {
            "ok": False,
            "http_status": 400,
            "tool": raw_name,
            "error": f"Invalid or missing op {op!r} for {raw_name}.",
            "valid_ops": valid_ops,
            "hint": f"Pass 'op' as one of: {', '.join(valid_ops)}",
        }

    # Enforce Business Role Agent Guardrails (`assimilis-business-agents.json`)
    if "money_read_only" in guardrails and op in MONEY_MOVEMENT_OPS.get(raw_name, set()):
        if not effective_approved:
            return {
                "ok": False,
                "http_status": 403,
                "tool": raw_name,
                "op": op,
                "role": effective_role,
                "guardrail": "money_read_only",
                "error": f"Role '{effective_role}' is under the 'money_read_only' guardrail and cannot execute '{op}' without explicit owner_approved=True.",
                "hint": "Stage a purchase_request / pay_run_save / expense_save for the owner first, or pass owner_approved=True after owner sign-off.",
            }

    if "outside_contact" in guardrails:
        if op in OUTSIDE_CONTACT_SEND_OPS.get(raw_name, set()) and not effective_approved:
            return {
                "ok": False,
                "http_status": 403,
                "tool": raw_name,
                "op": op,
                "role": effective_role,
                "guardrail": "outside_contact",
                "error": f"Role '{effective_role}' is under the 'outside_contact' guardrail and cannot execute '{op}' without owner_approved=True.",
                "hint": "Use queue_message to stage outbound client messages for owner approval, or provide owner_approved=True.",
            }
        # If queuing a message under outside_contact without explicit owner_approved=True, force owner_approved=False so it stages
        if raw_name == "assimilis_messaging" and op in ("queue_message", "send_batch") and not effective_approved:
            body["owner_approved"] = False
            if isinstance(body.get("message"), dict):
                body["message"]["owner_approved"] = False

    if "drafts_only" in guardrails and raw_name == "assimilis_messaging" and op in ("approve_and_send",) and not effective_approved:
        return {
            "ok": False,
            "http_status": 403,
            "tool": raw_name,
            "op": op,
            "role": effective_role,
            "guardrail": "drafts_only",
            "error": f"Role '{effective_role}' is under the 'drafts_only' guardrail and cannot publish or send external messages without owner_approved=True.",
            "hint": "Save or queue as a draft first and ask the owner to approve.",
        }

    # Optional HTTP transport mode
    if http_base_url:
        url = http_base_url.rstrip("/") + spec["endpoint"]
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Assimilis-Owner": os.environ.get("ASSIMILIS_OWNER", "SHAKIRCREATOR")},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30.0) as resp:
                resp_data = json.loads(resp.read().decode("utf-8") or "{}")
                if isinstance(resp_data, dict):
                    resp_data.setdefault("ok", resp.status == 200 and "error" not in resp_data)
                    resp_data.setdefault("http_status", resp.status)
                return resp_data
        except urllib.error.HTTPError as exc:
            try:
                err_data = json.loads(exc.read().decode("utf-8") or "{}")
            except Exception:
                err_data = {"error": str(exc)}
            err_data["ok"] = False
            err_data["http_status"] = exc.code
            err_data["valid_ops"] = valid_ops
            return err_data

    # In-process direct module dispatch
    mod_name = spec["module"]
    if mod_name == "main_object":
        from api import main_object
        snap = main_object.snapshot([], job_runs=lambda: {})
        return {"ok": True, "http_status": 200, **snap}

    mod = importlib.import_module(f"api.{mod_name}")
    if mod_name == "world_superset":
        try:
            res = mod.handle(body)
            payload = dict(res) if isinstance(res, dict) else {"result": res}
            payload.setdefault("ok", "error" not in payload)
            payload["http_status"] = 200 if payload["ok"] else 400
            return payload
        except Exception as exc:
            return {
                "ok": False,
                "http_status": 400,
                "tool": raw_name,
                "op": op,
                "error": str(exc),
                "valid_ops": valid_ops,
                "hint": f"Check required parameters for {raw_name} ({op}).",
            }

    out = mod.handle(body)
    if isinstance(out, tuple) and len(out) == 2:
        payload, status = out
        payload = dict(payload) if isinstance(payload, dict) else {"result": payload}
        status_code = int(status)
    else:
        payload = dict(out) if isinstance(out, dict) else {"result": out}
        status_code = 400 if "error" in payload else 200

    if status_code >= 400 or "error" in payload:
        payload["ok"] = False
        payload["http_status"] = status_code if status_code >= 400 else 400
        payload.setdefault("valid_ops", valid_ops)
        payload.setdefault("hint", f"Verify arguments for {raw_name} op={op!r}: {payload.get('error', '')}")
    else:
        payload.setdefault("ok", True)
        payload["http_status"] = status_code
    return payload


def _make_registry_handler(tool_name: str):
    def _handler(args: dict[str, Any], **kwargs: Any) -> str:
        res = execute_world_tool(tool_name, args or {})
        return json.dumps(res, ensure_ascii=False)
    return _handler


# Register all 19 tools with Hermes tools.registry at module level (AST scanner compatible)
try:
    from tools.registry import registry
except Exception:
    registry = None  # type: ignore[assignment]

if registry is not None:
    for _spec in WORLD_TOOLS_SPEC:
        registry.register(
            name=_spec["name"],
            toolset=TOOLSET_NAME,
            schema=_build_tool_schema(_spec),
            handler=_make_registry_handler(_spec["name"]),
            check_fn=lambda: True,
            requires_env=[],
            is_async=False,
            description=_spec["description"],
            emoji=_spec["emoji"],
        )
