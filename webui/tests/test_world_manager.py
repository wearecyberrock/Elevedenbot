"""The World manager (plan step 3, MPU): what runs on this machine and what it costs; sleep/wake only for
non-critical services; the core (WebUI, sign-in gate, accounts, WhatsApp hub) can never be stopped from here."""
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


@pytest.fixture
def wm(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_WORLD_MANAGER_DIR", str(tmp_path))
    monkeypatch.setenv("ASSIMILIS_DEVICE_LINK_DIR", str(tmp_path / "link"))
    from api import world_manager
    return world_manager


def test_status_reports_the_machine(wm):
    res, st = wm.handle({"op": "status"})
    assert st == 200
    assert res["machine"]["memory"]["total"] > 0 and res["machine"]["cpus"] >= 1
    assert isinstance(res["services"], list) and res["settings"]["memory_budget_pct"] == 85
    assert [d["id"] for d in res["devices"]][:1] == ["server"]


def test_memory_alert_names_what_to_sleep_first(wm, monkeypatch):
    monkeypatch.setattr(wm, "machine", lambda: {"memory": {"total": 100, "available": 5, "used_pct": 95.0}, "load": [1, 1, 1], "cpus": 2, "disk": {"used_pct": 50}, "systemd": True})
    monkeypatch.setattr(wm, "services", lambda: [
        {"unit": "assimilis-webui.service", "active": "active", "memory": 900, "critical": True},
        {"unit": "assimilis-chappa.service", "active": "active", "memory": 500, "critical": False},
        {"unit": "assimilis-quantgent.service", "active": "active", "memory": 300, "critical": False},
        {"unit": "assimilis-notes.service", "active": "failed", "memory": None, "critical": False},
    ])
    res, _ = wm.handle({"op": "status"})
    kinds = {a["kind"]: a for a in res["alerts"]}
    assert kinds["memory"]["suggest"] == ["assimilis-chappa.service", "assimilis-quantgent.service"]   # never the core
    assert kinds["failed"]["suggest"] == ["assimilis-notes.service"]


@pytest.mark.parametrize("body,code", [
    ({"op": "control", "unit": "assimilis-webui.service", "action": "stop"}, 403),
    ({"op": "control", "unit": "assimilis-wahgwan-link.service", "action": "stop"}, 403),
    ({"op": "control", "unit": "sshd.service", "action": "stop"}, 400),
    ({"op": "control", "unit": "assimilis-x.service; rm -rf /", "action": "stop"}, 400),
    ({"op": "control", "unit": "assimilis-chappa.service", "action": "delete"}, 400),
    ({"op": "settings", "memory_budget_pct": 5}, 400),
    ({"op": "settings", "keep_warm": ["sshd.service"]}, 400),
    ({"op": "nope"}, 400),
])
def test_refuses_what_it_must(wm, body, code):
    assert wm.handle(body)[1] == code


def test_settings_save_and_load(wm):
    res, st = wm.handle({"op": "settings", "memory_budget_pct": 80, "keep_warm": ["assimilis-quantgent.service"]})
    assert st == 200 and wm.settings()["memory_budget_pct"] == 80 and wm.settings()["keep_warm"] == ["assimilis-quantgent.service"]
    assert "assimilis-webui.service" in wm.settings()["critical"]


def test_manager_object_in_the_world():
    assert "manager:     { icon:" in JS and "case 'manager':     return buildManagerBodyHtml(obj);" in JS
    assert "async managerControl(id, unit, action)" in JS and "'/api/world/manager'" in JS
    assert 'if parsed.path == "/api/world/manager":' in (REPO / "api" / "routes.py").read_text(encoding="utf-8")
