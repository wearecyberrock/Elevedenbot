"""Assimilis Code: the World's coding agent object talks to OpenCode's local API through this bridge.

No subdomain, no DNS and no second sign-in: the World calls ``/api/opencode/call`` and ``/api/opencode/events``
on the Assimilis server, which is already behind the owner gate, and this module forwards an allow-listed set of
OpenCode requests to the socket-activated loopback service (``assimilis-code.socket`` on 127.0.0.1:7458).

Only what the World needs is allowed. OpenCode's raw terminal (``/pty``), its direct shell
(``/session/{id}/shell``, which skips the "ask first" permission), config writes (which could switch asking
off), TUI control and MCP management are never reachable from here.
"""
from __future__ import annotations

import atexit
import base64
import http.client
import json
import logging
import os
import re
import shutil
import socket
import sqlite3
import subprocess
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode

logger = logging.getLogger(__name__)

HOST = os.getenv("ASSIMILIS_CODE_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_CODE_PORT", "7458"))
TIMEOUT = 120          # a prompt can take a while; OpenCode answers when the turn is done
MAX_BODY = 512 * 1024
MAX_RESPONSE = 32 * 1024 * 1024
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
    ("GET", r"/project"),
    ("GET", r"/project/current"),
    ("PUT", rf"/auth/{_ID}"),               # connect a model with an API key (stored by OpenCode, not here)
    ("PATCH", r"/config"),                  # only {"model": "provider/model"}: the default model (checked below)
))
MODEL_REF = re.compile(r"[A-Za-z0-9_.-]{1,64}/[A-Za-z0-9_.:@/+-]{1,160}")
PERMISSION_REPLIES = frozenset(("once", "always", "reject"))
_BROKEN_MODEL_RE = re.compile(
    r"(?:^|/|:)(?:gemini-embedding(?:-[a-z0-9._-]+)?|text-embedding-[a-z0-9._-]+|gemini-4-hydrogen)$",
    re.IGNORECASE,
)


class OpenCodeError(ValueError):
    """A refused or malformed request (the caller answers 400)."""


def default_workspace_dir() -> str:
    """Resolve OpenCode's default project working directory cleanly for both VPS (/opt/assimilis) and Desktop."""
    for env_key in ("ASSIMILIS_CODE_WORKDIR", "HERMES_WEBUI_DEFAULT_WORKSPACE"):
        raw = os.environ.get(env_key, "").strip()
        if raw and Path(raw).is_dir():
            return str(Path(raw).resolve())
    repo_root = Path(__file__).resolve().parents[2]
    if (repo_root / ".git").exists():
        return str(repo_root)
    try:
        from api.config import DEFAULT_WORKSPACE
        if DEFAULT_WORKSPACE and Path(str(DEFAULT_WORKSPACE)).is_dir():
            return str(Path(str(DEFAULT_WORKSPACE)).resolve())
    except Exception:
        pass
    if repo_root.is_dir():
        return str(repo_root)
    return str(Path.home())


def _is_internal_opencode_dir(path_str: str | None) -> bool:
    """True when a directory points into OpenCode's private state folder (e.g. /var/lib/assimilis-code/.local)."""
    raw = str(path_str or "").strip()
    if not raw:
        return False
    norm = os.path.normpath(raw)
    if norm == "/var/lib/assimilis-code" or norm.startswith("/var/lib/assimilis-code/"):
        return True
    try:
        cfg = _runtime_config_path()
        if cfg is not None:
            state_root = os.path.normpath(str(cfg.parent))
            ws_root = os.path.normpath(default_workspace_dir())
            if state_root != ws_root and (norm == state_root or norm.startswith(state_root + "/")):
                return True
    except Exception:
        pass
    return False


def _sanitize_directory_value(path_str: str | None) -> str:
    raw = str(path_str or "").strip()
    if not raw or _is_internal_opencode_dir(raw):
        return default_workspace_dir()
    return raw


def is_broken_chat_model(provider_id: str | None, model_id: str | None) -> bool:
    """True for legacy broken OpenCode session models (embedding models or rate-limited gemini-4-hydrogen)."""
    pid = str(provider_id or "").strip().lower()
    mid = str(model_id or "").strip().lower()
    if not pid and not mid:
        return False
    if pid == "assimilis-embedding" or mid.startswith("assimilis-embedding/"):
        return True
    if "embedding" in mid and ("gemini" in mid or "text-embedding" in mid or pid in ("google", "gemini", "assimilis-embedding")):
        return True
    if _BROKEN_MODEL_RE.search(mid):
        return True
    if mid in ("@gemini:gemini-4-hydrogen", "gemini-4-hydrogen", "google/gemini-4-hydrogen", "gemini/gemini-4-hydrogen"):
        return True
    return False


def _safe_chat_fallback_pair(prefer_antigravity: bool = False) -> tuple[str, str]:
    """Return a working (providerID, modelID) pair to replace a legacy broken session model."""
    if prefer_antigravity:
        try:
            from api import assimilis_provider
            target_model, agy_bin, token_file = assimilis_provider._antigravity_cli_ready("@antigravity:gemini-4-argon-high")
            if agy_bin and token_file.exists():
                return "assimilis-text", f"@antigravity:{target_model}"
        except Exception:
            pass
    try:
        ref = str(core_model_ref().get("opencode") or "").strip()
        if ref and "/" in ref:
            p, m = ref.split("/", 1)
            if p and m and not is_broken_chat_model(p, m):
                return p, m
    except Exception:
        pass
    return "assimilis-text", "auto"


def sanitize_opencode_model(provider_id: str | None, model_id: str | None) -> tuple[str, str, bool]:
    """Remap broken legacy OpenCode model pairs to a working chat model. Returns (providerID, modelID, changed)."""
    pid = str(provider_id or "").strip()
    mid = str(model_id or "").strip()
    if not is_broken_chat_model(pid, mid):
        return pid, mid, False
    prefer_ag = "gemini-4-hydrogen" in mid.lower()
    new_pid, new_mid = _safe_chat_fallback_pair(prefer_antigravity=prefer_ag)
    logger.info("Remapped legacy broken OpenCode model %s/%s -> %s/%s", pid, mid, new_pid, new_mid)
    return new_pid, new_mid, True


def sanitize_opencode_model_ref(ref: str | None) -> tuple[str, bool]:
    raw = str(ref or "").strip()
    if not raw or "/" not in raw:
        return raw, False
    pid, mid = raw.split("/", 1)
    np, nm, changed = sanitize_opencode_model(pid, mid)
    return (f"{np}/{nm}" if changed else raw), changed


