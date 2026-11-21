"""Unified Backend Control Bridge for all Assimilis real apps (owner, 2026-11-21).

Bridges Assimilis's backend, Hermes, and canvas wires to every real app running on loopback:
  1. Shared Model Provider Sync: injects Assimilis's loopback OpenAI-compatible provider
     (http://127.0.0.1:8790/api/public/assimilis/v1 + server-local Bearer key) into all 6
     remaining AI apps (Open Notebook, OmniRoute, Nod, Parallax, Open Generative AI, Open SEO).
  2. Live Control Dispatch: drives each real app's own HTTP/TCP API directly when running on
     loopback (auto-authenticating via its installer's root-only secret file when available),
     and transparently falls back to Assimilis's built-in world_*.py backend when offline.
  3. Write Mirroring: called by world_*.py modules on mutations so actions performed from
     Hermes or Canvas objects update the live real app's frontend immediately.
  4. Vault & Memory Sync: exports structured Markdown snapshots with YAML frontmatter into
     <ASSIMILIS_NOTES_VAULT>/Apps/<App>/ via api.world_vault.write() (same pattern as
     api.appflowy_vault_sync).
"""
from __future__ import annotations

import base64
import http.cookiejar
import json
import logging
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_AUTH_LOCK = threading.Lock()
_AUTH_CACHE: dict[str, dict[str, Any]] = {}
_UNSAFE_SEG = re.compile(r'[\0:*?"<>|/\\]+')

AI_PROVIDER_APPS = (
    "openseo",
    "open_notebook",
    "omniroute",
    "nod",
    "parallax",
    "open_generative_ai",
)

REAL_APP_SPECS: dict[str, dict[str, Any]] = {
    "opencode": {
        "title": "OpenCode",
        "local_port": 7458,
        "tls_port": 8443,
        "secret_dir": "/var/lib/assimilis-code",
        "ai_provider": True,
        "vault_folder": "OpenCode",
        "actions": ["health", "sync_to_vault"],
    },
    "frappe": {
        "title": "ERPNext & HRMS",
        "local_port": 8000,
        "tls_port": 8444,
        "secret_dir": "/var/lib/assimilis-frappe",
        "ai_provider": False,
        "vault_folder": "ERPNext",
        "actions": [
            "health", "list_invoices", "create_invoice", "list_items", "list_customers",
            "list_employees", "create_employee", "list_leaves", "create_leave",
            "get_doctype", "create_doc", "sync_to_vault",
        ],
    },
    "erp": {
        "title": "ERPNext",
        "alias_of": "frappe",
        "local_port": 8000,
        "tls_port": 8444,
        "secret_dir": "/var/lib/assimilis-frappe",
        "ai_provider": False,
        "vault_folder": "ERPNext",
        "actions": ["health", "list_invoices", "create_invoice", "list_items", "list_customers", "sync_to_vault"],
    },
    "hrms": {
        "title": "Frappe HRMS",
        "alias_of": "frappe",
        "local_port": 8000,
        "tls_port": 8444,
        "secret_dir": "/var/lib/assimilis-frappe",
        "ai_provider": False,
        "vault_folder": "HRMS",
        "actions": ["health", "list_employees", "create_employee", "list_leaves", "create_leave", "sync_to_vault"],
    },
    "chatwoot": {
        "title": "Chatwoot",
        "local_port": 3000,
        "tls_port": 8445,
        "require_tls_port": True,
        "secret_dir": "/var/lib/assimilis-chatwoot",
        "ai_provider": False,
        "vault_folder": "Chatwoot",
        "actions": ["health", "list_conversations", "get_messages", "send_reply", "create_conversation", "sync_to_vault"],
    },
    "superset": {
        "title": "Apache Superset",
        "local_port": 7470,
        "tls_port": 8446,
        "secret_dir": "/var/lib/assimilis-superset",
        "ai_provider": False,
        "vault_folder": "Superset",
        "actions": ["health", "list_dashboards", "list_datasets", "list_databases", "run_sql", "sync_to_vault"],
    },
    "openproject": {
        "title": "OpenProject",
        "local_port": 6000,
        "tls_port": 0,
        "secret_dir": "/var/lib/assimilis-openproject",
        "ai_provider": False,
        "vault_folder": "OpenProject",
        "actions": ["health", "list_projects", "list_work_packages", "create_work_package", "update_work_package", "sync_to_vault"],
    },
    "appflowy": {
        "title": "AppFlowy",
        "local_port": 7492,
        "api_port": 7493,
        "tls_port": 8447,
        "secret_dir": "/var/lib/assimilis-appflowy",
        "ai_provider": True,
        "vault_folder": "AppFlowy",
        "actions": ["health", "list_workspaces", "sync_to_vault"],
    },
    "openseo": {
        "title": "Open SEO",
        "local_port": 7500,
        "api_port": 7501,
        "tls_port": 8448,
        "env_file": "openseo.env",
        "secret_dir": "/var/lib/assimilis-openseo",
        "ai_provider": True,
        "vault_folder": "OpenSEO",
        "actions": ["health", "list_projects", "create_project", "start_crawl", "get_audit", "sync_to_vault"],
    },
    "open_notebook": {
        "title": "Open Notebook",
        "local_port": 7502,
        "api_port": 7503,
        "tls_port": 8449,
        "env_file": "open-notebook.env",
        "secret_dir": "/var/lib/assimilis-open-notebook",
        "ai_provider": True,
        "vault_folder": "OpenNotebook",
        "actions": ["health", "list_notebooks", "create_notebook", "add_source", "list_notes", "create_note", "search", "sync_to_vault"],
    },
    "omniroute": {
        "title": "OmniRoute",
        "local_port": 7504,
        "tls_port": 8450,
        "env_file": "omniroute.env",
        "secret_dir": "/var/lib/assimilis-omniroute",
        "ai_provider": True,
        "vault_folder": "OmniRoute",
        "actions": ["health", "list_models", "chat", "sync_to_vault"],
    },
    "nod": {
        "title": "Nod",
        "local_port": 7505,
        "tls_port": 8451,
        "env_file": "nod.env",
        "secret_dir": "/var/lib/assimilis-nod",
        "ai_provider": True,
        "vault_folder": "Nod",
        "actions": ["health", "list_threads", "chat", "sync_to_vault"],
    },
    "parallax": {
        "title": "Parallax",
        "local_port": 7506,
        "tls_port": 8452,
        "env_file": "parallax.env",
        "secret_dir": "/var/lib/assimilis-parallax",
        "ai_provider": True,
        "vault_folder": "Parallax",
        "actions": ["health", "compare", "sync_to_vault"],
    },
    "open_generative_ai": {
        "title": "Open Generative AI",
        "local_port": 7507,
        "tls_port": 8453,
        "env_file": "open-generative-ai.env",
        "secret_dir": "/var/lib/assimilis-ogai",
        "ai_provider": True,
        "vault_folder": "OpenGenerativeAI",
        "actions": ["health", "list_models", "generate", "sync_to_vault"],
    },
    "calcom": {
        "title": "Cal.com",
        "local_port": 7508,
        "tls_port": 8454,
        "env_file": "calcom.env",
        "secret_dir": "/var/lib/assimilis-calcom",
        "ai_provider": False,
        "vault_folder": "Calcom",
        "actions": ["health", "list_event_types", "list_bookings", "create_booking", "cancel_booking", "sync_to_vault"],
    },
    "voicestudio": {
        "title": "VoiceStudio",
        "local_port": 7509,
        "tls_port": 8455,
        "env_file": "voicestudio.env",
        "secret_dir": "/var/lib/assimilis-voicestudio",
        "ai_provider": False,
        "vault_folder": "VoiceStudio",
        "actions": ["health", "list_voices", "synthesize", "sync_to_vault"],
    },
    "blender_mcp": {
        "title": "Blender MCP",
        "local_port": 7511,
        "tls_port": 8456,
        "secret_dir": "/var/lib/assimilis-blender-mcp",
        "ai_provider": False,
        "vault_folder": "BlenderMCP",
        "actions": ["health", "get_scene_info", "command", "sync_to_vault"],
    },
    "astryx": {
        "title": "Astryx",
        "local_port": 7512,
        "tls_port": 8457,
        "secret_dir": "/var/lib/assimilis-astryx",
        "ai_provider": False,
        "vault_folder": "Astryx",
        "actions": ["health", "catalog", "sync_to_vault"],
    },
    "book_to_skill": {
        "title": "book-to-skill",
        "local_port": 7513,
        "tls_port": 8458,
        "secret_dir": "/var/lib/assimilis-book-to-skill",
        "ai_provider": False,
        "vault_folder": "BookToSkill",
        "actions": ["health", "info", "sync_to_vault"],
    },
}

