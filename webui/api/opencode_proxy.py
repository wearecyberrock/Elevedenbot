"""Assimilis Code: the World's coding agent object talks to OpenCode's local API through this bridge.

No subdomain, no DNS and no second sign-in: the World calls ``/api/opencode/call`` and ``/api/opencode/events``
on the Assimilis server, which is already behind the owner gate, and this module forwards an allow-listed set of
OpenCode requests to the socket-activated loopback service (``assimilis-code.socket`` on 127.0.0.1:7458).

Only what the World needs is allowed. OpenCode's raw terminal (``/pty``), its direct shell
(``/session/{id}/shell``, which skips the "ask first" permission), config writes (which could switch asking
off), TUI control and MCP management are never reachable from here.
"""
from __future__ import annotations

import http.client
import json
import logging
import os
import re
from typing import Any
from urllib.parse import urlencode

logger = logging.getLogger(__name__)

HOST = os.getenv("ASSIMILIS_CODE_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_CODE_PORT", "7458"))
TIMEOUT = 120          # a prompt can take a while; OpenCode answers when the turn is done
MAX_BODY = 512 * 1024
MAX_RESPONSE = 8 * 1024 * 1024
EVENT_SECONDS = 30 * 60

_ID = r"[A-Za-z0-9_.-]{1,128}"
# (method, path pattern). Paths are matched in full.
ALLOWED: tuple[tuple[str, re.Pattern[str]], ...] = tuple((m, re.compile(p)) for m, p in (
    ("GET", r"/session"),
    ("POST", r"/session"),
    ("GET", r"/session/status"),
    ("GET", rf"/session/{_ID}"),
    ("PATCH", rf"/session/{_ID}"),          # rename
    ("DELETE", rf"/session/{_ID}"),
    ("GET", rf"/session/{_ID}/message"),
    ("POST", rf"/session/{_ID}/message"),   # prompt (waits for the turn)
    ("POST", rf"/session/{_ID}/prompt_async"),
    ("POST", rf"/session/{_ID}/abort"),
    ("GET", rf"/session/{_ID}/diff"),
    ("GET", rf"/session/{_ID}/todo"),
    ("POST", rf"/session/{_ID}/permissions/{_ID}"),
    ("GET", r"/config/providers"),
    ("GET", r"/provider"),
    ("GET", r"/agent"),
    ("GET", r"/path"),
    ("GET", r"/project/current"),
    ("PUT", rf"/auth/{_ID}"),               # connect a model with an API key (stored by OpenCode, not here)
    ("PATCH", r"/config"),                  # only {"model": "provider/model"}: the default model (checked below)
))
MODEL_REF = re.compile(r"[A-Za-z0-9_.-]{1,64}/[A-Za-z0-9_.:@/+-]{1,160}")
PERMISSION_REPLIES = frozenset(("once", "always", "reject"))


class OpenCodeError(ValueError):
    """A refused or malformed request (the caller answers 400)."""


def allowed(method: str, path: str) -> bool:
    method = str(method or "").upper()
    return any(m == method and p.fullmatch(path or "") for m, p in ALLOWED)


def _check(method: str, path: str, body: Any) -> None:
    if not isinstance(path, str) or not path.startswith("/") or "?" in path or ".." in path:
        raise OpenCodeError("Invalid OpenCode path")
    if not allowed(method, path):
        raise OpenCodeError("That OpenCode request is not available from Assimilis")
    if path.startswith("/auth/"):
        if not isinstance(body, dict) or body.get("type") != "api" or not isinstance(body.get("key"), str) \
                or not 8 <= len(body["key"]) <= 4096 or set(body) - {"type", "key"}:
            raise OpenCodeError("Send an API key: {type: 'api', key: '...'}")
    if path == "/config":
        # Never a general config write (that could switch "ask first" off): the default model only.
        if not isinstance(body, dict) or set(body) != {"model"} or not isinstance(body["model"], str) \
                or not MODEL_REF.fullmatch(body["model"]):
            raise OpenCodeError("Only the default model can be changed: {model: 'provider/model'}")
    if "/permissions/" in path:
        if not isinstance(body, dict) or body.get("response") not in PERMISSION_REPLIES or set(body) != {"response"}:
            raise OpenCodeError("Permission reply must be once, always or reject")


def call(method: str, path: str, body: Any = None, query: dict[str, str] | None = None) -> tuple[int, Any]:
    """Forward one allowed request. Returns (status, JSON or text)."""
    method = str(method or "GET").upper()
    _check(method, path, body)
    payload = b""
    if body is not None and method in ("POST", "PUT", "PATCH"):
        payload = json.dumps(body).encode("utf-8")
        if len(payload) > MAX_BODY:
            raise OpenCodeError("Request too large")
    target = path
    if query:
        clean = {k: str(v) for k, v in query.items() if k == "directory" and isinstance(v, str) and len(v) < 1024}
        if clean:
            target += "?" + urlencode(clean)
    connection = http.client.HTTPConnection(HOST, PORT, timeout=TIMEOUT)
    try:
        headers = {"Accept": "application/json"}
        if payload:
            headers["Content-Type"] = "application/json"
        connection.request(method, target, body=payload or None, headers=headers)
        resp = connection.getresponse()
        raw = resp.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            return 502, {"error": "OpenCode answered with too much data"}
        text = raw.decode("utf-8", "replace")
        try:
            data: Any = json.loads(text) if text.strip() else None
        except ValueError:
            data = {"text": text[:4000]}
        return resp.status, data
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Assimilis Code unavailable: %s", exc)
        return 503, {"error": "Assimilis Code is not running on this server. Install it with "
                              "webui/deployment/assimilis-code/install.sh.", "available": False}
    finally:
        connection.close()


