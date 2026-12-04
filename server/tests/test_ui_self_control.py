"""Tests for Assimilis UI self-control (open/close/move/resize/arrange/camera)
via hud_panels ui_control events, Hermes hud_display ui_control tool,
world_canvas geometry patching, and retired Carmic/Open Higgsfield removal.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_registry, hud_panels, world_canvas  # noqa: E402


def test_hud_panels_queues_and_polls_ui_control_command():
    before = hud_panels.poll(-1)["seq"]
    ans, status = hud_panels.summon({
        "action": "ui_control",
        "command": {"action": "move_part", "id": "obj-1", "x": 420, "y": 180, "w": 500, "h": 340},
    })
    assert status == 200 and ans["ok"] is True
    polled = hud_panels.poll(before)
    assert polled["events"], "expected ui_control event"
    ev = polled["events"][-1]
    assert ev["type"] == "ui_control"
    assert ev["command"]["action"] == "move_part"
    assert ev["command"]["x"] == 420

    bad, bad_status = hud_panels.summon({"action": "ui_control", "command": {}})
    assert bad_status == 400 and "error" in bad


def test_hud_display_plugin_registers_and_posts_ui_control(monkeypatch):
    plugin_dir = SERVER_DIR / "hermes-plugins"
    if str(plugin_dir) not in sys.path:
        sys.path.insert(0, str(plugin_dir))
    import hud_display  # noqa: E402
    from hud_display import tools as hud_tools  # noqa: E402

    registered = {}

    class _Ctx:
        def register_tool(self, *, name, toolset, schema, handler):
            registered[name] = (toolset, schema, handler)

    hud_display.register(_Ctx())
    assert "ui_control" in registered
    assert registered["ui_control"][0] == "hud"

    captured = []
    monkeypatch.setattr(hud_tools, "_post", lambda payload: (captured.append(payload), json.dumps({"ok": True}))[1])
    out = json.loads(hud_tools.ui_control({"action": "open_part", "part": "settings"}))
    assert out["ok"] is True
    assert captured[-1] == {"action": "ui_control", "command": {"action": "open_part", "part": "settings"}}


def test_world_canvas_patch_allows_geometry_keys():
    for key in ("x", "y", "w", "h", "z", "collapsed"):
        assert key in world_canvas.PATCH_KEYS


def test_carmic_and_higgsfield_retired_from_builtin_registry_and_ui():
    reg = agent_registry.list_registry(include_live=False)
    tool_ids = {t["id"] for t in reg["tools"]}
    assert "carmic" not in tool_ids
    assert "higgsfield" not in tool_ids

    plugins = json.loads((SERVER_DIR / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
    plugin_ids = {p["id"] for p in plugins["plugins"]}
    assert "open-higgsfield" not in plugin_ids


def test_v4_bug_tracker_and_hermes_tui(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_HOME", str(tmp_path / "assimilis_home"))
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
    from api import assimilation_engine  # noqa: E402

    # Log a bug
    res, st = assimilation_engine.handle_evolution_http("log_bug", body={
        "what": "Canvas wire stays offset after resize",
        "area": "canvas",
        "source": "world-chat",
        "context": {"view": "canvas", "errors": ["TypeError: sample"]},
    })
    assert st == 200 and res["ok"] is True and res["bug_id"] == "BUG-001"
    assert (tmp_path / "vault" / "Assimilation" / "Bugs.md").is_file()

    # Secret rejection
    bad, bad_st = assimilation_engine.handle_evolution_http("log_bug", body={"what": "api_key=sk-1234567890abcdefghij123456"})
    assert bad_st == 400 and bad["ok"] is False

    # List bugs
    listed, lst_st = assimilation_engine.handle_evolution_http("list_bugs", query={"status": ["open"]})
    assert lst_st == 200 and listed["counts"]["open"] == 1 and listed["bugs"][0]["bug_id"] == "BUG-001"

    # Mark fixed -> records lesson too
    upd, upd_st = assimilation_engine.handle_evolution_http("bug_status", body={
        "bug_id": "BUG-001", "status": "fixed", "fix": "Call renderWires() inside applyObjectGeometry()",
    })
    assert upd_st == 200 and upd["bug"]["status"] == "fixed"

    listed_after, _ = assimilation_engine.handle_evolution_http("list_bugs", query={"status": ["open"]})
    assert listed_after["counts"]["open"] == 0 and listed_after["counts"]["fixed"] == 1

    # Hermes TUI registered as System Object
    reg = agent_registry.list_registry(include_live=False)
    sys_ids = {s["id"] for s in reg["systems"]}
    assert "hermes-ui" in sys_ids and "hermes-tui" in sys_ids