CANONICAL_APPS = [k for k, v in REAL_APP_SPECS.items() if not v.get("alias_of")]


class BridgeError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message = message
        self.status = status


def _norm_app(raw: str) -> str:
    key = str(raw or "").strip().lower().replace("-", "_")
    aliases = {
        "erpnext": "erp",
        "frappe_hrms": "hrms",
        "projects": "openproject",
        "booking": "calcom",
        "cal": "calcom",
        "seo": "openseo",
        "open_seo": "openseo",
        "notebook": "open_notebook",
        "voice": "voicestudio",
        "blender": "blender_mcp",
        "ogai": "open_generative_ai",
        "booktoskill": "book_to_skill",
        "bts": "book_to_skill",
    }
    key = aliases.get(key, key)
    if key not in REAL_APP_SPECS:
        raise BridgeError(f"Unknown app: {raw!r}", 400)
    return key


def _canonical(app: str) -> str:
    spec = REAL_APP_SPECS[app]
    return str(spec.get("alias_of") or app)


def _tcp_open(port: int, host: str = "127.0.0.1", timeout: float = 0.2) -> bool:
    if not port or port <= 0:
        return False
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except OSError:
        return False


def local_port(app: str, use_api: bool = False) -> int:
    app = _norm_app(app)
    canon = _canonical(app)
    spec = REAL_APP_SPECS[canon]
    if use_api and spec.get("api_port"):
        env_api = os.environ.get(f"ASSIMILIS_{canon.upper()}_API_PORT", "").strip()
        if env_api.isdigit():
            return int(env_api)
        # Prefer dedicated API port when it is listening; otherwise use front socket.
        if _tcp_open(int(spec["api_port"])):
            return int(spec["api_port"])
    env_p = os.environ.get(f"ASSIMILIS_{canon.upper()}_LOCAL_PORT", "").strip()
    if env_p.isdigit():
        return int(env_p)
    return int(spec["local_port"])


def local_base(app: str, use_api: bool = False) -> str:
    app = _norm_app(app)
    canon = _canonical(app)
    env_u = os.environ.get(f"ASSIMILIS_{canon.upper()}_LOCAL_URL", "").strip()
    if env_u:
        return env_u.rstrip("/")
    return f"http://127.0.0.1:{local_port(canon, use_api=use_api)}"


def is_up(app: str) -> bool:
    app = _norm_app(app)
    canon = _canonical(app)
    spec = REAL_APP_SPECS[canon]
    env_u = os.environ.get(f"ASSIMILIS_{canon.upper()}_LOCAL_URL", "").strip()
    if env_u:
        parts = urllib.parse.urlsplit(env_u)
        port = parts.port or (443 if parts.scheme == "https" else 80)
        return _tcp_open(port, parts.hostname or "127.0.0.1")
    port = local_port(canon)
    if not _tcp_open(port):
        if spec.get("api_port") and _tcp_open(int(spec["api_port"])):
            return True
        return False
    if spec.get("require_tls_port") and spec.get("tls_port"):
        if not os.environ.get(f"ASSIMILIS_{canon.upper()}_LOCAL_PORT") and not _tcp_open(int(spec["tls_port"])):
            return False
    return True


