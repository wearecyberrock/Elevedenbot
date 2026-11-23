from __future__ import annotations

import json
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any, Iterable
import uuid


@dataclass
class MemoryUnit:
    """Versioned, attributed memory unit used for structured memory entries."""

    id: str
    kind: str
    source: str
    version: int = 1
    content: str = ""
    summary: str = ""
    tags: list[str] = field(default_factory=list)
    trust: float = 0.5
    confidence: float = 0.5
    provenance: dict[str, Any] = field(default_factory=dict)
    state: str = "active"
    created_at: str = ""
    updated_at: str = ""
    parent_id: str | None = None
    why: str = ""

    @classmethod
    def new(
        cls,
        *,
        kind: str,
        source: str,
        content: str,
        tags: Iterable[str] | None = None,
        trust: float = 0.5,
        confidence: float = 0.5,
        provenance: dict[str, Any] | None = None,
        parent_id: str | None = None,
        summary: str | None = None,
        why: str = "",
    ) -> "MemoryUnit":
        tag_list = sorted({str(tag).strip() for tag in (tags or []) if str(tag).strip()})
        summary_text = summary or _summarize_text(content)
        stamp = _utc_now_iso()
        return cls(
            id=f"mem-{uuid.uuid4().hex[:12]}",
            kind=kind,
            source=source,
            version=1,
            content=content,
            summary=summary_text,
            tags=tag_list,
            trust=_clamp(trust),
            confidence=_clamp(confidence),
            provenance=provenance or {},
            state="active",
            created_at=stamp,
            updated_at=stamp,
            parent_id=parent_id,
            why=why,
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    def is_active(self) -> bool:
        return self.state == "active"


class MemoryRegistry:
    """Persistent JSON-backed registry for versioned memory items."""

    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.path = self.root / "memory_registry.json"
        self._items: dict[str, MemoryUnit] = {}
        self._load()

    def _load(self) -> None:
        if not self.path.exists():
            _write_atomic(self.path, "{}")
            return
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8") or "{}")
        except json.JSONDecodeError:
            payload = {}
        for item_id, raw in payload.items():
            item = MemoryUnit(**raw)
            self._items[item_id] = item

    def _save(self) -> None:
        payload = {item_id: item.to_dict() for item_id, item in self._items.items()}
        _write_atomic(self.path, json.dumps(payload, indent=2, sort_keys=True))

    def create(
        self,
        *,
        kind: str,
        source: str,
        content: str,
        tags: Iterable[str] | None = None,
        trust: float = 0.5,
        confidence: float = 0.5,
        provenance: dict[str, Any] | None = None,
        summary: str | None = None,
        parent_id: str | None = None,
        why: str = "",
    ) -> MemoryUnit:
        item = MemoryUnit.new(
            kind=kind,
            source=source,
            content=content,
            tags=tags,
            trust=trust,
            confidence=confidence,
            provenance=provenance,
            summary=summary,
            parent_id=parent_id,
            why=why,
        )
        self._items[item.id] = item
        self._save()
        return item

    def get(self, item_id: str) -> MemoryUnit:
        if item_id not in self._items:
            raise KeyError(f"memory item {item_id!r} not found")
        return self._items[item_id]

    def list(self, *, kind: str | None = None, tag: str | None = None, min_trust: float | None = None) -> list[MemoryUnit]:
        items = list(self._items.values())
        if kind is not None:
            items = [item for item in items if item.kind == kind]
        if tag is not None:
            items = [item for item in items if tag in item.tags]
        if min_trust is not None:
            items = [item for item in items if item.trust >= min_trust]
        return sorted(items, key=lambda item: item.updated_at)

    def version(
        self,
        *,
        item_id: str,
        content: str,
        source: str | None = None,
        tags: Iterable[str] | None = None,
        trust: float | None = None,
        confidence: float | None = None,
        provenance: dict[str, Any] | None = None,
        summary: str | None = None,
        state: str = "active",
        why: str | None = None,
    ) -> MemoryUnit:
        current = self.get(item_id)
        next_version = current.version + 1
        new_item = MemoryUnit(
            id=current.id,
            kind=current.kind,
            source=source or current.source,
            version=next_version,
            content=content,
            summary=summary or _summarize_text(content),
            tags=sorted({str(tag).strip() for tag in (tags or current.tags) if str(tag).strip()}),
            trust=_clamp(trust if trust is not None else current.trust),
            confidence=_clamp(confidence if confidence is not None else current.confidence),
            provenance={**current.provenance, **(provenance or {})},
            state=state,
            created_at=current.created_at,
            updated_at=_utc_now_iso(),
            parent_id=current.parent_id or current.id,
            why=current.why if why is None else why,
        )
        self._items[item_id] = new_item
        self._save()
        return new_item

    def delete(self, item_id: str) -> MemoryUnit:
        item = self.get(item_id)
        item.state = "archived"
        item.updated_at = _utc_now_iso()
        self._save()
        return item


def _summarize_text(text: str, *, max_chars: int = 180) -> str:
    cleaned = " ".join((text or "").split())
    if not cleaned:
        return ""
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 1].rstrip() + "…"


def _clamp(value: float, *, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, float(value)))


def _utc_now_iso() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _write_atomic(path: Path, text: str) -> None:
    """Write beside the target then rename, so a crash never leaves half a file; owner-only."""
    import os
    import tempfile

    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=path.suffix)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
