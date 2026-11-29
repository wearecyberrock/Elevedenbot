"""Tool handlers for Assimilis Universal Multi-Agent Delegation.

Calls the local Assimilis engine's loopback delegation door (protected by the same
server-local Bearer key as ``api/assimilis_provider.py`` or ``ASSIMILIS_HUD_TOKEN_FILE``)
with a direct in-process call when it runs inside the Assimilis server process. Handoffs go through the agent
hub (api/agent_hub.py): submit returns the run id at once and the agent checks back, so a slow agent is never
started twice.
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


def _post_loopback(path: str, payload: dict[str, Any], timeout: float = 120) -> dict[str, Any] | None:
    url = _base_origin() + path
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    tok = _auth_token()
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
        headers["X-Assimilis-Hud-Token"] = tok
    headers["X-Assimilis-Hub-Agent"] = "hermes"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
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


def _current_run(kwargs: dict[str, Any]) -> str:
    """The hub run this Hermes agent is working on: hub agents run with session id 'hub-<run id>[-role]'."""
    sid = str(kwargs.get("session_id") or kwargs.get("task_id") or "")
    if sid.startswith("hub-hub_"):
        return sid[4:4 + 16]
    return ""


def _hub(payload: dict[str, Any], timeout: float = 150) -> dict[str, Any]:
    res = _post_loopback("/api/public/agents/hub", payload, timeout=timeout)
    if res is not None:
        return res
    try:  # inside the Assimilis server process: call the hub directly (never a second submit after a timeout)
        from api import agent_hub
        out, _ = agent_hub.handle(payload, caller="hermes")
        return out
    except Exception as exc:
        return {"ok": False, "error": f"Assimilis hub unreachable: {exc}"}


def delegate_to_agent(args: dict[str, Any], **kwargs) -> str:
    args = args or {}
    if bool(args.get("orchestrate")) or str(args.get("agent") or "").lower() in ("team", "manager", "multi", "orchestrate"):
        # A manager-led team run: started asynchronously, followed live in the Delegation object.
        res = _post_loopback("/api/public/agents/delegate", {
            "agent": "team", "task": str(args.get("task") or ""), "manager": str(args.get("manager") or ""),
            "agents": args.get("agents") if isinstance(args.get("agents"), list) else None,
            "model": str(args.get("model") or ""), "context": str(args.get("context") or ""),
            "show_panel": bool(args.get("show_panel")), "delegated_by": "hermes", "orchestrate": True, "wait": False,
        }, timeout=30)
        return json.dumps(res if res is not None else {"ok": False, "error": "Could not reach Assimilis to start the team run."}, indent=2)
    wait = max(0.0, min(float(args.get("wait_seconds") if args.get("wait_seconds") is not None else 90), 120))
    res = _hub({
        "op": "submit",
        "agent": str(args.get("agent") or "auto"),
        "task": str(args.get("task") or ""),
        "context": str(args.get("context") or ""),
        "parent_run": str(args.get("parent_run") or _current_run(kwargs) or ""),
        "from_agent": "hermes",
        "model": str(args.get("model") or ""),
        "bot_name": str(args.get("bot_name") or ""),
        "bots": args.get("bots") if isinstance(args.get("bots"), list) else None,
        "wait_seconds": wait,
        "source": "hermes",
    }, timeout=wait + 30)
    return json.dumps(res, indent=2)


def check_agent_run(args: dict[str, Any], **_kwargs) -> str:
    args = args or {}
    wait = max(0.0, min(float(args.get("wait_seconds") or 0), 120))
    return json.dumps(_hub({"op": "get", "run_id": str(args.get("run_id") or ""), "wait_seconds": wait, "board": True},
                           timeout=wait + 30), indent=2)


def post_run_note(args: dict[str, Any], **kwargs) -> str:
    args = args or {}
    run_id = str(args.get("run_id") or _current_run(kwargs))
    return json.dumps(_hub({"op": "note", "run_id": run_id, "text": str(args.get("text") or ""),
                            "to": str(args.get("to") or ""), "from_agent": "hermes"}), indent=2)


def read_run_notes(args: dict[str, Any], **kwargs) -> str:
    run_id = str((args or {}).get("run_id") or _current_run(kwargs))
    return json.dumps(_hub({"op": "notes", "run_id": run_id}), indent=2)


def memory_recall(args: dict[str, Any], **_kwargs) -> str:
    return json.dumps(_hub({"op": "recall", "query": str((args or {}).get("query") or "")}), indent=2)


def memory_remember(args: dict[str, Any], **_kwargs) -> str:
    args = args or {}
    return json.dumps(_hub({"op": "remember", "text": str(args.get("text") or ""), "why": str(args.get("why") or ""),
                            "tags": args.get("tags") if isinstance(args.get("tags"), list) else [], "source": "hermes"}), indent=2)


def vault_list_keys(args: dict[str, Any], **_kwargs) -> str:
    return json.dumps(_hub({"op": "list_keys"}), indent=2)


def vault_get_key(args: dict[str, Any], **_kwargs) -> str:
    return json.dumps(_hub({"op": "get_key", "name": str((args or {}).get("name") or "")}), indent=2)
