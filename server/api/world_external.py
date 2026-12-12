"""External Objects: standalone apps and outside services Assimilis connects to from the outside.

Quantgent, Vigil AI SOC, external CRMs/ERPs (ERPNext, Chatwoot, Cal.com, Superset), or any
custom HTTP/MCP service live outside Assimilis and connect cleanly as External Objects.
Assimilis never embeds their code: it stores their address + optional API/MCP endpoints in
<STATE_DIR>/assimilis-external.json and runs strict, non-redirecting health checks.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

SETTINGS_FILE = "assimilis-external.json"
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
HEALTH_TIMEOUT_S = 3.0
HEALTH_CACHE_S = 10.0
MAX_URL = 320
MAX_NAME = 80
MAX_NOTES = 600
MAX_ITEMS = 64
MAX_HEALTH_READ = 2048

ALLOWED_TAGS = {"app", "trading", "soc", "crm", "erp", "analytics", "mcp", "api", "other"}

_lock = threading.Lock()
_health_cache: dict[str, dict[str, Any]] = {}


class ExternalError(ValueError):
    """Validation error safe to display to the owner."""


def _state_dir() -> Path:
    for env_key in ("ASSIMILIS_EXTERNAL_DIR", "ASSIMILIS_WORLD_STATE"):
        override = os.environ.get(env_key, "").strip()
        if override:
            return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _store_path() -> Path:
    return _state_dir() / SETTINGS_FILE


def _utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def clean_url(url: Any, *, allow_empty: bool = False) -> str:
    """Validate an http(s) URL without embedded credentials or control characters."""
    if url is None or (isinstance(url, str) and not url.strip()):
        if allow_empty:
            return ""
        raise ExternalError("URL is required (starts with http:// or https://)")
    if not isinstance(url, str) or len(url) > MAX_URL:
        raise ExternalError(f"URL must be at most {MAX_URL} characters")
    raw = url.strip()
    parts = urllib.parse.urlsplit(raw)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ExternalError("URL must start with http:// or https:// and include a host")
    if parts.username or parts.password:
        raise ExternalError("Leave username and password out of the URL")
    if parts.fragment:
        raise ExternalError("URL cannot include a # fragment")
    if any(c.isspace() or ord(c) < 32 for c in raw):
        raise ExternalError("URL contains spaces or control characters")
    try:
        parts.port
    except ValueError:
        raise ExternalError("Port must be a number between 1 and 65535") from None
    return raw.rstrip("/")


def clean_health_path(path: Any) -> str:
    if path is None or not str(path).strip():
        return "/health"
    raw = str(path).strip()
    if len(raw) > 120 or any(c.isspace() or ord(c) < 32 for c in raw) or "://" in raw or "#" in raw:
        raise ExternalError("Health path must be a simple path like /health or /")
    if not raw.startswith("/"):
        raw = "/" + raw
    return raw


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower()).strip("-")[:40]
    return slug or f"ext-{int(time.time()) % 100000}"


def _load_all() -> list[dict[str, Any]]:
    try:
        data = json.loads(_store_path().read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            return [x for x in data["items"] if isinstance(x, dict) and x.get("id")]
    except (OSError, ValueError):
        pass
    return []


def _save_all(items: list[dict[str, Any]]) -> None:
    p = _store_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"items": items[:MAX_ITEMS]}, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(p)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect still proves the external app answered; Assimilis never follows it."""

    def redirect_request(self, *args, **kwargs):
        return None


def _opener():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def _why_down(exc: Exception, url: str) -> str:
    host = urllib.parse.urlsplit(url).netloc
    reason = getattr(exc, "reason", exc)
    if isinstance(reason, TimeoutError) or "timed out" in str(reason).lower():
        return f"No answer from {host} within {HEALTH_TIMEOUT_S:g}s"
    if isinstance(reason, ConnectionRefusedError) or "refused" in str(reason).lower():
        return f"Nothing is listening at {host}"
    return f"Could not reach {host}"


def check_health(base_url: str, health_path: str = "/health", *, cache_key: str = "", force: bool = False) -> dict[str, Any]:
    """Probe an external service's health URL without leaking its body or following redirects."""
    url = clean_url(base_url, allow_empty=True)
    hpath = clean_health_path(health_path)
    now = time.time()
    key = cache_key or f"{url}{hpath}"
    if not force and key in _health_cache and now - _health_cache[key]["at"] < HEALTH_CACHE_S:
        return dict(_health_cache[key])
    out: dict[str, Any] = {"state": "off", "code": 0, "ms": 0, "at": now, "why": ""}
    if not url:
        out["why"] = "Set a base URL to check status"
        return out
    target = url + hpath
    req = urllib.request.Request(target, headers={"User-Agent": "Assimilis-External/2.0", "Accept": "application/json, text/plain, */*"})
    start = time.monotonic()
    try:
        with _opener().open(req, timeout=HEALTH_TIMEOUT_S) as resp:
            resp.read(MAX_HEALTH_READ)
            code = int(getattr(resp, "status", 200) or 200)
            ms = int((time.monotonic() - start) * 1000)
            out.update({"state": "ok" if 200 <= code < 400 else "down", "code": code, "ms": ms, "why": f"HTTP {code}"})
    except urllib.error.HTTPError as exc:
        ms = int((time.monotonic() - start) * 1000)
        code = int(getattr(exc, "code", 0) or 0)
        # 3xx (no redirect) or 401/403 (service is up behind its own login) both mean the service is reachable
        if code in (301, 302, 303, 307, 308, 401, 403):
            out.update({"state": "ok", "code": code, "ms": ms, "why": f"Up (HTTP {code})"})
        else:
            out.update({"state": "down", "code": code, "ms": ms, "why": f"HTTP {code}"})
    except Exception as exc:
        ms = int((time.monotonic() - start) * 1000)
        out.update({"state": "down", "code": 0, "ms": ms, "why": _why_down(exc, target)})
    _health_cache[key] = dict(out)
    return out


