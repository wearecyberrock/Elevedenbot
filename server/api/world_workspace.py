"""The workspace from the World (AppFlowy · assimilated): pages, databases and their views, written fresh as our own code.

POST /api/world/workspace {op: ...}

AppFlowy is AGPL-3.0, so none of its code is here: this follows the idea of its workspace (NOTICE.md).
Everything is a page, with a `page-` id as AGENTS.md asks:

* a doc: a title, an icon and blocks (`blk-` ids): text, headings 1-3, bullet, numbered and to-do lists, quote,
  callout, toggle, code, maths, divider, image, a link to a sub-page, and an inline database;
* a database: properties (`prop-` ids; text, number, date, select, multi-select, checkbox, URL, checklist,
  relation, created and edited time) and saved views (`view-` ids; grid, board, calendar, list) with filters, sorts,
  a group, hidden and ordered columns, and a calculation under each column;
* a row of a database, which is a page too: its values and a body of blocks.

Ops:
* state: the page tree (docs and databases, not rows), the trash and the templates.
* page {id, view?}: one page with its path, sub-pages, backlinks, comments and history; a database also gets its
  rows and the chosen view worked out (rows in order, groups, calculations).
* page_new {kind, parent?, title?, template?}, page_save {id, title?, icon?, blocks?}, page_move {id, parent, before?},
  page_trash {id}, page_restore {id}, page_purge {id}, history_restore {id, at}.
* prop_save {db, prop}, prop_delete {db, id}, view_save {db, view}, view_delete {db, id}.
* row_new {db, title?, values?}, row_save {id, title?, values?}, row_move {id, before?}.
* comment_add {page, block?, text, by?}, comment_delete {id}, react {id, emoji, by?}.
* search {q}: every page, row and value, with where each hit is.
* export_md {id}, import_md {parent?, markdown, title?}, export_csv {db, view?}, import_csv {parent?, csv, title?}.
* template_save {id, name}, template_delete {id}.
* ai {id, block, action, language?}: the World's model writes in a page (summarise, continue, improve, shorter,
  longer, fix, translate). ai_fill {db, prop, instruction}: it fills a column's empty cells, up to 20 rows a press.

The model hook is passed in by routes.py, as the voice studio's is. State is kept in
<STATE_DIR>/assimilis-workspace.json (ASSIMILIS_WORKSPACE_DIR overrides the folder).
"""

from __future__ import annotations

import copy
import csv
import io
import json
import os
import re
import threading
import time
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

MAX_PAGES = 5000
MAX_BLOCKS = 2000
MAX_TEXT = 20000
MAX_PROPS = 60
MAX_VIEWS = 20
MAX_OPTIONS = 100
MAX_COMMENTS = 20000
MAX_TEMPLATES = 100
MAX_IMPORT_ROWS = 5000
HISTORY_KEEP = 30
HISTORY_GAP = 120                    # seconds: saves closer together than this share one snapshot
TRASH_DAYS = 30
AI_FILL_ROWS = 20

KINDS = ("doc", "database")
BLOCK_TYPES = ("p", "h1", "h2", "h3", "bullet", "number", "todo", "quote", "callout", "toggle", "code", "math",
               "divider", "image", "page", "db")
PROP_TYPES = ("text", "number", "date", "select", "multi", "checkbox", "url", "checklist", "relation", "created",
              "edited")
LAYOUTS = ("grid", "board", "calendar", "list")
COLOURS = ("grey", "red", "orange", "yellow", "green", "blue", "purple", "pink")
REACTIONS = ("👍", "❤️", "🎉", "😄", "👀", "✅")
CALCS = {
    "count": None, "empty": None, "filled": None, "unique": None,
    "sum": ("number",), "avg": ("number",), "min": ("number", "date", "created", "edited"),
    "max": ("number", "date", "created", "edited"),
    "checked": ("checkbox",), "pct_checked": ("checkbox",),
}
FILTER_OPS = {
    "text": ("contains", "not_contains", "is", "is_not", "starts", "empty", "not_empty"),
    "number": ("eq", "ne", "gt", "lt", "ge", "le", "empty", "not_empty"),
    "date": ("is", "before", "after", "on_or_before", "on_or_after", "empty", "not_empty"),
    "select": ("is", "is_not", "empty", "not_empty"),
    "multi": ("has", "has_not", "empty", "not_empty"),
    "checkbox": ("checked", "unchecked"),
    "checklist": ("all_done", "not_done", "empty", "not_empty"),
    "relation": ("has", "empty", "not_empty"),
}
FILTER_OPS["url"] = FILTER_OPS["title"] = FILTER_OPS["text"]
FILTER_OPS["created"] = FILTER_OPS["edited"] = FILTER_OPS["date"]
AI_ACTIONS = {
    "summarise": "Summarise the page below in a short paragraph. Reply with the summary only.",
    "continue": "Continue writing from the marked block, in the same voice, one or two paragraphs. Reply with the new text only.",
    "improve": "Rewrite the marked block so it reads better. Keep its meaning and language. Reply with the new text only.",
    "shorter": "Make the marked block shorter, keeping what matters. Reply with the new text only.",
    "longer": "Make the marked block longer and more detailed, without inventing facts. Reply with the new text only.",
    "fix": "Fix the spelling and grammar of the marked block and change nothing else. Reply with the new text only.",
    "translate": "Translate the marked block into {language}. Reply with the translation only.",
}
ADDS_BELOW = ("summarise", "continue")

_ID = re.compile(r"^(page|blk|prop|opt|view|cmt|tpl)-[0-9a-f]{10}$")
_ANY_ID = re.compile(r"(page|blk|prop|opt|view)-[0-9a-f]{10}")
_MENTION = re.compile(r"@\[([^\]\n]{0,200})\]\((page-[0-9a-f]{10})\)")
_URL = re.compile(r"^https?://[^\s<>\"']{1,2000}$", re.I)
_FORMULA = re.compile(r"^[=+\-@\t\r]")
_lock = threading.Lock()


class WorkspaceError(ValueError):
    pass


# --- storage -----------------------------------------------------------------------------------------------------

def _file() -> Path:
    override = os.environ.get("ASSIMILIS_WORKSPACE_DIR")
    if override:
        return Path(override) / "assimilis-workspace.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-workspace.json"


def _empty() -> dict:
    return {"pages": [], "comments": [], "history": {}, "templates": []}


def _read() -> dict:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    out = _empty()
    if isinstance(data, dict):
        for k in ("pages", "comments", "templates"):
            out[k] = [x for x in data.get(k, []) if isinstance(x, dict) and x.get("id")]
        if isinstance(data.get("history"), dict):
            out["history"] = {k: v for k, v in data["history"].items() if isinstance(v, list)}
    return out


def _write(db: dict) -> None:
    _purge_old(db)
    f = _file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _new_id(prefix: str) -> str:
    return prefix + "-" + uuid.uuid4().hex[:10]


def _now() -> float:
    return round(time.time(), 3)


# --- cleaning ----------------------------------------------------------------------------------------------------

def _line(raw, most: int) -> str:
    return " ".join(str(raw or "").split())[:most]


def _long(raw, most: int = MAX_TEXT) -> str:
    return str(raw or "").replace("\r\n", "\n").replace("\r", "\n")[:most]


def _day(raw):
    if raw in (None, ""):
        return None
    try:
        return date.fromisoformat(str(raw)[:10]).isoformat()
    except ValueError:
        raise WorkspaceError("A date must look like 2026-11-17")


def _num(raw):
    if raw in (None, ""):
        return None
    try:
        n = float(str(raw).replace(",", "").strip())
    except (TypeError, ValueError):
        raise WorkspaceError("That must be a number")
    if n != n or abs(n) > 1e15:
        raise WorkspaceError("That number is out of range")
    return int(n) if n == int(n) else n


def _iso(ts) -> str:
    return datetime.fromtimestamp(float(ts or 0), timezone.utc).strftime("%Y-%m-%d %H:%M")


def _page(db: dict, pid, kinds=None, live: bool = True) -> dict:
    for p in db["pages"]:
        if p["id"] == pid and (not kinds or p["kind"] in kinds) and (not live or not p.get("trashed")):
            return p
    what = {("database",): "database", ("row",): "row"}.get(tuple(kinds or ()), "page")
    raise WorkspaceError(f"No such {what}")


