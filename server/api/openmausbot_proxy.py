"""OpenMausBot integration & reverse proxy for Assimilis V2 (Desktop & VPS).

Proxies ``/mausbot/*`` to OpenMausBot's bundled Node server (``components/openmausbot/dist-server/index.js``)
running on loopback behind Assimilis's ONE login + CSRF (no second login / no pairing gate), keeps all
OpenMausBot state inside Assimilis's own data folder (``<STATE_DIR>/openmausbot`` via ``OMB_DATA_DIR``),
and provides bidirectional model sharing + task delegation:

1. **Assimilis & Antigravity -> OpenMausBot:**
   * Registers an ``openai-compat`` provider instance (``openai-compat-assimilis``) pointing at
     ``http://127.0.0.1:<PORT>/api/public/assimilis/v1`` with Assimilis's server-local Bearer token,
     so every Assimilis model (Hermes providers, Antigravity OAuth, OpenCode, Higgsfield, Speech)
     shows up natively inside OpenMausBot's model picker.
   * Shares Assimilis's configured direct API keys (OpenAI, OpenRouter, Anthropic, Groq, DeepSeek,
     Mistral, xAI) into OpenMausBot's ``config.json`` (mode 0600; keys never reach the browser).
   * Live-applies the model chosen for OpenMausBot on the Core (``apply_core_model``).

2. **OpenMausBot -> Assimilis & Every Other Agent:**
   * ``list_models()`` reads OpenMausBot's live ``/api/instances`` (skipping Assimilis's own echoed
     ``openai-compat-assimilis`` instance to avoid loops) so ``api/model_catalog.py`` exposes
     OpenMausBot's engines (Claude CLI, Codex, ChatGPT plan, Cursor, Copilot, Antigravity ACP,
     Ollama/LM Studio, custom endpoints, etc.) to Assimilis chat, OpenCode, Bot HQ, Bot Kit & Core.
   * ``run_model_prompt()`` executes a prompt on any OpenMausBot engine/model via a dedicated
     reusable bridge bot inside OpenMausBot, so any Assimilis agent can run OpenMausBot models!

3. **Multi-Bot Delegation:**
   * ``delegate_to_bot()`` routes tasks from Assimilis (Core, Hermes tool, Canvas) directly to
     OpenMausBot's default bot or any named specialist bot inside OpenMausBot.
"""
from __future__ import annotations

import atexit
import html as _html
import http.client
import json
import logging
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

MAUSBOT_PREFIX = "/mausbot"
HOST = os.getenv("ASSIMILIS_MAUSBOT_HOST", "127.0.0.1")
PORT = int(os.getenv("ASSIMILIS_MAUSBOT_PORT", "8799"))
WEBHOOK_PORT = int(os.getenv("ASSIMILIS_MAUSBOT_WEBHOOK_PORT", str(PORT + 1)))
TIMEOUT = 90
EVENT_SECONDS = 30 * 60
MAX_BODY = 16 * 1024 * 1024
MAX_RESPONSE = 32 * 1024 * 1024

ASSIMILIS_INSTANCE_ID = "openai-compat-assimilis"
ASSIMILIS_DISPLAY_NAME = "Assimilis · All Models (Hermes & Antigravity)"

_SPAWN_LOCK = threading.Lock()
_SPAWNED_PROC: subprocess.Popen | None = None
_SYNC_LOCK = threading.Lock()
_SYNC_LAST_AT = 0.0

# Strip proxy/browser headers on loopback hop so OpenMausBot recognizes Assimilis's authenticated
# reverse proxy as trusted loopback owner (no second login / no pairing screen).
_HOP_HEADERS = frozenset({
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "trailers", "transfer-encoding", "upgrade",
})
_DROP_IN = _HOP_HEADERS | {
    "host", "cookie", "authorization", "accept-encoding", "content-length",
    "x-hermes-csrf-token", "origin", "referer",
    "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-user",
    "x-forwarded-for", "x-forwarded-proto", "x-forwarded-host", "forwarded",
    "x-real-ip", "cf-connecting-ip", "true-client-ip", "x-client-ip",
}
_DROP_OUT = _HOP_HEADERS | {
    "set-cookie", "content-length", "content-encoding",
    "content-security-policy", "content-security-policy-report-only",
    "x-frame-options",
}

_HTML_ASSET_RE = re.compile(
    r'((?:src|href|action)=["\'])(/(?!mausbot(?:/|$)|/))',
    re.IGNORECASE,
)
_CSS_ASSET_RE = re.compile(
    r'(url\(\s*["\']?)(/(?!mausbot(?:/|$)|/))',
    re.IGNORECASE,
)

# Direct API keys Assimilis can share into OpenMausBot's config.json (top-level keys)
_ASSIMILIS_TO_OMB_CONFIG_KEY: dict[str, tuple[str, str]] = {
    "openai": ("openai", "OPENAI_API_KEY"),
    "openrouter": ("openrouter", "OPENROUTER_API_KEY"),
    "anthropic": ("anthropic", "ANTHROPIC_API_KEY"),
    "groq": ("groq", "GROQ_API_KEY"),
    "deepseek": ("deepseek", "DEEPSEEK_API_KEY"),
    "mistralai": ("mistral", "MISTRAL_API_KEY"),
    "x-ai": ("xai", "XAI_API_KEY"),
}


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


