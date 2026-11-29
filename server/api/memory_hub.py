"""One memory every Assimilis agent uses (owner, 2026-11-29; AGENTS.md rule 7).

Assimilis keeps three kinds of memory. Agents see them as one:

* **Facts:** what is true about the creator, their business, people, decisions and standing instructions
  (controlplane/assimilis_memory.py: trusted, with reasons, undoable).
  * On the VPS the accounts service holds them and is the only writer; it is reached over its memory socket
    (/run/assimilis-wahgwan-link/memory.sock).
  * Where that service is not running (a PC, a fresh server), this server keeps the same kind of memory itself, in
    <STATE_DIR>/assimilis-memory, with the same engine.
* **Notes:** the creator's Markdown vault (api/world_vault.py, controlplane/notes_recall.py). Notes are recalled, never
  kept as facts.
* **Canvas memory:** the memory objects on the canvas (api/world_memory.py), including the main store, where the agent
  hub records what each agent did (episodic).

Every handoff gets ``context_block(task)`` (what matches, from all three) and its result is recorded with
``record_episode``. Agents read and write through the hub (MCP ``recall`` / ``remember``, Hermes ``memory_recall`` /
``memory_remember``). Keys never go into memory: every write is refused if it looks like a credential.
"""
from __future__ import annotations

import json
import logging
import os
import socket
import sys
import threading
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

CONTROLPLANE = Path(__file__).resolve().parents[2] / "controlplane"
SOCKET = os.environ.get("ASSIMILIS_MEMORY_SOCKET", "/run/assimilis-wahgwan-link/memory.sock")
TENANT = "owner"
MAX_BLOCK = 6000
_LOCK = threading.Lock()
_LOCAL: dict[str, Any] = {}


class MemoryRefused(ValueError):
    pass


def _controlplane() -> None:
    if str(CONTROLPLANE) not in sys.path:
        sys.path.insert(0, str(CONTROLPLANE))


def _ask(message: dict, timeout: float = 5.0) -> dict:
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        sock.connect(SOCKET)
        sock.sendall(json.dumps(message).encode() + b"\n")
        buf = b""
        while b"\n" not in buf:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buf += chunk
    ans = json.loads(buf.split(b"\n", 1)[0] or b"{}")
    return ans if isinstance(ans, dict) else {}


def backend() -> str:
    """'accounts-service' when the VPS memory socket answers, else 'local' (this server holds the facts)."""
    return "accounts-service" if os.path.exists(SOCKET) else "local"


def _local():
    """The fact memory this server keeps when the accounts service is not there."""
    with _LOCK:
        if "mem" not in _LOCAL:
            _controlplane()
            import assimilis_memory
            from api import agent_delegation
            root = Path(os.environ.get("ASSIMILIS_FACTS_DIR", "") or (agent_delegation._state_dir() / "assimilis-memory"))
            _LOCAL["mem"] = assimilis_memory.WorkspaceMemory(root)
        return _LOCAL["mem"]


def _notes():
    with _LOCK:
        if "notes" not in _LOCAL:
            _controlplane()
            import notes_recall
            from api import world_vault
            vault, _src = world_vault.root()
            _LOCAL["notes"] = notes_recall.NotesRecall(vault=vault)
        return _LOCAL["notes"]


def looks_like_secret(text: str) -> bool:
    from api import world_memory
    return world_memory.looks_like_credential(text or "")


# ── reading ──────────────────────────────────────────────────────────────────────────────────────────────────

def facts_block(text: str) -> str:
    """The facts that match ``text`` (in full, with reasons) and the headlines of the rest."""
    try:
        if backend() == "accounts-service":
            ans = _ask({"op": "recall", "text": text[:8000]})
            return str(ans.get("block") or "") if ans.get("ok") else ""
        return _local().recall(TENANT, text[:8000]) or ""
    except Exception as exc:
        logger.debug("memory facts recall: %s", exc)
        return ""


def notes_found(text: str, limit: int = 3) -> list[dict]:
    try:
        return _notes().search(text, limit=limit)
    except Exception as exc:
        logger.debug("memory notes recall: %s", exc)
        return []


def canvas_found(text: str, limit: int = 5) -> list[dict]:
    try:
        from api import world_memory
        return world_memory.recall(text, limit=limit)
    except Exception as exc:
        logger.debug("memory canvas recall: %s", exc)
        return []


def recall(text: str, *, limit: int = 6) -> dict:
    """Everything Assimilis remembers that matches ``text``, from all three memories."""
    text = str(text or "").strip()
    if not text:
        return {"facts": "", "notes": [], "canvas": [], "backend": backend()}
    return {"facts": facts_block(text), "notes": notes_found(text, min(limit, 5)), "canvas": canvas_found(text, limit),
            "backend": backend()}


def context_block(text: str) -> str:
    """The memory an agent gets with a task: matching facts, note passages and canvas memories ('' when none)."""
    found = recall(text)
    parts = []
    if found["facts"]:
        parts.append(found["facts"].strip())
    if found["notes"]:
        try:
            _controlplane()
            import notes_recall
            parts.append(notes_recall.block(found["notes"]))
        except Exception:
            pass
    if found["canvas"]:
        parts.append("From Assimilis's canvas memory:\n" + "\n".join(
            f"- [{e.get('store_name') or e.get('store')}] {str(e.get('text') or '')[:400]}" for e in found["canvas"]))
    if not parts:
        return ""
    block = "[Assimilis memory: what is remembered that matches this task]\n" + "\n\n".join(parts)
    return block[:MAX_BLOCK] + "\n\n"


