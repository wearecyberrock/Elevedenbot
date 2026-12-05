"""Assimilis Memory's notes vault and the agents' Coordination board (owner, 2026-11-21).

"The vault and notes don't take us to the actual memory files... make it actually have functions."

The vault is the Obsidian vault the agent already recalls from (controlplane/notes_recall.py): the same folder, so a
note written here is a note the agent can use, and a note written in Obsidian (synced to the server) shows up here.

Which folder, in order:
  1. ASSIMILIS_NOTES_VAULT, the variable notes recall reads;
  2. on the owner's own server: ~/workspace/assimilis-memory (notes recall's default), then
     /var/lib/assimilis-memory/vault (assimilis-memory/PLAN.md, step 1), if either exists;
  3. otherwise a vault in this server's state folder. On the owner's server it starts as a copy of the repo's
     assimilis-memory/ seed (the system notes, the class notes, the Obsidian settings). On a client's own workspace
     server (role_scopes.managed()) it starts empty: the owner's notes never reach a client.

Only Markdown notes are written; files and folders starting with "." (Obsidian's settings, .trash) are never listed
or written. Deleting moves a note to .trash/, as Obsidian does. Clear credentials are refused (world_memory's rule):
notes are recalled into the agent's context, so keys belong in the secrets vault.

Coordination is Angel's board (components/angel), the coding agents' shared tasks and memory. Assimilis reads and
changes it through Angel's own code (angel_bridge.js -> lib.view / lib.apply), so Angel's rules apply. It is the
owner's: a client's workspace server has no Coordination.
"""

from __future__ import annotations

import json
import mimetypes
import os
import posixpath
import re
import shutil
import subprocess
import threading
import time
import urllib.parse
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SEED = REPO / "assimilis-memory"
ANGEL_BRIDGE = Path(__file__).resolve().parent / "angel_bridge.js"
VAULT_NAME = "assimilis-memory"
MAX_NOTE = 2_000_000            # bytes in one note
MAX_FILE = 15_000_000           # bytes in one attachment served to the page
MAX_FILES = 5000                # entries in the tree
MAX_HITS = 100
NOTE_EXT = (".md",)
_LOCK = threading.RLock()          # write() reads the newer copy while it holds the lock


class VaultError(ValueError):
    """A request the vault refuses; the message is safe to show."""


def _managed() -> bool:
    from api import role_scopes
    return role_scopes.managed()


def _state_dir() -> Path:
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def root() -> tuple[Path, str]:
    """(the vault folder, where it came from). Makes the state-folder vault the first time."""
    env = os.environ.get("ASSIMILIS_NOTES_VAULT", "").strip()
    if env:
        p = Path(env)
        p.mkdir(parents=True, exist_ok=True)
        return p, "env"
    if not _managed():
        for p, src in ((Path.home() / "workspace" / VAULT_NAME, "workspace"),
                       (Path("/var/lib/assimilis-memory/vault"), "live")):
            if p.is_dir():
                return p, src
    p = _state_dir() / VAULT_NAME
    with _LOCK:
        if not p.exists():
            if _managed() or not SEED.is_dir():
                p.mkdir(parents=True)
                (p / "Welcome.md").write_text("# Your notes\n\nWrite notes here. Your agent can recall them.\n",
                                              encoding="utf-8")
            else:
                shutil.copytree(SEED, p, symlinks=False, ignore=shutil.ignore_patterns(".git", ".trash"))
    return p, ("workspace-own" if _managed() else "seeded")


def _rel(path) -> str:
    """A note path from the vault root, checked: no absolute paths, no .., no hidden parts, forward slashes."""
    if not isinstance(path, str):
        raise VaultError("A note path is needed")
    p = path.strip().replace("\\", "/")
    if p.startswith("/"):
        raise VaultError("That path is not allowed")
    p = p.strip("/")
    parts = p.split("/")
    if not p or len(p) > 400 or any(not x or x in (".", "..") or x.startswith(".") for x in parts):
        raise VaultError("That path is not allowed")
    if any(c in p for c in "\0:*?\"<>|"):
        raise VaultError("That path has characters a note name can't have")
    return p


def _resolve(base: Path, rel: str) -> Path:
    full = (base / rel)
    real_base = os.path.realpath(base)
    real = os.path.realpath(full)
    if real != real_base and not real.startswith(real_base + os.sep):
        raise VaultError("That path is outside the vault")
    return full


def _note(rel: str) -> str:
    rel = _rel(rel)
    if not rel.lower().endswith(NOTE_EXT):
        rel += ".md"
    return rel