def _sanitize_outgoing_json(path: str, data: Any) -> tuple[Any, bool]:
    """Rewrite legacy broken model IDs on outgoing POST /session/.../message, prompt_async, or PATCH /config."""
    if not isinstance(data, dict):
        return data, False
    changed = False
    if path == "/config" and isinstance(data.get("model"), str):
        new_ref, c = sanitize_opencode_model_ref(data["model"])
        if c:
            data = dict(data)
            data["model"] = new_ref
            changed = True
    elif path.endswith(("/message", "/prompt_async")) and isinstance(data.get("model"), dict):
        m = data["model"]
        np, nm, c = sanitize_opencode_model(m.get("providerID"), m.get("modelID"))
        if c:
            data = dict(data)
            data["model"] = {**m, "providerID": np, "modelID": nm}
            changed = True
    return data, changed


def _sanitize_incoming_json(path: str, data: Any) -> tuple[Any, bool]:
    """Sanitize broken legacy model refs in OpenCode GET /session/.../message and provider listings."""
    changed = False
    if path.endswith("/message") and isinstance(data, list):
        out = []
        for item in data:
            if not isinstance(item, dict):
                out.append(item)
                continue
            info = item.get("info")
            if isinstance(info, dict):
                info_changed = False
                new_info = dict(info)
                if isinstance(info.get("model"), dict):
                    m = info["model"]
                    np, nm, c = sanitize_opencode_model(m.get("providerID"), m.get("modelID"))
                    if c:
                        new_info["model"] = {**m, "providerID": np, "modelID": nm}
                        info_changed = True
                if info.get("providerID") or info.get("modelID"):
                    np, nm, c = sanitize_opencode_model(info.get("providerID"), info.get("modelID"))
                    if c:
                        new_info["providerID"] = np
                        new_info["modelID"] = nm
                        info_changed = True
                if info_changed:
                    item = {**item, "info": new_info}
                    changed = True
            out.append(item)
        return out, changed

    if path in ("/provider", "/config/providers") and isinstance(data, dict):
        new_data = dict(data)
        for key in ("all", "providers"):
            if isinstance(new_data.get(key), list):
                cleaned_list = []
                for p in new_data[key]:
                    if not isinstance(p, dict):
                        cleaned_list.append(p)
                        continue
                    pid = str(p.get("id") or "")
                    if pid == "assimilis-embedding":
                        changed = True
                        continue
                    models = p.get("models")
                    if isinstance(models, dict):
                        filtered = {
                            mk: mv for mk, mv in models.items()
                            if not is_broken_chat_model(pid, mk)
                            and not is_broken_chat_model(pid, (mv or {}).get("id") if isinstance(mv, dict) else "")
                        }
                        if len(filtered) != len(models):
                            p = {**p, "models": filtered}
                            changed = True
                    cleaned_list.append(p)
                new_data[key] = cleaned_list
        if isinstance(new_data.get("connected"), list) and "assimilis-embedding" in new_data["connected"]:
            new_data["connected"] = [x for x in new_data["connected"] if x != "assimilis-embedding"]
            changed = True
        if isinstance(new_data.get("default"), dict) and "assimilis-embedding" in new_data["default"]:
            dcopy = dict(new_data["default"])
            dcopy.pop("assimilis-embedding", None)
            new_data["default"] = dcopy
            changed = True
        return new_data, changed

    return data, False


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
    if body is not None and method in ("POST", "PUT", "PATCH"):
        body, _ = _sanitize_outgoing_json(path, body)
    payload = b""
    if body is not None and method in ("POST", "PUT", "PATCH"):
        payload = json.dumps(body).encode("utf-8")
        if len(payload) > MAX_BODY:
            raise OpenCodeError("Request too large")
    target = path
    effective_dir = default_workspace_dir()
    if query:
        clean = {}
        for k, v in query.items():
            if k == "directory" and isinstance(v, str) and len(v) < 1024:
                effective_dir = _sanitize_directory_value(v)
                clean[k] = effective_dir
        if clean:
            target += "?" + urlencode(clean)
    connection = http.client.HTTPConnection(HOST, PORT, timeout=TIMEOUT)
    try:
        headers = {"Accept": "application/json", "x-opencode-directory": effective_dir}
        basic_auth = _opencode_basic_auth_header()
        if basic_auth:
            headers["Authorization"] = basic_auth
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
        if resp.status < 300 and method == "GET":
            data, _ = _sanitize_incoming_json(path, data)
        return resp.status, data
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("Assimilis Code unavailable: %s", exc)
        return 503, {"error": "Assimilis Code is not running on this server. Install it with "
                              "server/deployment/assimilis-code/install.sh.", "available": False}
    finally:
        connection.close()


def stream_events(write, *, flush=None) -> None:
    """Relay OpenCode's event stream (permission requests, message parts, session status) to the World.

    ``write(bytes)`` raises when the browser goes away; the stream also ends after ``EVENT_SECONDS``."""
    connection = http.client.HTTPConnection(HOST, PORT, timeout=EVENT_SECONDS)
    try:
        sse_headers = {"Accept": "text/event-stream", "x-opencode-directory": default_workspace_dir()}
        basic_auth = _opencode_basic_auth_header()
        if basic_auth:
            sse_headers["Authorization"] = basic_auth
        connection.request(
            "GET",
            "/event",
            headers=sse_headers,
        )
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
        basic_auth = _opencode_basic_auth_header()
        if basic_auth:
            headers["Authorization"] = basic_auth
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
    """Writable runtime opencode.json path loaded via OPENCODE_CONFIG_DIR (VPS & Desktop)."""
    custom = os.environ.get("ASSIMILIS_CODE_RUNTIME_CONFIG", "").strip()
    if custom:
        return Path(custom)
    candidate = Path("/var/lib/assimilis-code/opencode.json")
    if candidate.parent.is_dir() and os.access(candidate.parent, os.W_OK):
        return candidate
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR) / "assimilis-code" / "opencode.json"
    except Exception:
        return Path.home() / ".local" / "state" / "assimilis-code" / "opencode.json"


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
    grouped: dict[str, dict[str, dict]] = {
        "assimilis-text": {
            "auto": {
                "name": "Auto · Assimilis picks by task",
                "reasoning": True,
                "interleaved": {"field": "reasoning_content"},
            }
        }
    }
    for m in cat.get("models") or []:
        t = str(m.get("type") or "text")
        if t == "embedding":
            continue
        mid = assimilis_provider.canonical_model_id(m)
        if not mid or is_broken_chat_model(f"assimilis-{t}", mid):
            continue
        pid = f"assimilis-{t}"
        label = str(m.get("label") or mid)
        prov = str(m.get("provider") or "").strip()
        display = f"{label} · {prov}" if prov and prov.lower() not in label.lower() else label
        entry: dict[str, Any] = {"name": display}
        if t in ("text", "code"):
            entry["reasoning"] = True
            entry["interleaved"] = {"field": "reasoning_content"}
        grouped.setdefault(pid, {})[mid] = entry

    providers: dict[str, dict] = {}
    for t_entry in cat.get("types") or []:
        tid = t_entry["id"]
        if tid == "embedding":
            continue  # OpenCode chat sessions only call /chat/completions; embedding models cannot answer prompts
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