def _children(db: dict, pid: str, kinds=("doc", "database")) -> list:
    return sorted((p for p in db["pages"] if p.get("parent") == pid and p["kind"] in kinds),
                  key=lambda p: (p.get("order", 0), p.get("created", 0)))


def _descendants(db: dict, pid: str) -> list:
    out, todo = [], [pid]
    while todo:
        cur = todo.pop()
        for p in db["pages"]:
            if p.get("parent") == cur:
                out.append(p)
                todo.append(p["id"])
    return out


def _rows(db: dict, dbid: str) -> list:
    return sorted((p for p in db["pages"] if p["kind"] == "row" and p.get("parent") == dbid and not p.get("trashed")),
                  key=lambda p: (p.get("order", 0), p.get("created", 0)))


def _prop(dbp: dict, pid) -> dict:
    for pr in dbp.get("props", []):
        if pr["id"] == pid:
            return pr
    raise WorkspaceError("No such property")


def _touch(p: dict) -> None:
    p["edited"] = _now()


# --- blocks ------------------------------------------------------------------------------------------------------

def _block(raw, db: dict) -> dict | None:
    if not isinstance(raw, dict):
        return None
    t = raw.get("type") if raw.get("type") in BLOCK_TYPES else "p"
    b = {"id": raw["id"] if _ID.match(str(raw.get("id") or "")) and str(raw["id"]).startswith("blk-") else _new_id("blk"),
         "type": t}
    if t not in ("divider", "page", "db"):
        b["text"] = _long(raw.get("text"))
    if t == "todo":
        b["checked"] = bool(raw.get("checked"))
    elif t == "callout":
        b["icon"] = _line(raw.get("icon"), 8) or "💡"
    elif t == "toggle":
        b["body"] = _long(raw.get("body"))
        b["open"] = bool(raw.get("open"))
    elif t == "code":
        b["lang"] = re.sub(r"[^\w+#.-]", "", str(raw.get("lang") or ""))[:20]
    elif t == "image":
        url = str(raw.get("url") or "").strip()
        b["url"] = url if _URL.match(url) else ""
        b["text"] = _line(raw.get("text"), 300)
    elif t in ("page", "db"):
        ref = str(raw.get("ref") or "")
        b["ref"] = ref if _ID.match(ref) and ref.startswith("page-") else ""
    return b


def _blocks(raw, db: dict) -> list:
    if not isinstance(raw, list):
        raise WorkspaceError("Blocks must be a list")
    if len(raw) > MAX_BLOCKS:
        raise WorkspaceError(f"A page holds at most {MAX_BLOCKS} blocks")
    out, seen = [], set()
    for x in raw:
        b = _block(x, db)
        if b:
            if b["id"] in seen:
                b["id"] = _new_id("blk")
            seen.add(b["id"])
            out.append(b)
    return out


def _block_text(b: dict) -> str:
    return "\n".join(x for x in (b.get("text") or "", b.get("body") or "") if x)


# --- pages -------------------------------------------------------------------------------------------------------

def _snapshot(db: dict, p: dict, force: bool = False) -> None:
    hist = db["history"].setdefault(p["id"], [])
    if not force and hist and _now() - hist[-1]["at"] < HISTORY_GAP:
        return
    hist.append({"at": _now(), "title": p.get("title", ""), "icon": p.get("icon", ""),
                 "blocks": copy.deepcopy(p.get("blocks", []))})
    del hist[:-HISTORY_KEEP]


def _place(db: dict, p: dict, parent: str, before: str | None) -> None:
    kinds = ("row",) if p["kind"] == "row" else ("doc", "database")
    sibs = [s for s in (_rows(db, parent) if p["kind"] == "row" else _children(db, parent, kinds))
            if s["id"] != p["id"] and not s.get("trashed")]
    at = next((i for i, s in enumerate(sibs) if s["id"] == before), len(sibs))
    sibs.insert(at, p)
    for i, s in enumerate(sibs):
        s["order"] = i


def _new_page(db: dict, kind: str, parent: str, title: str) -> dict:
    if sum(1 for p in db["pages"] if not p.get("trashed")) >= MAX_PAGES:
        raise WorkspaceError(f"The workspace holds at most {MAX_PAGES} pages and rows")
    p = {"id": _new_id("page"), "kind": kind, "title": title, "icon": "", "parent": parent, "order": 0,
         "created": _now(), "edited": _now(), "blocks": [], "trashed": 0}
    if kind == "database":
        p["props"] = []
        p["views"] = []
    elif kind == "row":
        p["values"] = {}
    db["pages"].append(p)
    _place(db, p, parent, None)
    return p


def _check_parent(db: dict, parent, moving: str | None = None) -> str:
    parent = str(parent or "")
    if not parent:
        return ""
    par = _page(db, parent, ("doc",))
    if moving and (parent == moving or any(d["id"] == parent for d in _descendants(db, moving))):
        raise WorkspaceError("A page can't go inside itself")
    return par["id"]


def page_new(db: dict, body: dict) -> dict:
    tpl = body.get("template")
    parent = _check_parent(db, body.get("parent"))
    if tpl:
        return _instantiate(db, tpl, parent, _line(body.get("title"), 200))
    kind = body.get("kind") if body.get("kind") in KINDS else "doc"
    p = _new_page(db, kind, parent, _line(body.get("title"), 200))
    if kind == "database":
        _default_database(p)
    return p


def _default_database(p: dict) -> None:
    status = {"id": _new_id("prop"), "name": "Status", "type": "select",
              "options": [{"id": _new_id("opt"), "name": n, "colour": c}
                          for n, c in (("To do", "grey"), ("Doing", "blue"), ("Done", "green"))]}
    p["props"] = [status, {"id": _new_id("prop"), "name": "Date", "type": "date"}]
    p["views"] = [_view_clean({"name": "Grid", "layout": "grid"}, p)]


def page_save(db: dict, body: dict) -> dict:
    p = _page(db, body.get("id"))
    changed = False
    if "blocks" in body and p["kind"] in ("doc", "row"):
        blocks = _blocks(body.get("blocks"), db)
        if blocks != p.get("blocks"):
            _snapshot(db, p)
            p["blocks"] = blocks
            changed = True
    if "title" in body:
        title = _line(body.get("title"), 200)
        if title != p.get("title"):
            if not changed:
                _snapshot(db, p)
            p["title"] = title
            changed = True
    if "icon" in body and _line(body.get("icon"), 8) != p.get("icon", ""):
        p["icon"] = _line(body.get("icon"), 8)
        changed = True
    if changed:
        _touch(p)
    return p


def page_move(db: dict, body: dict) -> dict:
    p = _page(db, body.get("id"), ("doc", "database"))
    parent = _check_parent(db, body.get("parent"), p["id"])
    p["parent"] = parent
    _place(db, p, parent, str(body.get("before") or "") or None)
    return p


def page_trash(db: dict, pid) -> None:
    p = _page(db, pid)
    ts = _now()
    for x in [p] + _descendants(db, p["id"]):
        if not x.get("trashed"):
            x["trashed"] = ts


def page_restore(db: dict, pid) -> dict:
    p = _page(db, pid, live=False)
    if not p.get("trashed"):
        return p
    ts = p["trashed"]
    for x in [p] + _descendants(db, p["id"]):
        if x.get("trashed") == ts:
            x["trashed"] = 0
    par = next((x for x in db["pages"] if x["id"] == p.get("parent")), None)
    if p.get("parent") and (not par or par.get("trashed")):
        if p["kind"] == "row":
            raise WorkspaceError("Restore its database first")
        p["parent"] = ""
    _place(db, p, p.get("parent", ""), None)
    return p


def page_purge(db: dict, pid) -> None:
    p = _page(db, pid, live=False)
    gone = {p["id"]} | {d["id"] for d in _descendants(db, p["id"])}
    db["pages"] = [x for x in db["pages"] if x["id"] not in gone]
    db["comments"] = [c for c in db["comments"] if c.get("page") not in gone]
    for g in gone:
        db["history"].pop(g, None)


def _purge_old(db: dict) -> None:
    old = _now() - TRASH_DAYS * 86400
    for p in [x for x in db["pages"] if x.get("trashed") and x["trashed"] < old]:
        if any(x["id"] == p["id"] for x in db["pages"]):
            page_purge(db, p["id"])


