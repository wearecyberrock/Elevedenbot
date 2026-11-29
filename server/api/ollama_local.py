"""Ollama on this machine, connected by itself (owner, 2026-11-29: "can't you do the ollama setup for me").

An option, never installed for the owner (owner, 2026-11-29: Ollama is for the desktop, not the VPS).
When Ollama runs on the machine Assimilis runs on (the desktop app on a PC with Ollama installed from ollama.com, or a
Linux machine set up with deploy/vps/setup-ollama.sh) and Assimilis has no
Ollama set up yet, Assimilis adds it as a provider: its models appear in the one model list (/api/models/all), with a
route for every agent. It never changes the default chat model. It checks at most every few minutes, with a short
timeout, so a machine without Ollama pays nothing.

ASSIMILIS_OLLAMA_URL overrides the address (default http://127.0.0.1:11434). ASSIMILIS_OLLAMA=0 turns this off.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import urllib.request

logger = logging.getLogger(__name__)

CHECK_EVERY = 300.0
_LOCK = threading.Lock()
_LAST: dict = {"at": 0.0, "result": None}


def base() -> str:
    return (os.environ.get("ASSIMILIS_OLLAMA_URL") or "http://127.0.0.1:11434").rstrip("/").removesuffix("/v1")


def running_models(timeout: float = 0.6) -> list[str] | None:
    """The models Ollama has here, or None when it is not running."""
    try:
        with urllib.request.urlopen(base() + "/api/tags", timeout=timeout) as r:
            data = json.loads(r.read().decode() or "{}")
    except Exception:
        return None
    return [str(m.get("name") or m.get("model")) for m in (data.get("models") or []) if m.get("name") or m.get("model")]


def _configured() -> str:
    try:
        from api.config import get_config
        return str((((get_config() or {}).get("providers") or {}).get("ollama") or {}).get("base_url") or "")
    except Exception:
        return ""


def ensure_connected(force: bool = False) -> dict:
    """Connect a running local Ollama if Assimilis has none yet. Returns what it found (and did)."""
    if os.environ.get("ASSIMILIS_OLLAMA", "1") == "0":
        return {"ok": False, "why": "turned off"}
    with _LOCK:
        if not force and _LAST["result"] is not None and time.monotonic() - _LAST["at"] < CHECK_EVERY:
            return _LAST["result"]
        _LAST["at"] = time.monotonic()
    have = _configured()
    models = running_models()
    if models is None:
        result = {"ok": bool(have), "running": False, "configured": have}
    elif have:
        result = {"ok": True, "running": True, "configured": have, "models": models}
    elif not models:
        result = {"ok": False, "running": True, "models": [], "why": "Ollama has no models yet (ollama pull llama3.2:1b)"}
    else:
        try:
            from api.onboarding import apply_self_hosted_provider_setup
            apply_self_hosted_provider_setup({"provider": "ollama", "base_url": base() + "/v1", "model": models[0],
                                              "activate": False})
            try:
                from api import model_catalog
                model_catalog.invalidate()
            except Exception:
                pass
            logger.info("Ollama connected automatically (%d models at %s)", len(models), base())
            result = {"ok": True, "running": True, "connected_now": True, "configured": base() + "/v1", "models": models}
        except Exception as exc:
            result = {"ok": False, "running": True, "models": models, "why": f"could not connect it: {exc}"[:200]}
    with _LOCK:
        _LAST["result"] = result
    return result