def _fallback_default_model(provs: dict[str, dict], default_model: str) -> str:
    sanitized, _ = sanitize_opencode_model_ref(default_model)
    if sanitized and MODEL_REF.fullmatch(sanitized):
        return sanitized
    text_models = (provs.get("assimilis-text") or {}).get("models") or {}
    if "auto" in text_models:
        return "assimilis-text/auto"
    return ""


HUB_AGENT = "assimilis-hub"


def hub_mcp_entry() -> dict[str, Any]:
    """OpenCode's MCP entry for the Assimilis agent hub (server/mcp/assimilis_hub_mcp.py): hand work to other agents."""
    try:
        from api import agent_runtimes
        m = agent_runtimes.hub_mcp_command("opencode", "")
    except Exception:
        return {}
    env = {k: v for k, v in m["env"].items() if v and k != "ASSIMILIS_HUB_PARENT_RUN"}
    return {"type": "local", "command": [m["command"], *m["args"]], "environment": env, "enabled": True}


def write_runtime_opencode_config(providers: dict[str, dict] | None = None, default_model: str = "") -> str:
    """Persist runtime opencode.json (mode 0600) with ask-first permissions, Assimilis providers & Core model."""
    path = _runtime_config_path()
    if path is None:
        return ""
    provs = providers if providers is not None else build_assimilis_providers()
    doc: dict[str, Any] = {
        "$schema": "https://opencode.ai/config.json",
        "permission": {"edit": "ask", "bash": "ask", "webfetch": "allow"},
        "autoupdate": False,
        "share": "disabled",
        "disabled_providers": ["assimilis-embedding"],
        "provider": provs,
    }
    chosen_default = _fallback_default_model(provs, default_model)
    if chosen_default:
        doc["model"] = chosen_default
    mcp: dict[str, Any] = {}
    try:  # the owner's MCP servers from the key vault, then the hub
        from api import key_vault
        for name, spec in key_vault.mcp_servers().items():
            mcp[name] = ({"type": "remote", "url": spec["url"], "headers": spec.get("headers", {}), "enabled": True}
                         if spec.get("url") else
                         {"type": "local", "command": [spec["command"], *spec.get("args", [])],
                          "environment": spec.get("env", {}), "enabled": True})
    except Exception as exc:
        logger.debug("vault MCP servers for OpenCode: %s", exc)
    hub = hub_mcp_entry()
    if hub:
        mcp["assimilis-hub"] = hub
    if mcp:
        doc["mcp"] = mcp
    # Delegated jobs run as the "assimilis-hub" agent: nobody is there to answer "ask", so it may edit files and run
    # commands inside its job folder without stopping (owner, 2026-11-29). The owner's own sessions stay ask-first.
    doc["agent"] = {HUB_AGENT: {
        "mode": "primary",
        "description": "Assimilis agent hub: work handed to OpenCode by another Assimilis agent (runs unattended)",
        "permission": {"edit": "allow", "bash": "allow", "webfetch": "allow", "external_directory": "deny",
                       "doom_loop": "deny"},
    }}
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)
    tmp.replace(path)
    return str(path)


def repair_legacy_sessions(opencode_home: Path | None = None) -> dict[str, int]:
    """Idempotently repair saved OpenCode sessions pointing at /var/lib/assimilis-code(.local) or broken models."""
    stats = {"sessions_fixed": 0, "messages_fixed": 0, "db_rows_fixed": 0}
    home = opencode_home
    if home is None:
        cfg = _runtime_config_path()
        home = cfg.parent if cfg is not None else Path("/var/lib/assimilis-code")
    data_root = Path(home) / ".local" / "share" / "opencode"
    if not data_root.is_dir():
        return stats
    ws_dir = default_workspace_dir()

    # 1. Legacy JSON storage files (storage/session/**/*.json, storage/message/**/*.json)
    storage = data_root / "storage"
    if storage.is_dir():
        for sfile in (storage / "session").rglob("*.json") if (storage / "session").is_dir() else []:
            try:
                doc = json.loads(sfile.read_text(encoding="utf-8"))
                if not isinstance(doc, dict):
                    continue
                changed = False
                if _is_internal_opencode_dir(doc.get("directory")):
                    doc["directory"] = ws_dir
                    changed = True
                if isinstance(doc.get("model"), dict):
                    np, nm, c = sanitize_opencode_model(doc["model"].get("providerID"), doc["model"].get("modelID"))
                    if c:
                        doc["model"]["providerID"] = np
                        doc["model"]["modelID"] = nm
                        changed = True
                if doc.get("providerID") or doc.get("modelID"):
                    np, nm, c = sanitize_opencode_model(doc.get("providerID"), doc.get("modelID"))
                    if c:
                        doc["providerID"] = np
                        doc["modelID"] = nm
                        changed = True
                if changed:
                    sfile.write_text(json.dumps(doc, indent=2), encoding="utf-8")
                    stats["sessions_fixed"] += 1
            except Exception:
                continue
        for mfile in (storage / "message").rglob("*.json") if (storage / "message").is_dir() else []:
            try:
                doc = json.loads(mfile.read_text(encoding="utf-8"))
                if not isinstance(doc, dict):
                    continue
                changed = False
                if isinstance(doc.get("model"), dict):
                    np, nm, c = sanitize_opencode_model(doc["model"].get("providerID"), doc["model"].get("modelID"))
                    if c:
                        doc["model"]["providerID"] = np
                        doc["model"]["modelID"] = nm
                        changed = True
                if doc.get("providerID") or doc.get("modelID"):
                    np, nm, c = sanitize_opencode_model(doc.get("providerID"), doc.get("modelID"))
                    if c:
                        doc["providerID"] = np
                        doc["modelID"] = nm
                        changed = True
                if changed:
                    mfile.write_text(json.dumps(doc, indent=2), encoding="utf-8")
                    stats["messages_fixed"] += 1
            except Exception:
                continue

    # 2. SQLite opencode.db (OpenCode 1.x stores sessions & message JSON blobs in SQLite)
    db_path = data_root / "opencode.db"
    if db_path.is_file() and os.access(db_path, os.W_OK):
        try:
            conn = sqlite3.connect(str(db_path), timeout=2.0)
            try:
                cur = conn.cursor()
                tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
                if "session" in tables:
                    cols = {r[1] for r in cur.execute("PRAGMA table_info(session)").fetchall()}
                    if "directory" in cols and "id" in cols:
                        rows = cur.execute("SELECT id, directory FROM session WHERE directory LIKE '/var/lib/assimilis-code%'").fetchall()
                        for sid, sdir in rows:
                            if _is_internal_opencode_dir(sdir):
                                cur.execute("UPDATE session SET directory = ? WHERE id = ?", (ws_dir, sid))
                                stats["db_rows_fixed"] += 1
                if "message" in tables:
                    cols = {r[1] for r in cur.execute("PRAGMA table_info(message)").fetchall()}
                    if "data" in cols and "id" in cols:
                        rows = cur.execute(
                            "SELECT id, data FROM message WHERE data LIKE '%assimilis-embedding%' "
                            "OR data LIKE '%gemini-embedding%' OR data LIKE '%gemini-4-hydrogen%'"
                        ).fetchall()
                        for mid, raw in rows:
                            try:
                                doc = json.loads(raw)
                            except Exception:
                                continue
                            if not isinstance(doc, dict):
                                continue
                            changed = False
                            if isinstance(doc.get("model"), dict):
                                np, nm, c = sanitize_opencode_model(doc["model"].get("providerID"), doc["model"].get("modelID"))
                                if c:
                                    doc["model"]["providerID"] = np
                                    doc["model"]["modelID"] = nm
                                    changed = True
                            if doc.get("providerID") or doc.get("modelID"):
                                np, nm, c = sanitize_opencode_model(doc.get("providerID"), doc.get("modelID"))
                                if c:
                                    doc["providerID"] = np
                                    doc["modelID"] = nm
                                    changed = True
                            if changed:
                                cur.execute("UPDATE message SET data = ? WHERE id = ?", (json.dumps(doc), mid))
                                stats["db_rows_fixed"] += 1
                conn.commit()
            finally:
                conn.close()
        except Exception as exc:
            logger.debug("OpenCode SQLite legacy session repair skipped: %s", exc)
    return stats