def _looks_like_credential(text: str) -> bool:
    from api import world_memory
    return world_memory.looks_like_credential(text)


def info() -> dict:
    base, src = root()
    notes = sum(1 for _ in _walk(base, notes_only=True))
    return {"path": str(base), "source": src, "name": base.name, "notes": notes,
            "obsidian": not _managed(), "angel": not _managed()}


def _walk(base: Path, notes_only=False):
    for dirpath, dirnames, filenames in os.walk(base, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for f in sorted(filenames):
            if f.startswith("."):
                continue
            if notes_only and not f.lower().endswith(NOTE_EXT):
                continue
            p = Path(dirpath) / f
            if p.is_symlink():
                continue
            yield p


def tree() -> dict:
    base, _ = root()
    files = []
    for p in _walk(base):
        st = p.stat()
        files.append({"path": p.relative_to(base).as_posix(), "size": st.st_size, "mtime": st.st_mtime,
                      "note": p.name.lower().endswith(NOTE_EXT)})
        if len(files) >= MAX_FILES:
            break
    return {"files": files, "truncated": len(files) >= MAX_FILES}


_LINK_RE = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")


def _link_targets(text: str) -> set[str]:
    return {m.group(1).strip().lower() for m in _LINK_RE.finditer(text or "")}


def backlinks(rel: str) -> list[str]:
    """Notes that link to this one with [[name]] or [[folder/name]]."""
    base, _ = root()
    stem = Path(rel).with_suffix("").as_posix().lower()
    name = Path(rel).stem.lower()
    out = []
    for p in _walk(base, notes_only=True):
        r = p.relative_to(base).as_posix()
        if r == rel:
            continue
        try:
            text = p.read_text(encoding="utf-8", errors="replace")[:MAX_NOTE]
        except OSError:
            continue
        targets = _link_targets(text)
        if name in targets or stem in targets:
            out.append(r)
        if len(out) >= 200:
            break
    return out


def read(path) -> dict:
    base, _ = root()
    rel = _note(path)
    full = _resolve(base, rel)
    if not full.is_file():
        raise FileNotFoundError(rel)
    st = full.stat()
    if st.st_size > MAX_NOTE:
        raise VaultError("That note is too large to open here")
    return {"path": rel, "content": full.read_text(encoding="utf-8", errors="replace"), "mtime": st.st_mtime,
            "backlinks": backlinks(rel)}


def write(path, content, base_mtime=None, create=False) -> dict:
    base, _ = root()
    rel = _note(path)
    if not isinstance(content, str):
        raise VaultError("The note's text is needed")
    if len(content.encode("utf-8")) > MAX_NOTE:
        raise VaultError("That note is too large")
    if _looks_like_credential(content):
        raise VaultError("That looks like a password or key. Keep those in the secrets vault, not in notes "
                         "(your agent reads notes).")
    full = _resolve(base, rel)
    with _LOCK:
        if full.exists():
            if create:
                raise FileExistsError(rel)
            if full.is_symlink() or not full.is_file():
                raise VaultError("That path is not a note")
            if base_mtime is not None and abs(full.stat().st_mtime - float(base_mtime)) > 0.001:
                # Someone (Obsidian through sync, another tab, the agent) changed it since it was opened.
                raise _Conflict(read(rel))
        full.parent.mkdir(parents=True, exist_ok=True)
        tmp = full.with_name("." + full.name + ".tmp")
        tmp.write_text(content, encoding="utf-8")
        os.replace(tmp, full)
    return {"path": rel, "mtime": full.stat().st_mtime}


class _Conflict(Exception):
    def __init__(self, current: dict):
        super().__init__("changed")
        self.current = current


def delete(path) -> dict:
    """Move a note to .trash/ (Obsidian's own trash folder), never gone at once."""
    base, _ = root()
    rel = _note(path)
    full = _resolve(base, rel)
    if not full.is_file() or full.is_symlink():
        raise FileNotFoundError(rel)
    trash = base / ".trash"
    trash.mkdir(exist_ok=True)
    dest = trash / (time.strftime("%Y%m%d-%H%M%S-") + full.name)
    with _LOCK:
        os.replace(full, dest)
    return {"trashed": rel}


def rename(path, to) -> dict:
    base, _ = root()
    src, dst = _note(path), _note(to)
    a, b = _resolve(base, src), _resolve(base, dst)
    if not a.is_file() or a.is_symlink():
        raise FileNotFoundError(src)
    if b.exists():
        raise FileExistsError(dst)
    with _LOCK:
        b.parent.mkdir(parents=True, exist_ok=True)
        os.replace(a, b)
    return {"path": dst, "mtime": b.stat().st_mtime}


def search(q, limit=MAX_HITS) -> dict:
    base, _ = root()
    q = str(q or "").strip().lower()
    if not q:
        return {"hits": []}
    words = [w for w in re.split(r"\s+", q) if w]
    hits = []
    for p in _walk(base, notes_only=True):
        rel = p.relative_to(base).as_posix()
        try:
            text = p.read_text(encoding="utf-8", errors="replace")[:MAX_NOTE]
        except OSError:
            continue
        low = text.lower()
        in_name = all(w in rel.lower() for w in words)
        if not in_name and not all(w in low for w in words):
            continue
        lines = []
        for i, line in enumerate(text.splitlines(), 1):
            if any(w in line.lower() for w in words):
                lines.append({"line": i, "text": line.strip()[:240]})
                if len(lines) >= 3:
                    break
        score = (2 if in_name else 0) + sum(low.count(w) for w in words)
        hits.append({"path": rel, "lines": lines, "score": score})
    hits.sort(key=lambda h: (-h["score"], h["path"]))
    return {"hits": hits[:max(1, min(int(limit or MAX_HITS), MAX_HITS))]}


MEDIA_TYPES = {
    "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp",
    "avif": "image/avif", "bmp": "image/bmp", "svg": "image/svg+xml",
    "mp4": "video/mp4", "webm": "video/webm", "mov": "video/quicktime", "m4v": "video/mp4", "ogv": "video/ogg",
    "mp3": "audio/mpeg", "m4a": "audio/mp4", "wav": "audio/wav", "ogg": "audio/ogg", "oga": "audio/ogg",
    "opus": "audio/ogg", "flac": "audio/flac", "aac": "audio/aac", "pdf": "application/pdf",
}
MAX_ATTACH = 45 * 1024 * 1024    # one pasted or dropped file (the site's nginx takes 50 MB per request)
MAX_SERVE = 200 * 1024 * 1024    # a file in the vault served to the page (video plays in ranges)


def file_path(path) -> tuple[Path, str, int]:
    """An attachment (a picture, video or sound in a note) for the page: (path, type, size)."""
    base, _ = root()
    rel = _rel(path)
    full = _resolve(base, rel)
    if not full.is_file() or full.is_symlink():
        raise FileNotFoundError(rel)
    size = full.stat().st_size
    if size > MAX_SERVE:
        raise VaultError("That file is too large")
    ext = full.suffix.lower().lstrip(".")
    ctype = MEDIA_TYPES.get(ext) or mimetypes.guess_type(full.name)[0] or "application/octet-stream"
    if ctype == "image/svg+xml" or not (ctype.split("/")[0] in ("image", "video", "audio")
                                         or ctype in ("application/pdf", "text/plain", "text/markdown")):
        ctype = "application/octet-stream"          # an SVG can carry script: it downloads, never renders here
    return full, ctype, size


def file_bytes(path) -> tuple[bytes, str]:
    full, ctype, size = file_path(path)
    if size > MAX_FILE:
        raise VaultError("That file is too large")
    return full.read_bytes(), ctype


def _attachment_folder(base: Path) -> str:
    """Where Obsidian puts pasted files in this vault (.obsidian/app.json), so both find them."""
    try:
        cfg = json.loads((base / ".obsidian" / "app.json").read_text(encoding="utf-8-sig"))
        folder = str(cfg.get("attachmentFolderPath") or "").strip().strip("/")
        if folder and not folder.startswith(".") and _rel(folder):
            return folder
    except (OSError, ValueError, VaultError):
        pass
    return "attachments"


def attach(name, data: bytes) -> dict:
    """Keep a pasted or dropped picture, video or sound in the vault's attachment folder, named as Obsidian names
    pasted files ("Pasted image 20261121153000.png"), and say where it is."""
    if not isinstance(data, (bytes, bytearray)) or not data:
        raise VaultError("The file is empty")
    if len(data) > MAX_ATTACH:
        raise VaultError("That file is over 45 MB")
    ext = Path(str(name or "")).suffix.lower().lstrip(".")
    kind = MEDIA_TYPES.get(ext, "").split("/")[0]
    if kind not in ("image", "video", "audio") or ext == "svg":
        raise VaultError("Only pictures, videos and sounds can go into a note")
    base, _ = root()
    folder = _attachment_folder(base)
    word = {"image": "image", "video": "video", "audio": "audio"}[kind]
    stamp = time.strftime("%Y%m%d%H%M%S")
    with _LOCK:
        (base / folder).mkdir(parents=True, exist_ok=True)
        for n in range(1000):
            rel = f"{folder}/Pasted {word} {stamp}{'-' + str(n) if n else ''}.{ext}"
            full = _resolve(base, rel)
            if not full.exists():
                break
        tmp = full.with_name("." + full.name + ".tmp")
        tmp.write_bytes(bytes(data))
        os.replace(tmp, full)
    return {"path": rel, "kind": kind, "type": MEDIA_TYPES[ext], "size": len(data)}


# ---- Coordination: Angel's board, through Angel's own code -------------------------------------------------------
ANGEL_OPS = ("view", "goal", "add", "remember", "approve", "reject")


def angel(op, args=None) -> dict:
    if _managed():
        raise VaultError("Coordination is the owner's agents' board; it isn't on this workspace.")
    if op not in ANGEL_OPS:
        raise VaultError("Unknown Coordination action")
    node = shutil.which("node")
    if not node:
        raise VaultError("Coordination needs Node.js on this server")
    payload = json.dumps({"op": op, "args": args if isinstance(args, dict) else {}})
    try:
        r = subprocess.run([node, str(ANGEL_BRIDGE), payload], capture_output=True, text=True, timeout=20)
    except subprocess.TimeoutExpired:
        raise VaultError("Angel did not answer in time")
    try:
        out = json.loads(r.stdout or "{}")
    except ValueError:
        raise VaultError("Angel's answer could not be read")
    if not out.get("ok"):
        raise VaultError(str(out.get("error") or "Angel refused that")[:300])
    return out


# ---- Unified Memory URI Router, Obsidian Init & Emergency Dump ---------------------------------------------------

def _normalize_relative_path(raw: str, base_dir: str = "") -> str:
    """Safely normalize relative paths (including ./ and ../) without allowing vault escape."""
    cleaned = urllib.parse.unquote(str(raw or "")).strip().replace("\\", "/")
    if not cleaned:
        raise VaultError("A note path is needed")
    if cleaned.startswith("/") or "://" in cleaned:
        raise VaultError("That path is not allowed")
    joined = posixpath.join(base_dir.strip("/"), cleaned) if base_dir else cleaned
    norm = posixpath.normpath(joined)
    if norm in (".", "..") or norm.startswith("../") or norm.startswith("/"):
        raise VaultError("That path is outside the vault")
    return _rel(norm)


def init_obsidian() -> dict:
    """Ensure the vault has a valid .obsidian/ directory so Obsidian Desktop opens it cleanly."""
    base, src = root()
    obs_dir = base / ".obsidian"
    created = False
    with _LOCK:
        if not obs_dir.is_dir():
            obs_dir.mkdir(parents=True, exist_ok=True)
            created = True
        app_json = obs_dir / "app.json"
        if not app_json.is_file():
            app_json.write_text(
                json.dumps({"attachmentFolderPath": "attachments", "useMarkdownLinks": False}, indent=2),
                encoding="utf-8",
            )
            created = True
    return {
        "ok": True,
        "vault": base.name,
        "root": str(base),
        "source": src,
        "obsidian": True,
        "created": created,
    }


def resolve_uri(uri: str, *, base_path: str = "") -> dict:
    """Unified URI router for Assimilis Memory:
      - assimilis://memory/local/<vault-path>
      - assimilis://memory/cloud/<drive-id-or-name>
      - obsidian://open?vault=<vault>&file=<file>
      - relative/plain vault paths (including ./ and ../)
    """
    raw = str(uri or "").strip()
    if not raw:
        raise VaultError("A memory URI or path is required")
    base, src = root()
    vault_name = base.name

    if raw.startswith("assimilis://"):
        parsed = urllib.parse.urlparse(raw)
        host = (parsed.netloc or "").lower()
        seg = [s for s in (parsed.path or "").split("/") if s]
        if host == "memory":
            tier = (seg[0].lower() if seg else "local")
            rest = "/".join(seg[1:])
        else:
            tier = host or "local"
            rest = "/".join(seg)
        rest = urllib.parse.unquote(rest)
        if tier == "cloud":
            if not rest:
                return {
                    "ok": True,
                    "tier": "cloud",
                    "uri": "assimilis://memory/cloud/",
                    "id": "",
                    "path": "",
                    "exists": True,
                    "tab": "cloud",
                }
            return {
                "ok": True,
                "tier": "cloud",
                "uri": f"assimilis://memory/cloud/{urllib.parse.quote(rest, safe='/')}",
                "id": rest,
                "path": rest,
                "exists": True,
                "tab": "cloud",
            }
        # Default: local vault
        if not rest:
            return {
                "ok": True,
                "tier": "local",
                "uri": "assimilis://memory/local/",
                "path": "",
                "vault": vault_name,
                "source": src,
                "exists": True,
                "tab": "notes",
                "obsidian_url": f"obsidian://open?vault={urllib.parse.quote(vault_name)}",
            }
        rel = _note(_normalize_relative_path(rest))
        full = _resolve(base, rel)
        return {
            "ok": True,
            "tier": "local",
            "uri": f"assimilis://memory/local/{urllib.parse.quote(rel, safe='/')}",
            "path": rel,
            "vault": vault_name,
            "source": src,
            "exists": full.is_file(),
            "tab": "notes",
            "obsidian_url": (
                f"obsidian://open?vault={urllib.parse.quote(vault_name)}"
                f"&file={urllib.parse.quote(re.sub(r'\\.md$', '', rel, flags=re.I), safe='/')}"
            ),
        }

    if raw.startswith("obsidian://"):
        parsed = urllib.parse.urlparse(raw)
        qs = urllib.parse.parse_qs(parsed.query)
        file_arg = (qs.get("file") or [""])[0]
        if not file_arg:
            return {
                "ok": True,
                "tier": "local",
                "uri": "assimilis://memory/local/",
                "path": "",
                "vault": vault_name,
                "exists": True,
                "tab": "notes",
                "obsidian_url": f"obsidian://open?vault={urllib.parse.quote(vault_name)}",
            }
        rel = _note(_normalize_relative_path(file_arg))
        full = _resolve(base, rel)
        return {
            "ok": True,
            "tier": "local",
            "uri": f"assimilis://memory/local/{urllib.parse.quote(rel, safe='/')}",
            "path": rel,
            "vault": vault_name,
            "source": src,
            "exists": full.is_file(),
            "tab": "notes",
            "obsidian_url": (
                f"obsidian://open?vault={urllib.parse.quote(vault_name)}"
                f"&file={urllib.parse.quote(re.sub(r'\\.md$', '', rel, flags=re.I), safe='/')}"
            ),
        }

    # Plain or relative note path
    base_dir = posixpath.dirname(str(base_path or "").replace("\\", "/")) if base_path else ""
    rel = _note(_normalize_relative_path(raw, base_dir=base_dir))
    full = _resolve(base, rel)
    return {
        "ok": True,
        "tier": "local",
        "uri": f"assimilis://memory/local/{urllib.parse.quote(rel, safe='/')}",
        "path": rel,
        "vault": vault_name,
        "source": src,
        "exists": full.is_file(),
        "tab": "notes",
        "obsidian_url": (
            f"obsidian://open?vault={urllib.parse.quote(vault_name)}"
            f"&file={urllib.parse.quote(re.sub(r'\\.md$', '', rel, flags=re.I), safe='/')}"
        ),
    }


def health() -> dict:
    """Return health telemetry for the Local Memory Tower, Obsidian Desktop, Direct Vault MCP, and Cloud Spire."""
    base, src = root()
    vault_info = info()
    mcp_script = REPO / "server" / "mcp" / "assimilis_hub_mcp.py"
    obs_bin = shutil.which("obsidian") or ""
    cloud = {"configured": False, "backend": "unconfigured", "file_count": 0}
    try:
        from api import gdrive_memory
        st = gdrive_memory.status()
        is_conn = bool(st.get("connected") or st.get("configured"))
        cloud = {
            "configured": is_conn,
            "connected": is_conn,
            "backend": str(st.get("backend") or "unconfigured"),
            "folder_path": str(st.get("folder_path") or st.get("local_mount_path") or ""),
            "folder_name": str(st.get("folder_name") or ""),
            "file_count": int(st.get("file_count") or 0),
        }
    except Exception:
        pass
    return {
        "ok": True,
        "vault": vault_info,
        "root": str(base),
        "source": src,
        "obsidian_desktop_installed": bool(obs_bin),
        "obsidian_binary": obs_bin,
        "vault_mcp_ready": mcp_script.is_file(),
        "vault_mcp_script": str(mcp_script),
        "obsidian_url": f"obsidian://open?vault={urllib.parse.quote(base.name)}",
        "cloud": cloud,
    }


def emergency_dump(snapshot: dict | None = None, *, note_path: str = "EMERGENCY_DUMP.md") -> dict:
    """Write a safe Markdown snapshot of active runs/sub-agents into EMERGENCY_DUMP.md in the vault."""
    snap = snapshot if isinstance(snapshot, dict) else {}
    ts = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime())
    reason = str(snap.get("reason") or "Manual Emergency Kill Switch triggered from Holographic Command Office")
    manager = str(snap.get("manager") or "hermes")
    cancelled = snap.get("cancelled_runs") if isinstance(snap.get("cancelled_runs"), list) else []
    killed_pids = snap.get("killed_pids") if isinstance(snap.get("killed_pids"), list) else []
    active_steps = snap.get("active_steps") if isinstance(snap.get("active_steps"), list) else []

    lines = [
        "# Assimilis Emergency Freeze & State Dump",
        "",
        f"- **Timestamp:** {ts}",
        f"- **Manager Core:** `{manager}`",
        f"- **Reason:** {reason}",
        f"- **Runs Frozen / Cancelled:** {len(cancelled)}",
        f"- **Subprocess PIDs Signaled (SIGINT):** {len(killed_pids)}",
        "",
        "## Frozen Runs",
    ]
    if cancelled:
        for r in cancelled[:30]:
            rid = str((r or {}).get("id") or "unknown")
            prompt = str((r or {}).get("prompt") or "").replace("\n", " ")[:180]
            lines.append(f"- `{rid}` — {prompt}")
    else:
        lines.append("- None active at time of trigger.")

    lines.extend(["", "## Agent Workstations Snapshot"])
    if active_steps:
        for st in active_steps[:40]:
            ag = str((st or {}).get("agent") or "agent")
            status = str((st or {}).get("status") or "idle")
            task = str((st or {}).get("task") or "").replace("\n", " ")[:160]
            lines.append(f"- **{ag}** (`{status}`): {task}")
    else:
        lines.append("- All pods idle.")

    content = "\n".join(lines) + "\n"
    res = write(note_path, content)
    uri_info = resolve_uri(f"assimilis://memory/local/{res['path']}")
    return {
        "ok": True,
        "path": res["path"],
        "mtime": res["mtime"],
        "uri": uri_info.get("uri"),
        "obsidian_url": uri_info.get("obsidian_url"),
    }


