"""Carmic's editor: a long export, sent to the server in ordered pieces (plan section 6.1, 2026-11-21).

The editor encodes an MP4 in the browser. A short one still goes through the workspace upload, as before. A long one
cannot be one request and must not have to fit the single-upload limit, so it comes here in pieces, the way Carmic
clips takes a long video (world_clips.py):

* POST /api/world/carmic/export {op: "new", session_id, project, name: "export.mp4", size}
      -> {id, chunk, max_bytes}
* POST /api/world/carmic/export/chunk?session_id=&id=&seq=&sha256=   raw bytes, in order
      -> {next, bytes, sha256}
* POST /api/world/carmic/export {op: "finish", session_id, id, pieces, digest}
      -> {path, filename, bytes, sha256, digest}
* POST /api/world/carmic/export {op: "cancel", session_id, id}
* POST /api/world/carmic/export {op: "limits"}

The file ends up where the short upload puts it: `carmic-projects/<project>/export.mp4` in the session's workspace
(`export-1.mp4`, `export-2.mp4`, ... when one is already there; nothing is overwritten).

Carmic's boundaries (components/carmic/README.md, SOURCE.md) hold here too:

* Signed in, and tied to one workspace session. Every call names the session; the session must be visible to the
  signed-in profile, and a piece or a finish for an upload another session started is refused.
* Containment, not sanitizing. The project name must match a fixed pattern or the call is refused (it is never
  cleaned up and used). The only file name taken is `export.mp4`. The destination is created under the workspace
  through the anchored open the upload route uses (no symlink followed, never an existing file).
* A checksum on every write. Each piece carries its SHA-256; a piece that does not match is refused and nothing is
  written. After a piece is written it is read back from disk and that hash is the answer. At the end the finished
  file is read back from the workspace, piece by piece, and must match what was sent before the call answers; the
  answer carries the SHA-256 of the whole file and the hash of the pieces' hashes, which the editor compares with
  its own.
* Limits: one piece is 8 MiB; one export is `ASSIMILIS_CARMIC_EXPORT_MAX_MB` (default 4096) at most; four exports
  may be on their way at once; one that stops arriving is removed after six hours; the disk must have room.

Nothing here renders, posts or publishes anything. The server-side render queue is a later slice.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

JOB = re.compile(r"^cexp-[a-f0-9]{16}$")
PROJECT = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}$")
SHA = re.compile(r"^[a-f0-9]{64}$")
NAME = "export.mp4"
MAX_CHUNK = 8 * 1024 * 1024
MAX_OPEN = 4
STALE = 6 * 3600
ROOM = 64 * 1024 * 1024          # kept free on the disk besides the export itself
BLOCK = 1024 * 1024

_lock = threading.RLock()


class ExportError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def max_bytes() -> int:
    try:
        return max(1, int(os.environ.get("ASSIMILIS_CARMIC_EXPORT_MAX_MB", 4096))) * 1024 * 1024
    except ValueError:
        return 4096 * 1024 * 1024


def limits() -> dict:
    return {"chunk": MAX_CHUNK, "max_bytes": max_bytes(), "open": MAX_OPEN}


# --- The pieces on their way (in the server's own state folder, never in the workspace) --------------------------

def _dir() -> Path:
    override = os.environ.get("ASSIMILIS_CARMIC_EXPORT_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-carmic-exports"


def _job_dir(jid: str) -> Path:
    if not JOB.match(jid or ""):
        raise ExportError("No such export", 404)
    return _dir() / jid


def _read(jid: str) -> dict:
    try:
        job = json.loads((_job_dir(jid) / "job.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise ExportError("No such export", 404)
    if not isinstance(job, dict) or job.get("id") != jid:
        raise ExportError("No such export", 404)
    return job


def _write(job: dict) -> None:
    path = _job_dir(job["id"]) / "job.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(job), encoding="utf-8")
    os.replace(tmp, path)


def _drop(jid: str) -> None:
    shutil.rmtree(_job_dir(jid), ignore_errors=True)


def _open_jobs() -> list:
    """The uploads on their way, after removing the ones that stopped arriving."""
    out, now = [], time.time()
    try:
        names = sorted(os.listdir(_dir()))
    except OSError:
        return out
    for name in names:
        if not JOB.match(name):
            continue
        try:
            job = _read(name)
        except ExportError:
            job = None
        if not job or now - float(job.get("touched") or 0) > STALE:
            _drop(name)
            continue
        out.append(job)
    return out


def _room(path: Path) -> int:
    try:
        return shutil.disk_usage(path).free
    except OSError:
        return 0


def _mine(jid: str, sid: str) -> dict:
    job = _read(jid)
    if not sid or job.get("session") != sid:
        raise ExportError("No such export", 404)   # another session's upload looks the same as none
    return job


def chain(hashes: list) -> str:
    """The hash of the pieces' hashes, in order: what both sides compare at the end."""
    return hashlib.sha256("".join(hashes).encode("ascii")).hexdigest()