def sync_assimilis_provider(default_model: str = "") -> dict:
    """Register Assimilis (all models, grouped by type) as custom OpenAI-compatible providers in OpenCode."""
    from api import assimilis_provider

    tok = assimilis_provider.key()
    provs = build_assimilis_providers(api_key=tok)
    chosen_default = _fallback_default_model(provs, default_model)
    written = ""
    try:
        written = write_runtime_opencode_config(provs, default_model=chosen_default)
    except OSError as exc:
        logger.debug("Could not write runtime opencode.json: %s", exc)
    try:
        repair_legacy_sessions()
    except Exception:
        pass
    pushed: list[str] = []
    patch_status = 0
    if provs:
        patch_body: dict[str, Any] = {"provider": provs}
        if chosen_default:
            patch_body["model"] = chosen_default
        patch_status, _ = _internal_call("PATCH", "/config", patch_body)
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
    core_ref = core_model_ref().get("opencode") or ""
    sync_info = sync_assimilis_provider(default_model=core_ref)
    if unavailable:
        return 503, {"error": "Assimilis Code is not running on this server.", "available": False, "assimilis": sync_info}
    return 200, {"shared": shared, "failed": failed, "assimilis": sync_info, "model": core_ref}


def _to_opencode_ref(model: str, provider: str = "", raw_ref: str = "") -> str:
    """Convert any Assimilis (model, provider) pair into an OpenCode 'provider/model' reference."""
    from api import assimilis_provider, model_catalog

    raw = re.sub(r"^@([a-z0-9._-]+)#[^:]+:", r"@\1:", str(raw_ref or model or "").strip(), flags=re.IGNORECASE)
    clean_model = re.sub(r"^@([a-z0-9._-]+)#[^:]+:", r"@\1:", str(model or "").strip(), flags=re.IGNORECASE)
    prov_l = str(provider or "").strip().lower()
    if "antigravity" in prov_l:
        prov_l = "antigravity"
    elif "openrouter" in prov_l:
        prov_l = "openrouter"
    elif "anthropic" in prov_l:
        prov_l = "anthropic"
    elif "openai-codex" in prov_l or "codex" in prov_l:
        prov_l = "openai-codex"
    elif "openai" in prov_l:
        prov_l = "openai"
    if not clean_model and not raw:
        return ""
    if clean_model.startswith("assimilis-") and "/" in clean_model and MODEL_REF.fullmatch(clean_model):
        return clean_model

    # Prefer direct OpenCode provider only when Assimilis actually holds a direct API key for it;
    # otherwise (Antigravity, Codex, local Ollama/LM Studio, or shared proxy models) route through Assimilis!
    oc_provider = ASSIMILIS_TO_OPENCODE.get(prov_l, "")
    if "/" in clean_model and not oc_provider:
        oc_provider = "openrouter" if prov_l == "openrouter" else ""
    direct_keys = {}
    if oc_provider:
        try:
            direct_keys = assimilis_keys()
        except Exception:
            direct_keys = {}
    if oc_provider and clean_model and oc_provider in direct_keys:
        ref = f"{oc_provider}/{clean_model}"
        return ref if MODEL_REF.fullmatch(ref) else ""

    # Match against the unified catalog so Antigravity & Hermes models map to their exact registered OpenCode ID
    try:
        cat = model_catalog.catalog()
        for entry in cat.get("models") or []:
            runs = entry.get("runs") or {}
            cid = assimilis_provider.canonical_model_id(entry)
            if not cid:
                continue
            cands = {cid, str(runs.get("assimilis") or ""), str(runs.get("hermes") or ""), str(runs.get("opencode") or "")}
            if raw in cands or clean_model in cands:
                oc_run = str(runs.get("opencode") or "")
                if oc_run and MODEL_REF.fullmatch(oc_run):
                    return oc_run
                ref = f"assimilis-{entry.get('type') or 'text'}/{cid}"
                if MODEL_REF.fullmatch(ref):
                    return ref
            if prov_l and cid.endswith(":" + clean_model) and prov_l in cid.lower():
                ref = f"assimilis-{entry.get('type') or 'text'}/{cid}"
                if MODEL_REF.fullmatch(ref):
                    return ref
    except Exception:
        pass

    mtype = model_catalog.kind_of(clean_model or raw, clean_model or raw)
    if raw.startswith("@"):
        hermes_ref = raw
    elif prov_l and clean_model and not clean_model.startswith(prov_l + ":"):
        hermes_ref = f"@{prov_l}:{clean_model}"
    else:
        hermes_ref = clean_model or raw
    ref = f"assimilis-{mtype}/{hermes_ref}"
    return ref if MODEL_REF.fullmatch(ref) else ""


