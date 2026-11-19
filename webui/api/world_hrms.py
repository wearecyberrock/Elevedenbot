"""HR & People Operations from the World (Frappe HRMS · assimilated): detachable GPL-3.0 plugin bridge + live fallback.

POST /api/world/hrms {op: ...}

Frappe HRMS is GPL-3.0, so zero Frappe HRMS code is copied here. When an isolated Frappe HRMS container runs behind
/hrms/ (or HRMS_URL / ERPNEXT_URL + API credentials are configured), this module bridges live REST sync with upstream
Frappe HRMS; otherwise it runs natively on Assimilis's own storage so team directory, attendance, leave requests,
expense claims, pay run approvals, and hiring work cleanly out of the box.

State is stored in <STATE_DIR>/assimilis-hrms.json (overridable via ASSIMILIS_HRMS_DIR).
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import date
from pathlib import Path
from typing import Any

ATTENDANCE_STATUSES = ("present", "remote", "half_day", "absent")
DECISION_STATUSES = ("pending", "approved", "rejected")
OPENING_STATUSES = ("open", "paused", "closed")
DEFAULT_CURRENCY = "USD"

_lock = threading.Lock()


class HrmsError(ValueError):
    pass


def _state_file() -> Path:
    override = os.environ.get("ASSIMILIS_HRMS_DIR")
    if override:
        return Path(override) / "assimilis-hrms.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-hrms.json"


def _empty() -> dict[str, Any]:
    return {
        "employees": [],
        "attendance": [],
        "leave_requests": [],
        "expense_claims": [],
        "pay_runs": [],
        "openings": [],
    }


def _read() -> dict[str, Any]:
    try:
        raw = json.loads(_state_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    out = _empty()
    if isinstance(raw, dict):
        for k in out:
            out[k] = [x for x in raw.get(k, []) if isinstance(x, dict) and x.get("id")]
    return out


def _write(db: dict[str, Any]) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def _text(raw: Any, most: int, what: str = "", need: bool = False) -> str:
    s = " ".join(str(raw or "").split())[:most]
    if need and not s:
        raise HrmsError(f"Give {what}")
    return s


def _num(raw: Any, what: str, minimum: float = 0.0) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        raise HrmsError(f"{what} must be a number") from None
    if val != val or val < minimum:
        raise HrmsError(f"{what} must be at least {minimum:g}")
    return round(val, 2)


def _currency(raw: Any) -> str:
    c = re.sub(r"[^A-Za-z]", "", str(raw or DEFAULT_CURRENCY)).upper()[:6]
    return c or DEFAULT_CURRENCY


def _day(raw: Any) -> str:
    if not raw:
        return date.today().isoformat()
    try:
        return date.fromisoformat(str(raw)[:10]).isoformat()
    except ValueError:
        return date.today().isoformat()


def _upstream_config() -> dict[str, Any]:
    base = str(os.environ.get("HRMS_URL") or os.environ.get("ERPNEXT_URL") or "").strip().rstrip("/")
    key = str(os.environ.get("HRMS_API_KEY") or os.environ.get("ERPNEXT_API_KEY") or "").strip()
    secret = str(os.environ.get("HRMS_API_SECRET") or os.environ.get("ERPNEXT_API_SECRET") or "").strip()
    valid_url = False
    host = ""
    if base:
        parts = urllib.parse.urlsplit(base)
        valid_url = parts.scheme in ("http", "https") and bool(parts.hostname) and not (parts.username or parts.password)
        host = parts.netloc if valid_url else ""
    return {
        "configured": bool(valid_url and key and secret),
        "url_set": valid_url,
        "host": host,
        "base_url": base if valid_url else "",
        "token": f"token {key}:{secret}" if (key and secret) else "",
        "proxy_gui": "/hrms/",
    }


def _upstream_get(cfg: dict[str, Any], path: str) -> dict[str, Any]:
    if not cfg["configured"]:
        raise HrmsError("Frappe HRMS REST bridge is not configured (set HRMS_URL/ERPNEXT_URL and API key/secret)")
    url = cfg["base_url"] + (path if path.startswith("/") else "/" + path)
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": cfg["token"],
            "Accept": "application/json",
            "User-Agent": "Assimilis-HRMS-Bridge/1.0",
        },
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=4.0) as resp:
        return json.loads(resp.read(512 * 1024).decode("utf-8"))


def _summary(db: dict[str, Any]) -> dict[str, Any]:
    active_staff = sum(1 for e in db["employees"] if e.get("status", "active") == "active")
    pending_leaves = sum(1 for l in db["leave_requests"] if l.get("status") == "pending")
    pending_expenses = sum(1 for c in db["expense_claims"] if c.get("status") == "pending")
    pending_pay_runs = sum(1 for p in db["pay_runs"] if p.get("status") == "pending_owner_approval")
    open_roles = sum(int(o.get("openings_count") or 1) for o in db["openings"] if o.get("status", "open") == "open")
    return {
        "active_staff": active_staff,
        "pending_leaves": pending_leaves,
        "pending_expenses": pending_expenses,
        "pending_pay_runs": pending_pay_runs,
        "open_roles": open_roles,
    }


def _snapshot(db: dict[str, Any]) -> dict[str, Any]:
    cfg = _upstream_config()
    return {
        "employees": db["employees"],
        "attendance": db["attendance"][-200:],
        "leave_requests": db["leave_requests"],
        "expense_claims": db["expense_claims"],
        "pay_runs": db["pay_runs"],
        "openings": db["openings"],
        "summary": _summary(db),
        "upstream": {
            "configured": cfg["configured"],
            "url_set": cfg["url_set"],
            "host": cfg["host"],
            "proxy_gui": cfg["proxy_gui"],
        },
    }


def handle(body: Any) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "").strip()
    now = time.time()

    try:
        with _lock:
            db = _read()

            if op == "state":
                return _snapshot(db), 200

            if op == "employee_save":
                raw = body.get("employee") if isinstance(body.get("employee"), dict) else body
                eid = _text(raw.get("id"), 60)
                entry = {
                    "id": eid or _new_id("emp"),
                    "name": _text(raw.get("name"), 140, "employee name", need=True),
                    "role": _text(raw.get("role") or "Team Member", 120),
                    "department": _text(raw.get("department") or "Operations", 80),
                    "email": _text(raw.get("email"), 140),
                    "start_date": _day(raw.get("start_date")),
                    "status": "inactive" if str(raw.get("status")) == "inactive" else "active",
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["employees"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["employees"].append(entry)
                else:
                    db["employees"][idx] = entry
                _write(db)
                return {"employee": entry, "state": _snapshot(db)}, 200

            if op == "employee_delete":
                eid = _text(body.get("id"), 60, "employee id", need=True)
                db["employees"] = [x for x in db["employees"] if x["id"] != eid]
                _write(db)
                return {"deleted": eid, "state": _snapshot(db)}, 200

            if op == "attendance_mark":
                raw = body.get("attendance") if isinstance(body.get("attendance"), dict) else body
                emp_name = _text(raw.get("employee_name") or raw.get("employee"), 140, "employee", need=True)
                st = str(raw.get("status") or "present").strip().lower()
                if st not in ATTENDANCE_STATUSES:
                    st = "present"
                entry = {
                    "id": _new_id("att"),
                    "employee_id": _text(raw.get("employee_id"), 60),
                    "employee_name": emp_name,
                    "date": _day(raw.get("date")),
                    "status": st,
                    "note": _text(raw.get("note"), 200),
                    "updated_at": now,
                }
                db["attendance"].append(entry)
                _write(db)
                return {"attendance": entry, "state": _snapshot(db)}, 200

            if op == "leave_save":
                raw = body.get("leave") if isinstance(body.get("leave"), dict) else body
                entry = {
                    "id": _new_id("lve"),
                    "employee_name": _text(raw.get("employee_name") or raw.get("employee"), 140, "employee", need=True),
                    "leave_type": _text(raw.get("leave_type") or "Annual Leave", 60),
                    "from_date": _day(raw.get("from_date")),
                    "to_date": _day(raw.get("to_date") or raw.get("from_date")),
                    "reason": _text(raw.get("reason"), 300),
                    "status": "pending",
                    "created_at": now,
                }
                db["leave_requests"].append(entry)
                _write(db)
                return {"leave": entry, "state": _snapshot(db)}, 200

            if op == "leave_decide":
                lid = _text(body.get("id"), 60, "leave request id", need=True)
                decision = str(body.get("decision") or "").strip().lower()
                if decision not in ("approved", "rejected"):
                    raise HrmsError("Decision must be approved or rejected")
                item = next((x for x in db["leave_requests"] if x["id"] == lid), None)
                if not item:
                    raise HrmsError("Leave request not found")
                item["status"] = decision
                item["decided_at"] = now
                _write(db)
                return {"leave": item, "state": _snapshot(db)}, 200

            if op == "expense_save":
                raw = body.get("expense") if isinstance(body.get("expense"), dict) else body
                entry = {
                    "id": _new_id("exp"),
                    "employee_name": _text(raw.get("employee_name") or raw.get("employee"), 140, "employee", need=True),
                    "category": _text(raw.get("category") or "Travel & Supplies", 80),
                    "amount": _num(raw.get("amount"), "Expense amount", 0.01),
                    "currency": _currency(raw.get("currency")),
                    "note": _text(raw.get("note"), 300),
                    "status": "pending",
                    "created_at": now,
                }
                db["expense_claims"].append(entry)
                _write(db)
                return {"expense": entry, "state": _snapshot(db)}, 200

            if op == "expense_decide":
                cid = _text(body.get("id"), 60, "expense claim id", need=True)
                decision = str(body.get("decision") or "").strip().lower()
                if decision not in ("approved", "rejected"):
                    raise HrmsError("Decision must be approved or rejected")
                if decision == "approved" and body.get("owner_approved") is not True:
                    raise HrmsError("Owner approval required before approving expense reimbursement")
                item = next((x for x in db["expense_claims"] if x["id"] == cid), None)
                if not item:
                    raise HrmsError("Expense claim not found")
                item["status"] = decision
                item["decided_at"] = now
                _write(db)
                return {"expense": item, "state": _snapshot(db)}, 200

            if op == "pay_run_save":
                raw = body.get("pay_run") if isinstance(body.get("pay_run"), dict) else body
                entry = {
                    "id": _new_id("pay"),
                    "period_label": _text(raw.get("period_label"), 100, "pay period", need=True),
                    "employee_count": int(_num(raw.get("employee_count", len(db["employees"]) or 1), "Employee count", 1)),
                    "gross_total": _num(raw.get("gross_total"), "Gross total", 0.01),
                    "currency": _currency(raw.get("currency")),
                    "status": "pending_owner_approval",
                    "created_at": now,
                }
                db["pay_runs"].append(entry)
                _write(db)
                return {"pay_run": entry, "requires_owner_approval": True, "state": _snapshot(db)}, 200

            if op == "pay_run_approve":
                pid = _text(body.get("id"), 60, "pay run id", need=True)
                if body.get("owner_approved") is not True:
                    raise HrmsError("Owner approval required before approving any pay run")
                item = next((x for x in db["pay_runs"] if x["id"] == pid), None)
                if not item:
                    raise HrmsError("Pay run not found")
                item["status"] = "approved"
                item["approved_at"] = now
                _write(db)
                return {"pay_run": item, "state": _snapshot(db)}, 200

            if op == "opening_save":
                raw = body.get("opening") if isinstance(body.get("opening"), dict) else body
                oid = _text(raw.get("id"), 60)
                st = str(raw.get("status") or "open").strip().lower()
                if st not in OPENING_STATUSES:
                    st = "open"
                entry = {
                    "id": oid or _new_id("job"),
                    "title": _text(raw.get("title"), 140, "role title", need=True),
                    "department": _text(raw.get("department") or "General", 80),
                    "openings_count": int(_num(raw.get("openings_count", 1), "Openings count", 1)),
                    "status": st,
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["openings"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["openings"].append(entry)
                else:
                    db["openings"][idx] = entry
                _write(db)
                return {"opening": entry, "state": _snapshot(db)}, 200

            if op == "opening_delete":
                oid = _text(body.get("id"), 60, "opening id", need=True)
                db["openings"] = [x for x in db["openings"] if x["id"] != oid]
                _write(db)
                return {"deleted": oid, "state": _snapshot(db)}, 200

            if op == "upstream_status":
                cfg = _upstream_config()
                if not cfg["configured"]:
                    return {"configured": False, "reachable": False, "proxy_gui": cfg["proxy_gui"]}, 200
                try:
                    ping = _upstream_get(cfg, "/api/method/ping")
                    return {"configured": True, "reachable": True, "host": cfg["host"], "ping": ping, "proxy_gui": cfg["proxy_gui"]}, 200
                except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                    return {"configured": True, "reachable": False, "host": cfg["host"], "error": str(exc), "proxy_gui": cfg["proxy_gui"]}, 200

            if op == "upstream_sync":
                cfg = _upstream_config()
                if not cfg["configured"]:
                    raise HrmsError("Set HRMS_URL/ERPNEXT_URL, API key, and API secret to sync from Frappe HRMS")
                synced_counts = {"employees": 0}
                try:
                    res = _upstream_get(cfg, "/api/resource/Employee?fields=[\"name\",\"employee_name\",\"designation\",\"department\",\"status\",\"date_of_joining\"]&limit_page_length=100")
                    for row in (res.get("data") or []):
                        uid = "hrms-" + _text(row.get("name"), 40)
                        if not any(x["id"] == uid for x in db["employees"]):
                            db["employees"].append({
                                "id": uid,
                                "name": _text(row.get("employee_name") or row.get("name"), 140),
                                "role": _text(row.get("designation") or "Team Member", 120),
                                "department": _text(row.get("department") or "Operations", 80),
                                "email": "",
                                "start_date": _day(row.get("date_of_joining")),
                                "status": "inactive" if str(row.get("status")).lower() == "left" else "active",
                                "updated_at": now,
                            })
                            synced_counts["employees"] += 1
                    _write(db)
                    return {"synced": synced_counts, "state": _snapshot(db)}, 200
                except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                    raise HrmsError(f"Frappe HRMS upstream sync failed: {exc}") from None

    except HrmsError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown op"}, 400
