"""Projects (OpenProject · assimilated): working days, dependencies, scheduling, the critical path, sprints, budgets
and the CSV export (2026-11-17). 2026-11-16 is a Monday.
"""
import csv
import io
import json
from datetime import date
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
ROUTES = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")


@pytest.fixture()
def wp(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_PROJECTS_DIR", str(tmp_path))
    from api import world_projects
    return world_projects


def call(wp, op, **body):
    out, code = wp.handle({"op": op, **body})
    assert code == 200, out
    return out


def refused(wp, op, **body):
    out, code = wp.handle({"op": op, **body})
    assert code == 400, out
    return out["error"]


def project(wp, **over):
    p = {"name": "Launch"}
    p.update(over)
    return call(wp, "project_save", project=p)["project"]


def package(wp, proj, title, start=None, duration=1, **over):
    p = {"project": proj["id"], "title": title, "start": start, "duration": duration}
    p.update(over)
    return call(wp, "package_save", package=p)["package"]


def by_title(st, title):
    return next(p for p in st["packages"] if p["title"] == title)


def test_working_days_skip_the_weekend(wp):
    work = {0, 1, 2, 3, 4}
    assert wp.add_workdays(date(2026, 11, 20), 2, work) == date(2026, 11, 24)      # Fri + 2 working days = Tue
    assert wp.add_workdays(date(2026, 11, 21), 0, work) == date(2026, 11, 23)      # a Saturday moves to Monday
    assert wp.count_workdays(date(2026, 11, 16), date(2026, 11, 30), work) == 10
    assert wp.count_workdays(date(2026, 11, 20), date(2026, 11, 23), work) == 1    # Fri only
    six = {0, 1, 2, 3, 4, 5}
    assert wp.add_workdays(date(2026, 11, 20), 2, six) == date(2026, 11, 23)       # a six-day week works Saturday
    pkg = {"start": "2026-11-20", "duration": 3, "type": "task"}
    assert wp.finish_of(pkg, work) == date(2026, 11, 24)
    assert wp.finish_of({**pkg, "type": "milestone"}, work) == date(2026, 11, 20)


def test_scheduling_is_automatic_and_never_earlier(wp):
    pr = project(wp)
    a = package(wp, pr, "Design", "2026-11-16", 3)                 # Mon to Wed
    b = package(wp, pr, "Build", "2026-11-16", 2)                  # must follow Design
    c = package(wp, pr, "Test", "2026-11-16", 1)                   # follows Build, a day's lag
    m = package(wp, pr, "Release", "2026-11-16", type="milestone")
    late = package(wp, pr, "Docs", "2026-12-07", 2)                # already later than it needs to be
    moved = call(wp, "link", **{"from": a["id"], "to": b["id"]})["moved"]
    assert [(x["title"], x["to"]) for x in moved] == [("Build", "2026-11-19")]      # linking moves it at once
    call(wp, "link", **{"from": b["id"], "to": c["id"], "lag": 1})
    call(wp, "link", **{"from": c["id"], "to": m["id"]})
    call(wp, "link", **{"from": a["id"], "to": late["id"]})
    st = call(wp, "state")
    assert by_title(st, "Build")["start"] == "2026-11-19"           # Thu, after Design ends Wed
    assert by_title(st, "Test")["start"] == "2026-11-24"            # Build ends Fri; next working day Mon, +1 lag = Tue
    assert by_title(st, "Release")["start"] == "2026-11-25"         # the day after Test
    assert by_title(st, "Docs")["start"] == "2026-12-07"            # never moved earlier
    assert st["derived"]["finish"][b["id"]] == "2026-11-20"
    assert by_title(st, "Release")["duration"] == 0
    assert call(wp, "schedule", project=pr["id"])["moved"] == []    # nothing left to move
    out = call(wp, "package_save", package={"id": a["id"], "duration": 5})   # Design now ends Fri
    assert [x["title"] for x in out["moved"]] == ["Build", "Test", "Release"]
    assert by_title(out["state"], "Build")["start"] == "2026-11-23"


def test_manual_dates_and_days_off(wp):
    pr = project(wp, days_off="2026-11-26\n2026-11-27, 2026-11-28")  # Thu, Fri (and a Saturday, ignored)
    a = package(wp, pr, "A", "2026-11-23", 4)                       # Mon to Wed, then Thu and Fri are off: ends Mon
    st = call(wp, "state")
    assert st["projects"][0]["days_off"] == ["2026-11-26", "2026-11-27", "2026-11-28"]
    assert st["derived"]["finish"][a["id"]] == "2026-11-30"
    pinned = package(wp, pr, "B", "2026-11-24", 1, manual=True)
    call(wp, "link", **{"from": a["id"], "to": pinned["id"]})
    assert by_title(call(wp, "state"), "B")["start"] == "2026-11-24"    # manual: keeps its dates
    cal = wp._workdays(st["projects"][0])
    assert wp.count_workdays(date(2026, 11, 23), date(2026, 11, 30), cal) == 3
    assert "date" in refused(wp, "project_save", project={"id": pr["id"], "name": "Launch", "days_off": "someday"})


def test_a_milestone_lets_its_follower_start_the_same_day(wp):
    pr = project(wp)
    m = package(wp, pr, "Sign-off", "2026-11-18", type="milestone")
    nxt = package(wp, pr, "Kick-off", "2026-11-16", 2)
    call(wp, "link", **{"from": m["id"], "to": nxt["id"]})
    assert by_title(call(wp, "schedule", project=pr["id"])["state"], "Kick-off")["start"] == "2026-11-18"


def test_links_refuse_loops_and_other_projects(wp):
    pr, other = project(wp), project(wp, name="Other")
    a, b, c = (package(wp, pr, t, "2026-11-16") for t in "ABC")
    x = package(wp, other, "X", "2026-11-16")
    call(wp, "link", **{"from": a["id"], "to": b["id"]})
    call(wp, "link", **{"from": b["id"], "to": c["id"]})
    assert "loop" in refused(wp, "link", **{"from": c["id"], "to": a["id"]})
    assert "itself" in refused(wp, "link", **{"from": a["id"], "to": a["id"]})
    assert "one project" in refused(wp, "link", **{"from": a["id"], "to": x["id"]})
    call(wp, "unlink", **{"from": a["id"], "to": b["id"]})
    call(wp, "link", **{"from": c["id"], "to": a["id"]})               # no loop once A -> B is gone


def test_the_critical_path_and_slack(wp):
    pr = project(wp)
    a = package(wp, pr, "A", "2026-11-16", 3)
    b = package(wp, pr, "B", "2026-11-19", 2)
    c = package(wp, pr, "C", "2026-11-19", 1)
    d = package(wp, pr, "D", "2026-11-23", 1)
    for f, t in ((a, b), (a, c), (b, d), (c, d)):
        call(wp, "link", **{"from": f["id"], "to": t["id"]})
    cp = call(wp, "state")["derived"]["critical"][pr["id"]]
    assert cp["ids"] == [a["id"], b["id"], d["id"]]
    assert cp["slack"][c["id"]] == 1
    assert cp["length"] == 6


def test_order_handles_a_long_chain_quickly(wp):
    pkgs = [{"id": f"wp-{i}", "start": "2026-11-16", "predecessors": [{"id": f"wp-{i - 1}"}] if i else []} for i in range(3000)]
    pkgs.reverse()
    assert [p["id"] for p in wp._order(pkgs)][:3] == ["wp-0", "wp-1", "wp-2"]
    looped = [{"id": "a", "predecessors": [{"id": "b"}]}, {"id": "b", "predecessors": [{"id": "a"}]}]
    assert len(wp._order(looped)) == 2                               # a hand-edited loop never hangs


def test_sprints_burn_down_and_versions_show_progress(wp):
    pr = project(wp)
    spr = call(wp, "sprint_save", sprint={"project": pr["id"], "name": "Sprint 1", "start": "2026-11-16", "end": "2026-11-20"})["sprint"]
    ver = call(wp, "version_save", version={"project": pr["id"], "name": "1.0", "due": "2026-12-01"})["version"]
    a = package(wp, pr, "A", estimate=8, sprint=spr["id"], version=ver["id"])
    package(wp, pr, "B", estimate=4, sprint=spr["id"], version=ver["id"])
    call(wp, "package_save", package={"id": a["id"], "status": "done", "done_on": "2026-11-18"})
    st = call(wp, "state")
    burn = st["derived"]["burndown"][spr["id"]]
    assert [x["remaining"] for x in burn] == [12, 12, 4, 4, 4]
    assert burn[0]["ideal"] == 12 and burn[-1]["ideal"] == 0
    road = st["derived"]["roadmap"][0]
    assert (road["packages"], road["closed"], road["progress"]) == (2, 1, 50)
    assert by_title(st, "A")["title"] == "A" and by_title(st, "A")["estimate"] == 8   # a status change keeps the rest
    assert "3 months" in refused(wp, "sprint_save", sprint={"project": pr["id"], "name": "Long", "start": "2026-01-01", "end": "2026-06-01"})
    call(wp, "sprint_delete", id=spr["id"])
    assert by_title(call(wp, "state"), "A")["sprint"] is None


def test_time_logs_against_the_budget(wp):
    pr = project(wp, budget=40, rate=50, currency="GBP")
    a = package(wp, pr, "A", estimate=10)
    call(wp, "time_log", time={"package": a["id"], "date": "2026-11-16", "hours": 6, "note": "first pass"})
    t = call(wp, "time_log", time={"package": a["id"], "hours": 4})["time"]
    b = call(wp, "state")["derived"]["budgets"][pr["id"]]
    assert (b["logged"], b["estimate"], b["cost"], b["used"]) == (10, 10, 500, 25)
    assert "hours" in refused(wp, "time_log", time={"package": a["id"], "hours": 30}).lower()
    assert "Give the hours" in refused(wp, "time_log", time={"package": a["id"]})
    call(wp, "time_delete", id=t["id"])
    assert call(wp, "state")["derived"]["logged"][a["id"]] == 6


def test_sub_projects_and_deleting(wp):
    top = project(wp)
    sub = project(wp, name="Phase 1", parent=top["id"])
    assert "itself" in refused(wp, "project_save", project={"id": top["id"], "name": "Launch", "parent": sub["id"]})
    assert "sub-projects" in refused(wp, "project_delete", id=top["id"])
    a = package(wp, sub, "A", "2026-11-16")
    child = package(wp, sub, "A.1", "2026-11-16", parent=a["id"])
    assert "itself" in refused(wp, "package_save", package={"id": a["id"], "parent": child["id"]})
    assert "stays" in refused(wp, "package_save", package={"id": a["id"], "project": top["id"]})
    call(wp, "time_log", time={"package": a["id"], "hours": 1})
    call(wp, "project_delete", id=sub["id"])
    st = call(wp, "state")
    assert [p["name"] for p in st["projects"]] == ["Launch"] and st["packages"] == [] and st["times"] == []


def test_bad_input_is_refused(wp):
    pr = project(wp)
    assert "title" in refused(wp, "package_save", package={"project": pr["id"], "title": " "})
    assert "date" in refused(wp, "package_save", package={"project": pr["id"], "title": "x", "start": "soon"})
    assert "isn't here" in refused(wp, "package_save", package={"project": "prj-nope", "title": "x"})
    assert refused(wp, "nope") == "Unknown op"
    assert wp.handle("not json")[1] == 400
    assert call(wp, "state")["packages"] == []                       # nothing half-saved


def test_the_csv_export_is_safe_for_spreadsheets(wp):
    pr = project(wp)
    a = package(wp, pr, "=HYPERLINK(\"http://example.com\")", "2026-11-16", 2, estimate=3)
    b = package(wp, pr, "Plain", "2026-11-18", 1)
    call(wp, "link", **{"from": a["id"], "to": b["id"]})
    rows = list(csv.reader(io.StringIO(call(wp, "export", project=pr["id"])["csv"])))
    assert rows[0][:4] == ["ID", "Project", "Type", "Title"]
    assert rows[1][3].startswith("'=")                               # a formula is shown as text
    assert rows[1][8] == "2026-11-17" and rows[2][14] == a["id"]


def test_the_portfolio_shows_every_project(wp):
    pr, other = project(wp), project(wp, name="Other")
    package(wp, pr, "Old", "2020-01-06", 1)                            # long finished on paper, still open: late
    done = package(wp, pr, "Done", "2026-11-16", 1)
    call(wp, "package_save", package={"id": done["id"], "status": "done"})
    package(wp, pr, "Ship", "2099-01-05", type="milestone")
    port = call(wp, "state")["derived"]["portfolio"]
    mine = port[pr["id"]]
    assert (mine["packages"], mine["closed"], mine["progress"], mine["late"]) == (3, 1, 33, 1)
    assert mine["next_milestone"] == {"title": "Ship", "date": "2099-01-05"}
    assert (mine["start"], mine["finish"]) == ("2020-01-06", "2099-01-05")
    assert port[other["id"]]["packages"] == 0 and port[other["id"]]["next_milestone"] is None


def test_the_world_wires_it_in():
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "openproject")
    assert spec["native"] == "projects"
    assert "PLUG_NATIVE.projects = {" in JS and "'/api/world/projects'" in JS
    assert '"/api/world/projects"' in ROUTES and "world_projects.handle(body)" in ROUTES
    assert ".proj-gantt" in CSS
    for view in ("'gantt'", "'team'", "'calendar'", "'board'", "'sprint'", "'roadmap'", "'time'", "'portfolio'"):
        assert view in JS
    block = CSS[CSS.index("/* Projects (OpenProject"):CSS.index("/* end of the projects */")]
    assert "#" not in block and "animation" not in block and "transition" not in block    # tokens only, no motion


