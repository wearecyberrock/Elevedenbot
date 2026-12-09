"""Regression tests for Issue #139 Phases 1, 3, and 4.

Covers:
  - Phase 1: bootstrap_local.sync_hermes_once stamp caching, valid plugin sync, and
    reconcile_stale_gateway_state dead-PID recovery.
  - Phase 3: controlplane dual 127.0.0.1 + localhost loopback origins (with strict HTTPS
    VPS preservation), case-insensitive owner username authentication, and desktop_gateway
    X-Assimilis-Session forwarding + optional unauthenticated probe handling.
  - Phase 4: fresh-install cron no-model graceful blocked_config skip and Windows pm EINVAL
    guards (pm.lock._record_install_state).
"""

from __future__ import annotations

import errno
import io
import json
import os
import sys
from pathlib import Path
from unittest import mock

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SERVER_DIR = REPO_ROOT / "server"
CONTROLPLANE_DIR = REPO_ROOT / "controlplane"
SCRIPTS_DIR = REPO_ROOT / "scripts"
HERMES_AGENT_DIR = REPO_ROOT / "hermes-agent"

for p in (SERVER_DIR, CONTROLPLANE_DIR, SCRIPTS_DIR, HERMES_AGENT_DIR):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))


class TestPhase1BootstrapAndGatewayRecovery:
    def test_sync_hermes_once_is_stamped_and_omits_missing_slack_plugins(self, tmp_path):
        import bootstrap_local

        data_dir = tmp_path / "data"
        env = bootstrap_local.build_desktop_env(
            REPO_ROOT,
            {
                "ASSIMILIS_DATA_DIR": str(data_dir),
                "ASSIMILIS_PORT": "18780",
                "ASSIMILIS_ACCOUNTS_PORT": "18793",
            },
        )
        # First pass runs sync and writes stamp
        assert bootstrap_local.sync_hermes_once(REPO_ROOT, env, quiet=True) is True
        # Second pass hits stamp cache immediately
        assert bootstrap_local.sync_hermes_once(REPO_ROOT, env, quiet=True) is False

        cfg_text = (data_dir / "home" / "config.yaml").read_text(encoding="utf-8")
        assert "hud_display" in cfg_text
        assert "agent_delegation" in cfg_text
        assert "slack-check" not in cfg_text
        assert "slack-connect" not in cfg_text

    def test_reconcile_stale_gateway_state_clears_dead_pid_and_marks_stopped(self, tmp_path):
        import bootstrap_local

        home = tmp_path / "home"
        home.mkdir()
        (home / "gateway.pid").write_text("99999999\n", encoding="utf-8")
        (home / "gateway_state.json").write_text(
            json.dumps({"gateway_state": "running", "pid": 99999999}), encoding="utf-8"
        )
        assert bootstrap_local.reconcile_stale_gateway_state(home) is True
        assert not (home / "gateway.pid").exists()
        updated = json.loads((home / "gateway_state.json").read_text(encoding="utf-8"))
        assert updated["gateway_state"] == "stopped"
        assert updated["exit_reason"] == "reconciled_stale_pid"

    def test_reconcile_stale_gateway_state_preserves_live_pid(self, tmp_path):
        import bootstrap_local

        home = tmp_path / "home"
        home.mkdir()
        my_pid = os.getpid()
        (home / "gateway.pid").write_text(f"{my_pid}\n", encoding="utf-8")
        (home / "gateway_state.json").write_text(
            json.dumps({"gateway_state": "running", "pid": my_pid}), encoding="utf-8"
        )
        assert bootstrap_local.reconcile_stale_gateway_state(home) is False
        assert (home / "gateway.pid").is_file()
        kept = json.loads((home / "gateway_state.json").read_text(encoding="utf-8"))
        assert kept["gateway_state"] == "running"


