"""Owner-level Agent Reach bridge for Assimilis WebUI.
Executes sandboxed agent-reach CLI actions and returns structured JSON telemetry.
"""
from __future__ import annotations

import json
import logging
import re
import subprocess
from typing import Any, Dict, List, Optional

logger = logging.getLogger("assimilis.agent_reach")
AGENT_REACH_BIN = "/usr/local/bin/agent-reach"

VALID_CHANNELS = frozenset({
    "github", "twitter", "youtube", "reddit", "facebook", "instagram",
    "bilibili", "xiaohongshu", "linkedin", "boss", "v2ex", "xueqiu",
    "xiaoyuzhou", "web"
})

VALID_COMMANDS = frozenset({
    "doctor", "channels", "browser", "read", "check", "add", "remove", "setup"
})

def _run_cmd(args: List[str], timeout: int = 35) -> Dict[str, Any]:
    try:
        res = subprocess.run(
            [AGENT_REACH_BIN] + args,
            capture_output=True,
            text=True,
            timeout=timeout
        )
        raw = res.stdout.strip()
        if raw:
            try:
                data = json.loads(raw)
                return data
            except json.JSONDecodeError:
                return {
                    "ok": res.returncode == 0,
                    "raw_text": raw,
                    "error": res.stderr.strip() if res.returncode != 0 else None
                }
        return {
            "ok": res.returncode == 0,
            "error": res.stderr.strip() or ("Command exited with code " + str(res.returncode))
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Agent Reach timed out after {timeout}s"}
    except Exception as e:
        return {"ok": False, "error": str(e)[:1200]}

def doctor() -> Dict[str, Any]:
    return _run_cmd(["doctor"], timeout=15)

def channels() -> Dict[str, Any]:
    return _run_cmd(["channels"], timeout=15)

def browser_status() -> Dict[str, Any]:
    return _run_cmd(["browser", "status"], timeout=10)

def overview() -> Dict[str, Any]:
    doc = doctor()
    chans = channels()
    brw = browser_status()
    return {
        "ok": True,
        "doctor": doc,
        "channels": chans,
        "browser": brw
    }

def query(body: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(body, dict):
        return {"ok": False, "error": "Invalid payload format: expected object"}

    action = str(body.get("action", "read")).strip().lower()
    
    if action == "read":
        url = str(body.get("url") or body.get("target") or "").strip()
        if not url:
            return {"ok": False, "error": "URL or target is required for read"}
        # Basic sanity check on URL or path
        if not (url.startswith("http://") or url.startswith("https://") or "/" in url):
            return {"ok": False, "error": "Target must be a valid URL or identifier (e.g. owner/repo)"}
        cmd = ["read", url]
        backend = body.get("backend")
        if backend and isinstance(backend, str):
            cmd.extend(["--backend", backend.strip()])
        return _run_cmd(cmd, timeout=45)

    channel = str(body.get("channel", "")).strip().lower()
    if not channel or channel not in VALID_CHANNELS:
        return {"ok": False, "error": f"Invalid channel: {channel}. Valid: {sorted(VALID_CHANNELS)}"}

    cmd = [channel, action]
    target = body.get("query") or body.get("target") or body.get("username")
    if target is not None:
        cmd.append(str(target).strip())

    limit = body.get("limit")
    if limit is not None:
        try:
            l_int = max(1, min(50, int(limit)))
            cmd.extend(["--limit", str(l_int)])
        except (ValueError, TypeError):
            pass

    backend = body.get("backend")
    if backend and isinstance(backend, str):
        cmd.extend(["--backend", backend.strip()])

    extra = body.get("params") or body.get("args")
    if isinstance(extra, dict):
        for k, v in extra.items():
            if re.match(r"^[a-zA-Z0-9_-]+$", k) and v is not None:
                cmd.extend([f"--{k}", str(v)])

    timeout = min(60, max(5, int(body.get("timeout") or 35)))
    return _run_cmd(cmd, timeout=timeout)

def check_channel(body: Dict[str, Any]) -> Dict[str, Any]:
    channel = str(body.get("channel", "")).strip().lower()
    cmd = ["check"]
    if channel and channel in VALID_CHANNELS:
        cmd.append(channel)
    return _run_cmd(cmd, timeout=30)

def manage_channel(body: Dict[str, Any]) -> Dict[str, Any]:
    cmd_name = str(body.get("command", "")).strip().lower()
    channel = str(body.get("channel", "")).strip().lower()
    if cmd_name not in ("add", "remove", "setup"):
        return {"ok": False, "error": f"Invalid manage command: {cmd_name}"}
    if not channel or channel not in VALID_CHANNELS:
        return {"ok": False, "error": f"Invalid channel: {channel}"}
    return _run_cmd([cmd_name, channel], timeout=90)
