"""Assimilis Business OS — Built-In Departments, 4-Tier Scoped Memory & Model Cascade.

Moves Assimilis one level above raw canvas objects:
  Business / Workspace (biz-*)
   ├── Assimilis Core (Executive Hub)
   └── Built-In Departments (dept-*)
        ├── Department Manager Agent (agent-*)
        ├── Worker Agents (agent-*) — native engines + Hermes backbone + Boot Swarm
        ├── Consolidated Tools (zero duplicates, inherit calling agent's brain)
        └── Hardcoded Zero-Token Cross-Department Handoffs

Persistence:
  <STATE_DIR>/world_departments/businesses.json
  <STATE_DIR>/world_departments/memory/<scope_id>.json
  (Overridable via ASSIMILIS_WORLD_DEPARTMENTS_DIR for isolated testing.)
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any

_LOCK = threading.Lock()
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")

# ---------------------------------------------------------------------------
# 8 Built-In Departments + Custom Lab Escape Hatch
# ---------------------------------------------------------------------------
DEPARTMENT_CATALOG: dict[str, dict[str, Any]] = {
    "personal_hes": {
        "template_id": "personal_hes",
        "name": "Personal & HES",
        "short": "Personal · HES",
        "icon": "✦",
        "color": "#3d8c6e",
        "category": "personal",
        "description": "Everyday normal chat & Q&A plus HES (Human Efficiency System: stats E–SSS+, quests, abilities, trackers, Gmail money).",
        "lightweight_chat": True,
        "default_model": "",
        "default_manager": {
            "name": "Personal Assistant",
            "role": "Direct Chat, Q&A & HES Coordinator",
            "engine": "hermes",
            "instructions": "Be direct, helpful, and concise for everyday chat and questions. Track HES quests, stats, and personal reminders when asked.",
            "tools": ["hes", "promises", "notes", "phone_link"],
        },
        "default_workers": [
            {
                "name": "HES Coach",
                "role": "Human Efficiency System (Stats, Quests, Trackers & Money)",
                "engine": "hermes",
                "tools": ["hes", "promises"],
                "can_boot_swarm": False,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "hes", "label": "HES Dashboard", "kind": "url", "target": "/hes/", "desc": "Life stats E–SSS+, quests, abilities, trackers & Gmail money"},
            {"id": "promises", "label": "Promises & Reminders", "kind": "canvas_type", "target": "tasks", "desc": "Personal commitments and scheduled check-ins"},
            {"id": "notes", "label": "Personal Notes", "kind": "canvas_type", "target": "note", "desc": "Quick notes, drafts, and Cartridge Paper pages"},
            {"id": "phone_link", "label": "Devices & Phone", "kind": "settings", "target": "devices", "desc": "Paired desktop and phone agent links"},
        ],
        "handoff_routes": [
            {"to": "research_learning", "label": "Send study topic to UWI & Research", "kind": "study_task"},
            {"to": "projects_bi", "label": "Turn goal into tracked project", "kind": "project_sync"},
        ],
    },
    "research_learning": {
        "template_id": "research_learning",
        "name": "Research & Learning (UWI)",
        "short": "UWI · Research",
        "icon": "🎓",
        "color": "#6366f1",
        "category": "learning",
        "description": "UWI study studio & R&D: Algebraic Graph Plotter, Math Pipe, Logic Circuits, ASCI Code Tutor, Quizzes, Notes & Book-to-Skill.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Research & Study Lead",
            "role": "UWI Tutor, Curriculum & Research Manager",
            "engine": "hermes",
            "instructions": "Teach clearly step-by-step, verify math/circuits rigorously, generate practice quizzes from notes, and save key formulas & weak spots to department memory.",
            "tools": ["graph", "math", "circuit", "quiz", "note", "book_to_skill", "doc"],
        },
        "default_workers": [
            {
                "name": "STEM & Math Solver",
                "role": "Algebra, Calculus, Graphs, Logic Circuits & ASCI Code",
                "engine": "hermes",
                "tools": ["graph", "math", "circuit", "asci"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
            {
                "name": "Research Swarm",
                "role": "Deep Literature Review, Book-to-Skill & Quiz Synthesis",
                "engine": "swarm",
                "tools": ["book_to_skill", "quiz", "doc", "note"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "graph", "label": "Algebraic Graph", "kind": "canvas_type", "target": "graph", "desc": "Interactive algebraic curve plotter & root finder"},
            {"id": "math", "label": "Math Formula & Pipe", "kind": "canvas_type", "target": "math", "desc": "Symbolic/numeric evaluator and derivatives"},
            {"id": "circuit", "label": "Logic Circuit Lab", "kind": "canvas_type", "target": "circuit", "desc": "Interactive AND/OR/XOR/NOT/NAND gate simulator"},
            {"id": "asci", "label": "ASCI Code Tutor", "kind": "canvas_type", "target": "asci", "desc": "Learn-to-code AI explainer and simulator"},
            {"id": "quiz", "label": "UWI Quiz Engine", "kind": "canvas_type", "target": "quiz", "desc": "Generate scored quizzes & track mastery over time"},
            {"id": "note", "label": "Cartridge Study Notes", "kind": "canvas_type", "target": "note", "desc": "4-tier Library > Book > Section > Page notebook + ink"},
            {"id": "book_to_skill", "label": "Book-to-Skill", "kind": "url", "target": "book-to-skill.html", "desc": "Distill textbooks & PDFs into reusable skills"},
            {"id": "doc", "label": "Document Compiler", "kind": "canvas_type", "target": "doc", "desc": "Compile structured papers, lab reports & outlines"},
        ],
        "handoff_routes": [
            {"to": "personal_hes", "label": "Log study / quiz completion to HES XP", "kind": "hes_xp"},
            {"to": "it_engineering", "label": "Promote research prototype to IT", "kind": "tech_brief"},
            {"to": "media_growth", "label": "Turn research into content / slides", "kind": "content_brief"},
        ],
    },
    "sales_comms": {
        "template_id": "sales_comms",
        "name": "Sales & Comms",
        "short": "Sales · Comms",
        "icon": "💬",
        "color": "#0ea5e9",
        "category": "business",
        "description": "Unified customer communications (Chatwoot + WhatsApp/Wha Gwan + Email/SMS), CRM records, triage, outreach & Cal.com bookings.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Comms & Sales Manager",
            "role": "Inbound Triage, CRM Sync & Client Relationship Head",
            "engine": "hermes",
            "instructions": "Triage inbound customer conversations cleanly, keep CRM records accurate, verify live stock/prices with Finance before quoting, and require approval before external sends when configured.",
            "tools": ["unified_inbox", "crm", "booking"],
        },
        "default_workers": [
            {
                "name": "Support & Triage",
                "role": "Customer Support, Ticket Resolution & Urgent Escalation",
                "engine": "hermes",
                "tools": ["unified_inbox", "crm"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
            {
                "name": "Partnerships & Outreach",
                "role": "B2B Deals, Follow-Ups, Quotes & Appointment Booking",
                "engine": "hermes",
                "tools": ["unified_inbox", "crm", "booking"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "unified_inbox", "label": "Unified Inbox (Chatwoot + WhatsApp)", "kind": "url", "target": "chatwoot.html", "desc": "All customer channels (Chatwoot, Wha Gwan WhatsApp, SMS, Email) in one queue"},
            {"id": "crm", "label": "Customer CRM", "kind": "canvas_type", "target": "records", "desc": "Structured leads, accounts, deal stages & conversation logs"},
            {"id": "booking", "label": "Cal.com Bookings", "kind": "canvas_type", "target": "plugin", "desc": "Client scheduling, availability & reminders"},
        ],
        "handoff_routes": [
            {"to": "finance_ops", "label": "Sync live stock / create invoice in Finance", "kind": "finance_quote"},
            {"to": "projects_bi", "label": "Open client delivery task in Projects", "kind": "delivery_task"},
            {"to": "personal_hes", "label": "Log closed deal / outreach quest to HES", "kind": "hes_xp"},
        ],
    },
    "finance_ops": {
        "template_id": "finance_ops",
        "name": "Finance & Inventory",
        "short": "Finance · ERP",
        "icon": "🧾",
        "color": "#10b981",
        "category": "business",
        "description": "Double-entry accounting, invoices, receivables/payables, inventory & reorder alerts (ERPNext) plus automated PDF financial reports.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Finance Controller",
            "role": "GL Accounting, Cash Flow, Invoicing & Inventory Head",
            "engine": "hermes",
            "instructions": "Never invent prices, balances, or payments. Always read live ERP numbers directly, verify GL balance, flag low stock, and enforce owner approval on disbursements.",
            "tools": ["erp", "pdf_report"],
        },
        "default_workers": [
            {
                "name": "Bookkeeper & Inventory",
                "role": "Invoices, Purchase Orders, Stock Valuation & Reconciliation",
                "engine": "hermes",
                "tools": ["erp", "pdf_report"],
                "can_boot_swarm": False,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "erp", "label": "ERP & Accounting", "kind": "url", "target": "erp.html", "desc": "General Ledger, Invoices, Receivables, Payables, Inventory & Vendors"},
            {"id": "pdf_report", "label": "Financial PDF Reports", "kind": "canvas_type", "target": "report", "desc": "Scheduled executive P&L, cash flow & stock PDF reports"},
        ],
        "handoff_routes": [
            {"to": "sales_comms", "label": "Push stock & invoice status to Sales", "kind": "stock_sync"},
            {"to": "media_growth", "label": "Share top-selling products with Media", "kind": "top_sellers"},
            {"to": "projects_bi", "label": "Publish financial KPIs to BI", "kind": "kpi_sync"},
        ],
    },
    "people_hr": {
        "template_id": "people_hr",
        "name": "People & HR",
        "short": "People · HR",
        "icon": "👥",
        "color": "#f59e0b",
        "category": "business",
        "description": "Staff directory, payroll runs, leave requests, expense approvals & hiring pipeline (HRMS).",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "HR Manager",
            "role": "People Operations, Payroll & Compliance Head",
            "engine": "hermes",
            "instructions": "Manage staff records, payroll runs, leave, and expenses accurately. Always require owner approval before releasing payroll.",
            "tools": ["hrms", "people"],
        },
        "default_workers": [
            {
                "name": "Payroll & Onboarding",
                "role": "Pay Runs, Expense Verification & Candidate Screening",
                "engine": "hermes",
                "tools": ["hrms"],
                "can_boot_swarm": False,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "hrms", "label": "HRMS Suite", "kind": "url", "target": "hrms.html", "desc": "Employees, Payroll Runs, Leave, Expenses & Recruiting"},
            {"id": "people", "label": "Roles & Permissions", "kind": "canvas_type", "target": "people", "desc": "Team positions and Assimilis data access scopes"},
        ],
        "handoff_routes": [
            {"to": "finance_ops", "label": "Post approved payroll & expenses to Finance GL", "kind": "payroll_to_gl"},
            {"to": "projects_bi", "label": "Sync headcount & capacity to Projects", "kind": "kpi_sync"},
        ],
    },
    "it_engineering": {
        "template_id": "it_engineering",
        "name": "IT & Engineering",
        "short": "IT · OpenCode",
        "icon": "💻",
        "color": "#3b82f6",
        "category": "business",
        "description": "Software engineering powered by OpenCode, ARCI real compiler sandbox, server automations, and Swarm System Check.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Tech Lead",
            "role": "Architecture, Code Quality & Release Manager",
            "engine": "hermes",
            "instructions": "Coordinate OpenCode for heavy engineering, run Swarm System Check before declaring done, and trigger Comms notifications only after tests pass.",
            "tools": ["opencode", "arci", "automation", "logs"],
        },
        "default_workers": [
            {
                "name": "OpenCode Engineer",
                "role": "Primary Coding, Refactoring, Debugging & Testing",
                "engine": "opencode",
                "tools": ["opencode", "arci"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
            {
                "name": "QA & Ops Swarm",
                "role": "System Check, Research, Verification & Release Comms",
                "engine": "swarm",
                "tools": ["automation", "logs"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "opencode", "label": "OpenCode · assimilated", "kind": "canvas_app", "target": "opencode", "desc": "Full coding agent workspace"},
            {"id": "arci", "label": "ARCI Compiler Sandbox", "kind": "canvas_type", "target": "arci", "desc": "Real server-side code execution & verification"},
            {"id": "automation", "label": "Automations & Webhooks", "kind": "canvas_type", "target": "automation", "desc": "Scheduled & webhook background runners"},
            {"id": "logs", "label": "System Logs & Health", "kind": "canvas_type", "target": "logs", "desc": "Service telemetry and run history"},
        ],
        "handoff_routes": [
            {"to": "sales_comms", "label": "Notify client / owner of release via Comms", "kind": "release_notify"},
            {"to": "projects_bi", "label": "Mark engineering sprint ticket done", "kind": "delivery_task"},
            {"to": "personal_hes", "label": "Log shipped build to HES XP", "kind": "hes_xp"},
        ],
    },
    "media_growth": {
        "template_id": "media_growth",
        "name": "Media & Growth",
        "short": "Media · Brand",
        "icon": "🎨",
        "color": "#ec4899",
        "category": "business",
        "description": "Brand design (Open Design + Poster Studio), image/video/audio production (Open Higgsfield), and SEO/growth (OpenSEO).",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Creative Director",
            "role": "Campaign Strategy, Visuals, Video & Growth Head",
            "engine": "hermes",
            "instructions": "Keep brand identity consistent, pull real product/KPI data from Finance/BI before drafting campaigns, and route visual, audio, and SEO subtasks to the right specialist worker.",
            "tools": ["opendesign", "poster", "openhiggsfield", "openseo"],
        },
        "default_workers": [
            {
                "name": "Visual & Video Producer",
                "role": "Graphics, Posters, Brand Assets & Video Generation",
                "engine": "openhiggsfield",
                "tools": ["opendesign", "poster", "openhiggsfield"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
            {
                "name": "Audio & Growth Specialist",
                "role": "Voice/Sound, SEO Optimization & Publishing Metadata",
                "engine": "hermes",
                "tools": ["audio", "openseo"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "opendesign", "label": "Open Design", "kind": "canvas_app", "target": "opendesign", "desc": "Interactive brand & UI design studio"},
            {"id": "poster", "label": "Poster & Ad Studio", "kind": "canvas_type", "target": "image", "desc": "Campaign posters, flyers, social cards & infographics"},
            {"id": "openhiggsfield", "label": "Open Higgsfield (Video/Image)", "kind": "canvas_type", "target": "video", "desc": "Generative image & motion video production"},
            {"id": "audio", "label": "Audio & Voice Synth", "kind": "canvas_type", "target": "audio", "desc": "Voiceover, music & sound design"},
            {"id": "openseo", "label": "OpenSEO", "kind": "url", "target": "openseo.html", "desc": "SEO audits, keywords, titles & growth analytics"},
        ],
        "handoff_routes": [
            {"to": "sales_comms", "label": "Send approved campaign to Comms broadcast", "kind": "campaign_launch"},
            {"to": "finance_ops", "label": "Pull live top-selling products from Finance", "kind": "top_sellers"},
        ],
    },
    "projects_bi": {
        "template_id": "projects_bi",
        "name": "Projects & Analytics",
        "short": "Projects · BI",
        "icon": "📊",
        "color": "#8b5cf6",
        "category": "business",
        "description": "Project delivery & sprints (OpenProject), cross-department SQL & dashboards (Superset BI), and Office documents.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Operations Manager",
            "role": "Delivery Tracking, Executive BI & KPI Synthesis",
            "engine": "hermes",
            "instructions": "Track milestones across all departments, run live SQL/BI queries for real facts, and surface blockers early.",
            "tools": ["openproject", "superset", "office"],
        },
        "default_workers": [
            {
                "name": "Data & BI Analyst",
                "role": "Cross-Department SQL Queries, Charts & Executive Briefs",
                "engine": "hermes",
                "tools": ["superset", "office"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "openproject", "label": "OpenProject", "kind": "url", "target": "projects.html", "desc": "Projects, work packages, sprints & milestones"},
            {"id": "superset", "label": "Superset BI", "kind": "url", "target": "superset.html", "desc": "Cross-department SQL Lab & live dashboards"},
            {"id": "office", "label": "Office Docs (Excel/Word)", "kind": "canvas_type", "target": "office", "desc": "Spreadsheets, Word documents & Access imports"},
        ],
        "handoff_routes": [
            {"to": "personal_hes", "label": "Sync completed milestone to HES", "kind": "hes_xp"},
            {"to": "finance_ops", "label": "Audit project budgets against Finance", "kind": "kpi_sync"},
        ],
    },
    "custom_lab": {
        "template_id": "custom_lab",
        "name": "Custom Lab",
        "short": "Custom Lab",
        "icon": "🧪",
        "color": "#64748b",
        "category": "custom",
        "description": "Escape hatch for bespoke workflows not built into standard departments: MCP tools, REST APIs, Custom Objects, Swarm & Freeform Wires.",
        "lightweight_chat": False,
        "default_model": "",
        "default_manager": {
            "name": "Lab Orchestrator",
            "role": "Custom MCP, API & Multi-Agent Swarm Architect",
            "engine": "swarm",
            "instructions": "Build custom MCP integrations, REST webhooks, and specialized object pipelines when a workflow goes beyond built-in departments.",
            "tools": ["bothq", "mcp", "api", "canvas"],
        },
        "default_workers": [
            {
                "name": "All Agents in One Swarm",
                "role": "Multi-Agent Workforce (Manager · Researcher · Coder · Check · Fix)",
                "engine": "swarm",
                "tools": ["bothq", "mcp", "api"],
                "can_boot_swarm": True,
                "share_to_dept_memory": True,
            },
        ],
        "consolidated_tools": [
            {"id": "bothq", "label": "Bot HQ Swarm", "kind": "url", "target": "bothq.html", "desc": "Standalone multi-agent swarm room"},
            {"id": "mcp", "label": "MCP Tool Runner", "kind": "canvas_type", "target": "mcp", "desc": "Connect any external Model Context Protocol server"},
            {"id": "api", "label": "REST API & Webhooks", "kind": "canvas_type", "target": "api", "desc": "Custom HTTP integrations"},
            {"id": "canvas", "label": "Open Freeform Canvas", "kind": "mode", "target": "canvas", "desc": "Switch to raw object-and-wire canvas editor"},
        ],
        "handoff_routes": [],
    },
}

BUSINESS_PRESETS: dict[str, dict[str, Any]] = {
    "personal_uwi": {
        "id": "personal_uwi",
        "name": "Personal & UWI Study HQ",
        "description": "Everyday personal chat, HES life system, and full UWI Research & Learning studio.",
        "departments": ["personal_hes", "research_learning"],
        "allow_global_memory": True,
    },
    "small_business": {
        "id": "small_business",
        "name": "Small Business Starter",
        "description": "Personal & HES + Sales & Comms + Finance & Inventory + Media & Growth.",
        "departments": ["personal_hes", "sales_comms", "finance_ops", "media_growth"],
        "allow_global_memory": False,
    },
    "full_enterprise": {
        "id": "full_enterprise",
        "name": "Full Enterprise OS (All 8 Departments)",
        "description": "Complete organization: Personal/HES, UWI/Research, Sales/Comms, Finance/ERP, HR, IT/OpenCode, Media & Projects/BI.",
        "departments": [
            "personal_hes",
            "research_learning",
            "sales_comms",
            "finance_ops",
            "people_hr",
            "it_engineering",
            "media_growth",
            "projects_bi",
        ],
        "allow_global_memory": False,
    },
    "blank": {
        "id": "blank",
        "name": "Blank Business (Personal & HES only)",
        "description": "Start minimal with Personal & HES and add departments one by one.",
        "departments": ["personal_hes"],
        "allow_global_memory": False,
    },
}


# ---------------------------------------------------------------------------
# Storage helpers
# ---------------------------------------------------------------------------
def _root() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_DEPARTMENTS_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_departments"


def _db_path() -> Path:
    return _root() / "businesses.json"


def _mem_dir() -> Path:
    return _root() / "memory"


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _read_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _slug(text: str, fallback: str = "item") -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")[:32]
    return s or fallback


def _make_agent(spec: dict[str, Any], *, is_manager: bool = False, dept_id: str = "") -> dict[str, Any]:
    aid = spec.get("id") or _uid("agent")
    return {
        "id": aid,
        "name": str(spec.get("name") or ("Department Manager" if is_manager else "Worker Agent"))[:80],
        "role": str(spec.get("role") or ("Manager" if is_manager else "Specialist"))[:160],
        "is_manager": bool(is_manager),
        "engine": str(spec.get("engine") or "hermes").lower(),
        "model_override": str(spec.get("model_override") or spec.get("model") or "").strip(),
        "provider_override": str(spec.get("provider_override") or "").strip(),
        "instructions": str(spec.get("instructions") or "")[:2000],
        "tools": [str(t) for t in (spec.get("tools") or []) if t][:24],
        "can_boot_swarm": bool(spec.get("can_boot_swarm", not is_manager)),
        "share_to_dept_memory": bool(spec.get("share_to_dept_memory", True)),
        "session_id": str(spec.get("session_id") or ""),
        "memory_store": f"mem-agent-{aid}",
        "status": str(spec.get("status") or "ready"),
        "dept_id": dept_id,
    }


def _instantiate_department(template_id: str, biz_id: str, custom_name: str = "", custom_desc: str = "") -> dict[str, Any]:
    tpl = DEPARTMENT_CATALOG.get(template_id) or DEPARTMENT_CATALOG["custom_lab"]
    dept_id = f"dept-{template_id}-{uuid.uuid4().hex[:6]}"
    mgr = _make_agent(tpl["default_manager"], is_manager=True, dept_id=dept_id)
    workers = [_make_agent(w, is_manager=False, dept_id=dept_id) for w in (tpl.get("default_workers") or [])]
    return {
        "id": dept_id,
        "template_id": tpl["template_id"],
        "name": (custom_name or tpl["name"])[:80],
        "short": tpl["short"],
        "icon": tpl["icon"],
        "color": tpl["color"],
        "category": tpl["category"],
        "description": (custom_desc or tpl["description"])[:400],
        "lightweight_chat": bool(tpl.get("lightweight_chat", False)),
        "default_model": str(tpl.get("default_model") or ""),
        "default_provider": "",
        "memory_store": f"mem-dept-{biz_id}-{dept_id}",
        "manager": mgr,
        "workers": workers,
        "tools": [dict(t) for t in tpl.get("consolidated_tools") or []],
        "handoff_routes": [dict(r) for r in tpl.get("handoff_routes") or []],
        "created_at": int(time.time() * 1000),
    }


def _create_business_record(name: str, description: str = "", preset: str = "personal_uwi", biz_id: str = "") -> dict[str, Any]:
    p = BUSINESS_PRESETS.get(preset) or BUSINESS_PRESETS["personal_uwi"]
    bid = biz_id if (biz_id and _SAFE_ID_RE.fullmatch(biz_id)) else _uid("biz")
    depts = [_instantiate_department(tid, bid) for tid in p["departments"]]
    return {
        "id": bid,
        "name": str(name or p["name"])[:100],
        "description": str(description or p["description"])[:400],
        "preset": p["id"],
        "default_model": "",
        "default_provider": "",
        "allow_global_memory": bool(p.get("allow_global_memory", False)),
        "memory_store": f"mem-biz-{bid}",
        "departments": depts,
        "handoff_log": [],
        "created_at": int(time.time() * 1000),
        "updated_at": int(time.time() * 1000),
    }


def _load_state() -> dict[str, Any]:
    data = _read_json(_db_path())
    if isinstance(data, dict) and isinstance(data.get("businesses"), list) and data["businesses"]:
        return data
    # Seed default workspace with Personal & HES + Research & Learning (UWI) + core starter departments
    default_biz = _create_business_record(
        "My Assimilis HQ",
        "Personal & HES, UWI Research & Learning, and core business operations.",
        preset="personal_uwi",
        biz_id="biz-default",
    )
    state = {"version": 1, "active_business_id": default_biz["id"], "businesses": [default_biz]}
    _write_json(_db_path(), state)
    return state


def _save_state(state: dict[str, Any]) -> None:
    _write_json(_db_path(), state)


def _find_biz(state: dict[str, Any], biz_id: str | None) -> dict[str, Any] | None:
    if not biz_id:
        biz_id = state.get("active_business_id")
    for b in state.get("businesses") or []:
        if b.get("id") == biz_id:
            return b
    return (state.get("businesses") or [None])[0]


def _find_dept(biz: dict[str, Any], dept_id: str | None) -> dict[str, Any] | None:
    if not biz or not dept_id:
        return None
    for d in biz.get("departments") or []:
        if d.get("id") == dept_id or d.get("template_id") == dept_id:
            return d
    return None


def _find_agent(dept: dict[str, Any], agent_id: str | None) -> dict[str, Any] | None:
    if not dept:
        return None
    mgr = dept.get("manager")
    if not agent_id or (mgr and mgr.get("id") == agent_id):
        return mgr
    for w in dept.get("workers") or []:
        if w.get("id") == agent_id:
            return w
    return None


# ---------------------------------------------------------------------------
# 4-Tier Scoped Memory (Private -> Dept Shared -> Business -> Global opt-in)
# ---------------------------------------------------------------------------
def _looks_like_secret(text: str) -> bool:
    try:
        from api.world_memory import looks_like_credential
        return bool(looks_like_credential(text))
    except Exception:
        return bool(re.search(r"(?i)(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|password\s*[:=]\s*\S{4,})", text or ""))


def _mem_path(store_id: str) -> Path:
    if not _SAFE_ID_RE.fullmatch(store_id or ""):
        raise ValueError("Invalid memory store id")
    return _mem_dir() / f"{store_id}.json"


def _mem_read(store_id: str) -> list[dict[str, Any]]:
    raw = _read_json(_mem_path(store_id), default={})
    if isinstance(raw, dict) and isinstance(raw.get("entries"), list):
        return raw["entries"]
    return []


def _mem_write_entry(store_id: str, text: str, *, kind: str = "project", by: str = "", tags: list[str] | None = None) -> dict[str, Any]:
    clean = str(text or "").strip()[:2000]
    if not clean:
        raise ValueError("Memory text is required")
    if _looks_like_secret(clean):
        raise ValueError("Refused: credentials belong in Secrets Vault, not department memory")
    entries = _mem_read(store_id)
    now = int(time.time() * 1000)
    entry = {
        "id": _uid("mem"),
        "text": clean,
        "kind": kind if kind in ("working", "project", "procedural", "episodic") else "project",
        "by": str(by or "")[:80],
        "tags": [str(t)[:32] for t in (tags or []) if t][:8],
        "created": now,
    }
    entries.append(entry)
    entries = entries[-500:]
    _write_json(_mem_path(store_id), {"store": store_id, "entries": entries, "updated": now})
    return entry


def _rank_entries(entries: list[dict[str, Any]], query: str, limit: int) -> list[dict[str, Any]]:
    if not entries or limit <= 0:
        return []
    q_words = {w for w in re.findall(r"[a-z0-9]{2,}", str(query or "").lower())}
    scored = []
    for idx, e in enumerate(entries):
        txt = str(e.get("text") or "").lower()
        overlap = sum(1 for w in q_words if w in txt) if q_words else 0
        scored.append((overlap, e.get("created") or idx, e))
    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return [x[2] for x in scored[:limit]]


def recall_scoped_memory(
    biz: dict[str, Any],
    dept: dict[str, Any],
    agent: dict[str, Any] | None,
    query: str = "",
) -> dict[str, Any]:
    """Fast bounded 4-tier recall (strictly isolated per business)."""
    agent_entries = _rank_entries(_mem_read(agent["memory_store"]), query, 3) if agent else []
    dept_entries = _rank_entries(_mem_read(dept["memory_store"]), query, 4) if dept else []
    biz_entries = _rank_entries(_mem_read(biz["memory_store"]), query, 2) if biz else []
    global_entries = (
        _rank_entries(_mem_read("mem-owner-global"), query, 2)
        if (biz and biz.get("allow_global_memory"))
        else []
    )
    return {
        "agent_private": agent_entries,
        "department_shared": dept_entries,
        "business_shared": biz_entries,
        "owner_global": global_entries,
        "allow_global_memory": bool(biz and biz.get("allow_global_memory")),
    }


# ---------------------------------------------------------------------------
# 3-Level Model Cascade Resolver
# ---------------------------------------------------------------------------
def resolve_agent_model(biz: dict[str, Any], dept: dict[str, Any], agent: dict[str, Any] | None) -> dict[str, Any]:
    """Resolve model cleanly: Agent override -> Dept default -> Business default -> Global preferred + fallback chain."""
    engine = str((agent or {}).get("engine") or "hermes")
    if agent and agent.get("model_override"):
        return {
            "model": agent["model_override"],
            "provider": agent.get("provider_override") or "",
            "source": "agent_override",
            "native_engine": engine,
            "hermes_backbone": True,
        }
    if dept and dept.get("default_model"):
        return {
            "model": dept["default_model"],
            "provider": dept.get("default_provider") or "",
            "source": "department_default",
            "native_engine": engine,
            "hermes_backbone": True,
        }
    if biz and biz.get("default_model"):
        return {
            "model": biz["default_model"],
            "provider": biz.get("default_provider") or "",
            "source": "business_default",
            "native_engine": engine,
            "hermes_backbone": True,
        }
    return {
        "model": "assimilis-hermes",
        "provider": "hermes",
        "source": "global_default",
        "native_engine": engine,
        "hermes_backbone": True,
    }


# ---------------------------------------------------------------------------
# Zero-Token Live Department Metrics (Direct Python/DB Reads)
# ---------------------------------------------------------------------------
def live_metrics_for_department(template_id: str) -> dict[str, Any]:
    """Read live KPIs directly from native engines at 0 LLM tokens."""
    if template_id == "finance_ops":
        try:
            from api import world_erp
            snap, st = world_erp.handle({"op": "state"})
            if st == 200:
                s = snap.get("summary") or {}
                return {
                    "ok": True,
                    "badges": [
                        f"Receivables ${s.get('receivables', 0):,.0f}",
                        f"Stock ${s.get('stock_value', 0):,.0f}",
                        f"Low stock: {s.get('low_stock', 0)}",
                    ],
                    "summary": s,
                }
        except Exception:
            pass
        return {"ok": True, "badges": ["ERP Ready", "GL Balanced"], "summary": {}}

    if template_id == "people_hr":
        try:
            from api import world_hrms
            snap, st = world_hrms.handle({"op": "state"})
            if st == 200:
                s = snap.get("summary") or {}
                return {
                    "ok": True,
                    "badges": [
                        f"Staff: {s.get('active_staff', 0)}",
                        f"Pay runs: {s.get('pending_pay_runs', 0)}",
                        f"Leaves: {s.get('pending_leaves', 0)}",
                    ],
                    "summary": s,
                }
        except Exception:
            pass
        return {"ok": True, "badges": ["HRMS Ready"], "summary": {}}

    if template_id == "sales_comms":
        badges = []
        summary: dict[str, Any] = {}
        try:
            from api import world_chatwoot
            rep, st = world_chatwoot.handle({"op": "report", "days": 7})
            if st == 200:
                r = rep.get("report") or {}
                summary["chatwoot"] = r
                badges.append(f"Open chats: {r.get('open_count', 0)}")
        except Exception:
            pass
        try:
            from api import world_messaging
            snap, st = world_messaging.handle({"op": "state"})
            if st == 200:
                ms = snap.get("summary") or {}
                summary["messaging"] = ms
                badges.append(f"Messages: {ms.get('total_messages', 0)}")
        except Exception:
            pass
        try:
            from api import world_booking
            snap, st = world_booking.handle({"op": "state"})
            if st == 200:
                bks = snap.get("bookings") or []
                summary["bookings"] = len(bks)
                badges.append(f"Bookings: {len(bks)}")
        except Exception:
            pass
        return {"ok": True, "badges": badges or ["Unified Inbox Ready", "CRM Ready"], "summary": summary}

    if template_id == "projects_bi":
        badges = []
        summary = {}
        try:
            from api import world_projects
            snap, st = world_projects.handle({"op": "state"})
            if st == 200:
                projs = snap.get("projects") or []
                pkgs = snap.get("packages") or []
                summary["projects"] = len(projs)
                summary["packages"] = len(pkgs)
                badges.append(f"Projects: {len(projs)}")
                badges.append(f"Tasks: {len(pkgs)}")
        except Exception:
            pass
        try:
            from api import world_superset
            snap = world_superset.handle({"op": "state"})
            tables = snap.get("tables") or []
            summary["bi_tables"] = len(tables)
            badges.append(f"BI Tables: {len(tables)}")
        except Exception:
            pass
        return {"ok": True, "badges": badges or ["Projects & BI Ready"], "summary": summary}

    if template_id == "media_growth":
        badges = []
        summary = {}
        try:
            from api import world_poster
            snap, st = world_poster.handle({"op": "state"})
            if st == 200:
                posters = snap.get("posters") or []
                summary["posters"] = len(posters)
                badges.append(f"Posters: {len(posters)}")
        except Exception:
            pass
        try:
            from api import world_seo
            snap, st = world_seo.handle({"op": "history"})
            if st == 200:
                runs = snap.get("runs") or snap.get("history") or []
                summary["seo_audits"] = len(runs)
                badges.append(f"SEO Audits: {len(runs)}")
        except Exception:
            pass
        return {"ok": True, "badges": badges or ["Design & Video Studio Ready"], "summary": summary}

    if template_id == "personal_hes":
        badges = ["Direct Chat Ready"]
        summary = {}
        try:
            from api import world_promises
            snap, st = world_promises.handle({"op": "list"})
            if st == 200:
                items = snap.get("promises") or snap.get("items") or []
                open_p = sum(1 for x in items if isinstance(x, dict) and x.get("status") not in ("done", "completed", "cancelled"))
                summary["open_promises"] = open_p
                badges.append(f"Promises: {open_p}")
        except Exception:
            pass
        badges.append("HES E→SSS+")
        return {"ok": True, "badges": badges, "summary": summary}

    if template_id == "research_learning":
        return {"ok": True, "badges": ["UWI Studio", "Graph · Math · Circuits · Quiz"], "summary": {}}

    if template_id == "it_engineering":
        return {"ok": True, "badges": ["OpenCode Ready", "ARCI Sandbox", "Swarm QA"], "summary": {}}

    return {"ok": True, "badges": ["MCP · API · Swarm Lab"], "summary": {}}


def build_manager_brief(biz: dict[str, Any], dept: dict[str, Any], agent: dict[str, Any], query: str = "") -> dict[str, Any]:
    """Assemble ultra-compact, token-efficient context for a Department Manager or Worker."""
    mem = recall_scoped_memory(biz, dept, agent, query)
    model_info = resolve_agent_model(biz, dept, agent)
    metrics = live_metrics_for_department(dept["template_id"])

    if dept.get("lightweight_chat") and agent.get("is_manager"):
        # Personal & HES everyday chat: keep prompt ultra-lightweight!
        mem_lines = [f"- [{scope}] {e['text']}" for scope, items in (
            ("private", mem["agent_private"]),
            ("dept", mem["department_shared"]),
            ("global", mem["owner_global"]),
        ) for e in items]
        prompt = (
            f"[Assimilis · {dept['name']} · {agent['name']}]\n"
            f"{agent.get('instructions') or 'Respond naturally and helpfully.'}\n"
            + ("Relevant memory:\n" + "\n".join(mem_lines) + "\n" if mem_lines else "")
        )
        return {"prompt_prefix": prompt.strip(), "model": model_info, "memory": mem, "metrics": metrics}

    worker_lines = []
    for w in dept.get("workers") or []:
        wm = resolve_agent_model(biz, dept, w)
        worker_lines.append(
            f"- {w['name']} ({w['role']}) | engine={w['engine']} | model={wm['model']} | tools={','.join(w.get('tools') or [])}"
            + (" | can_boot_swarm" if w.get("can_boot_swarm") else "")
        )
    route_lines = [f"- -> {r['to']}: {r['label']}" for r in (dept.get("handoff_routes") or [])]
    mem_lines = [f"- [{scope}] {e['text']}" for scope, items in (
        ("private", mem["agent_private"]),
        ("dept_shared", mem["department_shared"]),
        ("business", mem["business_shared"]),
        ("global", mem["owner_global"]),
    ) for e in items]

    prompt = (
        f"[Business: {biz['name']} | Department: {dept['name']} | Agent: {agent['name']} ({agent['role']})]\n"
        f"Instructions: {agent.get('instructions') or 'Execute accurately using department tools.'}\n"
        f"Live 0-Token KPIs: {' | '.join(metrics.get('badges') or [])}\n"
        + ("Department Workers:\n" + "\n".join(worker_lines) + "\n" if worker_lines and agent.get("is_manager") else "")
        + ("Hardcoded Cross-Dept Handoffs:\n" + "\n".join(route_lines) + "\n" if route_lines else "")
        + ("Scoped Memory:\n" + "\n".join(mem_lines) + "\n" if mem_lines else "")
    )
    return {"prompt_prefix": prompt.strip(), "model": model_info, "memory": mem, "metrics": metrics}


def execute_cross_dept_handoff(
    biz: dict[str, Any],
    from_dept: dict[str, Any],
    to_dept: dict[str, Any],
    kind: str,
    note: str = "",
) -> dict[str, Any]:
    """Execute a deterministic 0-token cross-department handoff and record distilled output in target dept memory."""
    src_metrics = live_metrics_for_department(from_dept["template_id"])
    dst_metrics = live_metrics_for_department(to_dept["template_id"])
    summary_text = (
        f"Handoff ({kind or 'sync'}) from {from_dept['name']} -> {to_dept['name']}: "
        + (note.strip() if note and note.strip() else " | ".join(src_metrics.get("badges") or ["ok"]))
    )
    mem_entry = _mem_write_entry(
        to_dept["memory_store"],
        summary_text,
        kind="episodic",
        by=f"handoff:{from_dept['template_id']}",
        tags=["handoff", from_dept["template_id"], kind or "sync"],
    )
    event = {
        "id": _uid("handoff"),
        "from_dept_id": from_dept["id"],
        "from_template": from_dept["template_id"],
        "from_name": from_dept["name"],
        "to_dept_id": to_dept["id"],
        "to_template": to_dept["template_id"],
        "to_name": to_dept["name"],
        "kind": kind or "sync",
        "summary": summary_text,
        "source_metrics": src_metrics,
        "target_metrics": dst_metrics,
        "memory_entry_id": mem_entry["id"],
        "tokens_used": 0,
        "at": int(time.time() * 1000),
    }
    biz.setdefault("handoff_log", []).append(event)
    biz["handoff_log"] = biz["handoff_log"][-50:]
    biz["updated_at"] = event["at"]
    return event


# ---------------------------------------------------------------------------
# Unified API Handler (/api/world/departments)
# ---------------------------------------------------------------------------
def handle(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "list_businesses").strip()

    if op == "catalog":
        return {
            "departments": list(DEPARTMENT_CATALOG.values()),
            "presets": list(BUSINESS_PRESETS.values()),
        }, 200

    with _LOCK:
        state = _load_state()

        if op == "list_businesses":
            active = _find_biz(state, body.get("business_id"))
            summaries = []
            for b in state["businesses"]:
                summaries.append({
                    "id": b["id"],
                    "name": b["name"],
                    "description": b.get("description") or "",
                    "preset": b.get("preset") or "custom",
                    "allow_global_memory": bool(b.get("allow_global_memory")),
                    "department_count": len(b.get("departments") or []),
                    "departments": [
                        {
                            "id": d["id"],
                            "template_id": d["template_id"],
                            "name": d["name"],
                            "icon": d["icon"],
                            "color": d["color"],
                            "worker_count": len(d.get("workers") or []),
                            "metrics": live_metrics_for_department(d["template_id"]),
                        }
                        for d in (b.get("departments") or [])
                    ],
                })
            return {
                "active_business_id": active["id"] if active else None,
                "businesses": summaries,
                "active_business": _enrich_business(active) if active else None,
            }, 200

        if op == "get_business":
            biz = _find_biz(state, body.get("business_id"))
            if not biz:
                return {"error": "Business not found"}, 404
            if body.get("set_active"):
                state["active_business_id"] = biz["id"]
                _save_state(state)
            return {"business": _enrich_business(biz)}, 200

        if op == "create_business":
            name = str(body.get("name") or "").strip()
            if not name:
                return {"error": "Business name is required"}, 400
            preset = str(body.get("preset") or "small_business")
            desc = str(body.get("description") or "").strip()
            biz = _create_business_record(name, desc, preset=preset)
            if "allow_global_memory" in body:
                biz["allow_global_memory"] = bool(body["allow_global_memory"])
            state["businesses"].append(biz)
            state["active_business_id"] = biz["id"]
            _save_state(state)
            return {"business": _enrich_business(biz)}, 200

        if op == "update_business":
            biz = _find_biz(state, body.get("business_id"))
            if not biz:
                return {"error": "Business not found"}, 404
            if body.get("name"):
                biz["name"] = str(body["name"]).strip()[:100]
            if "description" in body:
                biz["description"] = str(body["description"] or "")[:400]
            if "default_model" in body:
                biz["default_model"] = str(body["default_model"] or "").strip()[:120]
            if "default_provider" in body:
                biz["default_provider"] = str(body["default_provider"] or "").strip()[:60]
            if "allow_global_memory" in body:
                biz["allow_global_memory"] = bool(body["allow_global_memory"])
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"business": _enrich_business(biz)}, 200

        if op == "delete_business":
            bid = str(body.get("business_id") or "")
            if len(state["businesses"]) <= 1:
                return {"error": "Cannot delete the only business workspace"}, 400
            before = len(state["businesses"])
            state["businesses"] = [b for b in state["businesses"] if b.get("id") != bid]
            if len(state["businesses"]) == before:
                return {"error": "Business not found"}, 404
            if state.get("active_business_id") == bid:
                state["active_business_id"] = state["businesses"][0]["id"]
            _save_state(state)
            return {"deleted": True, "active_business_id": state["active_business_id"]}, 200

        biz = _find_biz(state, body.get("business_id"))
        if not biz:
            return {"error": "Business not found"}, 404

        if op == "spawn_department":
            tid = str(body.get("template_id") or "").strip()
            if tid not in DEPARTMENT_CATALOG:
                return {"error": f"Unknown department template '{tid}'"}, 400
            if not body.get("allow_duplicate"):
                existing = next((d for d in biz["departments"] if d["template_id"] == tid), None)
                if existing:
                    return {"department": _enrich_department(biz, existing), "already_exists": True}, 200
            dept = _instantiate_department(
                tid,
                biz["id"],
                custom_name=str(body.get("name") or "").strip(),
                custom_desc=str(body.get("description") or "").strip(),
            )
            biz["departments"].append(dept)
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"department": _enrich_department(biz, dept), "business": _enrich_business(biz)}, 200

        if op == "remove_department":
            did = str(body.get("department_id") or "")
            before = len(biz["departments"])
            biz["departments"] = [d for d in biz["departments"] if d["id"] != did]
            if len(biz["departments"]) == before:
                return {"error": "Department not found"}, 404
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"removed": True, "business": _enrich_business(biz)}, 200

        dept = _find_dept(biz, body.get("department_id") or body.get("template_id"))

        if op == "update_department":
            if not dept:
                return {"error": "Department not found"}, 404
            if body.get("name"):
                dept["name"] = str(body["name"]).strip()[:80]
            if "description" in body:
                dept["description"] = str(body["description"] or "")[:400]
            if "default_model" in body:
                dept["default_model"] = str(body["default_model"] or "").strip()[:120]
            if "default_provider" in body:
                dept["default_provider"] = str(body["default_provider"] or "").strip()[:60]
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"department": _enrich_department(biz, dept)}, 200

        if op == "department_snapshot":
            if not dept:
                return {"error": "Department not found"}, 404
            return {"department": _enrich_department(biz, dept)}, 200

        if op == "add_worker":
            if not dept:
                return {"error": "Department not found"}, 404
            worker = _make_agent(body.get("worker") if isinstance(body.get("worker"), dict) else body, is_manager=False, dept_id=dept["id"])
            dept.setdefault("workers", []).append(worker)
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"worker": worker, "department": _enrich_department(biz, dept)}, 200

        if op == "update_worker":
            if not dept:
                return {"error": "Department not found"}, 404
            agent = _find_agent(dept, body.get("agent_id"))
            if not agent:
                return {"error": "Agent not found"}, 404
            for field in ("name", "role", "engine", "model_override", "provider_override", "instructions", "session_id", "status"):
                if field in body and body[field] is not None:
                    agent[field] = str(body[field]).strip()
            if "can_boot_swarm" in body:
                agent["can_boot_swarm"] = bool(body["can_boot_swarm"])
            if "share_to_dept_memory" in body:
                agent["share_to_dept_memory"] = bool(body["share_to_dept_memory"])
            if isinstance(body.get("tools"), list):
                agent["tools"] = [str(t) for t in body["tools"] if t][:24]
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {
                "agent": agent,
                "resolved_model": resolve_agent_model(biz, dept, agent),
                "department": _enrich_department(biz, dept),
            }, 200

        if op == "remove_worker":
            if not dept:
                return {"error": "Department not found"}, 404
            aid = str(body.get("agent_id") or "")
            before = len(dept.get("workers") or [])
            dept["workers"] = [w for w in (dept.get("workers") or []) if w.get("id") != aid]
            if len(dept["workers"]) == before:
                return {"error": "Worker not found"}, 404
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"removed": True, "department": _enrich_department(biz, dept)}, 200

        if op == "resolve_model":
            if not dept:
                return {"error": "Department not found"}, 404
            agent = _find_agent(dept, body.get("agent_id"))
            return {"resolved": resolve_agent_model(biz, dept, agent)}, 200

        if op == "memory_write":
            scope = str(body.get("scope") or "department").lower()
            text = str(body.get("text") or "").strip()
            kind = str(body.get("kind") or "project")
            tags = body.get("tags") if isinstance(body.get("tags"), list) else []
            by = str(body.get("by") or "owner")
            if scope == "agent":
                if not dept:
                    return {"error": "Department required for agent memory"}, 400
                agent = _find_agent(dept, body.get("agent_id"))
                if not agent:
                    return {"error": "Agent not found"}, 404
                store_id = agent["memory_store"]
                by = agent["name"]
            elif scope == "department":
                if not dept:
                    return {"error": "Department not found"}, 404
                store_id = dept["memory_store"]
            elif scope == "business":
                store_id = biz["memory_store"]
            elif scope == "global":
                store_id = "mem-owner-global"
            else:
                return {"error": "Scope must be agent, department, business, or global"}, 400
            try:
                entry = _mem_write_entry(store_id, text, kind=kind, by=by, tags=tags)
            except ValueError as exc:
                return {"error": str(exc)}, 400
            # Optional auto-share distilled finding from agent private -> department shared memory
            shared_entry = None
            if scope == "agent" and body.get("also_share_to_department") and dept:
                agent = _find_agent(dept, body.get("agent_id"))
                if agent and agent.get("share_to_dept_memory", True):
                    shared_entry = _mem_write_entry(
                        dept["memory_store"],
                        f"[{agent['name']}] {text}",
                        kind=kind,
                        by=agent["name"],
                        tags=list(tags) + ["shared"],
                    )
            return {"stored": True, "scope": scope, "store": store_id, "entry": entry, "shared_entry": shared_entry}, 200

        if op == "memory_recall":
            if not dept:
                return {"error": "Department not found"}, 404
            agent = _find_agent(dept, body.get("agent_id"))
            query = str(body.get("query") or "")
            return recall_scoped_memory(biz, dept, agent, query), 200

        if op == "manager_brief":
            if not dept:
                return {"error": "Department not found"}, 404
            agent = _find_agent(dept, body.get("agent_id")) or dept["manager"]
            query = str(body.get("query") or "")
            return build_manager_brief(biz, dept, agent, query), 200

        if op == "handoff":
            from_dept = _find_dept(biz, body.get("from_department_id") or body.get("from_template"))
            to_dept = _find_dept(biz, body.get("to_department_id") or body.get("to_template"))
            if not from_dept:
                return {"error": "Source department not found in this business"}, 404
            if not to_dept:
                # Auto-spawn target built-in department if requested
                target_tpl = str(body.get("to_template") or "")
                if body.get("auto_spawn") and target_tpl in DEPARTMENT_CATALOG:
                    to_dept = _instantiate_department(target_tpl, biz["id"])
                    biz["departments"].append(to_dept)
                else:
                    return {"error": "Target department not found in this business"}, 404
            event = execute_cross_dept_handoff(
                biz,
                from_dept,
                to_dept,
                kind=str(body.get("kind") or "sync"),
                note=str(body.get("note") or ""),
            )
            _save_state(state)
            return {"ok": True, "handoff": event, "business": _enrich_business(biz)}, 200

        if op == "batch_brief":
            raw_ids = body.get("department_ids")
            query = str(body.get("query") or "")
            targets = []
            if isinstance(raw_ids, list) and raw_ids:
                for did in raw_ids:
                    d = _find_dept(biz, str(did))
                    if d and d not in targets:
                        targets.append(d)
            else:
                targets = list(biz.get("departments") or [])
            briefs = {}
            for d in targets:
                mgr = d.get("manager")
                if mgr:
                    briefs[d["id"]] = build_manager_brief(biz, d, mgr, query)
            return {"ok": True, "business_id": biz["id"], "count": len(briefs), "briefs": briefs}, 200

        if op == "collab_invite":
            role = str(body.get("role") or "editor").lower()
            if role not in ("viewer", "editor", "collaborator", "peer_assimilis"):
                role = "editor"
            label = str(body.get("label") or ("Peer Assimilis" if role == "peer_assimilis" else "Teammate"))[:80]
            allowed_depts = body.get("allowed_departments")
            if not isinstance(allowed_depts, list) or not allowed_depts:
                allowed_depts = ["*"]
            else:
                allowed_depts = [str(x)[:80] for x in allowed_depts if x][:30]
            now = int(time.time() * 1000)
            ttl_hours = max(1, min(720, int(body.get("ttl_hours") or 168)))
            code = f"asim-{biz['id'][-6:]}-{uuid.uuid4().hex[:10]}"
            invite = {
                "id": _uid("inv"),
                "code": code,
                "label": label,
                "role": role,
                "allowed_departments": allowed_depts,
                "canvas_id": f"biz_canvas_{biz['id']}",
                "created_at": now,
                "expires_at": now + ttl_hours * 3600 * 1000,
                "revoked": False,
            }
            biz.setdefault("collab_invites", []).append(invite)
            biz["collab_invites"] = biz["collab_invites"][-40:]
            biz["updated_at"] = now
            _save_state(state)
            return {"ok": True, "invite": invite}, 200

        if op == "collab_join":
            code = str(body.get("code") or "").strip()
            actor_name = str(body.get("actor_name") or "Collaborator").strip()[:80]
            actor_kind = str(body.get("actor_kind") or "human").lower()
            if actor_kind not in ("human", "assimilis_peer"):
                actor_kind = "human"
            now = int(time.time() * 1000)
            matched_biz = None
            matched_inv = None
            for b in state.get("businesses") or []:
                for inv in b.get("collab_invites") or []:
                    if inv.get("code") == code and not inv.get("revoked") and (inv.get("expires_at") or 0) > now:
                        matched_biz = b
                        matched_inv = inv
                        break
                if matched_biz:
                    break
            if not matched_biz or not matched_inv:
                return {"error": "Invalid, revoked, or expired collaboration invite code"}, 404
            peer = {
                "id": _uid("peer"),
                "invite_id": matched_inv["id"],
                "name": actor_name,
                "kind": "assimilis_peer" if (actor_kind == "assimilis_peer" or matched_inv["role"] == "peer_assimilis") else "human",
                "role": matched_inv["role"],
                "allowed_departments": list(matched_inv.get("allowed_departments") or ["*"]),
                "endpoint": str(body.get("endpoint") or "")[:200],
                "joined_at": now,
                "last_seen": now,
                "status": "online",
            }
            matched_biz.setdefault("collaborators", []).append(peer)
            matched_biz["collaborators"] = matched_biz["collaborators"][-60:]
            matched_biz["updated_at"] = now
            _save_state(state)
            allowed = set(peer["allowed_departments"])
            scoped_depts = [
                d for d in (matched_biz.get("departments") or [])
                if "*" in allowed or d["id"] in allowed or d["template_id"] in allowed
            ]
            return {
                "ok": True,
                "collaborator": peer,
                "business_id": matched_biz["id"],
                "business_name": matched_biz["name"],
                "canvas_id": matched_inv.get("canvas_id") or f"biz_canvas_{matched_biz['id']}",
                "departments": [{"id": d["id"], "template_id": d["template_id"], "name": d["name"]} for d in scoped_depts],
            }, 200

        if op == "collab_presence":
            actor_id = str(body.get("actor_id") or "owner").strip()[:80]
            actor_name = str(body.get("actor_name") or "Owner").strip()[:80]
            actor_kind = str(body.get("actor_kind") or "human").lower()
            now = int(time.time() * 1000)
            presence = biz.setdefault("presence", {})
            presence[actor_id] = {
                "actor_id": actor_id,
                "actor_name": actor_name,
                "actor_kind": "assimilis_peer" if actor_kind == "assimilis_peer" else "human",
                "department_id": str(body.get("department_id") or ""),
                "view": str(body.get("view") or "dashboard"),
                "status": str(body.get("status") or "active")[:80],
                "cursor": body.get("cursor") if isinstance(body.get("cursor"), dict) else None,
                "at": now,
            }
            # Prune stale presence (> 10 minutes old)
            cutoff = now - 10 * 60 * 1000
            biz["presence"] = {k: v for k, v in presence.items() if (v.get("at") or 0) >= cutoff}
            _save_state(state)
            return {"ok": True, "presence": list(biz["presence"].values())}, 200

        if op == "collab_list":
            now = int(time.time() * 1000)
            invites = [i for i in (biz.get("collab_invites") or []) if not i.get("revoked") and (i.get("expires_at") or 0) > now]
            collaborators = list(biz.get("collaborators") or [])
            presence = list((biz.get("presence") or {}).values())
            return {
                "ok": True,
                "business_id": biz["id"],
                "canvas_id": f"biz_canvas_{biz['id']}",
                "invites": invites,
                "collaborators": collaborators,
                "presence": presence,
            }, 200

        if op == "collab_revoke":
            target_id = str(body.get("id") or "")
            revoked = False
            for inv in biz.get("collab_invites") or []:
                if inv.get("id") == target_id or inv.get("code") == target_id:
                    inv["revoked"] = True
                    revoked = True
            before = len(biz.get("collaborators") or [])
            biz["collaborators"] = [c for c in (biz.get("collaborators") or []) if c.get("id") != target_id and c.get("invite_id") != target_id]
            if len(biz["collaborators"]) != before:
                revoked = True
            if not revoked:
                return {"error": "Invite or collaborator not found"}, 404
            biz["updated_at"] = int(time.time() * 1000)
            _save_state(state)
            return {"ok": True, "revoked": True}, 200

    return {"error": f"Unknown op '{op}'"}, 400


def _enrich_department(biz: dict[str, Any], dept: dict[str, Any]) -> dict[str, Any]:
    out = json.loads(json.dumps(dept))
    out["metrics"] = live_metrics_for_department(dept["template_id"])
    if out.get("manager"):
        out["manager"]["resolved_model"] = resolve_agent_model(biz, dept, dept["manager"])
    for w in out.get("workers") or []:
        w["resolved_model"] = resolve_agent_model(biz, dept, w)
    out["memory_counts"] = {
        "department": len(_mem_read(dept["memory_store"])),
        "business": len(_mem_read(biz["memory_store"])),
        "global": len(_mem_read("mem-owner-global")) if biz.get("allow_global_memory") else 0,
    }
    return out


def _enrich_business(biz: dict[str, Any]) -> dict[str, Any]:
    out = json.loads(json.dumps(biz))
    out["departments"] = [_enrich_department(biz, d) for d in (biz.get("departments") or [])]
    out["collaborator_count"] = len(biz.get("collaborators") or [])
    out["active_presence"] = list((biz.get("presence") or {}).values())
    return out