def new(sid: str, body: dict) -> dict:
    project = body.get("project")
    if not isinstance(project, str) or not PROJECT.match(project):
        raise ExportError("Unsafe project name")
    if body.get("name") != NAME:
        raise ExportError("Only export.mp4 is taken here")
    size = body.get("size")
    if not isinstance(size, int) or isinstance(size, bool) or size <= 0:
        raise ExportError("The export's size is needed")
    if size > max_bytes():
        raise ExportError(f"That export is bigger than the limit here ({max_bytes() // (1024 * 1024)} MB)", 413)
    with _lock:
        if len(_open_jobs()) >= MAX_OPEN:
            raise ExportError(f"{MAX_OPEN} exports are already on their way to this server. Wait for one to finish.", 429)
        _dir().mkdir(parents=True, exist_ok=True)
        if _room(_dir()) < size + ROOM:
            raise ExportError("The server's disk has no room for this export", 507)
        jid = "cexp-" + uuid.uuid4().hex[:16]
        folder = _job_dir(jid)
        folder.mkdir(mode=0o700)
        (folder / "part").write_bytes(b"")
        _write({"id": jid, "session": sid, "project": project, "expected": size, "bytes": 0, "next": 0,
                "hashes": [], "created": time.time(), "touched": time.time()})
    return {"ok": True, "id": jid, **limits()}


def put_chunk(sid: str, jid: str, seq, sha, chunk: bytes) -> dict:
    """Add the next piece. Pieces come in order; a repeat of the last one (a retry) is answered, not added twice."""
    try:
        seq = int(seq)
    except (TypeError, ValueError):
        raise ExportError("Bad piece number")
    sha = str(sha or "").lower()
    if not SHA.match(sha):
        raise ExportError("Each piece needs its SHA-256")
    if len(chunk) > MAX_CHUNK:
        raise ExportError("That piece is too big", 413)
    if hashlib.sha256(chunk).hexdigest() != sha:
        raise ExportError("That piece did not arrive whole (its checksum differs). Nothing was written.")
    with _lock:
        job = _mine(jid, sid)
        if seq == job["next"] - 1 and job["hashes"] and job["hashes"][-1] == sha:
            return {"ok": True, "next": job["next"], "bytes": job["bytes"], "sha256": sha}
        if seq != job["next"]:
            raise ExportError(f"Piece {seq} came out of order (expected {job['next']})")
        left = job["expected"] - job["bytes"]
        # Every piece is full except the last, so the finished file can be read back in the same pieces.
        if left <= 0 or len(chunk) != min(MAX_CHUNK, left):
            raise ExportError("That piece is not the size this export needs next")
        part = _job_dir(jid) / "part"
        with open(part, "ab") as f:
            f.write(chunk)
            f.flush()
            os.fsync(f.fileno())
        with open(part, "rb") as f:                      # read the piece back from disk before saying it is here
            f.seek(job["bytes"])
            back = hashlib.sha256(f.read(len(chunk))).hexdigest()
        if back != sha or part.stat().st_size != job["bytes"] + len(chunk):
            _drop(jid)
            raise ExportError("The piece read back from the disk differs. The export was dropped; send it again.", 500)
        job["bytes"] += len(chunk)
        job["next"] += 1
        job["hashes"].append(sha)
        job["touched"] = time.time()
        _write(job)
        return {"ok": True, "next": job["next"], "bytes": job["bytes"], "sha256": back}


def cancel(sid: str, jid: str) -> dict:
    with _lock:
        _mine(jid, sid)
        _drop(jid)
    return {"ok": True}


def _free_name(workspace: Path, folder: Path) -> Path:
    from api.workspace import safe_resolve_ws
    stem, ext = NAME.rsplit(".", 1)
    for n in range(0, 1000):
        dest = safe_resolve_ws(folder, NAME if n == 0 else f"{stem}-{n}.{ext}")
        if not dest.resolve().is_relative_to(workspace.resolve()):
            raise ExportError("The export's place is outside the workspace", 403)
        if not dest.exists():
            return dest
    raise ExportError("Too many exports with the same name. Delete some first.")