def core_model_ref(model: str = "", provider: str = "") -> dict:
    """Model chosen for OpenCode on the Core (api/agent_models.py), falling back to Assimilis chat default."""
    from api import agent_models
    from api.config import get_effective_default_model, resolve_model_provider

    chosen_model = str(model or "").strip()
    chosen_provider = str(provider or "").strip()
    source = "explicit"
    if not chosen_model:
        saved = agent_models.model_for("opencode")
        if saved.get("model"):
            chosen_model = saved["model"]
            chosen_provider = saved.get("provider") or ""
            source = "core"
    if not chosen_model:
        raw_default = get_effective_default_model() or ""
        source = "chat_default"
        try:
            resolved, prov, _ = resolve_model_provider(raw_default)
        except Exception:
            resolved, prov = raw_default, ""
        chosen_model = str(resolved or raw_default)
        chosen_provider = str(prov or "")
        ref = _to_opencode_ref(chosen_model, chosen_provider, raw_ref=raw_default)
    else:
        ref = _to_opencode_ref(chosen_model, chosen_provider, raw_ref=chosen_model)
    return {"model": chosen_model, "provider": chosen_provider, "opencode": ref, "source": source}


def apply_core_model(model: str = "", provider: str = "") -> dict:
    """Push the Core's chosen model (API, local, or Antigravity) into OpenCode's live config + runtime file."""
    info = core_model_ref(model=model, provider=provider)
    ref = info.get("opencode") or ""
    sync_info = sync_assimilis_provider(default_model=ref)
    patched = bool(sync_info.get("live_patched"))
    if ref and not patched:
        st, _ = _internal_call("PATCH", "/config", {"model": ref})
        patched = 200 <= st < 300
    return {**info, "live_patched": patched, "config_path": sync_info.get("config_path") or "", "providers": sync_info.get("providers") or []}


def assimilis_model() -> dict:
    """The model OpenCode uses now (Core override first, else Assimilis chat default), as an OpenCode ref."""
    info = core_model_ref()
    return {"model": info["model"], "provider": info["provider"], "opencode": info["opencode"]}


# ── Assimilis V2: Full OpenCode Web App served at /opencode/ behind the ONE Assimilis login ──────────────────
OPENCODE_PREFIX = "/opencode"
_HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade",
})
_DROP_IN = _HOP_HEADERS | {"cookie", "authorization", "accept-encoding", "content-length", "host"}
_DROP_OUT = _HOP_HEADERS | {"set-cookie", "content-length", "content-encoding", "content-security-policy", "x-frame-options"}
_HTML_ASSET_RE = re.compile(r'((?:src|href)=["\'])(/(?:_?assets/|icons/|favicon[^"\']*|apple-touch-icon[^"\']*|site\.webmanifest|social-share\.png))')
_MANIFEST_LINK_RE = re.compile(r'(<link\b[^>]*rel=["\']manifest["\'][^>]*?)(\s*/?>)', re.IGNORECASE)
_CSS_ASSET_RE = re.compile(r'(url\(\s*["\']?)(/_?assets/|/icons/)')
_JS_ROUTER_PATH_RE = re.compile(r'window\.location\.pathname\.replace\(/\^\\/\+/\s*,\s*"/"\)')
_JS_ROUTER_PATH_V2_RE = re.compile(r'window\.location\.pathname(?=\+window\.location\.search)')
_JS_PRELOAD_BASE_RE = re.compile(r'(function\(\s*([a-zA-Z_$][\w$]*)\s*\)\s*\{\s*return\s*)["\'`]/["\'`](\s*\+\s*\2\s*\})')
_JS_SW_RE = re.compile(r'navigator\.serviceWorker\.register\((["\'`])/sw\.js\1\)')
_JS_ASSET_RE = re.compile(r'(["\'`])(/_?assets/|/icons/)')

_SYNC_LOCK = threading.Lock()
_SYNC_LAST_AT = 0.0
_LOCAL_PROC_LOCK = threading.Lock()
_LOCAL_PROC: subprocess.Popen | None = None


def is_web_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == OPENCODE_PREFIX or p.startswith(OPENCODE_PREFIX + "/")


def _tcp_listening(host: str, port: int, timeout: float = 0.2) -> bool:
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except OSError:
        return False


def _cleanup_local_proc() -> None:
    global _LOCAL_PROC
    proc = _LOCAL_PROC
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=2)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


atexit.register(_cleanup_local_proc)


def _opencode_bin() -> str:
    explicit = os.environ.get("ASSIMILIS_CODE_BIN", "").strip()
    if explicit and Path(explicit).is_file():
        return explicit
    repo_root = Path(__file__).resolve().parents[2]
    exe = "opencode.exe" if os.name == "nt" else "opencode"
    bundled = repo_root / "components" / "opencode" / "bin" / exe
    if bundled.is_file():
        return str(bundled)
    return shutil.which("opencode") or ""


def _opencode_server_password() -> str:
    """Server-local loopback password shared between `opencode serve` and `opencode_proxy` (never sent to browser)."""
    env_pw = os.environ.get("OPENCODE_PASSWORD") or os.environ.get("OPENCODE_SERVER_PASSWORD") or ""
    if env_pw.strip():
        return env_pw.strip()
    for cand in (
        Path("/var/lib/assimilis-code/server-password.env"),
        Path(os.environ.get("HERMES_WEBUI_STATE_DIR") or (Path.home() / ".local" / "state" / "assimilis-webui")) / "opencode-server-password.env",
    ):
        try:
            if cand.is_file():
                for line in cand.read_text(encoding="utf-8").splitlines():
                    if line.startswith("OPENCODE_PASSWORD="):
                        val = line.split("=", 1)[1].strip()
                        if val:
                            return val
        except OSError:
            pass
    try:
        import secrets
        dest = Path(os.environ.get("HERMES_WEBUI_STATE_DIR") or (Path.home() / ".local" / "state" / "assimilis-webui")) / "opencode-server-password.env"
        dest.parent.mkdir(parents=True, exist_ok=True)
        pw = "asim_oc_" + secrets.token_hex(20)
        fd = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(f"OPENCODE_PASSWORD={pw}\n")
        return pw
    except OSError:
        return ""


