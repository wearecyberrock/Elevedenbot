"""Tool handlers for Assimilis Universal Multi-Agent Delegation.

Calls the local Assimilis engine's loopback delegation door (protected by the same
server-local Bearer key as ``api/assimilis_provider.py`` or ``ASSIMILIS_HUD_TOKEN_FILE``)
with direct in-process fallback when running inside the Assimilis server process.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


def _base_origin() -> str:
    hud = os.environ.get("ASSIMILIS_HUD_URL", "").strip()
    if hud and "/api/" in hud:
        return hud.split("/api/", 1)[0].rstrip("/")
    port = os.environ.get("HERMES_WEBUI_PORT") or os.environ.get("PORT") or "8790"
    return f"http://127.0.0.1:{port}"


def _auth_token() -> str:
    for env_key in ("ASSIMILIS_PROVIDER_KEY", "ASSIMILIS_HUD_TOKEN"):
        val = os.environ.get(env_key, "").strip()
        if val:
            return val
    tf = os.environ.get("ASSIMILIS_HUD_TOKEN_FILE", "").strip()
    if tf and Path(tf).is_file():
        try:
            return Path(tf).read_text(encoding="utf-8").strip()
        except OSError:
            pass
    try:
        from api import assimilis_provider
        return assimilis_provider.key()
    except Exception:
        return ""


def _post_loopback(path: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    url = _base_origin() + path
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    tok = _auth_token()
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
        headers["X-Assimilis-Hud-Token"] = tok
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            return json.loads(resp.read().decode("utf-8", errors="replace") or "{}")
    except Exception:
        return None


def list_assimilis_agents(args: dict[str, Any], **_kwargs) -> str:
    category = str((args or {}).get("category") or "all").strip().lower()
    data = None
    try:
        from api import agent_registry
        data = agent_registry.list_registry(include_live=True)
    except Exception:
        data = _post_loopback("/api/public/agents/registry", {})
    if not isinstance(data, dict):
        return json.dumps({"ok": False, "error": "Could not reach Assimilis agent registry."})
    if category and category != "all":
        cats = [c for c in (data.get("categories") or []) if c.get("id") == category]
        agents = [a for a in (data.get("agents") or []) if a.get("category") == category]
        return json.dumps({"ok": True, "category": category, "categories": cats, "agents": agents}, indent=2)
    return json.dumps({"ok": True, **data}, indent=2)


def delegate_to_agent(args: dict[str, Any], **_kwargs) -> str:
    payload = {
        "agent": str((args or {}).get("agent") or "auto"),
        "task": str((args or {}).get("task") or ""),
        "manager": str((args or {}).get("manager") or ""),
        "orchestrate": bool((args or {}).get("orchestrate")),
        "agents": (args or {}).get("agents") if isinstance((args or {}).get("agents"), list) else None,
        "bot_name": str((args or {}).get("bot_name") or ""),
        "bots": (args or {}).get("bots") if isinstance((args or {}).get("bots"), list) else None,
        "model": str((args or {}).get("model") or ""),
        "context": str((args or {}).get("context") or ""),
        "show_panel": bool((args or {}).get("show_panel")),
        "delegated_by": "hermes",
    }
    res = _post_loopback("/api/public/agents/delegate", payload)
    if res is not None:
        return json.dumps(res, indent=2)
    try:
        from api import agent_delegation
        if payload["orchestrate"] or payload["agent"].lower() in ("team", "manager", "multi", "orchestrate"):
            out, _ = agent_delegation.orchestrate_run(
                payload["task"],
                manager=payload["manager"],
                agents=payload["agents"],
                model=payload["model"],
                context=payload["context"],
                source="hermes",
                show_panel=payload["show_panel"],
                wait=True,
            )
            return json.dumps(out, indent=2)
        out, _ = agent_delegation.delegate(
            payload["agent"],
            payload["task"],
            bot_name=payload["bot_name"],
            bots=payload["bots"],
            model=payload["model"],
            context=payload["context"],
            show_panel=payload["show_panel"],
            delegated_by="hermes",
        )
        return json.dumps(out, indent=2)
    except Exception as exc:
        return json.dumps({"ok": False, "error": f"Delegation failed: {exc}"})
