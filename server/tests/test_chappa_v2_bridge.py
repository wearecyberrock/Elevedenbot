"""Regression & integration tests for Chappa V2 (WebGL2 3D Mask Core, Vigil SOC, God's Eye Globe, Hermes plugin & Assimilis bridge)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHAPPA_DIR = ROOT.parent / "chappa-v2"


def test_chappa_v2_js_syntax():
    if not CHAPPA_DIR.is_dir():
        return
    for name in ("chappa-mask.js", "chappa-globe.js", "chappa.js"):
        res = subprocess.run(["node", "--check", str(CHAPPA_DIR / "static" / name)], capture_output=True, text=True)
        assert res.returncode == 0, f"Syntax error in {name}: {res.stderr}"


def test_chappa_agent_hermes_plugin_registers_tools():
    plugin_dir = ROOT / "server" / "hermes-plugins" / "chappa_agent"
    assert (plugin_dir / "plugin.yaml").is_file()
    sys.path.insert(0, str(ROOT / "server" / "hermes-plugins"))
    import chappa_agent  # type: ignore

    registered = {}

    class _Ctx:
        def register_tool(self, *, name, toolset, schema, handler):
            registered[name] = {"toolset": toolset, "schema": schema, "handler": handler}

    chappa_agent.register(_Ctx())
    assert set(registered.keys()) == {"chappa_status", "chappa_triage", "chappa_globe_focus", "chappa_defensive_check"}


def test_chappa_proxy_live_roundtrip(tmp_path, monkeypatch):
    if not CHAPPA_DIR.is_dir():
        return
    sys.path.insert(0, str(ROOT / "server"))
    from api import chappa_proxy

    monkeypatch.setattr(chappa_proxy, "PORT", 17491)
    monkeypatch.setenv("ASSIMILIS_CHAPPA_PORT", "17491")
    monkeypatch.setenv("CHAPPA_STATE_DIR", str(tmp_path / "chappa_state"))
    chappa_proxy._stop_spawned()
    try:
        assert chappa_proxy.ensure_running() is True
        st = chappa_proxy.status()
        assert st["running"] is True
        assert st["pins_count"] >= 3

        tr = chappa_proxy.triage_alert("Suspicious TLS cert mismatch", target="edge.local", severity="high", lat=35.6762, lon=139.6503)
        assert tr.get("ok") is True
        assert tr["case"]["severity"] == "high"
        assert tr["mask_state"] == "ALERT"

        gf = chappa_proxy.focus_globe(35.6762, 139.6503, "TOKYO EDGE")
        assert gf.get("ok") is True
        assert gf["focus"]["label"] == "TOKYO EDGE"

        chat = chappa_proxy.delegate_task("contain incident")
        assert chat.get("ok") is True
        assert chat["mask_state"] == "CONTAINED"
    finally:
        chappa_proxy._stop_spawned()