def _origin(url: str) -> str:
    """scheme://host:port of a saved URL (an object's URL may point at one page, with a query)."""
    parts = urllib.parse.urlsplit(str(url or ""))
    return f"{parts.scheme}://{parts.netloc}" if parts.scheme and parts.netloc else ""


def list_items(*, with_health: bool = False) -> list[dict[str, Any]]:
    """Return all saved External Objects enriched with health status.

    By default only an already-cached health result is attached. ``with_health`` probes each object's app
    (its origin plus ``health_path``, cached for HEALTH_CACHE_S) so a screen can show which external apps are up.
    """
    with _lock:
        items = _load_all()
    out: list[dict[str, Any]] = []
    for item in items:
        row = dict(item)
        row["kind"] = "external"
        eid = str(row.get("id") or "")
        if with_health and _origin(row.get("url")):
            try:
                row["health"] = check_health(_origin(row.get("url")), row.get("health_path") or "/health", cache_key=eid)
            except ExternalError as exc:
                row["health"] = {"state": "off", "code": 0, "ms": 0, "at": time.time(), "why": str(exc)}
        else:
            cached = _health_cache.get(eid)
            if cached:
                row["health"] = dict(cached)
        out.append(row)
    return out


def save_item(body: dict[str, Any]) -> dict[str, Any]:
    name = str(body.get("name") or "").strip()[:MAX_NAME]
    if not name:
        raise ExternalError("Name is required (e.g. Quantgent, Vigil AI SOC, ERPNext)")
    url = clean_url(body.get("url"), allow_empty=False)
    health_path = clean_health_path(body.get("health_path"))
    api_url = clean_url(body.get("api_url"), allow_empty=True)
    mcp_url = clean_url(body.get("mcp_url"), allow_empty=True)
    raw_tag = str(body.get("tag") or "app").strip().lower()
    tag = raw_tag if raw_tag in ALLOWED_TAGS else "app"
    notes = str(body.get("notes") or "").strip()[:MAX_NOTES]

    raw_id = str(body.get("id") or "").strip().lower()
    eid = raw_id if raw_id and ID_RE.match(raw_id) else _slugify(name)

    entry = {
        "id": eid,
        "name": name,
        "url": url,
        "health_path": health_path,
        "api_url": api_url,
        "mcp_url": mcp_url,
        "tag": tag,
        "notes": notes,
        "kind": "external",
        "updated_at": _utc_now(),
    }

    with _lock:
        items = _load_all()
        idx = next((i for i, x in enumerate(items) if x.get("id") == eid), -1)
        if idx >= 0:
            items[idx] = entry
        else:
            if len(items) >= MAX_ITEMS:
                raise ExternalError(f"Maximum of {MAX_ITEMS} saved external services reached")
            items.append(entry)
        _save_all(items)
        _health_cache.pop(eid, None)
    return entry


def delete_item(item_id: str) -> bool:
    eid = str(item_id or "").strip().lower()
    if not eid or not ID_RE.match(eid):
        raise ExternalError("Invalid external object id")
    with _lock:
        items = _load_all()
        kept = [x for x in items if x.get("id") != eid]
        if len(kept) == len(items):
            return False
        _save_all(kept)
        _health_cache.pop(eid, None)
    return True


def handle(body: Any) -> tuple[dict[str, Any], int]:
    """Handle POST /api/world/external requests."""
    if not isinstance(body, dict):
        return {"ok": False, "error": "Request body must be a JSON object"}, 400
    op = str(body.get("op") or "list").strip().lower()
    try:
        if op == "list":
            items = list_items()
            return {"ok": True, "items": items, "count": len(items)}, 200
        if op == "save":
            item = save_item(body)
            return {"ok": True, "item": item, "items": list_items()}, 200
        if op == "delete":
            removed = delete_item(str(body.get("id") or ""))
            return {"ok": True, "removed": removed, "items": list_items()}, 200
        if op == "health":
            eid = str(body.get("id") or "").strip().lower()
            force = bool(body.get("force"))
            if eid:
                items = _load_all()
                match = next((x for x in items if x.get("id") == eid), None)
                if match:
                    h = check_health(match["url"], match.get("health_path") or "/health", cache_key=eid, force=force)
                    return {"ok": True, "id": eid, "health": h}, 200
            h = check_health(str(body.get("url") or ""), str(body.get("health_path") or "/health"), cache_key=eid, force=force)
            return {"ok": True, "id": eid, "health": h}, 200
        return {"ok": False, "error": f"Unknown external operation '{op}'"}, 400
    except ExternalError as exc:
        return {"ok": False, "error": str(exc)}, 400
