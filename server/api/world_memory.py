"""MPU memory stores for Assimilis World.

Each MPU object on the canvas owns one store, kept on the server in the WebUI
state directory (``world_memory/<store>.json``). Entries are small records:

    {"id", "text", "kind", "tags", "source", "created", "updated", "expires", "pinned", "was"}

"updated" is when the entry last changed and "was" lists fingerprints of its earlier texts; a store's file also
keeps "forgotten": {id: when}. Those three are what two copies of a store need to sync (docs/SYNC.md, "Memory
sync"): `changes` says what changed since a time, and `merge` applies another copy's changes by the rule.

kinds: working (short-lived task state), project (facts about the work),
procedural (how to do things, saved workflows), episodic (what happened).

Search ranks entries by word overlap with the query, then pinned, then recency,
so a TPU can pull only what matters into a model's context. Credentials are
refused: they belong in the secrets vault, not in readable memory.
"""

from __future__ import annotations

import hashlib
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
MAX_FORGOTTEN = 5000          # the newest forgets a store remembers, so they reach a copy that was away
MAX_WAS = 20                  # earlier texts an entry remembers, to tell an edit from a clash
STORE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
ENTRY_ID_RE = re.compile(r"^mem-[0-9a-f]{12}$")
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


def _read(store: str) -> dict:
    """The store's file: {"entries": [...], "forgotten": {id: when}, "heard": {id: when this copy learned of it}}."""
    p = _path(store)
    data = None
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = None
    data = data if isinstance(data, dict) else {}
    entries = data.get("entries")
    times = lambda d: ({k: v for k, v in d.items() if isinstance(k, str) and isinstance(v, (int, float))}  # noqa: E731
                       if isinstance(d, dict) else {})
    return {"entries": entries if isinstance(entries, list) else [],
            "forgotten": times(data.get("forgotten")), "heard": times(data.get("heard"))}


def _load(store: str) -> list[dict]:
    return _read(store)["entries"]


def _save(store: str, entries: list[dict], forgotten: dict | None = None, heard: dict | None = None) -> None:
    """Write the store. `forgotten` None keeps the forgets (and when they were heard) already on file."""
    p = _path(store)
    if forgotten is None:
        old = _read(store)
        forgotten, heard = old["forgotten"], old["heard"]
    if len(forgotten) > MAX_FORGOTTEN:
        forgotten = dict(sorted(forgotten.items(), key=lambda kv: kv[1])[-MAX_FORGOTTEN:])
    heard = {k: v for k, v in (heard or {}).items() if k in forgotten}
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"entries": entries, "forgotten": forgotten, "heard": heard}, ensure_ascii=False), encoding="utf-8")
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


def _clean_text(text) -> str:
    text = str(text or "").strip()
    if not text:
        raise MemoryError_("Memory text is empty")
    if len(text) > MAX_TEXT:
        raise MemoryError_(f"Memory text is longer than {MAX_TEXT} characters; save a summary instead")
    if looks_like_credential(text):
        raise MemoryError_("This looks like a password or key. Keep credentials in the secrets vault, not in memory.")
    return text


def _clean_tags(tags) -> list[str]:
    return [str(t).strip()[:40] for t in (tags or []) if str(t).strip()][:MAX_TAGS]


def _print(text: str) -> str:
    """A short fingerprint of a memory's text."""
    return hashlib.sha256(str(text).encode("utf-8")).hexdigest()[:12]


def _changed(e: dict) -> float:
    """When the entry last changed (entries from before sync have only their created time)."""
    v = e.get("updated")
    return float(v) if isinstance(v, (int, float)) else float(e.get("created") or 0)


