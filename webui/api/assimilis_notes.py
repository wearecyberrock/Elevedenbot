"""Assimilis Notes: the account's assimilis-memory/ vault for devices that keep a copy and work offline.

Devices list the vault, fetch files and upload what they wrote while offline. A save names the version it
was written against (base_sha256); when the server copy changed meanwhile, the upload is kept next to it as
"<note> (<device> copy).md" instead of overwriting. Nothing here deletes or renames. Dot folders (.obsidian,
.smart-env) belong to Obsidian and are never listed or written. Plain Markdown, Obsidian-compatible.
"""
from __future__ import annotations

import hashlib
import mimetypes
import os
import re
import tempfile
import threading
from pathlib import Path

ROOT_NAME = "assimilis-memory"
ATTACHMENTS = "attachments"
MAX_FILES = 5000
MAX_NOTE_CHARS = 2_000_000
MAX_FILE_BYTES = 50 * 1024 * 1024
_CONFLICT = re.compile(r"(\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]+)|( \([^()/]{1,40} copy(?: \d+)?\))\.md$")
_UNSAFE = re.compile(r'[\\/\x00-\x1f<>:"|?*]+')
_lock = threading.Lock()
_hash_cache: dict[tuple, str] = {}


def root(workspace: Path) -> Path:
    r = Path(workspace) / ROOT_NAME
    if r.is_symlink():
        raise ValueError("The notes folder must not be a link")
    r.mkdir(parents=True, exist_ok=True)
    return r


def account_key(identity: str, workspace: Path) -> str:
    """Devices keep one store per account: the signed-in identity plus the vault it maps to."""
    return hashlib.sha256(f"{identity}\0{Path(workspace).resolve()}".encode()).hexdigest()[:20]


def clean_rel(path: object) -> str:
    """A vault-relative path with no traversal, no hidden parts and no control characters."""
    if not isinstance(path, str) or not path or len(path) > 500:
        raise ValueError("A note path is required")
    parts = path.replace("\\", "/").split("/")
    if any(not p or p in (".", "..") or p.startswith(".") or re.search(r"[\x00-\x1f]", p) for p in parts):
        raise ValueError("That path is not allowed")
    return "/".join(parts)


def _target(r: Path, rel: str) -> Path:
    t = (r / rel).resolve()
    t.relative_to(r.resolve())  # raises ValueError on a symlink escape
    return t


def sha256_file(p: Path) -> str:
    st = p.stat()
    key = (str(p), st.st_size, st.st_mtime_ns)
    if key not in _hash_cache:
        h = hashlib.sha256()
        with open(p, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        if len(_hash_cache) > 20000:
            _hash_cache.clear()
        _hash_cache[key] = h.hexdigest()
    return _hash_cache[key]


def index(workspace: Path) -> dict:
    r = root(workspace)
    files = []
    for dirpath, dirnames, filenames in os.walk(r, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith(".") and not os.path.islink(os.path.join(dirpath, d)))
        for name in sorted(filenames):
            p = Path(dirpath) / name
            if name.startswith(".") or p.is_symlink() or not p.is_file():
                continue
            if len(files) >= MAX_FILES:
                return dict(files=files, truncated=True)
            st = p.stat()
            rel = p.relative_to(r).as_posix()
            files.append(dict(path=rel, size=st.st_size, mtime=int(st.st_mtime), sha256=sha256_file(p),
                              kind="note" if name.lower().endswith(".md") else "file",
                              conflict=bool(_CONFLICT.search(name))))
    return dict(files=files, truncated=False)


def read(workspace: Path, rel: str) -> tuple[bytes, str, str]:
    r = root(workspace)
    t = _target(r, clean_rel(rel))
    if not t.is_file():
        raise FileNotFoundError(rel)
    if t.stat().st_size > MAX_FILE_BYTES:
        raise ValueError("That file is too large to send")
    data = t.read_bytes()
    mime = "text/markdown; charset=utf-8" if t.suffix.lower() == ".md" else (mimetypes.guess_type(t.name)[0] or "application/octet-stream")
    return data, mime, hashlib.sha256(data).hexdigest()


def _write_atomic(t: Path, data: bytes) -> None:
    t.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=t.parent, prefix=".assimilis-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, t)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _free_name(r: Path, rel: str, label: str) -> str:
    stem, dot, ext = rel.rpartition(".")
    if not dot:
        stem, ext = rel, ""
    suffix = "." + ext if ext else ""
    for n in range(1, 1000):
        cand = f"{stem} ({label}{'' if n == 1 else ' ' + str(n)}){suffix}" if label else (rel if n == 1 else f"{stem} {n}{suffix}")
        if not _target(r, cand).exists():
            return cand
    raise ValueError("Too many copies of that file")


def save(workspace: Path, rel: object, content: object, base_sha256: object = None, device: object = "") -> dict:
    rel = clean_rel(rel)
    if not rel.lower().endswith(".md"):
        raise ValueError("Only Markdown notes (.md) are saved here")
    if not isinstance(content, str) or len(content) > MAX_NOTE_CHARS:
        raise ValueError("A note must be text of at most 2,000,000 characters")
    if base_sha256 is not None and not (isinstance(base_sha256, str) and re.fullmatch(r"[0-9a-f]{64}", base_sha256)):
        raise ValueError("base_sha256 must be a SHA-256 or null")
    label = (_UNSAFE.sub(" ", device if isinstance(device, str) else "").strip()[:30] or "device") + " copy"
    data = content.encode("utf-8")
    new_sha = hashlib.sha256(data).hexdigest()
    r = root(workspace)
    with _lock:
        t = _target(r, rel)
        if t.exists() and not t.is_file():
            raise ValueError("That path is a folder")
        current = sha256_file(t) if t.exists() else None
        if current is None or current == base_sha256 or current == new_sha:
            if current != new_sha:
                _write_atomic(t, data)
            return dict(ok=True, path=rel, sha256=new_sha, conflict=False)
        copy = _free_name(r, rel, label)
        _write_atomic(_target(r, copy), data)
        return dict(ok=True, path=copy, sha256=new_sha, conflict=True, conflict_with=rel, server_sha256=current)


def attach(workspace: Path, name: object, data: bytes) -> dict:
    if not isinstance(name, str):
        raise ValueError("A file name is required")
    base = _UNSAFE.sub(" ", os.path.basename(name.replace("\\", "/"))).strip().lstrip(".")
    base = re.sub(r"\s+", " ", base)[-120:].strip() or "file"
    if len(data) > MAX_FILE_BYTES:
        raise ValueError("That file is too large (50 MB at most)")
    r = root(workspace)
    with _lock:
        rel = _free_name(r, f"{ATTACHMENTS}/{base}", "")
        _write_atomic(_target(r, rel), data)
    return dict(ok=True, path=rel, name=rel.rsplit("/", 1)[-1], size=len(data), sha256=hashlib.sha256(data).hexdigest())