def history_restore(db: dict, body: dict) -> dict:
    p = _page(db, body.get("id"), ("doc", "row"))
    snap = next((h for h in db["history"].get(p["id"], []) if h["at"] == body.get("at")), None)
    if not snap:
        raise WorkspaceError("No such version")
    _snapshot(db, p, force=True)
    p["title"], p["icon"], p["blocks"] = snap["title"], snap.get("icon", ""), copy.deepcopy(snap["blocks"])
    _touch(p)
    return p


# --- databases: properties, values, views ------------------------------------------------------------------------

def _options(raw, old: list) -> list:
    if not isinstance(raw, list):
        return old
    keep = {o["id"]: o for o in old}
    out, names = [], set()
    for o in raw[:MAX_OPTIONS]:
        if isinstance(o, str):
            o = {"name": o}
        if not isinstance(o, dict):
            continue
        name = _line(o.get("name"), 60)
        if not name or name.lower() in names:
            continue
        names.add(name.lower())
        oid = o.get("id") if o.get("id") in keep else _new_id("opt")
        colour = o.get("colour") if o.get("colour") in COLOURS else COLOURS[len(out) % len(COLOURS)]
        out.append({"id": oid, "name": name, "colour": colour})
    return out


def _display(db: dict, prop: dict, row: dict, value) -> str:
    t = prop["type"]
    if t == "created":
        return _iso(row.get("created"))
    if t == "edited":
        return _iso(row.get("edited"))
    if value in (None, "", []):
        return ""
    if t == "select":
        return next((o["name"] for o in prop.get("options", []) if o["id"] == value), "")
    if t == "multi":
        names = {o["id"]: o["name"] for o in prop.get("options", [])}
        return "; ".join(names[v] for v in value if v in names)
    if t == "checkbox":
        return "Yes" if value else "No"
    if t == "checklist":
        return f"{sum(1 for i in value if i.get('done'))}/{len(value)}"
    if t == "relation":
        titles = {p["id"]: p.get("title") or "Untitled" for p in db["pages"] if p["kind"] == "row" and not p.get("trashed")}
        return "; ".join(titles[v] for v in value if v in titles)
    return str(value)


def _value(db: dict, prop: dict, raw):
    t = prop["type"]
    if t in ("created", "edited"):
        return None
    if t == "text":
        return _long(raw, 2000) or None
    if t == "number":
        return _num(raw)
    if t == "date":
        return _day(raw)
    if t == "url":
        s = str(raw or "").strip()
        if s and not _URL.match(s):
            raise WorkspaceError("A link must start with http:// or https://")
        return s or None
    if t == "checkbox":
        return bool(raw) and str(raw).lower() not in ("false", "no", "0", "off")
    if t == "select":
        ids = {o["id"] for o in prop.get("options", [])}
        return raw if raw in ids else None
    if t == "multi":
        ids = [o["id"] for o in prop.get("options", [])]
        vals = raw if isinstance(raw, list) else []
        return [i for i in ids if i in vals] or None
    if t == "checklist":
        items = raw if isinstance(raw, list) else []
        out = [{"text": _line(i.get("text"), 300), "done": bool(i.get("done"))}
               for i in items[:50] if isinstance(i, dict) and _line(i.get("text"), 300)]
        return out or None
    if t == "relation":
        target = prop.get("relation")
        ok = {r["id"] for r in _rows(db, target)} if target else set()
        vals = raw if isinstance(raw, list) else []
        out = []
        for v in vals:
            if v in ok and v not in out:
                out.append(v)
        return out[:200] or None
    return None


def _convert(db: dict, old: dict, new: dict, row: dict, value):
    """A value of one property type, made into another type's value as well as it can be."""
    if value in (None, "", []):
        return None
    t = new["type"]
    if old["type"] == t:
        return _value(db, new, value) if t in ("select", "multi", "relation") else value
    text = _display(db, old, row, value)
    try:
        if t == "text":
            return text or None
        if t == "number":
            return _num(re.sub(r"[^\d.\-]", "", text)) if re.search(r"\d", text) else None
        if t == "date":
            return _day(text[:10]) if re.match(r"^\d{4}-\d{2}-\d{2}", text) else None
        if t == "url":
            return text if _URL.match(text) else None
        if t == "checkbox":
            return text.strip().lower() in ("yes", "true", "1", "done", "x", "✓")
        if t in ("select", "multi"):
            names = [n.strip() for n in re.split(r"[;,]", text) if n.strip()]
            ids = []
            for n in names[: (1 if t == "select" else 20)]:
                opt = next((o for o in new["options"] if o["name"].lower() == n.lower()), None)
                if not opt and len(new["options"]) < MAX_OPTIONS:
                    opt = {"id": _new_id("opt"), "name": n[:60], "colour": COLOURS[len(new["options"]) % len(COLOURS)]}
                    new["options"].append(opt)
                if opt:
                    ids.append(opt["id"])
            return (ids[0] if ids else None) if t == "select" else (ids or None)
        if t == "checklist":
            return [{"text": x.strip()[:300], "done": False} for x in re.split(r"[;\n]", text) if x.strip()][:50] or None
    except WorkspaceError:
        return None
    return None


def prop_save(db: dict, body: dict) -> dict:
    dbp = _page(db, body.get("db"), ("database",))
    raw = body.get("prop") if isinstance(body.get("prop"), dict) else {}
    old = next((p for p in dbp["props"] if p["id"] == raw.get("id")), None)
    if not old and len(dbp["props"]) >= MAX_PROPS:
        raise WorkspaceError(f"A database holds at most {MAX_PROPS} properties")
    t = raw.get("type") if raw.get("type") in PROP_TYPES else (old["type"] if old else "text")
    name = _line(raw.get("name"), 60) or (old["name"] if old else "Property")
    if any(p["name"].lower() == name.lower() and p is not old for p in dbp["props"]) or name.lower() == "name":
        raise WorkspaceError(f"There's already a property called {name}")
    new = {"id": old["id"] if old else _new_id("prop"), "name": name, "type": t}
    if t in ("select", "multi"):
        new["options"] = _options(raw.get("options"), (old or {}).get("options", []) if old and old["type"] in ("select", "multi") else [])
    if t == "relation":
        target = raw.get("relation") or (old or {}).get("relation")
        new["relation"] = _page(db, target, ("database",))["id"]
    if old:
        for row in _rows(db, dbp["id"]):
            vals = row.setdefault("values", {})
            if old["id"] in vals:
                v = _convert(db, old, new, row, vals[old["id"]])
                if v in (None, [], ""):
                    vals.pop(old["id"], None)
                else:
                    vals[old["id"]] = v
        dbp["props"][dbp["props"].index(old)] = new
        _views_fix(dbp)
    else:
        dbp["props"].append(new)
        _views_fix(dbp)                                   # every view shows the new column
    _touch(dbp)
    return new


def prop_delete(db: dict, body: dict) -> None:
    dbp = _page(db, body.get("db"), ("database",))
    pr = _prop(dbp, body.get("id"))
    dbp["props"].remove(pr)
    for row in _rows(db, dbp["id"]):
        row.get("values", {}).pop(pr["id"], None)
    _views_fix(dbp)
    _touch(dbp)


def _ops_for(dbp: dict, pid: str) -> tuple:
    if pid == "title":
        return FILTER_OPS["title"]
    return FILTER_OPS[next(p["type"] for p in dbp["props"] if p["id"] == pid)]