def finish(workspace: Path, sid: str, body: dict) -> dict:
    """Move the finished upload into the project, read it back, and only then answer."""
    from api.workspace import (make_anchored_dir, open_anchored_create_fd, open_anchored_fd, safe_resolve_ws,
                               unlink_anchored)
    jid = str(body.get("id") or "")
    with _lock:
        job = _mine(jid, sid)
        if job["bytes"] != job["expected"]:
            raise ExportError(f"The export is not all here yet ({job['bytes']} of {job['expected']} bytes)")
        if body.get("pieces") != len(job["hashes"]):
            raise ExportError("The number of pieces differs from what was sent")
        want = chain(job["hashes"])
        if str(body.get("digest") or "").lower() != want:
            raise ExportError("The export's checksum differs from what was sent. Nothing was saved.")
        part = _job_dir(jid) / "part"
        with open(part, "rb") as f:
            head = f.read(12)
        if len(head) < 12 or head[4:8] != b"ftyp":
            _drop(jid)
            raise ExportError("That file is not an MP4. Nothing was saved.")
        try:
            folder = safe_resolve_ws(workspace, "carmic-projects/" + job["project"])
            if not folder.resolve().is_relative_to(workspace.resolve()):
                raise ValueError("outside")
            make_anchored_dir(workspace, folder)
        except (ValueError, OSError):
            raise ExportError("The project's folder is outside the workspace", 403)
        if _room(folder) < job["expected"] + ROOM:
            raise ExportError("The workspace's disk has no room for this export", 507)
        try:
            dest = _free_name(workspace, folder)
            fd = open_anchored_create_fd(workspace, dest.resolve())
        except FileExistsError:
            raise ExportError("An export with that name appeared meanwhile. Try again.", 409)
        except (ValueError, OSError):
            raise ExportError("The export's place is outside the workspace", 403)
        try:
            with os.fdopen(fd, "wb", closefd=True) as out, open(part, "rb") as src:
                shutil.copyfileobj(src, out, BLOCK)
                out.flush()
                os.fsync(out.fileno())
            # Read the saved file back from the workspace, in the pieces it came in.
            whole, hashes, size = hashlib.sha256(), [], 0
            with os.fdopen(open_anchored_fd(workspace, dest.resolve(), want_dir=False), "rb", closefd=True) as back:
                while True:
                    piece = back.read(MAX_CHUNK)
                    if not piece:
                        break
                    size += len(piece)
                    whole.update(piece)
                    hashes.append(hashlib.sha256(piece).hexdigest())
            if size != job["expected"] or hashes != job["hashes"]:
                raise ExportError("The saved export read back differently. It was removed; export again.", 500)
        except BaseException:
            try:
                unlink_anchored(workspace, dest.resolve())
            except (ValueError, OSError):
                pass
            raise
        _drop(jid)
        return {"ok": True, "path": dest.relative_to(workspace.resolve()).as_posix(), "filename": dest.name,
                "bytes": size, "sha256": whole.hexdigest(), "digest": chain(hashes), "pieces": len(hashes)}


# --- The routes' glue: the session, and through it the workspace ---------------------------------------------------

def _workspace(handler, sid: str):
    """The trusted workspace of a session the signed-in profile may use, exactly as the workspace upload finds it.

    Returns None after answering 404 itself.
    """
    from api.helpers import j
    from api.models import get_session
    from api.upload import _session_visible_to_active_profile
    from api.workspace import resolve_trusted_workspace
    try:
        session = get_session(sid, metadata_only=True)
    except KeyError:
        session = None
    if session is None or not _session_visible_to_active_profile(session):
        j(handler, {"error": "Session not found"}, status=404)
        return None
    try:
        return resolve_trusted_workspace(session.workspace, profile=getattr(session, "profile", None))
    except TypeError:
        return resolve_trusted_workspace(session.workspace)


def handle(handler, body: dict):
    """POST /api/world/carmic/export."""
    from api.helpers import j
    if not isinstance(body, dict):
        return j(handler, {"error": "Bad request"}, status=400)
    op = body.get("op")
    if op == "limits":
        return j(handler, {"ok": True, **limits()})
    sid = body.get("session_id")
    if not isinstance(sid, str) or not sid:
        return j(handler, {"error": "Missing session_id"}, status=400)
    try:
        workspace = _workspace(handler, sid)
        if workspace is None:
            return True
        if op == "new":
            return j(handler, new(sid, body))
        if op == "finish":
            return j(handler, finish(workspace, sid, body))
        if op == "cancel":
            return j(handler, cancel(sid, str(body.get("id") or "")))
        return j(handler, {"error": "Unknown export step"}, status=400)
    except ExportError as e:
        return j(handler, {"error": str(e)}, status=e.status)
    except ValueError as e:                                # an untrusted or missing workspace
        return j(handler, {"error": str(e)[:200] or "Workspace not available"}, status=403)


def handle_chunk(handler, query: dict):
    """POST /api/world/carmic/export/chunk: one piece, raw bytes."""
    from api.helpers import j
    try:
        n = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        n = -1
    if n < 0 or n > MAX_CHUNK:
        handler.close_connection = True
        return j(handler, {"error": "That piece is too big"}, status=413)
    raw = handler.rfile.read(n) if n > 0 else b""
    one = lambda k: (query.get(k) or [""])[0]
    sid = one("session_id")
    if not sid:
        return j(handler, {"error": "Missing session_id"}, status=400)
    try:
        if _workspace(handler, sid) is None:
            return True
        return j(handler, put_chunk(sid, one("id"), one("seq"), one("sha256"), raw))
    except ExportError as e:
        return j(handler, {"error": str(e)}, status=e.status)
    except ValueError as e:
        return j(handler, {"error": str(e)[:200] or "Workspace not available"}, status=403)
