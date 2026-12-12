"""The coding CLIs installed on this machine, as delegation agents.

Claude Code (``claude``), OpenAI Codex (``codex``) and Google Antigravity (``agy``) are not shipped with Assimilis:
they are the owner's own tools, signed in with the owner's own plans. When one is installed AND signed in on the
machine this server runs on (Desktop or VPS), it joins the Delegation Hub's loop as an agent of its own: the Manager
can hand it work, the Command Office shows its pod, and its runs stream like every other agent's.

Nothing here installs or signs in anything; detection only looks for the binary and its sign-in file. The result is
cached for a minute, so the registry can ask often.
"""
from __future__ import annotations

import os
import shutil
import threading
import time
from pathlib import Path
from typing import Any

CACHE_S = 60.0

# Registry rows (same shape as agent_registry.AGENTS). "cli" is the cli_installer id; "bins" the executable names.
ENGINE_AGENTS: list[dict[str, Any]] = [
    {
        "id": "claude",
        "label": "Claude Code",
        "icon": "claude",
        "accent": "#d97757",
        "kind": "agent",
        "category": "coding",
        "category_label": "Coding",
        "info": "Claude Code on this machine (your Claude plan): builds, edits and debugs code headless in its own folder",
        "url": "",
        "engine": True,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "cli_engine": True,
        "cli": "claude",
        "bins": ["claude"],
        "preferred_model_types": ["code", "text"],
        "aliases": ["claude-code", "claude code", "claudecode", "anthropic-cli"],
    },
    {
        "id": "codex",
        "label": "Codex",
        "icon": "codex",
        "accent": "#10a37f",
        "kind": "agent",
        "category": "coding",
        "category_label": "Coding",
        "info": "OpenAI Codex CLI on this machine (your ChatGPT plan): writes and fixes code in a sandboxed folder",
        "url": "",
        "engine": True,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "cli_engine": True,
        "cli": "codex",
        "bins": ["codex"],
        "preferred_model_types": ["code", "text"],
        "aliases": ["codex-cli", "openai-codex", "chatgpt-codex"],
    },
    {
        "id": "antigravity",
        "label": "Antigravity",
        "icon": "antigravity",
        "accent": "#4285f4",
        "kind": "agent",
        "category": "coding",
        "category_label": "Coding",
        "info": "Google Antigravity CLI (agy) on this machine: Gemini agent for code, research and long tasks",
        "url": "",
        "engine": True,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "cli_engine": True,
        "cli": "antigravity",
        "bins": ["agy"],
        "preferred_model_types": ["code", "text"],
        "aliases": ["agy", "google-antigravity", "antigravity-cli"],
    },
]
ENGINE_BY_ID: dict[str, dict[str, Any]] = {a["id"]: a for a in ENGINE_AGENTS}

_LOCK = threading.Lock()
_CACHE: dict[str, Any] = {"at": 0.0, "data": {}}


def find_bin(names: list[str]) -> str:
    """The executable for one of ``names``: $ASSIMILIS_<NAME>_BIN, PATH, then the usual user/repo folders."""
    home = Path.home()
    repo_root = Path(__file__).resolve().parents[2]
    is_win = os.name == "nt"
    suffixes = (".exe", ".cmd", ".bat", "") if is_win else ("",)
    extra_dirs: list[Path] = [
        repo_root / "components" / "opencode" / "bin",
        repo_root / ".tools" / "antigravity",
        home / ".local" / "bin",
        Path("/usr/local/bin"),
        home / ".npm-global" / "bin",
        home / ".hermes" / "tools" / "antigravity",
    ]
    if is_win:
        localapp = os.environ.get("LOCALAPPDATA", "")
        appdata = os.environ.get("APPDATA", "")
        if localapp:
            extra_dirs.insert(0, Path(localapp) / "agy" / "bin")
            extra_dirs.insert(1, Path(localapp) / "Programs" / "Antigravity" / "bin")
        if appdata:
            extra_dirs.insert(0, Path(appdata) / "npm")
    for name in names:
        env = os.environ.get(f"ASSIMILIS_{name.upper()}_BIN", "").strip()
        if env and Path(env).is_file():
            return env
        found = shutil.which(name)
        if found:
            return found
        for d in extra_dirs:
            for suf in suffixes:
                cand = d / (name + suf)
                if cand.is_file() and (is_win or os.access(cand, os.X_OK)):
                    return str(cand)
    return ""


def _signed_in(cli_id: str) -> bool:
    try:
        from api import cli_installer
        for spec in cli_installer._cli_specs():
            if spec["id"] == cli_id:
                return bool(spec["auth_check"]())
    except Exception:
        return False
    return False


def detect(*, force: bool = False) -> dict[str, dict[str, Any]]:
    """``{engine_id: {installed, signed_in, ready, binary}}`` for Claude Code, Codex and Antigravity."""
    with _LOCK:
        if not force and _CACHE["data"] and time.monotonic() - _CACHE["at"] < CACHE_S:
            return {k: dict(v) for k, v in _CACHE["data"].items()}
    out: dict[str, dict[str, Any]] = {}
    for a in ENGINE_AGENTS:
        binary = find_bin(a["bins"])
        signed = bool(binary) and _signed_in(a["cli"])
        out[a["id"]] = {"installed": bool(binary), "signed_in": signed, "ready": bool(binary) and signed, "binary": binary}
    with _LOCK:
        _CACHE.update(at=time.monotonic(), data=out)
    return {k: dict(v) for k, v in out.items()}


def forget() -> None:
    """Drop the cache (after an install or sign-in)."""
    with _LOCK:
        _CACHE.update(at=0.0, data={})


def ready_ids() -> list[str]:
    return [k for k, v in detect().items() if v["ready"]]


def is_ready(agent_id: str) -> bool:
    return agent_id in ENGINE_BY_ID and bool(detect().get(agent_id, {}).get("ready"))


def detected_agents() -> list[dict[str, Any]]:
    """Registry rows for the engines that can take work right now."""
    found = detect()
    rows = []
    for a in ENGINE_AGENTS:
        st = found.get(a["id"]) or {}
        if st.get("ready"):
            row = {k: v for k, v in a.items() if k != "bins"}
            row.update(detected=True, running=True, binary=st.get("binary", ""))
            rows.append(row)
    return rows


def status() -> list[dict[str, Any]]:
    """The engines bar: every engine Assimilis can drive and whether it can work now.

    state: ``ready`` (green), ``sign-in`` (installed, not signed in), ``missing`` (not on this machine).
    """
    found = detect()
    out = [{"id": "hermes", "label": "Hermes", "state": "ready", "accent": "#a855f7", "note": "The engine every agent runs through"}]
    oc_name = "opencode.exe" if os.name == "nt" else "opencode"
    oc = find_bin(["opencode"]) or str(Path(__file__).resolve().parents[2] / "components" / "opencode" / "bin" / oc_name)
    out.append({"id": "opencode", "label": "OpenCode", "state": "ready" if Path(oc).is_file() else "missing", "accent": "#38bdf8",
                "note": "Bundled coding agent"})
    for a in ENGINE_AGENTS:
        st = found.get(a["id"]) or {}
        state = "ready" if st.get("ready") else "sign-in" if st.get("installed") else "missing"
        note = {"ready": "Detected and signed in: in the delegation loop",
                "sign-in": "Installed, not signed in: run the sign-in once to add it to the loop",
                "missing": "Not installed on this machine"}[state]
        out.append({"id": a["id"], "label": a["label"], "state": state, "accent": a["accent"], "note": note})
    return out
