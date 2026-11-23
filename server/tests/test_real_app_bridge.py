"""End-to-end tests for Assimilis's Unified Backend Control Bridge, AI provider sync,
Vault Markdown sync, world_*.py write mirroring, and install-all.sh sequential installer."""
from __future__ import annotations

import base64
import json
import os
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
REAL_APPS_DIR = REPO / "server" / "deployment" / "assimilis-real-apps"


class _MockAppServer:
    """Real loopback HTTP server recording every request and emulating real app APIs & auth."""

    def __init__(self):
        self.calls: list[dict] = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            def log_message(self, *a): pass

            def _send(self, code: int, payload: dict, extra_headers: dict[str, str] | None = None):
                raw = json.dumps(payload).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                for k, v in (extra_headers or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(raw)

            def _record(self, method: str):
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n).decode("utf-8")) if n > 0 else None
                outer.calls.append({
                    "method": method,
                    "path": self.path,
                    "auth": self.headers.get("Authorization") or "",
                    "cookie": self.headers.get("Cookie") or "",
                    "cw_tok": self.headers.get("api_access_token") or "",
                    "csrf": self.headers.get("X-CSRFToken") or "",
                    "body": body,
                })
                return body

            def do_GET(self):
                self._record("GET")
                p = self.path.split("?", 1)[0]
                if p == "/api/v1/security/csrf_token/":
                    return self._send(200, {"result": "csrf-tok-123"})
                if p == "/api/v1/dashboard/":
                    return self._send(200, {"result": [{"id": 1, "name": "Exec Revenue"}]})
                if p == "/api/resource/Sales%20Invoice":
                    return self._send(200, {"data": [{"name": "SINV-0001", "customer": "Acme"}]})
                if p == "/api/resource/Employee":
                    return self._send(200, {"data": [{"name": "HR-EMP-001", "first_name": "Dana"}]})
                if p == "/api/v3/projects":
                    return self._send(200, {"_embedded": {"elements": [{"id": 7, "name": "Launch Q4"}]}})
                if p == "/api/v1/accounts/1/conversations":
                    return self._send(200, {"data": {"payload": [{"id": 42, "status": "open"}]}})
                if p == "/api/v2/bookings":
                    return self._send(200, {"data": [{"uid": "bk-1", "title": "Intro Call"}]})
                if p == "/api/notebooks":
                    return self._send(200, {"notebooks": [{"id": "nb-1", "name": "UWI Physics"}]})
                if p == "/api/projects":
                    return self._send(200, {"projects": [{"id": "seo-1", "url": "https://elevedenbot.tech"}]})
                if p == "/api/voices":
                    return self._send(200, {"voices": [{"id": "v1", "name": "Studio Voice"}]})
                if p == "/v1/models":
                    return self._send(200, {"data": [{"id": "assimilis/default"}]})
                if p == "/api/threads":
                    return self._send(200, {"threads": [{"id": "th-1", "title": "Errands"}]})
                if p == "/api/models":
                    return self._send(200, {"models": [{"id": "flux-2"}]})
                if p == "/api/catalog":
                    return self._send(200, {"themes": [{"id": "obsidian"}], "packages": []})
                if p == "/api/info":
                    return self._send(200, {"name": "book-to-skill", "version": "1.4.0", "parsers": ["pdf", "epub"]})
                if p in ("/api/health", "/health", "/api/method/ping", "/api/v3"):
                    return self._send(200, {"ok": True, "path": p})
                return self._send(200, {"ok": True, "path": p})

            def do_POST(self):
                body = self._record("POST")
                p = self.path.split("?", 1)[0]
                if p == "/api/method/login":
                    return self._send(200, {"message": "Logged In"}, {"Set-Cookie": "sid=frappe-sess-ok; Path=/"})
                if p == "/api/v1/security/login":
                    return self._send(200, {"access_token": "superset-jwt-ok"})
                return self._send(200, {"ok": True, "path": p, "received": body})

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()


