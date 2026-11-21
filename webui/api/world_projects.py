"""Projects from the World (OpenProject · assimilated): the planning layer, written fresh as our own code.

POST /api/world/projects {op: ...}

OpenProject is GPL-3.0, so none of its code is here: this follows the idea of its planning features (NOTICE.md).
Work packages live here, separate from the agents' kanban (webui/api/kanban_bridge.py), which is the agents' own
task queue and has no dates, durations or dependencies.

* state: everything, plus what's worked out from it: each package's finish date, the critical path, the roadmap
  (versions with progress), each sprint's burndown and each project's hours against its budget.
* project_save {project}, project_delete {id}: projects and sub-projects, with working days, an hour budget and an
  hourly rate.
* package_save {package}, package_delete {id}: work packages (task, feature, bug, milestone) with status, priority,
  assignee, start, duration in working days, estimate in hours, version, sprint, parent.
* link {from, to, lag?}, unlink {from, to}: finish-to-start dependencies; a link that would make a loop is refused.
* schedule {project}: moves every package that starts before its predecessors finish to the first working day it can
  start, in dependency order, and says what moved. Nothing is moved earlier, and a package marked manual keeps its
  dates. It also runs by itself after every package_save and link (automatic scheduling), and says what moved.
* Working days are a project's weekdays less its days off (holidays, one date each).
* version_save / version_delete, sprint_save / sprint_delete.
* time_log {package, date, hours, note?}, time_delete {id}.
* export {project?}: the work packages as CSV, with formula-looking cells made safe for spreadsheets.

State is kept in <STATE_DIR>/assimilis-projects.json (ASSIMILIS_PROJECTS_DIR overrides the folder).
"""

from __future__ import annotations

import contextvars
import csv
import heapq
import io
import json
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Iterator

MAX_PROJECTS = 200
MAX_PACKAGES = 5000
MAX_TIMES = 20000
MAX_VERSIONS = 500
MAX_SPRINTS = 500
MAX_DAYS_OFF = 400
TYPES = ("task", "feature", "bug", "milestone")
STATUSES = ("new", "in_progress", "on_hold", "done", "rejected")
CLOSED = ("done", "rejected")
PRIORITIES = ("low", "normal", "high", "immediate")
WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")

_lock = threading.Lock()
_ROOT = contextvars.ContextVar("world_projects_root", default=None)


class ProjectError(ValueError):
    pass


# --- storage -----------------------------------------------------------------------------------------------------

@contextmanager
def at_root(path: str | Path) -> Iterator[None]:
    """Scope projects state to an isolated tenant directory."""
    token = _ROOT.set(Path(path))
    try:
        yield
    finally:
        _ROOT.reset(token)


def _file() -> Path:
    ctx = _ROOT.get()
    if ctx is not None:
        return Path(ctx) / "assimilis-projects.json"
    override = os.environ.get("ASSIMILIS_PROJECTS_DIR")
    if override:
        return Path(override) / "assimilis-projects.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-projects.json"


def _empty() -> dict:
    return {"projects": [], "packages": [], "versions": [], "sprints": [], "times": []}


def _read() -> dict:
    try:
        data = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return _empty()
    out = _empty()
    if isinstance(data, dict):
        for k in out:
            out[k] = [x for x in data.get(k, []) if isinstance(x, dict) and x.get("id")]
    return out


def _write(db: dict) -> None:
    f = _file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _new_id(prefix: str) -> str:
    return prefix + "-" + uuid.uuid4().hex[:10]


# --- cleaning ----------------------------------------------------------------------------------------------------

def _text(raw, most: int, what: str = "", need: bool = False) -> str:
    s = " ".join(str(raw or "").split())[:most]
    if need and not s:
        raise ProjectError(f"Give {what}")
    return s


def _long(raw, most: int = 8000) -> str:
    return str(raw or "").replace("\r\n", "\n").strip()[:most]


def _day(raw, what: str, need: bool = False):
    if raw in (None, ""):
        if need:
            raise ProjectError(f"Give {what}")
        return None
    try:
        return date.fromisoformat(str(raw)[:10]).isoformat()
    except ValueError:
        raise ProjectError(f"{what[0].upper() + what[1:]} must be a date like 2026-11-17")


