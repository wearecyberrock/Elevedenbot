"""Assimilis 3 — Hot-Load Addons, Custom Canvas Objects & 3D Holograms Engine.

Allows the owner or ANY Assimilis agent (Hermes, Antigravity, Codex, Claude Code, etc.) to drop
new 3D holograms, custom canvas objects, or UI plugins into `data/addons/<id>/` (or built-in
`server/addons/<id>/`) and have them hot-load immediately in the Desktop App with zero rebuilds.

Addon structure:
  <addons_root>/<id>/
    addon.json   -> {"id", "name", "kind": "hologram"|"object"|"plugin", "description", "entry": "client.js", "css": "style.css"}
    client.js    -> Browser script (receives window.AssimilisAddons helper API)
    style.css    -> Optional stylesheet
"""
from __future__ import annotations

import json
import os
import re
import shutil
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_LOCK = threading.RLock()
_REPO_ROOT = Path(__file__).resolve().parents[2]
_BUILTIN_DIR = _REPO_ROOT / "server" / "addons"
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,60}$")


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _user_addons_dir() -> Path:
    d = _REPO_ROOT / "data" / "addons"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _state_file() -> Path:
    from api import agent_delegation
    p = agent_delegation._state_dir() / "addons_state.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _load_disabled() -> set[str]:
    try:
        data = json.loads(_state_file().read_text(encoding="utf-8"))
        return set(data.get("disabled") or [])
    except (OSError, ValueError):
        return set()


def _save_disabled(disabled: set[str]) -> None:
    p = _state_file()
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"disabled": sorted(disabled), "updated_at": _utc_now()}, indent=2), encoding="utf-8")
    os.replace(tmp, p)