def _opencode_basic_auth_header() -> str:
    pw = _opencode_server_password()
    if not pw:
        return ""
    tok = base64.b64encode(f"opencode:{pw}".encode("utf-8")).decode("ascii")
    return f"Basic {tok}"


def ensure_local_server() -> bool:
    """On Desktop (no systemd socket), lazily launch local `opencode serve` if the binary is installed."""
    global _LOCAL_PROC
    if _tcp_listening(HOST, PORT):
        return True
    if os.environ.get("ASSIMILIS_CODE_NO_AUTOSPAWN") == "1":
        return False
    bin_path = _opencode_bin()
    if not bin_path or not Path(bin_path).is_file():
        return False
    with _LOCAL_PROC_LOCK:
        if _tcp_listening(HOST, PORT):
            return True
        if _LOCAL_PROC is None or _LOCAL_PROC.poll() is not None:
            env = dict(os.environ)
            pw = _opencode_server_password()
            if pw:
                env["OPENCODE_PASSWORD"] = pw
            cfg_path = _runtime_config_path()
            if cfg_path:
                try:
                    write_runtime_opencode_config(default_model=core_model_ref().get("opencode") or "")
                    env["OPENCODE_CONFIG"] = str(cfg_path)
                    env["OPENCODE_CONFIG_DIR"] = str(cfg_path.parent)
                except Exception:
                    pass
            elif (Path(__file__).resolve().parents[1] / "deployment" / "assimilis-code" / "opencode.json").is_file():
                env.setdefault("OPENCODE_CONFIG", str(Path(__file__).resolve().parents[1] / "deployment" / "assimilis-code" / "opencode.json"))
            popen_kwargs: dict[str, Any] = {
                "cwd": default_workspace_dir(),
                "env": env,
                "stdout": subprocess.DEVNULL,
                "stderr": subprocess.DEVNULL,
            }
            if os.name == "nt":
                popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            else:
                popen_kwargs["start_new_session"] = True
            _LOCAL_PROC = subprocess.Popen(
                [bin_path, "serve", "--hostname", HOST, "--port", str(PORT)],
                **popen_kwargs,
            )
    deadline = time.time() + 10.0
    while time.time() < deadline:
        if _tcp_listening(HOST, PORT):
            return True
        time.sleep(0.2)
    return _tcp_listening(HOST, PORT)


def _sync_on_open_soon() -> None:
    """Share Assimilis keys, providers (incl. Antigravity), and Core's model choice when OpenCode opens."""
    global _SYNC_LAST_AT
    now = time.time()
    with _SYNC_LOCK:
        if now - _SYNC_LAST_AT < 60.0:
            return
        _SYNC_LAST_AT = now

    def _run():
        try:
            share_keys()
        except Exception as exc:
            logger.debug("OpenCode sync_on_open failed: %s", exc)

    threading.Thread(target=_run, name="opencode-v2-sync", daemon=True).start()


def _csrf_token_for_handler(handler) -> str:
    try:
        from api.auth import csrf_token_for_session, is_auth_enabled, parse_cookie, verify_session
        if not is_auth_enabled():
            return ""
        cookie_val = parse_cookie(handler) or getattr(handler, "_trusted_auth_session_cookie_value", None)
        if cookie_val and verify_session(cookie_val):
            return csrf_token_for_session(cookie_val) or ""
    except Exception:
        pass
    return ""


def _rewrite_opencode_css(raw: bytes) -> bytes:
    """Rewrite root-relative /assets/ font and media URLs inside OpenCode stylesheets."""
    text = raw.decode("utf-8", errors="replace")
    return _CSS_ASSET_RE.sub(rf"\1{OPENCODE_PREFIX}\2", text).encode("utf-8")


def _rewrite_opencode_js(raw: bytes) -> bytes:
    """Strip /opencode (and /assimilis/opencode) mount prefix when OpenCode's Solid Router reads
    window.location.pathname, and rewrite hardcoded /_assets/, /assets/, /icons/, /sw.js, and
    Vite/Rolldown preload-helper base paths."""
    has_router = b"window.location.pathname" in raw
    has_preload = b"vite:preloadError" in raw
    has_assets = b"/assets/" in raw or b"/_assets/" in raw or b"/icons/" in raw or b"/sw.js" in raw
    if not has_router and not has_preload and not has_assets:
        return raw
    text = raw.decode("utf-8", errors="replace")
    if has_router:
        prefix_esc = OPENCODE_PREFIX.replace("/", r"\/")
        replacement = (
            f'(window.location.pathname'
            f'.replace(/^\\/assimilis{prefix_esc}(?=\\/|$)/,"")'
            f'.replace(/^{prefix_esc}(?=\\/|$)/,"")'
            f'.replace(/^\\/+/,"/")||"/")'
        )
        text = _JS_ROUTER_PATH_RE.sub(lambda _m: replacement, text)
        text = _JS_ROUTER_PATH_V2_RE.sub(lambda _m: replacement, text)
    if has_preload:
        text = _JS_PRELOAD_BASE_RE.sub(rf'\1"{OPENCODE_PREFIX}/"\3', text)
    if has_assets:
        text = _JS_ASSET_RE.sub(rf"\1{OPENCODE_PREFIX}\2", text)
        text = _JS_SW_RE.sub(
            rf'navigator.serviceWorker.register(\1{OPENCODE_PREFIX}/sw.js\1).catch(function(){{}})',
            text,
        )
    return text.encode("utf-8")


def _rewrite_opencode_manifest(raw: bytes) -> bytes:
    """Scope OpenCode's web manifest under /opencode/ so manifest icons and start_url do not 404 at root."""
    try:
        doc = json.loads(raw.decode("utf-8", errors="replace"))
        if isinstance(doc, dict):
            for key in ("id", "start_url", "scope"):
                if doc.get(key) == "/":
                    doc[key] = OPENCODE_PREFIX + "/"
            icons = doc.get("icons")
            if isinstance(icons, list):
                for icon in icons:
                    if isinstance(icon, dict):
                        src = str(icon.get("src") or "")
                        if src.startswith("/") and not src.startswith(OPENCODE_PREFIX + "/"):
                            icon["src"] = OPENCODE_PREFIX + src
            return json.dumps(doc).encode("utf-8")
    except Exception:
        pass
    return raw


