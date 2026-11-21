"""Business Intelligence & SQL Analytics (Apache Superset · assimilated).

POST /api/world/superset {op: ...}

Provides an Apache-2.0 Superset-grade BI workspace powered by Python's built-in
sqlite3 engine, automatically synchronized with live Assimilis World stores
(world_records collections, Chatwoot conversations, OpenSEO audits, OpenProject
projects/packages/time logs, Cal.com bookings, AI usage spend ledger, and any
custom uploaded CSV tables).

Ops:
  state            Full BI snapshot (synced datasets, dashboards, charts, saved queries, schema)
  refresh_sources  Re-sync SQLite tables from all live Assimilis World stores
  sql_run          Execute a validated read-only SELECT / WITH / EXPLAIN SQL query
  chart_data       Execute aggregated chart query using Superset aggregates & filter operators
  chart_save       Create or update a chart definition
  chart_delete     Delete a saved chart
  dashboard_save   Create or update a dashboard layout
  dashboard_delete Delete a dashboard
  query_save       Save a SQL Lab query
  query_delete     Delete a saved SQL query
  upload_csv       Ingest a CSV dataset into a persistent queryable SQLite table
  table_drop       Drop a user-uploaded CSV table
  export_csv       Formula-safe CSV export for a SQL query or table

State files live in <STATE_DIR>/assimilis-superset.json and assimilis-superset.db
(or ASSIMILIS_SUPERSET_DIR when overridden).
"""

from __future__ import annotations

import contextvars
import csv
import io
import json
import os
import re
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

MAX_ROWS = 500
MAX_UPLOAD_ROWS = 10000
MAX_COLS = 60
MAX_SQL_LEN = 12000
IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
DISALLOWED_SQL_RE = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|SAVEPOINT|RELEASE|ROLLBACK|COMMIT|BEGIN)\b",
    re.I,
)
ALLOWED_AGGREGATES = ("COUNT", "COUNT_DISTINCT", "SUM", "AVG", "MIN", "MAX")

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_superset_root", default=None)


class SupersetError(ValueError):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope Superset SQLite & metadata state to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_dir() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx)
    override = os.environ.get("ASSIMILIS_SUPERSET_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _meta_file() -> Path:
    return _state_dir() / "assimilis-superset.json"


def _db_file() -> Path:
    return _state_dir() / "assimilis-superset.db"


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _safe_ident(raw: str, what: str = "identifier") -> str:
    s = re.sub(r"[^A-Za-z0-9_]+", "_", str(raw or "").strip().lower()).strip("_")
    if not s:
        raise SupersetError(f"Give a valid {what}")
    if s[0].isdigit():
        s = "t_" + s
    s = s[:63]
    if not IDENT_RE.match(s):
        raise SupersetError(f"Invalid {what}")
    return s


def _q(ident: str) -> str:
    return '"' + _safe_ident(ident).replace('"', '""') + '"'


def _safe_cell(val: Any) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _default_meta() -> dict[str, Any]:
    now = time.time()
    dash_id = "dash-assimilis-exec"
    charts = [
        {
            "id": "chart-kpi-revenue",
            "title": "Total Tracked Sales & Booking Revenue",
            "viz_type": "big_number",
            "table": "assimilis_bookings",
            "dimension": "status",
            "metric_col": "id",
            "aggregate": "COUNT",
            "number_format": ",d",
            "color_scheme": "supersetColors",
            "subtitle": "Active Bookings Count",
            "dashboard_id": dash_id,
            "size": "kpi",
            "updated_at": now,
        },
        {
            "id": "chart-kpi-packages",
            "title": "Total Work Packages",
            "viz_type": "big_number",
            "table": "project_work_packages",
            "dimension": "status",
            "metric_col": "id",
            "aggregate": "COUNT",
            "number_format": ",d",
            "color_scheme": "echarts5Colors",
            "subtitle": "OpenProject Tracked Tasks",
            "dashboard_id": dash_id,
            "size": "kpi",
            "updated_at": now,
        },
        {
            "id": "chart-kpi-tickets",
            "title": "Help Desk Conversations",
            "viz_type": "big_number",
            "table": "chatwoot_conversations",
            "dimension": "status",
            "metric_col": "id",
            "aggregate": "COUNT",
            "number_format": ",d",
            "color_scheme": "supersetColors",
            "subtitle": "All Omnichannel Threads",
            "dashboard_id": dash_id,
            "size": "kpi",
            "updated_at": now,
        },
        {
            "id": "chart-kpi-ai-spend",
            "title": "Monthly AI Spend (USD)",
            "viz_type": "big_number",
            "table": "ai_usage_summary",
            "dimension": "scope",
            "metric_col": "cost_usd",
            "aggregate": "SUM",
            "number_format": "$,.2f",
            "color_scheme": "supersetColors",
            "subtitle": "Ledger Cost This Month",
            "dashboard_id": dash_id,
            "size": "kpi",
            "updated_at": now,
        },
        {
            "id": "chart-chatwoot-status",
            "title": "Chatwoot Inbox by Status",
            "viz_type": "pie",
            "table": "chatwoot_conversations",
            "dimension": "status",
            "metric_col": "id",
            "aggregate": "COUNT",
            "number_format": ",d",
            "color_scheme": "supersetColors",
            "dashboard_id": dash_id,
            "size": "half",
            "updated_at": now,
        },
        {
            "id": "chart-projects-hours",
            "title": "Estimated Hours by Work Package Status",
            "viz_type": "echarts_timeseries_bar",
            "table": "project_work_packages",
            "dimension": "status",
            "metric_col": "estimate_hours",
            "aggregate": "SUM",
            "number_format": ",.1f",
            "color_scheme": "echarts5Colors",
            "dashboard_id": dash_id,
            "size": "half",
            "updated_at": now,
        },
        {
            "id": "chart-seo-health",
            "title": "OpenSEO Site Health & AI Scores",
            "viz_type": "echarts_timeseries_bar",
            "table": "openseo_audits",
            "dimension": "url",
            "metric_col": "health_score",
            "aggregate": "AVG",
            "number_format": ",.1f",
            "color_scheme": "supersetColors",
            "dashboard_id": dash_id,
            "size": "half",
            "updated_at": now,
        },
        {
            "id": "chart-ai-agents-cost",
            "title": "AI Spend & Tokens by Agent",
            "viz_type": "table",
            "table": "ai_usage_summary",
            "dimension": "agent_name",
            "metric_col": "cost_usd",
            "aggregate": "SUM",
            "number_format": "$,.4f",
            "color_scheme": "supersetColors",
            "dashboard_id": dash_id,
            "size": "half",
            "updated_at": now,
        },
    ]
    return {
        "dashboards": [
            {
                "id": dash_id,
                "title": "Assimilis Executive Business Intelligence",
                "description": "Live overview across Sales & Records, Chatwoot, OpenSEO, Projects, Bookings & AI Spend",
                "published": True,
                "color_scheme": "supersetColors",
                "updated_at": now,
            }
        ],
        "charts": charts,
        "saved_queries": [
            {
                "id": "sq-chatwoot-summary",
                "title": "Chatwoot Open vs Resolved",
                "sql": "SELECT status, priority, COUNT(*) AS threads\nFROM chatwoot_conversations\nGROUP BY status, priority\nORDER BY threads DESC;",
                "updated_at": now,
            },
            {
                "id": "sq-project-budget",
                "title": "Projects Hour Estimates by Status",
                "sql": "SELECT status, COUNT(*) AS packages, COALESCE(SUM(estimate_hours), 0) AS total_hours\nFROM project_work_packages\nGROUP BY status\nORDER BY total_hours DESC;",
                "updated_at": now,
            },
            {
                "id": "sq-ai-spend",
                "title": "AI Usage & Token Spend",
                "sql": "SELECT scope, agent_name, model, tokens, cost_usd, calls\nFROM ai_usage_summary\nORDER BY cost_usd DESC;",
                "updated_at": now,
            },
        ],
        "query_history": [],
        "custom_tables": [],
        "last_sync": 0.0,
    }


def _read_meta() -> dict[str, Any]:
    try:
        data = json.loads(_meta_file().read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("dashboards"), list):
            data.setdefault("charts", [])
            data.setdefault("saved_queries", [])
            data.setdefault("query_history", [])
            data.setdefault("custom_tables", [])
            data.setdefault("last_sync", 0.0)
            return data
    except (OSError, ValueError):
        pass
    return _default_meta()


def _write_meta(meta: dict[str, Any]) -> None:
    f = _meta_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, f)


