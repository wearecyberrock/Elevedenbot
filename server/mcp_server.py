#!/usr/bin/env python3
"""
Hermes WebUI MCP Server — exposes project and session management
as MCP tools for any MCP-compatible agent.

Option A rewrite (2026-05-08): imports api.models and api.profiles
directly from the webui codebase, using canonical helpers for
locking, profile scoping, index consistency, and validation.

    pip install "mcp>=1.28,<2"   # one-time setup
    python3 mcp_server.py # start via stdio

MCP config for Hermes Agent (add to config.yaml):
    mcp_servers:
      hermes-webui:
        command: /path/to/venv/bin/python3
        args: [/path/to/hermes-webui/mcp_server.py]
        env:
          HERMES_WEBUI_PASSWORD: your_password

Profile override (optional):
        args: [/path/to/hermes-webui/mcp_server.py, --profile, myprofile]

AI-authoring disclosure: this file was rewritten by MILO (Hermes Agent)
under human direction, per maintainer guidelines for #1616.
"""

import argparse
import json
import os
import re
import sys
import time
import uuid
from pathlib import Path

import asyncio
from dataclasses import dataclass
from typing import Any

_MCP_SDK_MODE = "stdlib"
stdio_server = None
Server = None
MCPServer = None

try:
    from mcp.types import Tool, TextContent  # type: ignore
    try:
        from mcp.server import Server as _McpV1Server  # type: ignore
        from mcp.server.stdio import stdio_server as _stdio_v1  # type: ignore
        if hasattr(_McpV1Server, "list_tools"):
            Server = _McpV1Server
            stdio_server = _stdio_v1
            _MCP_SDK_MODE = "v1"
    except Exception:
        pass
    if _MCP_SDK_MODE == "stdlib":
        try:
            from mcp.server import MCPServer as _McpV2Server  # type: ignore
            MCPServer = _McpV2Server
            _MCP_SDK_MODE = "v2"
        except Exception:
            pass
except Exception:
    @dataclass
    class Tool:  # type: ignore[no-redef]
        name: str
        description: str
        inputSchema: dict[str, Any]

        def model_dump(self) -> dict[str, Any]:
            return {"name": self.name, "description": self.description, "inputSchema": self.inputSchema}

    @dataclass
    class TextContent:  # type: ignore[no-redef]
        type: str
        text: str

        def model_dump(self) -> dict[str, Any]:
            return {"type": self.type, "text": self.text}


class _CompatServer:
    """Fallback Server adapter supporting .list_tools() and .call_tool() decorators."""
    def __init__(self, name: str):
        self.name = name
        self._list_tools_fn = None
        self._call_tool_fn = None

    def list_tools(self):
        def _dec(fn):
            self._list_tools_fn = fn
            return fn
        return _dec

    def call_tool(self):
        def _dec(fn):
            self._call_tool_fn = fn
            return fn
        return _dec

    def create_initialization_options(self) -> dict[str, Any]:
        return {}


# ── Ensure the repo root is on sys.path so api.* imports work ─────────────
_REPO_ROOT = Path(__file__).parent.resolve()
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

# ── CLI: optional --profile override ──────────────────────────────────────
_profile_arg: str | None = None
_parser = argparse.ArgumentParser(add_help=False)
_parser.add_argument("--profile", type=str, default=None)
_args, _unknown = _parser.parse_known_args()
_profile_arg = _args.profile

# ── Import webui canonical modules (after path setup) ─────────────────────
import api.config as _cfg
from api.config import (
    STATE_DIR, SESSION_DIR, SESSION_INDEX_FILE, PROJECTS_FILE, HOME,
)
from api.models import load_projects, save_projects
from api.profiles import get_active_profile_name, _is_root_profile, _profiles_match

# ── Apply --profile override before any module uses get_active_profile_name
if _profile_arg is not None:
    import api.profiles as _profiles
    _profiles._active_profile = _profile_arg

# ── API auth state ─────────────────────────────────────────────────────────
WEBUI_HOST = os.environ.get("HERMES_WEBUI_HOST", "127.0.0.1")
WEBUI_PORT = os.environ.get("HERMES_WEBUI_PORT", "8787")
WEBUI_URL = f"http://{WEBUI_HOST}:{WEBUI_PORT}"
_auth_cookie: str | None = None
_auth_expires: float = 0  # unix timestamp after which we re-auth

server = Server("hermes-webui") if (_MCP_SDK_MODE == "v1" and Server is not None) else _CompatServer("hermes-webui")


# ═══════════════════════════════════════════════════════════════════════════
#  Helpers — filesystem (project CRUD via canonical api.models)
# ═══════════════════════════════════════════════════════════════════════════