def add(store: str, text, kind="project", tags=None, source="", ttl_seconds=None, pinned=False) -> dict:
    text = _clean_text(text)
    kind = kind if kind in KINDS else "project"
    tags = _clean_tags(tags)
    now = time.time()
    entry = {
        "id": "mem-" + uuid.uuid4().hex[:12],
        "text": text,
        "kind": kind,
        "tags": tags,
        "source": str(source or "")[:120],
        "created": round(now, 3),
        "updated": round(now, 3),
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
        data = _read(store)
        kept = [e for e in data["entries"] if e.get("id") != entry_id]
        if len(kept) == len(data["entries"]):
            return False
        data["forgotten"][entry_id] = round(time.time(), 3)      # so the forget reaches every other copy
        _save(store, kept, data["forgotten"], data["heard"])
        return True


def update(store: str, entry_id: str, pinned=None) -> dict | None:
    with _LOCK:
        entries = _load(store)
        for e in entries:
            if e.get("id") == entry_id:
                if pinned is not None and bool(pinned) != bool(e.get("pinned")):
                    e["pinned"] = bool(pinned)
                    e["updated"] = round(time.time(), 3)
                _save(store, entries)
                return e
    return None


def edit(store: str, entry_id: str, text=None, kind=None, tags=None) -> dict | None:
    """Change a memory's text, kind or tags. The entry remembers the text it had, so a sync can tell this edit
    from a clash with another copy's edit."""
    if text is not None:
        text = _clean_text(text)
    with _LOCK:
        entries = _load(store)
        for e in entries:
            if e.get("id") != entry_id:
                continue
            before = (e.get("text"), e.get("kind"), e.get("tags"))
            if text is not None and text != e.get("text"):
                e["was"] = ([_print(e.get("text", ""))] + [w for w in e.get("was") or [] if isinstance(w, str)])[:MAX_WAS]
                e["text"] = text
            if kind in KINDS:
                e["kind"] = kind
            if tags is not None:
                e["tags"] = _clean_tags(tags)
            if before != (e.get("text"), e.get("kind"), e.get("tags")):
                e["updated"] = round(time.time(), 3)
                _save(store, entries)
            return e
    return None


# ---- Sync between two copies of a store (docs/SYNC.md, "Memory sync") --------
def changes(store: str, since=0) -> dict:
    """Everything that changed here after `since` (this copy's clock): entries added, edited or pinned, and the ids
    forgotten. A change this copy heard from another copy counts from when it arrived ("seen", "heard"), so a copy
    in the middle (the server between a laptop and a phone) passes it on however old the change itself is."""
    since = float(since) if isinstance(since, (int, float)) and not isinstance(since, bool) else 0.0
    now = time.time()
    with _LOCK:
        data = _read(store)
    arrived = lambda e: e.get("seen") if isinstance(e.get("seen"), (int, float)) else 0  # noqa: E731
    return {"entries": [e for e in data["entries"] if _alive(e, now) and max(_changed(e), arrived(e)) > since],
            "forgotten": {k: v for k, v in data["forgotten"].items() if max(v, data["heard"].get(k, 0)) > since},
            "now": round(now, 3)}


def _incoming(e) -> dict | None:
    """One entry from another copy, checked as strictly as a new memory. None when it can't be kept."""
    if not isinstance(e, dict) or not isinstance(e.get("id"), str) or not ENTRY_ID_RE.match(e["id"]):
        return None
    try:
        text = _clean_text(e.get("text"))
    except MemoryError_:
        return None                              # empty, too long, or a credential: never stored
    num = lambda v, d=None: round(float(v), 3) if isinstance(v, (int, float)) and not isinstance(v, bool) else d  # noqa: E731
    created = num(e.get("created"), 0.0)
    return {"id": e["id"], "text": text, "kind": e.get("kind") if e.get("kind") in KINDS else "project",
            "tags": _clean_tags(e.get("tags") if isinstance(e.get("tags"), list) else []),
            "source": str(e.get("source") or "")[:120], "created": created, "updated": num(e.get("updated"), created),
            "expires": num(e.get("expires")), "pinned": bool(e.get("pinned")),
            "was": [w for w in (e.get("was") or []) if isinstance(w, str) and re.fullmatch(r"[0-9a-f]{12}", w)][:MAX_WAS]
            if isinstance(e.get("was"), list) else []}


def _same(a: dict, b: dict) -> bool:
    return all(a.get(k) == b.get(k) for k in ("text", "kind", "tags", "pinned", "expires"))


def _settle(mine: dict, theirs: dict) -> tuple[dict, dict | None]:
    """Two versions of one memory: the one to keep, and the one that lost, when it is a real second version.

    The later change stays. If its text was edited from the other's text (the other's fingerprint is in its "was"),
    the other is just the older version and is dropped. If not, two copies edited the same memory apart, and the
    one that lost is kept too, as a second memory.
    """
    a, b = _changed(mine), _changed(theirs)
    if a == b:                                   # the same instant: pick by content, so both copies pick alike
        first = mine if _print(mine["text"]) >= _print(theirs["text"]) else theirs
    else:
        first = mine if a > b else theirs
    other = theirs if first is mine else mine
    kept = dict(first)
    was = [w for w in (first.get("was") or []) + (other.get("was") or []) if isinstance(w, str)]
    kept["was"] = list(dict.fromkeys(was))[:MAX_WAS]
    if other["text"] == first["text"] or _print(other["text"]) in (first.get("was") or []):
        return kept, None
    return kept, other


def _second(lost: dict) -> dict:
    """The version that lost a clash, as a memory of its own. Its id comes from the memory and that text, so two
    copies that settle the same clash make the same second memory, never two."""
    sid = "mem-" + hashlib.sha256((lost["id"] + "|" + lost["text"]).encode("utf-8")).hexdigest()[:12]
    return dict(lost, id=sid, was=[], pinned=False, source=(lost.get("source") or "sync")[:100] + " (other version)")


def merge(store: str, entries=None, forgotten=None) -> dict:
    """Apply another copy's changes to this one. The rule (docs/SYNC.md):

      * forgetting beats an edit, whichever came later, and stays forgotten on every copy;
      * a memory only the other copy has is added;
      * for a memory both have, the later change stays; when both copies edited its text apart, the other text is
        kept as a second memory.
    """
    if entries is not None and not isinstance(entries, list) or forgotten is not None and not isinstance(forgotten, dict):
        raise MemoryError_("merge takes entries (a list) and forgotten (ids with times)")
    if len(entries or []) > MAX_ENTRIES or len(forgotten or {}) > MAX_FORGOTTEN:
        raise MemoryError_("Too much to merge at once")
    now = time.time()
    stamp = round(now, 3)                        # when this copy learned of what it takes in
    out = {"added": 0, "updated": 0, "forgotten": 0, "kept_both": 0, "refused": 0}
    with _LOCK:
        data = _read(store)
        gone, heard = data["forgotten"], data["heard"]
        for eid, when in (forgotten or {}).items():
            if isinstance(eid, str) and ENTRY_ID_RE.match(eid) and isinstance(when, (int, float)) and not isinstance(when, bool):
                if eid not in gone:
                    heard[eid] = stamp
                gone[eid] = max(gone.get(eid, 0), round(float(when), 3))
        local = {e.get("id"): e for e in data["entries"] if _alive(e, now)}
        for eid in [i for i in local if i in gone]:
            del local[eid]
            out["forgotten"] += 1
        for raw in entries or []:
            e = _incoming(raw)
            if e is None:
                out["refused"] += 1
                continue
            if e["id"] in gone or not _alive(e, now):
                continue
            mine = local.get(e["id"])
            if mine is None:
                local[e["id"]] = dict(e, seen=stamp)
                out["added"] += 1
                continue
            if _same(mine, e) and _changed(mine) == _changed(e):
                continue
            kept, lost = _settle(mine, e)
            if not (_same(kept, mine) and _changed(kept) == _changed(mine)):
                out["updated"] += 1
                kept["seen"] = stamp
            local[e["id"]] = kept
            if lost is not None:
                second = _second(lost)
                if second["id"] not in local and second["id"] not in gone:
                    local[second["id"]] = dict(second, seen=stamp)
                    out["kept_both"] += 1
        kept_entries = sorted(local.values(), key=lambda e: (e.get("created", 0), e.get("id", "")))
        if len(kept_entries) > MAX_ENTRIES:
            unpinned = [e for e in kept_entries if not e.get("pinned")]
            drop = {e["id"] for e in unpinned[:len(kept_entries) - MAX_ENTRIES]}
            kept_entries = [e for e in kept_entries if e["id"] not in drop]
        _save(store, kept_entries, gone, heard)
    return out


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
        if op == "edit":
            e = edit(store, str(body.get("id") or ""), body.get("text"), body.get("kind"), body.get("tags"))
            return ({"entry": e}, 200) if e else ({"error": "No such memory"}, 404)
        if op == "changes":
            return changes(store, body.get("since", 0)), 200
        if op == "merge":
            return {"merged": merge(store, body.get("entries"), body.get("forgotten"))}, 200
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
    return {"error": "Unknown operation; use add, search, forget, pin, edit, stats, list, describe, recall, changes or merge"}, 400
