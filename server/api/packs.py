"""Packs: folders of skills and process notes (ICM workspaces) that ship with Assimilis and any agent can follow.

A pack lives in ``server/packs/<id>/`` with a ``pack.json`` and an ``AGENTS.md`` entry file. It is plain files, so it
also works outside Assimilis (Claude Code, Codex, Gemini CLI). The first one is Agentsar's client delivery workspace.

On first use a pack is installed into this machine's own state folder (``<state>/packs/<id>/``): the records it makes
(client folders) and the owner's settings stay on this machine, like everything else in Assimilis. A newer Assimilis
adds the pack's new files to the installed copy but never overwrites a file that is already there, so the owner's
edits (rates in ``setup/settings.md``, improved instructions) survive updates.

New record: for a pack with ``new_record`` (client delivery: a new client), this makes the record's folder with the
pack's own tool, then puts a card on the Delegation Hub Board that works in that folder. One run takes the record
through its next stage and stops at that stage's check; the owner runs the card again after the check passes.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

PACKS_DIR = Path(__file__).resolve().parents[1] / "packs"
_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
# What a pack copy never brings: other machines' records, caches.
_SKIP_DIRS = {"__pycache__", ".git"}


def _state_root() -> Path:
    from api import agent_delegation
    return agent_delegation._state_dir() / "packs"


def _manifest(pack_dir: Path) -> dict[str, Any] | None:
    try:
        data = json.loads((pack_dir / "pack.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("id") != pack_dir.name or not _ID.fullmatch(pack_dir.name):
        return None
    if not (pack_dir / str(data.get("entry") or "AGENTS.md")).is_file():
        return None
    return data


def available() -> list[dict[str, Any]]:
    if not PACKS_DIR.is_dir():
        return []
    out = []
    for d in sorted(PACKS_DIR.iterdir()):
        m = _manifest(d) if d.is_dir() else None
        if m:
            out.append(m)
    return out


def get(pack_id: str) -> dict[str, Any] | None:
    pack_id = str(pack_id or "")
    if not _ID.fullmatch(pack_id):
        return None
    return _manifest(PACKS_DIR / pack_id)


def installed_dir(pack_id: str) -> Path:
    return _state_root() / pack_id


def install(pack_id: str) -> Path:
    """Copy the pack's files that this machine does not have yet. Never overwrites, never deletes."""
    m = get(pack_id)
    if not m:
        raise KeyError(pack_id)
    src = PACKS_DIR / pack_id
    dest = installed_dir(pack_id)
    record_folder = str((m.get("new_record") or {}).get("folder") or "")
    for path in sorted(src.rglob("*")):
        rel = path.relative_to(src)
        if any(part in _SKIP_DIRS for part in rel.parts) or path.is_symlink():
            continue
        # Records come from this machine only: of the record folder, ship only its own CONTEXT.md.
        if record_folder and rel.parts[0] == record_folder and rel.as_posix() != f"{record_folder}/CONTEXT.md":
            continue
        target = dest / rel
        if path.is_dir():
            target.mkdir(parents=True, exist_ok=True)
        elif not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
    return dest


def _records(pack_id: str, m: dict[str, Any]) -> list[dict[str, Any]]:
    folder = str((m.get("new_record") or {}).get("folder") or "")
    root = installed_dir(pack_id) / folder
    if not folder or not root.is_dir():
        return []
    out = []
    for d in sorted(root.iterdir()):
        ctx = d / "CONTEXT.md"
        if not d.is_dir() or not ctx.is_file():
            continue
        head = ctx.read_text(encoding="utf-8", errors="replace").split("\n---", 1)[0]
        field = lambda k: (re.search(rf'^{k}:\s*"?([^"\n]*)"?\s*$', head, re.M) or [None, ""])[1]
        out.append({"slug": d.name, "name": field("name") or d.name, "status": field("status") or "",
                    "started": field("started"), "path": str(d)})
    return out


