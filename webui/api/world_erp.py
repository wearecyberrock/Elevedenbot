"""ERP & Accounting from the World (ERPNext · assimilated): detachable GPL-3.0 plugin bridge + live fallback.

POST /api/world/erp {op: ...}

ERPNext is GPL-3.0, so zero ERPNext/Frappe code is copied here. When an isolated ERPNext container runs behind
/erpnext/ (or ERPNEXT_URL + ERPNEXT_API_KEY + ERPNEXT_API_SECRET are configured), this module bridges live REST sync
with upstream ERPNext; otherwise it runs natively on Assimilis's own storage so accounting, inventory, invoicing,
and purchase approvals work offline out of the box.

Crucial Safety Invariant (Agent Buying / Composio / Stripe / Browser Checkout):
  Every agent-initiated purchase intent (`purchase_request`) ALWAYS lands in `pending_owner_approval`.
  Money NEVER moves without explicit `approve_purchase` with `owner_approved=True`.

State is stored in <STATE_DIR>/assimilis-erp.json (overridable via at_root() or ASSIMILIS_ERP_DIR).
"""
from __future__ import annotations

import contextvars
import csv
import io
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

MAX_ITEMS = 5000
MAX_ENTRIES = 10000
INVOICE_STATUSES = ("draft", "unpaid", "paid", "overdue", "cancelled")
PO_STATUSES = ("draft", "pending_owner_approval", "approved", "ordered", "received", "paid", "cancelled")
PURCHASE_PROVIDERS = ("erpnext_po", "composio", "stripe", "browser_checkout", "custom_webhook")
DEFAULT_CURRENCY = "USD"

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_erp_root", default=None)


class ErpError(ValueError):
    pass


@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope ERP state to an isolated tenant directory for the active context."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _state_dir() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx)
    override = os.environ.get("ASSIMILIS_ERP_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _state_file() -> Path:
    return _state_dir() / "assimilis-erp.json"


def _empty() -> dict[str, Any]:
    return {
        "items": [],
        "suppliers": [],
        "customers": [],
        "sales_invoices": [],
        "credit_notes": [],
        "purchase_orders": [],
        "purchase_requests": [],
        "gl_entries": [],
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
        raise ErpError(f"Give {what}")
    return s


def _num(raw: Any, what: str, minimum: float = 0.0) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        raise ErpError(f"{what} must be a number") from None
    if not math.isfinite(val) or val < minimum:
        raise ErpError(f"{what} must be a finite number at least {minimum:g}")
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


def _safe_cell(val: Any) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _redact_payload(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    clean: dict[str, Any] = {}
    for k, v in list(raw.items())[:25]:
        ks = _text(k, 60)
        if not ks:
            continue
        if any(s in ks.lower() for s in ("secret", "password", "token", "card", "cvv", "apikey", "api_key")):
            clean[ks] = "[redacted]"
        elif isinstance(v, (int, float, bool)):
            if isinstance(v, float) and not math.isfinite(v):
                raise ErpError(f"Invalid non-finite value in payload field {ks}")
            clean[ks] = v
        else:
            clean[ks] = _text(v, 300)
    return clean


def _post_gl_pair(
    db: dict[str, Any],
    *,
    tx_date: str,
    debit_account: str,
    credit_account: str,
    amount: float,
    voucher_type: str,
    voucher_no: str,
    remarks: str,
) -> None:
    if not math.isfinite(amount) or amount <= 0:
        return
    amt = round(float(amount), 2)
    if amt <= 0:
        return
    db["gl_entries"].append({
        "id": _new_id("gl"),
        "date": tx_date,
        "account": debit_account,
        "against": credit_account,
        "debit": amt,
        "credit": 0.0,
        "voucher_type": voucher_type,
        "voucher_no": voucher_no,
        "remarks": remarks[:200],
    })
    db["gl_entries"].append({
        "id": _new_id("gl"),
        "date": tx_date,
        "account": credit_account,
        "against": debit_account,
        "debit": 0.0,
        "credit": amt,
        "voucher_type": voucher_type,
        "voucher_no": voucher_no,
        "remarks": remarks[:200],
    })
    if len(db["gl_entries"]) > MAX_ENTRIES:
        overflow = len(db["gl_entries"]) - MAX_ENTRIES
        if overflow % 2 == 1:
            overflow += 1
        db["gl_entries"] = db["gl_entries"][overflow:]


def _reverse_voucher_gl(db: dict[str, Any], voucher_no: str, reason: str, tx_date: str | None = None) -> int:
    """Post exact reversing entries for all net balances posted by voucher_no so far."""
    d_str = tx_date or date.today().isoformat()
    net_by_acct: dict[str, float] = {}
    vtype = "GL Reversal"
    for g in db["gl_entries"]:
        if g.get("voucher_no") == voucher_no:
            acct = str(g.get("account") or "")
            net_by_acct[acct] = round(net_by_acct.get(acct, 0.0) + float(g.get("debit") or 0) - float(g.get("credit") or 0), 2)
            vtype = str(g.get("voucher_type") or vtype)
    added = 0
    for acct, net in list(net_by_acct.items()):
        if abs(net) < 0.005:
            continue
        db["gl_entries"].append({
            "id": _new_id("gl"),
            "date": d_str,
            "account": acct,
            "against": "Reversal",
            "debit": round(-net, 2) if net < 0 else 0.0,
            "credit": round(net, 2) if net > 0 else 0.0,
            "voucher_type": vtype,
            "voucher_no": voucher_no,
            "remarks": f"Reversal ({reason})"[:200],
        })
        added += 1
    return added


def _post_invoice_gl(db: dict[str, Any], inv: dict[str, Any], cogs_amount: float = 0.0) -> None:
    """Post canonical balanced GL entries for an active (unpaid/overdue/paid) invoice."""
    tx_date = date.today().isoformat()
    subtotal = round(float(inv.get("subtotal", inv.get("amount", 0.0))), 2)
    tax_amount = round(float(inv.get("tax_amount", 0.0)), 2)
    total = round(float(inv.get("amount", subtotal + tax_amount)), 2)
    status = inv.get("status", "unpaid")

    # 1. Revenue + Tax liability against AR
    if subtotal > 0:
        _post_gl_pair(
            db,
            tx_date=tx_date,
            debit_account="Accounts Receivable",
            credit_account="Sales Revenue",
            amount=subtotal,
            voucher_type="Sales Invoice",
            voucher_no=inv["id"],
            remarks=f"Invoice {inv['customer']}",
        )
    if tax_amount > 0:
        _post_gl_pair(
            db,
            tx_date=tx_date,
            debit_account="Accounts Receivable",
            credit_account="Sales Tax Payable",
            amount=tax_amount,
            voucher_type="Sales Invoice",
            voucher_no=inv["id"],
            remarks=f"Tax on invoice {inv['customer']}",
        )
    # 2. If status == 'paid', also post settlement DR Cash & Bank / CR Accounts Receivable
    if status == "paid" and total > 0:
        _post_gl_pair(
            db,
            tx_date=tx_date,
            debit_account="Cash & Bank",
            credit_account="Accounts Receivable",
            amount=total,
            voucher_type="Payment Entry",
            voucher_no=inv["id"],
            remarks=f"Settlement from {inv['customer']}",
        )
    # 3. If inventory was deducted, post COGS
    if cogs_amount > 0:
        _post_gl_pair(
            db,
            tx_date=tx_date,
            debit_account="Cost of Goods Sold",
            credit_account="Inventory",
            amount=cogs_amount,
            voucher_type="Sales Invoice",
            voucher_no=inv["id"],
            remarks=f"COGS for {inv['id']}",
        )


def _find_item(db: dict[str, Any], sku_or_id: str) -> dict[str, Any] | None:
    needle = str(sku_or_id or "").strip().lower()
    if not needle:
        return None
    for it in db["items"]:
        if str(it.get("id") or "").lower() == needle or str(it.get("sku") or "").lower() == needle or str(it.get("name") or "").lower() == needle:
            return it
    return None


def _upstream_config() -> dict[str, Any]:
    base = str(os.environ.get("ERPNEXT_URL") or "").strip().rstrip("/")
    key = str(os.environ.get("ERPNEXT_API_KEY") or "").strip()
    secret = str(os.environ.get("ERPNEXT_API_SECRET") or "").strip()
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
        "proxy_gui": "/erpnext/",
    }


def _upstream_get(cfg: dict[str, Any], path: str) -> dict[str, Any]:
    if not cfg["configured"]:
        raise ErpError("ERPNext REST bridge is not configured (set ERPNEXT_URL, ERPNEXT_API_KEY, ERPNEXT_API_SECRET)")
    url = cfg["base_url"] + (path if path.startswith("/") else "/" + path)
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": cfg["token"],
            "Accept": "application/json",
            "User-Agent": "Assimilis-ERP-Bridge/1.0",
        },
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=4.0) as resp:
        return json.loads(resp.read(512 * 1024).decode("utf-8"))