def test_real_app_bridge_controls_all_apps_over_loopback(tmp_path, monkeypatch):
    from api import real_app_bridge as bridge

    mock = _MockAppServer()
    try:
        bridge._AUTH_CACHE.clear()
        # Wire every app to the mock server + create local auto-auth secret files
        for sec_app, fname, secret in (
            ("frappe", "admin-password", "frappe-pw-99"),
            ("superset", "admin-password", "superset-pw-99"),
            ("openproject", "admin-password", "op-pw-99"),
            ("chatwoot", "api-token", "cw-tok-99"),
            ("calcom", "api-key", "cal-key-99"),
        ):
            d = tmp_path / sec_app
            d.mkdir()
            (d / fname).write_text(secret + "\n", encoding="utf-8")
            monkeypatch.setenv(f"ASSIMILIS_{sec_app.upper()}_SECRET_DIR", str(d))

        for app in bridge.CANONICAL_APPS:
            monkeypatch.setenv(f"ASSIMILIS_{app.upper()}_LOCAL_PORT", str(mock.port))
            if app in ("openseo", "open_notebook"):
                monkeypatch.setenv(f"ASSIMILIS_{app.upper()}_API_PORT", str(mock.port))
        monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
        monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))

        # 1. Frappe ERPNext + HRMS auto-login via admin-password cookie
        r_erp = bridge.dispatch("erp", "create_invoice", {"customer": "Shakir Labs", "amount": 250})
        assert r_erp["ok"] and r_erp["via"] == "real_app"
        assert any(c["path"] == "/api/method/login" and c["body"]["pwd"] == "frappe-pw-99" for c in mock.calls)
        inv_call = [c for c in mock.calls if c["path"] == "/api/resource/Sales%20Invoice"][-1]
        assert "sid=frappe-sess-ok" in inv_call["cookie"]

        r_hrms = bridge.dispatch("hrms", "create_employee", {"name": "Alex", "role": "Engineer"})
        assert r_hrms["ok"] and r_hrms["via"] == "real_app"

        # 2. Superset auto-login JWT + CSRF + SQL Lab execute
        r_sup = bridge.dispatch("superset", "run_sql", {"sql": "SELECT 42"})
        assert r_sup["ok"] and r_sup["via"] == "real_app"
        sql_call = [c for c in mock.calls if c["path"] == "/api/v1/sqllab/execute/"][-1]
        assert sql_call["auth"] == "Bearer superset-jwt-ok"
        assert sql_call["csrf"] == "csrf-tok-123"

        # 3. OpenProject auto Basic Auth with admin-password
        r_op = bridge.dispatch("openproject", "create_work_package", {"subject": "Ship unified bridge"})
        assert r_op["ok"] and r_op["via"] == "real_app"
        op_call = [c for c in mock.calls if c["path"] == "/api/v3/work_packages"][-1]
        expected_op = "Basic " + base64.b64encode(b"admin:op-pw-99").decode("ascii")
        assert op_call["auth"] == expected_op

        # 4. Chatwoot reply with api_access_token
        r_cw = bridge.dispatch("chatwoot", "send_reply", {"conversation_id": 42, "content": "Hello from Hermes"})
        assert r_cw["ok"] and r_cw["via"] == "real_app"
        cw_call = [c for c in mock.calls if c["path"] == "/api/v1/accounts/1/conversations/42/messages"][-1]
        assert cw_call["cw_tok"] == "cw-tok-99"

        # 5. Cal.com, Open Notebook, OpenSEO, VoiceStudio, OmniRoute, Nod, Parallax, OGAI, Blender, Astryx, book-to-skill
        checks = [
            ("calcom", "create_booking", {"name": "Dana", "email": "d@example.com", "start": "2026-11-22T15:00:00Z"}),
            ("open_notebook", "add_source", {"notebook_id": "nb-1", "title": "Lecture 1", "content": "Quantum notes"}),
            ("openseo", "start_crawl", {"url": "https://elevedenbot.tech", "max_pages": 10}),
            ("voicestudio", "synthesize", {"text": "Hello Assimilis", "voice": "studio"}),
            ("omniroute", "chat", {"prompt": "ping"}),
            ("nod", "chat", {"message": "plan my errands"}),
            ("parallax", "compare", {"prompt": "compare models", "models": ["a", "b"]}),
            ("open_generative_ai", "generate", {"prompt": "neon skyline"}),
            ("blender_mcp", "command", {"type": "get_scene_info", "params": {}}),
            ("astryx", "catalog", {}),
            ("book_to_skill", "info", {}),
        ]
        for app, act, params in checks:
            res = bridge.dispatch(app, act, params)
            assert res["ok"] and res["via"] == "real_app", (app, act, res)

        # 6. Vault Markdown sync + idempotency
        s1 = bridge.sync_app_to_vault("calcom")
        assert s1["ok"] and s1["via"] == "real_app" and s1["status"] == "synced"
        md_file = tmp_path / "vault" / "Apps" / "Calcom" / "Overview.md"
        assert md_file.is_file()
        content = md_file.read_text(encoding="utf-8")
        assert "source: calcom" in content and "via: real_app" in content
        s2 = bridge.sync_app_to_vault("calcom")
        assert s2["status"] == "unchanged"
    finally:
        mock.close()