def facts(limit: int = 200) -> list[dict]:
    try:
        if backend() == "accounts-service":
            ans = _ask({"op": "facts"})
            return list(ans.get("facts") or [])[:limit] if ans.get("ok") else []
        keep = ("id", "content", "why", "tags", "learned", "source", "updated_at")
        return [{k: f.get(k) for k in keep} for f in _local().items(TENANT)["facts"]][:limit]
    except Exception as exc:
        logger.debug("memory facts: %s", exc)
        return []


# ── writing ──────────────────────────────────────────────────────────────────────────────────────────────────

def remember(text: str, *, why: str = "", tags: list[str] | None = None, source: str = "agent") -> dict:
    """An agent proposes a fact. It is kept at once (undoable) unless the creator turned on review for memory."""
    text, why = str(text or "").strip(), str(why or "").strip()
    if looks_like_secret(text) or looks_like_secret(why):
        raise MemoryRefused("That looks like a key, token or password. Keys go in the key vault, never in memory.")
    tags = [t for t in (tags or []) if isinstance(t, str)][:5]
    if backend() == "accounts-service":
        ans = _ask({"op": "propose", "text": text + (f"\nwhy: {why}" if why else ""), "tags": tags})
        if not ans.get("ok"):
            raise MemoryRefused(str(ans.get("error") or "the memory service refused it"))
        return {"ok": True, "memory": ans.get("memory"), "backend": "accounts-service"}
    try:
        item = _local().add(TENANT, text, source=f"agent:{source}"[:40], trusted=False, tags=tags, why=why)
    except ValueError as exc:
        raise MemoryRefused(str(exc)) from exc
    return {"ok": True, "memory": item, "backend": "local"}


def record_episode(agent: str, task: str, result: str, *, run_id: str = "", ok: bool = True) -> None:
    """What an agent did, in the canvas main memory (episodic), so later work can find it."""
    try:
        from api import world_memory
        line = f"{agent} {'did' if ok else 'could not do'}: {task.strip()[:300]}"
        if result:
            line += f" → {result.strip()[:900]}"
        if looks_like_secret(line):
            return
        world_memory.add(world_memory.MAIN_STORE, line[:3900], kind="episodic", tags=["agent-hub", agent][:2],
                         source=f"hub:{run_id or agent}")
    except Exception as exc:
        logger.debug("memory episode: %s", exc)


def owner_memory(message: dict) -> dict:
    """The accounts service's memory protocol (controlplane/wahgwan_link.py owner_memory: recall, facts, learn,
    propose), answered here, so Hermes's Assimilis memory provider works where that service is not running."""
    if not isinstance(message, dict):
        return {"ok": False, "error": "invalid request"}
    if backend() == "accounts-service":
        return _ask(message)
    op, text = message.get("op"), message.get("text")
    mem = _local()
    try:
        if op == "recall" and isinstance(text, str):
            found = mem.recall_full(TENANT, text[:8000])
            return {"ok": True, "block": found["block"], "steps": found["steps"], "count": found["count"]}
        if op == "facts":
            return {"ok": True, "facts": facts()}
        if op == "learn" and isinstance(text, str):
            return {"ok": True, "steps": mem.learn_steps(TENANT, text[:4000])[1]}
        if op == "propose" and isinstance(text, str):
            tags = message.get("tags") if isinstance(message.get("tags"), list) else []
            return {"ok": True, "memory": mem.add(TENANT, text, source="hermes", trusted=False, tags=tags)}
    except ValueError as exc:
        return {"ok": False, "error": str(exc)[:200]}
    return {"ok": False, "error": "unknown op"}


# ── one HTTP entry point ─────────────────────────────────────────────────────────────────────────────────────

def handle(body: dict, *, caller: str = "") -> tuple[dict, int]:
    """{"op": "recall" | "remember" | "facts" | "status", ...}"""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    op = str(body.get("op") or "")
    try:
        if op == "recall":
            q = str(body.get("query") or body.get("text") or "")
            out = recall(q, limit=int(body.get("limit") or 6))
            return {"ok": True, **out, "block": context_block(q)}, 200
        if op == "remember":
            return remember(str(body.get("text") or ""), why=str(body.get("why") or ""),
                            tags=body.get("tags") if isinstance(body.get("tags"), list) else None,
                            source=str(body.get("source") or caller or "agent")), 200
        if op == "facts":
            return {"ok": True, "facts": facts(int(body.get("limit") or 200)), "backend": backend()}, 200
        if op == "status":
            return {"ok": True, "backend": backend()}, 200
        if op == "owner_memory":
            return owner_memory(body.get("message") if isinstance(body.get("message"), dict) else {}), 200
    except MemoryRefused as exc:
        return {"ok": False, "error": str(exc)}, 400
    return {"ok": False, "error": "op must be recall, remember, facts, status or owner_memory"}, 400