def _view_clean(raw: dict, dbp: dict, old: dict | None = None) -> dict:
    props = {p["id"]: p for p in dbp.get("props", [])}
    v = {"id": (old or {}).get("id") or _new_id("view"),
         "name": _line(raw.get("name"), 60) or (old or {}).get("name") or "View",
         "layout": raw.get("layout") if raw.get("layout") in LAYOUTS else (old or {}).get("layout", "grid")}
    filters = []
    for f in (raw.get("filters") if isinstance(raw.get("filters"), list) else [])[:20]:
        if not isinstance(f, dict) or (f.get("prop") not in props and f.get("prop") != "title"):
            continue
        ops = _ops_for(dbp, f["prop"])
        op = f.get("op") if f.get("op") in ops else ops[0]
        filters.append({"prop": f["prop"], "op": op, "value": _line(f.get("value"), 200)})
    v["filters"] = filters
    v["match"] = "any" if raw.get("match") == "any" else "all"
    sorts = []
    for s in (raw.get("sorts") if isinstance(raw.get("sorts"), list) else [])[:5]:
        if isinstance(s, dict) and (s.get("prop") in props or s.get("prop") == "title"):
            sorts.append({"prop": s["prop"], "dir": "desc" if s.get("dir") == "desc" else "asc"})
    v["sorts"] = sorts
    group = raw.get("group")
    v["group"] = group if group in props and props[group]["type"] in ("select", "multi", "checkbox") else ""
    dprop = raw.get("date")
    v["date"] = dprop if dprop in props and props[dprop]["type"] in ("date", "created", "edited") else ""
    if v["layout"] == "board" and not v["group"]:
        v["group"] = next((p["id"] for p in dbp["props"] if p["type"] == "select"), "")
    if v["layout"] == "calendar" and not v["date"]:
        v["date"] = next((p["id"] for p in dbp["props"] if p["type"] == "date"), "")
    v["hidden"] = [h for h in (raw.get("hidden") if isinstance(raw.get("hidden"), list) else []) if h in props]
    order = [o for o in (raw.get("order") if isinstance(raw.get("order"), list) else []) if o in props]
    v["order"] = list(dict.fromkeys(order + [p for p in props if p not in order]))
    width = raw.get("width") if isinstance(raw.get("width"), dict) else {}
    v["width"] = {k: w for k, w in width.items() if (k in props or k == "title") and w in ("s", "m", "l")}
    calcs = {}
    for k, fn in (raw.get("calcs") if isinstance(raw.get("calcs"), dict) else {}).items():
        kind = "title" if k == "title" else props[k]["type"] if k in props else None
        if kind and fn in CALCS and (CALCS[fn] is None or kind in CALCS[fn]):
            calcs[k] = fn
    v["calcs"] = calcs
    return v


def _views_fix(dbp: dict) -> None:
    dbp["views"] = [_view_clean(v, dbp, v) for v in dbp.get("views", [])]


def view_save(db: dict, body: dict) -> dict:
    dbp = _page(db, body.get("db"), ("database",))
    raw = body.get("view") if isinstance(body.get("view"), dict) else {}
    old = next((v for v in dbp["views"] if v["id"] == raw.get("id")), None)
    if not old and len(dbp["views"]) >= MAX_VIEWS:
        raise WorkspaceError(f"A database holds at most {MAX_VIEWS} views")
    merged = {**(old or {}), **raw}
    v = _view_clean(merged, dbp, old)
    if old:
        dbp["views"][dbp["views"].index(old)] = v
    else:
        dbp["views"].append(v)
    _touch(dbp)
    return v


def view_delete(db: dict, body: dict) -> None:
    dbp = _page(db, body.get("db"), ("database",))
    if len(dbp["views"]) <= 1:
        raise WorkspaceError("A database keeps at least one view")
    dbp["views"] = [v for v in dbp["views"] if v["id"] != body.get("id")]


def row_new(db: dict, body: dict) -> dict:
    dbp = _page(db, body.get("db"), ("database",))
    row = _new_page(db, "row", dbp["id"], _line(body.get("title"), 200))
    _set_values(db, dbp, row, body.get("values"))
    return row


def _set_values(db: dict, dbp: dict, row: dict, raw) -> None:
    if not isinstance(raw, dict):
        return
    props = {p["id"]: p for p in dbp["props"]}
    vals = row.setdefault("values", {})
    for k, v in raw.items():
        if k in props:
            val = _value(db, props[k], v)
            if val in (None, [], ""):
                vals.pop(k, None)
            else:
                vals[k] = val


def row_save(db: dict, body: dict) -> dict:
    row = _page(db, body.get("id"), ("row",))
    dbp = _page(db, row["parent"], ("database",))
    if "title" in body:
        row["title"] = _line(body.get("title"), 200)
    _set_values(db, dbp, row, body.get("values"))
    _touch(row)
    return row


def row_move(db: dict, body: dict) -> dict:
    row = _page(db, body.get("id"), ("row",))
    _place(db, row, row["parent"], str(body.get("before") or "") or None)
    return row


# --- running a view ----------------------------------------------------------------------------------------------

def _raw(prop: dict | None, row: dict):
    if prop is None:
        return row.get("title") or ""
    if prop["type"] == "created":
        return _iso(row.get("created"))[:10]
    if prop["type"] == "edited":
        return _iso(row.get("edited"))[:10]
    return row.get("values", {}).get(prop["id"])


def _match(db: dict, dbp: dict, row: dict, f: dict) -> bool:
    prop = None if f["prop"] == "title" else next(p for p in dbp["props"] if p["id"] == f["prop"])
    t = "title" if prop is None else prop["type"]
    v, op, want = _raw(prop, row), f["op"], f.get("value") or ""
    empty = v in (None, "", [])
    if op == "empty":
        return empty
    if op == "not_empty":
        return not empty
    if t in ("text", "url", "title"):
        s, w = str(v or "").lower(), want.lower()
        return {"contains": w in s, "not_contains": w not in s, "is": s == w, "is_not": s != w,
                "starts": s.startswith(w)}[op]
    if t == "number":
        if empty:
            return op == "ne"
        try:
            n = float(want)
        except ValueError:
            return True
        return {"eq": v == n, "ne": v != n, "gt": v > n, "lt": v < n, "ge": v >= n, "le": v <= n}[op]
    if t in ("date", "created", "edited"):
        if empty or not want:
            return False
        s = str(v)[:10]
        return {"is": s == want, "before": s < want, "after": s > want, "on_or_before": s <= want,
                "on_or_after": s >= want}[op]
    if t == "select":
        return (v == want) if op == "is" else (v != want)
    if t == "multi":
        has = want in (v or [])
        return has if op == "has" else not has
    if t == "checkbox":
        return bool(v) == (op == "checked")
    if t == "checklist":
        done = not empty and all(i.get("done") for i in v)
        return done if op == "all_done" else not done
    if t == "relation":
        return want in (v or [])
    return True


def _sort_key(prop: dict | None, row: dict):
    v = _raw(prop, row)
    if v in (None, "", []):
        return (1, "")
    t = "title" if prop is None else prop["type"]
    if t in ("select", "multi"):
        order = [o["id"] for o in prop.get("options", [])]
        first = v if t == "select" else v[0]
        return (0, order.index(first) if first in order else 999)
    if t == "number":
        return (0, float(v))
    if t == "checkbox":
        return (0, 1 if v else 0)
    if t == "checklist":
        return (0, sum(1 for i in v if i.get("done")) / max(1, len(v)))
    if t == "relation":
        return (0, len(v))
    return (0, str(v).lower())


def _calc(db: dict, dbp: dict, pid: str, fn: str, rows: list):
    prop = None if pid == "title" else next(p for p in dbp["props"] if p["id"] == pid)
    vals = [_raw(prop, r) for r in rows]
    filled = [v for v in vals if v not in (None, "", [])]
    if fn == "count":
        return len(rows)
    if fn == "empty":
        return len(rows) - len(filled)
    if fn == "filled":
        return len(filled)
    if fn == "unique":
        return len({json.dumps(v, sort_keys=True) for v in filled})
    if fn in ("sum", "avg"):
        nums = [float(v) for v in filled]
        if not nums:
            return None
        n = sum(nums) if fn == "sum" else sum(nums) / len(nums)
        return round(n, 4)
    if fn in ("min", "max"):
        if not filled:
            return None
        return (min if fn == "min" else max)(filled)
    if fn == "checked":
        return sum(1 for v in vals if v)
    if fn == "pct_checked":
        return round(100 * sum(1 for v in vals if v) / len(vals), 1) if vals else None
    return None