def _num(raw, lo: float, hi: float, what: str, default=None):
    if raw in (None, ""):
        return default
    try:
        n = float(raw)
    except (TypeError, ValueError):
        raise ProjectError(f"{what[0].upper() + what[1:]} must be a number")
    if not lo <= n <= hi:
        raise ProjectError(f"{what[0].upper() + what[1:]} must be from {lo:g} to {hi:g}")
    return round(n, 2)


def _choice(raw, options, default):
    return raw if raw in options else default


def _find(items: list, item_id, what: str) -> dict:
    for x in items:
        if x["id"] == item_id:
            return x
    raise ProjectError(f"That {what} isn't here any more")


# --- working days ------------------------------------------------------------------------------------------------

class Cal:
    """A project's working days: the weekdays it works, less its days off (holidays)."""

    def __init__(self, weekdays, off=()):
        self.weekdays = set(weekdays) or {0, 1, 2, 3, 4}
        self.off = {d for d in off if d.weekday() in self.weekdays}

    def works(self, d: date) -> bool:
        return d.weekday() in self.weekdays and d not in self.off


def _cal(work) -> Cal:
    return work if isinstance(work, Cal) else Cal(work)


def _workdays(project: dict | None) -> Cal:
    days = (project or {}).get("working_days") or ["mon", "tue", "wed", "thu", "fri"]
    off = []
    for raw in (project or {}).get("days_off") or []:
        try:
            off.append(date.fromisoformat(raw))
        except (TypeError, ValueError):
            pass
    return Cal({WEEKDAYS.index(d) for d in days if d in WEEKDAYS}, off)


def next_workday(d: date, work, include: bool = True) -> date:
    cal = _cal(work)
    if not include:
        d += timedelta(days=1)
    for _ in range(7 * (MAX_DAYS_OFF + 2)):          # every day off is on a working weekday, so this always ends
        if cal.works(d):
            return d
        d += timedelta(days=1)
    return d


def add_workdays(d: date, n: int, work) -> date:
    """The working day n working days after d (d itself moved onto a working day first)."""
    cal = _cal(work)
    d = next_workday(d, cal)
    for _ in range(max(0, n)):
        d = next_workday(d, cal, include=False)
    return d


def count_workdays(a: date, b: date, work) -> int:
    """Working days in [a, b)."""
    cal = _cal(work)
    days = (b - a).days
    if days <= 0:
        return 0
    full, rest = divmod(days, 7)
    wd = a.weekday()
    n = full * len(cal.weekdays) + sum(1 for i in range(rest) if (wd + i) % 7 in cal.weekdays)
    return n - sum(1 for h in cal.off if a <= h < b)


def finish_of(pkg: dict, work):
    if not pkg.get("start"):
        return None
    start = date.fromisoformat(pkg["start"])
    if pkg.get("type") == "milestone":
        return next_workday(start, work)
    return add_workdays(start, max(1, int(pkg.get("duration") or 1)) - 1, work)


# --- dependencies, scheduling and the critical path --------------------------------------------------------------

def _order(packages: list) -> list:
    """Packages in dependency order (Kahn's algorithm, earliest start first among the ready ones).

    link() keeps links loop-free; a loop in a hand-edited file is broken at its earliest package instead of hanging.
    """
    by = {p["id"]: p for p in packages}
    key = lambda p: (p.get("start") or "9999", p["id"])
    need = {i: 0 for i in by}
    succ = {i: [] for i in by}
    for p in packages:
        for l in p.get("predecessors", []):
            if l.get("id") in by and l["id"] != p["id"]:
                need[p["id"]] += 1
                succ[l["id"]].append(p["id"])
    ready = [(key(by[i]), i) for i, n in need.items() if n == 0]
    heapq.heapify(ready)
    out, done = [], set()
    while len(out) < len(by):
        if not ready:
            i = min((i for i in by if i not in done), key=lambda i: key(by[i]))
            need[i] = 0
            ready.append((key(by[i]), i))
        _, i = heapq.heappop(ready)
        if i in done:
            continue
        done.add(i)
        out.append(by[i])
        for j in succ[i]:
            need[j] -= 1
            if need[j] == 0 and j not in done:
                heapq.heappush(ready, (key(by[j]), j))
    return out