def _active_profile() -> str:
    """Shorthand for the current profile name (--profile or auto-detected)."""
    return get_active_profile_name() or 'default'


def _validate_color(color: str | None) -> str | None:
    """Return an error string if color is invalid, else None."""
    if color is not None and not re.match(r"^#[0-9a-fA-F]{3,8}$", color):
        return "Invalid color format (use #RGB, #RRGGBB, or #RRGGBBAA)"
    return None


def _load_index() -> list:
    """Read the session index. Falls back to empty list on failure."""
    if not SESSION_INDEX_FILE.exists():
        return []
    try:
        return json.loads(SESSION_INDEX_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _session_compact(row: dict) -> dict:
    """Lightweight compact representation of a session index entry."""
    return {
        "session_id": row.get("session_id"),
        "title": row.get("title"),
        "project_id": row.get("project_id"),
        "workspace": row.get("workspace"),
        "model": row.get("model"),
        "message_count": row.get("message_count", 0),
        "source_tag": row.get("source_tag"),
        "is_cli_session": row.get("is_cli_session", False),
        "profile": row.get("profile"),
    }


# ═══════════════════════════════════════════════════════════════════════════
#  Helpers — HTTP API (for mutations that need cache sync)
# ═══════════════════════════════════════════════════════════════════════════

def _api_password() -> str | None:
    """Return the plaintext webui password from HERMES_WEBUI_PASSWORD, or None.

    settings.json stores only the bcrypt hash, which the login endpoint cannot
    accept — it calls verify_password(plaintext) against the stored hash. So
    there's no usable fallback when the env var is unset; the MCP simply runs
    in unauthenticated mode and any auth-protected mutation will fail clearly
    with the server's 401 instead of silently sending an unusable hash.
    """
    pw = os.environ.get("HERMES_WEBUI_PASSWORD", "").strip()
    return pw or None


def _api_auth() -> str | None:
    """Authenticate and return cookie value, or None if auth disabled/fails."""
    global _auth_cookie, _auth_expires

    pw = _api_password()
    if not pw:
        return None  # auth not enabled — API calls will fail anyway

    # Reuse cookie if still valid (25 days — server issues 30-day cookies)
    if _auth_cookie and time.time() < _auth_expires:
        return _auth_cookie

    import urllib.request

    try:
        req = urllib.request.Request(
            f"{WEBUI_URL}/api/auth/login",
            data=json.dumps({"password": pw}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        resp = urllib.request.urlopen(req, timeout=5)
        cookie = resp.headers.get("Set-Cookie", "")
        if cookie:
            _auth_cookie = cookie.split(";")[0]  # "hermes_session=VALUE; ..."
            _auth_expires = time.time() + 25 * 86400  # 25 days
            return _auth_cookie
    except Exception:
        _auth_cookie = None
    return None


def _api_post(endpoint: str, body: dict) -> dict:
    """POST to webui API with auth cookie. Returns parsed JSON response."""
    import urllib.request
    import urllib.error

    cookie = _api_auth()
    headers = {"Content-Type": "application/json"}
    if cookie:
        headers["Cookie"] = cookie

    try:
        req = urllib.request.Request(
            f"{WEBUI_URL}{endpoint}",
            data=json.dumps(body).encode(),
            headers=headers,
            method="POST",
        )
        resp = urllib.request.urlopen(req, timeout=5)
        return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        err_body = json.loads(e.read())
        return {"error": f"API {e.code}: {err_body.get('error', 'unknown')}"}
    except Exception as e:
        return {"error": f"API unreachable: {e}"}


# ═══════════════════════════════════════════════════════════════════════════
#  Tool handlers — read-only (filesystem, profile-aware)
# ═══════════════════════════════════════════════════════════════════════════

async def handle_list_projects(_arguments: dict) -> list[TextContent]:
    """List all projects with session counts, scoped to active profile."""
    projects = load_projects()
    active = _active_profile()
    index = _load_index()

    # Session counts per project (from index)
    counts: dict[str, int] = {}
    for s in index:
        pid = s.get("project_id")
        if pid:
            counts[pid] = counts.get(pid, 0) + 1

    result = []
    for p in projects:
        # Profile filter: legacy untagged rows are treated as 'default' by
        # _profiles_match, so non-root profiles correctly hide them.
        if not _profiles_match(p.get("profile"), active):
            continue
        entry = dict(p)
        entry["session_count"] = counts.get(p["project_id"], 0)
        result.append(entry)

    return [TextContent(type="text", text=json.dumps(result, ensure_ascii=False, indent=2))]


async def handle_list_sessions(arguments: dict) -> list[TextContent]:
    """List sessions, optionally filtered by project or unassigned status."""
    project_id = arguments.get("project_id")
    unassigned = arguments.get("unassigned", False)
    limit = max(1, min(500, arguments.get("limit", 50)))
    active = _active_profile()

    index = _load_index()
    sessions = [_session_compact(s) for s in index if s.get("session_id")]

    # Filter by profile: legacy untagged rows are treated as 'default' by
    # _profiles_match (canonical convention), so non-root profiles hide them.
    sessions = [s for s in sessions if _profiles_match(s.get("profile"), active)]

    if unassigned:
        sessions = [s for s in sessions if not s["project_id"]]
    elif project_id:
        sessions = [s for s in sessions if s["project_id"] == project_id]

    sessions = sessions[:limit]
    return [TextContent(type="text", text=json.dumps(sessions, ensure_ascii=False, indent=2))]


# ═══════════════════════════════════════════════════════════════════════════
#  Tool handlers — project CRUD (canonical helpers, profile-scoped)
# ═══════════════════════════════════════════════════════════════════════════

async def handle_create_project(arguments: dict) -> list[TextContent]:
    """Create a new project (profile-scoped, exact-match title collision)."""
    name = arguments.get("name", "").strip()[:128]
    if not name:
        return [TextContent(type="text", text=json.dumps(
            {"error": "name is required"}, ensure_ascii=False))]

    color = arguments.get("color")
    color_err = _validate_color(color)
    if color_err:
        return [TextContent(type="text", text=json.dumps(
            {"error": color_err}, ensure_ascii=False))]

    active = _active_profile()
    projects = load_projects()

    # Title collision: exact match (consistent with ensure_cron_project)
    if any(p.get("name") == name and _profiles_match(p.get("profile"), active)
           for p in projects):
        return [TextContent(type="text", text=json.dumps(
            {"error": f"Project '{name}' already exists"}, ensure_ascii=False))]

    proj = {
        "project_id": uuid.uuid4().hex[:12],
        "name": name,
        "color": color,
        "profile": active,
        "created_at": time.time(),
    }
    projects.append(proj)
    save_projects(projects)

    proj["session_count"] = 0
    return [TextContent(type="text", text=json.dumps(proj, ensure_ascii=False, indent=2))]


async def handle_rename_project(arguments: dict) -> list[TextContent]:
    """Rename a project and optionally change its color (profile-checked)."""
    project_id = arguments.get("project_id")
    name = arguments.get("name", "").strip()[:128]
    if not project_id or not name:
        return [TextContent(type="text", text=json.dumps(
            {"error": "project_id and name are required"}, ensure_ascii=False))]

    color = arguments.get("color")
    color_err = _validate_color(color)
    if color_err:
        return [TextContent(type="text", text=json.dumps(
            {"error": color_err}, ensure_ascii=False))]

    active = _active_profile()
    projects = load_projects()
    proj = next((p for p in projects if p["project_id"] == project_id), None)
    if not proj:
        return [TextContent(type="text", text=json.dumps(
            {"error": "Project not found"}, ensure_ascii=False))]

    # #1614: profile ownership check
    if not _profiles_match(proj.get("profile"), active):
        return [TextContent(type="text", text=json.dumps(
            {"error": "Project not found"}, ensure_ascii=False))]

    proj["name"] = name
    if color is not None:
        proj["color"] = color
    save_projects(projects)
    return [TextContent(type="text", text=json.dumps(proj, ensure_ascii=False, indent=2))]


async def handle_delete_project(arguments: dict) -> list[TextContent]:
    """Delete a project and unassign all its sessions (profile-checked)."""
    project_id = arguments.get("project_id")
    if not project_id:
        return [TextContent(type="text", text=json.dumps(
            {"error": "project_id is required"}, ensure_ascii=False))]

    active = _active_profile()
    projects = load_projects()
    proj = next((p for p in projects if p["project_id"] == project_id), None)
    if not proj:
        return [TextContent(type="text", text=json.dumps(
            {"error": "Project not found"}, ensure_ascii=False))]

    # #1614: profile ownership check
    if not _profiles_match(proj.get("profile"), active):
        return [TextContent(type="text", text=json.dumps(
            {"error": "Project not found"}, ensure_ascii=False))]

    projects = [p for p in projects if p["project_id"] != project_id]
    save_projects(projects)

    # Unassign sessions only when we can do it cache-safely via the HTTP API.
    # The previous filesystem fallback wrote session_data directly with
    # os.replace(), which bypassed _write_session_index() in api/models.py
    # and left _index.json holding the stale project_id — a running WebUI
    # would still group those sessions under the deleted project until a
    # subsequent re-compact. Even calling Session.save() in-process would
    # not help because the WebUI's SESSIONS dict cache (a separate process)
    # still has the old project_id and overwrites our update on its next
    # save. The HTTP API is the only cache-safe path; without auth we
    # refuse and surface the limitation so the operator can act.
    has_auth = bool(_api_password())
    if not has_auth:
        return [TextContent(type="text", text=json.dumps({
            "ok": True,
            "deleted": proj["name"],
            "unassigned_sessions": 0,
            "warning": "Set HERMES_WEBUI_PASSWORD to unassign sessions; "
                       "without auth the session index cannot be safely "
                       "updated and direct filesystem writes would cause "
                       "index drift in a running WebUI.",
        }, ensure_ascii=False))]

    unassigned = 0
    if SESSION_DIR.exists():
        for p in SESSION_DIR.glob("*.json"):
            if p.name.startswith("_"):
                continue
            try:
                session_data = json.loads(p.read_text(encoding="utf-8"))
                if session_data.get("project_id") == project_id:
                    sid = p.stem
                    result = _api_post("/api/session/move",
                                       {"session_id": sid, "project_id": None})
                    if "ok" in result or "session" in result:
                        unassigned += 1
            except Exception:
                pass

    return [TextContent(type="text", text=json.dumps({
        "ok": True,
        "deleted": proj["name"],
        "unassigned_sessions": unassigned,
    }, ensure_ascii=False))]


# ═══════════════════════════════════════════════════════════════════════════
#  Tool handlers — mutations (HTTP API with auth, cache-safe)
# ═══════════════════════════════════════════════════════════════════════════

async def handle_rename_session(arguments: dict) -> list[TextContent]:
    """Rename a session via the authenticated webui API (cache-safe)."""
    session_id = arguments.get("session_id")
    title = arguments.get("title", "").strip()[:80]
    if not session_id or not title:
        return [TextContent(type="text", text=json.dumps(
            {"error": "session_id and title are required"}, ensure_ascii=False))]

    result = _api_post("/api/session/rename",
                       {"session_id": session_id, "title": title})
    if "error" in result:
        return [TextContent(type="text", text=json.dumps(result, ensure_ascii=False))]

    session = result.get("session", {})
    return [TextContent(type="text", text=json.dumps({
        "ok": True,
        "session_id": session_id,
        "title": session.get("title", title),
        "method": "api",
    }, ensure_ascii=False, indent=2))]


async def handle_move_session(arguments: dict) -> list[TextContent]:
    """Assign a session to a project via the authenticated webui API (cache-safe)."""
    session_id = arguments.get("session_id")
    project_id = arguments.get("project_id")  # None/null = unassign
    if not session_id:
        return [TextContent(type="text", text=json.dumps(
            {"error": "session_id is required"}, ensure_ascii=False))]

    # If project_id is provided, verify it exists and is profile-accessible
    if project_id is not None:
        projects = load_projects()
        active = _active_profile()
        target = next((p for p in projects if p["project_id"] == project_id), None)
        if not target:
            return [TextContent(type="text", text=json.dumps(
                {"error": "Project not found"}, ensure_ascii=False))]
        # #1614: refuse moves into projects owned by another profile
        if not _profiles_match(target.get("profile"), active):
            return [TextContent(type="text", text=json.dumps(
                {"error": "Project not found"}, ensure_ascii=False))]

    result = _api_post("/api/session/move",
                       {"session_id": session_id, "project_id": project_id})
    if "error" in result:
        return [TextContent(type="text", text=json.dumps(result, ensure_ascii=False))]

    session = result.get("session", {})
    return [TextContent(type="text", text=json.dumps({
        "ok": True,
        "session_id": session_id,
        "project_id": project_id,
        "title": session.get("title"),
        "method": "api",
    }, ensure_ascii=False, indent=2))]


# ═══════════════════════════════════════════════════════════════════════════
#  Assimilis World Enterprise Tools (Direct In-Process Dispatch)
# ═══════════════════════════════════════════════════════════════════════════

WORLD_ENTERPRISE_SPECS: list[tuple[str, str, str, list[str]]] = [
    ("assimilis_erp", "world_erp", "ERP & Accounting (ERPNext · assimilated): double-entry GL, customers, items/inventory, suppliers, sales invoices (with SKU stock deduction & COGS), credit notes, purchase orders (receive & pay), owner-gated purchase requests, and financial statements (Trial Balance, P&L, Balance Sheet, AR/AP aging).", ["state", "financial_statements", "customer_save", "customer_delete", "item_save", "item_delete", "supplier_save", "supplier_delete", "invoice_save", "invoice_mark_paid", "invoice_delete", "credit_note_save", "po_save", "po_receive", "po_mark_paid", "po_delete", "gl_save", "purchase_request", "approve_purchase", "export_csv", "upstream_status", "upstream_sync"]),
    ("assimilis_hrms", "world_hrms", "HR & Payroll (Frappe HRMS · assimilated): employees (with salary/hourly_rate/tax_rate), attendance, leave requests/decisions, owner-gated expense claims, automated pay_run_calculate & owner-gated payroll approval (with ERP GL posting), and job openings.", ["state", "employee_save", "employee_delete", "attendance_mark", "leave_save", "leave_decide", "expense_save", "expense_decide", "pay_run_calculate", "pay_run_save", "pay_run_approve", "opening_save", "opening_delete", "upstream_status", "upstream_sync"]),
    ("assimilis_records", "world_records", "Typed Business Records & Atomic Inventory/BOM Sales: create/list/get collections, add/update/delete rows, adjust stock, and atomic sell with composite recipe/kit parts explosion.", ["create", "list", "get", "add", "update", "delete", "adjust", "sell"]),
    ("assimilis_superset", "world_superset", "Business Intelligence & SQL Lab (Apache Superset · assimilated): auto-synced SQLite analytics across ERP, HRMS, Records, Chatwoot, Projects, Bookings, OpenSEO & AI usage. Execute read-only SELECT/WITH SQL queries, build charts/dashboards, and upload/export CSV.", ["state", "refresh_sources", "sql_run", "chart_data", "chart_save", "chart_delete", "dashboard_save", "dashboard_delete", "query_save", "query_delete", "upload_csv", "table_drop", "export_csv"]),
    ("assimilis_chatwoot", "world_chatwoot", "Customer Service Helpdesk (Chatwoot · assimilated): omnichannel inbox, conversations, contact deduplication, replies (with outbound messaging bridge), status/priority/labels/assignment, canned replies, business hours, KPI reports, and AI reply drafting/summarization.", ["state", "report", "conv_get", "conv_create", "simulate_customer", "conv_reply", "conv_status", "conv_assign", "conv_priority", "conv_labels", "conv_attr", "contact_update", "save_view", "delete_view", "mentions_read", "save_settings", "save_labels", "save_canned", "save_attributes", "save_hours", "save_rules", "save_inbox", "widget_snippet", "ai_draft", "ai_summarize"]),
    ("assimilis_messaging", "world_messaging", "Unified Client Texting & Outbound Messaging: approval-gated (outside_contact guardrail) SMS, WhatsApp, Email, and Telegram client messaging, templates, batch sending, delivery receipts, and Chatwoot conversation threading.", ["state", "template_save", "queue_message", "approve_and_send", "reject_message", "send_batch", "list_messages", "delivery_report"]),
    ("assimilis_projects", "world_projects", "Project Management & Gantt/CPM Scheduling (OpenProject · assimilated): projects, work packages (with start/due/duration), finish-to-start links, critical-path scheduling, sprints, versions, time logs, billing_summary, and CSV export.", ["state", "project_save", "project_delete", "package_save", "package_delete", "link", "unlink", "schedule", "version_save", "version_delete", "sprint_save", "sprint_delete", "time_log", "time_delete", "billing_summary", "export"]),
    ("assimilis_booking", "world_booking", "Scheduling & Bookings (Cal.com · assimilated): event types, availability slots, booking links, and booking confirmation/cancellation.", ["state", "new_type", "save_type", "delete_type", "new_link", "set_booking", "preview"]),
    ("assimilis_office", "world_office", "Office Document Suite: read .xlsx/.xlsm/.docx/.pptx/.accdb, generate formula-capable Excel (.xlsx) workbooks, styled Word (.docx) business documents, and native PowerPoint (.pptx) slide decks.", ["read", "xlsx", "docx", "pptx"]),
    ("assimilis_poster", "world_poster", "Programmatic Design & Poster Composer: author enterprise campaign posters, product flyers, social cards, event posters, and executive infographics with brand tokens in SVG, high-res PNG, and print-ready PDF formats.", ["state", "templates", "create", "list", "get", "delete"]),
    ("assimilis_report", "world_report", "Branded Executive PDF Reports: compile KPI cards, structured sections, and action items into a print-ready A4 PDF report.", ["render", "pdf", "run", "preview"]),
    ("assimilis_seo", "world_seo", "SEO & Marketing Audits (OpenSEO · assimilated): website crawl audits, page checks, speed checks, AI visibility tracking, and audit history.", ["audit", "page", "speed", "ask", "visibility", "history", "forget"]),
    ("assimilis_studio", "world_studio", "AI Media Studio (Open Higgsfield & Open Generative AI · assimilated): image and video generation jobs, model catalog, and gallery management.", ["status", "image", "video", "start", "jobs", "cancel", "gallery", "favorite", "forget", "ogai_catalog"]),
    ("assimilis_workspace", "world_workspace", "Docs & Databases Workspace (AppFlowy · assimilated): hierarchical pages, blocks, databases, views, rows, comments, templates, and Markdown/CSV import/export.", ["state", "page_new", "page_save", "page_delete", "db_new", "row_new", "row_set", "row_delete", "search"]),
    ("assimilis_notebook", "world_notebook", "Research Notebooks (Open Notebook · assimilated): sources, notes, transformations, Q&A, and podcast transcripts.", ["state", "notebook_save", "source_add", "note_save", "ask"]),
    ("assimilis_promises", "world_promises", "Promises & Commitments Tracker: list, scan natural language for promises, add promises with due dates, check due reminders, and mark done/snooze.", ["list", "scan", "add", "due", "done", "undo", "forget", "snooze"]),
    ("assimilis_memory", "world_memory", "MPU Memory Stores: add, search, edit, forget, pin, merge, and inspect role-scoped persistent memories with credential refusal.", ["add", "search", "forget", "edit", "changes", "merge", "pin", "stats", "list", "describe", "recall"]),
    ("assimilis_canvas", "world_canvas", "Assimilis World Spatial Canvases: list canvases, read summaries, propose mutations, patch objects, and inspect canvas inbox.", ["list", "get", "save", "summary", "propose", "patch", "inbox"]),
    ("assimilis_main", "main_object", "Main Object Executive Command Deck: read-only enterprise snapshot covering AI spend, agents, scheduled jobs, machine health, memory stores, and security findings.", ["state", "snapshot"]),
]


def _invoke_world_module(module_name: str, arguments: dict[str, Any]) -> tuple[dict[str, Any], int]:
    body = dict(arguments or {})
    if isinstance(body.get("payload"), dict) and len(body) <= 2 and "op" in body:
        op_val = body["op"]
        body = {**body["payload"], "op": op_val}
    elif isinstance(body.get("payload"), dict) and "op" not in body:
        body = dict(body["payload"])

    if module_name == "main_object":
        from api import main_object
        snap = main_object.snapshot([], job_runs=lambda: {})
        return {"ok": True, **snap}, 200

    import importlib
    mod = importlib.import_module(f"api.{module_name}")
    if module_name == "world_superset":
        try:
            res = mod.handle(body)
            return (res if isinstance(res, dict) else {"result": res}), 200
        except Exception as exc:
            return {"error": str(exc)}, 400

    out = mod.handle(body)
    if isinstance(out, tuple) and len(out) == 2:
        payload, status = out
        if isinstance(payload, dict) and status == 200 and "ok" not in payload and "error" not in payload:
            payload = {"ok": True, **payload}
        return payload, int(status)
    return (out if isinstance(out, dict) else {"result": out}), 200


def _make_world_handler(module_name: str):
    async def _handler(arguments: dict[str, Any]) -> list[TextContent]:
        payload, status = _invoke_world_module(module_name, arguments or {})
        if isinstance(payload, dict) and "http_status" not in payload:
            payload = {**payload, "http_status": status}
        return [TextContent(type="text", text=json.dumps(payload, ensure_ascii=False))]
    return _handler


# ═══════════════════════════════════════════════════════════════════════════
#  MCP Server wiring
# ═══════════════════════════════════════════════════════════════════════════

TOOLS = [
    Tool(
        name="list_projects",
        description="List all session projects with their IDs, names, colors, and session counts (scoped to active profile).",
        inputSchema={"type": "object", "properties": {}, "required": []},
    ),
    Tool(
        name="create_project",
        description="Create a new project for organizing sessions (profile-scoped).",
        inputSchema={
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Project name (max 128 chars)"},
                "color": {"type": "string", "description": "Optional hex color (#RGB, #RRGGBB, or #RRGGBBAA)"},
            },
            "required": ["name"],
        },
    ),
    Tool(
        name="rename_project",
        description="Rename a project and optionally change its color (profile-checked).",
        inputSchema={
            "type": "object",
            "properties": {
                "project_id": {"type": "string", "description": "12-char project ID"},
                "name": {"type": "string", "description": "New name (max 128 chars)"},
                "color": {"type": "string", "description": "Optional new hex color"},
            },
            "required": ["project_id", "name"],
        },
    ),
    Tool(
        name="delete_project",
        description="Delete a project and unassign all its sessions (profile-checked).",
        inputSchema={
            "type": "object",
            "properties": {
                "project_id": {"type": "string", "description": "12-char project ID to delete"},
            },
            "required": ["project_id"],
        },
    ),
    Tool(
        name="rename_session",
        description="Rename a session (updates sidebar via authenticated API, cache-safe).",
        inputSchema={
            "type": "object",
            "properties": {
                "session_id": {"type": "string", "description": "Session ID"},
                "title": {"type": "string", "description": "New title (max 80 chars)"},
            },
            "required": ["session_id", "title"],
        },
    ),
    Tool(
        name="move_session",
        description="Assign a session to a project. Pass project_id=null to unassign. Uses authenticated API for cache safety (profile-checked).",
        inputSchema={
            "type": "object",
            "properties": {
                "session_id": {"type": "string", "description": "Session ID"},
                "project_id": {"type": ["string", "null"], "description": "Project ID (or null to unassign)"},
            },
            "required": ["session_id", "project_id"],
        },
    ),
    Tool(
        name="list_sessions",
        description="List sessions, optionally filtered by project or unassigned status (profile-scoped).",
        inputSchema={
            "type": "object",
            "properties": {
                "project_id": {"type": "string", "description": "Filter sessions by project ID"},
                "unassigned": {"type": "boolean", "description": "Show only sessions with no project"},
                "limit": {"type": "integer", "description": "Max results (default: 50, max: 500)"},
            },
            "required": [],
        },
    ),
]

HANDLERS = {
    "list_projects": handle_list_projects,
    "create_project": handle_create_project,
    "rename_project": handle_rename_project,
    "delete_project": handle_delete_project,
    "rename_session": handle_rename_session,
    "move_session": handle_move_session,
    "list_sessions": handle_list_sessions,
}

async def handle_assimilis_list_models(args: dict) -> list[TextContent]:
    from api import agent_models, model_catalog

    refresh = bool(args.get("refresh"))
    type_filter = str(args.get("type") or "").strip().lower()
    ready_only = bool(args.get("ready_only"))
    cat = model_catalog.catalog(force=refresh)
    models = list(cat.get("models") or [])
    if type_filter:
        models = [m for m in models if str(m.get("type") or "").lower() == type_filter]
    if ready_only:
        models = [m for m in models if m.get("ready")]
    payload = {
        "ok": True,
        "types": cat.get("types") or [],
        "default_model": cat.get("default_model") or "",
        "active_provider": cat.get("active_provider") or "",
        "agent_models": (agent_models.load() or {}).get("agents") or {},
        "providers": cat.get("providers") or {},
        "count": len(models),
        "models": models[:250],
    }
    return [TextContent(type="text", text=json.dumps(payload, ensure_ascii=False, indent=2))]


async def handle_assimilis_get_model_status(_args: dict) -> list[TextContent]:
    from api import agent_models, config as cfg_api, model_catalog, oauth

    snap = cfg_api.get_config_snapshot() or {}
    mcfg = snap.get("model") if isinstance(snap.get("model"), dict) else {}
    readiness = model_catalog.build_provider_readiness()
    ag_info = {}
    try:
        ag_info = oauth.get_antigravity_account_info() or {}
    except Exception:
        pass
    payload = {
        "ok": True,
        "default_model": cfg_api.get_effective_default_model(snap) or "",
        "active_provider": str(mcfg.get("provider") or ""),
        "agent_models": (agent_models.load() or {}).get("agents") or {},
        "providers": readiness,
        "ready_providers": [k for k, v in readiness.items() if v.get("ready")],
        "antigravity": ag_info,
    }
    return [TextContent(type="text", text=json.dumps(payload, ensure_ascii=False, indent=2))]


async def handle_assimilis_set_model(args: dict) -> list[TextContent]:
    from api import agent_models, config as cfg_api

    model = str(args.get("model") or "").strip()
    provider = str(args.get("provider") or "").strip() or None
    agent = str(args.get("agent") or "").strip()
    validate_ready = bool(args.get("validate_ready"))

    if agent:
        body = {
            "agent": agent,
            "model": model,
            "provider": provider or "",
            "validate_ready": validate_ready,
        }
        if args.get("oauth_account"):
            body["oauth_account"] = str(args["oauth_account"])
        res, status = agent_models.handle(body)
        res["status_code"] = status
        return [TextContent(type="text", text=json.dumps(res, ensure_ascii=False, indent=2))]

    if not model:
        return [TextContent(type="text", text=json.dumps({"ok": False, "error": "model is required"}, ensure_ascii=False))]
    try:
        res = cfg_api.set_hermes_default_model(model, provider=provider)
        res["effective_default_model"] = cfg_api.get_effective_default_model()
        return [TextContent(type="text", text=json.dumps(res, ensure_ascii=False, indent=2))]
    except ValueError as exc:
        return [TextContent(type="text", text=json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))]


TOOLS.extend([
    Tool(
        name="assimilis_list_models",
        description="List Assimilis's unified model catalog grouped by type (text, code, image, video, audio, embedding) with provider readiness.",
        inputSchema={
            "type": "object",
            "properties": {
                "type": {"type": "string", "description": "Optional type filter: text, code, image, video, audio, embedding"},
                "ready_only": {"type": "boolean", "description": "If true, return only models whose provider is currently ready"},
                "refresh": {"type": "boolean", "description": "Force bypass catalog TTL cache"},
            },
            "required": [],
        },
    ),
    Tool(
        name="assimilis_get_model_status",
        description="Return active default chat model, per-agent model overrides, provider readiness map, and Antigravity connection status.",
        inputSchema={"type": "object", "properties": {}, "required": []},
    ),
    Tool(
        name="assimilis_set_model",
        description="Set Assimilis's default chat model (config.yaml) or a specific agent's model (agent_models.json) with immediate reload.",
        inputSchema={
            "type": "object",
            "properties": {
                "model": {"type": "string", "description": "Model ID (e.g. gpt-4.1, @anthropic:claude-sonnet-4-6, or empty string to reset an agent to chat default)"},
                "provider": {"type": "string", "description": "Optional canonical provider ID (openai, anthropic, openrouter, gemini, antigravity, ollama, etc.)"},
                "agent": {"type": "string", "description": "Optional agent ID (e.g. opencode, openmausbot, opendesign, t3code, companion). Omit to set default chat model."},
                "oauth_account": {"type": "string", "description": "Optional OAuth pool account ID"},
                "validate_ready": {"type": "boolean", "description": "If true, reject providers that are not yet configured"},
            },
            "required": ["model"],
        },
    ),
])

HANDLERS.update({
    "assimilis_list_models": handle_assimilis_list_models,
    "assimilis_get_model_status": handle_assimilis_get_model_status,
    "assimilis_set_model": handle_assimilis_set_model,
})

for _tname, _mod_name, _desc, _ops in WORLD_ENTERPRISE_SPECS:
    TOOLS.append(
        Tool(
            name=_tname,
            description=_desc,
            inputSchema={
                "type": "object",
                "properties": {
                    "op": {
                        "type": "string",
                        "description": f"Operation to execute on {_tname} (e.g. {', '.join(_ops[:10])})",
                        "enum": _ops,
                    },
                },
                "required": ["op"],
                "additionalProperties": True,
            },
        )
    )
    HANDLERS[_tname] = _make_world_handler(_mod_name)


@server.list_tools()
async def list_tools() -> list[Tool]:
    return TOOLS


@server.call_tool()
async def call_tool(name: str, arguments: dict | None = None) -> list[TextContent]:
    handler = HANDLERS.get(name)
    if not handler:
        return [TextContent(type="text", text=json.dumps(
            {"error": f"Unknown tool: {name}"}, ensure_ascii=False))]
    return await handler(arguments or {})


def handle_jsonrpc_message(msg: dict[str, Any]) -> dict[str, Any] | None:
    """Process a single JSON-RPC 2.0 MCP message synchronously (for stdio or programmatic tests)."""
    if not isinstance(msg, dict):
        return {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request"}}
    method = str(msg.get("method") or "")
    req_id = msg.get("id")
    params = msg.get("params") if isinstance(msg.get("params"), dict) else {}

    if method.startswith("notifications/"):
        return None

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": params.get("protocolVersion") or "2024-11-05",
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "hermes-webui", "version": "2.0.0"},
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        tool_dicts = [
            {"name": t.name, "description": t.description, "inputSchema": t.inputSchema}
            for t in TOOLS
        ]
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": tool_dicts}}
    if method == "tools/call":
        tname = str(params.get("name") or "")
        targs = params.get("arguments") if isinstance(params.get("arguments"), dict) else {}
        if tname not in HANDLERS:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps({"error": f"Unknown tool: {tname}"})}],
                    "isError": True,
                },
            }
        contents = asyncio.run(call_tool(tname, targs))
        serialized = [{"type": getattr(c, "type", "text"), "text": getattr(c, "text", "")} for c in contents]
        is_err = False
        if serialized:
            try:
                parsed_first = json.loads(serialized[0]["text"])
                if isinstance(parsed_first, dict) and "error" in parsed_first and not parsed_first.get("ok"):
                    is_err = True
            except Exception:
                pass
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "content": serialized,
                "isError": is_err,
            },
        }
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def _run_stdio_jsonrpc() -> None:
    """Stdlib line-delimited JSON-RPC 2.0 MCP server loop over stdin/stdout."""
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            resp = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
            continue
        resp = handle_jsonrpc_message(msg)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()


async def main():
    if _MCP_SDK_MODE == "v1" and stdio_server is not None:
        async with stdio_server() as (read, write):
            await server.run(read, write, server.create_initialization_options())
    else:
        _run_stdio_jsonrpc()


if __name__ == "__main__":
    if _MCP_SDK_MODE == "v1" and stdio_server is not None:
        asyncio.run(main())
    else:
        _run_stdio_jsonrpc()