def _connect() -> sqlite3.Connection:
    db_path = _db_file()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _replace_table(conn: sqlite3.Connection, name: str, cols: list[tuple[str, str]], rows: list[tuple[Any, ...]]) -> None:
    qname = _q(name)
    col_defs = ", ".join(f"{_q(c)} {t}" for c, t in cols)
    conn.execute(f"DROP TABLE IF EXISTS {qname}")
    conn.execute(f"CREATE TABLE {qname} ({col_defs})")
    if rows:
        placeholders = ", ".join("?" for _ in cols)
        conn.executemany(f"INSERT INTO {qname} VALUES ({placeholders})", rows)


def _sync_live_sources(conn: sqlite3.Connection) -> dict[str, Any]:
    """Hydrate SQLite analytics tables directly from live Assimilis World stores."""
    synced: dict[str, int] = {}

    # 1. Chatwoot conversations & messages
    cw_convs: list[tuple[Any, ...]] = []
    try:
        from api import world_chatwoot
        cw_db = world_chatwoot._read()  # noqa: SLF001
        agents_by_id = {str(a.get("id") or ""): str(a.get("name") or a.get("id") or "") for a in (cw_db.get("agents") or []) if isinstance(a, dict)}
        for c in cw_db.get("conversations", []):
            msgs = c.get("messages") or []
            first_msg = ""
            if msgs and isinstance(msgs[0], dict):
                first_msg = str(msgs[0].get("content") or msgs[0].get("body") or "")[:120]
            subj = str(c.get("subject") or c.get("title") or first_msg or "")
            raw_assignee = c.get("assignee") or c.get("assignee_id")
            if raw_assignee:
                assignee_str = agents_by_id.get(str(raw_assignee), str(raw_assignee))
            else:
                assignee_str = "unassigned"
            cw_convs.append((
                str(c.get("id") or ""),
                subj,
                str(c.get("status") or "open"),
                str(c.get("priority") or "none"),
                str(c.get("channel") or c.get("inbox_id") or "web"),
                assignee_str,
                ",".join(c.get("labels") or []),
                float(c.get("created_at") or 0.0),
                float(c.get("updated_at") or c.get("last_activity_at") or 0.0),
            ))
    except Exception:
        pass
    _replace_table(
        conn,
        "chatwoot_conversations",
        [
            ("id", "TEXT"), ("subject", "TEXT"), ("status", "TEXT"), ("priority", "TEXT"),
            ("channel", "TEXT"), ("assignee", "TEXT"), ("labels", "TEXT"),
            ("created_at", "REAL"), ("updated_at", "REAL"),
        ],
        cw_convs,
    )
    synced["chatwoot_conversations"] = len(cw_convs)

    # 2. OpenSEO audits
    seo_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_seo
        seo_db = world_seo._read()  # noqa: SLF001
        runs = seo_db if isinstance(seo_db, list) else (seo_db.get("runs", []) if isinstance(seo_db, dict) else [])
        for r in runs:
            if not isinstance(r, dict):
                continue
            seo_rows.append((
                str(r.get("id") or ""),
                str(r.get("kind") or "audit"),
                str(r.get("url") or r.get("target") or ""),
                float(r.get("health_score") or r.get("score") or 0.0),
                float(r.get("ai_score") or 0.0),
                int(r.get("pages_crawled") or 0),
                int(r.get("error_count") or 0),
                float(r.get("at") or 0.0),
            ))
    except Exception:
        pass
    _replace_table(
        conn,
        "openseo_audits",
        [
            ("id", "TEXT"), ("kind", "TEXT"), ("url", "TEXT"),
            ("health_score", "REAL"), ("ai_score", "REAL"),
            ("pages_crawled", "INTEGER"), ("error_count", "INTEGER"), ("checked_at", "REAL"),
        ],
        seo_rows,
    )
    synced["openseo_audits"] = len(seo_rows)

    # 3. Projects & Work Packages & Time Logs (OpenProject · assimilated)
    proj_rows: list[tuple[Any, ...]] = []
    pkg_rows: list[tuple[Any, ...]] = []
    time_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_projects
        pdb = world_projects._read()  # noqa: SLF001
        for pr in pdb.get("projects", []):
            bh = pr.get("budget_hours") if pr.get("budget_hours") is not None else pr.get("budget")
            hr = pr.get("hourly_rate") if pr.get("hourly_rate") is not None else pr.get("rate")
            proj_rows.append((
                str(pr.get("id") or ""),
                str(pr.get("name") or ""),
                float(bh or 0.0),
                float(hr or 0.0),
            ))
        for pk in pdb.get("packages", []):
            pkg_rows.append((
                str(pk.get("id") or ""),
                str(pk.get("project") or ""),
                str(pk.get("title") or ""),
                str(pk.get("type") or "task"),
                str(pk.get("status") or "new"),
                str(pk.get("priority") or "normal"),
                str(pk.get("assignee") or ""),
                str(pk.get("start") or ""),
                int(pk.get("duration") or 1),
                float(pk.get("estimate_hours") if pk.get("estimate_hours") is not None else (pk.get("estimate") or 0.0)),
            ))
        for tl in pdb.get("times", []):
            time_rows.append((
                str(tl.get("id") or ""),
                str(tl.get("package") or ""),
                str(tl.get("date") or ""),
                float(tl.get("hours") or 0.0),
                str(tl.get("note") or ""),
            ))
    except Exception:
        pass
    _replace_table(conn, "projects_catalog", [("id", "TEXT"), ("name", "TEXT"), ("budget_hours", "REAL"), ("hourly_rate", "REAL")], proj_rows)
    _replace_table(
        conn,
        "project_work_packages",
        [
            ("id", "TEXT"), ("project_id", "TEXT"), ("title", "TEXT"), ("type", "TEXT"),
            ("status", "TEXT"), ("priority", "TEXT"), ("assignee", "TEXT"),
            ("start_date", "TEXT"), ("duration_days", "INTEGER"), ("estimate_hours", "REAL"),
        ],
        pkg_rows,
    )
    _replace_table(conn, "project_time_logs", [("id", "TEXT"), ("package_id", "TEXT"), ("log_date", "TEXT"), ("hours", "REAL"), ("note", "TEXT")], time_rows)
    # Also create aliases projects_packages and projects_time so queries on either table name succeed
    _replace_table(
        conn,
        "projects_packages",
        [
            ("id", "TEXT"), ("project_id", "TEXT"), ("title", "TEXT"), ("type", "TEXT"),
            ("status", "TEXT"), ("priority", "TEXT"), ("assignee", "TEXT"),
            ("start_date", "TEXT"), ("duration_days", "INTEGER"), ("estimate_hours", "REAL"),
        ],
        pkg_rows,
    )
    _replace_table(conn, "projects_time", [("id", "TEXT"), ("package_id", "TEXT"), ("log_date", "TEXT"), ("hours", "REAL"), ("note", "TEXT")], time_rows)
    synced["projects_catalog"] = len(proj_rows)
    synced["project_work_packages"] = len(pkg_rows)
    synced["project_time_logs"] = len(time_rows)
    synced["projects_packages"] = len(pkg_rows)
    synced["projects_time"] = len(time_rows)

    # 4. Cal.com Bookings
    bk_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_booking
        loader = getattr(world_booking, "_load", None) or getattr(world_booking, "_read", None)
        bdb = loader() if loader else {}
        for bk in bdb.get("bookings", []):
            bk_rows.append((
                str(bk.get("id") or ""),
                str(bk.get("type_id") or ""),
                str(bk.get("title") or bk.get("name") or ""),
                str(bk.get("status") or "confirmed"),
                str(bk.get("start") or ""),
                int(bk.get("duration") or 30),
                str(bk.get("timezone") or "UTC"),
            ))
    except Exception:
        pass
    _replace_table(
        conn,
        "assimilis_bookings",
        [("id", "TEXT"), ("type_id", "TEXT"), ("title", "TEXT"), ("status", "TEXT"), ("start_at", "TEXT"), ("duration_min", "INTEGER"), ("timezone", "TEXT")],
        bk_rows,
    )
    synced["assimilis_bookings"] = len(bk_rows)

    # 5. AI Spend & Usage Ledger
    usage_rows: list[tuple[Any, ...]] = []
    try:
        from api import usage_ledger
        s = usage_ledger.summary(time.time())
        usage_rows.append((
            "month_total",
            "All Agents",
            str(s.get("last_model") or "auto"),
            int((s.get("month") or {}).get("tokens") or 0),
            float((s.get("month") or {}).get("cost") or 0.0),
            int((s.get("month") or {}).get("calls") or 0),
        ))
        for ag in (s.get("agents") or []):
            usage_rows.append((
                str(ag.get("kind") or "agent"),
                str(ag.get("id") or ag.get("source") or "agent"),
                str(ag.get("model") or ""),
                int(ag.get("tokens") or 0),
                float(ag.get("cost") or 0.0),
                int(ag.get("calls") or 0),
            ))
    except Exception:
        pass
    _replace_table(
        conn,
        "ai_usage_summary",
        [("scope", "TEXT"), ("agent_name", "TEXT"), ("model", "TEXT"), ("tokens", "INTEGER"), ("cost_usd", "REAL"), ("calls", "INTEGER")],
        usage_rows,
    )
    _replace_table(
        conn,
        "ai_usage",
        [("scope", "TEXT"), ("agent_name", "TEXT"), ("model", "TEXT"), ("tokens", "INTEGER"), ("cost_usd", "REAL"), ("calls", "INTEGER")],
        usage_rows,
    )
    synced["ai_usage_summary"] = len(usage_rows)
    synced["ai_usage"] = len(usage_rows)

    # 6. Dynamic Business Records collections (sales, expenses, invoices, inventory, etc.)
    rec_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_records
        root = world_records._root()  # noqa: SLF001
        if root.exists():
            for fp in sorted(root.glob("*.json"))[:20]:
                cname = _safe_ident("rec_" + fp.stem, "collection")
                data = json.loads(fp.read_text(encoding="utf-8"))
                items = data.get("rows") or []
                fields = data.get("schema") or data.get("fields") or []
                col_specs: list[tuple[str, str]] = [("row_id", "TEXT")]
                field_keys: list[str] = []
                for i, f in enumerate(fields[:20]):
                    if isinstance(f, dict):
                        raw_k = str(f.get("key") or f"col_{i}")
                        safe_k = _safe_ident(raw_k)
                        ftype = str(f.get("type") or "text")
                        sql_t = "REAL" if ftype in ("number", "money") else "TEXT"
                        col_specs.append((safe_k, sql_t))
                        field_keys.append(raw_k)
                if len(col_specs) == 1:
                    col_specs.append(("data_json", "TEXT"))
                t_rows: list[tuple[Any, ...]] = []
                for it in items[:2000]:
                    if not isinstance(it, dict):
                        continue
                    vals: list[Any] = [str(it.get("id") or "")]
                    if field_keys:
                        for idx_f, raw_k in enumerate(field_keys):
                            v = it.get(raw_k)
                            sql_t = col_specs[idx_f + 1][1]
                            if sql_t == "REAL":
                                try:
                                    vals.append(float(v) if v is not None and v != "" else 0.0)
                                except (TypeError, ValueError):
                                    vals.append(0.0)
                            else:
                                vals.append(json.dumps(v) if isinstance(v, (dict, list)) else ("" if v is None else str(v)))
                    else:
                        vals.append(json.dumps(it))
                    t_rows.append(tuple(vals))
                    amt = 0.0
                    for k in ("total", "amount", "price", "revenue", "cost"):
                        if isinstance(it.get(k), (int, float)):
                            amt = float(it[k])
                            break
                    rec_rows.append((fp.stem, str(it.get("id") or ""), str(it.get("name") or it.get("title") or it.get("status") or ""), amt, str(it.get("date") or "")))
                _replace_table(conn, cname, col_specs, t_rows)
                synced[cname] = len(t_rows)
    except Exception:
        pass
    _replace_table(
        conn,
        "assimilis_business_records",
        [("collection", "TEXT"), ("record_id", "TEXT"), ("label", "TEXT"), ("amount", "REAL"), ("record_date", "TEXT")],
        rec_rows,
    )
    synced["assimilis_business_records"] = len(rec_rows)

    # 7. ERPNext Bridge (Invoices, Purchase Orders, Inventory, Purchase Requests, GL Entries, Suppliers, Customers)
    erp_inv_rows: list[tuple[Any, ...]] = []
    erp_po_rows: list[tuple[Any, ...]] = []
    erp_item_rows: list[tuple[Any, ...]] = []
    erp_req_rows: list[tuple[Any, ...]] = []
    erp_gl_rows: list[tuple[Any, ...]] = []
    erp_sup_rows: list[tuple[Any, ...]] = []
    erp_cus_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_erp
        edb = world_erp._read()  # noqa: SLF001
        for x in edb.get("sales_invoices", []):
            erp_inv_rows.append((str(x.get("id") or ""), str(x.get("customer") or ""), float(x.get("amount") or 0), str(x.get("currency") or "USD"), str(x.get("status") or ""), str(x.get("due_date") or "")))
        for x in edb.get("purchase_orders", []):
            erp_po_rows.append((str(x.get("id") or ""), str(x.get("supplier") or ""), str(x.get("item") or ""), float(x.get("qty") or 0), float(x.get("total_cost") or 0), str(x.get("currency") or "USD"), str(x.get("status") or "")))
        for x in edb.get("items", []):
            erp_item_rows.append((str(x.get("id") or ""), str(x.get("sku") or ""), str(x.get("name") or ""), float(x.get("qty") or 0), float(x.get("valuation_rate") or 0), str(x.get("warehouse") or "")))
        for x in edb.get("purchase_requests", []):
            erp_req_rows.append((str(x.get("id") or ""), str(x.get("provider") or ""), str(x.get("vendor") or ""), str(x.get("title") or ""), float(x.get("amount") or 0), str(x.get("status") or "")))
        for x in edb.get("gl_entries", []):
            erp_gl_rows.append((str(x.get("id") or ""), str(x.get("date") or ""), str(x.get("account") or ""), str(x.get("against") or ""), float(x.get("debit") or 0), float(x.get("credit") or 0), str(x.get("voucher_type") or ""), str(x.get("voucher_no") or ""), str(x.get("remarks") or "")))
        for x in edb.get("suppliers", []):
            erp_sup_rows.append((str(x.get("id") or ""), str(x.get("name") or ""), str(x.get("email") or ""), str(x.get("category") or ""), str(x.get("payment_terms") or ""), str(x.get("currency") or "USD")))
        for x in edb.get("customers", []):
            erp_cus_rows.append((str(x.get("id") or ""), str(x.get("name") or ""), str(x.get("email") or ""), str(x.get("phone") or ""), str(x.get("company") or ""), float(x.get("credit_limit") or 0), str(x.get("currency") or "USD")))
    except Exception:
        pass
    _replace_table(conn, "erp_invoices", [("id", "TEXT"), ("customer", "TEXT"), ("amount", "REAL"), ("currency", "TEXT"), ("status", "TEXT"), ("due_date", "TEXT")], erp_inv_rows)
    _replace_table(conn, "erp_purchase_orders", [("id", "TEXT"), ("supplier", "TEXT"), ("item", "TEXT"), ("qty", "REAL"), ("total_cost", "REAL"), ("currency", "TEXT"), ("status", "TEXT")], erp_po_rows)
    _replace_table(conn, "erp_inventory", [("id", "TEXT"), ("sku", "TEXT"), ("name", "TEXT"), ("qty", "REAL"), ("valuation_rate", "REAL"), ("warehouse", "TEXT")], erp_item_rows)
    _replace_table(conn, "erp_purchase_requests", [("id", "TEXT"), ("provider", "TEXT"), ("vendor", "TEXT"), ("title", "TEXT"), ("amount", "REAL"), ("status", "TEXT")], erp_req_rows)
    _replace_table(conn, "erp_gl_entries", [("id", "TEXT"), ("date", "TEXT"), ("account", "TEXT"), ("against", "TEXT"), ("debit", "REAL"), ("credit", "REAL"), ("voucher_type", "TEXT"), ("voucher_no", "TEXT"), ("remarks", "TEXT")], erp_gl_rows)
    _replace_table(conn, "erp_suppliers", [("id", "TEXT"), ("name", "TEXT"), ("email", "TEXT"), ("category", "TEXT"), ("payment_terms", "TEXT"), ("currency", "TEXT")], erp_sup_rows)
    _replace_table(conn, "erp_customers", [("id", "TEXT"), ("name", "TEXT"), ("email", "TEXT"), ("phone", "TEXT"), ("company", "TEXT"), ("credit_limit", "REAL"), ("currency", "TEXT")], erp_cus_rows)
    synced["erp_invoices"] = len(erp_inv_rows)
    synced["erp_purchase_orders"] = len(erp_po_rows)
    synced["erp_inventory"] = len(erp_item_rows)
    synced["erp_purchase_requests"] = len(erp_req_rows)
    synced["erp_gl_entries"] = len(erp_gl_rows)
    synced["erp_suppliers"] = len(erp_sup_rows)
    synced["erp_customers"] = len(erp_cus_rows)

    # 8. Frappe HRMS Bridge (Employees, Expenses, Leave Requests, Pay Runs, Attendance, Openings)
    hr_emp_rows: list[tuple[Any, ...]] = []
    hr_exp_rows: list[tuple[Any, ...]] = []
    hr_lve_rows: list[tuple[Any, ...]] = []
    hr_pay_rows: list[tuple[Any, ...]] = []
    hr_att_rows: list[tuple[Any, ...]] = []
    hr_open_rows: list[tuple[Any, ...]] = []
    try:
        from api import world_hrms
        hdb = world_hrms._read()  # noqa: SLF001
        for x in hdb.get("employees", []):
            hr_emp_rows.append((str(x.get("id") or ""), str(x.get("name") or ""), str(x.get("role") or ""), str(x.get("department") or ""), str(x.get("status") or ""), float(x.get("salary") or 0), float(x.get("hourly_rate") or 0)))
        for x in hdb.get("expense_claims", []):
            hr_exp_rows.append((str(x.get("id") or ""), str(x.get("employee_name") or ""), str(x.get("category") or ""), float(x.get("amount") or 0), str(x.get("currency") or "USD"), str(x.get("status") or "")))
        for x in hdb.get("leave_requests", []):
            hr_lve_rows.append((str(x.get("id") or ""), str(x.get("employee_name") or ""), str(x.get("leave_type") or ""), str(x.get("from_date") or ""), str(x.get("to_date") or ""), str(x.get("status") or "")))
        for x in hdb.get("pay_runs", []):
            hr_pay_rows.append((str(x.get("id") or ""), str(x.get("period_label") or ""), int(x.get("employee_count") or 0), float(x.get("gross_total") or 0), float(x.get("net_total") or 0), str(x.get("currency") or "USD"), str(x.get("status") or "")))
        for x in hdb.get("attendance", []):
            hr_att_rows.append((str(x.get("id") or ""), str(x.get("employee_name") or ""), str(x.get("date") or ""), str(x.get("status") or ""), str(x.get("note") or "")))
        for x in hdb.get("openings", []):
            hr_open_rows.append((str(x.get("id") or ""), str(x.get("title") or ""), str(x.get("department") or ""), int(x.get("openings_count") or 1), str(x.get("status") or "open")))
    except Exception:
        pass
    _replace_table(conn, "hrms_employees", [("id", "TEXT"), ("name", "TEXT"), ("role", "TEXT"), ("department", "TEXT"), ("status", "TEXT"), ("salary", "REAL"), ("hourly_rate", "REAL")], hr_emp_rows)
    _replace_table(conn, "hrms_expense_claims", [("id", "TEXT"), ("employee_name", "TEXT"), ("category", "TEXT"), ("amount", "REAL"), ("currency", "TEXT"), ("status", "TEXT")], hr_exp_rows)
    _replace_table(conn, "hrms_leave_requests", [("id", "TEXT"), ("employee_name", "TEXT"), ("leave_type", "TEXT"), ("from_date", "TEXT"), ("to_date", "TEXT"), ("status", "TEXT")], hr_lve_rows)
    _replace_table(conn, "hrms_pay_runs", [("id", "TEXT"), ("period_label", "TEXT"), ("employee_count", "INTEGER"), ("gross_total", "REAL"), ("net_total", "REAL"), ("currency", "TEXT"), ("status", "TEXT")], hr_pay_rows)
    _replace_table(conn, "hrms_attendance", [("id", "TEXT"), ("employee_name", "TEXT"), ("date", "TEXT"), ("status", "TEXT"), ("note", "TEXT")], hr_att_rows)
    _replace_table(conn, "hrms_openings", [("id", "TEXT"), ("title", "TEXT"), ("department", "TEXT"), ("openings_count", "INTEGER"), ("status", "TEXT")], hr_open_rows)
    synced["hrms_employees"] = len(hr_emp_rows)
    synced["hrms_expense_claims"] = len(hr_exp_rows)
    synced["hrms_leave_requests"] = len(hr_lve_rows)
    synced["hrms_pay_runs"] = len(hr_pay_rows)
    synced["hrms_attendance"] = len(hr_att_rows)
    synced["hrms_openings"] = len(hr_open_rows)

    conn.commit()
    return synced


