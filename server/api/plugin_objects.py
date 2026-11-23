"""Plugin objects (DAOP phase 5): software Assimilis runs as World objects, each with a health check.

The catalog is static/assimilis-plugins.json; the World reads the same file. Each plugin is its own program, and
Assimilis talks to it only over HTTP: it is never imported or loaded here. The owner says where each plugin runs, and
that is saved in <STATE_DIR>/assimilis-plugins.json. A health check asks that address, and only that address, for its
health page, then reports up or down with the time it took. It never passes on what the plugin sent back.

A plugin that speaks the Assimilis plugin protocol (the catalog's "protocol") can also be run from the canvas: the
World sends its input, and the plugin's answer goes out of the object's port.

Who may use each plugin is decided on the server by the business service (controlplane/business.py, GET
business/plugins). This server is behind the owner's own sign-in.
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

CATALOG_FILE = Path(__file__).resolve().parents[1] / "static" / "assimilis-plugins.json"
SETTINGS_FILE = "assimilis-plugins.json"
ID_RE = re.compile(r"^[a-z][a-z0-9-]{1,39}$")
HEALTH_TIMEOUT_S = 3.0
RUN_TIMEOUT_S = 30.0
HEALTH_CACHE_S = 15.0
MAX_HEALTH_READ = 2048
MAX_RUN_READ = 64 * 1024
MAX_INPUT = 20_000
MAX_URL = 300

_lock = threading.Lock()
_catalog_cache: dict = {"mtime": None, "data": None}
_health_cache: dict[str, dict] = {}


class PluginError(ValueError):
    """A request this module refuses; the message is for the owner."""


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_PLUGINS_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def catalog() -> dict:
    """The catalog, read again whenever the file changes."""
    mtime = CATALOG_FILE.stat().st_mtime
    with _lock:
        if _catalog_cache["mtime"] != mtime:
            _catalog_cache["data"] = json.loads(CATALOG_FILE.read_text(encoding="utf-8"))
            _catalog_cache["mtime"] = mtime
        return _catalog_cache["data"]


def entry(pid) -> dict:
    if not isinstance(pid, str) or not ID_RE.match(pid):
        raise PluginError("Unknown plugin")
    for p in catalog()["plugins"]:
        if p["id"] == pid:
            return p
    raise PluginError("Unknown plugin")


def _settings() -> dict:
    try:
        data = json.loads((_state_dir() / SETTINGS_FILE).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_settings(data: dict) -> None:
    d = _state_dir()
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / (SETTINGS_FILE + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(d / SETTINGS_FILE)


def clean_url(url) -> str:
    """An http(s) address with a host and nothing hidden in it, or "" to go back to the default."""
    if url is None or (isinstance(url, str) and not url.strip()):
        return ""
    if not isinstance(url, str) or len(url) > MAX_URL:
        raise PluginError(f"The address must be text of at most {MAX_URL} characters")
    url = url.strip()
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise PluginError("The address starts with http:// or https:// and has a host, such as http://localhost:8080")
    if parts.username or parts.password:
        raise PluginError("Leave the user name and password out of the address; the plugin asks for its own sign-in")
    if parts.query or parts.fragment:
        raise PluginError("The address is just where the plugin runs, without ? or #")
    if any(c.isspace() or ord(c) < 32 for c in url):
        raise PluginError("The address has spaces or hidden characters")
    try:
        parts.port                                   # a bad port number raises here
    except ValueError:
        raise PluginError("The port in the address is not a number from 1 to 65535") from None
    return url.rstrip("/")


def address(p: dict) -> str:
    """Where the plugin runs: the owner's address, else the catalog's default, else ""."""
    saved = (_settings().get(p["id"]) or {}).get("url")
    return saved or p["connect"].get("url", "")


def _join(base: str, path: str) -> str:
    return base + (path if path.startswith("/") else "/" + path)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is an answer: the plugin is up. Assimilis never follows it to another address."""

    def redirect_request(self, *args, **kwargs):
        return None


def _opener():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def _why_down(exc, url) -> str:
    host = urllib.parse.urlsplit(url).netloc
    reason = getattr(exc, "reason", exc)
    if isinstance(reason, TimeoutError) or "timed out" in str(reason):
        return f"No answer from {host} within {HEALTH_TIMEOUT_S:g} seconds"
    if isinstance(reason, ConnectionRefusedError) or "refused" in str(reason).lower():
        return f"Nothing is running at {host}"
    return f"Could not reach {host}"


