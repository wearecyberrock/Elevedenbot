"""Bot HQ teams, one per instance (DAOP2 step 2, owner 2026-11-20).

Every Bot HQ is its own instance: the navbar tab has one ("tab") and every Bot HQ object on a canvas has its own,
keyed by the object's id. A team is its bots, rooms, chats, tasks and library. The server copy is the one source of
truth; the open views of the same instance only tell each other "it changed" and read it back from here, so two views
never overwrite each other with stale copies, and one instance never reads or writes another.

State: <STATE_DIR>/world_bothq/<instance id>.json
Ops (POST /api/world/bothq):
  {op: "get", id}              -> {id, team | null, rev}
  {op: "put", id, team, rev?}  -> {id, rev}     rev given and older than the stored one: 409, with the stored team
  {op: "forget", id}           -> {id, forgotten}
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from pathlib import Path

ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
MAX_BYTES = 4 * 1024 * 1024           # a team with long chats; anything larger is refused, not truncated
_LOCK = threading.Lock()


def _dir() -> Path:
    from api.config import STATE_DIR
    d = Path(STATE_DIR) / "world_bothq"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _path(instance_id: str) -> Path:
    return _dir() / f"{instance_id}.json"


def _read(instance_id: str) -> dict | None:
    p = _path(instance_id)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and isinstance(data.get("team"), dict) else None


def _write(instance_id: str, record: dict) -> None:
    p = _path(instance_id)
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, p)


def handle(body: dict) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Expected a JSON object"}, 400
    op = str(body.get("op") or "")
    instance_id = str(body.get("id") or "")
    if not ID_RE.fullmatch(instance_id):
        return {"error": "A Bot HQ instance id is letters, digits, - and _ (up to 80)"}, 400

    if op == "get":
        with _LOCK:
            rec = _read(instance_id)
        return {"id": instance_id, "team": rec["team"] if rec else None, "rev": rec["rev"] if rec else 0}, 200

    if op == "put":
        team = body.get("team")
        if not isinstance(team, dict):
            return {"error": "team must be an object"}, 400
        raw = json.dumps(team, ensure_ascii=False)
        if len(raw.encode("utf-8")) > MAX_BYTES:
            return {"error": "This team is too large to save (over 4 MB). Clear old chats or tasks."}, 413
        base = body.get("rev")
        with _LOCK:
            rec = _read(instance_id)
            cur = rec["rev"] if rec else 0
            if isinstance(base, int) and base < cur:
                # Another view saved after this one last read: it reads the newer team instead of overwriting it.
                return {"id": instance_id, "rev": cur, "team": rec["team"], "error": "stale"}, 409
            rev = cur + 1
            _write(instance_id, {"rev": rev, "saved_at": time.time(), "team": team})
        return {"id": instance_id, "rev": rev}, 200

    if op == "forget":
        with _LOCK:
            try:
                _path(instance_id).unlink()
                forgotten = True
            except FileNotFoundError:
                forgotten = False
        return {"id": instance_id, "forgotten": forgotten}, 200

    return {"error": "op is get, put or forget"}, 400
