"""Assimilis World canvases on the server (owner, 2026-11-14).

Until now a canvas lived only in the browser that drew it (localStorage and IndexedDB), so a system built in the
World could not follow its owner to another device, and the agent elsewhere (WhatsApp, scheduled tasks, Roamies)
could not see it. Each save now also goes here, and a newer server copy is loaded when the World opens.

<STATE_DIR>/world_canvases/<canvas id>.json   {"id", "name", "saved_at", "data": "<the canvas JSON>"}
<STATE_DIR>/world_canvases/_object_types.json  the library of object types made by the AI or by people

Last save wins (by the browser's save time). Ids are checked; a canvas is at most 8 MB.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import time
from pathlib import Path

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
MAX_CANVAS = 8 * 1024 * 1024
MAX_TYPES = 2 * 1024 * 1024
_LOCK = threading.Lock()


def _root() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_CANVAS_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_canvases"


def _write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _read(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def handle(body: dict) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    root = _root()
    if op == "list":
        items = []
        if root.is_dir():
            for p in sorted(root.glob("*.json")):
                if p.name.startswith("_"):
                    continue
                d = _read(p) or {}
                items.append({"id": d.get("id") or p.stem, "name": str(d.get("name") or "")[:120], "saved_at": d.get("saved_at") or 0,
                              "objects": d.get("objects") or 0})
        return {"canvases": items}, 200
    if op in ("get", "put", "delete"):
        cid = str(body.get("id") or "")
        if not ID_RE.fullmatch(cid):
            return {"error": "Bad canvas id"}, 400
        path = root / f"{cid}.json"
        if op == "get":
            d = _read(path)
            return ({"id": cid, "saved_at": d.get("saved_at") or 0, "name": d.get("name") or "", "data": d.get("data")} if d else {"id": cid, "data": None}), 200
        if op == "delete":
            with _LOCK:
                try:
                    path.unlink()
                except FileNotFoundError:
                    pass
            return {"deleted": True}, 200
        data = body.get("data")
        if not isinstance(data, str) or len(data.encode("utf-8")) > MAX_CANVAS:
            return {"error": "A canvas is a JSON text of at most 8 MB"}, 400
        try:
            parsed = json.loads(data)
        except ValueError:
            return {"error": "The canvas is not valid JSON"}, 400
        if not isinstance(parsed, dict) or not isinstance(parsed.get("objects"), list):
            return {"error": "Not a canvas"}, 400
        saved_at = body.get("saved_at")
        saved_at = int(saved_at) if isinstance(saved_at, (int, float)) and saved_at > 0 else int(time.time() * 1000)
        with _LOCK:
            old = _read(path) or {}
            if (old.get("saved_at") or 0) > saved_at:
                return {"stored": False, "reason": "The server has a newer copy", "saved_at": old.get("saved_at")}, 409
            _write(path, {"id": cid, "name": str(body.get("name") or parsed.get("worldName") or "")[:120], "saved_at": saved_at,
                          "objects": len(parsed["objects"]), "data": data})
        return {"stored": True, "saved_at": saved_at}, 200
    if op == "types_get":
        d = _read(root / "_object_types.json") or {}
        return {"types": d.get("types") or []}, 200
    if op == "types_put":
        types = body.get("types")
        if not isinstance(types, list) or len(json.dumps(types)) > MAX_TYPES:
            return {"error": "Send the object-type library as a list (at most 2 MB)"}, 400
        clean = [t for t in types if isinstance(t, dict) and isinstance(t.get("id"), str) and t["id"].startswith("ot-")][:200]
        with _LOCK:
            _write(root / "_object_types.json", {"types": clean, "saved_at": int(time.time() * 1000)})
        return {"stored": len(clean)}, 200
    return {"error": "Unknown op"}, 400
