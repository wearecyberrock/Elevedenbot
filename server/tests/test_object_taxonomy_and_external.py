"""Tests for Assimilis V2 4-pillar Object Taxonomy (Agent / Tool / System / External)
and the generic External Object connector backend & UI wiring.
"""
from __future__ import annotations

import http.server
import json
import sys
import threading
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from api import agent_delegation, agent_registry, world_external  # noqa: E402


def test_four_pillar_taxonomy_strictly_separates_agents_tools_systems_and_external(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_EXTERNAL_DIR", str(tmp_path / "ext"))
    from api import cli_engines
    monkeypatch.setattr(cli_engines, "detect", lambda force=False: {})   # no coding CLIs (they add agents: test_cli_engines)
    reg = agent_registry.list_registry(include_live=False)

    assert [p["id"] for p in reg["pillars"]] == ["agent", "tool", "system", "external"]
    agent_ids = {a["id"] for a in reg["agents"]}
    tool_ids = {t["id"] for t in reg["tools"]}
    system_ids = {s["id"] for s in reg["systems"]}

    # Built-in autonomous agents (OpenMausBot & Bot Kit stripped in v4.5 Option 2)
    assert agent_ids == {"hermes", "coder", "bothq", "companion"}
    # Tools are built-in utilities, NEVER agents (Carmic & Open Higgsfield retired to external repos)
    assert {"voicestudio", "openwhispr", "cap", "agent-reach"} == tool_ids
    # Systems are OS centers/modes (Wha Gwan, Memory, HES, UWI, Hermes WebUI, Hermes TUI), NEVER agents
    assert {"wahgwan", "memory", "hes", "uwi", "hermes-ui", "hermes-tui"} == system_ids
    # Zero overlap across pillars
    assert agent_ids.isdisjoint(tool_ids)
    assert agent_ids.isdisjoint(system_ids)
    assert tool_ids.isdisjoint(system_ids)

    # Delegation refuses non-agents & externalized products like Chappa, Chappa V2, Carmic, Wha Gwan, Quantgent
    for bad_target in ("chappa", "chappa-v2", "carmic", "wahgwan", "higgsfield", "hes", "quantgent"):
        assert agent_registry.resolve_agent_id(bad_target) is None
        res, status = agent_delegation.delegate(bad_target, "do something")
        assert status == 400 and res["ok"] is False


def test_world_external_crud_validation_and_live_health(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_EXTERNAL_DIR", str(tmp_path / "ext"))
    world_external._health_cache.clear()

    # Start a tiny loopback server to verify real HTTP health checks (without following redirects)
    class _H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/health":
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"secret_token":"must-not-leak","ok":true}')
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _H)
    port = srv.server_address[1]
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    try:
        # Reject bad URLs / embedded credentials / missing name
        res_bad, st_bad = world_external.handle({"op": "save", "name": "Bad", "url": "javascript:alert(1)"})
        assert st_bad == 400 and res_bad["ok"] is False
        res_cred, st_cred = world_external.handle({"op": "save", "name": "Cred", "url": f"http://user:pass@127.0.0.1:{port}"})
        assert st_cred == 400 and res_cred["ok"] is False

        # Save Quantgent as a standalone External Object
        saved, st = world_external.handle({
            "op": "save",
            "name": "Quantgent",
            "url": f"http://127.0.0.1:{port}",
            "health_path": "/health",
            "api_url": f"http://127.0.0.1:{port}/api",
            "tag": "trading",
            "notes": "Standalone trading system connected from outside",
        })
        assert st == 200 and saved["ok"] is True
        assert saved["item"]["id"] == "quantgent"
        assert saved["item"]["kind"] == "external"

        # Health check succeeds and never leaks the body
        hc, hst = world_external.handle({"op": "health", "id": "quantgent", "force": True})
        assert hst == 200 and hc["health"]["state"] == "ok"
        assert hc["health"]["code"] == 200
        assert "must-not-leak" not in json.dumps(hc)

        # Registry surfaces saved external apps in the 4th pillar
        reg = agent_registry.list_registry(include_live=False)
        assert any(e["id"] == "quantgent" for e in reg["external"])

        # Delete removes it cleanly
        rem, rst = world_external.handle({"op": "delete", "id": "quantgent"})
        assert rst == 200 and rem["removed"] is True
        assert world_external.list_items() == []
    finally:
        srv.shutdown()
        srv.server_close()


