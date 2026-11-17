"""MPU memory stores for Assimilis World.

Each MPU object on the canvas owns one store, kept on the server in the WebUI
state directory (``world_memory/<store>.json``). Entries are small records:

    {"id", "text", "kind", "tags", "source", "created", "expires", "pinned"}

kinds: working (short-lived task state), project (facts about the work),
procedural (how to do things, saved workflows), episodic (what happened).

Search ranks entries by word overlap with the query, then pinned, then recency,
so a TPU can pull only what matters into a model's context. Credentials are
refused: they belong in the secrets vault, not in readable memory.
"""

from __future__ import annotations

import json
import re
import threading
import time
import uuid
from pathlib import Path

KINDS = ("working", "project", "procedural", "episodic")
MAX_ENTRIES = 2000
MAX_TEXT = 4000
MAX_TAGS = 12
STORE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
_LOCK = threading.Lock()

# Clear credentials only. Business data (names, phone numbers, addresses) is fine.
_CREDENTIAL_RES = [
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\b(sk|rk|pk)-(live|test|proj|ant|or)?-?[A-Za-z0-9_-]{16,}"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{30,}"),
    re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    re.compile(r"(?i)\b(password|passwd|pwd|secret|api[_ -]?key|access[_ -]?token|auth[_ -]?token)\s*[:=]\s*\S{4,}"),
]


class MemoryError_(ValueError):
    """A request the store refuses; the message is safe to show."""


class MemoryDenied(MemoryError_):
    """The signed-in member's role doesn't reach this store (DAOP phase 1, data scopes)."""


def _allowed(store: str) -> bool:
    # Every store on a member's own World server is the member's own (api/role_scopes.py).
    from api import role_scopes
    return role_scopes.allowed("memory", store, own=True)


def looks_like_credential(text: str) -> bool:
    return any(r.search(text or "") for r in _CREDENTIAL_RES)


def _root() -> Path:
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "world_memory"


def _path(store: str) -> Path:
    if not isinstance(store, str) or not STORE_ID_RE.match(store):
        raise MemoryError_("Invalid memory store id")
    if not _allowed(store):                      # the one gate every read and write of a store passes
        raise MemoryDenied("Your role doesn't allow this memory store. The business owner can change that in People.")
    return _root() / f"{store}.json"


def _load(store: str) -> list[dict]:
    p = _path(store)
    if not p.exists():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return data.get("entries", []) if isinstance(data, dict) else []


def _save(store: str, entries: list[dict]) -> None:
    p = _path(store)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"entries": entries}, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def _alive(e: dict, now: float) -> bool:
    exp = e.get("expires")
    return not (isinstance(exp, (int, float)) and exp and exp < now)


# Meaningful words only: common words ignored, simple word forms merged
# (delivery / deliveries / deliver). Mirrored in the canvas TPU.
STOP_WORDS = set((
    "the and for are but not you all any can had her was one our out has his how its may new now old see two who "
    "did get let say she too use what when where which while with will would there their them then than this that "
    "these those from have been were they your into also just only some such very more most other about after again "
    "before being could does doing each few here over same should through under until why want wants make made need needs"
).split())


def _stem(w: str) -> str:
    if len(w) > 4 and w.endswith("ies"):
        w = w[:-3] + "y"
    for suf in ("ing", "ed", "es", "s", "y"):
        if len(w) - len(suf) >= 3 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def _words(text: str) -> set[str]:
    return {_stem(w) for w in re.findall(r"[a-z0-9]{3,}", (text or "").lower()) if w not in STOP_WORDS}