def test_real_app_bridge_builtin_fallback_when_offline(tmp_path, monkeypatch):
    from api import real_app_bridge as bridge

    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
    # Point to closed ephemeral port
    monkeypatch.setenv("ASSIMILIS_CALCOM_LOCAL_PORT", "1")
    monkeypatch.setenv("ASSIMILIS_SUPERSET_LOCAL_PORT", "1")
    r1 = bridge.dispatch("calcom", "list_bookings", {})
    assert r1["ok"] and r1["via"] == "assimilis_builtin"
    s1 = bridge.sync_app_to_vault("calcom")
    assert s1["ok"] and s1["via"] == "assimilis_builtin" and s1["status"] == "synced"


def test_world_modules_mirror_writes_and_expose_bridge_ops(tmp_path, monkeypatch):
    from api import real_app_bridge as bridge, world_erp, world_projects, world_booking, world_blender

    mock = _MockAppServer()
    try:
        bridge._AUTH_CACHE.clear()
        monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
        monkeypatch.setenv("ASSIMILIS_NOTES_VAULT", str(tmp_path / "vault"))
        monkeypatch.setenv("ASSIMILIS_FRAPPE_LOCAL_PORT", str(mock.port))
        monkeypatch.setenv("ASSIMILIS_OPENPROJECT_LOCAL_PORT", str(mock.port))
        monkeypatch.setenv("ASSIMILIS_BLENDER_MCP_LOCAL_PORT", str(mock.port))

        st, code = world_booking.handle({"op": "bridge_status"})
        assert code == 200 and st["ok"] and st["status"]["canonical"] == "calcom"

        res_inv, code_inv = world_erp.handle({"op": "invoice_save", "invoice": {"customer": "Mirror Corp", "amount": 120}})
        assert code_inv == 200 and res_inv["ok"]
        assert res_inv.get("real_app_sync", {}).get("synced") is True

        p_res, _ = world_projects.handle({"op": "project_save", "project": {"name": "P1"}})
        pid = p_res["project"]["id"]
        pkg_res, code_pkg = world_projects.handle({"op": "package_save", "package": {"project": pid, "title": "Mirrored Task"}})
        assert code_pkg == 200 and pkg_res.get("real_app_sync", {}).get("synced") is True

        bl_res, bl_code = world_blender.handle({"op": "command", "type": "get_scene_info"})
        assert bl_code == 200 and bl_res["via"] == "real_app"
    finally:
        mock.close()