def _summary(db: dict[str, Any]) -> dict[str, Any]:
    receivables = round(sum(float(inv.get("amount") or 0) for inv in db["sales_invoices"] if inv.get("status") in ("unpaid", "overdue")), 2)
    collected = round(sum(float(inv.get("amount") or 0) for inv in db["sales_invoices"] if inv.get("status") == "paid"), 2)
    payables = round(sum(float(po.get("total_cost") or 0) for po in db["purchase_orders"] if po.get("status") in ("approved", "ordered", "received")), 2)
    stock_value = round(sum(float(it.get("qty") or 0) * float(it.get("valuation_rate") or 0) for it in db["items"]), 2)
    low_stock = sum(1 for it in db["items"] if float(it.get("qty") or 0) <= float(it.get("reorder_level") or 0))
    pending_approvals = sum(1 for pr in db["purchase_requests"] if pr.get("status") == "pending_owner_approval")
    total_debit = round(sum(float(g.get("debit") or 0) for g in db["gl_entries"]), 2)
    total_credit = round(sum(float(g.get("credit") or 0) for g in db["gl_entries"]), 2)
    return {
        "receivables": receivables,
        "collected": collected,
        "payables": payables,
        "stock_value": stock_value,
        "low_stock": low_stock,
        "pending_approvals": pending_approvals,
        "gl_debit": total_debit,
        "gl_credit": total_credit,
        "gl_balanced": abs(total_debit - total_credit) < 0.01,
    }