def run_view(db: dict, dbp: dict, view_id=None) -> dict:
    views = dbp.get("views") or []
    view = next((v for v in views if v["id"] == view_id), views[0] if views else _view_clean({}, dbp))
    rows = _rows(db, dbp["id"])
    if view["filters"]:
        tests = [lambda r, f=f: _match(db, dbp, r, f) for f in view["filters"]]
        rows = [r for r in rows if (all if view["match"] == "all" else any)(t(r) for t in tests)]
    for s in reversed(view["sorts"]):
        prop = None if s["prop"] == "title" else next(p for p in dbp["props"] if p["id"] == s["prop"])
        empties = [r for r in rows if _sort_key(prop, r)[0]]
        full = sorted((r for r in rows if not _sort_key(prop, r)[0]), key=lambda r: _sort_key(prop, r),
                      reverse=s["dir"] == "desc")
        rows = full + empties
    out = {"view": view["id"], "rows": [r["id"] for r in rows]}
    if view.get("group"):
        prop = next(p for p in dbp["props"] if p["id"] == view["group"])
        if prop["type"] == "checkbox":
            groups = [{"key": True, "label": "Checked", "colour": "green", "rows": []},
                      {"key": False, "label": "Unchecked", "colour": "grey", "rows": []}]
        else:
            groups = [{"key": o["id"], "label": o["name"], "colour": o["colour"], "rows": []} for o in prop.get("options", [])]
            groups.insert(0, {"key": None, "label": f"No {prop['name']}", "colour": "grey", "rows": []})
        by = {json.dumps(g["key"]): g for g in groups}
        for r in rows:
            v = r.get("values", {}).get(prop["id"])
            keys = [bool(v)] if prop["type"] == "checkbox" else (v or [None]) if prop["type"] == "multi" else [v]
            for k in keys:
                g = by.get(json.dumps(k))
                if g:
                    g["rows"].append(r["id"])
        out["groups"] = groups
    out["calcs"] = {k: _calc(db, dbp, k, fn, rows) for k, fn in view.get("calcs", {}).items()}
    return out


# --- links, comments, search -------------------------------------------------------------------------------------

def _refs(p: dict) -> set:
    out = set()
    for b in p.get("blocks", []):
        out.update(m.group(2) for m in _MENTION.finditer(_block_text(b)))
        if b.get("ref"):
            out.add(b["ref"])
    for v in (p.get("values") or {}).values():
        if isinstance(v, str):
            out.update(m.group(2) for m in _MENTION.finditer(v))
    return out


def backlinks(db: dict, pid: str) -> list:
    return [{"id": p["id"], "title": p.get("title") or "Untitled", "kind": p["kind"]}
            for p in db["pages"] if p["id"] != pid and not p.get("trashed") and pid in _refs(p)]


def comment_add(db: dict, body: dict) -> dict:
    p = _page(db, body.get("page"))
    text = _long(body.get("text"), 4000).strip()
    if not text:
        raise WorkspaceError("Write a comment first")
    if len(db["comments"]) >= MAX_COMMENTS:
        raise WorkspaceError("Too many comments")
    block = str(body.get("block") or "")
    c = {"id": _new_id("cmt"), "page": p["id"], "block": block if any(b["id"] == block for b in p.get("blocks", [])) else "",
         "text": text, "by": _line(body.get("by"), 60) or "Owner", "at": _now(), "reactions": {}}
    db["comments"].append(c)
    return c


def react(db: dict, body: dict) -> dict:
    c = next((x for x in db["comments"] if x["id"] == body.get("id")), None)
    if not c:
        raise WorkspaceError("No such comment")
    emoji = body.get("emoji")
    if emoji not in REACTIONS:
        raise WorkspaceError("Pick one of the reactions")
    who = _line(body.get("by"), 60) or "Owner"
    names = c["reactions"].setdefault(emoji, [])
    if who in names:
        names.remove(who)
    else:
        names.append(who)
    if not names:
        c["reactions"].pop(emoji)
    return c


def _snippet(text: str, q: str) -> dict | None:
    low = text.lower()
    at = low.find(q)
    if at < 0:
        return None
    start = max(0, at - 60)
    cut = text[start:at + len(q) + 80]
    marks, i = [], cut.lower().find(q)
    while i >= 0 and len(marks) < 10:
        marks.append([i, i + len(q)])
        i = cut.lower().find(q, i + len(q))
    return {"text": ("…" if start else "") + cut, "marks": [[a + (1 if start else 0), b + (1 if start else 0)] for a, b in marks]}


def search(db: dict, q) -> list:
    q = " ".join(str(q or "").split()).lower()[:100]
    if len(q) < 2:
        return []
    hits = []
    dbs = {p["id"]: p for p in db["pages"] if p["kind"] == "database"}
    for p in db["pages"]:
        if p.get("trashed"):
            continue
        found = []
        s = _snippet(p.get("title") or "", q)
        if s:
            found.append({"where": "title", **s})
        for b in p.get("blocks", []):
            s = _snippet(_MENTION.sub(lambda m: "@" + m.group(1), _block_text(b)), q)
            if s:
                found.append({"where": "text", "block": b["id"], **s})
        if p["kind"] == "row" and p.get("parent") in dbs:
            for pr in dbs[p["parent"]]["props"]:
                s = _snippet(_display(db, pr, p, p.get("values", {}).get(pr["id"])), q)
                if s:
                    found.append({"where": pr["name"], **s})
        for f in found[:3]:
            hits.append({"page": p["id"], "title": p.get("title") or "Untitled", "kind": p["kind"],
                         "in": dbs[p["parent"]]["title"] if p["kind"] == "row" and p.get("parent") in dbs else "", **f})
        if len(hits) >= 60:
            break
    return hits[:60]


# --- Markdown and CSV --------------------------------------------------------------------------------------------

def _md_inline(text: str) -> str:
    return _MENTION.sub(lambda m: "@" + m.group(1), text or "")


def _cell(v) -> str:
    s = "" if v is None else str(v)
    return "'" + s if _FORMULA.match(s) else s


def export_md(db: dict, pid) -> str:
    p = _page(db, pid)
    if p["kind"] == "database":
        return f"# {p.get('title') or 'Untitled'}\n\n" + _md_table(db, p)
    out, n = [f"# {p.get('title') or 'Untitled'}", ""], 0
    if p["kind"] == "row":
        dbp = _page(db, p["parent"], ("database",))
        for pr in dbp["props"]:
            d = _display(db, pr, p, p.get("values", {}).get(pr["id"]))
            if d:
                out.append(f"- **{pr['name']}:** {d}")
        out.append("")
    titles = {x["id"]: x.get("title") or "Untitled" for x in db["pages"]}
    for b in p.get("blocks", []):
        t, text = b["type"], _md_inline(b.get("text", ""))
        n = n + 1 if t == "number" else 0
        if t in ("h1", "h2", "h3"):
            out.append("#" * (int(t[1]) + 1) + " " + text)    # the title is the one "#"
        elif t == "bullet":
            out.append("- " + text)
        elif t == "number":
            out.append(f"{n}. " + text)
        elif t == "todo":
            out.append(("- [x] " if b.get("checked") else "- [ ] ") + text)
        elif t == "quote":
            out.append("\n".join("> " + x for x in text.split("\n")))
        elif t == "callout":
            out.append("> " + b.get("icon", "") + " " + text.replace("\n", "\n> "))
        elif t == "toggle":
            out.append(f"<details><summary>{text}</summary>\n\n{_md_inline(b.get('body', ''))}\n\n</details>")
        elif t == "code":
            out.append(f"```{b.get('lang', '')}\n{b.get('text', '')}\n```")
        elif t == "math":
            out.append(f"$$\n{b.get('text', '')}\n$$")
        elif t == "divider":
            out.append("---")
        elif t == "image":
            out.append(f"![{b.get('text', '')}]({b.get('url', '')})")
        elif t == "page":
            out.append(f"📄 {titles.get(b.get('ref'), 'Missing page')}")
        elif t == "db":
            ref = next((x for x in db["pages"] if x["id"] == b.get("ref") and x["kind"] == "database"), None)
            out.append(f"**{ref.get('title') or 'Untitled'}**\n\n" + _md_table(db, ref) if ref else "Missing database")
        else:
            out.append(text)
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def _md_table(db: dict, dbp: dict) -> str:
    res = run_view(db, dbp)
    view = next((v for v in dbp["views"] if v["id"] == res["view"]), {"hidden": [], "order": [p["id"] for p in dbp["props"]]})
    props = {p["id"]: p for p in dbp["props"]}
    cols = [props[k] for k in view.get("order", []) if k in props and k not in view.get("hidden", [])]
    rows = {r["id"]: r for r in _rows(db, dbp["id"])}
    esc = lambda s: str(s).replace("|", "\\|").replace("\n", " ")
    lines = ["| Name | " + " | ".join(esc(c["name"]) for c in cols) + " |", "|---" * (len(cols) + 1) + "|"]
    for rid in res["rows"]:
        r = rows[rid]
        lines.append("| " + esc(r.get("title") or "") + " | "
                     + " | ".join(esc(_display(db, c, r, r.get("values", {}).get(c["id"]))) for c in cols) + " |")
    return "\n".join(lines) + "\n"