def test_shared_provider_env_sync_python_and_shell(tmp_path, monkeypatch):
    from api import real_app_bridge as bridge, assimilis_provider

    monkeypatch.setenv("ASSIMILIS_WORLD_STATE", str(tmp_path / "state"))
    etc = tmp_path / "etc-apps"
    etc.mkdir()
    # Pre-seed existing env files with app-specific keys to confirm they are preserved
    (etc / "openseo.env").write_text("DATABASE_URL=postgresql://openseo:pw@127.0.0.1:5432/openseo\n", encoding="utf-8")
    (etc / "omniroute.env").write_text("JWT_SECRET=keepme\n", encoding="utf-8")

    # Python API sync
    res = bridge.sync_provider_env(etc_dir=etc, create_missing=True)
    assert res["ok"] and len(res["updated"]) == 6
    key = assimilis_provider.key()
    for fname in ("openseo.env", "open-notebook.env", "omniroute.env", "nod.env", "parallax.env", "open-generative-ai.env"):
        txt = (etc / fname).read_text(encoding="utf-8")
        assert f"OPENAI_API_KEY={key}" in txt
        assert "OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1" in txt
        assert f"ASSIMILIS_PROVIDER_KEY={key}" in txt
    assert "DATABASE_URL=postgresql://openseo:pw@127.0.0.1:5432/openseo" in (etc / "openseo.env").read_text(encoding="utf-8")
    assert "JWT_SECRET=keepme" in (etc / "omniroute.env").read_text(encoding="utf-8")

    # Shell script sync-provider-env.sh against a fresh temp dir
    etc2 = tmp_path / "etc-shell"
    key_file = tmp_path / "shell-key.json"
    env = dict(os.environ, ASSIMILIS_APPS_ETC_DIR=str(etc2), ASSIMILIS_PROVIDER_KEY_FILE=str(key_file))
    proc = subprocess.run(
        ["bash", str(REAL_APPS_DIR / "sync-provider-env.sh"), "--create-missing", "--no-restart"],
        env=env, capture_output=True, text=True, check=True,
    )
    assert "6 env file(s) updated" in proc.stdout
    assert key_file.is_file()
    generated_key = json.loads(key_file.read_text(encoding="utf-8"))["key"]
    assert generated_key.startswith("asim_")
    for fname in ("openseo.env", "open-notebook.env", "omniroute.env", "nod.env", "parallax.env", "open-generative-ai.env"):
        assert f"OPENAI_API_KEY={generated_key}" in (etc2 / fname).read_text(encoding="utf-8")


def test_install_all_script_syntax_and_dry_run():
    # bash -n on install-all.sh, sync-provider-env.sh, and every app installer
    scripts = [REAL_APPS_DIR / "install-all.sh", REAL_APPS_DIR / "sync-provider-env.sh"] + sorted(REAL_APPS_DIR.glob("*/install.sh"))
    assert len(scripts) >= 18
    for sc in scripts:
        subprocess.run(["bash", "-n", str(sc)], check=True)

    # Dry-run all tiers
    res = subprocess.run(["bash", str(REAL_APPS_DIR / "install-all.sh"), "--dry-run"], capture_output=True, text=True, check=True)
    for app in ("blender-mcp", "astryx", "book-to-skill", "superset", "openseo", "open-notebook", "omniroute", "nod", "parallax", "open-generative-ai", "voicestudio", "appflowy", "frappe", "chatwoot", "openproject", "calcom"):
        assert f"[{app}]" in res.stdout
    assert "Syncing Assimilis shared model provider" in res.stdout
    assert "Installed: 16 | Failed: 0" in res.stdout

    # Dry-run --tier light
    res_l = subprocess.run(["bash", str(REAL_APPS_DIR / "install-all.sh"), "--tier", "light", "--dry-run"], capture_output=True, text=True, check=True)
    assert "Installed: 3 | Failed: 0" in res_l.stdout


def test_bridge_routes_registered_in_routes_py():
    routes_txt = (REPO / "server" / "api" / "routes.py").read_text(encoding="utf-8")
    for ep in ("/api/world/bridge/status", "/api/world/bridge/control", "/api/world/bridge/sync", "/api/world/bridge/provider-sync"):
        assert ep in routes_txt
