"""ERPNext & Frappe HRMS isolated plugin bridges + Agent Purchasing Guardrails + Superset live sync (v0.49.11)."""
from __future__ import annotations

import re

import csv
import io
import json
import sqlite3
from pathlib import Path

import pytest

WEBUI = Path(__file__).resolve().parent.parent
STATIC = WEBUI / "static"
JS = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
CATALOG = json.loads((STATIC / "assimilis-plugins.json").read_text(encoding="utf-8"))
DEPLOY_DIR = WEBUI / "deployment" / "assimilis-business-suite"


@pytest.fixture()
def erp(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_ERP_DIR", str(tmp_path))
    from api import world_erp
    return world_erp


@pytest.fixture()
def hrms(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_HRMS_DIR", str(tmp_path))
    from api import world_hrms
    return world_hrms


def test_gpl_isolation_and_catalog_entries():
    # Owner, 2026-11-21: "use the actual GUI", "no docker". Each GPL app is its own natively installed program
    # (deployment/assimilis-real-apps), built from its full source in components/ (owner, 2026-11-21).
    by_id = {p["id"]: p for p in CATALOG["plugins"]}
    for pid, native_key, app, path in (
        ("openproject", "projects", "", "/openproject/"),
        ("erpnext", "erp", "frappe", "/app"),
        ("frappe-hrms", "hrms", "frappe", "/app/hr"),
    ):
        p = by_id[pid]
        assert p["licence"] == "GPL-3.0"
        assert p["comes_in"] == "plugin"
        assert p["native"] == native_key
        assert p["connect"]["real_app"] == app and p["connect"]["real_path"] == path
        assert p["connect"]["url"] == ""
    assert not (DEPLOY_DIR / "docker-compose.yml").exists()
    assert not (DEPLOY_DIR / "nginx-business-suite.conf").exists()
    real = WEBUI / "deployment" / "assimilis-real-apps"
    op = (real / "openproject" / "nginx-openproject.conf").read_text(encoding="utf-8")
    assert "location ^~ /openproject/" in op and "auth_request /_assimilis_owner_check;" in op
    frappe = (real / "frappe" / "nginx-frappe-8444.conf").read_text(encoding="utf-8")
    assert "auth_request /_assimilis_owner_check;" in frappe and "127.0.0.1:8000" in frappe


def test_erp_invoices_gl_balance_and_purchasing_owner_approval(erp):
    # Create unpaid sales invoice -> posts balanced Debit AR / Credit Sales
    out, code = erp.handle({"op": "invoice_save", "invoice": {"customer": "Acme Ltd", "amount": 250.0, "currency": "USD"}})
    assert code == 200
    inv = out["invoice"]
    assert inv["status"] == "unpaid"
    assert out["state"]["summary"]["receivables"] == 250.0
    assert out["state"]["summary"]["gl_balanced"] is True

    # Mark paid -> posts Payment Entry & moves to collected
    paid, code = erp.handle({"op": "invoice_mark_paid", "id": inv["id"]})
    assert code == 200
    assert paid["invoice"]["status"] == "paid"
    assert paid["state"]["summary"]["collected"] == 250.0
    assert paid["state"]["summary"]["receivables"] == 0.0
    assert paid["state"]["summary"]["gl_balanced"] is True

    # Agent buying intent via Composio: MUST land in pending_owner_approval even if caller sends approved
    req_out, code = erp.handle({
        "op": "purchase_request",
        "provider": "composio",
        "agent_id": "accountant",
        "vendor": "CloudHost Pro",
        "title": "Annual GPU server credit",
        "amount": 120.0,
        "status": "approved",
        "payload": {"api_key": "secret-should-redact", "sku": "gpu-120"},
    })
    assert code == 200 and req_out["requires_owner_approval"] is True
    pr = req_out["purchase_request"]
    assert pr["status"] == "pending_owner_approval"
    assert pr["payload"]["api_key"] == "[redacted]"
    assert req_out["state"]["summary"]["pending_approvals"] == 1

    # Attempt to approve WITHOUT owner_approved=True MUST fail
    denied, code = erp.handle({"op": "approve_purchase", "id": pr["id"], "decision": "approve"})
    assert code == 400 and "Owner approval required" in denied["error"]

    # Approve WITH owner_approved=True -> creates linked Purchase Order + balanced GL
    approved, code = erp.handle({"op": "approve_purchase", "id": pr["id"], "decision": "approve", "owner_approved": True})
    assert code == 200
    assert approved["dispatch_ready"] is True and approved["provider"] == "composio"
    assert approved["purchase_request"]["status"] == "approved"
    assert approved["purchase_order"]["total_cost"] == 120.0
    assert approved["state"]["summary"]["payables"] == 120.0
    assert approved["state"]["summary"]["gl_balanced"] is True

    # Formula-safe CSV export
    erp.handle({"op": "item_save", "item": {"name": "=HYPERLINK(\"http://evil\")", "qty": 3, "valuation_rate": 15}})
    csv_out, code = erp.handle({"op": "export_csv", "kind": "items"})
    assert code == 200
    rows = list(csv.reader(io.StringIO(csv_out["csv"])))
    assert rows[1][2].startswith("'=")


def test_hrms_team_leave_expense_and_pay_run_approvals(hrms):
    out, code = hrms.handle({"op": "employee_save", "employee": {"name": "Nadia Ali", "role": "Ops Lead", "department": "Operations"}})
    assert code == 200 and out["state"]["summary"]["active_staff"] == 1

    att, code = hrms.handle({"op": "attendance_mark", "employee_name": "Nadia Ali", "status": "present"})
    assert code == 200 and len(att["state"]["attendance"]) == 1

    lve, code = hrms.handle({"op": "leave_save", "leave": {"employee_name": "Nadia Ali", "leave_type": "Annual Leave"}})
    assert code == 200 and lve["leave"]["status"] == "pending"
    dec, code = hrms.handle({"op": "leave_decide", "id": lve["leave"]["id"], "decision": "approved"})
    assert code == 200 and dec["leave"]["status"] == "approved"

    exp, code = hrms.handle({"op": "expense_save", "expense": {"employee_name": "Nadia Ali", "category": "Travel", "amount": 85.5}})
    assert code == 200 and exp["expense"]["status"] == "pending"
    denied, code = hrms.handle({"op": "expense_decide", "id": exp["expense"]["id"], "decision": "approved"})
    assert code == 400 and "Owner approval required" in denied["error"]
    ok_exp, code = hrms.handle({"op": "expense_decide", "id": exp["expense"]["id"], "decision": "approved", "owner_approved": True})
    assert code == 200 and ok_exp["expense"]["status"] == "approved"

    pr, code = hrms.handle({"op": "pay_run_save", "pay_run": {"period_label": "Nov 2026", "gross_total": 4500.0}})
    assert code == 200 and pr["pay_run"]["status"] == "pending_owner_approval"
    denied_pr, code = hrms.handle({"op": "pay_run_approve", "id": pr["pay_run"]["id"]})
    assert code == 400 and "Owner approval required" in denied_pr["error"]
    ok_pr, code = hrms.handle({"op": "pay_run_approve", "id": pr["pay_run"]["id"], "owner_approved": True})
    assert code == 200 and ok_pr["pay_run"]["status"] == "approved"


def test_superset_auto_ingests_erp_and_hrms_tables(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_ERP_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_HRMS_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_SUPERSET_DIR", str(tmp_path))
    from api import world_erp, world_hrms, world_superset

    world_erp.handle({"op": "invoice_save", "invoice": {"customer": "Beta Corp", "amount": 900.0}})
    world_hrms.handle({"op": "employee_save", "employee": {"name": "Sam Kim", "role": "Engineer", "department": "R&D"}})

    snap = world_superset.handle({"op": "refresh_sources"})
    table_names = {t["name"] for t in snap["tables"]}
    assert {"erp_invoices", "erp_purchase_orders", "erp_inventory", "erp_purchase_requests", "hrms_employees", "hrms_expense_claims", "hrms_leave_requests"} <= table_names
    res = world_superset.handle({"op": "sql_run", "sql": "SELECT customer, amount FROM erp_invoices"})
    assert res["rowcount"] == 1 and res["rows"][0]["customer"] == "Beta Corp"


def test_routes_js_css_and_cache_version_wired():
    assert 'if parsed.path == "/api/world/erp":' in ROUTES and "world_erp.handle(body)" in ROUTES
    assert 'if parsed.path == "/api/world/hrms":' in ROUTES and "world_hrms.handle(body)" in ROUTES
    assert 'if parsed.path in ("/erp", "/erp/", "/erp.html", "/hrms", "/hrms/", "/hrms.html", "/projects", "/projects/", "/projects.html"):' in ROUTES
    for fname in ("erp.html", "hrms.html", "projects.html", "biz-suite-app.js"):
        assert (STATIC / fname).is_file(), fname
    for html_name, suite in (("erp.html", "erp"), ("hrms.html", "hrms"), ("projects.html", "projects")):
        txt = (STATIC / html_name).read_text(encoding="utf-8")
        assert f'data-suite="{suite}"' in txt
        assert re.search(r"biz-suite-app\.js\?v=\d+\.\d+\.\d+", txt)
    for sym in ("PLUG_NATIVE.erp = {", "PLUG_NATIVE.hrms = {", "plugUpstreamUrl(", "plugUpstreamToggle(", "erpApprovePurchase(", "hrmsApprovePayRun("):
        assert sym in JS, sym
    assert "assimilis-biz-suite" in JS and "assimilis-biz-suite" in (STATIC / "biz-suite-app.js").read_text(encoding="utf-8")
    assert ".plug-launch-bar" in CSS and ".erp-shell" in CSS and ".hrms-shell" in CSS