def _financial_statements(db: dict[str, Any]) -> dict[str, Any]:
    acct_totals: dict[str, dict[str, float]] = {}
    for g in db["gl_entries"]:
        acct = str(g.get("account") or "Unclassified")
        rec = acct_totals.setdefault(acct, {"debit": 0.0, "credit": 0.0})
        rec["debit"] = round(rec["debit"] + float(g.get("debit") or 0.0), 2)
        rec["credit"] = round(rec["credit"] + float(g.get("credit") or 0.0), 2)

    trial_balance = []
    total_debits = 0.0
    total_credits = 0.0
    for acct in sorted(acct_totals):
        d = acct_totals[acct]["debit"]
        c = acct_totals[acct]["credit"]
        total_debits = round(total_debits + d, 2)
        total_credits = round(total_credits + c, 2)
        trial_balance.append({
            "account": acct,
            "debit": d,
            "credit": c,
            "net_debit": round(d - c, 2),
        })

    def _net_credit(name: str) -> float:
        r = acct_totals.get(name, {"debit": 0.0, "credit": 0.0})
        return round(r["credit"] - r["debit"], 2)

    def _net_debit(name: str) -> float:
        r = acct_totals.get(name, {"debit": 0.0, "credit": 0.0})
        return round(r["debit"] - r["credit"], 2)

    gross_rev = _net_credit("Sales Revenue")
    sales_returns = _net_debit("Sales Returns")
    revenue = round(gross_rev - sales_returns, 2)
    cogs = _net_debit("Cost of Goods Sold")
    gross_profit = round(revenue - cogs, 2)
    payroll_expense = _net_debit("Payroll Expense")
    op_exp = round(
        _net_debit("Operating Expenses")
        + _net_debit("Purchases & Operating Expense"),
        2,
    )
    # Any additional custom expense accounts
    for acct in acct_totals:
        if acct not in ("Cost of Goods Sold", "Payroll Expense", "Operating Expenses", "Purchases & Operating Expense", "Sales Returns") and (
            "expense" in acct.lower()
        ):
            op_exp = round(op_exp + _net_debit(acct), 2)
    net_income = round(gross_profit - op_exp - payroll_expense, 2)

    # Balance Sheet
    asset_accounts = {"Cash & Bank", "Accounts Receivable", "Inventory", "Prepaid Expenses", "Equipment"}
    liability_accounts = {"Accounts Payable", "Sales Tax Payable", "Payroll Tax Payable", "Accrued Liabilities"}
    assets_breakdown: dict[str, float] = {}
    liabilities_breakdown: dict[str, float] = {}
    equity_breakdown: dict[str, float] = {}

    for acct in acct_totals:
        low = acct.lower()
        if acct in asset_accounts or any(k in low for k in ("cash", "bank", "receivable", "inventory", "asset")):
            assets_breakdown[acct] = _net_debit(acct)
        elif acct in liability_accounts or any(k in low for k in ("payable", "liability", "loan", "tax")):
            liabilities_breakdown[acct] = _net_credit(acct)
        elif any(k in low for k in ("equity", "capital", "retained")):
            equity_breakdown[acct] = _net_credit(acct)

    # Include physical inventory valuation if not yet posted via GL (or use max of GL vs physical stock)
    total_assets = round(sum(assets_breakdown.values()), 2)
    total_liabilities = round(sum(liabilities_breakdown.values()), 2)
    retained_earnings = net_income
    equity_breakdown["Retained Earnings (Current Period)"] = retained_earnings
    total_equity = round(sum(equity_breakdown.values()), 2)
    bs_balanced = abs(total_assets - (total_liabilities + total_equity)) < 0.01

    ar_unpaid = [
        {"id": inv["id"], "customer": inv["customer"], "amount": inv["amount"], "due_date": inv.get("due_date", ""), "status": inv["status"]}
        for inv in db["sales_invoices"]
        if inv.get("status") in ("unpaid", "overdue")
    ]
    ap_unpaid = [
        {"id": po["id"], "supplier": po["supplier"], "total_cost": po["total_cost"], "status": po["status"]}
        for po in db["purchase_orders"]
        if po.get("status") in ("approved", "ordered", "received")
    ]

    return {
        "ok": True,
        "trial_balance": trial_balance,
        "gl_balanced": abs(total_debits - total_credits) < 0.01,
        "total_debits": total_debits,
        "total_credits": total_credits,
        "pnl": {
            "revenue": revenue,
            "gross_revenue": gross_rev,
            "sales_returns": sales_returns,
            "cogs": cogs,
            "gross_profit": gross_profit,
            "operating_expenses": op_exp,
            "payroll_expense": payroll_expense,
            "net_income": net_income,
        },
        "balance_sheet": {
            "assets": total_assets,
            "assets_breakdown": assets_breakdown,
            "liabilities": total_liabilities,
            "liabilities_breakdown": liabilities_breakdown,
            "equity": total_equity,
            "equity_breakdown": equity_breakdown,
            "balanced": bs_balanced,
        },
        "ar_ap_aging": {
            "ar_unpaid": ar_unpaid,
            "ar_total": round(sum(float(x["amount"]) for x in ar_unpaid), 2),
            "ap_unpaid": ap_unpaid,
            "ap_total": round(sum(float(x["total_cost"]) for x in ap_unpaid), 2),
        },
    }


def _snapshot(db: dict[str, Any]) -> dict[str, Any]:
    cfg = _upstream_config()
    return {
        "ok": True,
        "items": db["items"],
        "suppliers": db["suppliers"],
        "customers": db["customers"],
        "sales_invoices": db["sales_invoices"],
        "credit_notes": db.get("credit_notes", []),
        "purchase_orders": db["purchase_orders"],
        "purchase_requests": db["purchase_requests"],
        "gl_entries": db["gl_entries"][-200:],
        "summary": _summary(db),
        "upstream": {
            "configured": cfg["configured"],
            "url_set": cfg["url_set"],
            "host": cfg["host"],
            "proxy_gui": cfg["proxy_gui"],
        },
        "providers": list(PURCHASE_PROVIDERS),
    }