def stream_events(write, *, flush=None) -> None:
    """Relay OpenCode's event stream (permission requests, message parts, session status) to the World.

    ``write(bytes)`` raises when the browser goes away; the stream also ends after ``EVENT_SECONDS``."""
    connection = http.client.HTTPConnection(HOST, PORT, timeout=EVENT_SECONDS)
    try:
        connection.request("GET", "/event", headers={"Accept": "text/event-stream"})
        resp = connection.getresponse()
        if resp.status != 200:
            write(b"event: unavailable\ndata: {}\n\n")
            return
        while True:
            chunk = resp.read1(65536) if hasattr(resp, "read1") else resp.read(4096)
            if not chunk:
                break
            write(chunk)
            if flush:
                flush()
    except (OSError, http.client.HTTPException):
        try:
            write(b"event: unavailable\ndata: {}\n\n")
        except OSError:
            pass
    finally:
        connection.close()


# ── Assimilis models in OpenCode (owner, 2026-11-14) ───────────────────────────────────────────────────────────
# Assimilis provider (Hermes) -> OpenCode provider id (models.dev ids). Only key-based providers.
ASSIMILIS_TO_OPENCODE = {
    "anthropic": "anthropic", "openai": "openai", "openrouter": "openrouter", "gemini": "google", "google": "google",
    "deepseek": "deepseek", "mistralai": "mistral", "x-ai": "xai", "zai": "zai", "kimi-coding": "moonshotai",
    "minimax": "minimax", "nvidia": "nvidia",
}


def assimilis_keys() -> dict[str, str]:
    """{opencode provider id: key} for the providers Assimilis has a key for. Server side only: the keys never go
    to the browser or into a log."""
    from api import providers
    env = providers._load_env_file(providers._get_hermes_home() / ".env")
    out: dict[str, str] = {}
    for pid, oc_id in ASSIMILIS_TO_OPENCODE.items():
        var = providers._provider_env_var_for(pid)
        if not var:
            continue
        key = (env.get(var) or os.environ.get(var) or "").strip()
        if 8 <= len(key) <= 4096 and oc_id not in out:
            out[oc_id] = key
    return out


def _internal_call(method: str, path: str, body: Any = None) -> tuple[int, Any]:
    """Server-side loopback call to OpenCode (never reachable from browser /api/opencode/call)."""
    payload = json.dumps(body).encode("utf-8") if body is not None else b""
    connection = http.client.HTTPConnection(HOST, PORT, timeout=TIMEOUT)
    try:
        headers = {"Accept": "application/json"}
        if payload:
            headers["Content-Type"] = "application/json"
        connection.request(method, path, body=payload or None, headers=headers)
        resp = connection.getresponse()
        raw = resp.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            return 502, {"error": "OpenCode answered with too much data"}
        text = raw.decode("utf-8", "replace")
        try:
            data: Any = json.loads(text) if text.strip() else None
        except ValueError:
            data = {"text": text[:4000]}
        return resp.status, data
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Assimilis Code internal call unavailable: %s", exc)
        return 503, {"error": "Assimilis Code is not running on this server.", "available": False}
    finally:
        connection.close()


def _runtime_config_path() -> Path | None:
    """Writable runtime opencode.json path loaded via OPENCODE_CONFIG_DIR on the server."""
    from pathlib import Path
    custom = os.environ.get("ASSIMILIS_CODE_RUNTIME_CONFIG", "").strip()
    if custom:
        return Path(custom)
    candidate = Path("/var/lib/assimilis-code/opencode.json")
    if candidate.parent.is_dir() and os.access(candidate.parent, os.W_OK):
        return candidate
    return None


