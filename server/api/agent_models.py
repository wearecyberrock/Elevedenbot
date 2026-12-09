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
    """{"model", "provider", "oauth_account"} for this agent; empty strings mean "same as the Assimilis chat"."""
    got = load()["agents"].get(agent) or {}
    return {
        "model": str(got.get("model") or ""),
        "provider": str(got.get("provider") or ""),
        "oauth_account": str(got.get("oauth_account") or ""),
    }


_KNOWN_AGENT_PROVIDERS = frozenset({
    "openai", "anthropic", "openrouter", "gemini", "google", "antigravity",
    "groq", "xai", "deepseek", "ollama", "lmstudio", "llamacpp", "vllm",
    "nous", "openai-codex", "copilot", "mistral", "together", "fireworks",
    "perplexity", "cohere", "bedrock", "vertex", "azure", "zai", "minimax",
    "moonshot", "kimi-coding", "dashscope", "custom", "assimilis", "opencode",
    "openmausbot", "higgsfield", "comfyui", "speech", "auto",
})


def _normalize_agent_provider(provider: str) -> str:
    raw = str(provider or "").strip()
    if not raw:
        return ""
    try:
        from api.config import normalize_provider_id
        norm = normalize_provider_id(raw)
    except ValueError:
        raise ValueError(f"Unknown or invalid provider: {raw!r}")
    if norm.startswith("custom:") or norm in _KNOWN_AGENT_PROVIDERS:
        return norm
    raise ValueError(f"Unknown provider: {raw!r}")


def handle(body: dict) -> tuple[dict, int]:
    """POST {"agent", "model", "provider", "oauth_account"}: set one agent's model & optional OAuth account."""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    agent = str(body.get("agent") or "")
    if not AGENT_RE.match(agent):
        return {"error": "bad agent id"}, 400
    model = str(body.get("model") or "").strip()[:200]
    raw_provider = str(body.get("provider") or "").strip()[:80]
    oauth_account = str(body.get("oauth_account") or body.get("account_id") or "").strip()[:80]
    # Also parse @provider#account_id:model if supplied directly
    if model and "#" in model and model.startswith("@"):
        try:
            from api.oauth_pool import parse_account_qualified_model
            clean_m, q_prov, q_acct = parse_account_qualified_model(model)
            if q_acct:
                model = clean_m
                if not raw_provider and q_prov:
                    raw_provider = q_prov
                if not oauth_account:
                    oauth_account = q_acct
        except Exception:
            pass
    elif model and model.startswith("@") and ":" in model and not raw_provider:
        raw_provider = model[1:].split(":", 1)[0].strip()

    try:
        provider = _normalize_agent_provider(raw_provider)
    except ValueError as exc:
        return {"ok": False, "error": str(exc)}, 400

    if body.get("validate_ready") and provider and provider not in ("auto", "assimilis"):
        try:
            from api import model_catalog
            readiness = model_catalog.build_provider_readiness()
            info = readiness.get(provider)
            if info and not info.get("ready"):
                return {
                    "ok": False,
                    "error": f"Provider '{provider}' is not configured yet: {info.get('reason') or 'missing credentials'}",
                    "provider": provider,
                    "status": "needs_setup",
                }, 422
        except Exception:
            pass

    with _LOCK:
        data = load()
        if model or oauth_account:
            entry = {"model": model, "provider": provider}
            if oauth_account and oauth_account != "auto":
                entry["oauth_account"] = oauth_account
            data["agents"][agent] = entry
        else:
            data["agents"].pop(agent, None)
        path = _path()
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp, path)
    try:
        from api import model_catalog
        model_catalog.invalidate()
    except Exception:
        pass
    return {"ok": True, **data}, 200