def _would_loop(packages: list, src: str, dst: str) -> bool:
    """Would src -> dst (dst follows src) close a loop? True if src already follows dst."""
    by = {p["id"]: p for p in packages}
    stack, seen = [src], set()
    while stack:
        cur = stack.pop()
        if cur == dst:
            return True
        if cur in seen:
            continue
        seen.add(cur)
        stack.extend(l["id"] for l in by.get(cur, {}).get("predecessors", []))
    return False


def schedule(db: dict, project_id: str) -> list:
    proj = _find(db["projects"], project_id, "project")
    work = _workdays(proj)
    pkgs = [p for p in db["packages"] if p["project"] == project_id]
    by = {p["id"]: p for p in pkgs}
    moved = []
    for p in _order(pkgs):
        earliest = None
        for link in p.get("predecessors", []):
            q = by.get(link["id"])
            f = finish_of(q, work) if q else None
            if f is None:
                continue
            after = add_workdays(next_workday(f, work, include=q.get("type") == "milestone"), int(link.get("lag") or 0), work)
            earliest = after if earliest is None or after > earliest else earliest
        if earliest is None or p.get("manual"):
            continue
        if not p.get("start") or date.fromisoformat(p["start"]) < earliest:
            moved.append({"id": p["id"], "title": p["title"], "from": p.get("start"), "to": earliest.isoformat()})
            p["start"] = earliest.isoformat()
    return moved


def critical_path(db: dict, project_id: str) -> dict:
    """Critical path by the critical path method, in working days. Only dated packages take part."""
    proj = next((x for x in db["projects"] if x["id"] == project_id), None)
    work = _workdays(proj)
    pkgs = [p for p in db["packages"] if p["project"] == project_id and p.get("start") and p.get("status") != "rejected"]
    if not pkgs:
        return {"ids": [], "length": 0, "slack": {}}
    origin = min(date.fromisoformat(p["start"]) for p in pkgs)

    def index(d: date) -> int:                      # working days from the origin up to (not counting) d
        return count_workdays(origin, d, work)

    dur = {p["id"]: (0 if p.get("type") == "milestone" else max(1, int(p.get("duration") or 1))) for p in pkgs}
    by = {p["id"]: p for p in pkgs}
    order = _order(pkgs)
    es, ef = {}, {}
    for p in order:
        s = index(date.fromisoformat(p["start"]))
        for link in p.get("predecessors", []):
            if link["id"] in ef:
                s = max(s, ef[link["id"]] + int(link.get("lag") or 0))
        es[p["id"]], ef[p["id"]] = s, s + dur[p["id"]]
    end = max(ef.values())
    succ = {p["id"]: [] for p in pkgs}
    for p in pkgs:
        for link in p.get("predecessors", []):
            if link["id"] in succ:
                succ[link["id"]].append((p["id"], int(link.get("lag") or 0)))
    lf, ls = {}, {}
    for p in reversed(order):
        f = min([ls[s] - lag for s, lag in succ[p["id"]] if s in ls] or [end])
        lf[p["id"]], ls[p["id"]] = f, f - dur[p["id"]]
    slack = {i: ls[i] - es[i] for i in by}
    return {"ids": [i for i in (p["id"] for p in order) if slack[i] == 0], "length": end, "slack": slack}


# --- what's worked out for the page ------------------------------------------------------------------------------

def _logged(db: dict) -> dict:
    out = {}
    for t in db["times"]:
        out[t["package"]] = round(out.get(t["package"], 0) + float(t.get("hours") or 0), 2)
    return out


