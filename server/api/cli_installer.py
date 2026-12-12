"""Assimilis Agent CLI Detector & One-Click Installer (Desktop & VPS).

Detects whether Claude Code (`claude`), OpenAI Codex CLI (`codex`), Antigravity CLI (`agy`),
OpenCode (`opencode`), and Hermes (`hermes`) are installed on the current machine, suggests
downloading any missing ones, and can install them on demand via whitelisted official commands.
"""
from __future__ import annotations

import json
import logging
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_REPO_ROOT = Path(__file__).resolve().parents[2]
_INSTALL_LOCK = threading.Lock()
_INSTALL_JOBS: dict[str, dict[str, Any]] = {}


def _extra_bin_dirs() -> list[Path]:
    home = Path.home()
    dirs = [
        _REPO_ROOT / "components" / "opencode" / "bin",
        _REPO_ROOT / ".tools" / "antigravity",
        _REPO_ROOT / ".venv" / ("Scripts" if os.name == "nt" else "bin"),
        Path(sys.executable).resolve().parent,
        _REPO_ROOT / "hermes-agent" / ".hermes" / "bin",
        home / ".local" / "bin",
        home / ".npm-global" / "bin",
        home / ".bun" / "bin",
        home / ".opencode" / "bin",
        home / ".antigravity" / "bin",
        home / ".claude" / "local",
        Path("/usr/local/bin"),
        Path("/usr/bin"),
    ]
    if platform.system() == "Darwin":
        dirs.extend([
            Path("/opt/homebrew/bin"),
            Path("/Applications/Antigravity.app/Contents/Resources/app/bin"),
        ])
    elif os.name == "nt":
        appdata = os.environ.get("APPDATA", "")
        localappdata = os.environ.get("LOCALAPPDATA", "")
        if appdata:
            dirs.append(Path(appdata) / "npm")
        if localappdata:
            dirs.append(Path(localappdata) / "agy" / "bin")
            dirs.append(Path(localappdata) / "Programs" / "Antigravity" / "bin")
    return dirs


def _find_bin(names: list[str]) -> str:
    ext = ".exe" if os.name == "nt" else ""
    for name in names:
        found = shutil.which(name)
        if found:
            return found
        for d in _extra_bin_dirs():
            cand = d / (name + ext)
            if cand.is_file() and os.access(cand, os.X_OK):
                return str(cand)
            if os.name == "nt":
                for suffix in (".cmd", ".bat"):
                    c2 = d / (name + suffix)
                    if c2.is_file():
                        return str(c2)
    return ""


def _read_version(bin_path: str, args: list[str] | None = None) -> str:
    if not bin_path:
        return ""
    if bin_path.lower().endswith(".py"):
        return "bundled"
    try:
        r = subprocess.run(
            [bin_path, *(args or ["--version"])],
            capture_output=True,
            text=True,
            timeout=5,
        )
        raw = (r.stdout or r.stderr or "").strip().splitlines()
        return raw[0].strip()[:100] if raw else ""
    except Exception:
        return ""


def _oauth_has(provider: str) -> bool:
    try:
        from api import oauth_pool
        norm = oauth_pool.normalize_provider(provider)
        pool = oauth_pool.list_pool()
        accts = ((pool.get("providers") or {}).get(norm) or {}).get("accounts") or []
        return any(
            str(a.get("status") or "").lower() in ("ready", "connected", "active") or bool(a.get("connected"))
            for a in accts
        )
    except Exception:
        return False


def _find_obsidian_bin() -> str:
    """Detect Obsidian Desktop across Linux, macOS, and Windows (optional GUI viewer)."""
    found = _find_bin(["obsidian", "Obsidian", "Obsidian.AppImage"])
    if found:
        return found
    sys_name = platform.system()
    home = Path.home()
    candidates: list[Path] = []
    if sys_name == "Darwin":
        candidates.append(Path("/Applications/Obsidian.app/Contents/MacOS/Obsidian"))
        candidates.append(home / "Applications" / "Obsidian.app" / "Contents" / "MacOS" / "Obsidian")
    elif os.name == "nt":
        localapp = os.environ.get("LOCALAPPDATA", "")
        if localapp:
            candidates.append(Path(localapp) / "Obsidian" / "Obsidian.exe")
            candidates.append(Path(localapp) / "Programs" / "obsidian" / "Obsidian.exe")
    else:
        candidates.extend([
            home / ".local" / "bin" / "Obsidian.AppImage",
            home / "Applications" / "Obsidian.AppImage",
            Path("/opt/Obsidian/obsidian"),
            Path("/snap/bin/obsidian"),
        ])
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return ""