def test_the_projects_workspace_reads_what_the_server_sends():
    # Owner, 2026-11-21: "fix open project webui". The page was blank: it made a Set of the per-project critical path
    # object. Times live in state.times with a date; statuses and types come from the server (an unknown one was
    # silently saved as "new" / "task"). Browser check: tests/browser_projects_e2e.mjs.
    app = (Path(__file__).resolve().parents[1] / "static" / "biz-suite-app.js").read_text(encoding="utf-8")
    assert "const cp = proj && state.derived && state.derived.critical ? state.derived.critical[proj.id] : null;" in app
    assert "const crit = new Set((cp && Array.isArray(cp.ids)) ? cp.ids : []);" in app
    assert "(state.times || [])" in app and "esc(t.date || '')" in app and "state.time ||" not in app
    assert "Array.isArray(state.statuses)" in app and "Array.isArray(state.types)" in app
    assert "'review', 'blocked'" not in app                               # statuses the server never had
    # Every list can be added to and deleted from.
    for act in ("wp-save", "sprint-save", "ver-save", "time-save", "wp-delete", "sprint-delete", "ver-delete", "time-delete"):
        assert f'data-act="{act}"' in app or f"'{act}'" in app, act
    for op in ("sprint_save", "version_save", "time_log", "package_delete", "sprint_delete", "version_delete", "time_delete"):
        assert f"'{op}'" in app, op