def handle(body: dict) -> tuple[dict, int]:
    """One entry point for POST /api/world/vault: {"op", ...} -> (payload, status)."""
    if not isinstance(body, dict):
        return {"error": "Invalid JSON body"}, 400
    op = body.get("op")
    try:
        if op == "info":
            return info(), 200
        if op == "health":
            return health(), 200
        if op == "init_obsidian":
            return init_obsidian(), 200
        if op == "resolve_uri":
            return resolve_uri(body.get("uri") or body.get("path") or "", base_path=str(body.get("base_path") or "")), 200
        if op == "emergency_dump":
            return emergency_dump(body.get("snapshot"), note_path=str(body.get("path") or "EMERGENCY_DUMP.md")), 200
        if op == "tree":
            return tree(), 200
        if op == "read":
            return read(body.get("path")), 200
        if op in ("write", "create"):
            return write(body.get("path"), body.get("content"), body.get("base_mtime"), create=op == "create"), 200
        if op == "delete":
            return delete(body.get("path")), 200
        if op == "rename":
            return rename(body.get("path"), body.get("to")), 200
        if op == "search":
            return search(body.get("q"), body.get("limit", MAX_HITS)), 200
        if op == "angel":
            return angel(body.get("action"), body.get("args")), 200
        if op == "sync_appflowy":
            if _managed():
                raise VaultError("AppFlowy sync is available only on the owner's server.")
            from api import appflowy_vault_sync
            try:
                return appflowy_vault_sync.sync_to_vault(token=body.get("token")), 200
            except Exception as exc:
                return {"ok": False, "error": str(exc)[:300]}, 502
    except _Conflict as c:
        return {"error": "This note changed since you opened it (Obsidian or another window). Your text is kept; "
                         "the newer copy is shown so you can merge.", "current": c.current}, 409
    except FileNotFoundError:
        return {"error": "No such note"}, 404
    except FileExistsError:
        return {"error": "A note with that name already exists"}, 409
    except VaultError as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown operation; use info, health, init_obsidian, resolve_uri, emergency_dump, tree, read, write, create, delete, rename, search, angel or sync_appflowy"}, 400