def listing() -> dict[str, Any]:
    packs = []
    for m in available():
        pid = m["id"]
        where = installed_dir(pid)
        packs.append({**m, "installed": (where / str(m.get("entry") or "AGENTS.md")).is_file(), "path": str(where),
                      "records": _records(pid, m)})
    return {"ok": True, "packs": packs}


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)[:60].strip("-")


def _card_title(m: dict[str, Any], name: str, about: str, client_dir: Path, pack_dir: Path) -> str:
    label = str((m.get("new_record") or {}).get("label") or "record")
    lines = [
        f"{m.get('name') or m['id']}: {label} {name}" + (f" ({about})" if about else "") + ".",
        f"Your folder is this {label}'s folder in the {m['id']} pack ({client_dir}).",
        f"Read the pack's {m.get('entry') or 'AGENTS.md'} and CONTEXT.md ({pack_dir}), then this folder's CONTEXT.md:"
        " its status line says which stage is next.",
        "Do that one stage only, following its CONTEXT.md and the pack's _shared/ rules, and put what you make in that"
        " stage's output/ folder. Stop at the stage's check.",
        "End by saying what the owner must do or get from the client for the check to pass. Do not set the status to"
        " the next stage yourself unless the check is a script that passed.",
    ]
    return "\n".join(lines)


def new_record(pack_id: str, name: str, *, about: str = "", agent: str = "auto") -> tuple[dict[str, Any], int]:
    m = get(pack_id)
    if not m or not m.get("new_record"):
        return {"ok": False, "error": "No such pack"}, 404
    name = " ".join(str(name or "").split())[:120]
    about = " ".join(str(about or "").split())[:300]
    label = str(m["new_record"].get("label") or "record")
    if not name or any(c in name for c in '"\\'):
        return {"ok": False, "error": f"Give the {label}'s name (no double quotes or backslashes)"}, 400
    slug = slugify(name)
    if not slug:
        return {"ok": False, "error": f"The {label}'s name needs some letters or numbers"}, 400
    pack_dir = install(pack_id)
    folder = str(m["new_record"].get("folder") or "")
    client_dir = pack_dir / folder / slug
    if client_dir.exists():
        return {"ok": False, "error": f"There is already a {label} called {slug}"}, 409
    tool = pack_dir / str(m["new_record"].get("tool") or "")
    try:
        r = subprocess.run([sys.executable, "-I", str(tool), slug, name], cwd=pack_dir, capture_output=True,
                           text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"ok": False, "error": f"Could not start the {label}: {exc}"}, 500
    if r.returncode != 0 or not (client_dir / "CONTEXT.md").is_file():
        return {"ok": False, "error": (r.stderr or r.stdout or "the pack's tool failed").strip()[-300:]}, 500
    if about:
        ctx = client_dir / "CONTEXT.md"
        text = ctx.read_text(encoding="utf-8")
        ctx.write_text(re.sub(r'^description: .*$', 'description: "' + about.replace('"', "'") + '"', text,
                              count=1, flags=re.M), encoding="utf-8")
    from api import delegation_board
    payload, status = delegation_board.add(_card_title(m, name, about, client_dir, pack_dir), agent=agent,
                                           workdir=str(client_dir), label=f"{label.capitalize()}: {name}")
    if status >= 300:
        return {**payload, "record": {"slug": slug, "path": str(client_dir)},
                "error": f"The {label}'s folder was made, but the Board refused the card: {payload.get('error')}"}, status
    return {**payload, "record": {"slug": slug, "name": name, "path": str(client_dir)}}, 200


def owner_api(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """POST /api/packs: {op: "list"} | {op: "install", id} | {op: "new", id, name, about?, agent?}."""
    op = str(body.get("op") or "list")
    if op == "list":
        return listing(), 200
    if op == "install":
        try:
            install(str(body.get("id") or ""))
        except KeyError:
            return {"ok": False, "error": "No such pack"}, 404
        return listing(), 200
    if op == "new":
        return new_record(str(body.get("id") or ""), str(body.get("name") or ""), about=str(body.get("about") or ""),
                          agent=str(body.get("agent") or "auto"))
    return {"ok": False, "error": "op must be list, install or new"}, 400