def build_assimilis_providers(base_url: str | None = None, api_key: str | None = None) -> dict[str, dict]:
    """Build OpenCode custom @ai-sdk/openai-compatible provider blocks grouped by model type.

    Every model from GET /api/models/all (including subscription models like Antigravity and Codex,
    plus Higgsfield/Open Generative AI studio models) appears inside OpenCode's own picker grouped
    under 'Assimilis · Text', 'Assimilis · Code', 'Assimilis · Image', 'Assimilis · Video', etc.
    """
    from api import assimilis_provider, model_catalog

    url = (base_url or assimilis_provider.base_url()).rstrip("/")
    tok = api_key if api_key is not None else assimilis_provider.key()
    cat = model_catalog.catalog()
    type_labels = {t["id"]: t["label"] for t in (cat.get("types") or [])}
    # "auto" first in the text block: Assimilis picks the model for the task of each request (api/model_router.py).
    grouped: dict[str, dict[str, dict]] = {"assimilis-text": {"auto": {"name": "Auto · Assimilis picks by task"}}}
    for m in cat.get("models") or []:
        t = str(m.get("type") or "text")
        mid = assimilis_provider.canonical_model_id(m)
        if not mid:
            continue
        pid = f"assimilis-{t}"
        label = str(m.get("label") or mid)
        prov = str(m.get("provider") or "").strip()
        display = f"{label} · {prov}" if prov and prov.lower() not in label.lower() else label
        grouped.setdefault(pid, {})[mid] = {"name": display}

    providers: dict[str, dict] = {}
    for t_entry in cat.get("types") or []:
        tid = t_entry["id"]
        pid = f"assimilis-{tid}"
        models_map = grouped.get(pid)
        if not models_map:
            continue
        providers[pid] = {
            "npm": "@ai-sdk/openai-compatible",
            "name": f"Assimilis · {type_labels.get(tid, tid.title())}",
            "options": {"baseURL": url, "apiKey": tok},
            "models": models_map,
        }
    return providers


def write_runtime_opencode_config(providers: dict[str, dict] | None = None) -> str:
    """Persist runtime opencode.json (mode 0600) with ask-first permissions + Assimilis providers."""
    path = _runtime_config_path()
    if path is None:
        return ""
    provs = providers if providers is not None else build_assimilis_providers()
    doc = {
        "$schema": "https://opencode.ai/config.json",
        "permission": {"edit": "ask", "bash": "ask", "webfetch": "allow"},
        "autoupdate": False,
        "share": "disabled",
        "provider": provs,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)
    tmp.replace(path)
    return str(path)


def sync_assimilis_provider() -> dict:
    """Register Assimilis (all models, grouped by type) as custom OpenAI-compatible providers in OpenCode."""
    from api import assimilis_provider

    tok = assimilis_provider.key()
    provs = build_assimilis_providers(api_key=tok)
    written = ""
    try:
        written = write_runtime_opencode_config(provs)
    except OSError as exc:
        logger.debug("Could not write runtime opencode.json: %s", exc)
    pushed: list[str] = []
    patch_status = 0
    if provs:
        patch_status, _ = _internal_call("PATCH", "/config", {"provider": provs})
        if patch_status != 503:
            for pid in provs:
                st, _ = _internal_call("PUT", f"/auth/{pid}", {"type": "api", "key": tok})
                if st < 300:
                    pushed.append(pid)
    return {
        "providers": list(provs.keys()),
        "models": sum(len(p["models"]) for p in provs.values()),
        "config_path": written,
        "live_patched": 200 <= patch_status < 300,
        "auth_pushed": pushed,
    }


def share_keys() -> tuple[int, dict]:
    """Give OpenCode Assimilis's provider keys AND register Assimilis as a custom provider (all models)."""
    keys = assimilis_keys()
    shared, failed = [], []
    unavailable = False
    for oc_id, key in keys.items():
        status, _ = call("PUT", f"/auth/{oc_id}", {"type": "api", "key": key})
        if status == 503:
            unavailable = True
            break
        (shared if status < 300 else failed).append(oc_id)
    sync_info = sync_assimilis_provider()
    if unavailable:
        return 503, {"error": "Assimilis Code is not running on this server.", "available": False, "assimilis": sync_info}
    return 200, {"shared": shared, "failed": failed, "assimilis": sync_info}


def assimilis_model() -> dict:
    """The model Assimilis chat uses now, as an OpenCode reference ("provider/model"), including subscription models."""
    from api import model_catalog
    from api.config import get_effective_default_model, resolve_model_provider

    raw_default = get_effective_default_model() or ""
    try:
        resolved, provider, _ = resolve_model_provider(raw_default)
    except Exception:
        resolved, provider = raw_default, ""
    resolved = str(resolved or raw_default)
    prov_l = str(provider or "").lower()
    oc_provider = ASSIMILIS_TO_OPENCODE.get(prov_l, "")
    if "/" in resolved and not oc_provider:                    # e.g. openrouter style "vendor/model"
        oc_provider = "openrouter" if prov_l == "openrouter" else ""
    if oc_provider and resolved:
        ref = f"{oc_provider}/{resolved}"
    elif resolved:
        # Subscription/OAuth/ACP models (Antigravity, Codex, etc.) route through the typed Assimilis provider.
        mtype = model_catalog.kind_of(resolved, resolved)
        hermes_ref = raw_default if raw_default.startswith("@") else (f"@{prov_l}:{resolved}" if prov_l else resolved)
        ref = f"assimilis-{mtype}/{hermes_ref}"
    else:
        ref = ""
    return {"model": resolved, "provider": provider or "", "opencode": ref if MODEL_REF.fullmatch(ref or "-") else ""}