def _scan_dir(root: Path, scope: str, disabled: set[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not root.is_dir():
        return out
    for d in sorted(root.iterdir()):
        if not d.is_dir():
            continue
        mf = d / "addon.json"
        if not mf.is_file():
            continue
        try:
            meta = json.loads(mf.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(meta, dict):
            continue
        aid = str(meta.get("id") or d.name).strip().lower()
        if not _ID_RE.fullmatch(aid):
            continue
        entry = str(meta.get("entry") or "client.js").strip().lstrip("/")
        css = str(meta.get("css") or "").strip().lstrip("/")
        spec_file = str(meta.get("spec") or "spec.json").strip().lstrip("/")
        has_entry = bool(entry) and (d / entry).is_file()
        has_css = bool(css) and (d / css).is_file()
        spec_obj = None
        if spec_file and (d / spec_file).is_file():
            try:
                spec_obj = json.loads((d / spec_file).read_text(encoding="utf-8"))
            except (OSError, ValueError):
                spec_obj = None
        out.append({
            "id": aid,
            "name": str(meta.get("name") or aid),
            "kind": str(meta.get("kind") or "plugin"),  # hologram | object | plugin
            "version": str(meta.get("version") or "1.0.0"),
            "description": str(meta.get("description") or ""),
            "icon": str(meta.get("icon") or "✨"),
            "scope": scope,
            "path": str(d),
            "enabled": aid not in disabled,
            "entry_url": f"/api/addons/asset/{aid}/{entry}" if has_entry else "",
            "css_url": f"/api/addons/asset/{aid}/{css}" if has_css else "",
            **({"spec": spec_obj} if isinstance(spec_obj, dict) else {}),
        })
    return out


def list_addons() -> dict[str, Any]:
    with _LOCK:
        disabled = _load_disabled()
        by_id: dict[str, dict[str, Any]] = {}
        for item in _scan_dir(_BUILTIN_DIR, "builtin", disabled):
            by_id[item["id"]] = item
        # User/agent-created addons in data/addons/ override built-ins of the same id
        for item in _scan_dir(_user_addons_dir(), "user", disabled):
            by_id[item["id"]] = item
    return {
        "ok": True,
        "addons": list(by_id.values()),
        "user_dir": str(_user_addons_dir()),
        "builtin_dir": str(_BUILTIN_DIR),
    }


def _find_addon_dir(aid: str) -> Path | None:
    clean = str(aid or "").strip().lower()
    if not _ID_RE.fullmatch(clean):
        return None
    for root in (_user_addons_dir(), _BUILTIN_DIR):
        d = root / clean
        if d.is_dir() and (d / "addon.json").is_file():
            return d
    return None


def read_asset(aid: str, rel_path: str) -> tuple[bytes | None, str]:
    d = _find_addon_dir(aid)
    if not d:
        return None, ""
    clean_rel = str(rel_path or "").strip().replace("\\", "/").lstrip("/")
    if not clean_rel or ".." in Path(clean_rel).parts:
        return None, ""
    fp = (d / clean_rel).resolve()
    try:
        fp.relative_to(d.resolve())
    except ValueError:
        return None, ""
    if not fp.is_file():
        return None, ""
    ext = fp.suffix.lower()
    ctype = {
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".html": "text/html; charset=utf-8",
    }.get(ext, "application/octet-stream")
    return fp.read_bytes(), ctype


def create_addon(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Create or update a live hot-load addon / hologram / canvas object in data/addons/<id>/."""
    raw_id = str(body.get("id") or body.get("name") or "").strip().lower()
    aid = re.sub(r"[^a-z0-9_-]+", "-", raw_id).strip("-")[:50]
    if not aid or not _ID_RE.fullmatch(aid):
        return {"ok": False, "error": "Valid addon id or name is required"}, 400
    name = str(body.get("name") or aid).strip()[:80]
    kind = str(body.get("kind") or "plugin").strip().lower()
    if kind not in ("hologram", "object", "plugin"):
        kind = "plugin"
    desc = str(body.get("description") or "").strip()[:300]
    icon = str(body.get("icon") or ("🔮" if kind == "hologram" else "🧩"))[:8]
    js_code = str(body.get("js") or body.get("client_js") or "").strip()
    css_code = str(body.get("css") or body.get("style_css") or "").strip()
    spec_obj = body.get("spec") if isinstance(body.get("spec"), dict) else None

    target = _user_addons_dir() / aid
    target.mkdir(parents=True, exist_ok=True)
    meta = {
        "id": aid,
        "name": name,
        "kind": kind,
        "icon": icon,
        "version": str(body.get("version") or "1.0.0"),
        "description": desc,
        "entry": "client.js" if js_code else "",
        "css": "style.css" if css_code else "",
        "spec": "spec.json" if spec_obj else "",
        "updated_at": _utc_now(),
    }
    (target / "addon.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    if spec_obj is not None:
        (target / "spec.json").write_text(json.dumps(spec_obj, indent=2), encoding="utf-8")
    if js_code:
        (target / "client.js").write_text(js_code, encoding="utf-8")
    if css_code:
        (target / "style.css").write_text(css_code, encoding="utf-8")

    with _LOCK:
        disabled = _load_disabled()
        if aid in disabled:
            disabled.discard(aid)
            _save_disabled(disabled)
    return {"ok": True, "addon_id": aid, **list_addons()}, 200


def toggle_addon(aid: str, enabled: bool | None = None) -> tuple[dict[str, Any], int]:
    if not _find_addon_dir(aid):
        return {"ok": False, "error": f"Addon '{aid}' not found"}, 404
    with _LOCK:
        disabled = _load_disabled()
        if enabled is None:
            if aid in disabled:
                disabled.discard(aid)
            else:
                disabled.add(aid)
        elif enabled:
            disabled.discard(aid)
        else:
            disabled.add(aid)
        _save_disabled(disabled)
    return {"ok": True, "addon_id": aid, "enabled": aid not in disabled, **list_addons()}, 200


def delete_addon(aid: str) -> tuple[dict[str, Any], int]:
    clean = str(aid or "").strip().lower()
    if not _ID_RE.fullmatch(clean):
        return {"ok": False, "error": "Invalid addon id"}, 400
    target = (_user_addons_dir() / clean).resolve()
    try:
        target.relative_to(_user_addons_dir().resolve())
    except ValueError:
        return {"ok": False, "error": "Cannot delete outside user addons folder"}, 403
    if not target.is_dir():
        return {"ok": False, "error": "Only user-created addons in data/addons/ can be deleted (built-ins can be toggled off)"}, 404
    shutil.rmtree(target, ignore_errors=True)
    return {"ok": True, "deleted": clean, **list_addons()}, 200