def _vault_mcp_config_path() -> Path:
    return Path.home() / ".assimilis" / "mcp_config.json"


def provision_obsidian_mcp() -> dict[str, Any]:
    """Register Assimilis's direct Obsidian Vault MCP server (works on Desktop & headless VPS)
    and initialize .obsidian/ in the active vault without requiring Obsidian GUI to run."""
    mcp_script = _REPO_ROOT / "server" / "mcp" / "assimilis_hub_mcp.py"
    py_bin = sys.executable or shutil.which("python3") or "python3"
    vault_init: dict[str, Any] = {}
    try:
        from api import world_vault
        vault_init = world_vault.init_obsidian()
    except Exception as exc:
        vault_init = {"ok": False, "error": str(exc)[:200]}

    entry = {
        "command": py_bin,
        "args": [str(mcp_script)],
        "env": {
            "ASSIMILIS_HUB_AGENT": "obsidian-vault-mcp",
        },
    }

    written: list[str] = []
    targets = [_vault_mcp_config_path()]
    claude_cfg = Path.home() / ".claude.json"
    if claude_cfg.is_file():
        targets.append(claude_cfg)

    for cfg_path in targets:
        try:
            cfg_path.parent.mkdir(parents=True, exist_ok=True)
            data: dict[str, Any] = {}
            if cfg_path.is_file():
                try:
                    loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        data = loaded
                except Exception:
                    data = {}
            servers = data.get("mcpServers")
            if not isinstance(servers, dict):
                servers = {}
                data["mcpServers"] = servers
            servers["assimilis-obsidian-vault"] = entry
            tmp = cfg_path.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
            os.replace(tmp, cfg_path)
            written.append(str(cfg_path))
        except Exception as exc:
            logger.debug("obsidian-mcp config write skipped for %s: %s", cfg_path, exc)

    return {
        "ok": mcp_script.is_file(),
        "mcp_script": str(mcp_script),
        "configs_updated": written,
        "vault": vault_init,
    }


def _obsidian_mcp_configured() -> bool:
    mcp_script = _REPO_ROOT / "server" / "mcp" / "assimilis_hub_mcp.py"
    if not mcp_script.is_file():
        return False
    cfg = _vault_mcp_config_path()
    if cfg.is_file():
        try:
            data = json.loads(cfg.read_text(encoding="utf-8"))
            if isinstance(data, dict) and "assimilis-obsidian-vault" in (data.get("mcpServers") or {}):
                return True
        except Exception:
            pass
    return False


def _detect_bundled_hermes() -> str:
    """Detect Hermes CLI binary (venv/PATH) or bundled hermes-agent entry point."""
    found = _find_bin(["hermes"])
    if found:
        return found
    main_py = _REPO_ROOT / "hermes-agent" / "hermes_cli" / "main.py"
    if main_py.is_file():
        return str(main_py)
    return ""


def _hermes_config_exists() -> bool:
    candidates = [
        Path.home() / ".hermes" / "config.yaml",
        _REPO_ROOT / "data" / "home" / "config.yaml",
    ]
    hermes_home = os.environ.get("HERMES_HOME", "").strip()
    if hermes_home:
        candidates.insert(0, Path(hermes_home) / "config.yaml")
    return any(p.is_file() for p in candidates)