def burndown(db: dict, sprint: dict) -> list:
    """Remaining estimated hours at the end of each sprint day, with the ideal straight line."""
    pkgs = [p for p in db["packages"] if p.get("sprint") == sprint["id"] and p.get("status") != "rejected"]
    total = sum(float(p.get("estimate") or 0) for p in pkgs)
    start, end = date.fromisoformat(sprint["start"]), date.fromisoformat(sprint["end"])
    days = max(0, (end - start).days)
    out = []
    for i in range(days + 1):
        d = start + timedelta(days=i)
        left = sum(float(p.get("estimate") or 0) for p in pkgs
                   if not (p.get("status") == "done" and p.get("done_on") and p["done_on"] <= d.isoformat()))
        out.append({"day": d.isoformat(), "remaining": round(left, 2),
                    "ideal": round(total * (1 - i / days), 2) if days else 0.0})
    return out


def derived(db: dict) -> dict:
    logged = _logged(db)
    finish, critical, budgets = {}, {}, {}
    for proj in db["projects"]:
        work = _workdays(proj)
        for p in db["packages"]:
            if p["project"] == proj["id"]:
                f = finish_of(p, work)
                finish[p["id"]] = f.isoformat() if f else None
        critical[proj["id"]] = critical_path(db, proj["id"])
        hours = sum(logged.get(p["id"], 0) for p in db["packages"] if p["project"] == proj["id"])
        estimate = sum(float(p.get("estimate") or 0) for p in db["packages"] if p["project"] == proj["id"])
        rate = proj.get("rate")
        budgets[proj["id"]] = {"logged": round(hours, 2), "estimate": round(estimate, 2), "budget": proj.get("budget"),
                               "cost": round(hours * rate, 2) if rate else None,
                               "used": round(100 * hours / proj["budget"]) if proj.get("budget") else None}
    today = date.today().isoformat()
    portfolio = {}
    for proj in db["projects"]:
        pkgs = [p for p in db["packages"] if p["project"] == proj["id"] and p.get("status") != "rejected"]
        closed = sum(1 for p in pkgs if p.get("status") == "done")
        open_ = [p for p in pkgs if p.get("status") != "done"]
        miles = sorted((p for p in open_ if p.get("type") == "milestone" and p.get("start")), key=lambda p: p["start"])
        ends = [finish[p["id"]] for p in pkgs if finish.get(p["id"])]
        portfolio[proj["id"]] = {"packages": len(pkgs), "closed": closed, "progress": round(100 * closed / len(pkgs)) if pkgs else 0,
                                 "late": sum(1 for p in open_ if finish.get(p["id"]) and finish[p["id"]] < today),
                                 "next_milestone": {"title": miles[0]["title"], "date": miles[0]["start"]} if miles else None,
                                 "start": min((p["start"] for p in pkgs if p.get("start")), default=None),
                                 "finish": max(ends, default=None)}
    roadmap = []
    for v in db["versions"]:
        pkgs = [p for p in db["packages"] if p.get("version") == v["id"]]
        closed = sum(1 for p in pkgs if p.get("status") in CLOSED)
        roadmap.append({"id": v["id"], "packages": len(pkgs), "closed": closed,
                        "progress": round(100 * closed / len(pkgs)) if pkgs else 0})
    return {"finish": finish, "logged": logged, "critical": critical, "budgets": budgets, "roadmap": roadmap, "portfolio": portfolio,
            "burndown": {s["id"]: burndown(db, s) for s in db["sprints"]}}


def state() -> dict:
    db = _read()
    return {**db, "derived": derived(db), "types": TYPES, "statuses": STATUSES, "priorities": PRIORITIES}


# --- changes -----------------------------------------------------------------------------------------------------

