"""Shared Memory via a Single Google Drive Folder (Assimilis V4).

Every Assimilis install (Desktop, VPS, laptop, peer node) connects to the same
Google Drive folder — zero custom sync daemon required.

Supports 3 backends automatically (in priority order):
  1. `local_folder` — A synced Google Drive folder on disk (Google Drive for Desktop on
     Mac/Windows or an rclone mount on VPS) — instant offline-capable read/write/media.
  2. `gws_cli` — The `gws` Google Workspace CLI when installed & authenticated.
  3. `drive_api` — Direct Google Drive REST API v3 using a saved OAuth access/refresh token.
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
_FOLDER_URL_RE = re.compile(r"/folders/([A-Za-z0-9_-]{10,})")
_FOLDER_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,120}$")


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_STATE", "").strip()
    if override:
        return Path(override)
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path("/tmp/assimilis-state")


def _config_path() -> Path:
    return _state_dir() / "gdrive_memory.json"


def _utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def parse_folder_id(raw: str) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    m = _FOLDER_URL_RE.search(s)
    if m:
        return m.group(1)
    if "id=" in s:
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(s).query)
        if qs.get("id"):
            return qs["id"][0].strip()
    if _FOLDER_ID_RE.match(s):
        return s
    return ""


def _load_cfg() -> dict[str, Any]:
    p = _config_path()
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {
        "enabled": False,
        "folder_id": "",
        "folder_url": "",
        "folder_name": "Assimilis Shared Memory",
        "local_mount_path": "",
        "node_name": os.uname().nodename if hasattr(os, "uname") else "assimilis-node",
        "auto_sync_facts": True,
        "last_sync_at": "",
        "last_error": "",
    }


def _save_cfg(cfg: dict[str, Any]) -> None:
    p = _config_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(f"{p.name}.tmp.{os.getpid()}.{uuid.uuid4().hex[:8]}")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2, ensure_ascii=False)
    tmp.replace(p)


def _detect_local_drive_dir(cfg: dict[str, Any]) -> Path | None:
    raw = str(cfg.get("local_mount_path") or "").strip()
    if raw:
        p = Path(os.path.expanduser(raw))
        if p.is_dir():
            return p
    return None


def _gws_available() -> str | None:
    return shutil.which("gws")


def _active_backend(cfg: dict[str, Any]) -> str:
    if _detect_local_drive_dir(cfg) is not None:
        return "local_folder"
    if cfg.get("folder_id") and _gws_available():
        return "gws_cli"
    if cfg.get("folder_id") and (Path.home() / ".hermes" / "gdrive_token.json").is_file():
        return "drive_api"
    return "unconfigured"


def _safe_filename(title: str, ext: str = ".md") -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", str(title or "note").strip()).strip("-.")[:80] or "note"
    if not slug.endswith(ext):
        slug += ext
    return slug


def _drive_api_token() -> str:
    p = Path.home() / ".hermes" / "gdrive_token.json"
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return str(data.get("access_token") or "").strip()
    except Exception:
        return ""


def _gws_run(args: list[str], *, stdin_text: str | None = None, timeout: int = 20) -> tuple[bool, Any, str]:
    gws = _gws_available()
    if not gws:
        return False, None, "gws CLI not installed"
    try:
        res = subprocess.run(
            [gws, *args],
            input=stdin_text,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if res.returncode != 0:
            return False, None, (res.stderr or res.stdout or f"gws exited {res.returncode}")[:240]
        out = (res.stdout or "").strip()
        try:
            return True, json.loads(out) if out else {}, ""
        except ValueError:
            return True, out, ""
    except Exception as exc:
        return False, None, str(exc)[:240]


def list_files(cfg: dict[str, Any] | None = None) -> tuple[list[dict[str, Any]], str]:
    c = cfg or _load_cfg()
    backend = _active_backend(c)
    if backend == "local_folder":
        root = _detect_local_drive_dir(c)
        assert root is not None
        files: list[dict[str, Any]] = []
        for p in sorted(root.rglob("*"), key=lambda x: x.stat().st_mtime if x.exists() else 0, reverse=True):
            if not p.is_file() or p.name.startswith("."):
                continue
            rel = str(p.relative_to(root))
            st = p.stat()
            files.append({
                "id": rel,
                "name": p.name,
                "path": rel,
                "size": st.st_size,
                "modified_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(st.st_mtime)),
                "backend": "local_folder",
            })
            if len(files) >= 120:
                break
        return files, ""

    if backend == "gws_cli":
        fid = str(c.get("folder_id") or "")
        params = json.dumps({
            "q": f"'{fid}' in parents and trashed = false",
            "fields": "files(id,name,mimeType,size,modifiedTime,webViewLink)",
            "pageSize": 50,
            "orderBy": "modifiedTime desc",
        })
        ok, data, err = _gws_run(["drive", "files", "list", "--params", params])
        if not ok:
            return [], err
        raw_files = data.get("files") if isinstance(data, dict) else []
        out = [
            {
                "id": str(f.get("id") or ""),
                "name": str(f.get("name") or ""),
                "mime": str(f.get("mimeType") or ""),
                "size": int(f.get("size") or 0),
                "modified_at": str(f.get("modifiedTime") or ""),
                "url": str(f.get("webViewLink") or ""),
                "backend": "gws_cli",
            }
            for f in (raw_files or [])
            if isinstance(f, dict)
        ]
        return out, ""

    if backend == "drive_api":
        tok = _drive_api_token()
        fid = str(c.get("folder_id") or "")
        qs = urllib.parse.urlencode({
            "q": f"'{fid}' in parents and trashed = false",
            "fields": "files(id,name,mimeType,size,modifiedTime,webViewLink)",
            "pageSize": 50,
            "orderBy": "modifiedTime desc",
        })
        req = urllib.request.Request(
            f"https://www.googleapis.com/drive/v3/files?{qs}",
            headers={"Authorization": f"Bearer {tok}", "Accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            out = [
                {
                    "id": str(f.get("id") or ""),
                    "name": str(f.get("name") or ""),
                    "mime": str(f.get("mimeType") or ""),
                    "size": int(f.get("size") or 0),
                    "modified_at": str(f.get("modifiedTime") or ""),
                    "url": str(f.get("webViewLink") or ""),
                    "backend": "drive_api",
                }
                for f in (data.get("files") or [])
            ]
            return out, ""
        except Exception as exc:
            return [], str(exc)[:240]

    return [], "Configure a Google Drive folder URL/ID or local Google Drive sync path."


def status() -> dict[str, Any]:
    with _LOCK:
        cfg = _load_cfg()
    backend = _active_backend(cfg)
    files, err = ([], "")
    if cfg.get("enabled") and backend != "unconfigured":
        files, err = list_files(cfg)
    is_connected = bool(cfg.get("enabled") and backend != "unconfigured" and not err)
    mount_path = str(cfg.get("local_mount_path") or "")
    return {
        "ok": True,
        "enabled": bool(cfg.get("enabled")),
        "connected": is_connected,
        "configured": is_connected,
        "backend": backend,
        "gws_installed": bool(_gws_available()),
        "folder_id": str(cfg.get("folder_id") or ""),
        "folder_url": str(cfg.get("folder_url") or (f"https://drive.google.com/drive/folders/{cfg['folder_id']}" if cfg.get("folder_id") else "")),
        "folder_name": str(cfg.get("folder_name") or "Assimilis Shared Memory"),
        "local_mount_path": mount_path,
        "folder_path": mount_path,
        "node_name": str(cfg.get("node_name") or "assimilis-node"),
        "auto_sync_facts": bool(cfg.get("auto_sync_facts", True)),
        "last_sync_at": str(cfg.get("last_sync_at") or ""),
        "last_error": err or str(cfg.get("last_error") or ""),
        "file_count": len(files),
        "files": files[:40],
    }


def configure(body: dict[str, Any] | None) -> tuple[dict[str, Any], int]:
    b = body if isinstance(body, dict) else {}
    with _LOCK:
        cfg = _load_cfg()
        if "folder" in b or "folder_id" in b or "folder_url" in b:
            raw_f = str(b.get("folder") or b.get("folder_url") or b.get("folder_id") or "").strip()
            fid = parse_folder_id(raw_f)
            if raw_f and not fid:
                return {"error": "Could not parse a Google Drive folder ID from that input"}, 400
            cfg["folder_id"] = fid
            cfg["folder_url"] = f"https://drive.google.com/drive/folders/{fid}" if fid else ""
        if "folder_name" in b:
            cfg["folder_name"] = str(b.get("folder_name") or "Assimilis Shared Memory").strip()[:80]
        if "local_mount_path" in b:
            raw_path = str(b.get("local_mount_path") or "").strip()
            if raw_path:
                expanded = Path(os.path.expanduser(raw_path))
                if b.get("create_dir"):
                    expanded.mkdir(parents=True, exist_ok=True)
                if not expanded.is_dir():
                    return {"error": f"Local Google Drive folder does not exist: {raw_path}"}, 400
                cfg["local_mount_path"] = str(expanded)
            else:
                cfg["local_mount_path"] = ""
        if "node_name" in b:
            cfg["node_name"] = str(b.get("node_name") or "assimilis-node").strip()[:60]
        if "auto_sync_facts" in b:
            cfg["auto_sync_facts"] = bool(b.get("auto_sync_facts"))
        if "enabled" in b:
            cfg["enabled"] = bool(b.get("enabled"))
        else:
            cfg["enabled"] = bool(cfg.get("folder_id") or cfg.get("local_mount_path"))
        cfg["last_error"] = ""
        _save_cfg(cfg)
    return status(), 200


def write_memory(
    title: str,
    content: str,
    *,
    category: str = "memory",
    tags: list[str] | None = None,
    author: str = "",
) -> tuple[dict[str, Any], int]:
    """Write a shared memory note to the connected Google Drive folder."""
    with _LOCK:
        cfg = _load_cfg()
    backend = _active_backend(cfg)
    if not cfg.get("enabled") or backend == "unconfigured":
        return {"error": "Google Drive Shared Memory is not configured yet"}, 400

    cat = re.sub(r"[^a-z0-9_-]", "", str(category or "memory").lower()) or "memory"
    fname = _safe_filename(title, ".md")
    node = str(cfg.get("node_name") or "assimilis")
    header = (
        f"---\n"
        f"title: {title}\n"
        f"category: {cat}\n"
        f"node: {node}\n"
        f"author: {author or node}\n"
        f"tags: {json.dumps(tags or [])}\n"
        f"updated_at: {_utc_now()}\n"
        f"---\n\n"
    )
    full_text = header + str(content or "")

    if backend == "local_folder":
        root = _detect_local_drive_dir(cfg)
        assert root is not None
        dest_dir = root / cat
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / fname
        dest.write_text(full_text, encoding="utf-8")
        with _LOCK:
            cfg["last_sync_at"] = _utc_now()
            _save_cfg(cfg)
        return {
            "ok": True,
            "backend": "local_folder",
            "file": {"id": str(dest.relative_to(root)), "name": fname, "path": str(dest)},
        }, 200

    if backend == "gws_cli":
        fid = str(cfg.get("folder_id") or "")
        tmp = _state_dir() / ".gdrive-upload-tmp" / fname
        tmp.parent.mkdir(parents=True, exist_ok=True)
        tmp.write_text(full_text, encoding="utf-8")
        try:
            meta_json = json.dumps({"name": f"{cat}-{fname}", "parents": [fid]})
            ok, data, err = _gws_run(["drive", "files", "create", "--json", meta_json, "--upload", str(tmp)])
            if not ok:
                return {"error": f"Google Drive upload failed: {err}"}, 502
            with _LOCK:
                cfg["last_sync_at"] = _utc_now()
                _save_cfg(cfg)
            return {"ok": True, "backend": "gws_cli", "file": data}, 200
        finally:
            tmp.unlink(missing_ok=True)

    return {"error": "Direct Drive API write requires local Drive folder or authenticated gws CLI"}, 501


def search_memory(query: str) -> tuple[dict[str, Any], int]:
    """Search across shared memory notes in the connected Google Drive folder."""
    q = str(query or "").strip().lower()
    with _LOCK:
        cfg = _load_cfg()
    backend = _active_backend(cfg)
    if not cfg.get("enabled") or backend == "unconfigured":
        return {"error": "Google Drive Shared Memory is not configured"}, 400

    hits: list[dict[str, Any]] = []
    if backend == "local_folder":
        root = _detect_local_drive_dir(cfg)
        assert root is not None
        for p in sorted(root.rglob("*"), key=lambda x: x.stat().st_mtime if x.exists() else 0, reverse=True):
            if not p.is_file() or p.suffix.lower() not in (".md", ".txt", ".json", ".jsonl"):
                continue
            try:
                txt = p.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            if not q or q in txt.lower() or q in p.name.lower():
                hits.append({
                    "id": str(p.relative_to(root)),
                    "name": p.name,
                    "snippet": txt[:400],
                })
                if len(hits) >= 30:
                    break
        return {"ok": True, "backend": "local_folder", "query": query, "hits": hits}, 200

    files, err = list_files(cfg)
    if err:
        return {"error": err}, 502
    for f in files:
        if not q or q in str(f.get("name") or "").lower():
            hits.append(f)
    return {"ok": True, "backend": backend, "query": query, "hits": hits[:30]}, 200


def read_memory(file_id: str = "", name: str = "") -> tuple[dict[str, Any], int]:
    """Read a shared memory note from the connected Google Drive folder."""
    raw_ref = str(file_id or name or "").strip()
    if not raw_ref:
        return {"error": "file id or name is required"}, 400
    with _LOCK:
        cfg = _load_cfg()
    backend = _active_backend(cfg)
    if not cfg.get("enabled") or backend == "unconfigured":
        return {"error": "Google Drive Shared Memory is not configured"}, 400

    max_bytes = 256 * 1024

    if backend == "local_folder":
        root = _detect_local_drive_dir(cfg)
        assert root is not None
        root_resolved = root.resolve()
        candidate: Path | None = None
        # Reject absolute paths or traversal segments explicitly
        clean_rel = raw_ref.replace("\\", "/").lstrip("/")
        direct = (root_resolved / clean_rel).resolve()
        try:
            direct.relative_to(root_resolved)
        except ValueError:
            return {"error": "Path escapes configured Google Drive folder"}, 400
        if direct.is_file():
            candidate = direct
        else:
            # Fallback: match by basename within the shared folder
            want = Path(clean_rel).name.lower()
            for p in root_resolved.rglob("*"):
                if p.is_file() and not p.name.startswith(".") and p.name.lower() == want:
                    candidate = p
                    break
        if candidate is None or not candidate.is_file():
            return {"error": f"Cloud file not found: {raw_ref}"}, 404
        try:
            raw_bytes = candidate.read_bytes()
            truncated = len(raw_bytes) > max_bytes
            text = raw_bytes[:max_bytes].decode("utf-8", errors="replace")
            st = candidate.stat()
            rel = str(candidate.relative_to(root_resolved))
            return {
                "ok": True,
                "backend": "local_folder",
                "id": rel,
                "name": candidate.name,
                "path": rel,
                "size": st.st_size,
                "truncated": truncated,
                "content": text,
                "text": text,
            }, 200
        except OSError as exc:
            return {"error": f"Failed reading cloud file: {exc}"}, 500

    # Resolve Drive file ID if a filename was passed instead of a Drive ID
    fid = raw_ref
    resolved_name = name or raw_ref
    if not _FOLDER_ID_RE.match(fid):
        files, err = list_files(cfg)
        if err:
            return {"error": err}, 502
        match = next(
            (f for f in files if str(f.get("id") or "") == raw_ref or str(f.get("name") or "").lower() == raw_ref.lower()),
            None,
        )
        if not match:
            return {"error": f"Cloud file not found: {raw_ref}"}, 404
        fid = str(match.get("id") or "")
        resolved_name = str(match.get("name") or resolved_name)

    if backend == "gws_cli":
        params = json.dumps({"fileId": fid, "alt": "media"})
        ok, data, err = _gws_run(["drive", "files", "get", "--params", params])
        if not ok:
            return {"error": f"Google Drive read failed: {err}"}, 502
        text = data if isinstance(data, str) else json.dumps(data, indent=2, ensure_ascii=False)
        text = text[:max_bytes]
        return {
            "ok": True,
            "backend": "gws_cli",
            "id": fid,
            "name": resolved_name,
            "path": resolved_name,
            "content": text,
            "text": text,
        }, 200

    if backend == "drive_api":
        tok = _drive_api_token()
        req = urllib.request.Request(
            f"https://www.googleapis.com/drive/v3/files/{urllib.parse.quote(fid, safe='')}?alt=media",
            headers={"Authorization": f"Bearer {tok}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw_bytes = resp.read(max_bytes + 1)
            truncated = len(raw_bytes) > max_bytes
            text = raw_bytes[:max_bytes].decode("utf-8", errors="replace")
            return {
                "ok": True,
                "backend": "drive_api",
                "id": fid,
                "name": resolved_name,
                "path": resolved_name,
                "truncated": truncated,
                "content": text,
                "text": text,
            }, 200
        except urllib.error.HTTPError as exc:
            return {"error": f"Google Drive HTTP {exc.code}"}, 404 if exc.code == 404 else 502
        except Exception as exc:
            return {"error": str(exc)[:240]}, 502

    return {"error": "Unsupported Google Drive backend"}, 400


def handle(body: dict[str, Any] | None) -> tuple[dict[str, Any], int]:
    b = body if isinstance(body, dict) else {}
    op = str(b.get("op") or "status").strip().lower()
    if op == "status":
        return status(), 200
    if op == "configure":
        return configure(b)
    if op == "list":
        files, err = list_files()
        return ({"ok": not err, "files": files, "error": err}, 200 if not err else 400)
    if op == "read":
        return read_memory(
            file_id=str(b.get("id") or ""),
            name=str(b.get("name") or b.get("path") or ""),
        )
    if op == "write":
        return write_memory(
            str(b.get("title") or f"note-{int(time.time())}"),
            str(b.get("content") or ""),
            category=str(b.get("category") or "memory"),
            tags=b.get("tags") if isinstance(b.get("tags"), list) else None,
            author=str(b.get("author") or ""),
        )
    if op == "search":
        return search_memory(str(b.get("query") or ""))
    return {"error": f"Unknown gdrive memory op: {op!r}"}, 400
