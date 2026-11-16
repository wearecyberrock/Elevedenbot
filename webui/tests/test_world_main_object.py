"""DAOP phase 2: the Main Object, the dashboard every canvas starts from.

The server side is one read-only snapshot (api/main_object.py, POST /api/world/main): AI spend, agents and jobs,
today's plan, alerts and machine health. Each part is built on its own, so one broken source shows as unavailable
and never breaks the rest. The page side is a World object type that renders that snapshot."""
import re
from datetime import datetime
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")

NOON = datetime(2026, 11, 16, 12, 0, 0).timestamp()


@pytest.fixture
def mo(monkeypatch):
    from api import full_auto, main_object, usage_ledger, world_manager, world_runs
    monkeypatch.setattr(usage_ledger, "summary", lambda now=None: {
        "today": {"cost": 4.2, "tokens": 120000, "calls": 30, "extra": 1},
        "month": {"cost": 61.0, "tokens": 2_000_000, "calls": 700},
        "month_name": "2026-11", "level": "warn", "notes": ["today's spend is at 84% of your limit ($4.20 of $5.00)"],
        "limits": {"daily_usd": 5}, "last_model": "claude-opus-5-5",
        "models": [{"model": "claude-opus-5-5", "cost": 50.0, "tokens": 1_500_000, "calls": 500}]})
    monkeypatch.setattr(full_auto, "is_on", lambda: True)
    monkeypatch.setattr(world_runs, "recent", lambda limit=50: [
        {"ts": NOON - 600, "kind": "http", "target": "example.com", "outcome": "error", "args": "secret"},
        {"ts": NOON - 3 * 86400, "kind": "agent", "target": "old", "outcome": "refused"},
        {"ts": NOON - 60, "kind": "agent", "target": "brief", "outcome": "ok"}])
    monkeypatch.setattr(world_manager, "status", lambda: ({
        "services": [{"unit": "assimilis-webui.service", "active": "active"},
                     {"unit": "assimilis-notes.service", "active": "failed"}],
        "devices": [{"id": "server", "name": "Server", "platform": "linux", "online": True, "token": "never-shown"}],
        "machine": {"memory": {"used_pct": 91.0}, "disk": {"used_pct": 40.0}},
        "alerts": [{"kind": "memory", "text": "Memory is at 91%"}]}, 200))
    return main_object


JOBS = [
    {"id": "b", "name": "Evening digest", "enabled": True, "next_run_at": datetime(2026, 11, 16, 18, 0).isoformat(),
     "prompt": "never shown"},
    {"id": "a", "name": "Lunch scout", "enabled": True, "next_run_at": NOON + 1800, "last_status": "error"},
    {"id": "c", "name": "Paused job", "state": "paused", "next_run_at": NOON + 600},
    {"id": "d", "name": "Off job", "enabled": False, "next_run_at": NOON + 600},
    {"id": "e", "name": "Tomorrow", "enabled": True, "next_run_at": NOON + 86400},
    "not a job",
]


def test_snapshot_gathers_every_part(mo):
    s = mo.snapshot(JOBS, now=NOON)
    assert s["money"]["today"] == {"cost": 4.2, "tokens": 120000, "calls": 30}          # only the figures it shows
    assert s["money"]["top_models"] == [{"model": "claude-opus-5-5", "cost": 50.0, "tokens": 1_500_000}]
    assert s["agents"]["full_auto"] is True and s["agents"]["jobs"] == 5 and s["agents"]["jobs_on"] == 3
    assert [r["result"] for r in s["agents"]["runs"]] == ["error", "refused", "ok"]
    assert [p["name"] for p in s["plan"]] == ["Lunch scout", "Evening digest"]          # today, enabled, in order
    h = s["health"]
    assert (h["services"], h["services_up"], h["services_failed"]) == (2, 1, ["assimilis-notes.service"])
    assert h["devices"] == [{"name": "Server", "platform": "linux", "online": True}] and h["memory_pct"] == 91.0


def test_alerts_cover_spend_machine_jobs_and_todays_failed_runs(mo):
    alerts = mo.snapshot(JOBS, now=NOON)["alerts"]
    assert [a["source"] for a in alerts] == ["spend", "machine", "jobs", "runs"]
    assert alerts[2]["text"] == "Last run failed: Lunch scout"
    assert alerts[3]["text"] == "1 object run failed today"                            # the 3-day-old one is left out


def test_secrets_never_leave_the_server(mo):
    text = repr(mo.snapshot(JOBS, now=NOON))
    for secret in ("never shown", "never-shown", "secret"):
        assert secret not in text


def test_a_broken_source_shows_as_unavailable(mo, monkeypatch):
    from api import usage_ledger, world_manager

    def boom(*a, **k):
        raise RuntimeError("ledger is gone")
    monkeypatch.setattr(usage_ledger, "summary", boom)
    monkeypatch.setattr(world_manager, "status", boom)
    s = mo.snapshot(JOBS, now=NOON)
    assert s["money"] == {"unavailable": True, "error": "RuntimeError"}
    assert s["health"] == {"unavailable": True, "error": "RuntimeError"}
    assert s["agents"]["jobs"] == 5 and [p["id"] for p in s["plan"]] == ["a", "b"]    # the rest still works
    assert [a["source"] for a in s["alerts"]] == ["jobs", "runs"]


def test_no_jobs_and_odd_times(mo):
    assert mo.snapshot(None, now=NOON)["plan"] == []
    assert mo._when("2026-11-16T12:00:00Z") == datetime.fromisoformat("2026-11-16T12:00:00+00:00").timestamp()
    assert mo._when(1700000000) == 1700000000.0 and mo._when("soon") is None and mo._when(True) is None


def test_route_is_wired_after_the_manager():
    i = ROUTES.index('if parsed.path == "/api/world/manager"')
    j = ROUTES.index('if parsed.path == "/api/world/main"')
    assert j > i and "main_object.snapshot(crons)" in ROUTES[j:j + 600]


def test_world_has_a_main_object_type():
    assert re.search(r"main:\s*\{ icon: '◉', label: 'Main Object',\s+group: 'grp-biz'", JS)
    assert re.search(r"case 'main':\s+return buildMainBodyHtml\(obj\);", JS)
    assert re.search(r"case 'main': \{\s+return mainReport\(obj\);", JS)
    assert "assimilisApi('/api/world/main', { op: 'snapshot' })" in JS
    assert "AssimilisWorld.spawnObject('main')" in JS                                   # spawn menu
    assert "[/^(main|main object|home base)$/, 'main']" in JS                            # prompt bar


def test_only_new_canvases_start_with_a_main_object():
    # A canvas loaded from storage or the server (initialData) is never changed on load, so sync can't clobber it.
    assert "if (!initialData) { try { this.spawnObject('main'); } catch (_) {} }" in JS


def test_every_main_class_the_page_uses_is_styled():
    used = set(re.findall(r"\bmain-[a-z-]+", JS[JS.index("const mainData = new Map()"):JS.index("function hqReport()")]))
    used -= {"main-shell"}                                                               # styled through .main-shell .main-alerts
    missing = sorted(c for c in used if "." + c not in CSS)
    assert not missing, missing
