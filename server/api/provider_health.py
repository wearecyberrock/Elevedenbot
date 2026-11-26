"""Lightweight thread-safe provider & model health / cooldown registry.

Prevents broken credentials (HTTP 401/403), rate-limited models (HTTP 429), and
overloaded upstreams (HTTP 502/503/504) from repeatedly breaking ``auto`` routing
or returning silent error text as HTTP 200.

Same code for Desktop and VPS (in-memory, process-local, zero external deps).
"""
from __future__ import annotations

import threading
import time
from typing import Any

_LOCK = threading.Lock()

# provider_id -> {"status": int, "until": float, "reason": str, "at": float}
_PROVIDER_COOLDOWNS: dict[str, dict[str, Any]] = {}
# (provider_id, model_id) -> {"status": int, "until": float, "reason": str, "at": float}
_MODEL_COOLDOWNS: dict[tuple[str, str], dict[str, Any]] = {}

# Cooldown durations (seconds)
TTL_AUTH = 1800.0        # 401 / 403 invalid API key: 30 min (cleared immediately on success or clear())
TTL_RATE_LIMIT = 300.0   # 429 rate-limited: 5 min
TTL_OVERLOADED = 90.0    # 502 / 503 / 504 transient outage: 90s


def normalize_provider(provider: str | None) -> str:
    """Normalize provider/model prefixes into canonical lowercase provider slug."""
    raw = str(provider or "").strip().lower()
    if not raw:
        return ""
    if raw.startswith("@") and ":" in raw:
        raw = raw[1:].split(":", 1)[0]
    elif raw.startswith("assimilis:"):
        parts = raw.split(":", 2)
        if len(parts) >= 2:
            raw = parts[1]
    if "antigravity" in raw:
        return "antigravity"
    if raw in ("google", "google-ai-studio", "gemini-api"):
        return "gemini"
    if raw in ("openai_codex", "codex"):
        return "openai-codex"
    if raw in ("llama.cpp", "llama-cpp"):
        return "llamacpp"
    return raw


def normalize_model(model: str | None) -> str:
    raw = str(model or "").strip().lower()
    if raw.startswith("@") and ":" in raw:
        return raw.split(":", 1)[1]
    if raw.startswith("assimilis:"):
        parts = raw.split(":", 2)
        if len(parts) == 3:
            return parts[2]
    return raw


def record_failure(
    provider: str | None,
    status: int,
    message: str = "",
    *,
    model: str | None = None,
    ttl: float | None = None,
) -> None:
    """Record an upstream auth / rate-limit / overload failure for a provider (and optionally model)."""
    prov = normalize_provider(provider or model)
    mod = normalize_model(model)
    if not prov and not mod:
        return
    now = time.monotonic()
    if ttl is not None:
        dur = max(1.0, float(ttl))
    elif status in (401, 403):
        dur = TTL_AUTH
    elif status == 429:
        dur = TTL_RATE_LIMIT
    elif status in (500, 502, 503, 504):
        dur = TTL_OVERLOADED
    else:
        return

    entry = {
        "status": int(status),
        "until": now + dur,
        "at": now,
        "reason": str(message or "")[:240],
        "model": mod,
    }
    with _LOCK:
        # 401/403 is always provider-wide (bad key/account affects every model on that provider).
        # 429/503 with a specific model marks that model unhealthy; without a model (or on 503/401)
        # marks the provider unhealthy too when no model is provided or on auth errors.
        if status in (401, 403) or not mod:
            if prov:
                _PROVIDER_COOLDOWNS[prov] = entry
        else:
            _MODEL_COOLDOWNS[(prov, mod)] = entry
            # If the error message explicitly signals account/provider-wide quota or key failure,
            # cool down the provider as well.
            msg_l = str(message or "").lower()
            if prov and any(k in msg_l for k in ("invalid api key", "invalid x-api-key", "account", "quota exceeded", "billing", "insufficient_quota")):
                _PROVIDER_COOLDOWNS[prov] = entry


def record_success(provider: str | None, *, model: str | None = None) -> None:
    """Clear any failure cooldown once a provider/model succeeds."""
    prov = normalize_provider(provider or model)
    mod = normalize_model(model)
    with _LOCK:
        if prov:
            _PROVIDER_COOLDOWNS.pop(prov, None)
        if prov or mod:
            _MODEL_COOLDOWNS.pop((prov, mod), None)


def status_for(provider: str | None, *, model: str | None = None) -> dict[str, Any] | None:
    """Return active cooldown dict if provider or (provider, model) is currently unhealthy, else None."""
    prov = normalize_provider(provider or model)
    mod = normalize_model(model)
    now = time.monotonic()
    with _LOCK:
        if prov:
            p_entry = _PROVIDER_COOLDOWNS.get(prov)
            if p_entry:
                if p_entry["until"] > now:
                    return {**p_entry, "scope": "provider", "provider": prov, "remaining_s": round(p_entry["until"] - now, 1)}
                _PROVIDER_COOLDOWNS.pop(prov, None)
        if mod:
            m_entry = _MODEL_COOLDOWNS.get((prov, mod))
            if m_entry:
                if m_entry["until"] > now:
                    return {**m_entry, "scope": "model", "provider": prov, "remaining_s": round(m_entry["until"] - now, 1)}
                _MODEL_COOLDOWNS.pop((prov, mod), None)
    return None


def is_unhealthy(provider: str | None, *, model: str | None = None) -> bool:
    return status_for(provider, model=model) is not None


def snapshot() -> dict[str, Any]:
    """Return active unhealthy providers and models for diagnostics."""
    now = time.monotonic()
    provs: dict[str, Any] = {}
    mods: dict[str, Any] = {}
    with _LOCK:
        for k, v in list(_PROVIDER_COOLDOWNS.items()):
            if v["until"] > now:
                provs[k] = {"status": v["status"], "reason": v["reason"], "remaining_s": round(v["until"] - now, 1)}
            else:
                _PROVIDER_COOLDOWNS.pop(k, None)
        for (p, m), v in list(_MODEL_COOLDOWNS.items()):
            if v["until"] > now:
                mods[f"{p}:{m}"] = {"status": v["status"], "reason": v["reason"], "remaining_s": round(v["until"] - now, 1)}
            else:
                _MODEL_COOLDOWNS.pop((p, m), None)
    return {"providers": provs, "models": mods}


def clear(provider: str | None = None) -> None:
    """Clear all health state (or one provider)."""
    with _LOCK:
        if not provider:
            _PROVIDER_COOLDOWNS.clear()
            _MODEL_COOLDOWNS.clear()
            return
        prov = normalize_provider(provider)
        _PROVIDER_COOLDOWNS.pop(prov, None)
        for key in [k for k in _MODEL_COOLDOWNS if k[0] == prov]:
            _MODEL_COOLDOWNS.pop(key, None)
