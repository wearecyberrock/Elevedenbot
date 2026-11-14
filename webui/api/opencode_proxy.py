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


def share_keys() -> tuple[int, dict]:
    """Give OpenCode the provider keys Assimilis already has (PUT /auth/{id}). Returns which providers were shared."""
    keys = assimilis_keys()
    if not keys:
        return 200, {"shared": [], "message": "Assimilis has no provider keys to share. Add one in Settings, Providers and keys."}
    shared, failed = [], []
    for oc_id, key in keys.items():
        status, _ = call("PUT", f"/auth/{oc_id}", {"type": "api", "key": key})
        (shared if status < 300 else failed).append(oc_id)
        if status == 503:
            return 503, {"error": "Assimilis Code is not running on this server.", "available": False}
    return 200, {"shared": shared, "failed": failed}


def assimilis_model() -> dict:
    """The model Assimilis chat uses now, as an OpenCode reference ("provider/model") when OpenCode knows the provider."""
    from api.config import get_effective_default_model, resolve_model_provider
    model = get_effective_default_model() or ""
    try:
        resolved, provider, _ = resolve_model_provider(model)
    except Exception:
        resolved, provider = model, ""
    resolved = str(resolved or model)
    oc_provider = ASSIMILIS_TO_OPENCODE.get(str(provider or "").lower(), "")
    if "/" in resolved and not oc_provider:                    # e.g. openrouter style "vendor/model"
        oc_provider = "openrouter" if str(provider).lower() == "openrouter" else ""
    ref = f"{oc_provider}/{resolved}" if oc_provider and resolved else ""
    return {"model": resolved, "provider": provider or "", "opencode": ref if MODEL_REF.fullmatch(ref or "-") else ""}
