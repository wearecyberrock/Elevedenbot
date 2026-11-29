"""Ollama as an option: a setup script run by hand (deploy/vps/setup-ollama.sh), never by the VPS deploy, and connected
by itself wherever it runs, e.g. the desktop (api/ollama_local.py)."""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "deploy" / "vps" / "setup-ollama.sh"
sys.path.insert(0, str(ROOT / "server"))


def _bin(d: Path, name: str, body: str):
    p = d / name
    p.write_text("#!/usr/bin/env bash\n" + body)
    p.chmod(0o755)


@pytest.fixture
def fake(tmp_path):
    """Stand-ins for ollama, curl and systemctl: nothing is installed, everything is logged."""
    b = tmp_path / "bin"
    b.mkdir()
    st = tmp_path / "state"
    st.mkdir()
    (st / "version").write_text("0.12.0")
    (st / "models").write_text("")
    log = tmp_path / "log"
    _bin(b, "ollama", f"""echo "ollama $*" >> {log}
case "$1" in
  --version) echo "ollama version is $(cat {st}/version)";;
  list) echo "NAME ID SIZE MODIFIED"; while read -r m; do [ -n "$m" ] && echo "$m abc 1GB now"; done < {st}/models;;
  pull) echo "$2" >> {st}/models;;
esac
""")
    _bin(b, "systemctl", f'echo "systemctl $*" >> {log}\n')
    _bin(b, "curl", f"""echo "curl $*" >> {log}
for a in "$@"; do case "$a" in
  https://ollama.com/install.sh) out=""; prev=""; for x in "$@"; do [ "$prev" = "-o" ] && out="$x"; prev="$x"; done
    printf 'echo 0.15.2 > {st}/version\\n' > "$out"; exit 0;;
  http://127.0.0.1:11434/api/version) exit 0;;
esac; done
exit 0
""")
    env = dict(os.environ, PATH=f"{b}:{os.environ['PATH']}", ASSIMILIS_SYSTEMD_DIR=str(tmp_path / "units"))
    (tmp_path / "units").mkdir()
    return {"env": env, "log": log, "state": st, "units": tmp_path / "units"}


def run(fake, **extra):
    env = dict(fake["env"], **extra)
    return subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=60)


def test_installs_or_updates_keeps_it_private_and_pulls_models_once(fake):
    r = run(fake, ASSIMILIS_OLLAMA_MODELS="llama3.2:1b qwen2.5-coder:1.5b")
    assert r.returncode == 0, r.stdout + r.stderr
    log = fake["log"].read_text()
    assert "https://ollama.com/install.sh" in log              # 0.12.0 is older than Codex needs: updated
    assert (fake["state"] / "version").read_text().strip() == "0.15.2"
    dropin = (fake["units"] / "ollama.service.d" / "assimilis.conf").read_text()
    assert "OLLAMA_HOST=127.0.0.1:11434" in dropin and "OLLAMA_MAX_LOADED_MODELS=1" in dropin
    assert "OLLAMA_KEEP_ALIVE=5m" in dropin
    assert "systemctl restart ollama" in log
    assert (fake["state"] / "models").read_text().split() == ["llama3.2:1b", "qwen2.5-coder:1.5b"]
    # again: nothing to install, nothing to pull
    fake["log"].write_text("")
    r = run(fake, ASSIMILIS_OLLAMA_MODELS="llama3.2:1b qwen2.5-coder:1.5b")
    assert r.returncode == 0
    log = fake["log"].read_text()
    assert "install.sh" not in log and "ollama pull" not in log
    assert "already here" in r.stdout


def test_picks_models_for_the_servers_memory_and_can_be_turned_off(fake):
    r = run(fake)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "GB memory" in r.stdout and "models:" in r.stdout
    assert (fake["state"] / "models").read_text().strip()      # something sized for this machine was pulled
    fake["log"].write_text("")
    r = run(fake, ASSIMILIS_OLLAMA="0")
    assert r.returncode == 0 and "skipped" in r.stdout and fake["log"].read_text() == ""


def test_the_vps_deploy_never_installs_ollama():
    # Ollama is an option for the desktop, not something the VPS gets (owner, 2026-11-29)
    deploy = (ROOT / "deploy" / "vps" / "deploy.sh").read_text()
    assert "setup-ollama" not in deploy and "ollama" not in deploy.lower()


def test_a_running_ollama_is_connected_without_changing_the_default_model(tmp_path, monkeypatch):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            out = json.dumps({"models": [{"name": "llama3.2:1b"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    from api import ollama_local
    applied = {}
    monkeypatch.setenv("ASSIMILIS_OLLAMA_URL", f"http://127.0.0.1:{srv.server_address[1]}")
    monkeypatch.setattr(ollama_local, "_configured", lambda: "")
    import api.onboarding as onboarding
    monkeypatch.setattr(onboarding, "apply_self_hosted_provider_setup", lambda body: applied.update(body) or {"ok": True})
    try:
        res = ollama_local.ensure_connected(force=True)
    finally:
        srv.shutdown()
    assert res["connected_now"] and res["models"] == ["llama3.2:1b"]
    assert applied["provider"] == "ollama" and applied["activate"] is False      # the default chat model stays
    assert applied["base_url"].endswith("/v1")
    monkeypatch.setenv("ASSIMILIS_OLLAMA_URL", "http://127.0.0.1:9")                # nothing there: no cost, no change
    assert ollama_local.ensure_connected(force=True)["running"] is False