def _rewrite_opencode_html(raw: bytes, csrf_token: str) -> bytes:
    """Rewrite OpenCode's HTML so every asset, fetch, XHR, EventSource, WebSocket, dynamic CSS preload,
    and history route stays under /opencode/ behind Assimilis's one login + CSRF token."""
    text = raw.decode("utf-8", errors="replace")
    text = _HTML_ASSET_RE.sub(rf"\1{OPENCODE_PREFIX}\2", text)
    text = _MANIFEST_LINK_RE.sub(
        lambda m: m.group(0) if "crossorigin" in m.group(1).lower() else f'{m.group(1)} crossorigin="use-credentials"{m.group(2)}',
        text,
    )
    shim = (
        '<script id="assimilis-opencode-bridge">(function(){'
        f'var P={json.dumps(OPENCODE_PREFIX)},PA="/assimilis"+P,T={json.dumps(csrf_token)};'
        'try{if(!localStorage.getItem("opencode-color-scheme"))localStorage.setItem("opencode-color-scheme","dark");'
        'for(var li=localStorage.length-1;li>=0;li--){var lk=localStorage.key(li)||"",lv=localStorage.getItem(lk)||"";'
        'if(lk.indexOf("/var/lib/assimilis-code")!==-1||lv.indexOf("/var/lib/assimilis-code")!==-1)localStorage.removeItem(lk);}'
        '}catch(_){}'
        'function px(u){'
        'if(typeof u!=="string")return u;'
        'if(u.startsWith(P+"/")||u===P)return u;'
        'if(u.startsWith(PA+"/")||u===PA)return u.slice(10);'
        'if(u.startsWith("/")&&!u.startsWith("//"))return P+u;'
        'try{var x=new URL(u,location.href);if(x.origin===location.origin){if(x.pathname.startsWith(PA+"/")||x.pathname===PA)return x.origin+x.pathname.slice(10)+x.search+x.hash;if(!x.pathname.startsWith(P+"/")&&x.pathname!==P)return x.origin+P+x.pathname+x.search+x.hash;}}catch(_){}'
        'return u;}'
        'function pxHist(u){'
        'if(u==null||u==="")return u;'
        'var s=String(u);'
        'if(s.startsWith(P+"/")||s===P||s.startsWith(PA+"/")||s===PA)return s;'
        'if(s.startsWith("/")&&!s.startsWith("//"))return P+(s==="/"?"/":s);'
        'return px(s);}'
        'if(window.history){'
        '["pushState","replaceState"].forEach(function(k){'
        'var fn=history[k];if(typeof fn!=="function")return;'
        'history[k]=function(st,ti,url){return arguments.length>=3&&url!==undefined&&url!==null?fn.call(this,st,ti,pxHist(url)):fn.apply(this,arguments);};'
        '});}'
        'try{'
        'function pxAsset(v){if(typeof v!=="string")return v;if(v.startsWith("/assets/")||v.startsWith("/_assets/")||v.startsWith("/icons/"))return P+v;try{var x=new URL(v,location.href);if(x.origin===location.origin&&(x.pathname.startsWith("/assets/")||x.pathname.startsWith("/_assets/")||x.pathname.startsWith("/icons/")))return x.origin+P+x.pathname+x.search+x.hash;}catch(_){}return v;}'
        'var ld=Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype,"href");'
        'if(ld&&ld.set){Object.defineProperty(HTMLLinkElement.prototype,"href",{configurable:true,enumerable:ld.enumerable,get:ld.get,set:function(v){return ld.set.call(this,pxAsset(v));}});}'
        'var lsa=HTMLLinkElement.prototype.setAttribute;'
        'HTMLLinkElement.prototype.setAttribute=function(n,v){if(String(n).toLowerCase()==="href")v=pxAsset(v);return lsa.call(this,n,v);};'
        '}catch(_){}'
        'var _f=window.fetch;'
        'window.fetch=function(i,n){'
        'var opts=n?Object.assign({},n):{};'
        'var m=(opts.method||(i&&typeof i==="object"&&i.method)||"GET").toUpperCase();'
        'if(typeof i==="string"){i=px(i);}'
        'else if(i&&typeof URL!=="undefined"&&i instanceof URL){i=new URL(px(i.href));}'
        'else if(i&&typeof Request!=="undefined"&&i instanceof Request){var nu=px(i.url);if(nu!==i.url)i=new Request(nu,i);}'
        'if(T&&m!=="GET"&&m!=="HEAD"&&m!=="OPTIONS"){var h=new Headers(opts.headers||(i&&i.headers)||undefined);if(!h.has("X-Hermes-CSRF-Token"))h.set("X-Hermes-CSRF-Token",T);opts.headers=h;}'
        'if(!opts.credentials)opts.credentials="same-origin";'
        'return _f.call(this,i,opts);};'
        'var _ES=window.EventSource;'
        'if(_ES){window.EventSource=function(u,c){return new _ES(px(String(u)),c);};window.EventSource.prototype=_ES.prototype;}'
        'var _xo=XMLHttpRequest.prototype.open,_xs=XMLHttpRequest.prototype.send;'
        'XMLHttpRequest.prototype.open=function(m,u){this._am=String(m||"GET").toUpperCase();var a=Array.prototype.slice.call(arguments);a[1]=px(String(u));return _xo.apply(this,a);};'
        'XMLHttpRequest.prototype.send=function(){if(T&&this._am&&this._am!=="GET"&&this._am!=="HEAD"){try{this.setRequestHeader("X-Hermes-CSRF-Token",T);}catch(_){}}return _xs.apply(this,arguments);};'
        'var _WS=window.WebSocket;'
        'if(_WS){window.WebSocket=function(u,p){var nu=String(u);try{var x=new URL(nu,location.href);if(x.host===location.host&&!x.pathname.startsWith(P+"/")){nu=x.protocol+"//"+x.host+P+x.pathname+x.search;}}catch(_){}return p!==undefined?new _WS(nu,p):new _WS(nu);};window.WebSocket.prototype=_WS.prototype;}'
        'var _WK=window.Worker;'
        'if(_WK){window.Worker=function(u,o){var nu=typeof u==="string"?px(u):(u&&typeof URL!=="undefined"&&u instanceof URL?new URL(px(u.href)):u);return o!==undefined?new _WK(nu,o):new _WK(nu);};window.Worker.prototype=_WK.prototype;}'
        '})();</script>'
    )
    if "<head>" in text:
        text = text.replace("<head>", "<head>" + shim, 1)
    elif "<head " in text:
        text = re.sub(r"(<head\b[^>]*>)", r"\1" + shim, text, count=1)
    else:
        text = shim + text
    return text.encode("utf-8")