def project_save(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    pid = raw.get("id")
    proj = _find(db["projects"], pid, "project") if pid else None
    if not proj:
        if len(db["projects"]) >= MAX_PROJECTS:
            raise ProjectError(f"{MAX_PROJECTS} projects at most")
        proj = {"id": _new_id("prj"), "created": int(time.time())}
        db["projects"].append(proj)
    parent = raw.get("parent") or None
    if parent:
        _find(db["projects"], parent, "parent project")
        cur = parent
        while cur:                                   # a project can't sit under itself
            if cur == proj["id"]:
                raise ProjectError("A project can't sit under itself")
            cur = next((x.get("parent") for x in db["projects"] if x["id"] == cur), None)
    days = [d for d in (raw.get("working_days") or ["mon", "tue", "wed", "thu", "fri"]) if d in WEEKDAYS]
    off = raw.get("days_off") or []
    if isinstance(off, str):
        off = off.replace(",", "\n").split("\n")
    off = sorted({_day(x.strip(), "each day off") for x in off if isinstance(x, str) and x.strip()})
    if len(off) > MAX_DAYS_OFF:
        raise ProjectError(f"{MAX_DAYS_OFF} days off at most")
    proj.update({
        "name": _text(raw.get("name"), 120, "the project a name", need=True),
        "parent": parent,
        "description": _long(raw.get("description"), 4000),
        "working_days": [d for d in WEEKDAYS if d in days] or ["mon", "tue", "wed", "thu", "fri"],
        "days_off": off,
        "budget": _num(raw.get("budget"), 0, 1e7, "the hour budget"),
        "rate": _num(raw.get("rate"), 0, 1e6, "the hourly rate"),
        "currency": _text(raw.get("currency"), 8) or None,
    })
    return proj


def project_delete(db: dict, pid) -> None:
    proj = _find(db["projects"], pid, "project")
    if any(x.get("parent") == proj["id"] for x in db["projects"]):
        raise ProjectError("Move or delete its sub-projects first")
    gone = {p["id"] for p in db["packages"] if p["project"] == proj["id"]}
    db["projects"] = [x for x in db["projects"] if x["id"] != proj["id"]]
    db["packages"] = [p for p in db["packages"] if p["id"] not in gone]
    db["times"] = [t for t in db["times"] if t["package"] not in gone]
    db["versions"] = [v for v in db["versions"] if v["project"] != proj["id"]]
    db["sprints"] = [s for s in db["sprints"] if s["project"] != proj["id"]]


def package_save(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    pkg = _find(db["packages"], raw.get("id"), "work package") if raw.get("id") else None
    if pkg:
        if raw.get("project") and raw["project"] != pkg["project"]:
            raise ProjectError("A work package stays in its project")
        raw = {**pkg, **raw}                         # a change names only what changes (the board sends the status)
    project = _find(db["projects"], raw.get("project"), "project")
    if not pkg:
        if len(db["packages"]) >= MAX_PACKAGES:
            raise ProjectError(f"{MAX_PACKAGES} work packages at most")
        pkg = {"id": _new_id("wp"), "created": int(time.time()), "predecessors": []}
        db["packages"].append(pkg)
    kind = _choice(raw.get("type"), TYPES, "task")
    status = _choice(raw.get("status"), STATUSES, "new")
    parent = raw.get("parent") or None
    if parent:
        _find([p for p in db["packages"] if p.get("project") == project["id"]], parent, "parent work package")
        cur = parent
        while cur:
            if cur == pkg["id"]:
                raise ProjectError("A work package can't sit under itself")
            cur = next((x.get("parent") for x in db["packages"] if x["id"] == cur), None)
    for key, items in (("version", db["versions"]), ("sprint", db["sprints"])):
        if raw.get(key):
            _find([x for x in items if x["project"] == project["id"]], raw[key], key)
    done_on = pkg.get("done_on")
    if status == "done" and pkg.get("status") != "done":
        done_on = _day(raw.get("done_on"), "the done date") or date.today().isoformat()
    elif status != "done":
        done_on = None
    start_day = _day(raw.get("start"), "the start date")
    due_day = _day(raw.get("due"), "the due date") if raw.get("due") else None
    if not start_day and due_day and raw.get("duration") is None:
        start_day = due_day
    if kind == "milestone":
        dur = 0
    elif raw.get("duration") is not None:
        dur = int(_num(raw.get("duration"), 1, 1000, "the duration in working days", 1))
    elif start_day and due_day:
        if due_day < start_day:
            raise ProjectError("The due date must be on or after the start date")
        # Count working days inclusive between start_day and due_day
        cur_d = date.fromisoformat(start_day)
        end_d = date.fromisoformat(due_day)
        wd_set = set(project.get("working_days") or ["mon", "tue", "wed", "thu", "fri"])
        off_set = set(project.get("days_off") or [])
        w_days = 0
        while cur_d <= end_d:
            if WEEKDAYS[cur_d.weekday()] in wd_set and cur_d.isoformat() not in off_set:
                w_days += 1
            cur_d += timedelta(days=1)
        dur = max(1, min(1000, w_days))
    else:
        dur = 1

    pkg.update({
        "project": project["id"],
        "title": _text(raw.get("title"), 200, "the work package a title", need=True),
        "type": kind,
        "status": status,
        "priority": _choice(raw.get("priority"), PRIORITIES, "normal"),
        "assignee": _text(raw.get("assignee"), 80) or None,
        "start": start_day,
        "due": due_day,
        "duration": dur,
        "estimate": _num(raw.get("estimate"), 0, 10000, "the estimate in hours"),
        "version": raw.get("version") or None,
        "sprint": raw.get("sprint") or None,
        "parent": parent,
        "manual": bool(raw.get("manual")),
        "description": _long(raw.get("description")),
        "done_on": done_on,
        "updated": int(time.time()),
    })
    return pkg


def package_delete(db: dict, pid) -> None:
    pkg = _find(db["packages"], pid, "work package")
    db["packages"] = [p for p in db["packages"] if p["id"] != pkg["id"]]
    for p in db["packages"]:
        p["predecessors"] = [l for l in p.get("predecessors", []) if l["id"] != pkg["id"]]
        if p.get("parent") == pkg["id"]:
            p["parent"] = None
    db["times"] = [t for t in db["times"] if t["package"] != pkg["id"]]


def link(db: dict, src, dst, lag=0) -> dict:
    a = _find(db["packages"], src, "work package")
    b = _find(db["packages"], dst, "work package")
    if a["id"] == b["id"]:
        raise ProjectError("A work package can't follow itself")
    if a["project"] != b["project"]:
        raise ProjectError("Both work packages must be in one project")
    if _would_loop(db["packages"], a["id"], b["id"]):
        raise ProjectError("That would make a loop: the first one already follows the second")
    lag = int(_num(lag, 0, 365, "the lag in working days", 0))
    b["predecessors"] = [l for l in b.get("predecessors", []) if l["id"] != a["id"]] + [{"id": a["id"], "lag": lag}]
    return b


def unlink(db: dict, src, dst) -> None:
    b = _find(db["packages"], dst, "work package")
    b["predecessors"] = [l for l in b.get("predecessors", []) if l["id"] != src]


def _span_save(db: dict, raw: dict, key: str, prefix: str, most: int, what: str, dated: bool) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    items = db[key]
    item = _find(items, raw.get("id"), what) if raw.get("id") else None
    project = _find(db["projects"], raw.get("project") or (item or {}).get("project"), "project")
    if not item:
        if len(items) >= most:
            raise ProjectError(f"{most} {what}s at most")
        item = {"id": _new_id(prefix)}
        items.append(item)
    item.update({"project": project["id"], "name": _text(raw.get("name"), 120, f"the {what} a name", need=True)})
    if dated:
        start, end = _day(raw.get("start"), "the start date", need=True), _day(raw.get("end"), "the end date", need=True)
        if end < start:
            raise ProjectError("The sprint must end on or after its start")
        if (date.fromisoformat(end) - date.fromisoformat(start)).days > 92:
            raise ProjectError("A sprint is 3 months at most")
        item.update({"start": start, "end": end})
    else:
        item.update({"due": _day(raw.get("due"), "the due date"),
                     "status": _choice(raw.get("status"), ("open", "locked", "closed"), "open"),
                     "description": _long(raw.get("description"), 2000)})
    return item


def _span_delete(db: dict, key: str, field: str, item_id, what: str) -> None:
    item = _find(db[key], item_id, what)
    db[key] = [x for x in db[key] if x["id"] != item["id"]]
    for p in db["packages"]:
        if p.get(field) == item["id"]:
            p[field] = None


def time_log(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    pkg = _find(db["packages"], raw.get("package"), "work package")
    if len(db["times"]) >= MAX_TIMES:
        raise ProjectError(f"{MAX_TIMES} time entries at most")
    entry = {"id": _new_id("time"), "package": pkg["id"], "project": pkg["project"],
             "date": _day(raw.get("date"), "the date") or date.today().isoformat(),
             "hours": _num(raw.get("hours"), 0.25, 24, "the hours"), "note": _text(raw.get("note"), 300),
             "who": _text(raw.get("who"), 80) or None}
    if entry["hours"] is None:
        raise ProjectError("Give the hours")
    db["times"].append(entry)
    return entry


def billing_summary(db: dict, project_id=None) -> dict:
    projects = [p for p in db["projects"] if not project_id or p["id"] == project_id]
    if project_id and not projects:
        _find(db["projects"], project_id, "project")
    out_projects = []
    total_hours = 0.0
    total_billable = 0.0
    for pr in projects:
        pid = pr["id"]
        rate = float(pr.get("rate") or 0.0)
        budget_hours = float(pr.get("budget") or 0.0)
        p_times = [t for t in db["times"] if t.get("project") == pid]
        logged_hours = round(sum(float(t.get("hours") or 0.0) for t in p_times), 2)
        billable_amount = round(logged_hours * rate, 2)
        total_hours = round(total_hours + logged_hours, 2)
        total_billable = round(total_billable + billable_amount, 2)
        out_projects.append({
            "project_id": pid,
            "name": pr.get("name", ""),
            "hourly_rate": rate,
            "budget_hours": budget_hours,
            "logged_hours": logged_hours,
            "billable_amount": billable_amount,
            "currency": pr.get("currency") or "USD",
            "entries_count": len(p_times),
        })
    return {
        "ok": True,
        "projects": out_projects,
        "total_hours": total_hours,
        "total_billable": total_billable,
    }


_FORMULA = re.compile(r"^[=+\-@\t\r]")


def _cell(v) -> str:
    s = "" if v is None else str(v)
    return "'" + s if _FORMULA.match(s) else s


def export_csv(db: dict, project_id=None) -> str:
    d = derived(db)
    names = {p["id"]: p["name"] for p in db["projects"]}
    vers = {v["id"]: v["name"] for v in db["versions"]}
    sprints = {s["id"]: s["name"] for s in db["sprints"]}
    pkgs = [p for p in db["packages"] if not project_id or p["project"] == project_id]
    if project_id:
        _find(db["projects"], project_id, "project")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["ID", "Project", "Type", "Title", "Status", "Priority", "Assignee", "Start", "Finish", "Duration (days)",
                "Estimate (h)", "Logged (h)", "Version", "Sprint", "Follows"])
    for p in sorted(pkgs, key=lambda x: (names.get(x["project"], ""), x.get("start") or "9999", x["title"])):
        w.writerow([_cell(x) for x in [p["id"], names.get(p["project"]), p["type"], p["title"], p["status"], p["priority"],
                                       p.get("assignee"), p.get("start"), d["finish"].get(p["id"]), p.get("duration"),
                                       p.get("estimate"), d["logged"].get(p["id"], 0), vers.get(p.get("version")),
                                       sprints.get(p.get("sprint")),
                                       " ".join(l["id"] for l in p.get("predecessors", []))]])
    return buf.getvalue()


# --- the route ---------------------------------------------------------------------------------------------------

def handle(body) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "openproject"})
    try:
        if op == "state":
            return {"ok": True, **state()}, 200
        if op == "billing_summary":
            return billing_summary(_read(), body.get("project") or body.get("project_id") or None), 200
        if op == "export":
            return {"ok": True, "csv": export_csv(_read(), body.get("project") or None)}, 200
        if op in ("upstream_status", "upstream_sync"):
            import base64
            import urllib.error
            import urllib.parse
            import urllib.request
            base = str(os.environ.get("OPENPROJECT_URL") or "").strip().rstrip("/")
            key = str(os.environ.get("OPENPROJECT_API_KEY") or "").strip()
            parts = urllib.parse.urlsplit(base) if base else None
            valid_url = bool(parts and parts.scheme in ("http", "https") and parts.hostname and not (parts.username or parts.password))
            if not (valid_url and key):
                if op == "upstream_sync":
                    raise ProjectError("Set OPENPROJECT_URL and OPENPROJECT_API_KEY to sync from OpenProject")
                return {"ok": True, "configured": False, "reachable": False, "proxy_gui": "/openproject/"}, 200
            tok = base64.b64encode(("apikey:" + key).encode("utf-8")).decode("ascii")
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            try:
                req = urllib.request.Request(base + "/api/v3/projects", headers={"Authorization": "Basic " + tok, "Accept": "application/json"})
                with opener.open(req, timeout=4.0) as resp:
                    payload = json.loads(resp.read(512 * 1024).decode("utf-8"))
                elems = ((payload.get("_embedded") or {}).get("elements") or [])
                if op == "upstream_status":
                    return {"ok": True, "configured": True, "reachable": True, "host": parts.netloc, "projects": len(elems), "proxy_gui": "/openproject/"}, 200
                added = 0
                with _lock:
                    db = _read()
                    for row in elems[:50]:
                        pid = "prj-op-" + str(row.get("id") or "")
                        if pid and not any(x["id"] == pid for x in db["projects"]):
                            db["projects"].append({"id": pid, "name": _text(row.get("name"), 120), "working_days": ["mon", "tue", "wed", "thu", "fri"], "days_off": []})
                            added += 1
                    _write(db)
                return {"ok": True, "synced_projects": added, "state": state()}, 200
            except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as exc:
                if op == "upstream_sync":
                    raise ProjectError(f"OpenProject upstream sync failed: {exc}") from None
                return {"ok": True, "configured": True, "reachable": False, "host": parts.netloc, "error": str(exc), "proxy_gui": "/openproject/"}, 200
        with _lock:
            db = _read()
            extra = {}
            if op == "project_save":
                raw_p = body.get("project") if isinstance(body.get("project"), dict) else body
                extra["project"] = project_save(db, raw_p)
            elif op == "project_delete":
                project_delete(db, body.get("id"))
            elif op == "package_save":
                raw_pkg = body.get("package") if isinstance(body.get("package"), dict) else body
                extra["package"] = package_save(db, raw_pkg)
                extra["moved"] = schedule(db, extra["package"]["project"])
                from api import real_app_bridge
                m = real_app_bridge.mirror_write("openproject", "create_work_package", {"subject": extra["package"].get("subject") or extra["package"].get("title") or "Task", "description": extra["package"].get("description") or ""})
                if m.get("synced"):
                    extra["real_app_sync"] = m
            elif op == "package_delete":
                package_delete(db, body.get("id"))
            elif op == "link":
                extra["moved"] = schedule(db, link(db, body.get("from"), body.get("to"), body.get("lag"))["project"])
            elif op == "unlink":
                unlink(db, body.get("from"), body.get("to"))
            elif op == "schedule":
                extra["moved"] = schedule(db, body.get("project"))
            elif op == "version_save":
                raw_v = body.get("version") if isinstance(body.get("version"), dict) else body
                extra["version"] = _span_save(db, raw_v, "versions", "ver", MAX_VERSIONS, "version", False)
            elif op == "version_delete":
                _span_delete(db, "versions", "version", body.get("id"), "version")
            elif op == "sprint_save":
                raw_s = body.get("sprint") if isinstance(body.get("sprint"), dict) else body
                extra["sprint"] = _span_save(db, raw_s, "sprints", "spr", MAX_SPRINTS, "sprint", True)
            elif op == "sprint_delete":
                _span_delete(db, "sprints", "sprint", body.get("id"), "sprint")
            elif op == "time_log":
                raw_t = body.get("time") if isinstance(body.get("time"), dict) else body
                extra["time"] = time_log(db, raw_t)
            elif op == "time_delete":
                item = _find(db["times"], body.get("id"), "time entry")
                db["times"] = [t for t in db["times"] if t["id"] != item["id"]]
            else:
                return {"error": "Unknown op"}, 400
            _write(db)
        return {"ok": True, **extra, "state": state()}, 200
    except ProjectError as e:
        return {"error": str(e)}, 400