class TestPhase3AuthAndGateway:
    def _make_store_and_app(self, tmp_path, origin="http://127.0.0.1:8780"):
        import importlib.util
        import storage

        spec = importlib.util.spec_from_file_location("controlplane_api", CONTROLPLANE_DIR / "api.py")
        cp_api = importlib.util.module_from_spec(spec)
        assert spec.loader is not None
        spec.loader.exec_module(cp_api)

        store = storage.Store(tmp_path, "SHAKIRCREATOR")
        salt, pw = storage.password_hash("ValidPassword12345!")
        with store.db() as db:
            db.execute("UPDATE users SET salt=?, password_hash=? WHERE id=?", (salt, pw, store.creator_id))
        app = cp_api.Application(store, origin=origin)
        return store, app

    def _wsgi_call(self, app, method, path, *, host, origin=None, body=None):
        payload = json.dumps(body).encode("utf-8") if body is not None else b""
        env = {
            "REQUEST_METHOD": method,
            "PATH_INFO": path,
            "QUERY_STRING": "",
            "HTTP_HOST": host,
            "REMOTE_ADDR": "127.0.0.1",
            "CONTENT_TYPE": "application/json",
            "CONTENT_LENGTH": str(len(payload)),
            "wsgi.input": io.BytesIO(payload),
        }
        if origin is not None:
            env["HTTP_ORIGIN"] = origin
        status_holder = {}

        def start_response(status, headers):
            status_holder["code"] = int(status.split(" ", 1)[0])
            status_holder["headers"] = headers

        chunks = app(env, start_response)
        raw = b"".join(chunks)
        return status_holder["code"], json.loads(raw.decode("utf-8"))

    def test_case_insensitive_username_auth_preserves_canonical_name(self, tmp_path):
        store, _ = self._make_store_and_app(tmp_path)
        for variant in ("SHAKIRCREATOR", "shakircreator", "ShakirCreator", " shakircreator "):
            actor = store.authenticate(variant, "ValidPassword12345!")
            assert actor is not None, f"Failed to authenticate variant {variant!r}"
            assert actor["username"] == "SHAKIRCREATOR"
        assert store.authenticate("shakircreator", "WrongPassword12345!") is None

    def test_loopback_allows_both_127_0_0_1_and_localhost_but_blocks_external(self, tmp_path):
        _, app = self._make_store_and_app(tmp_path, origin="http://127.0.0.1:8780")
        creds = {"username": "shakircreator", "password": "ValidPassword12345!"}

        code_ip, body_ip = self._wsgi_call(
            app, "POST", "/v1/login", host="127.0.0.1:8780", origin="http://127.0.0.1:8780", body=creds
        )
        assert code_ip == 200
        assert body_ip.get("authenticated") is True

        code_lh, body_lh = self._wsgi_call(
            app, "POST", "/v1/login", host="localhost:8780", origin="http://localhost:8780", body=creds
        )
        assert code_lh == 200
        assert body_lh.get("authenticated") is True

        code_evil, _ = self._wsgi_call(
            app, "POST", "/v1/login", host="localhost:8780", origin="http://evil.example:8780", body=creds
        )
        assert code_evil == 403

    def test_vps_https_origin_still_strictly_rejects_localhost(self, tmp_path):
        _, app = self._make_store_and_app(tmp_path, origin="https://assimilis.example")
        creds = {"username": "SHAKIRCREATOR", "password": "ValidPassword12345!"}
        code, _ = self._wsgi_call(
            app, "POST", "/v1/login", host="localhost", origin="http://localhost", body=creds
        )
        assert code == 403

    def test_desktop_gateway_forwards_x_assimilis_session_and_handles_optional_probe(
        self, monkeypatch
    ):
        from api import desktop_gateway

        monkeypatch.setenv("ASSIMILIS_GATEWAY", "1")
        monkeypatch.setenv("ASSIMILIS_DESKTOP", "1")
        monkeypatch.delenv("ASSIMILIS_REQUIRE_LOGIN", raising=False)

        captured_headers = {}

        class _FakeResp:
            status = 401
            def read(self):
                return b'{"error":"authentication_required"}'
            def getheaders(self):
                return [("Content-Type", "application/json")]

        class _FakeConn:
            def __init__(self, *_a, **_kw):
                pass
            def request(self, method, sub, body=None, headers=None):
                captured_headers.clear()
                captured_headers.update(headers or {})
            def getresponse(self):
                return _FakeResp()

        monkeypatch.setattr(desktop_gateway.http.client, "HTTPConnection", _FakeConn)

        class _FakeHandler:
            client_address = ("127.0.0.1", 55555)
            def __init__(self, hdrs):
                self.headers = hdrs
                self.rfile = io.BytesIO(b"")
                self.wfile = io.BytesIO()
                self.status = None
                self.sent_headers = []
            def send_response(self, code):
                self.status = code
            def send_header(self, k, v):
                self.sent_headers.append((k, v))
            def end_headers(self):
                pass

        # 1. Optional probe from /world gets clean 200 and forwards X-Assimilis-Session
        h1 = _FakeHandler({
            "Host": "127.0.0.1:8780",
            "X-Assimilis-Session": "creator",
            "X-Assimilis-Optional-Probe": "1",
        })
        desktop_gateway.forward(h1, "GET", "/assimilis-api/v1/me")
        assert captured_headers.get("X-Assimilis-Session") == "creator"
        assert h1.status == 200
        assert json.loads(h1.wfile.getvalue().decode())["authenticated"] is False

        # 2. Normal unauthenticated call still preserves strict 401
        h2 = _FakeHandler({
            "Host": "127.0.0.1:8780",
            "X-Assimilis-Session": "creator",
        })
        desktop_gateway.forward(h2, "GET", "/assimilis-api/v1/me")
        assert h2.status == 401


