#!/usr/bin/env python3
"""Cross-platform Assimilis Source-Folder + Bot/MCP Desktop Launcher.

Shared by start.sh (macOS/Linux), start.ps1 (Windows PowerShell), and start.bat (Windows CMD):
  1. Loads optional .env from repo root (without clobbering existing environment variables).
  2. Standardizes all runtime state inside a single clean gitignored data/ folder.
  3. Performs one-pass stamp-cached sync of bundled zero-dependency Hermes plugins & skills
     (never invokes pm.sync_venv, avoiding Windows OSError [Errno 22]).
  4. Enforces single-instance protection: if Assimilis is already healthy on the configured
     port, prints the live URL and exits 0 without spawning duplicate server trees.
  5. Starts controlplane/deployment_app.py, waits for GET /__health -> 200, then launches
     server/server.py on a stable port (default 127.0.0.1:8780).
  6. Supports --mcp to launch server/mcp_server.py over stdio with zero stdout pollution.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

BUNDLED_HERMES_PLUGINS: tuple[str, ...] = (
    "hud_display",
    "assimilis_canvas",
    "assimilis_evolution",
    "hes_system",
    "agent_delegation",
    "texting-style",
    "email-drafts",
    "remote-cua",
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def load_dotenv(env_path: Path, target_env: dict[str, str]) -> None:
    """Load simple KEY=VALUE lines from .env without overriding already-set variables."""
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if not key:
            continue
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        if key not in target_env or not target_env[key]:
            target_env[key] = val


def compute_deps_hash(repo_root: Path) -> str:
    h = hashlib.sha256(b"assimilis-deps-v3\n")
    for rel in ("server/requirements.txt", "hermes-agent/pyproject.toml"):
        p = repo_root / rel
        if p.is_file():
            h.update(rel.encode("utf-8"))
            h.update(p.read_bytes())
    return h.hexdigest()


def build_desktop_env(repo_root: Path, base_env: dict[str, str] | None = None, *, port_override: int | None = None) -> dict[str, str]:
    env = dict(os.environ if base_env is None else base_env)
    load_dotenv(repo_root / ".env", env)

    raw_data = env.get("ASSIMILIS_DATA_DIR") or env.get("ASSIMILIS_HOME") or str(repo_root / "data")
    data_dir = Path(raw_data)
    if not data_dir.is_absolute():
        data_dir = (repo_root / data_dir).resolve()

    host = env.get("ASSIMILIS_HOST") or env.get("HERMES_WEBUI_HOST") or "127.0.0.1"
    port = str(port_override or env.get("ASSIMILIS_PORT") or env.get("PORT") or env.get("HERMES_WEBUI_PORT") or "8780")
    accounts_port = str(env.get("ASSIMILIS_ACCOUNTS_PORT") or "8793")

    hermes_home = Path(env.get("HERMES_HOME") or (data_dir / "home"))
    if not hermes_home.is_absolute():
        hermes_home = (repo_root / hermes_home).resolve()
    webui_state = Path(env.get("HERMES_WEBUI_STATE_DIR") or (hermes_home / "webui"))
    accounts_state = Path(env.get("ASSIMILIS_ACCOUNTS_STATE") or (data_dir / "accounts"))

    # Create clean standard folder layout inside data/
    for d in (
        data_dir,
        data_dir / "logs",
        data_dir / "memory",
        data_dir / "sessions",
        hermes_home,
        hermes_home / "plugins",
        webui_state,
        accounts_state,
    ):
        d.mkdir(parents=True, exist_ok=True)
    if os.name != "nt":
        try:
            os.chmod(accounts_state, 0o700)
        except OSError:
            pass

    env.update({
        "ASSIMILIS_DATA_DIR": str(data_dir),
        "ASSIMILIS_HOME": str(data_dir),
        "ASSIMILIS_DESKTOP": env.get("ASSIMILIS_DESKTOP", "1"),
        "ASSIMILIS_DESKTOP_LOCAL": env.get("ASSIMILIS_DESKTOP_LOCAL", "1"),
        "ASSIMILIS_GATEWAY": env.get("ASSIMILIS_GATEWAY", "1"),
        "ASSIMILIS_HOST": host,
        "ASSIMILIS_PORT": port,
        "ASSIMILIS_ACCOUNTS_PORT": accounts_port,
        "ASSIMILIS_ACCOUNTS_URL": f"http://127.0.0.1:{accounts_port}",
        "ASSIMILIS_ACCOUNTS_STATE": str(accounts_state),
        "ASSIMILIS_HES_DIR": str(accounts_state / "hes"),
        "ASSIMILIS_ORIGIN": env.get("ASSIMILIS_ORIGIN") or f"http://127.0.0.1:{port}",
        "ASSIMILIS_HES": env.get("ASSIMILIS_HES", "1"),
        "ASSIMILIS_WAHGWAN_HUB": env.get("ASSIMILIS_WAHGWAN_HUB", "1"),
        "ASSIMILIS_HUD_URL": f"http://127.0.0.1:{port}/api/public/hud/summon",
        "ASSIMILIS_HUD_TOKEN_FILE": str(webui_state / "hud_token"),
        "HERMES_HOME": str(hermes_home),
        "HERMES_WEBUI_HOST": host,
        "HERMES_WEBUI_PORT": port,
        "HERMES_WEBUI_STATE_DIR": str(webui_state),
        "HERMES_WEBUI_AGENT_DIR": str(repo_root / "hermes-agent"),
        "HERMES_WEBUI_PYTHON": sys.executable,
        "HERMES_WEBUI_BOT_NAME": env.get("HERMES_WEBUI_BOT_NAME", "Assimilis"),
        "HERMES_WEBUI_CSP_FRAME_EXTRA": env.get(
            "HERMES_WEBUI_CSP_FRAME_EXTRA",
            "https://*.youtube.com https://*.youtube-nocookie.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
        ),
        "HERMES_DISABLE_LAZY_INSTALLS": "1",
        "PYTHONUNBUFFERED": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONUTF8": "1",
        "PYTHONIOENCODING": "utf-8",
    })

    # Wire built in-repo agents automatically when present
    exe = "opencode.exe" if os.name == "nt" else "opencode"
    oc_bin = repo_root / "components" / "opencode" / "bin" / exe
    if oc_bin.is_file():
        env.setdefault("ASSIMILIS_CODE_BIN", str(oc_bin))
    omb_dir = repo_root / "components" / "openmausbot"
    if (omb_dir / "dist-server" / "index.js").is_file():
        env.setdefault("ASSIMILIS_MAUSBOT_DIR", str(omb_dir))
    od_dir = repo_root / "components" / "opendesign"
    if (od_dir / "apps" / "daemon" / "dist" / "cli.js").is_file():
        env.setdefault("ASSIMILIS_OPENDESIGN_HOME", str(od_dir))
    t3_entry = repo_root / "components" / "t3code" / "apps" / "server" / "dist" / "bin.mjs"
    if t3_entry.is_file():
        env.setdefault("ASSIMILIS_T3CODE_ENTRY", str(t3_entry))
    return env


def _plugins_fingerprint(repo_root: Path) -> str:
    h = hashlib.sha256()
    h.update(",".join(BUNDLED_HERMES_PLUGINS).encode("utf-8"))
    plugins_root = repo_root / "server" / "hermes-plugins"
    if plugins_root.is_dir():
        for name in sorted(os.listdir(plugins_root)):
            manifest = plugins_root / name / "plugin.yaml"
            if manifest.is_file():
                h.update(name.encode("utf-8"))
                h.update(manifest.read_bytes())
    return h.hexdigest()


def sync_hermes_once(repo_root: Path, env: dict[str, str], *, force: bool = False, quiet: bool = False) -> bool:
    """Single-pass stamp-cached plugin + skill + config.yaml sync (never invokes pm.sync_venv)."""
    hermes_home = Path(env["HERMES_HOME"])
    stamp_file = hermes_home / ".assimilis-bootstrap.sha256"
    cfg_path = hermes_home / "config.yaml"
    fp = _plugins_fingerprint(repo_root)

    if not force and stamp_file.is_file() and cfg_path.is_file():
        try:
            if stamp_file.read_text(encoding="utf-8").strip() == fp:
                return False
        except OSError:
            pass

    # 1. Copy only valid bundled plugins (those with plugin.yaml; skips nonexistent slack-check/slack-connect)
    plugins_src = repo_root / "server" / "hermes-plugins"
    plugins_dst = hermes_home / "plugins"
    plugins_dst.mkdir(parents=True, exist_ok=True)
    if plugins_src.is_dir():
        for entry in sorted(plugins_src.iterdir()):
            if not entry.is_dir() or not (entry / "plugin.yaml").is_file():
                continue
            dst = plugins_dst / entry.name
            if dst.exists():
                shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(entry, dst, dirs_exist_ok=True)

    # 2. Ensure bundled plugins are enabled in config.yaml without calling hermes_cli.main / pm.sync_venv
    try:
        import yaml  # type: ignore

        data: dict = {}
        if cfg_path.is_file():
            loaded = yaml.safe_load(cfg_path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
        plugins_cfg = data.get("plugins")
        if not isinstance(plugins_cfg, dict):
            plugins_cfg = {}
            data["plugins"] = plugins_cfg
        enabled = list(plugins_cfg.get("enabled") or []) if isinstance(plugins_cfg.get("enabled"), list) else []
        disabled = set(plugins_cfg.get("disabled") or []) if isinstance(plugins_cfg.get("disabled"), list) else set()
        for name in BUNDLED_HERMES_PLUGINS:
            if name not in enabled and name not in disabled:
                enabled.append(name)
        plugins_cfg["enabled"] = enabled
        tmp = cfg_path.with_name(f".config.yaml.tmp.{os.getpid()}")
        tmp.write_text(yaml.safe_dump(data, sort_keys=False, allow_unicode=True), encoding="utf-8")
        os.replace(tmp, cfg_path)
    except Exception as exc:
        if not quiet:
            print(f"[assimilis] note: could not update config.yaml plugins: {exc}", file=sys.stderr)

    # 3. Sync bundled skills quietly (in-process if importable, never fatal)
    agent_dir = str(repo_root / "hermes-agent")
    old_home = os.environ.get("HERMES_HOME")
    try:
        os.environ["HERMES_HOME"] = str(hermes_home)
        if agent_dir not in sys.path:
            sys.path.insert(0, agent_dir)
        from tools.skills_sync import sync_skills  # type: ignore

        sync_skills(quiet=True)
    except Exception:
        pass
    finally:
        if old_home is None:
            os.environ.pop("HERMES_HOME", None)
        else:
            os.environ["HERMES_HOME"] = old_home

    # 4. Write stamp atomically
    tmp_stamp = stamp_file.with_name(f".assimilis-bootstrap.tmp.{os.getpid()}")
    tmp_stamp.write_text(fp + "\n", encoding="utf-8")
    os.replace(tmp_stamp, stamp_file)
    return True


def probe_http_ok(url: str, timeout: float = 1.5) -> bool:
    try:
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return 200 <= resp.status < 300
    except (urllib.error.URLError, OSError, TimeoutError):
        return False


def wait_for_health(url: str, *, proc: subprocess.Popen | None = None, timeout_s: float = 20.0, interval_s: float = 0.25) -> bool:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc is not None and proc.poll() is not None:
            return False
        if probe_http_ok(url, timeout=1.5):
            return True
        time.sleep(interval_s)
    return False


def ensure_owner_account(repo_root: Path, env: dict[str, str], *, non_interactive: bool = False) -> bool:
    acct_db = Path(env["ASSIMILIS_ACCOUNTS_STATE"]) / "accounts.sqlite"
    if acct_db.is_file():
        return True
    init_pw = env.get("ASSIMILIS_INIT_PASSWORD", "").strip()
    cli = repo_root / "controlplane" / "accounts_cli.py"
    if not cli.is_file():
        return False
    if init_pw:
        res = subprocess.run(
            [sys.executable, str(cli), "--state", env["ASSIMILIS_ACCOUNTS_STATE"], "init-creator", "--password-stdin"],
            cwd=str(repo_root / "controlplane"),
            env=env,
            input=(init_pw + "\n").encode("utf-8"),
            check=False,
        )
        return res.returncode == 0
    if non_interactive or not sys.stdin.isatty():
        return False
    print("First run: set your Assimilis owner password (12+ characters, username: SHAKIRCREATOR).")
    res = subprocess.run(
        [sys.executable, str(cli), "--state", env["ASSIMILIS_ACCOUNTS_STATE"], "init-creator"],
        cwd=str(repo_root / "controlplane"),
        env=env,
        check=False,
    )
    return res.returncode == 0


def run_mcp(repo_root: Path, env: dict[str, str], extra_args: list[str]) -> int:
    sync_hermes_once(repo_root, env, quiet=True)
    mcp_script = repo_root / "server" / "mcp_server.py"
    cmd = [sys.executable, str(mcp_script), *extra_args]
    res = subprocess.run(cmd, cwd=str(repo_root / "server"), env=env)
    return res.returncode


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        try:
            import ctypes
            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
            handle = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
            if not handle:
                return False
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


def reconcile_stale_gateway_state(hermes_home: Path) -> bool:
    """Reconcile stale gateway_state.json ('running') when its local PID is dead.

    Returns True if stale state was cleaned up.
    """
    pid_file = hermes_home / "gateway.pid"
    state_file = hermes_home / "gateway_state.json"
    pid: int | None = None
    if pid_file.is_file():
        try:
            raw = pid_file.read_text(encoding="utf-8").strip()
            pid = int(json.loads(raw)["pid"]) if raw.startswith("{") else int(raw)
        except Exception:
            pid = None
    state_data: dict | None = None
    if state_file.is_file():
        try:
            loaded = json.loads(state_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                state_data = loaded
                if pid is None and isinstance(loaded.get("pid"), int):
                    pid = loaded["pid"]
        except Exception:
            state_data = None
    if pid is not None and _pid_alive(pid):
        return False
    changed = False
    if pid_file.is_file():
        try:
            pid_file.unlink()
            changed = True
        except OSError:
            pass
    if state_data and str(state_data.get("gateway_state") or "").lower() == "running":
        state_data["gateway_state"] = "stopped"
        state_data["exit_reason"] = "reconciled_stale_pid"
        state_data["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        try:
            tmp = state_file.with_name(f".gateway_state.tmp.{os.getpid()}")
            tmp.write_text(json.dumps(state_data, indent=2), encoding="utf-8")
            os.replace(tmp, state_file)
            changed = True
        except OSError:
            pass
    return changed


def ensure_obsidian_mcp_once(repo_root: Path, env: dict[str, str], *, quiet: bool = False) -> bool:
    """Auto-provision Assimilis Obsidian Vault MCP on first run (never clobbers existing ~/.claude.json entries)."""
    server_dir = str(repo_root / "server")
    if server_dir not in sys.path:
        sys.path.insert(0, server_dir)
    old_data = os.environ.get("ASSIMILIS_DATA_DIR")
    old_home = os.environ.get("HERMES_HOME")
    try:
        os.environ["ASSIMILIS_DATA_DIR"] = env["ASSIMILIS_DATA_DIR"]
        os.environ["HERMES_HOME"] = env["HERMES_HOME"]
        from api import cli_installer  # type: ignore

        if cli_installer._obsidian_mcp_configured():
            return False
        res = cli_installer.provision_obsidian_mcp()
        if res.get("ok") and not quiet:
            print("[assimilis] Provisioned Obsidian Vault MCP", flush=True)
        return bool(res.get("ok"))
    except Exception as exc:
        if not quiet:
            print(f"[assimilis] note: Obsidian Vault MCP auto-provision skipped: {exc}", file=sys.stderr)
        return False
    finally:
        if old_data is None:
            os.environ.pop("ASSIMILIS_DATA_DIR", None)
        else:
            os.environ["ASSIMILIS_DATA_DIR"] = old_data
        if old_home is None:
            os.environ.pop("HERMES_HOME", None)
        else:
            os.environ["HERMES_HOME"] = old_home


def ensure_components_ready_at_start(
    repo_root: Path,
    env: dict[str, str],
    *,
    quiet: bool = False,
) -> bool:
    """Build or fetch any missing/stale bundled agent components up front before server launch."""
    if env.get("ASSIMILIS_SKIP_COMPONENT_BUILD", "").strip().lower() in ("1", "true", "yes"):
        return False
    builder_script = repo_root / "scripts" / "build_components.py"
    if not builder_script.is_file():
        return False
    try:
        scripts_dir = str(repo_root / "scripts")
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        import build_components  # type: ignore

        pending = build_components.missing_or_stale_components(repo_root)
        if not pending:
            if not quiet:
                print("[assimilis] All bundled agents ready.", flush=True)
            return True
        if not quiet:
            print(
                f"[assimilis] Preparing missing/stale bundled agents at startup: {', '.join(pending)}",
                flush=True,
            )
        results = build_components.build_components(
            repo_root,
            only=pending,
            data_dir=Path(env["ASSIMILIS_DATA_DIR"]),
            quiet=quiet,
        )
        failed = [r for r in results if r.status == "failed"]
        if failed and not quiet:
            print(
                "[assimilis] warning: some agents could not be prepared: "
                + ", ".join(f"{r.component} ({r.message})" for r in failed),
                file=sys.stderr,
                flush=True,
            )
        return not failed
    except Exception as exc:
        if not quiet:
            print(f"[assimilis] warning: component preparation failed: {exc}", file=sys.stderr)
        return False


def start_component_builder_if_needed(
    repo_root: Path,
    env: dict[str, str],
    logs_dir: Path,
) -> tuple[subprocess.Popen | None, Any]:
    """Launch scripts/build_components.py in the background if any bundled agent component is missing/stale."""
    if env.get("ASSIMILIS_SKIP_COMPONENT_BUILD", "").strip().lower() in ("1", "true", "yes"):
        return None, None
    builder_script = repo_root / "scripts" / "build_components.py"
    if not builder_script.is_file():
        return None, None
    try:
        scripts_dir = str(repo_root / "scripts")
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        import build_components  # type: ignore

        pending = build_components.missing_or_stale_components(repo_root)
        if not pending:
            return None, None
        print(
            f"[assimilis] Building missing/stale agent components in background: {', '.join(pending)} "
            f"(logs: {logs_dir / 'component_builds.log'})",
            flush=True,
        )
        log_fp = open(logs_dir / "component_builds.log", "ab")
        proc = subprocess.Popen(
            [sys.executable, str(builder_script)],
            cwd=str(repo_root),
            env=env,
            stdout=log_fp,
            stderr=log_fp,
        )
        return proc, log_fp
    except Exception as exc:
        print(f"[assimilis] warning: could not launch component builder: {exc}", file=sys.stderr)
        return None, None


def run_desktop(
    repo_root: Path,
    env: dict[str, str],
    *,
    no_accounts: bool = False,
    non_interactive: bool = False,
    no_build: bool = False,
) -> int:
    host = env["ASSIMILIS_HOST"]
    port = env["ASSIMILIS_PORT"]
    probe_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    health_url = f"http://{probe_host}:{port}/api/health/agent"

    # Single-instance guard: never stack duplicate overlapping servers on the same port
    if probe_http_ok(health_url, timeout=1.5):
        print(f"Assimilis is already running at http://{probe_host}:{port}/world")
        return 0

    sync_hermes_once(repo_root, env)
    ensure_obsidian_mcp_once(repo_root, env)
    reconcile_stale_gateway_state(Path(env["HERMES_HOME"]))

    bg_build = env.get("ASSIMILIS_BACKGROUND_BUILD", "").strip().lower() in ("1", "true", "yes")
    if not no_build and not bg_build:
        ensure_components_ready_at_start(repo_root, env)

    accounts_proc: subprocess.Popen | None = None
    builder_proc: subprocess.Popen | None = None
    logs_dir = Path(env["ASSIMILIS_DATA_DIR"]) / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)
    accounts_log_fp = None
    builder_log_fp = None

    def _shutdown(*_args) -> None:
        nonlocal accounts_proc, builder_proc
        for proc_name, proc in (("accounts", accounts_proc), ("builder", builder_proc)):
            if proc is not None and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=5)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass
        accounts_proc = None
        builder_proc = None

    try:
        if not no_accounts and (repo_root / "controlplane" / "deployment_app.py").is_file():
            if ensure_owner_account(repo_root, env, non_interactive=non_interactive):
                accounts_log_fp = open(logs_dir / "accounts.log", "ab")
                accounts_proc = subprocess.Popen(
                    [sys.executable, "deployment_app.py"],
                    cwd=str(repo_root / "controlplane"),
                    env=env,
                    stdout=accounts_log_fp,
                    stderr=accounts_log_fp,
                )
                acct_health = f"http://127.0.0.1:{env['ASSIMILIS_ACCOUNTS_PORT']}/__health"
                if not wait_for_health(acct_health, proc=accounts_proc, timeout_s=20.0):
                    print(f"[assimilis] warning: accounts service did not report healthy on {acct_health}", file=sys.stderr)

        signal.signal(signal.SIGTERM, lambda s, f: (_shutdown(), sys.exit(0)))
        print(f"Assimilis World: http://{probe_host}:{port}/world  (also http://localhost:{port}/world)")
        print(f"Data folder:     {env['ASSIMILIS_DATA_DIR']}")
        server_proc = subprocess.Popen(
            [sys.executable, "server.py"],
            cwd=str(repo_root / "server"),
            env=env,
        )
        if not no_build and bg_build:
            builder_proc, builder_log_fp = start_component_builder_if_needed(repo_root, env, logs_dir)
        try:
            return server_proc.wait()
        except KeyboardInterrupt:
            server_proc.terminate()
            try:
                server_proc.wait(timeout=8)
            except subprocess.TimeoutExpired:
                server_proc.kill()
            return 0
    finally:
        _shutdown()
        if accounts_log_fp is not None:
            accounts_log_fp.close()
        if builder_log_fp is not None:
            builder_log_fp.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Assimilis Source-Folder + Bot/MCP Launcher")
    parser.add_argument("--mcp", action="store_true", help="Launch Assimilis stdio MCP server (server/mcp_server.py)")
    parser.add_argument("--port", type=int, default=None, help="Override server port (default 8780)")
    parser.add_argument("--sync-only", action="store_true", help="Only prepare data/ and sync Hermes plugins/skills")
    parser.add_argument("--no-accounts", action="store_true", help="Start server.py without controlplane/deployment_app.py")
    parser.add_argument("--no-build", action="store_true", help="Skip background component builds on startup")
    parser.add_argument("--non-interactive", action="store_true", help="Do not prompt interactively for owner password")
    parser.add_argument("--print-deps-hash", action="store_true", help="Print SHA-256 of requirements files and exit")
    args, extra = parser.parse_known_args(argv)

    if args.print_deps_hash:
        print(compute_deps_hash(REPO_ROOT))
        return 0

    env = build_desktop_env(REPO_ROOT, port_override=args.port)
    if args.sync_only:
        sync_hermes_once(REPO_ROOT, env)
        ensure_obsidian_mcp_once(REPO_ROOT, env)
        if not args.no_build:
            ensure_components_ready_at_start(REPO_ROOT, env)
        return 0
    if args.mcp:
        return run_mcp(REPO_ROOT, env, extra)
    return run_desktop(
        REPO_ROOT,
        env,
        no_accounts=args.no_accounts,
        non_interactive=args.non_interactive,
        no_build=args.no_build,
    )


if __name__ == "__main__":
    raise SystemExit(main())