def parse_md(text: str) -> tuple[str, list]:
    lines = _long(text, 400000).split("\n")
    blocks, title, i, para = [], "", 0, []

    def flush():
        if para:
            blocks.append({"type": "p", "text": "\n".join(para)})
            para.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            flush()
        elif s.startswith("```"):
            flush()
            lang, body = s[3:].strip(), []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                body.append(lines[i])
                i += 1
            blocks.append({"type": "code", "lang": lang, "text": "\n".join(body)})
        elif s == "$$":
            flush()
            body = []
            i += 1
            while i < len(lines) and lines[i].strip() != "$$":
                body.append(lines[i])
                i += 1
            blocks.append({"type": "math", "text": "\n".join(body)})
        elif re.match(r"^(-{3,}|\*{3,}|_{3,})$", s):
            flush()
            blocks.append({"type": "divider"})
        elif re.match(r"^#{1,6} ", s):
            flush()
            level = len(s) - len(s.lstrip("#"))
            text = s[level:].strip()
            if level == 1 and not title and not blocks:
                title = text
            else:
                blocks.append({"type": "h" + str(min(3, max(1, level - (1 if title else 0)))), "text": text})
        elif re.match(r"^[-*+] \[( |x|X)\] ", s):
            flush()
            blocks.append({"type": "todo", "checked": s[3] in "xX", "text": s[6:]})
        elif re.match(r"^[-*+] ", s):
            flush()
            blocks.append({"type": "bullet", "text": s[2:]})
        elif re.match(r"^\d+[.)] ", s):
            flush()
            blocks.append({"type": "number", "text": re.sub(r"^\d+[.)] ", "", s)})
        elif s.startswith(">"):
            flush()
            body = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                body.append(lines[i].strip()[1:].lstrip())
                i += 1
            i -= 1
            blocks.append({"type": "quote", "text": "\n".join(body)})
        elif re.match(r"^!\[[^\]]*\]\(https?://[^)\s]+\)$", s):
            flush()
            m = re.match(r"^!\[([^\]]*)\]\(([^)\s]+)\)$", s)
            blocks.append({"type": "image", "text": m.group(1), "url": m.group(2)})
        else:
            para.append(line.rstrip())
        i += 1
    flush()
    return title, blocks[:MAX_BLOCKS]


def import_md(db: dict, body: dict) -> dict:
    parent = _check_parent(db, body.get("parent"))
    title, blocks = parse_md(body.get("markdown"))
    # The file's own "# Title" wins over its file name, so an exported page comes back with the same title.
    p = _new_page(db, "doc", parent, _line(title, 200) or _line(body.get("title"), 200) or "Imported page")
    p["blocks"] = _blocks(blocks, db)
    return p


def export_csv(db: dict, dbid, view_id=None) -> str:
    dbp = _page(db, dbid, ("database",))
    res = run_view(db, dbp, view_id)
    view = next(v for v in dbp["views"] if v["id"] == res["view"]) if dbp["views"] else {"hidden": [], "order": []}
    props = {p["id"]: p for p in dbp["props"]}
    cols = [props[k] for k in view.get("order", []) if k in props and k not in view.get("hidden", [])]
    rows = {r["id"]: r for r in _rows(db, dbp["id"])}
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Name"] + [c["name"] for c in cols])
    for rid in res["rows"]:
        r = rows[rid]
        w.writerow([_cell(r.get("title"))] + [_cell(_display(db, c, r, r.get("values", {}).get(c["id"]))) for c in cols])
    return buf.getvalue()