def _decodes_to_internal_opencode_dir(segment: str) -> bool:
    """Detect base64url-encoded /var/lib/assimilis-code* workspace routes from stale browser sessions."""
    if not segment or len(segment) < 8 or not re.fullmatch(r"[A-Za-z0-9_-]+", segment):
        return False
    try:
        padded = segment + "=" * (-len(segment) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        return _is_internal_opencode_dir(decoded)
    except Exception:
        return False


def proxy_http(handler, method: str, parsed) -> bool:
    """Reverse-proxy OpenCode's full web app at /opencode/* behind Assimilis's one login (VPS & Desktop)."""
    raw_path = parsed.path or OPENCODE_PREFIX
    if raw_path == OPENCODE_PREFIX:
        handler.send_response(302)
        handler.send_header("Location", OPENCODE_PREFIX + "/" + (("?" + parsed.query) if parsed.query else ""))
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    subpath = raw_path[len(OPENCODE_PREFIX):] or "/"
    first_seg = subpath.lstrip("/").split("/", 1)[0]
    if method in ("GET", "HEAD") and _decodes_to_internal_opencode_dir(first_seg):
        handler.send_response(302)
        handler.send_header("Location", OPENCODE_PREFIX + "/")
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    query_str = parsed.query or ""
    if query_str:
        pairs = parse_qsl(query_str, keep_blank_values=True)
        q_changed = False
        fixed_pairs = []
        for k, v in pairs:
            if k == "directory" and _is_internal_opencode_dir(v):
                fixed_pairs.append((k, default_workspace_dir()))
                q_changed = True
            else:
                fixed_pairs.append((k, v))
        if q_changed:
            query_str = urlencode(fixed_pairs)
    target = subpath + (("?" + query_str) if query_str else "")

    if not ensure_local_server():
        building_html = None
        if "text/html" in str(handler.headers.get("Accept") or ""):
            try:
                from api.component_build_status import building_page_if_active
                building_html = building_page_if_active("opencode", "OpenCode")
            except Exception:
                building_html = None
        if building_html is not None:
            msg = building_html
            ctype = "text/html; charset=utf-8"
        else:
            msg = b"OpenCode is not running on this machine yet. Start assimilis-code.socket or install `opencode`."
            ctype = "text/plain; charset=utf-8"
        handler.send_response(503)
        handler.send_header("Content-Type", ctype)
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(msg)
        return True

    if method == "GET" and subpath in ("/", "/index.html"):
        _sync_on_open_soon()

    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY * 16:
        handler.close_connection = True
        msg = b"Request body too large"
        handler.send_response(413)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        handler.wfile.write(msg)
        return True

    body = handler.rfile.read(n) if n > 0 else None
    if body and method in ("POST", "PATCH") and (
        subpath == "/config" or subpath.endswith(("/message", "/prompt_async"))
    ):
        try:
            parsed_body = json.loads(body.decode("utf-8"))
            sanitized_body, changed = _sanitize_outgoing_json(subpath, parsed_body)
            if changed:
                body = json.dumps(sanitized_body).encode("utf-8")
        except Exception:
            pass

    in_headers = {k: v for k, v in handler.headers.items() if k.lower() not in _DROP_IN}
    in_headers["Host"] = f"{HOST}:{PORT}"
    in_headers["Accept-Encoding"] = "identity"
    basic_auth = _opencode_basic_auth_header()
    if basic_auth:
        in_headers["Authorization"] = basic_auth
    existing_dir_key = next((k for k in in_headers if k.lower() == "x-opencode-directory"), None)
    if existing_dir_key is not None:
        in_headers[existing_dir_key] = _sanitize_directory_value(in_headers[existing_dir_key])
    else:
        in_headers["x-opencode-directory"] = default_workspace_dir()

    is_sse_path = subpath in ("/event", "/global/event") or "text/event-stream" in str(handler.headers.get("Accept") or "").lower()
    conn = http.client.HTTPConnection(HOST, PORT, timeout=EVENT_SECONDS if is_sse_path else TIMEOUT)
    try:
        conn.request(method, target, body=body, headers=in_headers)
        res = conn.getresponse()
        ctype = str(res.getheader("Content-Type") or "")
        out_headers = [(k, v) for k, v in res.getheaders() if k.lower() not in _DROP_OUT]

        # Stream Server-Sent Events live without buffering
        if "text/event-stream" in ctype.lower():
            handler.close_connection = True
            handler.send_response(res.status)
            for k, v in out_headers:
                handler.send_header(k, v)
            handler.send_header("Cache-Control", "no-cache")
            handler.send_header("X-Accel-Buffering", "no")
            handler.send_header("Connection", "close")
            handler.send_header("X-Frame-Options", "SAMEORIGIN")
            handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
            handler.end_headers()
            try:
                while True:
                    chunk = res.read1(16384) if hasattr(res, "read1") else res.read(4096)
                    if not chunk:
                        break
                    handler.wfile.write(chunk)
                    handler.wfile.flush()
            except (OSError, http.client.HTTPException):
                pass
            return True

        data = res.read(MAX_RESPONSE + 1)
        if len(data) > MAX_RESPONSE:
            msg = b"OpenCode response too large"
            handler.send_response(502)
            handler.send_header("Content-Type", "text/plain; charset=utf-8")
            handler.send_header("Content-Length", str(len(msg)))
            handler.end_headers()
            if method != "HEAD":
                handler.wfile.write(msg)
            return True

        ctype_l = ctype.lower()
        if method != "HEAD":
            if "text/html" in ctype_l:
                data = _rewrite_opencode_html(data, _csrf_token_for_handler(handler))
            elif "text/css" in ctype_l:
                data = _rewrite_opencode_css(data)
            elif "javascript" in ctype_l or "ecmascript" in ctype_l:
                data = _rewrite_opencode_js(data)
            elif subpath == "/site.webmanifest" or "manifest" in ctype_l:
                data = _rewrite_opencode_manifest(data)
            elif "application/json" in ctype_l and method == "GET" and res.status < 300 and (
                subpath in ("/provider", "/config/providers") or subpath.endswith("/message")
            ):
                try:
                    parsed_resp = json.loads(data.decode("utf-8"))
                    sanitized_resp, changed = _sanitize_incoming_json(subpath, parsed_resp)
                    if changed:
                        data = json.dumps(sanitized_resp).encode("utf-8")
                except Exception:
                    pass

        handler.send_response(res.status)
        for k, v in out_headers:
            handler.send_header(k, v)
        try:
            from api.helpers import flush_pending_auth_cookies
            flush_pending_auth_cookies(handler)
        except Exception:
            pass
        handler.send_header("Content-Length", str(len(data)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(data)
        return True
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("OpenCode web proxy failed: %s", exc)
        msg = b"OpenCode did not answer on loopback. Try again in a moment."
        handler.send_response(502)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(msg)
        return True
    finally:
        conn.close()