def health(pid, force=False, now=None) -> dict:
    """Is the plugin answering? {id, state: ok|down|off, code, ms, at, why}. Cached for a few seconds."""
    p = entry(pid)
    now = time.time() if now is None else now
    cached = _health_cache.get(pid)
    if cached and not force and now - cached["at"] < HEALTH_CACHE_S:
        return dict(cached)
    out = {"id": pid, "state": "off", "code": 0, "ms": 0, "at": now, "why": ""}
    conn = p["connect"]
    base = address(p)
    if conn.get("protocol") == "none" or not conn.get("health"):
        out["why"] = conn.get("hint") or "There is nothing to check"
    elif not base:
        out["why"] = "Not set up yet: say where it runs"
    else:
        url = _join(base, conn["health"])
        start = time.monotonic()
        try:
            with _opener().open(urllib.request.Request(url, headers={"User-Agent": "Assimilis-health"}), timeout=HEALTH_TIMEOUT_S) as r:
                r.read(MAX_HEALTH_READ)              # read a little and drop it: only the answer's code matters
                out["code"] = r.status
        except urllib.error.HTTPError as e:
            out["code"] = e.code
        except (urllib.error.URLError, OSError, ValueError) as e:
            out["state"], out["why"] = "down", _why_down(e, url)
        out["ms"] = round((time.monotonic() - start) * 1000)
        if out["code"]:
            out["state"] = "ok" if out["code"] < 500 else "down"
            out["why"] = "Answering" if out["code"] < 500 else f"It answered with an error ({out['code']})"
    _health_cache[pid] = dict(out)
    return out


def run(pid, port, text) -> dict:
    """Send the object's input to a plugin that speaks the Assimilis protocol; returns {output}."""
    p = entry(pid)
    if p["connect"].get("protocol") != "assimilis":
        raise PluginError(f"{p['name']} does not take input from the canvas yet")
    base = address(p)
    if not base:
        raise PluginError("Not set up yet: say where it runs")
    if not isinstance(text, str) or len(text) > MAX_INPUT:
        raise PluginError(f"The input is text of at most {MAX_INPUT} characters")
    port = port if isinstance(port, str) and re.match(r"^[a-z][a-z0-9_]{0,23}$", port) else "in"
    req = urllib.request.Request(_join(base, catalog()["protocol"]["run"]), method="POST",
                                 data=json.dumps({"port": port, "input": text}).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "User-Agent": "Assimilis-plugin"})
    try:
        with _opener().open(req, timeout=RUN_TIMEOUT_S) as r:
            raw = r.read(MAX_RUN_READ + 1)
    except urllib.error.HTTPError as e:
        raise PluginError(f"{p['name']} answered with an error ({e.code})") from None
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise PluginError(_why_down(e, base)) from None
    if len(raw) > MAX_RUN_READ:
        raise PluginError(f"{p['name']} sent more than {MAX_RUN_READ // 1024} KB back")
    try:
        data = json.loads(raw.decode("utf-8"))
    except ValueError:
        raise PluginError(f"{p['name']} did not answer in the plugin protocol (JSON with an output)") from None
    output = data.get("output") if isinstance(data, dict) else None
    if not isinstance(output, str):
        raise PluginError(f"{p['name']} did not answer in the plugin protocol (JSON with an output)")
    return {"id": pid, "output": output}


def set_url(pid, url) -> dict:
    p = entry(pid)
    clean = clean_url(url)
    with _lock:
        data = _settings()
        if clean:
            data[pid] = dict(data.get(pid) or {}, url=clean)
        else:
            data.pop(pid, None)
        _save_settings(data)
    _health_cache.pop(pid, None)
    return {"id": pid, "url": clean or p["connect"].get("url", ""), "set_by_owner": bool(clean)}


def listing() -> dict:
    saved = _settings()
    cat = catalog()
    return {"checked": cat.get("checked"), "plugins": [
        {"id": p["id"], "url": address(p), "set_by_owner": bool((saved.get(p["id"]) or {}).get("url")),
         "health": _health_cache.get(p["id"])} for p in cat["plugins"]]}


def handle(body) -> tuple[dict, int]:
    """POST /api/world/plugins: {op: list | set | health | run, ...}."""
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    try:
        if op == "list":
            return listing(), 200
        if op == "set":
            return set_url(body.get("id"), body.get("url")), 200
        if op == "health":
            return health(body.get("id"), force=bool(body.get("force"))), 200
        if op == "run":
            return run(body.get("id"), body.get("port"), body.get("input", "")), 200
    except PluginError as e:
        return {"error": str(e)}, 400
    return {"error": "Unknown op"}, 400
