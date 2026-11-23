"""Which model each Assimilis agent uses (Assimilis V2: right-click an agent on the Core, choose its model).

Kept in ``<STATE_DIR>/agent_models.json`` as {"agents": {"<agent id>": {"model": "...", "provider": "..."}}}.
An empty model means "same as the Assimilis chat". The agents read their choice with ``model_for(agent)``;
the Core reads and writes it through GET / POST /api/agents/models.
"""
from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path

AGENT_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
_LOCK = threading.Lock()


def _path() -> Path:
    override = os.environ.get("ASSIMILIS_AGENT_MODELS_FILE")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "agent_models.json"


def load() -> dict:
    try:
        data = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    agents = data.get("agents") if isinstance(data, dict) else None
    return {"agents": agents if isinstance(agents, dict) else {}}


def model_for(agent: str) -> dict:
    """{"model", "provider"} for this agent; empty strings mean "same as the Assimilis chat"."""
    got = load()["agents"].get(agent) or {}
    return {"model": str(got.get("model") or ""), "provider": str(got.get("provider") or "")}


def handle(body: dict) -> tuple[dict, int]:
    """POST {"agent", "model", "provider"}: set one agent's model ("" model clears it)."""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    agent = str(body.get("agent") or "")
    if not AGENT_RE.match(agent):
        return {"error": "bad agent id"}, 400
    model = str(body.get("model") or "")[:200]
    provider = str(body.get("provider") or "")[:80]
    with _LOCK:
        data = load()
        if model:
            data["agents"][agent] = {"model": model, "provider": provider}
        else:
            data["agents"].pop(agent, None)
        path = _path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp, path)
    return {"ok": True, **data}, 200