def test_frontend_four_pillar_wiring_and_tools_json():
    static = SERVER_DIR / "static"
    cmd_js = (static / "assimilis-command.js").read_text(encoding="utf-8")
    core_js = (static / "assimilis-core.js").read_text(encoding="utf-8")
    notes_js = (static / "assimilis-notes.js").read_text(encoding="utf-8")
    deleg_js = (static / "assimilis-delegation.js").read_text(encoding="utf-8")
    tools = json.loads((static / "assimilis-tools.json").read_text(encoding="utf-8"))

    assert [c["id"] for c in tools["categories"]] == ["agent", "tool", "system", "external"]
    by_id = {t["id"]: t for t in tools["tools"]}
    assert "chappa" not in by_id
    assert "chappa-v2" not in by_id
    assert by_id["wahgwan"]["category"] == "system"
    assert by_id["carmic"]["category"] == "tool"
    assert by_id["higgsfield"]["category"] == "tool"
    assert by_id["coder"]["category"] == "agent"
    assert "opencode" not in by_id and "t3code" not in by_id                   # removed (owner decision 2026-12-12)

    assert "id: 'external', label: 'External'" in core_js
    assert "['external', 'External']" in cmd_js
    assert "toolNodes" in cmd_js and "systemNodes" in cmd_js and "externalNodes" in cmd_js
    assert "1 · Agent Objects" in notes_js
    assert "2 · Tool Objects" in notes_js
    assert "3 · System Objects" in notes_js
    assert "4 · External Objects" in notes_js
    assert "case 'external':    return buildExternalBodyHtml(obj);" in notes_js
    assert "chappa" not in deleg_js.split("FALLBACK_AGENTS", 1)[1].split("];", 1)[0]
    # Sidebar groups separate spawned Agent, Tool, System, and External objects cleanly
    assert "const AGENT_APP_IDS = new Set(['all-agents-in-one', 'coder']);" in notes_js
    assert "groupId: (extra && extra.groupId) || canonicalGroupForObject(type, extra)," in notes_js
    assert "{ id: 'grp-ai',           name: 'Agents'," in notes_js
    assert "{ id: 'grp-os',           name: 'System'," in notes_js
    assert "{ id: 'grp-integrations', name: 'External'," in notes_js


def test_world_external_list_with_health_probes_the_app_origin(tmp_path, monkeypatch):
    """GET /api/world/external?health=1 (Delegation's external badges): an object whose URL is one page of an app,
    with a query, is checked at that app's origin + health_path, and the result is cached for list_items()."""
    monkeypatch.setenv("ASSIMILIS_EXTERNAL_DIR", str(tmp_path / "ext"))
    world_external._health_cache.clear()

    seen: list[str] = []

    class _H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(self.path)
            self.send_response(200 if self.path == "/" else 404)
            self.end_headers()

        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _H)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        saved, st = world_external.handle({
            "op": "save", "name": "Gallery App", "tag": "mcp", "health_path": "/",
            "url": f"http://127.0.0.1:{port}/api/projects/gallery/raw/index.html?view=world",
        })
        assert st == 200 and saved["ok"] is True
        assert "health" not in world_external.list_items()[0]           # the plain list never probes

        rows = world_external.list_items(with_health=True)
        assert rows[0]["health"]["state"] == "ok" and rows[0]["health"]["code"] == 200
        assert seen == ["/"]                                             # origin + health_path, not the saved page
        assert world_external.list_items()[0]["health"]["state"] == "ok"  # cached for the plain list
    finally:
        srv.shutdown()
        srv.server_close()

    world_external._health_cache.clear()
    rows = world_external.list_items(with_health=True)                   # app stopped: down, not an error
    assert rows[0]["health"]["state"] == "down"


def test_delegation_views_show_external_connections():
    """Mission Control and the World Delegation hub both show MCP servers and External Objects with the external icon."""
    static = SERVER_DIR / "static"
    conn_js = (static / "assimilis-connections.js").read_text(encoding="utf-8")
    mc_html = (static / "delegation.html").read_text(encoding="utf-8")
    mc_js = (static / "delegation-mission-control.js").read_text(encoding="utf-8")
    deleg_js = (static / "assimilis-delegation.js").read_text(encoding="utf-8")

    # One shared, read-only source: Hermes's MCP servers + saved External Objects; disabled servers are not connections
    assert '"/api/mcp/servers"' in conn_js and '"/api/world/external?health=1"' in conn_js
    assert "s.enabled === false" in conn_js
    assert "window.AssimilisConnections" in conn_js and "method:" not in conn_js

    # Mission Control: loaded before the controller; left-rail card, Flow group under Hermes, toast on change
    assert mc_html.index("assimilis-connections.js") < mc_html.index("delegation-mission-control.js")
    assert 'id="mcExtList"' in mc_html and 'id="mcExtCount"' in mc_html
    assert "function renderExternal()" in mc_js and "${externalFlowHtml()}" in mc_js
    assert "CONN.subscribe(onConnections)" in mc_js

    # World Delegation hub: in the engine strip, so every view (Office, Feed, Board, Routines) shows them
    assert "${externalStripHtml()}" in deleg_js
    assert "/static/assimilis-connections.js" in deleg_js