def _guess(values: list) -> str:
    filled = [v.strip() for v in values if v.strip()]
    if not filled:
        return "text"
    if all(re.match(r"^-?[\d,]*\.?\d+$", v) for v in filled):
        return "number"
    if all(re.match(r"^\d{4}-\d{2}-\d{2}", v) for v in filled):
        return "date"
    if all(v.lower() in ("yes", "no", "true", "false", "y", "n", "0", "1", "x", "") for v in filled):
        return "checkbox"
    if all(_URL.match(v) for v in filled):
        return "url"
    distinct = {v.lower() for v in filled}
    if len(distinct) <= 12 and len(distinct) <= max(2, len(filled) // 2) and all(len(v) <= 40 for v in filled):
        return "select"
    return "text"


def import_csv(db: dict, body: dict) -> dict:
    parent = _check_parent(db, body.get("parent"))
    text = _long(body.get("csv"), 5_000_000).lstrip("\ufeff")
    rows = [r for r in csv.reader(io.StringIO(text))]
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows:
        raise WorkspaceError("The CSV is empty")
    head, data = rows[0][:MAX_PROPS + 1], rows[1:MAX_IMPORT_ROWS + 1]
    dbp = _new_page(db, "database", parent, _line(body.get("title"), 200) or "Imported table")
    cols = []
    used = {"name"}
    for i, h in enumerate(head[1:], start=1):
        name = _line(h, 60) or f"Column {i}"
        while name.lower() in used:
            name += " 2"
        used.add(name.lower())
        vals = [r[i] if i < len(r) else "" for r in data]
        t = _guess(vals)
        pr = {"id": _new_id("prop"), "name": name, "type": t}
        if t == "select":
            pr["options"] = _options(list(dict.fromkeys(v.strip() for v in vals if v.strip())), [])
        dbp["props"].append(pr)
        cols.append(pr)
    dbp["views"] = [_view_clean({"name": "Grid", "layout": "grid"}, dbp)]
    for r in data:
        row = _new_page(db, "row", dbp["id"], _line(r[0] if r else "", 200))
        for i, pr in enumerate(cols, start=1):
            cell = (r[i] if i < len(r) else "").strip()
            if not cell:
                continue
            if pr["type"] == "select":
                cell = next((o["id"] for o in pr["options"] if o["name"].lower() == cell.lower()), None)
            elif pr["type"] == "checkbox":
                cell = cell.lower() in ("yes", "true", "y", "1", "x")
            try:
                v = _value(db, pr, cell)
            except WorkspaceError:
                v = None
            if v not in (None, [], ""):
                row["values"][pr["id"]] = v
    return dbp


# --- templates ---------------------------------------------------------------------------------------------------

def _b(t, text="", **kw):
    return {"id": _new_id("blk"), "type": t, "text": text, **kw}


def _builtin() -> list:
    """Starter templates, made fresh each time they are listed (ids are remapped again when one is used)."""
    def database(title, icon, props, views, rows):
        dbp = {"id": _new_id("page"), "kind": "database", "title": title, "icon": icon, "blocks": [], "props": [], "views": []}
        for name, t, opts in props:
            pr = {"id": _new_id("prop"), "name": name, "type": t}
            if opts:
                pr["options"] = [{"id": _new_id("opt"), "name": o, "colour": c} for o, c in opts]
            dbp["props"].append(pr)
        byname = {p["name"]: p for p in dbp["props"]}
        for name, layout, group, dprop in views:
            dbp["views"].append(_view_clean({"name": name, "layout": layout, "group": byname[group]["id"] if group else "",
                                             "date": byname[dprop]["id"] if dprop else ""}, dbp))
        out = []
        for title_, vals in rows:
            values = {}
            for k, v in vals.items():
                pr = byname[k]
                if pr["type"] in ("select", "multi"):
                    ids = [o["id"] for o in pr["options"] if o["name"] in (v if isinstance(v, list) else [v])]
                    values[pr["id"]] = ids[0] if pr["type"] == "select" else ids
                else:
                    values[pr["id"]] = v
            out.append({"id": _new_id("page"), "kind": "row", "title": title_, "icon": "", "parent": dbp["id"],
                        "blocks": [], "values": values})
        return {"page": dbp, "rows": out, "children": []}

    status = [("To do", "grey"), ("Doing", "blue"), ("Done", "green")]
    today = date.today().isoformat()
    return [
        {"id": "tpl-meeting00", "name": "Meeting notes", "kind": "doc", "builtin": True, "snap": {"page": {
            "id": _new_id("page"), "kind": "doc", "title": "Meeting notes", "icon": "🗓️", "blocks": [
                _b("callout", "Date, time and who came", icon="📌"), _b("h2", "Agenda"), _b("bullet", ""),
                _b("h2", "Notes"), _b("p", ""), _b("h2", "Actions"), _b("todo", "", checked=False)]},
            "rows": [], "children": []}},
        {"id": "tpl-todolist", "name": "To-do list", "kind": "doc", "builtin": True, "snap": {"page": {
            "id": _new_id("page"), "kind": "doc", "title": "To-do", "icon": "✅", "blocks": [
                _b("h2", "Today"), _b("todo", "", checked=False), _b("h2", "This week"), _b("todo", "", checked=False),
                _b("h2", "Later"), _b("todo", "", checked=False)]}, "rows": [], "children": []}},
        {"id": "tpl-tracker0", "name": "Project tracker", "kind": "database", "builtin": True, "snap": database(
            "Project tracker", "📋",
            [("Status", "select", status), ("Owner", "text", None), ("Due", "date", None),
             ("Priority", "select", [("Low", "grey"), ("Medium", "yellow"), ("High", "red")]), ("Done", "checkbox", None)],
            [("Board", "board", "Status", None), ("Table", "grid", None, None), ("Calendar", "calendar", None, "Due")],
            [("Plan the work", {"Status": "Done", "Due": today, "Priority": "High", "Done": True}),
             ("Build the first part", {"Status": "Doing", "Due": today, "Priority": "Medium"}),
             ("Show it to the team", {"Status": "To do", "Priority": "Low"})])},
        {"id": "tpl-reading0", "name": "Reading list", "kind": "database", "builtin": True, "snap": database(
            "Reading list", "📚",
            [("Author", "text", None), ("Status", "select", [("Want to read", "grey"), ("Reading", "blue"), ("Read", "green")]),
             ("Rating", "number", None), ("Tags", "multi", [("Business", "purple"), ("Tech", "blue"), ("Story", "orange")]),
             ("Link", "url", None)],
            [("All books", "grid", None, None), ("By status", "board", "Status", None)], [])},
    ]


def _snap_of(db: dict, p: dict) -> dict:
    page = copy.deepcopy({k: v for k, v in p.items() if k not in ("parent", "order", "created", "edited", "trashed")})
    rows = [copy.deepcopy(r) for r in _rows(db, p["id"])][:200] if p["kind"] == "database" else []
    kids = [_snap_of(db, c) for c in _children(db, p["id"]) if not c.get("trashed")][:50] if p["kind"] == "doc" else []
    return {"page": page, "rows": rows, "children": kids}


def _ids_in(snap: dict, out: set) -> set:
    for p in [snap["page"]] + snap.get("rows", []):
        out.add(p["id"])
        out.update(b["id"] for b in p.get("blocks", []))
        for pr in p.get("props", []):
            out.add(pr["id"])
            out.update(o["id"] for o in pr.get("options", []))
        out.update(v["id"] for v in p.get("views", []))
    for c in snap.get("children", []):
        _ids_in(c, out)
    return out


def _instantiate(db: dict, tpl_id, parent: str, title: str) -> dict:
    tpl = next((t for t in _builtin() + db["templates"] if t["id"] == tpl_id), None)
    if not tpl:
        raise WorkspaceError("No such template")
    own = _ids_in(tpl["snap"], set())
    fresh = {}
    raw = _ANY_ID.sub(lambda m: fresh.setdefault(m.group(0), _new_id(m.group(1))) if m.group(0) in own else m.group(0),
                      json.dumps(tpl["snap"], ensure_ascii=False))
    snap = json.loads(raw)
    top = _add_snap(db, snap, parent)
    if title:
        top["title"] = title
    return top


def _add_snap(db: dict, snap: dict, parent: str) -> dict:
    if sum(1 for p in db["pages"] if not p.get("trashed")) + 1 + len(snap.get("rows", [])) > MAX_PAGES:
        raise WorkspaceError(f"The workspace holds at most {MAX_PAGES} pages and rows")
    now = _now()
    p = {**snap["page"], "parent": parent, "order": 0, "created": now, "edited": now, "trashed": 0}
    db["pages"].append(p)
    _place(db, p, parent, None)
    for i, r in enumerate(snap.get("rows", [])):
        db["pages"].append({**r, "parent": p["id"], "order": i, "created": now, "edited": now, "trashed": 0})
    for c in snap.get("children", []):
        _add_snap(db, c, p["id"])
    return p


def template_save(db: dict, body: dict) -> dict:
    p = _page(db, body.get("id"), ("doc", "database"))
    if len(db["templates"]) >= MAX_TEMPLATES:
        raise WorkspaceError(f"At most {MAX_TEMPLATES} templates")
    t = {"id": _new_id("tpl"), "name": _line(body.get("name"), 80) or p.get("title") or "Template", "kind": p["kind"],
         "builtin": False, "snap": _snap_of(db, p)}
    db["templates"].append(t)
    return t


# --- the model ---------------------------------------------------------------------------------------------------

def _page_text(db: dict, p: dict, mark: str = "") -> str:
    lines = [f"Title: {p.get('title') or 'Untitled'}"]
    for b in p.get("blocks", []):
        t = _md_inline(_block_text(b))
        if t:
            lines.append((">>> " if b["id"] == mark else "") + t)
    return "\n".join(lines)[:24000]


def ai(body: dict, llm) -> dict:
    if not llm:
        raise WorkspaceError("No model on this server")
    action = body.get("action")
    if action not in AI_ACTIONS:
        raise WorkspaceError("Pick what the model should do")
    language = _line(body.get("language"), 40) or "English"
    with _lock:
        db = _read()
        p = _page(db, body.get("id"), ("doc", "row"))
        block = next((b for b in p.get("blocks", []) if b["id"] == body.get("block")), None)
        if action != "summarise" and (not block or not _block_text(block).strip()):
            raise WorkspaceError("Pick a block with words in it")
        context = _page_text(db, p, block["id"] if block else "")
    system = ("You write inside a page of the user's workspace. " + AI_ACTIONS[action].format(language=language)
              + " The marked block starts with >>>. Use plain text; **bold** and *italic* are fine.")
    reply = str(llm(system, context) or "").strip()
    reply = re.sub(r"^>>>\s*", "", reply)[:6000]
    if not reply:
        raise WorkspaceError("The model gave no answer")
    with _lock:
        db = _read()
        p = _page(db, body.get("id"), ("doc", "row"))
        _snapshot(db, p, force=True)
        idx = next((i for i, b in enumerate(p["blocks"]) if b["id"] == body.get("block")), None)
        if action in ADDS_BELOW or idx is None:
            new = {"id": _new_id("blk"), "type": "p", "text": reply}
            p["blocks"].insert(len(p["blocks"]) if idx is None else idx + 1, new)
        else:
            p["blocks"][idx]["text"] = reply
        _touch(p)
        _write(db)
        return p


def ai_fill(body: dict, llm) -> int:
    if not llm:
        raise WorkspaceError("No model on this server")
    instruction = _long(body.get("instruction"), 1000).strip()
    if not instruction:
        raise WorkspaceError("Say what to fill the column with")
    with _lock:
        db = _read()
        dbp = _page(db, body.get("db"), ("database",))
        pr = _prop(dbp, body.get("prop"))
        if pr["type"] not in ("text", "number", "select", "multi", "url"):
            raise WorkspaceError("The model fills text, number, select and link columns")
        todo = [r for r in _rows(db, dbp["id"]) if r.get("values", {}).get(pr["id"]) in (None, "", [])][:AI_FILL_ROWS]
        jobs = [(r["id"], "\n".join([f"Name: {r.get('title') or 'Untitled'}"] + [
            f"{x['name']}: {_display(db, x, r, r.get('values', {}).get(x['id']))}" for x in dbp["props"]
            if x["id"] != pr["id"] and _display(db, x, r, r.get("values", {}).get(x["id"]))])) for r in todo]
        opts = ", ".join(o["name"] for o in pr.get("options", []))
    system = (f"You fill the column \"{pr['name']}\" of one row of a table. {instruction} "
              + ("Reply with a number only." if pr["type"] == "number"
                 else f"Reply with one of: {opts}." if pr["type"] == "select"
                 else f"Reply with some of these, separated by semicolons: {opts}." if pr["type"] == "multi"
                 else "Reply with a link only." if pr["type"] == "url" else "Reply with the value only, short."))
    answers = {}
    for rid, text in jobs:
        try:
            answers[rid] = str(llm(system, text) or "").strip()
        except Exception:                      # one row failing keeps the rest
            continue
    filled = 0
    with _lock:
        db = _read()
        dbp = _page(db, body.get("db"), ("database",))
        pr = _prop(dbp, body.get("prop"))
        for rid, ans in answers.items():
            row = next((r for r in db["pages"] if r["id"] == rid and not r.get("trashed")), None)
            if not row or row.get("values", {}).get(pr["id"]) not in (None, "", []):
                continue
            v = ans
            if pr["type"] in ("select", "multi"):           # only the options the column already has
                names = {o["name"].lower(): o["id"] for o in pr.get("options", [])}
                ids = [names[n.strip().lower()] for n in re.split(r"[;,\n]", ans) if n.strip().lower() in names]
                v = (ids[0] if ids else None) if pr["type"] == "select" else ids
            try:
                v = _value(db, pr, v)
            except WorkspaceError:
                v = None
            if v not in (None, "", []):
                row.setdefault("values", {})[pr["id"]] = v
                _touch(row)
                filled += 1
        _write(db)
    return filled


# --- what the card reads -----------------------------------------------------------------------------------------

def _summary(p: dict) -> dict:
    return {"id": p["id"], "kind": p["kind"], "title": p.get("title", ""), "icon": p.get("icon", ""),
            "parent": p.get("parent", ""), "order": p.get("order", 0), "edited": p.get("edited", 0)}


def state() -> dict:
    db = _read()
    live = [p for p in db["pages"] if p["kind"] in KINDS and not p.get("trashed")]
    trash = [p for p in db["pages"] if p.get("trashed") and not next(
        (x for x in db["pages"] if x["id"] == p.get("parent") and x.get("trashed") == p["trashed"]), None)]
    return {"pages": [_summary(p) for p in sorted(live, key=lambda p: (p.get("parent", ""), p.get("order", 0)))],
            "trash": [{**_summary(p), "trashed": p["trashed"]} for p in sorted(trash, key=lambda p: -p["trashed"])],
            "templates": [{"id": t["id"], "name": t["name"], "kind": t["kind"], "builtin": t.get("builtin", False)}
                          for t in _builtin() + db["templates"]],
            "rows": sum(1 for p in db["pages"] if p["kind"] == "row" and not p.get("trashed"))}


def page(pid, view=None) -> dict:
    db = _read()
    p = _page(db, pid)
    out = {"page": copy.deepcopy(p), "path": [], "children": [_summary(c) for c in _children(db, p["id"]) if not c.get("trashed")],
           "backlinks": backlinks(db, p["id"]),
           "comments": sorted((c for c in db["comments"] if c["page"] == p["id"]), key=lambda c: c["at"]),
           "history": [{"at": h["at"], "title": h["title"]} for h in reversed(db["history"].get(p["id"], []))]}
    cur = p
    while cur.get("parent"):
        cur = next((x for x in db["pages"] if x["id"] == cur["parent"]), None)
        if not cur:
            break
        out["path"].insert(0, {"id": cur["id"], "title": cur.get("title") or "Untitled", "kind": cur["kind"]})
    titles, inline = {}, {}
    for ref in _refs(p):
        hit = next((x for x in db["pages"] if x["id"] == ref and not x.get("trashed")), None)
        titles[ref] = {"title": hit.get("title") or "Untitled", "kind": hit["kind"], "icon": hit.get("icon", "")} if hit else None
        if hit and hit["kind"] == "database" and any(b.get("ref") == ref and b["type"] == "db" for b in p.get("blocks", [])):
            res = run_view(db, hit)
            rows = {r["id"]: r for r in _rows(db, hit["id"])}
            inline[ref] = {"title": hit.get("title", ""), "props": hit["props"], "views": hit["views"], "result": res,
                           "rows": [_row_out(rows[i]) for i in res["rows"][:20]], "total": len(res["rows"])}
    if p["kind"] == "database":
        out["rows"] = [_row_out(r) for r in _rows(db, p["id"])]
        out["result"] = run_view(db, p, view)
        for pr in p["props"]:
            if pr["type"] == "relation" and pr.get("relation"):
                target = next((x for x in db["pages"] if x["id"] == pr["relation"] and not x.get("trashed")), None)
                out.setdefault("related", {})[pr["relation"]] = {
                    "title": (target or {}).get("title", "Deleted database"),
                    "rows": [{"id": r["id"], "title": r.get("title") or "Untitled"} for r in _rows(db, pr["relation"])][:500]}
    if p["kind"] == "row":
        dbp = _page(db, p["parent"], ("database",), live=False)
        out["db"] = {"id": dbp["id"], "title": dbp.get("title", ""), "props": dbp["props"]}
        for pr in dbp["props"]:
            if pr["type"] == "relation" and pr.get("relation"):
                out.setdefault("related", {})[pr["relation"]] = {
                    "rows": [{"id": r["id"], "title": r.get("title") or "Untitled"} for r in _rows(db, pr["relation"])][:500]}
    out["titles"], out["inline"] = titles, inline
    return out


def _row_out(r: dict) -> dict:
    return {"id": r["id"], "title": r.get("title", ""), "icon": r.get("icon", ""), "values": r.get("values", {}),
            "created": r.get("created", 0), "edited": r.get("edited", 0), "body": bool(r.get("blocks"))}


def handle(body, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    try:
        if op == "state":
            return {**state(), "ai": bool(llm)}, 200
        if op == "page":
            return page(body.get("id"), body.get("view")), 200
        if op == "search":
            return {"hits": search(_read(), body.get("q"))}, 200
        if op == "export_md":
            return {"markdown": export_md(_read(), body.get("id"))}, 200
        if op == "export_csv":
            return {"csv": export_csv(_read(), body.get("db"), body.get("view"))}, 200
        if op == "ai":
            p = ai(body, llm)
            return {"ok": True, "open": page(p["id"], body.get("view")), "state": state()}, 200
        if op == "ai_fill":
            n = ai_fill(body, llm)
            return {"ok": True, "filled": n, "open": page(body.get("db"), body.get("view")), "state": state()}, 200
        with _lock:
            db = _read()
            extra, opened = {}, None
            if op == "page_new":
                p = page_new(db, body)
                extra["id"], opened = p["id"], p["id"]
            elif op == "page_save":
                opened = page_save(db, body)["id"]
            elif op == "page_move":
                page_move(db, body)
            elif op == "page_trash":
                page_trash(db, body.get("id"))
            elif op == "page_restore":
                extra["id"] = page_restore(db, body.get("id"))["id"]
            elif op == "page_purge":
                page_purge(db, body.get("id"))
            elif op == "history_restore":
                opened = history_restore(db, body)["id"]
            elif op == "prop_save":
                extra["prop"] = prop_save(db, body)
                opened = body.get("db")
            elif op == "prop_delete":
                prop_delete(db, body)
                opened = body.get("db")
            elif op == "view_save":
                extra["view"] = view_save(db, body)
                opened = body.get("db")
            elif op == "view_delete":
                view_delete(db, body)
                opened = body.get("db")
            elif op == "row_new":
                extra["id"] = row_new(db, body)["id"]
                opened = body.get("db")
            elif op == "row_save":
                row = row_save(db, body)
                opened = body.get("open") or row["id"]
            elif op == "row_move":
                opened = row_move(db, body)["parent"]
            elif op == "comment_add":
                opened = comment_add(db, body)["page"]
            elif op == "comment_delete":
                c = next((x for x in db["comments"] if x["id"] == body.get("id")), None)
                if not c:
                    raise WorkspaceError("No such comment")
                db["comments"].remove(c)
                opened = c["page"]
            elif op == "react":
                opened = react(db, body)["page"]
            elif op == "import_md":
                extra["id"] = import_md(db, body)["id"]
            elif op == "import_csv":
                extra["id"] = import_csv(db, body)["id"]
            elif op == "template_save":
                extra["template"] = {k: v for k, v in template_save(db, body).items() if k != "snap"}
            elif op == "template_delete":
                if not any(t["id"] == body.get("id") for t in db["templates"]):
                    raise WorkspaceError("No such template")
                db["templates"] = [t for t in db["templates"] if t["id"] != body.get("id")]
            else:
                return {"error": "Unknown op"}, 400
            _write(db)
        out = {"ok": True, **extra, "state": state()}
        if opened:                                        # the page again, on the view just saved or the one in use
            vid = body.get("view") if isinstance(body.get("view"), str) else (extra.get("view") or {}).get("id")
            out["open"] = page(opened, vid)
        return out, 200
    except WorkspaceError as e:
        return {"error": str(e)}, 400