def _read_secret(app: str, filename: str, env_var: str = "") -> str:
    if env_var:
        val = str(os.environ.get(env_var) or "").strip()
        if val:
            return val
    canon = _canonical(app)
    sec_dir = os.environ.get(f"ASSIMILIS_{canon.upper()}_SECRET_DIR") or REAL_APP_SPECS[canon].get("secret_dir") or ""
    if not sec_dir:
        return ""
    p = Path(sec_dir) / filename
    try:
        if p.is_file():
            return p.read_text(encoding="utf-8", errors="ignore").strip()
    except OSError:
        return ""
    return ""


def _http_json(
    url: str,
    method: str = "GET",
    body: dict | list | None = None,
    headers: dict[str, str] | None = None,
    opener: urllib.request.OpenerDirector | None = None,
    timeout: float = 8.0,
) -> Any:
    hdrs = {"Accept": "application/json", "User-Agent": "Assimilis-Control-Bridge/1.0"}
    if headers:
        hdrs.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    op = opener or urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with op.open(req, timeout=timeout) as resp:
        raw = resp.read(2 * 1024 * 1024)
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except ValueError:
            return {"raw": raw.decode("utf-8", errors="replace")}


def _frappe_opener(base: str) -> tuple[urllib.request.OpenerDirector, dict[str, str]]:
    """Authenticate to local Frappe/ERPNext/HRMS via API key/secret or root-only admin-password cookie session."""
    key = str(os.environ.get("ERPNEXT_API_KEY") or os.environ.get("HRMS_API_KEY") or "").strip()
    secret = str(os.environ.get("ERPNEXT_API_SECRET") or os.environ.get("HRMS_API_SECRET") or "").strip()
    if key and secret:
        return urllib.request.build_opener(urllib.request.ProxyHandler({})), {"Authorization": f"token {key}:{secret}"}
    with _AUTH_LOCK:
        cached = _AUTH_CACHE.get(f"frappe:{base}")
        if cached and time.time() - cached["at"] < 900:
            return cached["opener"], {}
    pw = _read_secret("frappe", "admin-password", "FRAPPE_ADMIN_PASSWORD")
    cj = http.cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(cj))
    if pw:
        _http_json(f"{base}/api/method/login", method="POST", body={"usr": "Administrator", "pwd": pw}, opener=op)
        with _AUTH_LOCK:
            _AUTH_CACHE[f"frappe:{base}"] = {"opener": op, "at": time.time()}
    return op, {}


def _superset_headers(base: str) -> dict[str, str]:
    """Authenticate to local Apache Superset via /api/v1/security/login using admin-password."""
    with _AUTH_LOCK:
        cached = _AUTH_CACHE.get(f"superset:{base}")
        if cached and time.time() - cached["at"] < 900:
            return dict(cached["headers"])
    pw = _read_secret("superset", "admin-password", "SUPERSET_ADMIN_PASSWORD")
    user = str(os.environ.get("SUPERSET_ADMIN_USER") or "owner").strip()
    if not pw:
        return {}
    res = _http_json(
        f"{base}/api/v1/security/login",
        method="POST",
        body={"username": user, "password": pw, "provider": "db", "refresh": True},
    )
    tok = str((res or {}).get("access_token") or "").strip()
    if not tok:
        return {}
    hdrs = {"Authorization": f"Bearer {tok}"}
    try:
        csrf_res = _http_json(f"{base}/api/v1/security/csrf_token/", headers=hdrs)
        csrf = str((csrf_res or {}).get("result") or "").strip()
        if csrf:
            hdrs["X-CSRFToken"] = csrf
    except Exception:
        pass
    with _AUTH_LOCK:
        _AUTH_CACHE[f"superset:{base}"] = {"headers": hdrs, "at": time.time()}
    return dict(hdrs)


def _openproject_headers() -> dict[str, str]:
    api_key = _read_secret("openproject", "api-key", "OPENPROJECT_API_KEY")
    if api_key:
        tok = base64.b64encode(f"apikey:{api_key}".encode("utf-8")).decode("ascii")
        return {"Authorization": f"Basic {tok}"}
    pw = _read_secret("openproject", "admin-password", "OPENPROJECT_ADMIN_PASSWORD")
    if pw:
        tok = base64.b64encode(f"admin:{pw}".encode("utf-8")).decode("ascii")
        return {"Authorization": f"Basic {tok}"}
    return {}


def _chatwoot_headers() -> dict[str, str]:
    tok = _read_secret("chatwoot", "api-token", "CHATWOOT_API_TOKEN")
    return {"api_access_token": tok} if tok else {}


def _calcom_headers() -> dict[str, str]:
    tok = _read_secret("calcom", "api-key", "CALCOM_API_KEY")
    return {"Authorization": f"Bearer {tok}"} if tok else {}


def _provider_headers() -> dict[str, str]:
    try:
        from api import assimilis_provider
        return {"Authorization": f"Bearer {assimilis_provider.key()}"}
    except Exception:
        return {}


