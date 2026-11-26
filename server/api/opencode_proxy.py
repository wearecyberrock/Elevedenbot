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
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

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
                              "server/deployment/assimilis-code/.", "available": False}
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
        mid = assimilis_provider.canonical_model_id(m)
        if not mid:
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
    if default_model and MODEL_REF.fullmatch(default_model):
        return default_model
    text_models = (provs.get("assimilis-text") or {}).get("models") or {}
    if "auto" in text_models:
        return "assimilis-text/auto"
    return ""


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
        "provider": provs,
    }
    chosen_default = _fallback_default_model(provs, default_model)
    if chosen_default:
        doc["model"] = chosen_default
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)
    tmp.replace(path)
    return str(path)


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

    raw = str(raw_ref or model or "").strip()
    clean_model = str(model or "").strip()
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
_HTML_ASSET_RE = re.compile(r'((?:src|href)=["\'])(/(?:assets/|favicon[^"\']*|apple-touch-icon[^"\']*|site\.webmanifest|social-share\.png))')
_MANIFEST_LINK_RE = re.compile(r'(<link\b[^>]*rel=["\']manifest["\'][^>]*?)(\s*/?>)', re.IGNORECASE)
_CSS_ASSET_RE = re.compile(r'(url\(\s*["\']?)(/assets/)')
_JS_ROUTER_PATH_RE = re.compile(r'window\.location\.pathname\.replace\(/\^\\/\+/\s*,\s*"/"\)')
_JS_ASSET_RE = re.compile(r'(["\'`])(/assets/)')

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


def ensure_local_server() -> bool:
    """On Desktop (no systemd socket), lazily launch local `opencode serve` if the binary is installed."""
    global _LOCAL_PROC
    if _tcp_listening(HOST, PORT):
        return True
    if os.environ.get("ASSIMILIS_CODE_NO_AUTOSPAWN") == "1":
        return False
    bin_path = os.environ.get("ASSIMILIS_CODE_BIN") or shutil.which("opencode") or ""
    if not bin_path or not Path(bin_path).is_file():
        return False
    with _LOCAL_PROC_LOCK:
        if _tcp_listening(HOST, PORT):
            return True
        if _LOCAL_PROC is None or _LOCAL_PROC.poll() is not None:
            env = dict(os.environ)
            cfg_path = _runtime_config_path()
            if cfg_path:
                try:
                    write_runtime_opencode_config(default_model=core_model_ref().get("opencode") or "")
                    env["OPENCODE_CONFIG"] = str(cfg_path)
                except Exception:
                    pass
            elif (Path(__file__).resolve().parents[1] / "deployment" / "assimilis-code" / "opencode.json").is_file():
                env.setdefault("OPENCODE_CONFIG", str(Path(__file__).resolve().parents[1] / "deployment" / "assimilis-code" / "opencode.json"))
            _LOCAL_PROC = subprocess.Popen(
                [bin_path, "serve", "--hostname", HOST, "--port", str(PORT)],
                env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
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
    window.location.pathname, and rewrite hardcoded /assets/ strings (workers, sprites, icons)."""
    has_router = b"window.location.pathname.replace(" in raw
    has_assets = b"/assets/" in raw
    if not has_router and not has_assets:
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
    if has_assets:
        text = _JS_ASSET_RE.sub(rf"\1{OPENCODE_PREFIX}\2", text)
    return text.encode("utf-8")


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
        'try{if(!localStorage.getItem("opencode-color-scheme"))localStorage.setItem("opencode-color-scheme","dark");}catch(_){}'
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
        'var ld=Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype,"href");'
        'if(ld&&ld.set){Object.defineProperty(HTMLLinkElement.prototype,"href",{configurable:true,enumerable:ld.enumerable,get:ld.get,set:function(v){return ld.set.call(this,typeof v==="string"&&v.startsWith("/assets/")?P+v:v);}});}'
        'var lsa=HTMLLinkElement.prototype.setAttribute;'
        'HTMLLinkElement.prototype.setAttribute=function(n,v){if(String(n).toLowerCase()==="href"&&typeof v==="string"&&v.startsWith("/assets/"))v=P+v;return lsa.call(this,n,v);};'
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
    target = subpath + (("?" + parsed.query) if parsed.query else "")

    if not ensure_local_server():
        msg = b"OpenCode is not running on this machine yet. Start assimilis-code.socket or install `opencode`."
        handler.send_response(503)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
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
    in_headers = {k: v for k, v in handler.headers.items() if k.lower() not in _DROP_IN}
    in_headers["Host"] = f"{HOST}:{PORT}"
    in_headers["Accept-Encoding"] = "identity"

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