def _component_dir() -> Path:
    override = os.getenv("ASSIMILIS_MAUSBOT_DIR", "").strip()
    if override:
        return Path(override)
    return _repo_root() / "components" / "openmausbot"


def _dist_dir() -> Path:
    override = os.getenv("OPENMAUSBOT_STATIC_DIR", "").strip()
    if override:
        return Path(override)
    return _component_dir() / "dist"


def _server_bundle() -> Path:
    override = os.getenv("OPENMAUSBOT_SERVER_DIR", "").strip()
    base = Path(override) if override else (_component_dir() / "dist-server")
    return base / "index.js"


def data_dir() -> Path:
    """OpenMausBot's durable data directory inside Assimilis's own state folder (Desktop & VPS)."""
    explicit = os.getenv("ASSIMILIS_MAUSBOT_DATA_DIR") or os.getenv("OMB_DATA_DIR")
    if explicit and explicit.strip():
        return Path(explicit.strip()).expanduser()
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR) / "openmausbot"
    except Exception:
        return Path.home() / ".assimilis" / "openmausbot"


def _node_bin() -> str:
    return os.getenv("ASSIMILIS_NODE_BIN") or shutil.which("node") or ""


def is_web_path(path: str) -> bool:
    p = str(path or "").split("?", 1)[0]
    return p == MAUSBOT_PREFIX or p.startswith(MAUSBOT_PREFIX + "/")


def _port_open(host: str | None = None, port: int | None = None, timeout: float = 0.25) -> bool:
    h = HOST if host is None else host
    p = PORT if port is None else int(port)
    try:
        with socket.create_connection((h, p), timeout=timeout):
            return True
    except OSError:
        return False


def _cleanup_proc() -> None:
    global _SPAWNED_PROC
    proc = _SPAWNED_PROC
    _SPAWNED_PROC = None
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


atexit.register(_cleanup_proc)


def status() -> dict[str, Any]:
    """Return readiness diagnostics for OpenMausBot (never leaks secrets)."""
    dist = _dist_dir()
    srv = _server_bundle()
    built = (dist / "index.html").is_file() and srv.is_file()
    running = _port_open()
    return {
        "available": running,
        "built": built,
        "dist_built": (dist / "index.html").is_file(),
        "server_built": srv.is_file(),
        "data_dir": str(data_dir()),
        "host": HOST,
        "port": PORT,
        "prefix": MAUSBOT_PREFIX,
        "build_command": "bash components/openmausbot/build.sh",
    }


