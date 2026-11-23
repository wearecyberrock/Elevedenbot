"""Business records for Assimilis World: inventory, sales, customers, tickets,
invoices, jobs, cases, campaigns... one engine for every kind of business.

A collection is a typed list of rows stored on the server
(<STATE_DIR>/world_records/<collection>.json). The schema comes from a business
kit (static/assimilis-business-kits.json) or is made by the user. The server
checks every value against its field type, so stock is always a number and money
always has two decimals.

Business operations are atomic and refuse to go wrong:
  sell     takes items out of stock (and the parts of a composite item, such as a
           recipe's ingredients or a kit of car parts) and records the sale. If any
           item would go below zero, nothing changes.
  adjust   adds to or takes from a number field (stock received, hours worked),
           never below zero unless allowed.
Every change is written to the collection's log (what, when, by which object).
"""
from __future__ import annotations

import contextvars
import json
import math
import re
import threading
from contextlib import contextmanager
import time
import uuid
from pathlib import Path

COLLECTION_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
FIELD_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")
TYPES = ("text", "longtext", "number", "money", "date", "choice", "bool", "email", "phone", "ref", "parts")
MAX_FIELDS = 40
MAX_ROWS = 5000
MAX_TEXT = 4000
MAX_LOG = 500
_LOCK = threading.Lock()


class RecordsError(ValueError):
    pass


_ROOT = contextvars.ContextVar("world_records_root", default=None)


def _root() -> Path:
    override = _ROOT.get()
    if override is not None:
        return override
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_records"