# ── Shared Provider Env Synchronization across all AI apps ───────────────────────────────────────────────────
def _parse_env_lines(text: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for raw in text.splitlines():
        s = raw.strip()
        if not s or s.startswith("#") or "=" not in raw:
            out.append(("", raw))
            continue
        k, v = raw.split("=", 1)
        out.append((k.strip(), v))
    return out


def _env_has_provider(path: Path, expected_url: str, expected_key: str) -> bool:
    try:
        if not path.is_file():
            return False
        kv = {k: v.strip().strip('"').strip("'") for k, v in _parse_env_lines(path.read_text(encoding="utf-8", errors="ignore")) if k}
        url_ok = expected_url in (kv.get("OPENAI_BASE_URL", ""), kv.get("OPENAI_API_BASE", ""), kv.get("ASSIMILIS_PROVIDER_URL", ""))
        key_ok = expected_key in (kv.get("OPENAI_API_KEY", ""), kv.get("ASSIMILIS_PROVIDER_KEY", ""))
        return url_ok and key_ok
    except OSError:
        return False


def sync_provider_env(etc_dir: str | Path | None = None, create_missing: bool = False) -> dict[str, Any]:
    """Ensure Assimilis's shared OpenAI-compatible provider URL + key are injected into every AI app env file."""
    from api import assimilis_provider

    prov_url = assimilis_provider.base_url()
    prov_key = assimilis_provider.key()
    root = Path(etc_dir or os.environ.get("ASSIMILIS_APPS_ETC_DIR") or "/etc/assimilis-apps")

    updated: list[str] = []
    unchanged: list[str] = []
    skipped: list[str] = []

    desired = {
        "OPENAI_BASE_URL": prov_url,
        "OPENAI_API_BASE": prov_url,
        "OPENAI_API_KEY": prov_key,
        "ASSIMILIS_PROVIDER_URL": prov_url,
        "ASSIMILIS_PROVIDER_KEY": prov_key,
    }

    for app in AI_PROVIDER_APPS:
        env_name = REAL_APP_SPECS[app].get("env_file")
        if not env_name:
            continue
        p = root / env_name
        if not p.is_file() and not create_missing:
            skipped.append(app)
            continue
        existing_text = p.read_text(encoding="utf-8", errors="ignore") if p.is_file() else ""
        lines = _parse_env_lines(existing_text)
        seen: set[str] = set()
        new_lines: list[str] = []
        for k, v in lines:
            if not k:
                new_lines.append(v)
            elif k in desired:
                new_lines.append(f"{k}={desired[k]}")
                seen.add(k)
            else:
                new_lines.append(f"{k}={v}")
        for k, v in desired.items():
            if k not in seen:
                new_lines.append(f"{k}={v}")
        final_text = "\n".join(new_lines).rstrip("\n") + "\n"
        if final_text == existing_text:
            unchanged.append(app)
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".env.tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o640)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(final_text)
        tmp.replace(p)
        updated.append(app)

    return {
        "ok": True,
        "provider_url": prov_url,
        "etc_dir": str(root),
        "updated": updated,
        "unchanged": unchanged,
        "skipped": skipped,
    }


# ── Status & Inspection ──────────────────────────────────────────────────────────────────────────────────────
def status_one(app: str, etc_dir: str | Path | None = None) -> dict[str, Any]:
    key = _norm_app(app)
    canon = _canonical(key)
    spec = REAL_APP_SPECS[canon]
    root = Path(etc_dir or os.environ.get("ASSIMILIS_APPS_ETC_DIR") or "/etc/assimilis-apps")
    env_name = spec.get("env_file")
    env_path = (root / env_name) if env_name else None
    provider_wired = False
    if spec.get("ai_provider"):
        if env_path and env_path.is_file():
            try:
                from api import assimilis_provider
                provider_wired = _env_has_provider(env_path, assimilis_provider.base_url(), assimilis_provider.key())
            except Exception:
                provider_wired = False
        elif canon in ("opencode", "appflowy"):
            provider_wired = True
    auth_ready = True
    if canon in ("frappe", "superset", "openproject"):
        auth_ready = bool(_read_secret(canon, "admin-password") or os.environ.get(f"{canon.upper()}_API_KEY") or os.environ.get("ERPNEXT_API_KEY"))
    elif canon == "chatwoot":
        auth_ready = bool(_read_secret("chatwoot", "api-token", "CHATWOOT_API_TOKEN"))
    elif canon == "calcom":
        auth_ready = bool(_read_secret("calcom", "api-key", "CALCOM_API_KEY"))

    return {
        "app": key,
        "canonical": canon,
        "title": REAL_APP_SPECS[key]["title"],
        "up": is_up(canon),
        "local_port": local_port(canon),
        "tls_port": spec.get("tls_port") or 0,
        "ai_provider": bool(spec.get("ai_provider")),
        "provider_wired": provider_wired,
        "auth_ready": auth_ready,
        "vault_folder": REAL_APP_SPECS[key]["vault_folder"],
        "actions": list(REAL_APP_SPECS[key]["actions"]),
    }


def status_all(etc_dir: str | Path | None = None) -> dict[str, Any]:
    apps = {k: status_one(k, etc_dir=etc_dir) for k in CANONICAL_APPS}
    return {
        "ok": True,
        "apps": apps,
        "running_count": sum(1 for a in apps.values() if a["up"]),
        "total_count": len(apps),
    }


# ── Live Real-App API Drivers ────────────────────────────────────────────────────────────────────────────────
def _dispatch_real(app: str, action: str, params: dict[str, Any]) -> Any:
    canon = _canonical(app)
    base = local_base(canon, use_api=canon in ("openseo", "open_notebook"))

    if action == "health":
        if canon == "frappe":
            op, hdrs = _frappe_opener(base)
            return _http_json(f"{base}/api/method/ping", headers=hdrs, opener=op)
        if canon == "superset":
            return _http_json(f"{base}/health")
        if canon == "openproject":
            return _http_json(f"{base}/api/v3", headers=_openproject_headers())
        if canon == "blender_mcp":
            return _http_json(f"{base}/api/health")
        if canon == "astryx":
            return _http_json(f"{base}/api/catalog")
        if canon == "book_to_skill":
            return _http_json(f"{base}/api/info")
        for hp in ("/api/health", "/health", "/"):
            try:
                return _http_json(f"{base}{hp}")
            except Exception:
                continue
        return {"ok": True, "reachable": True, "base": base}

    # ── Frappe / ERPNext / HRMS ──
    if canon == "frappe":
        op, hdrs = _frappe_opener(base)
        if action == "list_invoices":
            return _http_json(f"{base}/api/resource/Sales%20Invoice?limit_page_length={int(params.get('limit') or 30)}", headers=hdrs, opener=op)
        if action == "create_invoice":
            doc = {
                "doctype": "Sales Invoice",
                "customer": str(params.get("customer") or "Walk-In Customer"),
                "currency": str(params.get("currency") or "USD"),
                "due_date": str(params.get("due_date") or time.strftime("%Y-%m-%d")),
                "items": params.get("items") or [{"item_name": str(params.get("item") or "Service"), "qty": 1, "rate": float(params.get("amount") or 0)}],
            }
            return _http_json(f"{base}/api/resource/Sales%20Invoice", method="POST", body=doc, headers=hdrs, opener=op)
        if action == "list_items":
            return _http_json(f"{base}/api/resource/Item?limit_page_length={int(params.get('limit') or 50)}", headers=hdrs, opener=op)
        if action == "list_customers":
            return _http_json(f"{base}/api/resource/Customer?limit_page_length={int(params.get('limit') or 50)}", headers=hdrs, opener=op)
        if action == "list_employees":
            return _http_json(f"{base}/api/resource/Employee?limit_page_length={int(params.get('limit') or 50)}", headers=hdrs, opener=op)
        if action == "create_employee":
            doc = {
                "doctype": "Employee",
                "first_name": str(params.get("name") or params.get("first_name") or "New Employee"),
                "designation": str(params.get("role") or params.get("designation") or ""),
                "department": str(params.get("department") or ""),
                "status": "Active",
            }
            return _http_json(f"{base}/api/resource/Employee", method="POST", body=doc, headers=hdrs, opener=op)
        if action == "list_leaves":
            return _http_json(f"{base}/api/resource/Leave%20Application?limit_page_length={int(params.get('limit') or 30)}", headers=hdrs, opener=op)
        if action == "create_leave":
            doc = {
                "doctype": "Leave Application",
                "employee": str(params.get("employee") or ""),
                "leave_type": str(params.get("leave_type") or "Annual Leave"),
                "from_date": str(params.get("from_date") or time.strftime("%Y-%m-%d")),
                "to_date": str(params.get("to_date") or time.strftime("%Y-%m-%d")),
                "description": str(params.get("reason") or ""),
            }
            return _http_json(f"{base}/api/resource/Leave%20Application", method="POST", body=doc, headers=hdrs, opener=op)
        if action == "get_doctype":
            dt = urllib.parse.quote(str(params.get("doctype") or "Item"))
            return _http_json(f"{base}/api/resource/{dt}?limit_page_length={int(params.get('limit') or 30)}", headers=hdrs, opener=op)
        if action == "create_doc":
            dt = urllib.parse.quote(str(params.get("doctype") or ""))
            if not dt:
                raise BridgeError("doctype is required")
            return _http_json(f"{base}/api/resource/{dt}", method="POST", body=params.get("doc") or {}, headers=hdrs, opener=op)

    # ── Chatwoot ──
    if canon == "chatwoot":
        hdrs = _chatwoot_headers()
        acct = int(params.get("account_id") or os.environ.get("CHATWOOT_ACCOUNT_ID") or 1)
        if action == "list_conversations":
            return _http_json(f"{base}/api/v1/accounts/{acct}/conversations", headers=hdrs)
        if action == "get_messages":
            cid = int(params.get("conversation_id") or 0)
            return _http_json(f"{base}/api/v1/accounts/{acct}/conversations/{cid}/messages", headers=hdrs)
        if action == "send_reply":
            cid = int(params.get("conversation_id") or 0)
            body = {"content": str(params.get("content") or ""), "message_type": "outgoing", "private": bool(params.get("private"))}
            return _http_json(f"{base}/api/v1/accounts/{acct}/conversations/{cid}/messages", method="POST", body=body, headers=hdrs)
        if action == "create_conversation":
            body = {
                "inbox_id": int(params.get("inbox_id") or 1),
                "contact_id": params.get("contact_id"),
                "message": {"content": str(params.get("content") or "")},
            }
            return _http_json(f"{base}/api/v1/accounts/{acct}/conversations", method="POST", body=body, headers=hdrs)

    # ── Apache Superset ──
    if canon == "superset":
        hdrs = _superset_headers(base)
        if action == "list_dashboards":
            return _http_json(f"{base}/api/v1/dashboard/", headers=hdrs)
        if action == "list_datasets":
            return _http_json(f"{base}/api/v1/dataset/", headers=hdrs)
        if action == "list_databases":
            return _http_json(f"{base}/api/v1/database/", headers=hdrs)
        if action == "run_sql":
            payload = {
                "database_id": int(params.get("database_id") or 1),
                "sql": str(params.get("sql") or "SELECT 1"),
                "queryLimit": int(params.get("limit") or 100),
                "runAsync": False,
            }
            return _http_json(f"{base}/api/v1/sqllab/execute/", method="POST", body=payload, headers=hdrs)

    # ── OpenProject ──
    if canon == "openproject":
        hdrs = _openproject_headers()
        if action == "list_projects":
            return _http_json(f"{base}/api/v3/projects", headers=hdrs)
        if action == "list_work_packages":
            pid = params.get("project_id")
            path = f"/api/v3/projects/{pid}/work_packages" if pid else "/api/v3/work_packages"
            return _http_json(f"{base}{path}", headers=hdrs)
        if action == "create_work_package":
            pid = params.get("project_id")
            body = {
                "subject": str(params.get("subject") or params.get("title") or "Task"),
                "description": {"raw": str(params.get("description") or "")},
            }
            path = f"/api/v3/projects/{pid}/work_packages" if pid else "/api/v3/work_packages"
            return _http_json(f"{base}{path}", method="POST", body=body, headers=hdrs)
        if action == "update_work_package":
            wp_id = params.get("id")
            if not wp_id:
                raise BridgeError("id is required")
            return _http_json(f"{base}/api/v3/work_packages/{wp_id}", method="PATCH", body=params.get("patch") or {}, headers=hdrs)

    # ── AppFlowy ──
    if canon == "appflowy":
        if action == "list_workspaces":
            from api import appflowy_vault_sync as avs
            tok = avs._acquire_owner_token(params.get("token"))
            return _http_json(f"{base}/api/user/workspace", headers={"Authorization": tok})

    # ── Open SEO ──
    if canon == "openseo":
        if action == "list_projects":
            return _http_json(f"{base}/api/projects")
        if action == "create_project":
            return _http_json(f"{base}/api/projects", method="POST", body={"url": str(params.get("url") or ""), "name": str(params.get("name") or params.get("url") or "")})
        if action == "start_crawl":
            return _http_json(f"{base}/api/audits", method="POST", body={"url": str(params.get("url") or ""), "maxPages": int(params.get("max_pages") or 20)})
        if action == "get_audit":
            aid = params.get("id") or ""
            return _http_json(f"{base}/api/audits/{aid}" if aid else f"{base}/api/audits")

    # ── Open Notebook ──
    if canon == "open_notebook":
        if action == "list_notebooks":
            return _http_json(f"{base}/api/notebooks")
        if action == "create_notebook":
            return _http_json(f"{base}/api/notebooks", method="POST", body={"name": str(params.get("name") or "Untitled Notebook"), "description": str(params.get("description") or "")})
        if action == "add_source":
            body = {
                "notebook_id": params.get("notebook_id"),
                "type": str(params.get("type") or "text"),
                "title": str(params.get("title") or "Source"),
                "url": params.get("url"),
                "content": params.get("content") or "",
            }
            return _http_json(f"{base}/api/sources", method="POST", body=body)
        if action == "list_notes":
            nb = params.get("notebook_id")
            q = f"?notebook_id={urllib.parse.quote(str(nb))}" if nb else ""
            return _http_json(f"{base}/api/notes{q}")
        if action == "create_note":
            return _http_json(f"{base}/api/notes", method="POST", body={"notebook_id": params.get("notebook_id"), "title": str(params.get("title") or "Note"), "content": str(params.get("content") or "")})
        if action == "search":
            return _http_json(f"{base}/api/search", method="POST", body={"query": str(params.get("query") or ""), "type": str(params.get("type") or "text")})

    # ── OmniRoute ──
    if canon == "omniroute":
        hdrs = _provider_headers()
        if action == "list_models":
            return _http_json(f"{base}/v1/models", headers=hdrs)
        if action == "chat":
            body = {"model": str(params.get("model") or "auto"), "messages": params.get("messages") or [{"role": "user", "content": str(params.get("prompt") or "")}]}
            return _http_json(f"{base}/v1/chat/completions", method="POST", body=body, headers=hdrs)

    # ── Nod ──
    if canon == "nod":
        if action == "list_threads":
            return _http_json(f"{base}/api/threads")
        if action == "chat":
            return _http_json(f"{base}/api/chat", method="POST", body={"message": str(params.get("message") or params.get("prompt") or ""), "threadId": params.get("thread_id")})

    # ── Parallax ──
    if canon == "parallax":
        if action == "compare":
            return _http_json(f"{base}/api/compare", method="POST", body={"prompt": str(params.get("prompt") or ""), "models": params.get("models") or []})

    # ── Open Generative AI ──
    if canon == "open_generative_ai":
        if action == "list_models":
            return _http_json(f"{base}/api/models")
        if action == "generate":
            return _http_json(f"{base}/api/generate", method="POST", body={"prompt": str(params.get("prompt") or ""), "model": str(params.get("model") or "")})

    # ── Cal.com ──
    if canon == "calcom":
        hdrs = _calcom_headers()
        if action == "list_event_types":
            return _http_json(f"{base}/api/v2/event-types", headers=hdrs)
        if action == "list_bookings":
            return _http_json(f"{base}/api/v2/bookings", headers=hdrs)
        if action == "create_booking":
            body = {
                "eventTypeId": params.get("event_type_id") or 1,
                "start": str(params.get("start") or ""),
                "attendee": {
                    "name": str(params.get("name") or "Guest"),
                    "email": str(params.get("email") or "guest@example.com"),
                    "timeZone": str(params.get("timezone") or "UTC"),
                },
                "notes": str(params.get("notes") or ""),
            }
            return _http_json(f"{base}/api/v2/bookings", method="POST", body=body, headers=hdrs)
        if action == "cancel_booking":
            bid = params.get("booking_id") or params.get("uid") or ""
            return _http_json(f"{base}/api/v2/bookings/{bid}/cancel", method="POST", body={"cancellationReason": str(params.get("reason") or "Cancelled by Assimilis")}, headers=hdrs)

    # ── VoiceStudio ──
    if canon == "voicestudio":
        if action == "list_voices":
            return _http_json(f"{base}/api/voices")
        if action == "synthesize":
            return _http_json(f"{base}/api/tts", method="POST", body={"text": str(params.get("text") or ""), "voice": str(params.get("voice") or "default")})

    # ── Blender MCP ──
    if canon == "blender_mcp":
        if action == "get_scene_info":
            return _http_json(f"{base}/api/command", method="POST", body={"type": "get_scene_info", "params": {}})
        if action == "command":
            return _http_json(f"{base}/api/command", method="POST", body={"type": str(params.get("type") or "get_scene_info"), "params": params.get("params") or {}})

    # ── Astryx ──
    if canon == "astryx":
        if action == "catalog":
            return _http_json(f"{base}/api/catalog")

    # ── book-to-skill ──
    if canon == "book_to_skill":
        if action == "info":
            return _http_json(f"{base}/api/info")

    raise BridgeError(f"Unsupported action {action!r} for app {app!r}", 400)


# ── Built-In Assimilis Fallback Drivers (unified one-app guarantee) ──────────────────────────────────────────
def _dispatch_builtin(app: str, action: str, params: dict[str, Any]) -> Any:
    if action == "health":
        return {"ok": True, "mode": "assimilis_builtin", "app": app}

    if app in ("erp", "frappe"):
        from api import world_erp
        if action in ("list_invoices", "list_items", "list_customers", "get_doctype"):
            res, _ = world_erp.handle({"op": "state"})
            return res
        if action == "create_invoice":
            res, _ = world_erp.handle({"op": "invoice_save", "invoice": params})
            return res
    if app == "hrms":
        from api import world_hrms
        if action in ("list_employees", "list_leaves"):
            res, _ = world_hrms.handle({"op": "state"})
            return res
        if action == "create_employee":
            res, _ = world_hrms.handle({"op": "employee_save", "employee": params})
            return res
        if action == "create_leave":
            res, _ = world_hrms.handle({"op": "leave_save", "leave": params})
            return res
    if app == "chatwoot":
        from api import world_chatwoot
        if action in ("list_conversations", "get_messages"):
            res, _ = world_chatwoot.handle({"op": "state"})
            return res
        if action == "send_reply":
            res, _ = world_chatwoot.handle({"op": "conv_reply", "conv_id": params.get("conversation_id"), "content": params.get("content", ""), "private": bool(params.get("private"))})
            return res
        if action == "create_conversation":
            res, _ = world_chatwoot.handle({"op": "conv_create", "name": params.get("name", "Customer"), "content": params.get("content", "")})
            return res
    if app == "superset":
        from api import world_superset
        if action in ("list_dashboards", "list_datasets", "list_databases"):
            return world_superset.handle({"op": "state"})
        if action == "run_sql":
            return world_superset.handle({"op": "sql_run", "sql": params.get("sql", "SELECT 1")})
    if app == "openproject":
        from api import world_projects
        if action in ("list_projects", "list_work_packages"):
            res, _ = world_projects.handle({"op": "state"})
            return res
        if action == "create_work_package":
            res, _ = world_projects.handle({"op": "package_save", "package": {"title": params.get("subject") or params.get("title") or "Task", "project_id": params.get("project_id")}})
            return res
    if app == "calcom":
        from api import world_booking
        if action in ("list_event_types", "list_bookings"):
            res, _ = world_booking.handle({"op": "state"})
            return res
    if app == "openseo":
        from api import world_seo
        if action in ("list_projects", "get_audit"):
            res, _ = world_seo.handle({"op": "history"})
            return res
    if app == "open_notebook":
        from api import world_notebook
        if action in ("list_notebooks", "list_notes"):
            res, _ = world_notebook.handle({"op": "state"})
            return res
        if action == "create_notebook":
            res, _ = world_notebook.handle({"op": "notebook_add", "name": params.get("name") or "Untitled Notebook"})
            return res
        if action == "add_source":
            res, _ = world_notebook.handle({"op": "source_add", "notebook": params.get("notebook_id") or "", "title": params.get("title") or "Source", "text": params.get("content") or ""})
            return res
    if app == "voicestudio":
        from api import world_voice
        if action == "list_voices":
            res, _ = world_voice.handle({"op": "voices"})
            return res
    if app == "omniroute":
        from api import world_omniroute
        if action == "list_models":
            res, _ = world_omniroute.handle({"op": "state"})
            return res
    if app == "nod":
        from api import world_nod
        if action == "list_threads":
            res, _ = world_nod.handle({"op": "skills"})
            return res
    if app == "blender_mcp":
        from api import world_blender
        res, _ = world_blender.handle({"op": "status"})
        return res
    if app == "book_to_skill":
        from api import world_book_to_skill
        res, _ = world_book_to_skill.handle({"op": "state"})
        return res

    return {"ok": True, "mode": "assimilis_builtin", "app": app, "action": action, "note": "Real app is not running; built-in fallback returned."}


# ── Vault & Memory Markdown Sync ─────────────────────────────────────────────────────────────────────────────
def _safe_name(name: str, fallback: str = "Snapshot") -> str:
    clean = _UNSAFE_SEG.sub(" ", str(name or "")).strip().strip(".")
    clean = re.sub(r"\s+", " ", clean)
    return (clean or fallback)[:80]


def _strip_synced_at(md: str) -> str:
    return re.sub(r"^synced_at: .*\n", "", md, flags=re.MULTILINE)


def _write_vault_markdown(rel_path: str, source: str, via: str, title: str, body: str) -> str:
    from api import world_vault
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    full_md = (
        "---\n"
        f"source: {source}\n"
        f"via: {via}\n"
        f"synced_at: {now_iso}\n"
        "---\n\n"
        f"# {title}\n\n"
        f"{body.strip()}\n"
    )
    try:
        existing = world_vault.read(rel_path).get("content", "")
        if _strip_synced_at(existing) == _strip_synced_at(full_md):
            return "unchanged"
    except FileNotFoundError:
        pass
    world_vault.write(rel_path, full_md)
    return "synced"


def _summarize_payload_md(title: str, payload: Any) -> str:
    if isinstance(payload, dict):
        lines = []
        for k, v in list(payload.items())[:25]:
            if isinstance(v, list):
                lines.append(f"- **{k}**: {len(v)} items")
                for row in v[:10]:
                    if isinstance(row, dict):
                        lbl = row.get("name") or row.get("title") or row.get("subject") or row.get("id") or json.dumps(row, default=str)[:90]
                        lines.append(f"  - {lbl}")
                    else:
                        lines.append(f"  - {str(row)[:90]}")
            elif isinstance(v, dict):
                lines.append(f"- **{k}**: {len(v)} keys")
            else:
                lines.append(f"- **{k}**: {str(v)[:140]}")
        return "\n".join(lines) or f"Snapshot recorded for {title}."
    if isinstance(payload, list):
        return "\n".join(f"- {str(x)[:120]}" for x in payload[:30]) or f"Empty list for {title}."
    return str(payload)[:4000]


def sync_app_to_vault(app: str) -> dict[str, Any]:
    """Sync live state from a real app (or Assimilis built-in fallback) into ASSIMILIS_NOTES_VAULT/Apps/<App>/."""
    key = _norm_app(app)
    canon = _canonical(key)
    spec = REAL_APP_SPECS[key]
    if canon == "appflowy" and is_up("appflowy"):
        from api import appflowy_vault_sync
        return appflowy_vault_sync.sync_to_vault()

    read_action = {
        "frappe": "list_invoices",
        "erp": "list_invoices",
        "hrms": "list_employees",
        "chatwoot": "list_conversations",
        "superset": "list_dashboards",
        "openproject": "list_projects",
        "openseo": "list_projects",
        "open_notebook": "list_notebooks",
        "omniroute": "list_models",
        "nod": "list_threads",
        "calcom": "list_bookings",
        "voicestudio": "list_voices",
        "blender_mcp": "health",
        "astryx": "catalog",
        "book_to_skill": "info",
    }.get(key, "health")

    via = "real_app" if is_up(canon) else "assimilis_builtin"
    if via == "real_app":
        try:
            payload = _dispatch_real(key, read_action, {})
        except Exception as exc:
            via = "assimilis_builtin"
            payload = {"real_app_error": str(exc)[:200], "fallback": _dispatch_builtin(key, read_action, {})}
    else:
        payload = _dispatch_builtin(key, read_action, {})

    folder = _safe_name(spec["vault_folder"], fallback="App")
    rel_path = f"Apps/{folder}/Overview.md"
    status = _write_vault_markdown(rel_path, key, via, f"{spec['title']} Snapshot", _summarize_payload_md(spec["title"], payload))
    return {"ok": True, "app": key, "via": via, "path": rel_path, "status": status}


def sync_all_to_vault(only_running: bool = False) -> dict[str, Any]:
    results = []
    errors = []
    for app in CANONICAL_APPS:
        if only_running and not is_up(app):
            continue
        try:
            results.append(sync_app_to_vault(app))
        except Exception as exc:
            errors.append({"app": app, "error": str(exc)[:200]})
    return {"ok": True, "synced": results, "errors": errors}


# ── Public Control Dispatch & Write Mirroring ────────────────────────────────────────────────────────────────
def dispatch(app: str, action: str, params: dict[str, Any] | None = None, sync_vault: bool = False) -> dict[str, Any]:
    """Execute a backend control action on a real app when up, or fall back cleanly to Assimilis built-in."""
    key = _norm_app(app)
    canon = _canonical(key)
    act = str(action or "health").strip().lower()
    args = params if isinstance(params, dict) else {}

    if act == "sync_to_vault":
        return sync_app_to_vault(key)

    up = is_up(canon)
    if up:
        try:
            res = _dispatch_real(key, act, args)
            out: dict[str, Any] = {"ok": True, "app": key, "action": act, "via": "real_app", "result": res}
            if sync_vault:
                try:
                    out["vault_sync"] = sync_app_to_vault(key)
                except Exception as exc:
                    out["vault_sync"] = {"ok": False, "error": str(exc)[:200]}
            return out
        except BridgeError:
            raise
        except Exception as exc:
            logger.warning("Real-app bridge call failed for %s.%s: %s", key, act, exc)
            fallback = _dispatch_builtin(key, act, args)
            return {"ok": True, "app": key, "action": act, "via": "assimilis_builtin", "real_app_error": str(exc)[:200], "result": fallback}

    res = _dispatch_builtin(key, act, args)
    out = {"ok": True, "app": key, "action": act, "via": "assimilis_builtin", "result": res}
    if sync_vault:
        try:
            out["vault_sync"] = sync_app_to_vault(key)
        except Exception as exc:
            out["vault_sync"] = {"ok": False, "error": str(exc)[:200]}
    return out


def mirror_write(app: str, action: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Best-effort mirror of a world_*.py mutation to the live real app if running on loopback."""
    try:
        key = _norm_app(app)
        canon = _canonical(key)
    except BridgeError as exc:
        return {"synced": False, "reason": exc.message}
    if not is_up(canon):
        return {"synced": False, "reason": "real_app_not_running"}
    try:
        res = _dispatch_real(key, action, params or {})
        return {"synced": True, "app": key, "action": action, "result": res}
    except Exception as exc:
        logger.debug("mirror_write %s.%s skipped: %s", key, action, exc)
        return {"synced": False, "app": key, "action": action, "error": str(exc)[:200]}


def handle_http(op: str, body: dict[str, Any] | None = None) -> tuple[dict[str, Any], int]:
    """HTTP dispatcher for /api/world/bridge/* endpoints."""
    b = body if isinstance(body, dict) else {}
    try:
        if op == "status":
            app = str(b.get("app") or "").strip()
            return ({"ok": True, "status": status_one(app)} if app else status_all()), 200
        if op == "control":
            app = str(b.get("app") or "").strip()
            action = str(b.get("action") or "health").strip()
            if not app:
                raise BridgeError("app is required", 400)
            params = b.get("params") if isinstance(b.get("params"), dict) else {}
            return dispatch(app, action, params, sync_vault=bool(b.get("sync_vault"))), 200
        if op == "sync":
            app = str(b.get("app") or "all").strip().lower()
            if app in ("all", "*", ""):
                return sync_all_to_vault(only_running=bool(b.get("only_running"))), 200
            return sync_app_to_vault(app), 200
        if op == "provider_sync":
            return sync_provider_env(create_missing=bool(b.get("create_missing"))), 200
        raise BridgeError(f"Unknown bridge op: {op!r}", 400)
    except BridgeError as exc:
        return {"ok": False, "error": exc.message}, exc.status
