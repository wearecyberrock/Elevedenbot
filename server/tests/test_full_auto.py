"""Full Auto (owner, 2026-11-15): one switch turns the agent's approvals off, tells linked devices to run commands
without asking, and turning it off brings the earlier approval mode back."""
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent


@pytest.fixture
def fa(tmp_path, monkeypatch):
    cfg_path = tmp_path / "config.yaml"
    cfg_path.write_text("approvals:\n  mode: smart\nmodel: x\n", encoding="utf-8")
    monkeypatch.setenv("HERMES_CONFIG_PATH", str(cfg_path))
    from api import config, full_auto
    monkeypatch.setattr(config, "STATE_DIR", tmp_path)
    monkeypatch.setenv("ASSIMILIS_DEVICE_LINK_DIR", str(tmp_path / "link"))
    return full_auto, cfg_path


def test_on_and_off_round_trip_keeps_the_owners_mode(fa):
    full_auto, cfg_path = fa
    assert full_auto.state() == {"enabled": False, "approval_mode": "smart"}
    assert full_auto.handle("POST", {"enabled": True}) == ({"enabled": True, "approval_mode": "off"}, 200)
    assert "mode: 'off'" in cfg_path.read_text() or "mode: off" in cfg_path.read_text()
    assert "model: x" in cfg_path.read_text()                              # the rest of the config is kept
    full_auto.set_enabled(True)                                           # twice on: the old mode is still remembered
    assert full_auto.set_enabled(False) == {"enabled": False, "approval_mode": "smart"}
    assert full_auto.handle("POST", {"enabled": "yes"})[1] == 400


def test_linked_devices_see_full_auto(fa):
    full_auto, _ = fa
    from api import device_link
    device_link.handle({"op": "register", "device": "pc-home-1", "platform": "windows"})
    device_link.handle({"op": "mode", "device": "pc-home-1", "mode": "ask"})
    got, _ = device_link.handle({"op": "poll", "device": "pc-home-1"})
    assert got["mode"] == "ask" and got["full_auto"] is False
    full_auto.set_enabled(True)
    got, _ = device_link.handle({"op": "poll", "device": "pc-home-1"})
    assert got["mode"] == "auto" and got["full_auto"] is True


def test_routes_exist():
    routes = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
    assert routes.count('if parsed.path == "/api/full-auto":') == 2