@contextmanager
def at_root(path):
    """Use another folder for this request only (the accounts service keeps one per business)."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def list_collections() -> list[dict]:
    root = _root()
    out = []
    if root.exists():
        for p in sorted(root.glob("*.json")):
            cid = p.name[:-5]
            if not COLLECTION_RE.match(cid):
                continue
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            out.append({"collection": cid, "name": data.get("name"), "kind": data.get("kind"), "rows": len(data.get("rows", []))})
    return out[:500]


def _path(collection: str) -> Path:
    if not isinstance(collection, str) or not COLLECTION_RE.match(collection):
        raise RecordsError("Invalid collection id")
    return _root() / f"{collection}.json"


def _load(collection: str) -> dict | None:
    p = _path(collection)
    if not p.exists():
        return None
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise RecordsError("This collection could not be read")
    return data if isinstance(data, dict) else None


def _save(collection: str, data: dict) -> None:
    p = _path(collection)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def _clean_schema(fields) -> list[dict]:
    if not isinstance(fields, list) or not fields or len(fields) > MAX_FIELDS:
        raise RecordsError(f"A collection needs 1 to {MAX_FIELDS} fields")
    out, seen = [], set()
    for f in fields:
        if not isinstance(f, dict):
            raise RecordsError("Invalid field")
        key, ftype = f.get("key"), f.get("type", "text")
        if not isinstance(key, str) or not FIELD_RE.match(key) or key in seen or key in ("id", "created", "updated"):
            raise RecordsError(f"Invalid field name: {key!r}")
        if ftype not in TYPES:
            raise RecordsError(f"Unknown field type: {ftype!r}")
        seen.add(key)
        clean = {"key": key, "label": str(f.get("label") or key)[:60], "type": ftype}
        if ftype == "choice":
            opts = f.get("options")
            if not isinstance(opts, list) or not opts or len(opts) > 30:
                raise RecordsError(f"Field {key} needs 1 to 30 options")
            clean["options"] = [str(o)[:40] for o in opts]
        for flag in ("required", "allowNegative"):
            if f.get(flag):
                clean[flag] = True
        out.append(clean)
    return out


def _value(field: dict, raw):
    """Check and normalise one value. Empty values are allowed unless required."""
    t = field["type"]
    if raw is None or raw == "" or (t == "parts" and raw == []):
        if field.get("required"):
            raise RecordsError(f"{field['label']} is required")
        return [] if t == "parts" else None
    if t in ("text", "longtext", "email", "phone", "ref"):
        s = str(raw).strip()
        limit = MAX_TEXT if t == "longtext" else 300
        if t == "email" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", s):
            raise RecordsError(f"{field['label']}: not an email address")
        return s[:limit]
    if t in ("number", "money"):
        try:
            n = float(str(raw).replace(",", "").replace("$", "").strip())
        except ValueError:
            raise RecordsError(f"{field['label']}: not a number")
        if not math.isfinite(n):
            raise RecordsError(f"{field['label']}: not a number")
        if n < 0 and not field.get("allowNegative"):
            raise RecordsError(f"{field['label']} cannot be negative")
        return round(n, 2) if t == "money" else (int(n) if n == int(n) else round(n, 4))
    if t == "date":
        s = str(raw).strip()[:25]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?", s):
            raise RecordsError(f"{field['label']}: use a date like 2026-11-13")
        return s
    if t == "choice":
        s = str(raw).strip()
        for o in field["options"]:
            if o.lower() == s.lower():
                return o
        raise RecordsError(f"{field['label']}: choose one of {', '.join(field['options'])}")
    if t == "bool":
        return raw is True or str(raw).strip().lower() in ("true", "yes", "1", "y", "on")
    if t == "parts":                       # [{"ref": row id or name, "qty": n}]: recipe or kit
        if not isinstance(raw, list) or len(raw) > 50:
            raise RecordsError(f"{field['label']}: a list of up to 50 parts")
        parts = []
        for p in raw:
            if not isinstance(p, dict) or not str(p.get("ref") or "").strip():
                raise RecordsError(f"{field['label']}: each part needs a ref")
            try:
                qty = float(p.get("qty", 1))
            except (TypeError, ValueError):
                raise RecordsError(f"{field['label']}: quantity must be a number")
            if not math.isfinite(qty) or qty <= 0:
                raise RecordsError(f"{field['label']}: quantity must be above zero")
            parts.append({"ref": str(p["ref"]).strip()[:80], "qty": qty})
        return parts
    raise RecordsError("Unknown field type")


def _row(schema: list[dict], values: dict, old: dict | None = None) -> dict:
    if not isinstance(values, dict):
        raise RecordsError("Values must be an object")
    known = {f["key"] for f in schema}
    unknown = [k for k in values if k not in known]
    if unknown:
        raise RecordsError(f"Unknown field: {unknown[0]}")
    row = dict(old or {})
    for f in schema:
        if f["key"] in values or old is None:
            row[f["key"]] = _value(f, values.get(f["key"]))
    return row


def _log(data: dict, event: str, detail: str, by: str) -> None:
    data.setdefault("log", []).append({"at": time.time(), "event": event, "detail": detail[:300], "by": str(by or "")[:80]})
    data["log"] = data["log"][-MAX_LOG:]


def create(collection: str, name: str, schema, kind: str = "") -> dict:
    with _LOCK:
        existing = _load(collection)
        if existing:
            return _public(collection, existing)
        data = {"name": str(name or collection)[:80], "kind": str(kind or "")[:40], "schema": _clean_schema(schema),
                "rows": [], "log": [], "created": time.time()}
        _log(data, "create", data["name"], "")
        _save(collection, data)
        return _public(collection, data)


def _need(collection: str) -> dict:
    data = _load(collection)
    if not data:
        raise RecordsError("No such collection")
    return data


def _public(collection: str, data: dict, query: str = "", limit: int = 500) -> dict:
    rows = data.get("rows", [])
    if query:
        words = [w for w in re.split(r"\s+", query.lower()) if w]
        rows = [r for r in rows if all(w in " ".join(str(v) for v in r.values()).lower() for w in words)]
    return {"collection": collection, "name": data.get("name"), "kind": data.get("kind"), "schema": data.get("schema"),
            "rows": rows[-limit:], "total": len(data.get("rows", [])), "log": data.get("log", [])[-20:]}


def get(collection: str, query: str = "", limit: int = 500) -> dict:
    with _LOCK:
        return _public(collection, _need(collection), str(query or "")[:200], max(1, min(int(limit or 500), MAX_ROWS)))


def add(collection: str, values: dict, by: str = "") -> dict:
    with _LOCK:
        data = _need(collection)
        if len(data["rows"]) >= MAX_ROWS:
            raise RecordsError(f"This collection is full ({MAX_ROWS} rows)")
        row = _row(data["schema"], values)
        row["id"] = "r" + uuid.uuid4().hex[:10]
        row["created"] = row["updated"] = time.time()
        data["rows"].append(row)
        _log(data, "add", _label(data, row), by)
        _save(collection, data)
        return row


def update(collection: str, row_id: str, values: dict, by: str = "") -> dict:
    with _LOCK:
        data = _need(collection)
        for i, r in enumerate(data["rows"]):
            if r.get("id") == row_id:
                row = _row(data["schema"], values, r)
                row["updated"] = time.time()
                data["rows"][i] = row
                _log(data, "update", _label(data, row), by)
                _save(collection, data)
                return row
    raise RecordsError("No such row")


def delete(collection: str, row_id: str, by: str = "") -> bool:
    with _LOCK:
        data = _need(collection)
        keep = [r for r in data["rows"] if r.get("id") != row_id]
        if len(keep) == len(data["rows"]):
            return False
        gone = next(r for r in data["rows"] if r.get("id") == row_id)
        data["rows"] = keep
        _log(data, "delete", _label(data, gone), by)
        _save(collection, data)
        return True


def _label(data: dict, row: dict) -> str:
    for f in data.get("schema", []):
        if f["type"] in ("text", "ref") and row.get(f["key"]):
            return str(row[f["key"]])
    return row.get("id", "")


def _find(data: dict, ref: str) -> dict | None:
    """A row by id, or by its first text field (name, SKU, part number), case-insensitive."""
    ref = str(ref or "").strip()
    for r in data["rows"]:
        if r.get("id") == ref:
            return r
    low = ref.lower()
    keys = [f["key"] for f in data["schema"] if f["type"] in ("text", "ref")][:3]
    for r in data["rows"]:
        if any(str(r.get(k) or "").lower() == low for k in keys):
            return r
    return None


def adjust(collection: str, ref: str, field: str, delta, by: str = "") -> dict:
    with _LOCK:
        data = _need(collection)
        fdef = next((f for f in data["schema"] if f["key"] == field), None)
        if not fdef or fdef["type"] not in ("number", "money"):
            raise RecordsError("Only number fields can be adjusted")
        row = _find(data, ref)
        if not row:
            raise RecordsError(f"No such item: {ref}")
        try:
            d = float(delta)
        except (TypeError, ValueError):
            raise RecordsError("The change must be a number")
        if not math.isfinite(d):
            raise RecordsError("The change must be a finite number")
        new = float(row.get(field) or 0) + d
        if new < 0 and not fdef.get("allowNegative"):
            raise RecordsError(f"Not enough {fdef['label'].lower()} for {_label(data, row)} (have {row.get(field) or 0})")
        row[field] = _value(fdef, new)
        row["updated"] = time.time()
        _log(data, "adjust", f"{_label(data, row)} {field} {'+' if d >= 0 else ''}{d:g}", by)
        _save(collection, data)
        return row


def sell(stock: str, items, sales: str = "", customer: str = "", by: str = "", qty_field: str = "qty",
         price_field: str = "price", parts_field: str = "parts", note: str = "") -> dict:
    """Take items out of stock (and the parts of composite items) and record one sale.

    items: [{"ref": id or name, "qty": n}]. All or nothing: if any stock would go
    below zero, nothing is changed and the reason says which item is short.
    """
    if not isinstance(items, list) or not items or len(items) > 100:
        raise RecordsError("A sale needs 1 to 100 items")
    with _LOCK:
        data = _need(stock)
        sdata = _need(sales) if sales else None
        keys = {f["key"]: f for f in data["schema"]}
        if qty_field not in keys:
            raise RecordsError(f"The stock list has no {qty_field} field")
        need: dict[str, float] = {}
        lines, total = [], 0.0
        for it in items:
            if not isinstance(it, dict):
                raise RecordsError("Invalid item")
            row = _find(data, it.get("ref"))
            if not row:
                raise RecordsError(f"No such item: {it.get('ref')}")
            try:
                q = float(it.get("qty", 1))
            except (TypeError, ValueError):
                raise RecordsError("Quantity must be a number")
            if not math.isfinite(q) or q <= 0:
                raise RecordsError("Quantity must be above zero")
            price = float(row.get(price_field) or 0)
            if not math.isfinite(price):
                price = 0.0
            total += price * q
            lines.append(f"{q:g} x {_label(data, row)} @ {price:.2f}")
            parts = row.get(parts_field) if parts_field in keys else None
            if parts:                               # a recipe or a kit: take its parts instead
                for p in parts:
                    prow = _find(data, p["ref"])
                    if not prow:
                        raise RecordsError(f"{_label(data, row)} uses {p['ref']}, which is not in stock")
                    pqty = float(p.get("qty") or 0)
                    if not math.isfinite(pqty) or pqty <= 0:
                        raise RecordsError(f"Invalid part quantity for {p['ref']}")
                    need[prow["id"]] = need.get(prow["id"], 0) + pqty * q
            else:
                need[row["id"]] = need.get(row["id"], 0) + q
        for rid, q in need.items():
            row = next(r for r in data["rows"] if r["id"] == rid)
            have = float(row.get(qty_field) or 0)
            if not math.isfinite(have) or have - q < -1e-9:
                raise RecordsError(f"Not enough {_label(data, row)}: need {q:g}, have {have:g}")
        total = round(total, 2)
        srow = None
        if sdata is not None:
            if len(sdata["rows"]) >= MAX_ROWS:
                raise RecordsError(f"The sales collection is full ({MAX_ROWS} rows)")
            sk = {f["key"] for f in sdata["schema"]}
            raw_srow = {k: v for k, v in {"items": "; ".join(lines), "total": total, "customer": customer,
                                           "date": time.strftime("%Y-%m-%d %H:%M"), "status": "paid", "note": note}.items()
                        if k in sk and v not in ("", None)}
            srow = _row(sdata["schema"], raw_srow)
            srow["id"] = "r" + uuid.uuid4().hex[:10]
            srow["created"] = srow["updated"] = time.time()
        for rid, q in need.items():
            row = next(r for r in data["rows"] if r["id"] == rid)
            row[qty_field] = _value(keys[qty_field], max(0.0, float(row.get(qty_field) or 0) - q))
            row["updated"] = time.time()
        _log(data, "sell", "; ".join(lines), by)
        _save(stock, data)
        sale: dict = {"ok": True, "lines": lines, "total": total}
        if sdata is not None and srow is not None:
            sdata["rows"].append(srow)
            _log(sdata, "sale", f"{total:.2f}: " + "; ".join(lines), by)
            _save(sales, sdata)
            sale["row"] = srow
        return sale


def handle(body: dict) -> tuple[dict, int]:
    """One entry point for POST /api/world/records."""
    if not isinstance(body, dict):
        return {"error": "Invalid JSON body"}, 400
    op, col, by = body.get("op"), body.get("collection"), body.get("by", "")
    try:
        if op == "create":
            return create(col, body.get("name", ""), body.get("schema"), body.get("kind", "")), 200
        if op == "list":
            return {"collections": list_collections()}, 200
        if op == "get":
            return get(col, body.get("query", ""), body.get("limit", 500)), 200
        if op == "add":
            return {"row": add(col, body.get("values") or {}, by)}, 200
        if op == "update":
            return {"row": update(col, str(body.get("id") or ""), body.get("values") or {}, by)}, 200
        if op == "delete":
            return {"deleted": delete(col, str(body.get("id") or ""), by)}, 200
        if op == "adjust":
            return {"row": adjust(col, body.get("ref"), str(body.get("field") or ""), body.get("delta"), by)}, 200
        if op == "sell":
            return sell(col, body.get("items"), str(body.get("sales") or ""), str(body.get("customer") or "")[:120], by,
                        note=str(body.get("note") or "")[:200]), 200
    except RecordsError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown operation; use create, list, get, add, update, delete, adjust or sell"}, 400