def add(store: str, text, kind="project", tags=None, source="", ttl_seconds=None, pinned=False) -> dict:
    text = str(text or "").strip()
    if not text:
        raise MemoryError_("Memory text is empty")
    if len(text) > MAX_TEXT:
        raise MemoryError_(f"Memory text is longer than {MAX_TEXT} characters; save a summary instead")
    if looks_like_credential(text):
        raise MemoryError_("This looks like a password or key. Keep credentials in the secrets vault, not in memory.")
    kind = kind if kind in KINDS else "project"
    tags = [str(t).strip()[:40] for t in (tags or []) if str(t).strip()][:MAX_TAGS]
    now = time.time()
    entry = {
        "id": "mem-" + uuid.uuid4().hex[:12],
        "text": text,
        "kind": kind,
        "tags": tags,
        "source": str(source or "")[:120],
        "created": round(now, 3),
        "expires": round(now + float(ttl_seconds), 3) if ttl_seconds else None,
        "pinned": bool(pinned),
    }
    with _LOCK:
        entries = [e for e in _load(store) if _alive(e, now)]
        entries.append(entry)
        if len(entries) > MAX_ENTRIES:
            # Drop the oldest unpinned entries first.
            unpinned = [e for e in entries if not e.get("pinned")]
            overflow = len(entries) - MAX_ENTRIES
            drop = {e["id"] for e in sorted(unpinned, key=lambda e: e.get("created", 0))[:overflow]}
            entries = [e for e in entries if e["id"] not in drop]
        _save(store, entries)
    return entry


def search(store: str, query="", kind=None, limit=20) -> list[dict]:
    limit = max(1, min(int(limit or 20), 200))
    now = time.time()
    with _LOCK:
        entries = [e for e in _load(store) if _alive(e, now)]
    if kind in KINDS:
        entries = [e for e in entries if e.get("kind") == kind]
    q = _words(query)
    scored = []
    for e in entries:
        hay = _words(e.get("text", "") + " " + " ".join(e.get("tags", [])))
        overlap = len(q & hay) if q else 0
        if q and not overlap:
            continue
        scored.append((overlap, 1 if e.get("pinned") else 0, e.get("created", 0), e))
    scored.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)
    return [t[3] for t in scored[:limit]]


def forget(store: str, entry_id: str) -> bool:
    with _LOCK:
        entries = _load(store)
        kept = [e for e in entries if e.get("id") != entry_id]
        if len(kept) == len(entries):
            return False
        _save(store, kept)
        return True


def update(store: str, entry_id: str, pinned=None) -> dict | None:
    with _LOCK:
        entries = _load(store)
        for e in entries:
            if e.get("id") == entry_id:
                if pinned is not None:
                    e["pinned"] = bool(pinned)
                _save(store, entries)
                return e
    return None


def stats(store: str) -> dict:
    now = time.time()
    with _LOCK:
        entries = [e for e in _load(store) if _alive(e, now)]
    by_kind = {k: 0 for k in KINDS}
    for e in entries:
        by_kind[e.get("kind", "project")] = by_kind.get(e.get("kind", "project"), 0) + 1
    return {"count": len(entries), "by_kind": by_kind, "chars": sum(len(e.get("text", "")) for e in entries)}


# ---- Stores as one memory: names, "use in chats", listing and recall -------
# Each store may have a small sidecar file <store>.meta.json: {"name", "recall"}.
# "recall" stores are searched for every prompt-bar conversation.
MAIN_STORE = "assimilis"
DEFAULT_META = {
    MAIN_STORE: {"name": "Main memory", "recall": True},
    "history-chats": {"name": "Chat history", "recall": False},
}
MAX_STORES = 500


def _meta_path(store: str) -> Path:
    _path(store)                                  # validates the id
    return _root() / f"{store}.meta.json"


def get_meta(store: str) -> dict:
    meta = dict(DEFAULT_META.get(store, {"name": "", "recall": False}))
    p = _meta_path(store)
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                if isinstance(data.get("name"), str):
                    meta["name"] = data["name"]
                if isinstance(data.get("recall"), bool):
                    meta["recall"] = data["recall"]
        except (OSError, ValueError):
            pass
    return meta


def describe(store: str, name=None, recall=None) -> dict:
    """Name a store and choose whether chats recall from it."""
    with _LOCK:
        meta = get_meta(store)
        if name is not None:
            clean = re.sub(r"\s+", " ", str(name)).strip()[:80]
            if looks_like_credential(clean):
                raise MemoryError_("That name looks like a password or key")
            meta["name"] = clean
        if recall is not None:
            meta["recall"] = bool(recall)
        p = _meta_path(store)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".tmp")
        tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        tmp.replace(p)
    return dict(meta, store=store)


