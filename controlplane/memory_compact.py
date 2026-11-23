from __future__ import annotations

from typing import Any, Iterable


class MemoryCompactor:
    """Simple compaction layer that makes long memory entries manageable."""

    def __init__(self, *, max_chars: int = 220, max_tags: int = 8):
        self.max_chars = int(max_chars)
        self.max_tags = int(max_tags)

    def compact_text(self, text: str) -> str:
        cleaned = " ".join((text or "").split())
        if len(cleaned) <= self.max_chars:
            return cleaned
        return cleaned[: self.max_chars - 1].rstrip() + "…"

    def summarize_item(self, item: Any) -> dict[str, Any]:
        payload = item.to_dict() if hasattr(item, "to_dict") else dict(item)
        content = str(payload.get("content") or payload.get("summary") or "")
        summary = payload.get("summary") or self.compact_text(content)
        tags = payload.get("tags") or []
        if len(tags) > self.max_tags:
            tags = tags[: self.max_tags]
        payload["summary"] = summary
        payload["tags"] = list(tags)
        return payload

    def compact_items(self, items: Iterable[Any], *, max_items: int | None = None) -> list[dict[str, Any]]:
        compacted = [self.summarize_item(item) for item in items]
        if max_items is not None:
            compacted = compacted[:max_items]
        return compacted

    def abstract(self, item: Any) -> dict[str, Any]:
        payload = self.summarize_item(item)
        return {
            "id": payload.get("id"),
            "kind": payload.get("kind"),
            "summary": payload.get("summary"),
            "tags": payload.get("tags", []),
            "trust": payload.get("trust", 0.0),
            "confidence": payload.get("confidence", 0.0),
            "source": payload.get("source"),
        }