def _strip_comments_and_literals(sql: str) -> str:
    """Return SQL with -- and /* */ comments removed and single-quoted string literals masked."""
    out: list[str] = []
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        # Single-quoted string literal
        if ch == "'":
            out.append("''")
            i += 1
            while i < n:
                if sql[i] == "'":
                    if i + 1 < n and sql[i + 1] == "'":
                        i += 2
                        continue
                    i += 1
                    break
                i += 1
            continue
        # Line comment --
        if ch == "-" and i + 1 < n and sql[i + 1] == "-":
            i += 2
            while i < n and sql[i] not in ("\n", "\r"):
                i += 1
            out.append(" ")
            continue
        # Block comment /* ... */
        if ch == "/" and i + 1 < n and sql[i + 1] == "*":
            i += 2
            while i + 1 < n and not (sql[i] == "*" and sql[i + 1] == "/"):
                i += 1
            i += 2 if i + 1 < n else 1
            out.append(" ")
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _validate_sql(sql: str) -> str:
    s = str(sql or "").strip()
    if not s:
        raise SupersetError("Enter a SQL query")
    if len(s) > MAX_SQL_LEN:
        raise SupersetError(f"SQL query exceeds {MAX_SQL_LEN} characters")
    # Strip trailing semicolon/whitespace
    no_tail = s.rstrip("; \t\r\n")
    masked = _strip_comments_and_literals(no_tail).strip().rstrip("; \t\r\n")
    if not masked:
        raise SupersetError("Enter a SQL query")
    if ";" in masked:
        raise SupersetError("Run one read-only SQL statement at a time")
    head = masked.split(None, 1)[0].upper()
    if head not in ("SELECT", "WITH", "EXPLAIN"):
        raise SupersetError("SQL Lab executes read-only SELECT, WITH, or EXPLAIN queries")
    if DISALLOWED_SQL_RE.search(masked):
        raise SupersetError("Write or administrative SQL keywords are blocked in SQL Lab")
    return no_tail