def list_stores() -> list[dict]:
    """Every memory store on this server, newest first."""
    root = _root()
    out = []
    if root.exists():
        ids = {}
        for p in root.glob("*.json"):
            # <store>.json holds memories; <store>.meta.json alone is a named store with none yet.
            sid = p.name[:-10] if p.name.endswith(".meta.json") else p.name[:-5]
            if STORE_ID_RE.match(sid) and _allowed(sid):       # a role sees only the stores it may reach
                ids[sid] = max(ids.get(sid, 0), p.stat().st_mtime)
        for sid, updated in ids.items():
            st = stats(sid)
            meta = get_meta(sid)
            out.append({"store": sid, "name": meta["name"] or sid, "recall": meta["recall"],
                        "count": st["count"], "by_kind": st["by_kind"], "updated": updated})
    out.sort(key=lambda s: s["updated"], reverse=True)
    return out[:MAX_STORES]


def recall(query: str, stores=None, limit=6) -> list[dict]:
    """The best memories for a message, from every store marked for chats (plus any named)."""
    limit = max(1, min(int(limit or 6), 30))
    q = _words(query or "")
    if not q:
        return []
    names = {s["store"]: s for s in list_stores() if s["recall"]}
    if MAIN_STORE not in names and _allowed(MAIN_STORE) and get_meta(MAIN_STORE)["recall"]:
        names[MAIN_STORE] = {"store": MAIN_STORE, "name": get_meta(MAIN_STORE)["name"]}
    for extra in stores or []:
        if isinstance(extra, str) and STORE_ID_RE.match(extra) and extra not in names and _allowed(extra):
            names[extra] = {"store": extra, "name": get_meta(extra)["name"] or extra}
    scored = []
    for sid, info in list(names.items())[:50]:
        for e in search(sid, query, limit=limit):
            overlap = len(q & _words(e.get("text", "") + " " + " ".join(e.get("tags", []))))
            scored.append((overlap, 1 if e.get("pinned") else 0, e.get("created", 0),
                           dict(e, store=sid, store_name=info.get("name") or sid)))
    scored.sort(key=lambda t: (t[0], t[1], t[2]), reverse=True)
    return [t[3] for t in scored[:limit]]


def handle(body: dict) -> tuple[dict, int]:
    """One entry point for the HTTP route: {"op", "store", ...} -> (payload, status)."""
    if not isinstance(body, dict):
        return {"error": "Invalid JSON body"}, 400
    op = body.get("op")
    store = body.get("store")
    try:
        if op == "add":
            return {"entry": add(store, body.get("text"), body.get("kind", "project"), body.get("tags"),
                                 body.get("source", ""), body.get("ttl_seconds"), body.get("pinned", False))}, 200
        if op == "search":
            return {"entries": search(store, body.get("query", ""), body.get("kind"), body.get("limit", 20)),
                    "stats": stats(store), "meta": get_meta(store)}, 200
        if op == "forget":
            return {"forgotten": forget(store, str(body.get("id") or ""))}, 200
        if op == "pin":
            e = update(store, str(body.get("id") or ""), pinned=bool(body.get("pinned", True)))
            return ({"entry": e}, 200) if e else ({"error": "No such memory"}, 404)
        if op == "stats":
            return {"stats": stats(store)}, 200
        if op == "list":
            return {"stores": list_stores()}, 200
        if op == "describe":
            return {"store": describe(store, body.get("name"), body.get("recall"))}, 200
        if op == "recall":
            stores = body.get("stores") if isinstance(body.get("stores"), list) else None
            return {"entries": recall(str(body.get("query") or ""), stores, body.get("limit", 6))}, 200
    except MemoryDenied as exc:
        return {"error": str(exc)}, 403
    except MemoryError_ as exc:
        return {"error": str(exc)}, 400
    return {"error": "Unknown operation; use add, search, forget, pin, stats, list, describe or recall"}, 400
