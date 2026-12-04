"""Assimilis Agent CLI Detector & One-Click Installer (Desktop & VPS).

Detects whether Claude Code (`claude`), OpenAI Codex CLI (`codex`), Antigravity CLI (`agy`),
OpenCode (`opencode`), and Hermes (`hermes`) are installed on the current machine, suggests
downloading any missing ones, and can install them on demand via whitelisted official commands.
"""
from __future__ import annotations

import logging
import os
import platform
import shutil
import subprocess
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
        return any(
            a.get("provider") == provider and a.get("connected")
            for a in oauth_pool.list_accounts()
        )
    except Exception:
        return False


def _cli_specs() -> list[dict[str, Any]]:
    home = Path.home()
    return [
        {
            "id": "claude",
            "name": "Claude Code",
            "subtitle": "Anthropic official coding CLI",
            "bins": ["claude"],
            "bundled_in_repo": False,
            "can_auto_install": True,
            "install_cmd": "npm install -g @anthropic-ai/claude-code",
            "alt_install_cmd": "curl -fsSL https://claude.ai/install.sh | bash",
            "download_url": "https://docs.anthropic.com/en/docs/claude-code/overview",
            "login_cmd": "claude login",
            "auth_check": lambda: (
                (home / ".claude" / ".credentials.json").is_file()
                or bool(os.environ.get("ANTHROPIC_API_KEY", "").strip())
                or _oauth_has("claude")
            ),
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
            "install_cmd": "bash /opt/assimilis/bin/install-agent-clis.sh --install antigravity",
            "alt_install_cmd": "Download Antigravity IDE / CLI from https://antigravity.google",
            "download_url": "https://antigravity.google",
            "login_cmd": "agy auth login",
            "auth_check": lambda: (
                (home / ".gemini" / "antigravity-cli" / "antigravity-oauth-token").is_file()
                or _oauth_has("antigravity")
            ),
        },
        {
            "id": "opencode",
            "name": "OpenCode",
            "subtitle": "Bundled in Assimilis repo (components/opencode)",
            "bins": ["opencode"],
            "bundled_in_repo": (_REPO_ROOT / "components" / "opencode" / "bin" / "opencode").is_file(),
            "can_auto_install": True,
            "install_cmd": "curl -fsSL https://opencode.ai/install | bash",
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
            "bundled_in_repo": (_REPO_ROOT / "hermes-agent").is_dir(),
            "can_auto_install": False,
            "install_cmd": "bash bin/install-cli.sh",
            "alt_install_cmd": "bash bin/install-cli.sh",
            "download_url": "https://github.com/wearecyberrock/assimilis",
            "login_cmd": "hermes setup",
            "auth_check": lambda: (home / ".hermes" / "config.yaml").is_file(),
        },
    ]


def list_clis() -> dict[str, Any]:
    """Return status, versions, auth state, and download/install suggestions for all agent CLIs."""
    items: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    has_npm = bool(shutil.which("npm"))

    for spec in _cli_specs():
        bin_path = _find_bin(spec["bins"])
        installed = bool(bin_path)
        ver = _read_version(bin_path) if installed else ""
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
            "can_auto_install": bool(spec["can_auto_install"]) and (has_npm or spec["id"] in ("opencode", "claude")),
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
        if not installed:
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
    npm = shutil.which("npm")
    if cli_id == "claude":
        if npm:
            return [npm, "install", "-g", "@anthropic-ai/claude-code"]
        return ["bash", "-lc", "curl -fsSL https://claude.ai/install.sh | bash"]
    if cli_id == "codex":
        if npm:
            return [npm, "install", "-g", "@openai/codex"]
        return None
    if cli_id == "opencode":
        script = _REPO_ROOT / "bin" / "install-agent-clis.sh"
        if script.is_file():
            return ["bash", str(script), "--install", "opencode"]
        return ["bash", "-lc", "curl -fsSL https://opencode.ai/install | bash"]
    if cli_id == "antigravity":
        script = _REPO_ROOT / "bin" / "install-agent-clis.sh"
        if script.is_file():
            return ["bash", str(script), "--install", "antigravity"]
        return None
    return None


def install_cli(cli_id: str, *, async_run: bool = False) -> tuple[int, dict[str, Any]]:
    """Install one missing CLI (or 'all_missing') using the whitelisted official installer."""
    cid = str(cli_id or "").strip().lower()
    if cid == "all_missing":
        status = list_clis()
        targets = [m["id"] for m in status.get("missing") or [] if m["id"] in ("claude", "codex", "opencode", "antigravity")]
        if not targets:
            return 200, {"ok": True, "already_installed": True, "message": "All agent CLIs are already installed.", "status": status}
        results = []
        for t in targets:
            _, res = install_cli(t, async_run=False)
            results.append(res)
        return 200, {"ok": all(r.get("ok") for r in results), "results": results, "status": list_clis()}

    if cid not in ("claude", "codex", "opencode", "antigravity"):
        return 400, {"ok": False, "error": f"Unknown CLI '{cid}'. Choose claude, codex, opencode, antigravity, or all_missing."}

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