def _schema_info(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    tables = []
    cur = conn.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name")
    for (tname,) in cur.fetchall():
        cols = []
        for col_row in conn.execute(f"PRAGMA table_info({_q(tname)})").fetchall():
            cols.append({"name": col_row["name"], "type": col_row["type"] or "TEXT"})
        cnt = conn.execute(f"SELECT COUNT(*) FROM {_q(tname)}").fetchone()[0]
        tables.append({"name": tname, "columns": cols, "row_count": int(cnt)})
    return tables


def _execute_sql(conn: sqlite3.Connection, sql: str, limit: int = MAX_ROWS) -> dict[str, Any]:
    clean = _validate_sql(sql)
    lim = max(1, min(int(limit or MAX_ROWS), MAX_ROWS))
    t0 = time.perf_counter()
    deadline = t0 + 5.0

    def _progress() -> int:
        return 1 if time.perf_counter() > deadline else 0

    conn.set_progress_handler(_progress, 10000)
    try:
        cur = conn.execute(clean)
        cols = [d[0] for d in (cur.description or [])]
        raw_rows = cur.fetchmany(lim + 1)
        truncated = len(raw_rows) > lim
        rows = [
            {col: r[idx] for idx, col in enumerate(cols)}
            for r in raw_rows[:lim]
        ]
    except sqlite3.Error as exc:
        raise SupersetError(f"SQL error: {exc}") from exc
    finally:
        conn.set_progress_handler(None, 0)

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return {
        "columns": cols,
        "rows": rows,
        "rowcount": len(rows),
        "truncated": truncated,
        "elapsed_ms": elapsed_ms,
        "status": "success",
    }


def _chart_query(conn: sqlite3.Connection, spec: dict[str, Any]) -> dict[str, Any]:
    table = _safe_ident(spec.get("table") or "", "table")
    existing = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type IN ('table','view')").fetchall()}
    if table not in existing:
        return {"columns": [], "rows": [], "table_missing": True}
    tcols = {r["name"] for r in conn.execute(f"PRAGMA table_info({_q(table)})").fetchall()}

    viz = str(spec.get("viz_type") or "echarts_timeseries_bar")
    dim = str(spec.get("dimension") or "").strip()
    if dim and dim not in tcols:
        dim = next(iter(sorted(tcols)), "")
    metric_col = str(spec.get("metric_col") or "").strip()
    if metric_col and metric_col != "*" and metric_col not in tcols:
        metric_col = "id" if "id" in tcols else next(iter(sorted(tcols)), "*")

    agg = str(spec.get("aggregate") or "COUNT").upper()
    if agg not in ALLOWED_AGGREGATES:
        agg = "COUNT"

    where_clauses: list[str] = []
    params: list[Any] = []
    for flt in (spec.get("filters") or [])[:12]:
        if not isinstance(flt, dict):
            continue
        col = str(flt.get("column") or "").strip()
        op = str(flt.get("operator") or "EQUALS").upper()
        val = flt.get("value")
        if col not in tcols:
            continue
        qcol = _q(col)
        if op == "EQUALS":
            where_clauses.append(f"{qcol} = ?")
            params.append(val)
        elif op == "NOT_EQUALS":
            where_clauses.append(f"{qcol} != ?")
            params.append(val)
        elif op == "GREATER_THAN":
            where_clauses.append(f"CAST({qcol} AS REAL) > ?")
            params.append(val)
        elif op == "LESS_THAN":
            where_clauses.append(f"CAST({qcol} AS REAL) < ?")
            params.append(val)
        elif op == "GREATER_THAN_OR_EQUAL":
            where_clauses.append(f"CAST({qcol} AS REAL) >= ?")
            params.append(val)
        elif op == "LESS_THAN_OR_EQUAL":
            where_clauses.append(f"CAST({qcol} AS REAL) <= ?")
            params.append(val)
        elif op in ("LIKE", "ILIKE"):
            where_clauses.append(f"LOWER(CAST({qcol} AS TEXT)) LIKE LOWER(?)")
            sval = str(val or "")
            params.append(sval if "%" in sval else f"%{sval}%")
        elif op == "IS_NULL":
            where_clauses.append(f"{qcol} IS NULL")
        elif op == "IS_NOT_NULL":
            where_clauses.append(f"{qcol} IS NOT NULL")

    where_sql = (" WHERE " + " AND ".join(where_clauses)) if where_clauses else ""

    if agg == "COUNT_DISTINCT":
        agg_expr = f"COUNT(DISTINCT {_q(metric_col)})" if metric_col != "*" else "COUNT(*)"
    elif agg == "COUNT":
        agg_expr = f"COUNT({_q(metric_col)})" if metric_col and metric_col != "*" else "COUNT(*)"
    else:
        agg_expr = f"COALESCE({agg}(CAST({_q(metric_col)} AS REAL)), 0)"

    metric_alias = str(spec.get("metric_alias") or "value")
    if viz == "big_number":
        sql = f"SELECT {agg_expr} AS {_q(metric_alias)} FROM {_q(table)}{where_sql}"
        cur = conn.execute(sql, params)
        row = cur.fetchone()
        val = row[0] if row else 0
        return {"columns": [metric_alias], "rows": [{metric_alias: val}], "sql": sql}

    if not dim:
        raise SupersetError("Select a dimension column")
    lim = max(1, min(int(spec.get("limit") or 50), MAX_ROWS))
    sql = (
        f"SELECT COALESCE(CAST({_q(dim)} AS TEXT), '(empty)') AS {_q(dim)}, "
        f"{agg_expr} AS {_q(metric_alias)} "
        f"FROM {_q(table)}{where_sql} "
        f"GROUP BY {_q(dim)} "
        f"ORDER BY {_q(metric_alias)} DESC LIMIT {lim}"
    )
    cur = conn.execute(sql, params)
    cols = [d[0] for d in (cur.description or [])]
    rows = [{col: r[idx] for idx, col in enumerate(cols)} for r in cur.fetchall()]
    return {"columns": cols, "rows": rows, "sql": sql}


def _snapshot(conn: sqlite3.Connection, meta: dict[str, Any]) -> dict[str, Any]:
    tables = _schema_info(conn)
    dashboards = meta.get("dashboards") or []
    charts = meta.get("charts") or []
    chart_results: dict[str, Any] = {}
    for ch in charts:
        try:
            chart_results[ch["id"]] = _chart_query(conn, ch)
        except Exception as exc:
            chart_results[ch["id"]] = {"columns": [], "rows": [], "error": str(exc)}
    return {
        "tables": tables,
        "dashboards": dashboards,
        "charts": charts,
        "chart_results": chart_results,
        "saved_queries": meta.get("saved_queries") or [],
        "query_history": (meta.get("query_history") or [])[:30],
        "custom_tables": meta.get("custom_tables") or [],
        "last_sync": meta.get("last_sync") or 0.0,
    }


def handle(body: dict[str, Any]) -> dict[str, Any]:
    op = str((body or {}).get("op") or "state").strip()
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        res, _ = real_app_bridge.handle_http(op.split("_", 1)[1], {**(body or {}), "app": "superset"})
        return res
    with _lock:
        meta = _read_meta()
        conn = _connect()
        try:
            tables_now = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            need_sync = op == "refresh_sources" or not tables_now or (time.time() - float(meta.get("last_sync") or 0.0) > 20.0)
            if (need_sync and op in ("state", "refresh_sources")) or (not tables_now and op in ("sql_run", "chart_data", "export_csv")):
                synced = _sync_live_sources(conn)
                meta["last_sync"] = time.time()
                _write_meta(meta)
                if op == "refresh_sources":
                    snap = _snapshot(conn, meta)
                    snap["synced"] = synced
                    snap["ok"] = True
                    return snap

            if op == "state":
                snap = _snapshot(conn, meta)
                snap["ok"] = True
                return snap

            if op == "sql_run":
                sql = str(body.get("sql") or "")
                limit = int(body.get("limit") or 100)
                res = _execute_sql(conn, sql, limit=limit)
                hist = meta.setdefault("query_history", [])
                hist.insert(0, {
                    "id": _new_id("qh"),
                    "sql": sql.strip()[:1200],
                    "status": "success",
                    "rowcount": res["rowcount"],
                    "elapsed_ms": res["elapsed_ms"],
                    "at": time.time(),
                })
                meta["query_history"] = hist[:40]
                _write_meta(meta)
                res["query_history"] = meta["query_history"][:20]
                res["ok"] = True
                return res

            if op == "chart_data":
                res = _chart_query(conn, body)
                res["ok"] = True
                return res

            if op == "chart_save":
                raw = body.get("chart") if isinstance(body.get("chart"), dict) else body
                cid = str(raw.get("id") or "").strip() or _new_id("chart")
                title = " ".join(str(raw.get("title") or "").split())[:120]
                if not title:
                    raise SupersetError("Give the chart a title")
                table = _safe_ident(raw.get("table") or "", "table")
                viz_type = str(raw.get("viz_type") or "echarts_timeseries_bar")[:40]
                agg = str(raw.get("aggregate") or "COUNT").upper()
                if agg not in ALLOWED_AGGREGATES:
                    agg = "COUNT"
                chart = {
                    "id": cid,
                    "title": title,
                    "viz_type": viz_type,
                    "table": table,
                    "dimension": str(raw.get("dimension") or "").strip()[:64],
                    "metric_col": str(raw.get("metric_col") or "*").strip()[:64],
                    "aggregate": agg,
                    "number_format": str(raw.get("number_format") or "SMART_NUMBER")[:24],
                    "color_scheme": str(raw.get("color_scheme") or "supersetColors")[:40],
                    "subtitle": str(raw.get("subtitle") or "")[:80],
                    "dashboard_id": str(raw.get("dashboard_id") or "dash-assimilis-exec")[:64],
                    "size": "kpi" if viz_type == "big_number" else str(raw.get("size") or "half")[:16],
                    "filters": raw.get("filters") if isinstance(raw.get("filters"), list) else [],
                    "updated_at": time.time(),
                }
                charts = [c for c in meta["charts"] if c.get("id") != cid]
                charts.append(chart)
                meta["charts"] = charts
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["saved_chart"] = chart
                snap["ok"] = True
                return snap

            if op == "chart_delete":
                cid = str(body.get("id") or "")
                meta["charts"] = [c for c in meta["charts"] if c.get("id") != cid]
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["ok"] = True
                return snap

            if op == "dashboard_save":
                raw = body.get("dashboard") if isinstance(body.get("dashboard"), dict) else body
                did = str(raw.get("id") or "").strip() or _new_id("dash")
                title = " ".join(str(raw.get("title") or "").split())[:120]
                if not title:
                    raise SupersetError("Give the dashboard a title")
                dash = {
                    "id": did,
                    "title": title,
                    "description": str(raw.get("description") or "")[:300],
                    "published": bool(raw.get("published", True)),
                    "color_scheme": str(raw.get("color_scheme") or "supersetColors")[:40],
                    "updated_at": time.time(),
                }
                dashes = [d for d in meta["dashboards"] if d.get("id") != did]
                dashes.append(dash)
                meta["dashboards"] = dashes
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["saved_dashboard"] = dash
                snap["ok"] = True
                return snap

            if op == "dashboard_delete":
                did = str(body.get("id") or "")
                if len(meta["dashboards"]) <= 1:
                    raise SupersetError("Keep at least one dashboard")
                meta["dashboards"] = [d for d in meta["dashboards"] if d.get("id") != did]
                meta["charts"] = [c for c in meta["charts"] if c.get("dashboard_id") != did]
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["ok"] = True
                return snap

            if op == "query_save":
                qid = str(body.get("id") or "").strip() or _new_id("sq")
                title = " ".join(str(body.get("title") or "").split())[:120]
                sql = str(body.get("sql") or "").strip()
                _validate_sql(sql)
                if not title:
                    raise SupersetError("Give the query a title")
                sq = {"id": qid, "title": title, "sql": sql, "updated_at": time.time()}
                queries = [q for q in meta["saved_queries"] if q.get("id") != qid]
                queries.insert(0, sq)
                meta["saved_queries"] = queries[:100]
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["ok"] = True
                return snap

            if op == "query_delete":
                qid = str(body.get("id") or "")
                meta["saved_queries"] = [q for q in meta["saved_queries"] if q.get("id") != qid]
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["ok"] = True
                return snap

            if op == "upload_csv":
                tname = _safe_ident(body.get("table") or body.get("name") or "", "table name")
                if tname.startswith(("chatwoot_", "openseo_", "project_", "projects_", "assimilis_", "ai_usage", "rec_", "erp_", "hrms_")):
                    tname = "csv_" + tname
                csv_text = str(body.get("csv") or "")
                if not csv_text.strip():
                    raise SupersetError("Paste or upload non-empty CSV data")
                reader = csv.reader(io.StringIO(csv_text))
                raw_rows = [r for r in reader if any(cell.strip() for cell in r)]
                if len(raw_rows) < 2:
                    raise SupersetError("CSV needs a header row and at least one data row")
                headers: list[str] = []
                seen: set[str] = set()
                for idx, h in enumerate(raw_rows[0][:MAX_COLS]):
                    col = _safe_ident(h or f"col_{idx + 1}", "column")
                    while col in seen:
                        col = f"{col}_{idx}"
                    seen.add(col)
                    headers.append(col)
                data_rows = raw_rows[1:MAX_UPLOAD_ROWS + 1]
                col_types: list[str] = []
                for ci in range(len(headers)):
                    is_num = True
                    has_val = False
                    for r in data_rows[:200]:
                        v = (r[ci] if ci < len(r) else "").strip()
                        if not v:
                            continue
                        has_val = True
                        try:
                            float(v.replace(",", ""))
                        except ValueError:
                            is_num = False
                            break
                    col_types.append("REAL" if (has_val and is_num) else "TEXT")
                typed_rows: list[tuple[Any, ...]] = []
                for r in data_rows:
                    vals: list[Any] = []
                    for ci, ct in enumerate(col_types):
                        raw_v = (r[ci] if ci < len(r) else "").strip()
                        if ct == "REAL":
                            try:
                                vals.append(float(raw_v.replace(",", "")) if raw_v else None)
                            except ValueError:
                                vals.append(None)
                        else:
                            vals.append(raw_v)
                    typed_rows.append(tuple(vals))
                _replace_table(conn, tname, list(zip(headers, col_types)), typed_rows)
                conn.commit()
                custom = [t for t in meta["custom_tables"] if t != tname]
                custom.append(tname)
                meta["custom_tables"] = custom
                _write_meta(meta)
                snap = _snapshot(conn, meta)
                snap["uploaded_table"] = tname
                snap["uploaded_rows"] = len(typed_rows)
                return snap

            if op == "table_drop":
                tname = _safe_ident(body.get("table") or "", "table name")
                if tname not in (meta.get("custom_tables") or []):
                    raise SupersetError("Only custom uploaded CSV tables can be dropped")
                conn.execute(f"DROP TABLE IF EXISTS {_q(tname)}")
                conn.commit()
                meta["custom_tables"] = [t for t in meta["custom_tables"] if t != tname]
                _write_meta(meta)
                return _snapshot(conn, meta)

            if op == "export_csv":
                sql = str(body.get("sql") or "").strip()
                if not sql and body.get("table"):
                    tname = _safe_ident(body.get("table"), "table")
                    sql = f"SELECT * FROM {_q(tname)} LIMIT 500"
                res = _execute_sql(conn, sql, limit=MAX_ROWS)
                buf = io.StringIO()
                w = csv.writer(buf)
                cols = res["columns"]
                w.writerow([_safe_cell(c) for c in cols])
                for r in res["rows"]:
                    w.writerow([_safe_cell(r.get(c)) for c in cols])
                return {"csv": buf.getvalue(), "filename": "superset-export.csv", "rowcount": res["rowcount"]}

            raise SupersetError(f"Unknown Superset op: {op}")
        finally:
            conn.close()