def handle(body: Any) -> tuple[dict[str, Any], int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = str(body.get("op") or "").strip()
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "erp"})
    now = time.time()

    try:
        with _lock:
            db = _read()

            if op == "state":
                return _snapshot(db), 200

            if op == "financial_statements":
                res = _financial_statements(db)
                res["state"] = _snapshot(db)
                return res, 200

            if op == "customer_save":
                raw = body.get("customer") if isinstance(body.get("customer"), dict) else body
                cid = _text(raw.get("id"), 60)
                name = _text(raw.get("name"), 140, "customer name", need=True)
                credit_limit = _num(raw.get("credit_limit", 0.0), "Credit limit", 0.0) if raw.get("credit_limit") is not None else 0.0
                entry = {
                    "id": cid or _new_id("cus"),
                    "name": name,
                    "email": _text(raw.get("email"), 140),
                    "phone": _text(raw.get("phone"), 60),
                    "company": _text(raw.get("company") or name, 140),
                    "credit_limit": credit_limit,
                    "tax_id": _text(raw.get("tax_id"), 60),
                    "currency": _currency(raw.get("currency")),
                    "notes": _text(raw.get("notes"), 400),
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["customers"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["customers"].append(entry)
                else:
                    db["customers"][idx] = entry
                _write(db)
                return {"ok": True, "customer": entry, "state": _snapshot(db)}, 200

            if op == "customer_delete":
                cid = _text(body.get("id"), 60, "customer id", need=True)
                db["customers"] = [x for x in db["customers"] if x["id"] != cid]
                _write(db)
                return {"ok": True, "deleted": cid, "state": _snapshot(db)}, 200

            if op == "item_save":
                raw = body.get("item") if isinstance(body.get("item"), dict) else body
                eid = _text(raw.get("id"), 60)
                name = _text(raw.get("name"), 140, "item name", need=True)
                sku = _text(raw.get("sku") or name.upper().replace(" ", "-")[:24], 40)
                entry = {
                    "id": eid or _new_id("itm"),
                    "sku": sku,
                    "name": name,
                    "uom": _text(raw.get("uom") or "Unit", 20),
                    "qty": _num(raw.get("qty", 0), "Quantity", 0.0),
                    "reorder_level": _num(raw.get("reorder_level", 5), "Reorder level", 0.0),
                    "valuation_rate": _num(raw.get("valuation_rate", 0), "Valuation rate", 0.0),
                    "currency": _currency(raw.get("currency")),
                    "warehouse": _text(raw.get("warehouse") or "Main Store", 80),
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["items"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    if len(db["items"]) >= MAX_ITEMS:
                        raise ErpError("Item limit reached")
                    db["items"].append(entry)
                else:
                    db["items"][idx] = entry
                _write(db)
                return {"ok": True, "item": entry, "state": _snapshot(db)}, 200

            if op == "item_delete":
                eid = _text(body.get("id"), 60, "item id", need=True)
                db["items"] = [x for x in db["items"] if x["id"] != eid]
                _write(db)
                return {"ok": True, "deleted": eid, "state": _snapshot(db)}, 200

            if op == "supplier_save":
                raw = body.get("supplier") if isinstance(body.get("supplier"), dict) else body
                sid = _text(raw.get("id"), 60)
                entry = {
                    "id": sid or _new_id("sup"),
                    "name": _text(raw.get("name"), 140, "supplier name", need=True),
                    "email": _text(raw.get("email"), 140),
                    "category": _text(raw.get("category") or "General", 60),
                    "payment_terms": _text(raw.get("payment_terms") or "Net 30", 60),
                    "currency": _currency(raw.get("currency")),
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["suppliers"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["suppliers"].append(entry)
                else:
                    db["suppliers"][idx] = entry
                _write(db)
                return {"ok": True, "supplier": entry, "state": _snapshot(db)}, 200

            if op == "supplier_delete":
                sid = _text(body.get("id"), 60, "supplier id", need=True)
                db["suppliers"] = [x for x in db["suppliers"] if x["id"] != sid]
                _write(db)
                return {"ok": True, "deleted": sid, "state": _snapshot(db)}, 200

            if op == "invoice_save":
                raw = body.get("invoice") if isinstance(body.get("invoice"), dict) else body
                iid = _text(raw.get("id"), 60)
                prev = next((x for x in db["sales_invoices"] if x["id"] == iid), None) if iid else None
                status = str(raw.get("status") or (prev["status"] if prev else "unpaid")).strip().lower()
                if status not in INVOICE_STATUSES:
                    status = "unpaid"

                raw_lines = raw.get("lines")
                clean_lines: list[dict[str, Any]] = []
                deduct_inv = bool(raw.get("deduct_inventory", False))
                tax_rate = _num(raw.get("tax_rate", prev.get("tax_rate", 0.0) if prev else 0.0), "Tax rate", 0.0)
                if tax_rate > 1.0:
                    tax_rate = round(tax_rate / 100.0, 4)

                stock_deductions: list[tuple[dict[str, Any], float]] = []
                cogs_total = 0.0

                if isinstance(raw_lines, list) and raw_lines:
                    subtotal = 0.0
                    for ln in raw_lines:
                        if not isinstance(ln, dict):
                            raise ErpError("Each invoice line must be an object")
                        l_qty = _num(ln.get("qty", 1), "Line quantity", 0.01)
                        l_price = _num(ln.get("unit_price", ln.get("price", 0)), "Line unit price", 0.0)
                        l_total = round(l_qty * l_price, 2)
                        sku_ref = _text(ln.get("sku") or ln.get("item_id") or "", 60)
                        desc = _text(ln.get("description") or ln.get("name") or sku_ref or "Item", 200)
                        clean_lines.append({
                            "sku": sku_ref,
                            "description": desc,
                            "qty": l_qty,
                            "unit_price": l_price,
                            "line_total": l_total,
                        })
                        subtotal = round(subtotal + l_total, 2)
                        if deduct_inv and sku_ref:
                            itm = _find_item(db, sku_ref)
                            if not itm:
                                raise ErpError(f"Inventory item not found for SKU: {sku_ref}")
                            if float(itm.get("qty") or 0) - l_qty < -1e-9:
                                raise ErpError(f"Insufficient stock for {itm['name']} ({sku_ref}): need {l_qty:g}, have {itm.get('qty', 0):g}")
                            stock_deductions.append((itm, l_qty))
                            cogs_total = round(cogs_total + l_qty * float(itm.get("valuation_rate") or 0.0), 2)
                    if subtotal <= 0:
                        raise ErpError("Invoice subtotal must be at least 0.01")
                    tax_amount = round(subtotal * tax_rate, 2)
                    amount = round(subtotal + tax_amount, 2)
                else:
                    clean_lines = list(prev.get("lines", [])) if prev else []
                    if raw.get("amount") is not None:
                        base_amt = _num(raw.get("amount"), "Invoice amount", 0.01)
                    elif prev:
                        base_amt = _num(prev.get("subtotal", prev.get("amount")), "Invoice amount", 0.01)
                    else:
                        raise ErpError("Invoice amount must be a number")
                    if raw.get("tax_rate") is not None and tax_rate > 0:
                        subtotal = base_amt
                        tax_amount = round(subtotal * tax_rate, 2)
                        amount = round(subtotal + tax_amount, 2)
                    else:
                        subtotal = base_amt
                        tax_amount = 0.0
                        amount = base_amt

                # Apply inventory deductions only if not previously deducted
                already_deducted = bool(prev.get("inventory_deducted")) if prev else False
                if stock_deductions and not already_deducted and status in ("unpaid", "paid", "overdue"):
                    for itm, dq in stock_deductions:
                        itm["qty"] = round(max(0.0, float(itm.get("qty") or 0.0) - dq), 2)
                        itm["updated_at"] = now
                    inv_deducted = True
                else:
                    inv_deducted = already_deducted
                    if already_deducted and prev:
                        cogs_total = float(prev.get("cogs_amount") or 0.0)

                entry = {
                    "id": (prev["id"] if prev else (iid or _new_id("sinv"))),
                    "customer": _text(raw.get("customer") or (prev["customer"] if prev else ""), 140, "customer name", need=True),
                    "lines": clean_lines,
                    "subtotal": subtotal,
                    "tax_rate": tax_rate,
                    "tax_amount": tax_amount,
                    "amount": amount,
                    "cogs_amount": cogs_total,
                    "inventory_deducted": inv_deducted,
                    "currency": _currency(raw.get("currency") or (prev.get("currency") if prev else DEFAULT_CURRENCY)),
                    "due_date": _day(raw.get("due_date") or (prev.get("due_date") if prev else None)),
                    "status": status,
                    "notes": _text(raw.get("notes") if raw.get("notes") is not None else (prev.get("notes") if prev else ""), 500),
                    "gl_posted": bool(prev.get("gl_posted")) if prev else False,
                    "created_at": prev["created_at"] if prev else now,
                    "updated_at": now,
                }

                if prev and prev.get("gl_posted"):
                    # Reverse previous GL entries for this invoice and re-post if active
                    _reverse_voucher_gl(db, entry["id"], f"Update invoice {entry['id']}")
                    if status in ("unpaid", "paid", "overdue"):
                        _post_invoice_gl(db, entry, cogs_amount=cogs_total)
                        entry["gl_posted"] = True
                    else:
                        entry["gl_posted"] = False
                        if status == "cancelled" and entry.get("inventory_deducted") and clean_lines:
                            for ln in clean_lines:
                                if ln.get("sku"):
                                    itm = _find_item(db, ln["sku"])
                                    if itm:
                                        itm["qty"] = round(float(itm.get("qty") or 0.0) + float(ln.get("qty") or 0.0), 2)
                            entry["inventory_deducted"] = False
                elif not entry["gl_posted"] and status in ("unpaid", "paid", "overdue"):
                    _post_invoice_gl(db, entry, cogs_amount=cogs_total)
                    entry["gl_posted"] = True

                idx = next((i for i, x in enumerate(db["sales_invoices"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["sales_invoices"].append(entry)
                else:
                    db["sales_invoices"][idx] = entry
                _write(db)
                out = {"ok": True, "invoice": entry, "state": _snapshot(db)}
                from api import real_app_bridge
                m = real_app_bridge.mirror_write("erp", "create_invoice", {"customer": entry.get("customer"), "currency": entry.get("currency"), "due_date": entry.get("due_date"), "amount": entry.get("total")})
                if m.get("synced"):
                    out["real_app_sync"] = m
                return out, 200

            if op == "invoice_mark_paid":
                iid = _text(body.get("id"), 60, "invoice id", need=True)
                inv = next((x for x in db["sales_invoices"] if x["id"] == iid), None)
                if not inv:
                    raise ErpError("Invoice not found")
                if inv.get("status") == "cancelled":
                    raise ErpError("Cannot mark a cancelled invoice as paid")
                if inv["status"] != "paid":
                    if inv.get("gl_posted"):
                        _post_gl_pair(
                            db,
                            tx_date=date.today().isoformat(),
                            debit_account="Cash & Bank",
                            credit_account="Accounts Receivable",
                            amount=float(inv["amount"]),
                            voucher_type="Payment Entry",
                            voucher_no=inv["id"],
                            remarks=f"Settlement from {inv['customer']}",
                        )
                    else:
                        inv["status"] = "paid"
                        _post_invoice_gl(db, inv, cogs_amount=float(inv.get("cogs_amount") or 0.0))
                        inv["gl_posted"] = True
                    inv["status"] = "paid"
                    inv["updated_at"] = now
                    _write(db)
                return {"ok": True, "invoice": inv, "state": _snapshot(db)}, 200

            if op == "invoice_delete":
                iid = _text(body.get("id"), 60, "invoice id", need=True)
                inv = next((x for x in db["sales_invoices"] if x["id"] == iid), None)
                if inv:
                    if inv.get("gl_posted"):
                        _reverse_voucher_gl(db, iid, f"Deleted invoice {iid}")
                    if inv.get("inventory_deducted") and inv.get("lines"):
                        for ln in inv["lines"]:
                            if ln.get("sku"):
                                itm = _find_item(db, ln["sku"])
                                if itm:
                                    itm["qty"] = round(float(itm.get("qty") or 0.0) + float(ln.get("qty") or 0.0), 2)
                db["sales_invoices"] = [x for x in db["sales_invoices"] if x["id"] != iid]
                _write(db)
                return {"ok": True, "deleted": iid, "state": _snapshot(db)}, 200

            if op == "credit_note_save":
                raw = body.get("credit_note") if isinstance(body.get("credit_note"), dict) else body
                inv_id = _text(raw.get("invoice_id"), 60, "invoice id", need=True)
                inv = next((x for x in db["sales_invoices"] if x["id"] == inv_id), None)
                if not inv:
                    raise ErpError("Referenced invoice not found")
                amt = _num(raw.get("amount", inv.get("amount")), "Credit note amount", 0.01)
                if amt > float(inv.get("amount") or 0.0) + 0.01:
                    raise ErpError("Credit note amount cannot exceed invoice amount")
                reason = _text(raw.get("reason") or "Customer refund / credit note", 300)
                cn_id = _text(raw.get("id"), 60) or _new_id("cn")
                credit_account = "Cash & Bank" if inv.get("status") == "paid" else "Accounts Receivable"
                _post_gl_pair(
                    db,
                    tx_date=date.today().isoformat(),
                    debit_account="Sales Returns",
                    credit_account=credit_account,
                    amount=amt,
                    voucher_type="Credit Note",
                    voucher_no=cn_id,
                    remarks=f"Credit note for {inv_id}: {reason}",
                )
                cn_entry = {
                    "id": cn_id,
                    "invoice_id": inv_id,
                    "customer": inv["customer"],
                    "amount": amt,
                    "reason": reason,
                    "credit_account": credit_account,
                    "created_at": now,
                }
                db.setdefault("credit_notes", []).append(cn_entry)
                if abs(amt - float(inv.get("amount") or 0.0)) < 0.01 and inv.get("status") in ("unpaid", "overdue"):
                    inv["status"] = "cancelled"
                    inv["updated_at"] = now
                elif inv.get("status") in ("unpaid", "overdue"):
                    inv["amount"] = round(max(0.0, float(inv["amount"]) - amt), 2)
                    inv["updated_at"] = now
                _write(db)
                return {"ok": True, "credit_note": cn_entry, "invoice": inv, "state": _snapshot(db)}, 200

            if op == "po_save":
                raw = body.get("purchase_order") if isinstance(body.get("purchase_order"), dict) else body
                poid = _text(raw.get("id"), 60)
                prev = next((x for x in db["purchase_orders"] if x["id"] == poid), None) if poid else None
                qty = _num(raw.get("qty", 1), "Quantity", 0.01)
                unit_cost = _num(raw.get("unit_cost", 0), "Unit cost", 0.0)
                status = str(raw.get("status") or (prev["status"] if prev else "draft"))
                if status not in PO_STATUSES:
                    status = "draft"
                entry = {
                    "id": (prev["id"] if prev else (poid or _new_id("po"))),
                    "supplier": _text(raw.get("supplier"), 140, "supplier name", need=True),
                    "item": _text(raw.get("item"), 140, "item or description", need=True),
                    "sku": _text(raw.get("sku") or (prev.get("sku") if prev else ""), 40),
                    "qty": qty,
                    "unit_cost": unit_cost,
                    "total_cost": round(qty * unit_cost, 2),
                    "currency": _currency(raw.get("currency")),
                    "status": status,
                    "notes": _text(raw.get("notes"), 500),
                    "request_id": prev.get("request_id") if prev else "",
                    "gl_received_posted": bool(prev.get("gl_received_posted")) if prev else False,
                    "created_at": prev["created_at"] if prev else now,
                    "updated_at": now,
                }
                idx = next((i for i, x in enumerate(db["purchase_orders"]) if x["id"] == entry["id"]), None)
                if idx is None:
                    db["purchase_orders"].append(entry)
                else:
                    db["purchase_orders"][idx] = entry
                _write(db)
                return {"ok": True, "purchase_order": entry, "state": _snapshot(db)}, 200

            if op == "po_receive":
                poid = _text(body.get("id"), 60, "purchase order id", need=True)
                po = next((x for x in db["purchase_orders"] if x["id"] == poid), None)
                if not po:
                    raise ErpError("Purchase order not found")
                if po.get("status") in ("received", "paid"):
                    raise ErpError(f"Purchase order is already {po['status']}")
                if po.get("status") == "cancelled":
                    raise ErpError("Cannot receive a cancelled purchase order")

                rec_items = body.get("items")
                total_received_cost = 0.0
                if isinstance(rec_items, list) and rec_items:
                    for ri in rec_items:
                        if not isinstance(ri, dict):
                            raise ErpError("Each received item must be an object")
                        r_sku = _text(ri.get("sku") or ri.get("name") or po.get("item"), 60, "item sku", need=True)
                        r_qty = _num(ri.get("qty", 1), "Received quantity", 0.01)
                        r_cost = _num(ri.get("unit_cost", po.get("unit_cost", 0)), "Unit cost", 0.0)
                        total_received_cost = round(total_received_cost + r_qty * r_cost, 2)
                        itm = _find_item(db, r_sku)
                        if itm:
                            old_qty = float(itm.get("qty") or 0.0)
                            old_rate = float(itm.get("valuation_rate") or 0.0)
                            new_qty = round(old_qty + r_qty, 2)
                            if new_qty > 0 and r_cost > 0:
                                itm["valuation_rate"] = round((old_qty * old_rate + r_qty * r_cost) / new_qty, 2)
                            itm["qty"] = new_qty
                            itm["updated_at"] = now
                        else:
                            db["items"].append({
                                "id": _new_id("itm"),
                                "sku": r_sku.upper().replace(" ", "-")[:40],
                                "name": _text(ri.get("name") or r_sku, 140),
                                "uom": "Unit",
                                "qty": r_qty,
                                "reorder_level": 5.0,
                                "valuation_rate": r_cost,
                                "currency": po.get("currency", DEFAULT_CURRENCY),
                                "warehouse": "Main Store",
                                "updated_at": now,
                            })
                else:
                    r_sku = po.get("sku") or po.get("item") or "ITEM"
                    r_qty = float(po.get("qty") or 1.0)
                    r_cost = float(po.get("unit_cost") or 0.0)
                    total_received_cost = round(float(po.get("total_cost") or (r_qty * r_cost)), 2)
                    itm = _find_item(db, r_sku)
                    if itm:
                        old_qty = float(itm.get("qty") or 0.0)
                        old_rate = float(itm.get("valuation_rate") or 0.0)
                        new_qty = round(old_qty + r_qty, 2)
                        if new_qty > 0 and r_cost > 0:
                            itm["valuation_rate"] = round((old_qty * old_rate + r_qty * r_cost) / new_qty, 2)
                        itm["qty"] = new_qty
                        itm["updated_at"] = now
                    else:
                        db["items"].append({
                            "id": _new_id("itm"),
                            "sku": str(r_sku).upper().replace(" ", "-")[:40],
                            "name": str(po.get("item") or r_sku)[:140],
                            "uom": "Unit",
                            "qty": r_qty,
                            "reorder_level": 5.0,
                            "valuation_rate": r_cost,
                            "currency": po.get("currency", DEFAULT_CURRENCY),
                            "warehouse": "Main Store",
                            "updated_at": now,
                        })

                if total_received_cost > 0:
                    po["total_cost"] = total_received_cost
                # If PO came from approve_purchase, it previously posted DR Purchases & Operating Expense / CR Accounts Payable.
                # Reclassify or post DR Inventory / CR Accounts Payable without double-counting AP:
                has_ap = any(g.get("voucher_no") == po["id"] and g.get("account") == "Accounts Payable" for g in db["gl_entries"])
                if has_ap:
                    _post_gl_pair(
                        db,
                        tx_date=date.today().isoformat(),
                        debit_account="Inventory",
                        credit_account="Purchases & Operating Expense",
                        amount=float(po["total_cost"]),
                        voucher_type="Purchase Receipt",
                        voucher_no=po["id"],
                        remarks=f"Inventory received for PO {po['id']}",
                    )
                else:
                    _post_gl_pair(
                        db,
                        tx_date=date.today().isoformat(),
                        debit_account="Inventory",
                        credit_account="Accounts Payable",
                        amount=float(po["total_cost"]),
                        voucher_type="Purchase Receipt",
                        voucher_no=po["id"],
                        remarks=f"PO receipt from {po['supplier']}",
                    )
                po["status"] = "received"
                po["gl_received_posted"] = True
                po["updated_at"] = now
                _write(db)
                return {"ok": True, "purchase_order": po, "state": _snapshot(db)}, 200

            if op == "po_mark_paid":
                poid = _text(body.get("id"), 60, "purchase order id", need=True)
                po = next((x for x in db["purchase_orders"] if x["id"] == poid), None)
                if not po:
                    raise ErpError("Purchase order not found")
                if po.get("status") == "paid":
                    raise ErpError("Purchase order is already paid")
                if po.get("status") in ("draft", "cancelled"):
                    raise ErpError(f"Cannot pay a {po.get('status')} purchase order")
                amt = float(po.get("total_cost") or 0.0)
                has_ap = any(g.get("voucher_no") == po["id"] and g.get("account") == "Accounts Payable" for g in db["gl_entries"])
                if not has_ap and amt > 0:
                    _post_gl_pair(
                        db,
                        tx_date=date.today().isoformat(),
                        debit_account="Purchases & Operating Expense",
                        credit_account="Accounts Payable",
                        amount=amt,
                        voucher_type="Purchase Order",
                        voucher_no=po["id"],
                        remarks=f"AP accrual for PO {po['id']}",
                    )
                if amt > 0:
                    pay_ref = _text(body.get("payment_ref") or "", 80)
                    _post_gl_pair(
                        db,
                        tx_date=date.today().isoformat(),
                        debit_account="Accounts Payable",
                        credit_account="Cash & Bank",
                        amount=amt,
                        voucher_type="Supplier Payment",
                        voucher_no=po["id"],
                        remarks=f"Payment to {po['supplier']}" + (f" ({pay_ref})" if pay_ref else ""),
                    )
                po["status"] = "paid"
                po["payment_ref"] = _text(body.get("payment_ref") or "", 80)
                po["paid_at"] = now
                po["updated_at"] = now
                _write(db)
                return {"ok": True, "purchase_order": po, "state": _snapshot(db)}, 200

            if op == "po_delete":
                poid = _text(body.get("id"), 60, "purchase order id", need=True)
                _reverse_voucher_gl(db, poid, f"Deleted PO {poid}")
                db["purchase_orders"] = [x for x in db["purchase_orders"] if x["id"] != poid]
                _write(db)
                return {"ok": True, "deleted": poid, "state": _snapshot(db)}, 200

            if op == "gl_save":
                tx_date = _day(body.get("date"))
                ref = _text(body.get("ref") or _new_id("jv"), 80)
                memo = _text(body.get("memo") or body.get("remarks") or "Manual Journal Entry", 200)
                lines = body.get("lines")
                if not isinstance(lines, list) or len(lines) < 2:
                    raise ErpError("Journal entry requires at least 2 lines")
                parsed_lines: list[dict[str, Any]] = []
                tot_d = 0.0
                tot_c = 0.0
                for ln in lines:
                    if not isinstance(ln, dict):
                        raise ErpError("Each journal line must be an object")
                    acct = _text(ln.get("account"), 120, "account name", need=True)
                    d = _num(ln.get("debit", 0.0), "Debit", 0.0)
                    c = _num(ln.get("credit", 0.0), "Credit", 0.0)
                    if d == 0.0 and c == 0.0:
                        raise ErpError(f"Line for {acct} must have a non-zero debit or credit")
                    if d > 0.0 and c > 0.0:
                        raise ErpError(f"Line for {acct} cannot have both debit and credit")
                    tot_d = round(tot_d + d, 2)
                    tot_c = round(tot_c + c, 2)
                    parsed_lines.append({"account": acct, "debit": d, "credit": c})
                if tot_d <= 0 or abs(tot_d - tot_c) >= 0.01:
                    raise ErpError(f"Unbalanced journal entry: debits ({tot_d:.2f}) != credits ({tot_c:.2f})")
                created_entries = []
                for pl in parsed_lines:
                    ge = {
                        "id": _new_id("gl"),
                        "date": tx_date,
                        "account": pl["account"],
                        "against": "Journal Entry",
                        "debit": pl["debit"],
                        "credit": pl["credit"],
                        "voucher_type": _text(body.get("voucher_type") or "Journal Entry", 60),
                        "voucher_no": ref,
                        "remarks": memo,
                    }
                    db["gl_entries"].append(ge)
                    created_entries.append(ge)
                _write(db)
                return {"ok": True, "ref": ref, "entries": created_entries, "state": _snapshot(db)}, 200

            if op == "purchase_request":
                # Agent buying / Composio / Stripe / Browser checkout intent.
                # NEVER auto-approves or moves money — always requires owner approval!
                raw = body.get("request") if isinstance(body.get("request"), dict) else body
                provider = str(raw.get("provider") or "erpnext_po").strip().lower()
                if provider not in PURCHASE_PROVIDERS:
                    raise ErpError(f"Unsupported purchase provider: {provider}")
                given_idem = _text(raw.get("idempotency_key") or "", 80)
                if given_idem:
                    existing_pr = next((x for x in db["purchase_requests"] if x.get("idempotency_key") == given_idem), None)
                    if existing_pr:
                        return {
                            "ok": True,
                            "purchase_request": existing_pr,
                            "deduplicated": True,
                            "requires_owner_approval": existing_pr.get("status") == "pending_owner_approval",
                            "state": _snapshot(db),
                        }, 200
                req_entry = {
                    "id": _new_id("buy"),
                    "provider": provider,
                    "agent_id": _text(raw.get("agent_id") or "accountant", 60),
                    "vendor": _text(raw.get("vendor"), 140, "vendor or payee", need=True),
                    "title": _text(raw.get("title"), 200, "what is being bought", need=True),
                    "amount": _num(raw.get("amount"), "Purchase amount", 0.01),
                    "currency": _currency(raw.get("currency")),
                    "action_summary": _text(raw.get("action_summary") or "", 400),
                    "payload": _redact_payload(raw.get("payload")),
                    "idempotency_key": given_idem or _new_id("idem"),
                    "status": "pending_owner_approval",
                    "po_id": "",
                    "approved_by": "",
                    "approved_at": None,
                    "decision_note": "",
                    "created_at": now,
                    "updated_at": now,
                }
                db["purchase_requests"].append(req_entry)
                _write(db)
                return {
                    "ok": True,
                    "purchase_request": req_entry,
                    "deduplicated": False,
                    "requires_owner_approval": True,
                    "state": _snapshot(db),
                }, 200

            if op == "approve_purchase":
                rid = _text(body.get("id"), 60, "purchase request id", need=True)
                decision = str(body.get("decision") or "approve").strip().lower()
                if decision not in ("approve", "reject"):
                    raise ErpError("Decision must be approve or reject")
                if decision == "approve" and body.get("owner_approved") is not True:
                    raise ErpError("Owner approval required before executing any purchase or payment")
                req_entry = next((x for x in db["purchase_requests"] if x["id"] == rid), None)
                if not req_entry:
                    raise ErpError("Purchase request not found")
                if req_entry["status"] not in ("pending_owner_approval",):
                    raise ErpError(f"Purchase request is already {req_entry['status']}")
                note = _text(body.get("note"), 300)
                if decision == "reject":
                    req_entry["status"] = "rejected"
                    req_entry["decision_note"] = note or "Rejected by owner"
                    req_entry["updated_at"] = now
                    _write(db)
                    return {"ok": True, "purchase_request": req_entry, "state": _snapshot(db)}, 200

                # Owner approved: create linked Purchase Order + post GL commitment entry
                po_id = _new_id("po")
                po_entry = {
                    "id": po_id,
                    "supplier": req_entry["vendor"],
                    "item": req_entry["title"],
                    "qty": 1.0,
                    "unit_cost": req_entry["amount"],
                    "total_cost": req_entry["amount"],
                    "currency": req_entry["currency"],
                    "status": "approved",
                    "notes": f"Owner-approved {req_entry['provider']} request ({req_entry['id']})",
                    "request_id": req_entry["id"],
                    "created_at": now,
                    "updated_at": now,
                }
                db["purchase_orders"].append(po_entry)
                _post_gl_pair(
                    db,
                    tx_date=date.today().isoformat(),
                    debit_account="Purchases & Operating Expense",
                    credit_account="Accounts Payable",
                    amount=float(req_entry["amount"]),
                    voucher_type="Approved Purchase",
                    voucher_no=po_id,
                    remarks=f"{req_entry['provider']}: {req_entry['vendor']} - {req_entry['title']}",
                )
                req_entry["status"] = "approved"
                req_entry["po_id"] = po_id
                req_entry["approved_by"] = _text(body.get("approved_by") or "owner", 60)
                req_entry["approved_at"] = now
                req_entry["decision_note"] = note or "Approved by owner"
                req_entry["updated_at"] = now
                _write(db)
                return {
                    "ok": True,
                    "purchase_request": req_entry,
                    "purchase_order": po_entry,
                    "dispatch_ready": True,
                    "provider": req_entry["provider"],
                    "state": _snapshot(db),
                }, 200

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
                    raise ErpError("Set ERPNEXT_URL, ERPNEXT_API_KEY, and ERPNEXT_API_SECRET to sync from live ERPNext")
                synced_counts = {"items": 0, "suppliers": 0, "sales_invoices": 0, "purchase_orders": 0}
                try:
                    q_items = urllib.parse.urlencode({
                        "fields": json.dumps(["name", "item_name", "stock_uom", "valuation_rate"]),
                        "limit_page_length": 100,
                    })
                    items_res = _upstream_get(cfg, f"/api/resource/Item?{q_items}")
                    for row in (items_res.get("data") or []):
                        uid = "erp-" + _text(row.get("name"), 40)
                        if not any(x["id"] == uid for x in db["items"]):
                            db["items"].append({
                                "id": uid,
                                "sku": _text(row.get("name"), 40),
                                "name": _text(row.get("item_name") or row.get("name"), 140),
                                "uom": _text(row.get("stock_uom") or "Unit", 20),
                                "qty": 0.0,
                                "reorder_level": 5.0,
                                "valuation_rate": float(row.get("valuation_rate") or 0),
                                "currency": DEFAULT_CURRENCY,
                                "warehouse": "ERPNext",
                                "updated_at": now,
                            })
                            synced_counts["items"] += 1
                    _write(db)
                    return {"ok": True, "synced": synced_counts, "state": _snapshot(db)}, 200
                except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                    raise ErpError(f"ERPNext upstream sync failed: {exc}") from None

            if op == "export_csv":
                kind = str(body.get("kind") or "invoices")
                buf = io.StringIO()
                w = csv.writer(buf)
                if kind == "purchase_orders":
                    w.writerow(["ID", "Supplier", "Item", "Qty", "UnitCost", "TotalCost", "Currency", "Status"])
                    for x in db["purchase_orders"]:
                        w.writerow([_safe_cell(x.get(k)) for k in ("id", "supplier", "item", "qty", "unit_cost", "total_cost", "currency", "status")])
                elif kind == "items":
                    w.writerow(["ID", "SKU", "Name", "Qty", "ReorderLevel", "ValuationRate", "Currency", "Warehouse"])
                    for x in db["items"]:
                        w.writerow([_safe_cell(x.get(k)) for k in ("id", "sku", "name", "qty", "reorder_level", "valuation_rate", "currency", "warehouse")])
                else:
                    w.writerow(["ID", "Customer", "Amount", "Currency", "DueDate", "Status", "Notes"])
                    for x in db["sales_invoices"]:
                        w.writerow([_safe_cell(x.get(k)) for k in ("id", "customer", "amount", "currency", "due_date", "status", "notes")])
                return {"ok": True, "csv": buf.getvalue(), "kind": kind}, 200

    except ErpError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown op"}, 400