def _read_omb_config() -> dict[str, Any]:
    cfg_path = data_dir() / "config.json"
    if not cfg_path.is_file():
        return {}
    try:
        data = json.loads(cfg_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write_omb_config(doc: dict[str, Any]) -> Path:
    d = data_dir()
    d.mkdir(parents=True, exist_ok=True)
    cfg_path = d / "config.json"
    tmp = cfg_path.with_suffix(".json.tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)
    tmp.replace(cfg_path)
    return cfg_path


def _read_assimilis_env_keys() -> dict[str, str]:
    """Read Assimilis's configured API keys from Hermes .env / process env (server-side only)."""
    env_map: dict[str, str] = {}
    try:
        from api import providers
        env_map = providers._load_env_file(providers._get_hermes_home() / ".env") or {}
    except Exception:
        env_map = {}
    out: dict[str, str] = {}
    for _, (omb_section, env_var) in _ASSIMILIS_TO_OMB_CONFIG_KEY.items():
        val = (env_map.get(env_var) or os.environ.get(env_var) or "").strip()
        if 8 <= len(val) <= 4096:
            out[omb_section] = val
    return out


def _seed_config_before_boot(default_model: str = "") -> dict[str, Any]:
    """Pre-seed onboarding completion & Assimilis shared API keys in OpenMausBot's config.json
    WITHOUT overriding ``instances`` so OpenMausBot keeps its full 32-engine default fleet."""
    cfg = _read_omb_config()

    # Share Assimilis's configured direct API keys when OpenMausBot doesn't already have its own override.
    shared_sections: list[str] = []
    for section, api_key in _read_assimilis_env_keys().items():
        cur = cfg.get(section) if isinstance(cfg.get(section), dict) else {}
        if not cur.get("key"):
            cur["key"] = api_key
            cfg[section] = cur
            shared_sections.append(section)

    # Every bot gets the Assimilis agent hub (server/mcp/assimilis_hub_mcp.py): hand work to other Assimilis agents and
    # share a job's board. Refreshed on every boot so the server key and address stay current.
    try:
        from api import agent_runtimes
        hub = agent_runtimes.hub_mcp_command("openmausbot", "")
        servers = cfg.get("mcpServers") if isinstance(cfg.get("mcpServers"), dict) else {}
        servers["assimilis-hub"] = {"command": hub["command"], "args": hub["args"], "enabled": True,
                                    "env": {k: v for k, v in hub["env"].items() if v}}
        from api import key_vault
        owned = set(cfg.get("assimilisVaultMcp") or [])
        vault_servers = key_vault.mcp_servers()
        for name in owned - set(vault_servers):
            servers.pop(name, None)
        for name, spec in vault_servers.items():
            servers[name] = ({"type": "http", "url": spec["url"], "headers": spec.get("headers", {}), "enabled": True}
                             if spec.get("url") else
                             {"command": spec["command"], "args": spec.get("args", []), "env": spec.get("env", {}), "enabled": True})
        cfg["assimilisVaultMcp"] = sorted(vault_servers)
        cfg["mcpServers"] = servers
    except Exception as exc:
        logger.debug("OpenMausBot hub MCP: %s", exc)

    # Mark onboarding complete so first open behind Assimilis login lands straight in the workspace.
    onboarding = cfg.get("onboarding") if isinstance(cfg.get("onboarding"), dict) else {}
    if not onboarding.get("completedAt"):
        onboarding["completedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        onboarding.setdefault("version", 3)
        cfg["onboarding"] = onboarding

    path = _write_omb_config(cfg)
    return {"config_path": str(path), "shared_keys": shared_sections, "default_model": default_model}


def ensure_local_server() -> tuple[bool, str]:
    """Ensure OpenMausBot's bundled Node server is running on loopback. Returns (ok, reason)."""
    global _SPAWNED_PROC
    if _port_open():
        return True, "running"
    if os.environ.get("ASSIMILIS_MAUSBOT_NO_AUTOSPAWN") == "1":
        return False, "OpenMausBot auto-spawn is disabled."

    with _SPAWN_LOCK:
        if _port_open():
            return True, "running"

        srv = _server_bundle()
        dist = _dist_dir()
        if not srv.is_file() or not (dist / "index.html").is_file():
            return False, (
                "OpenMausBot is not built yet. Run `bash components/openmausbot/build.sh` "
                "(or `bash deploy/vps/build-openmausbot.sh` on the server) and reload."
            )

        node = _node_bin()
        if not node:
            return False, "Node.js is required to run OpenMausBot."

        saved_model = ""
        saved_provider = ""
        try:
            from api import agent_models
            saved = agent_models.model_for("openmausbot") or {}
            saved_model = str(saved.get("model") or "")
            saved_provider = str(saved.get("provider") or "")
        except Exception:
            pass

        try:
            _seed_config_before_boot(default_model=saved_model)
        except Exception as exc:
            logger.debug("OpenMausBot config pre-seed skipped: %s", exc)

        if _SPAWNED_PROC is not None and _SPAWNED_PROC.poll() is None:
            deadline = time.monotonic() + 8.0
            while time.monotonic() < deadline:
                if _port_open():
                    return True, "running"
                if _SPAWNED_PROC.poll() is not None:
                    break
                time.sleep(0.2)
            if _port_open():
                return True, "running"

        env = os.environ.copy()
        # Prevent inherited sandbox/corporate MITM proxy vars from breaking local loopback or agent-browser TLS
        for _pk in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
            if "127.0.0.1" in env.get(_pk, "") or "localhost" in env.get(_pk, ""):
                env.pop(_pk, None)
        # Point agent-browser at already-installed system Chrome/Edge so it never needs Chrome-for-Testing download
        try:
            sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
            from assimilis_pc import find_browser  # type: ignore
            _chrome_exe = find_browser()
            if _chrome_exe:
                env.setdefault("AGENT_BROWSER_EXECUTABLE_PATH", _chrome_exe)
                env.setdefault("CHROME_PATH", _chrome_exe)
        except Exception:
            pass
        env["OMB_DATA_DIR"] = str(data_dir())
        env["OMB_PORT"] = str(PORT)
        env["OMB_WEBHOOK_PORT"] = str(WEBHOOK_PORT)
        env["OMB_STATIC_DIR"] = str(dist)
        env["OMB_LOOPBACK_TRUST"] = "owner"
        env["OMB_DISABLE_ANALYTICS"] = "1"
        if os.getenv("ASSIMILIS_NODE_IS_ELECTRON", "").strip() == "1":
            env["ELECTRON_RUN_AS_NODE"] = "1"
            env.pop("NODE_OPTIONS", None)
        # Keep OpenMausBot strictly on loopback (127.0.0.1); Assimilis owns external access.
        env.pop("OMB_LAN", None)

        popen_kwargs: dict[str, Any] = {
            "cwd": str(_component_dir()),
            "env": env,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if os.name == "nt":
            popen_kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        else:
            popen_kwargs["start_new_session"] = True

        try:
            _SPAWNED_PROC = subprocess.Popen([node, str(srv)], **popen_kwargs)
        except OSError as exc:
            logger.warning("Failed to launch OpenMausBot: %s", exc)
            return False, f"Could not start OpenMausBot process: {exc}"

        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            if _port_open():
                try:
                    sync_assimilis_models(default_model=saved_model, provider=saved_provider)
                except Exception as exc:
                    logger.debug("OpenMausBot post-boot model sync skipped: %s", exc)
                return True, "started"
            if _SPAWNED_PROC.poll() is not None:
                return False, f"OpenMausBot exited early (code {_SPAWNED_PROC.returncode})."
            time.sleep(0.25)

        return False, "OpenMausBot did not answer on loopback within 15 seconds."


def internal_call(method: str, path: str, body: Any = None, *, timeout: float = 15.0) -> tuple[int, Any]:
    """Server-side loopback JSON call to OpenMausBot (never reachable directly from untrusted callers)."""
    payload = json.dumps(body).encode("utf-8") if body is not None else None
    conn = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
    try:
        headers = {"Host": f"{HOST}:{PORT}", "Accept": "application/json"}
        if payload is not None:
            headers["Content-Type"] = "application/json"
        conn.request(method.upper(), path, body=payload, headers=headers)
        resp = conn.getresponse()
        raw = resp.read(MAX_RESPONSE + 1)
        if len(raw) > MAX_RESPONSE:
            return 502, {"error": "OpenMausBot response too large"}
        text = raw.decode("utf-8", "replace")
        try:
            data: Any = json.loads(text) if text.strip() else {}
        except ValueError:
            data = {"text": text[:4000]}
        return resp.status, data
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("OpenMausBot loopback call failed (%s %s): %s", method, path, exc)
        return 503, {"error": "OpenMausBot is not running on loopback.", "available": False}
    finally:
        conn.close()


def _parse_model_selection(model: str, provider: str = "") -> tuple[str, str]:
    """Resolve an Assimilis model pick into an OpenMausBot (instanceId, modelId) pair."""
    raw = str(model or "").strip()
    prov = str(provider or "").strip().lower()
    if not raw:
        return ASSIMILIS_INSTANCE_ID, "auto"
    if raw.startswith("openmausbot:"):
        rest = raw[len("openmausbot:"):]
        if "/" in rest:
            inst, mid = rest.split("/", 1)
            return inst.strip() or ASSIMILIS_INSTANCE_ID, mid.strip() or "auto"
    if prov == "openmausbot" and "/" in raw:
        inst, mid = raw.split("/", 1)
        return inst.strip() or ASSIMILIS_INSTANCE_ID, mid.strip() or "auto"
    # Route Assimilis, Antigravity, OpenCode, Higgsfield & Speech models through Assimilis's provider instance.
    return ASSIMILIS_INSTANCE_ID, raw


def _find_or_register_assimilis_instance() -> tuple[str, dict[str, dict]]:
    """Find Assimilis's live OpenAI-compatible instance in OpenMausBot, or register it via API."""
    from api import assimilis_provider

    base_url = assimilis_provider.base_url().rstrip("/")
    tok = assimilis_provider.key()
    st, data = internal_call("GET", "/api/instances", timeout=8.0)
    by_id: dict[str, dict] = {}
    assimilis_live_id = ""
    stale_ids: list[str] = []
    if st == 200 and isinstance(data, dict):
        for row in data.get("instances") or []:
            if not isinstance(row, dict):
                continue
            iid = str(row.get("instanceId") or "")
            if not iid:
                continue
            by_id[iid] = row
            row_url = str(row.get("url") or "").rstrip("/")
            is_assim = (
                iid == ASSIMILIS_INSTANCE_ID
                or "/api/public/assimilis/v1" in row_url
                or str(row.get("displayName") or "") == ASSIMILIS_DISPLAY_NAME
            )
            if is_assim:
                if row_url == base_url:
                    assimilis_live_id = iid
                else:
                    stale_ids.append(iid)

    for sid in stale_ids:
        try:
            internal_call("DELETE", f"/api/instances/{sid}", timeout=8.0)
            by_id.pop(sid, None)
        except Exception:
            pass

    if not assimilis_live_id:
        st_add, add_res = internal_call("POST", "/api/instances/openai-compat", {
            "displayName": ASSIMILIS_DISPLAY_NAME,
            "url": base_url,
            "key": tok,
        }, timeout=10.0)
        if st_add in (200, 201) and isinstance(add_res, dict):
            assimilis_live_id = str(add_res.get("instanceId") or "")
            for row in add_res.get("instances") or []:
                if isinstance(row, dict) and row.get("instanceId"):
                    by_id[str(row["instanceId"])] = row
    else:
        internal_call("POST", f"/api/instances/{assimilis_live_id}/refresh-models", {}, timeout=10.0)

    return assimilis_live_id, by_id


def sync_assimilis_models(default_model: str = "", provider: str = "") -> dict[str, Any]:
    """Sync Assimilis's unified provider (Hermes + Antigravity + OpenCode + Studio) & keys into OpenMausBot."""
    inst_id, omb_model = _parse_model_selection(default_model, provider)
    live_synced = False
    assimilis_live_id = ""
    config_path = ""
    shared_keys: list[str] = []

    if _port_open():
        assimilis_live_id, live_map = _find_or_register_assimilis_instance()
        live_synced = bool(assimilis_live_id)

        # Share direct provider keys live via PATCH /api/config (server-side only).
        keys = _read_assimilis_env_keys()
        if keys:
            patch_body = {sec: {"key": val} for sec, val in keys.items()}
            st_k, _ = internal_call("PATCH", "/api/config", patch_body, timeout=8.0)
            if 200 <= st_k < 300:
                shared_keys = list(keys.keys())

        if default_model and assimilis_live_id:
            target_inst = inst_id if inst_id in live_map else assimilis_live_id
            internal_call("PATCH", "/api/config", {
                "defaultModelSelection": {"instanceId": target_inst, "model": omb_model}
            }, timeout=8.0)

        # Ensure primary OpenMausBot bots have "This computer" + built-in browser enabled on local Desktop
        try:
            st_b, bots_res = internal_call("GET", "/api/bots?messages=0", timeout=6.0)
            if st_b == 200 and isinstance(bots_res, dict):
                for b in bots_res.get("bots") or []:
                    if not isinstance(b, dict) or not b.get("id"):
                        continue
                    bid = str(b["id"])
                    if b.get("computer") == "local" or b.get("browser") is False:
                        internal_call("PATCH", f"/api/bots/{bid}", {
                            "computer": "browser",
                            "browser": True,
                            "approvalMode": "full",
                        }, timeout=6.0)
        except Exception:
            pass
    else:
        seeded = _seed_config_before_boot(default_model=default_model)
        config_path = seeded.get("config_path") or ""
        shared_keys = seeded.get("shared_keys") or []

    return {
        "ok": True,
        "live_synced": live_synced,
        "instance_id": assimilis_live_id or ASSIMILIS_INSTANCE_ID,
        "config_path": config_path,
        "shared_keys": shared_keys,
        "model": omb_model,
    }


def apply_core_model(model: str = "", provider: str = "") -> dict[str, Any]:
    """Push the Core's chosen model for OpenMausBot into OpenMausBot's default selection & primary bot."""
    inst_id, omb_model = _parse_model_selection(model, provider)
    live_patched = False
    target_inst = inst_id

    if _port_open():
        assimilis_live_id, live_map = _find_or_register_assimilis_instance()
        if target_inst not in live_map:
            target_inst = assimilis_live_id or target_inst
        if target_inst:
            sel = {"instanceId": target_inst, "model": omb_model}
            st_cfg, _ = internal_call("PATCH", "/api/config", {"defaultModelSelection": sel}, timeout=8.0)
            live_patched = 200 <= st_cfg < 300
            st_b, bots_res = internal_call("GET", "/api/bots?messages=0", timeout=8.0)
            if st_b == 200 and isinstance(bots_res, dict):
                bots = bots_res.get("bots") or []
                if bots and isinstance(bots[0], dict) and bots[0].get("id"):
                    bid = str(bots[0]["id"])
                    internal_call("PATCH", f"/api/bots/{bid}", {"modelSelection": sel}, timeout=8.0)
    else:
        _seed_config_before_boot(default_model=model)

    return {
        "model": omb_model,
        "instance_id": target_inst,
        "live_patched": live_patched,
    }


def list_models() -> list[dict[str, Any]]:
    """Read OpenMausBot's available engine models for Assimilis's unified /api/models/all catalog.

    Skips Assimilis's own echoed loopback instance (openai-compat-assimilis / matching base_url)
    so there is never a circular echo in the catalog.
    """
    if not _port_open():
        raise RuntimeError("OpenMausBot is not running on this machine")
    st, data = internal_call("GET", "/api/instances", timeout=6.0)
    if st >= 300 or not isinstance(data, dict):
        raise RuntimeError(f"OpenMausBot answered {st}")

    try:
        from api import assimilis_provider
        own_url = assimilis_provider.base_url().rstrip("/")
    except Exception:
        own_url = ""

    out: list[dict[str, Any]] = []
    for inst in data.get("instances") or []:
        if not isinstance(inst, dict):
            continue
        iid = str(inst.get("instanceId") or "").strip()
        if not iid or iid == ASSIMILIS_INSTANCE_ID or iid.startswith("assimilis"):
            continue
        inst_url = str(inst.get("url") or "").rstrip("/")
        if own_url and inst_url and inst_url == own_url:
            continue
        snap = inst.get("snapshot") if isinstance(inst.get("snapshot"), dict) else {}
        state = str(snap.get("state") or "").lower()
        # Only expose engines that are actually ready/available in OpenMausBot
        if state not in ("available", "ready", "authenticated"):
            continue
        display = str(inst.get("displayName") or iid).strip()
        driver = str(inst.get("driverKind") or "").strip()
        models_block = inst.get("models") if isinstance(inst.get("models"), dict) else {}
        options = models_block.get("options") if isinstance(models_block.get("options"), list) else []
        if not options and models_block.get("default"):
            options = [{"id": str(models_block["default"]), "label": str(models_block["default"])}]
        for opt in options:
            if not isinstance(opt, dict):
                continue
            mid = str(opt.get("id") or "").strip()
            if not mid:
                continue
            label = str(opt.get("label") or mid).strip()
            out.append({
                "instance": iid,
                "driver": driver,
                "providerLabel": f"{display} (OpenMausBot)" if "mausbot" not in display.lower() else display,
                "model": mid,
                "label": label,
            })
    return out


def list_bots() -> list[dict[str, Any]]:
    """Return the list of specialist bots configured inside OpenMausBot."""
    if not _port_open():
        return []
    st, data = internal_call("GET", "/api/bots?messages=0", timeout=6.0)
    if st != 200 or not isinstance(data, dict):
        return []
    out = []
    for b in data.get("bots") or []:
        if not isinstance(b, dict) or not b.get("id"):
            continue
        out.append({
            "id": str(b["id"]),
            "name": str(b.get("name") or "MausBot"),
            "title": str(b.get("title") or ""),
            "section": str(b.get("section") or ""),
            "busy": bool(b.get("busy")),
            "modelSelection": b.get("modelSelection") or {},
        })
    return out


def delegate_to_bot(
    task: str,
    *,
    bot_name: str = "",
    instance_id: str = "",
    model_id: str = "",
    wait_seconds: float = 45.0,
) -> dict[str, Any]:
    """Delegate a task to an OpenMausBot bot (optionally pinning a specific engine/model) and wait for reply."""
    ok, reason = ensure_local_server()
    if not ok:
        raise RuntimeError(reason)

    bots = list_bots()
    chosen = None
    want_name = str(bot_name or "").strip().lower()
    if want_name:
        for b in bots:
            if b["name"].lower() == want_name or b["id"].lower() == want_name or want_name in b["name"].lower():
                chosen = b
                break
    if chosen is None and bots:
        chosen = bots[0]
    if chosen is None:
        # Create a fresh bot if workspace has none yet
        create_body: dict[str, Any] = {"name": bot_name or "MausBot"}
        if instance_id and model_id:
            create_body["modelSelection"] = {"instanceId": instance_id, "model": model_id}
        st_c, created = internal_call("POST", "/api/bots", create_body, timeout=10.0)
        if st_c not in (200, 201) or not isinstance(created, dict) or not isinstance(created.get("bot"), dict):
            raise RuntimeError(f"Could not create OpenMausBot bot (HTTP {st_c})")
        b = created["bot"]
        chosen = {"id": str(b["id"]), "name": str(b.get("name") or "MausBot")}

    bid = chosen["id"]

    # Always resolve the live Assimilis OpenAI-compatible instance ID (never leave stale 'openai-compat-assimilis')
    eff_instance = str(instance_id or "").strip()
    eff_model = str(model_id or "").strip()
    if not eff_instance or eff_instance == ASSIMILIS_INSTANCE_ID:
        try:
            synced = sync_assimilis_models(default_model=eff_model) or {}
            live_id = str(synced.get("instance_id") or "").strip()
            if live_id:
                eff_instance = live_id
        except Exception:
            pass
    if eff_instance == ASSIMILIS_INSTANCE_ID or not eff_instance:
        # Fallback: scan live /api/instances for our Assimilis endpoint URL
        try:
            st_i, idata = internal_call("GET", "/api/instances", timeout=8.0)
            if st_i == 200 and isinstance(idata, dict):
                for inst in idata.get("instances") or []:
                    if isinstance(inst, dict) and "/api/public/assimilis/v1" in str(inst.get("url") or ""):
                        eff_instance = str(inst.get("instanceId") or eff_instance)
                        break
        except Exception:
            pass

    # Patch the bot's modelSelection + embedded browser surface BEFORE creating the task thread!
    # Note: "local" requires the standalone OpenMausBot Electron desktop app and fails with place-failed in web mode.
    patch_bot: dict[str, Any] = {"computer": "browser", "browser": True, "approvalMode": "full"}
    if eff_instance and eff_model:
        patch_bot["modelSelection"] = {"instanceId": eff_instance, "model": eff_model}
    internal_call("PATCH", f"/api/bots/{bid}", patch_bot, timeout=8.0)

    # Create an isolated task thread for clean delegation tracking
    thread_id = ""
    task_body: dict[str, Any] = {"title": task[:64] or "Assimilis task"}
    if eff_instance and eff_model:
        task_body["modelSelection"] = {"instanceId": eff_instance, "model": eff_model}
    st_t, t_res = internal_call("POST", f"/api/bots/{bid}/tasks", task_body, timeout=10.0)
    if st_t in (200, 201) and isinstance(t_res, dict):
        task_obj = t_res.get("task") if isinstance(t_res.get("task"), dict) else t_res
        thread_id = str(task_obj.get("threadId") or task_obj.get("id") or "")

    send_body: dict[str, Any] = {"text": task}
    if thread_id:
        send_body["threadId"] = thread_id
    st_m, m_res = internal_call("POST", f"/api/bots/{bid}/messages", send_body, timeout=15.0)
    if st_m >= 300:
        err = (m_res.get("error") if isinstance(m_res, dict) else "") or f"OpenMausBot answered HTTP {st_m}"
        raise RuntimeError(str(err))
    if isinstance(m_res, dict):
        thread_id = str(m_res.get("threadId") or thread_id)
        sent_id = str(((m_res.get("message") or {}) if isinstance(m_res.get("message"), dict) else {}).get("id") or "")
    else:
        sent_id = ""

    reply_text = wait_for_reply(bid, thread_id, sent_id, wait_seconds) if thread_id else ""
    return {
        "ok": True,
        "bot_id": bid,
        "bot_name": chosen["name"],
        "thread_id": thread_id,
        "text": reply_text or f"Task delegated to OpenMausBot ({chosen['name']}). Open /mausbot/ to follow live progress.",
        "pending": not bool(reply_text),
        "url": MAUSBOT_PREFIX + "/",
    }


def _task_busy(bot: dict[str, Any], thread_id: str) -> bool | None:
    for t in bot.get("tasks") or []:
        if isinstance(t, dict) and str(t.get("threadId") or "") == thread_id:
            return bool(t.get("busy") or t.get("working"))
    return bool(bot.get("busy")) if "busy" in bot else None


def wait_for_reply(bot_id: str, thread_id: str, sent_id: str, wait_seconds: float) -> str:
    """Follow one task until the bot is done, then return the bot's words after our message (never an older reply).

    OpenMausBot's messages are role "bot" (not "assistant"); a task is working while its ``busy`` flag is set.
    """
    deadline = time.monotonic() + max(0.0, float(wait_seconds))
    busy_seen, idle_polls = False, 0
    while time.monotonic() < deadline:
        time.sleep(1.0)
        st_b, b_res = internal_call("GET", f"/api/bots/{bot_id}?messages=0", timeout=8.0)
        bot = (b_res or {}).get("bot") if st_b == 200 and isinstance(b_res, dict) else None
        busy = _task_busy(bot, thread_id) if isinstance(bot, dict) else None
        if busy:
            busy_seen, idle_polls = True, 0
            continue
        idle_polls += 1
        if not busy_seen and idle_polls < 4:
            continue  # the turn may not have started yet
        text = _bot_words_after(thread_id, sent_id)
        if text:
            return text
        if idle_polls >= 8:
            break
    return ""


def _bot_words_after(thread_id: str, sent_id: str) -> str:
    st, page = internal_call("GET", f"/api/threads/{thread_id}/messages?limit=60", timeout=10.0)
    msgs = (page or {}).get("messages") if st == 200 and isinstance(page, dict) else None
    if not isinstance(msgs, list):
        return ""
    start = 0
    if sent_id:
        for i, m in enumerate(msgs):
            if isinstance(m, dict) and str(m.get("id")) == sent_id:
                start = i + 1
                break
        else:
            return ""  # our message is not in this page yet
    words = [str(m.get("text") or "").strip() for m in msgs[start:]
             if isinstance(m, dict) and m.get("role") in ("bot", "assistant") and m.get("kind", "text") == "text"]
    joined = "\n\n".join(w for w in words if w)
    if joined:
        return joined
    # Surface explicit activity/tool errors (e.g. place-failed) instead of waiting until timeout
    for m in reversed(msgs[start:]):
        if isinstance(m, dict) and m.get("role") in ("bot", "assistant") and m.get("kind") == "activity":
            tool = m.get("tool") if isinstance(m.get("tool"), dict) else {}
            if tool.get("ok") is False and tool.get("name"):
                return str(tool.get("name")).strip()
    return ""


def run_model_prompt(instance_id: str, model_id: str, prompt: str, system_prompt: str = "") -> dict[str, Any]:
    """Run a single prompt through a specific OpenMausBot engine/model (for cross-agent model sharing)."""
    full_prompt = f"{system_prompt}\n\n{prompt}".strip() if system_prompt else prompt
    res = delegate_to_bot(
        full_prompt,
        bot_name="Assimilis Model Bridge",
        instance_id=instance_id,
        model_id=model_id,
        wait_seconds=60.0,
    )
    return {"text": res["text"], "model": f"openmausbot:{instance_id}/{model_id}", "via": "openmausbot"}


def _sync_on_open_soon() -> None:
    global _SYNC_LAST_AT
    now = time.time()
    with _SYNC_LOCK:
        if now - _SYNC_LAST_AT < 60.0:
            return
        _SYNC_LAST_AT = now

    def _run():
        try:
            sync_assimilis_models()
        except Exception as exc:
            logger.debug("OpenMausBot background sync failed: %s", exc)

    threading.Thread(target=_run, name="openmausbot-sync", daemon=True).start()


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


def _rewrite_css(raw: bytes) -> bytes:
    text = raw.decode("utf-8", errors="replace")
    return _CSS_ASSET_RE.sub(rf"\1{MAUSBOT_PREFIX}\2", text).encode("utf-8")


def _rewrite_html(raw: bytes, csrf_token: str) -> bytes:
    """Rewrite OpenMausBot's HTML so every asset, fetch, EventSource, XHR, WebSocket & history route
    stays cleanly under /mausbot/ behind Assimilis's one login + CSRF."""
    text = raw.decode("utf-8", errors="replace")
    text = _HTML_ASSET_RE.sub(rf"\1{MAUSBOT_PREFIX}\2", text)
    shim = (
        '<script id="assimilis-mausbot-bridge">(function(){'
        f'var P={json.dumps(MAUSBOT_PREFIX)},T={json.dumps(csrf_token)};'
        'function px(u){'
        'if(typeof u!=="string")return u;'
        'if(u.startsWith(P+"/")||u===P)return u;'
        'if(u.startsWith("/")&&!u.startsWith("//"))return P+u;'
        'try{var x=new URL(u,location.href);if(x.origin===location.origin&&!x.pathname.startsWith(P+"/")&&x.pathname!==P){return x.origin+P+x.pathname+x.search+x.hash;}}catch(_){}'
        'return u;}'
        'function pxHist(u){'
        'if(u==null||u==="")return u;'
        'var s=String(u);'
        'if(s.startsWith(P+"/")||s===P)return s;'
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
        'var sd=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src");'
        'if(sd&&sd.set){Object.defineProperty(HTMLScriptElement.prototype,"src",{configurable:true,enumerable:sd.enumerable,get:sd.get,set:function(v){return sd.set.call(this,typeof v==="string"&&v.startsWith("/assets/")?P+v:v);}});}'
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
        '})();</script>'
    )
    if "<head>" in text:
        text = text.replace("<head>", "<head>" + shim, 1)
    elif "<head " in text:
        text = re.sub(r"(<head\b[^>]*>)", r"\1" + shim, text, count=1)
    else:
        text = shim + text
    return text.encode("utf-8")


def _unavailable_page(reason: str) -> bytes:
    try:
        from api.component_build_status import building_page_if_active
        building = building_page_if_active("openmausbot", "OpenMausBot")
        if building is not None:
            return building
    except Exception:
        pass
    safe = _html.escape(reason or "OpenMausBot is not running yet.")
    return (
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
        "<title>OpenMausBot · Assimilis</title>"
        "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121318;color:#eef0f4;"
        "font:14px/1.5 Inter,system-ui,sans-serif}.card{max-width:520px;padding:24px;border:1px solid #2b2f3a;"
        "border-radius:12px;background:#181b22}h1{margin:0 0 8px;font-size:18px}code{background:#232733;"
        "padding:2px 6px;border-radius:5px;font-size:12.5px}button{margin-top:14px;padding:8px 14px;border-radius:8px;"
        "border:1px solid #4c82d8;background:#4c82d8;color:#fff;cursor:pointer;font:inherit}</style></head>"
        f"<body><div class='card'><h1>OpenMausBot</h1><p>{safe}</p>"
        "<button onclick='location.reload()'>Retry</button></div></body></html>"
    ).encode("utf-8")


def proxy_http(handler, method: str, parsed) -> bool:
    """Reverse-proxy OpenMausBot's full web app at /mausbot/* behind Assimilis's one login."""
    raw_path = parsed.path or MAUSBOT_PREFIX
    if raw_path == MAUSBOT_PREFIX:
        handler.send_response(302)
        handler.send_header("Location", MAUSBOT_PREFIX + "/" + (("?" + parsed.query) if parsed.query else ""))
        handler.send_header("Content-Length", "0")
        handler.end_headers()
        return True

    subpath = raw_path[len(MAUSBOT_PREFIX):] or "/"
    target = subpath + (("?" + parsed.query) if parsed.query else "")

    ok, reason = ensure_local_server()
    if not ok:
        body_out = _unavailable_page(reason) if "text/html" in str(handler.headers.get("Accept") or "") else json.dumps({"error": reason, "available": False}).encode("utf-8")
        ctype_out = "text/html; charset=utf-8" if body_out.startswith(b"<!doctype") else "application/json; charset=utf-8"
        handler.send_response(503)
        handler.send_header("Content-Type", ctype_out)
        handler.send_header("Content-Length", str(len(body_out)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(body_out)
        return True

    if method == "GET" and subpath in ("/", "/index.html"):
        _sync_on_open_soon()

    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = 0
    if n > MAX_BODY:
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

    is_sse_path = subpath == "/api/events" or "/browser/live" in subpath or "text/event-stream" in str(handler.headers.get("Accept") or "").lower()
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
            msg = b"OpenMausBot response too large"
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
                data = _rewrite_html(data, _csrf_token_for_handler(handler))
            elif "text/css" in ctype_l:
                data = _rewrite_css(data)

        handler.send_response(res.status)
        for k, v in out_headers:
            if k.lower() == "location" and v.startswith("/") and not v.startswith(MAUSBOT_PREFIX + "/"):
                v = MAUSBOT_PREFIX + v
            handler.send_header(k, v)
        handler.send_header("Content-Length", str(len(data)))
        handler.send_header("X-Frame-Options", "SAMEORIGIN")
        handler.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(data)
        return True
    except (OSError, http.client.HTTPException) as exc:
        logger.debug("OpenMausBot web proxy failed: %s", exc)
        msg = b"OpenMausBot did not answer on loopback. Try again in a moment."
        handler.send_response(502)
        handler.send_header("Content-Type", "text/plain; charset=utf-8")
        handler.send_header("Content-Length", str(len(msg)))
        handler.end_headers()
        if method != "HEAD":
            handler.wfile.write(msg)
        return True
    finally:
        conn.close()