class TestPhase4CronAndWindowsPmGuards:
    def test_cron_run_job_returns_blocked_config_when_no_model_configured(
        self, tmp_path, monkeypatch
    ):
        from cron import scheduler

        home = tmp_path / "fresh_home"
        home.mkdir()
        (home / "config.yaml").write_text("model:\n  default: ''\n", encoding="utf-8")
        monkeypatch.setenv("HERMES_HOME", str(home))
        monkeypatch.setenv("HOME", str(tmp_path))
        monkeypatch.delenv("HERMES_MODEL", raising=False)
        monkeypatch.setattr(scheduler, "_get_hermes_home", lambda: home)
        monkeypatch.setattr(scheduler, "_reload_dotenv_and_publish_delivery_target", lambda job: None)

        job = {
            "id": "job-fresh-1",
            "name": "Morning Brief",
            "prompt": "Summarize today",
            "model": "",
        }
        with (
            mock.patch("gateway.session_cron.current_execution", return_value=(None, "cron_test_sess", "job-fresh-1", None)),
            mock.patch("hermes_cli.config_backend.config_exists", return_value=True),
            mock.patch("hermes_cli.config_effective.load_user_config_effective", return_value={"model": {"default": ""}}),
            mock.patch("hermes_cli.anon_auth.trial_model", return_value=""),
            mock.patch("cron.jobs.mark_preflight_alerted", return_value=False),
        ):
            ok, output, final_resp, err = scheduler.run_job(job)

        assert ok is False
        assert scheduler.BLOCKED_CONFIG_MARKER in (err or "") or scheduler.BLOCKED_CONFIG_SILENT_MARKER in (err or "")
        assert "BLOCKED (configuration)" in output

    def test_pm_record_install_state_tolerates_windows_dir_utime_einval(self, tmp_path, monkeypatch):
        from pm import environments, lock, paths

        installs_dir = tmp_path / "installs"
        fake_repo = tmp_path / "repo"
        fake_repo.mkdir()
        monkeypatch.setattr(environments, "installs_root", lambda: installs_dir)
        monkeypatch.setattr(paths, "repo_root", lambda: fake_repo)

        # First call creates the record file
        lock._record_install_state()
        record = installs_dir / lock.install_owner() / "inputs" / ".project-root"
        assert record.is_file()

        # Simulate Windows os.utime(directory) raising EINVAL
        real_utime = os.utime

        def _fake_utime(path, *args, **kwargs):
            if Path(path).is_dir():
                raise OSError(errno.EINVAL, "Invalid argument")
            return real_utime(path, *args, **kwargs)

        monkeypatch.setattr(os, "utime", _fake_utime)
        # Should NOT raise OSError: [Errno 22]
        lock._record_install_state()
