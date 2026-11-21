"""HR & People Operations from the World (Frappe HRMS · assimilated): detachable GPL-3.0 plugin bridge + live fallback.

POST /api/world/hrms {op: ...}

Frappe HRMS is GPL-3.0, so zero Frappe HRMS code is copied here. When an isolated Frappe HRMS container runs behind
/hrms/ (or HRMS_URL / ERPNEXT_URL + API credentials are configured), this module bridges live REST sync with upstream
Frappe HRMS; otherwise it runs natively on Assimilis's own storage so team directory, attendance, leave requests,
expense claims, pay run calculations/approvals, and hiring work cleanly out of the box.

State is stored in <STATE_DIR>/assimilis-hrms.json (overridable via at_root() or ASSIMILIS_HRMS_DIR).
"""
from __future__ import annotations

import contextvars
import json
import math
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from contextlib import contextmanager
from datetime import date
from pathlib import Path
from typing import Any, Iterator

ATTENDANCE_STATUSES = ("present", "remote", "half_day", "absent")
DECISION_STATUSES = ("pending", "approved", "rejected")
OPENING_STATUSES = ("open", "paused", "closed")
PAY_FREQUENCIES = ("monthly", "biweekly", "weekly")
PAYMENT_METHODS = ("bank_transfer", "check", "direct_deposit")
DEFAULT_CURRENCY = "USD"

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_hrms_root", default=None)