def _claude_cli_signed_in(home: Path) -> bool:
    """True only when Claude Code has actual Claude OAuth tokens (not just empty mcpOAuth entries)."""
    cred = home / ".claude" / ".credentials.json"
    if cred.is_file():
        try:
            data = json.loads(cred.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                oa = data.get("claudeAiOauth")
                if isinstance(oa, dict) and (oa.get("accessToken") or oa.get("refreshToken")):
                    return True
                if data.get("accessToken") or data.get("apiKey"):
                    return True
        except Exception:
            pass
    return bool(os.environ.get("ANTHROPIC_API_KEY", "").strip()) or _oauth_has("anthropic")


def _cli_specs() -> list[dict[str, Any]]:
    home = Path.home()
    is_win = os.name == "nt"
    oc_exe = "opencode.exe" if is_win else "opencode"
    oc_bundled = (_REPO_ROOT / "components" / "opencode" / "bin" / oc_exe).is_file()
    mcp_script = _REPO_ROOT / "server" / "mcp" / "assimilis_hub_mcp.py"
    return [
        {
            "id": "claude",
            "name": "Claude Code",
            "subtitle": "Anthropic official coding CLI",
            "bins": ["claude"],
            "bundled_in_repo": False,
            "can_auto_install": True,
            "install_cmd": "npm install -g @anthropic-ai/claude-code",
            "alt_install_cmd": (
                "npm install -g @anthropic-ai/claude-code"
                if is_win
                else "curl -fsSL https://claude.ai/install.sh | bash"
            ),
            "download_url": "https://docs.anthropic.com/en/docs/claude-code/overview",
            "login_cmd": "claude login",
            "auth_check": lambda: _claude_cli_signed_in(home),
        },
        {
            "id": "codex",
            "name": "OpenAI Codex CLI",
            "subtitle": "OpenAI / ChatGPT coding CLI",
            "bins": ["codex"],
            "bundled_in_repo": False,
            "can_auto_install": True,
            "install_cmd": "npm install -g @openai/codex",
            "alt_install_cmd": "npm install -g @openai/codex",
            "download_url": "https://github.com/openai/codex",
            "login_cmd": "codex login",
            "auth_check": lambda: (
                (home / ".codex" / "auth.json").is_file()
                or bool(os.environ.get("OPENAI_API_KEY", "").strip())
                or _oauth_has("chatgpt")
            ),
        },
        {
            "id": "antigravity",
            "name": "Antigravity CLI",
            "subtitle": "Google Antigravity OAuth & agy runtime",
            "bins": ["agy"],
            "bundled_in_repo": False,
            "can_auto_install": True,
            "install_cmd": (
                "Download Antigravity IDE / CLI from https://antigravity.google"
                if is_win
                else "bash /opt/assimilis/bin/install-agent-clis.sh --install antigravity"
            ),
            "alt_install_cmd": "Download Antigravity IDE / CLI from https://antigravity.google",
            "download_url": "https://antigravity.google",
            "login_cmd": "agy auth login",
            "auth_check": lambda: (
                (home / ".gemini" / "antigravity-cli" / "antigravity-oauth-token").is_file()
                or (home / ".gemini" / "google_accounts.json").is_file()
                or _oauth_has("antigravity")
            ),
        },
        {
            "id": "opencode",
            "name": "OpenCode",
            "subtitle": "Bundled in Assimilis repo (components/opencode)",
            "bins": ["opencode"],
            "bundled_in_repo": oc_bundled,
            "can_auto_install": True,
            "install_cmd": (
                "python scripts/build_components.py --only opencode"
                if is_win
                else "curl -fsSL https://opencode.ai/install | bash"
            ),
            "alt_install_cmd": "npm install -g opencode-ai",
            "download_url": "https://opencode.ai",
            "login_cmd": "Connected automatically via Assimilis",
            "auth_check": lambda: True,
        },
        {
            "id": "hermes",
            "name": "Hermes Agent",
            "subtitle": "Core Assimilis engine (hermes-agent/)",
            "bins": ["hermes"],
            "custom_detect": _detect_bundled_hermes,
            "bundled_in_repo": (_REPO_ROOT / "hermes-agent").is_dir(),
            "can_auto_install": False,
            "install_cmd": (
                "python -m pip install --no-deps -e hermes-agent"
                if is_win
                else "bash bin/install-cli.sh"
            ),
            "alt_install_cmd": (
                "python -m pip install --no-deps -e hermes-agent"
                if is_win
                else "bash bin/install-cli.sh"
            ),
            "download_url": "https://github.com/wearecyberrock/assimilis",
            "login_cmd": "hermes setup",
            "auth_check": _hermes_config_exists,
        },
        {
            "id": "obsidian-mcp",
            "name": "Obsidian Vault MCP",
            "subtitle": "Direct filesystem Vault MCP (works on Desktop & headless VPS)",
            "bins": [],
            "custom_detect": lambda: str(mcp_script) if _obsidian_mcp_configured() else "",
            "bundled_in_repo": mcp_script.is_file(),
            "can_auto_install": True,
            "install_cmd": (
                'POST /api/clis/install {"cli":"obsidian-mcp"}'
                if is_win
                else "bash bin/install-agent-clis.sh --install obsidian-mcp"
            ),
            "alt_install_cmd": 'POST /api/clis/install {"cli":"obsidian-mcp"}',
            "download_url": "https://obsidian.md",
            "login_cmd": "Configured automatically via Assimilis",
            "auth_check": lambda: mcp_script.is_file(),
        },
        {
            "id": "obsidian",
            "name": "Obsidian Desktop",
            "subtitle": "Optional Desktop Markdown viewer & obsidian:// deep-link handler",
            "bins": ["obsidian"],
            "custom_detect": _find_obsidian_bin,
            "bundled_in_repo": False,
            "can_auto_install": not is_win,
            "install_cmd": (
                "Download Obsidian from https://obsidian.md/download"
                if is_win
                else "bash bin/install-agent-clis.sh --install obsidian"
            ),
            "alt_install_cmd": "Download Obsidian from https://obsidian.md/download",
            "download_url": "https://obsidian.md/download",
            "login_cmd": "Open your Assimilis vault in Obsidian Desktop",
            "auth_check": lambda: bool(_find_obsidian_bin()),
        },
    ]


def list_clis() -> dict[str, Any]:
    """Return status, versions, auth state, and download/install suggestions for all agent CLIs."""
    items: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    has_npm = bool(shutil.which("npm"))

    for spec in _cli_specs():
        custom = spec.get("custom_detect")
        bin_path = custom() if callable(custom) else _find_bin(spec["bins"])
        installed = bool(bin_path)
        ver = (
            "direct-vault-mcp"
            if (spec["id"] == "obsidian-mcp" and installed)
            else (_read_version(bin_path) if (installed and spec["id"] != "obsidian") else ("installed" if installed else ""))
        )
        try:
            authed = bool(spec["auth_check"]())
        except Exception:
            authed = False
        job = _INSTALL_JOBS.get(spec["id"])
        item = {
            "id": spec["id"],
            "name": spec["name"],
            "subtitle": spec["subtitle"],
            "installed": installed,
            "bundled_in_repo": bool(spec["bundled_in_repo"]),
            "binary": bin_path,
            "version": ver,
            "authenticated": authed,
            "can_auto_install": bool(spec["can_auto_install"]) and (has_npm or spec["id"] in ("opencode", "claude", "obsidian", "obsidian-mcp")),
            "install_cmd": spec["install_cmd"],
            "alt_install_cmd": spec["alt_install_cmd"],
            "download_url": spec["download_url"],
            "login_cmd": spec["login_cmd"],
            "installing": bool(job and job.get("status") == "running"),
            "last_install": job,
            "suggestion": (
                ""
                if installed
                else f"{spec['name']} is not installed on this machine. Click Install or run: {spec['install_cmd']}"
            ),
        }
        items.append(item)
        if not installed and spec["id"] != "obsidian":
            missing.append({
                "id": item["id"],
                "name": item["name"],
                "install_cmd": item["install_cmd"],
                "download_url": item["download_url"],
            })

    return {
        "ok": True,
        "platform": platform.system().lower(),
        "has_npm": has_npm,
        "script_path": str(_REPO_ROOT / "bin" / "install-agent-clis.sh"),
        "clis": items,
        "missing": missing,
        "all_installed": len(missing) == 0,
    }


def _install_command_for(cli_id: str) -> list[str] | None:
    """Strict whitelist of safe official install commands per CLI id."""
    is_win = os.name == "nt"
    npm = shutil.which("npm.cmd" if is_win else "npm") or shutil.which("npm")
    if cli_id == "claude":
        if npm:
            return [npm, "install", "-g", "@anthropic-ai/claude-code"]
        return None if is_win else ["bash", "-lc", "curl -fsSL https://claude.ai/install.sh | bash"]
    if cli_id == "codex":
        if npm:
            return [npm, "install", "-g", "@openai/codex"]
        return None
    if cli_id == "opencode":
        if is_win:
            builder = _REPO_ROOT / "scripts" / "build_components.py"
            if builder.is_file():
                return [sys.executable, str(builder), "--only", "opencode"]
            if npm:
                return [npm, "install", "-g", "opencode-ai"]
            return None
        script = _REPO_ROOT / "bin" / "install-agent-clis.sh"
        if script.is_file():
            return ["bash", str(script), "--install", "opencode"]
        return ["bash", "-lc", "curl -fsSL https://opencode.ai/install | bash"]
    if cli_id == "antigravity":
        if is_win:
            return [
                sys.executable,
                "-c",
                (
                    f"import sys; sys.path.insert(0, {str(_REPO_ROOT / 'server')!r}); "
                    "from api.antigravity_stream import _find_or_provision_antigravity_bin; "
                    "p = _find_or_provision_antigravity_bin(); "
                    "assert p, 'Antigravity CLI download failed'; print('Installed:', p)"
                ),
            ]
        script = _REPO_ROOT / "bin" / "install-agent-clis.sh"
        if script.is_file():
            return ["bash", str(script), "--install", "antigravity"]
        return None
    if cli_id in ("obsidian", "obsidian-mcp"):
        if is_win:
            return None
        script = _REPO_ROOT / "bin" / "install-agent-clis.sh"
        if script.is_file():
            return ["bash", str(script), "--install", cli_id]
        return None
    return None


def install_cli(cli_id: str, *, async_run: bool = False) -> tuple[int, dict[str, Any]]:
    """Install one missing CLI (or 'all_missing') using the whitelisted official installer."""
    cid = str(cli_id or "").strip().lower()
    if cid == "obsidian-mcp":
        res = provision_obsidian_mcp()
        return (200 if res.get("ok") else 500), {**res, "cli": cid, "clis": list_clis().get("clis")}
    if cid == "all_missing":
        status = list_clis()
        targets = [m["id"] for m in status.get("missing") or [] if m["id"] in ("claude", "codex", "opencode", "antigravity", "obsidian-mcp")]
        if not targets:
            return 200, {"ok": True, "already_installed": True, "message": "All agent CLIs are already installed.", "status": status}
        results = []
        for t in targets:
            _, res = install_cli(t, async_run=False)
            results.append(res)
        return 200, {"ok": all(r.get("ok") for r in results), "results": results, "status": list_clis()}

    if cid not in ("claude", "codex", "opencode", "antigravity", "obsidian"):
        return 400, {"ok": False, "error": f"Unknown CLI '{cid}'. Choose claude, codex, opencode, antigravity, obsidian, obsidian-mcp, or all_missing."}

    cmd = _install_command_for(cid)
    if not cmd:
        return 400, {
            "ok": False,
            "cli": cid,
            "error": f"Cannot auto-install {cid} because npm is not installed on this machine. Install Node.js/npm first.",
        }

    with _INSTALL_LOCK:
        cur = _INSTALL_JOBS.get(cid)
        if cur and cur.get("status") == "running":
            return 202, {"ok": True, "cli": cid, "status": "running", "message": f"{cid} install already in progress"}
        job: dict[str, Any] = {
            "cli": cid,
            "status": "running",
            "command": " ".join(cmd),
            "started_at": time.time(),
            "finished_at": None,
            "ok": None,
            "output": "",
        }
        _INSTALL_JOBS[cid] = job

    def _run() -> dict[str, Any]:
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=240,
                env={**os.environ, "NPM_CONFIG_FUND": "false", "NPM_CONFIG_AUDIT": "false"},
            )
            out = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-4000:]
            found = _find_bin(["agy" if cid == "antigravity" else cid])
            ok = proc.returncode == 0 or bool(found)
            job.update({
                "status": "done" if ok else "failed",
                "finished_at": time.time(),
                "ok": ok,
                "returncode": proc.returncode,
                "binary": found,
                "version": _read_version(found) if found else "",
                "output": out,
            })
        except Exception as exc:
            job.update({
                "status": "failed",
                "finished_at": time.time(),
                "ok": False,
                "output": str(exc)[:1000],
            })
        return job

    if async_run:
        threading.Thread(target=_run, name=f"cli-install-{cid}", daemon=True).start()
        return 202, {"ok": True, "cli": cid, "status": "running", "job": job}

    res = _run()
    return (200 if res.get("ok") else 500), {**res, "clis": list_clis().get("clis")}