class HrmsError(ValueError):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope HRMS state to an isolated tenant directory for the active context."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_dir() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx)
    override = os.environ.get("ASSIMILIS_HRMS_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _state_file() -> Path:
    return _state_dir() / "assimilis-hrms.json"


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


def _num(raw: Any, what: str, minimum: float = 0.0, maximum: float | None = None) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        raise HrmsError(f"{what} must be a number") from None
    if not math.isfinite(val) or val < minimum:
        raise HrmsError(f"{what} must be a finite number at least {minimum:g}")
    if maximum is not None and val > maximum:
        raise HrmsError(f"{what} must be at most {maximum:g}")
    return round(val, 4 if maximum == 0.6 else 2)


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


def _calculate_payroll(db: dict[str, Any], period: str, hours_by_employee: dict[str, Any] | None = None) -> dict[str, Any]:
    active_emps = [e for e in db["employees"] if e.get("status", "active") == "active"]
    hours_map = hours_by_employee if isinstance(hours_by_employee, dict) else {}
    payslips: list[dict[str, Any]] = []
    gross_total = 0.0
    tax_total = 0.0
    deductions_total = 0.0
    net_total = 0.0

    for emp in active_emps:
        eid = emp["id"]
        ename = emp["name"]
        freq = str(emp.get("pay_frequency") or "monthly").lower()
        periods_per_year = 12.0 if freq == "monthly" else (26.0 if freq == "biweekly" else 52.0)
        default_hours = 160.0 if freq == "monthly" else (80.0 if freq == "biweekly" else 40.0)
        salary = float(emp.get("salary") or 0.0)
        hourly_rate = float(emp.get("hourly_rate") or 0.0)
        tax_rate = float(emp.get("tax_rate") if emp.get("tax_rate") is not None else 0.2)
        fixed_ded = float(emp.get("deductions") or 0.0)

        emp_hours = hours_map.get(eid) if eid in hours_map else hours_map.get(ename)
        if emp_hours is not None:
            hrs = _num(emp_hours, f"Hours for {ename}", 0.0)
        else:
            hrs = default_hours

        if hourly_rate > 0 and (salary <= 0 or emp_hours is not None):
            gross = round(hourly_rate * hrs, 2)
        elif salary > 0:
            gross = round(salary / periods_per_year, 2)
        else:
            gross = 0.0

        tax = round(gross * tax_rate, 2)
        ded = round(min(fixed_ded, max(0.0, gross - tax)), 2)
        net = round(max(0.0, gross - tax - ded), 2)

        gross_total = round(gross_total + gross, 2)
        tax_total = round(tax_total + tax, 2)
        deductions_total = round(deductions_total + ded, 2)
        net_total = round(net_total + net, 2)

        payslips.append({
            "employee_id": eid,
            "employee_name": ename,
            "role": emp.get("role", ""),
            "department": emp.get("department", ""),
            "pay_frequency": freq,
            "hours_worked": hrs,
            "gross": gross,
            "tax_rate": tax_rate,
            "tax": tax,
            "deductions": ded,
            "net": net,
            "payment_method": emp.get("payment_method", "direct_deposit"),
            "bank_ref": emp.get("bank_ref", ""),
        })

    return {
        "ok": True,
        "period": period,
        "employee_count": len(active_emps),
        "gross_total": gross_total,
        "tax_total": tax_total,
        "deductions_total": deductions_total,
        "net_total": net_total,
        "payslips": payslips,
    }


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
        "ok": True,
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
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "hrms"})
    now = time.time()

    try:
        with _lock:
            db = _read()

            if op == "state":
                return _snapshot(db), 200

            if op == "employee_save":
                raw = body.get("employee") if isinstance(body.get("employee"), dict) else body
                eid = _text(raw.get("id"), 60)
                prev = next((x for x in db["employees"] if x["id"] == eid), None) if eid else None
                freq = str(raw.get("pay_frequency") or (prev.get("pay_frequency") if prev else "monthly")).strip().lower()
                if freq not in PAY_FREQUENCIES:
                    freq = "monthly"
                pmethod = str(raw.get("payment_method") or (prev.get("payment_method") if prev else "direct_deposit")).strip().lower()
                if pmethod not in PAYMENT_METHODS:
                    pmethod = "direct_deposit"
                salary = _num(raw.get("salary", prev.get("salary", 0.0) if prev else 0.0), "Salary", 0.0)
                hourly_rate = _num(raw.get("hourly_rate", prev.get("hourly_rate", 0.0) if prev else 0.0), "Hourly rate", 0.0)
                tax_rate = _num(raw.get("tax_rate", prev.get("tax_rate", 0.2) if prev else 0.2), "Tax rate", 0.0, 0.6)
                deductions = _num(raw.get("deductions", prev.get("deductions", 0.0) if prev else 0.0), "Deductions", 0.0)

                entry = {
                    "id": eid or _new_id("emp"),
                    "name": _text(raw.get("name") or (prev["name"] if prev else ""), 140, "employee name", need=True),
                    "role": _text(raw.get("role") or (prev.get("role") if prev else "Team Member"), 120),
                    "department": _text(raw.get("department") or (prev.get("department") if prev else "Operations"), 80),
                    "email": _text(raw.get("email") if raw.get("email") is not None else (prev.get("email") if prev else ""), 140),
                    "start_date": _day(raw.get("start_date") or (prev.get("start_date") if prev else None)),
                    "status": "inactive" if str(raw.get("status") or (prev.get("status") if prev else "active")) == "inactive" else "active",
                    "salary": salary,
                    "hourly_rate": hourly_rate,
                    "pay_frequency": freq,
                    "tax_rate": tax_rate,
                    "deductions": deductions,
                    "payment_method": pmethod,
                    "bank_ref": _text(raw.get("bank_ref") if raw.get("bank_ref") is not None else (prev.get("bank_ref") if prev else ""), 80),
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["employees"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["employees"].append(entry)
                else:
                    db["employees"][idx] = entry
                _write(db)
                out = {"ok": True, "employee": entry, "state": _snapshot(db)}
                from api import real_app_bridge
                m = real_app_bridge.mirror_write("hrms", "create_employee", {"name": entry.get("name"), "role": entry.get("role"), "department": entry.get("department")})
                if m.get("synced"):
                    out["real_app_sync"] = m
                return out, 200

            if op == "employee_delete":
                eid = _text(body.get("id"), 60, "employee id", need=True)
                db["employees"] = [x for x in db["employees"] if x["id"] != eid]
                _write(db)
                return {"ok": True, "deleted": eid, "state": _snapshot(db)}, 200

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
                return {"ok": True, "attendance": entry, "state": _snapshot(db)}, 200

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
                out = {"ok": True, "leave": entry, "state": _snapshot(db)}
                from api import real_app_bridge
                m = real_app_bridge.mirror_write("hrms", "create_leave", {"employee": entry.get("employee_name") or entry.get("employee_id"), "leave_type": entry.get("leave_type"), "from_date": entry.get("from_date"), "to_date": entry.get("to_date"), "reason": entry.get("reason")})
                if m.get("synced"):
                    out["real_app_sync"] = m
                return out, 200

            if op == "leave_decide":
                lid = _text(body.get("id"), 60, "leave request id", need=True)
                decision = str(body.get("decision") or "").strip().lower()
                if decision not in ("approved", "rejected"):
                    raise HrmsError("Decision must be approved or rejected")
                item = next((x for x in db["leave_requests"] if x["id"] == lid), None)
                if not item:
                    raise HrmsError("Leave request not found")
                if item.get("status") not in ("pending", "pending_owner_approval"):
                    raise HrmsError(f"Leave request is already {item.get('status')}")
                item["status"] = decision
                item["decided_at"] = now
                _write(db)
                return {"ok": True, "leave": item, "state": _snapshot(db)}, 200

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
                return {"ok": True, "expense": entry, "state": _snapshot(db)}, 200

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
                if item.get("status") not in ("pending", "pending_owner_approval"):
                    raise HrmsError(f"Expense claim is already {item.get('status')}")
                item["status"] = decision
                item["decided_at"] = now

                erp_gl_ref = ""
                post_to_erp = body.get("post_to_erp", True)
                if decision == "approved" and post_to_erp:
                    try:
                        from api import world_erp
                        amt = float(item.get("amount") or 0.0)
                        if amt > 0:
                            gl_out, gl_code = world_erp.handle({
                                "op": "gl_save",
                                "ref": item["id"],
                                "voucher_type": "Expense Claim",
                                "memo": f"Expense reimbursement: {item['employee_name']} ({item.get('category', 'Expense')})",
                                "lines": [
                                    {"account": "Operating Expenses", "debit": amt, "credit": 0.0},
                                    {"account": "Cash & Bank", "debit": 0.0, "credit": amt},
                                ],
                            })
                            if gl_code == 200:
                                erp_gl_ref = gl_out.get("ref", item["id"])
                                item["erp_gl_ref"] = erp_gl_ref
                    except Exception:
                        pass

                _write(db)
                res: dict[str, Any] = {"ok": True, "expense": item, "state": _snapshot(db)}
                if erp_gl_ref:
                    res["erp_gl_ref"] = erp_gl_ref
                return res, 200

            if op == "pay_run_calculate":
                period = _text(body.get("period") or body.get("period_label") or date.today().strftime("%b %Y"), 100, "pay period", need=True)
                calc = _calculate_payroll(db, period, body.get("hours_by_employee"))
                calc["state"] = _snapshot(db)
                return calc, 200

            if op == "pay_run_save":
                raw = body.get("pay_run") if isinstance(body.get("pay_run"), dict) else body
                period_label = _text(raw.get("period_label") or raw.get("period"), 100, "pay period", need=True)
                active_count = sum(1 for e in db["employees"] if e.get("status", "active") == "active")
                auto_calc = bool(raw.get("auto_calculate")) or (raw.get("gross_total") is None and active_count > 0)

                calc_res = None
                if auto_calc:
                    calc_res = _calculate_payroll(db, period_label, raw.get("hours_by_employee"))

                if raw.get("employee_count") is not None:
                    emp_count = int(_num(raw.get("employee_count"), "Employee count", 1))
                else:
                    emp_count = active_count if active_count > 0 else 1

                if raw.get("gross_total") is not None:
                    gross_total = _num(raw.get("gross_total"), "Gross total", 0.01)
                elif calc_res and calc_res["gross_total"] > 0:
                    gross_total = calc_res["gross_total"]
                else:
                    raise HrmsError("Gross total must be a number at least 0.01")

                payslips = raw.get("payslips") if isinstance(raw.get("payslips"), list) else (calc_res["payslips"] if calc_res else [])
                tax_total = _num(raw.get("tax_total", calc_res["tax_total"] if calc_res else 0.0), "Tax total", 0.0)
                deductions_total = _num(raw.get("deductions_total", calc_res["deductions_total"] if calc_res else 0.0), "Deductions total", 0.0)
                net_total = _num(
                    raw.get("net_total", calc_res["net_total"] if calc_res else round(max(0.0, gross_total - tax_total - deductions_total), 2)),
                    "Net total",
                    0.0,
                )

                entry = {
                    "id": _new_id("pay"),
                    "period_label": period_label,
                    "employee_count": emp_count,
                    "gross_total": gross_total,
                    "tax_total": tax_total,
                    "deductions_total": deductions_total,
                    "net_total": net_total,
                    "payslips": payslips,
                    "currency": _currency(raw.get("currency")),
                    "status": "pending_owner_approval",
                    "created_at": now,
                }
                db["pay_runs"].append(entry)
                _write(db)
                return {"ok": True, "pay_run": entry, "requires_owner_approval": True, "state": _snapshot(db)}, 200

            if op == "pay_run_approve":
                pid = _text(body.get("id"), 60, "pay run id", need=True)
                if body.get("owner_approved") is not True:
                    raise HrmsError("Owner approval required before approving any pay run")
                item = next((x for x in db["pay_runs"] if x["id"] == pid), None)
                if not item:
                    raise HrmsError("Pay run not found")
                if item.get("status") != "pending_owner_approval":
                    raise HrmsError(f"Pay run is already {item.get('status')}")
                item["status"] = "approved"
                item["approved_at"] = now

                erp_gl_ref = ""
                post_to_erp = body.get("post_to_erp", True)
                if post_to_erp:
                    try:
                        from api import world_erp
                        gross = round(float(item.get("gross_total") or 0.0), 2)
                        tax = round(float(item.get("tax_total") or 0.0), 2)
                        ded = round(float(item.get("deductions_total") or 0.0), 2)
                        net = round(float(item.get("net_total") if item.get("net_total") is not None else (gross - tax - ded)), 2)
                        if gross > 0:
                            gl_lines = [{"account": "Payroll Expense", "debit": gross, "credit": 0.0}]
                            if net > 0:
                                gl_lines.append({"account": "Cash & Bank", "debit": 0.0, "credit": net})
                            rem_credit = round(gross - net, 2)
                            if rem_credit > 0:
                                gl_lines.append({"account": "Payroll Tax Payable", "debit": 0.0, "credit": rem_credit})
                            gl_out, gl_code = world_erp.handle({
                                "op": "gl_save",
                                "ref": item["id"],
                                "voucher_type": "Payroll Entry",
                                "memo": f"Approved payroll run: {item['period_label']}",
                                "lines": gl_lines,
                            })
                            if gl_code == 200:
                                erp_gl_ref = gl_out.get("ref", item["id"])
                                item["erp_gl_ref"] = erp_gl_ref
                    except Exception:
                        pass

                _write(db)
                res_pr: dict[str, Any] = {"ok": True, "pay_run": item, "state": _snapshot(db)}
                if erp_gl_ref:
                    res_pr["erp_gl_ref"] = erp_gl_ref
                return res_pr, 200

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
                return {"ok": True, "opening": entry, "state": _snapshot(db)}, 200

            if op == "opening_delete":
                oid = _text(body.get("id"), 60, "opening id", need=True)
                db["openings"] = [x for x in db["openings"] if x["id"] != oid]
                _write(db)
                return {"ok": True, "deleted": oid, "state": _snapshot(db)}, 200

            if op == "upstream_status":
                cfg = _upstream_config()
                if not cfg["configured"]:
                    return {"ok": True, "configured": False, "reachable": False, "proxy_gui": cfg["proxy_gui"]}, 200
                try:
                    ping = _upstream_get(cfg, "/api/method/ping")
                    return {"ok": True, "configured": True, "reachable": True, "host": cfg["host"], "ping": ping, "proxy_gui": cfg["proxy_gui"]}, 200
                except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                    return {"ok": True, "configured": True, "reachable": False, "host": cfg["host"], "error": str(exc), "proxy_gui": cfg["proxy_gui"]}, 200

            if op == "upstream_sync":
                cfg = _upstream_config()
                if not cfg["configured"]:
                    raise HrmsError("Set HRMS_URL/ERPNEXT_URL, API key, and API secret to sync from Frappe HRMS")
                synced_counts = {"employees": 0}
                try:
                    q_emp = urllib.parse.urlencode({
                        "fields": json.dumps(["name", "employee_name", "designation", "department", "status", "date_of_joining"]),
                        "limit_page_length": 100,
                    })
                    res = _upstream_get(cfg, f"/api/resource/Employee?{q_emp}")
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
                                "salary": 0.0,
                                "hourly_rate": 0.0,
                                "pay_frequency": "monthly",
                                "tax_rate": 0.2,
                                "deductions": 0.0,
                                "payment_method": "direct_deposit",
                                "bank_ref": "",
                                "updated_at": now,
                            })
                            synced_counts["employees"] += 1
                    _write(db)
                    return {"ok": True, "synced": synced_counts, "state": _snapshot(db)}, 200
                except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                    raise HrmsError(f"Frappe HRMS upstream sync failed: {exc}") from None

    except HrmsError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown op"}, 400
