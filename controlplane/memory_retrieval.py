from __future__ import annotations

from typing import Any, Iterable

from memory_core import MemoryRegistry
from memory_graph import MemoryGraph


class MemoryRetriever:
    """Query layer over versioned memory and graph relations.

    This is the first practical retrieval layer: it allows the system to select
    only the memory entries relevant to a task instead of dumping all prior
    context into the model.
    """

    def __init__(self, registry: MemoryRegistry, graph: MemoryGraph | None = None):
        self.registry = registry
        self.graph = graph

    def query(
        self,
        *,
        kind: str | None = None,
        tag: str | None = None,
        min_trust: float = 0.0,
        query_text: str | None = None,
        node_id: str | None = None,
        relation: str | None = None,
        max_items: int = 50,
    ) -> list[dict[str, Any]]:
        candidates = []

        if node_id is not None and self.graph is not None:
            try:
                related = self.graph.neighbors(node_id=node_id, relation=relation)
            except KeyError:
                related = []
            candidate_ids = {node_id, *related}
            for item_id in candidate_ids:
                try:
                    item = self.registry.get(item_id)
                    candidates.append(item)
                except KeyError:
                    continue
        else:
            candidates = self.registry.list(kind=kind, tag=tag, min_trust=min_trust)

        if candidates:
            filtered = []
            for item in candidates:
                if item.state != "active":
                    continue
                if item.trust < min_trust:
                    continue
                if kind is not None and item.kind != kind:
                    continue
                if tag is not None and tag not in item.tags:
                    continue
                if query_text is not None and query_text.lower() not in item.content.lower() and query_text.lower() not in item.summary.lower():
                    continue
                filtered.append(item)
            candidates = filtered

        ranked = sorted(
            candidates,
            key=lambda item: (
                item.trust,
                item.confidence,
                len(item.tags),
                item.updated_at,
            ),
            reverse=True,
        )
        limited = ranked[:max_items]
        return [self._to_dict(item) for item in limited]

    def build_context(
        self,
        *,
        kind: str | None = None,
        tag: str | None = None,
        min_trust: float = 0.0,
        query_text: str | None = None,
        max_items: int = 8,
        include_summary: bool = True,
    ) -> str:
        items = self.query(
            kind=kind,
            tag=tag,
            min_trust=min_trust,
            query_text=query_text,
            max_items=max_items,
        )
        if not items:
            return ""
        lines = []
        for item in items:
            lines.append(f"- [{item['kind']}] {item['id']} | trust={item['trust']:.2f} | confidence={item['confidence']:.2f}")
            if include_summary:
                lines.append(f"  summary: {item.get('summary') or item.get('content', '')}")
            else:
                lines.append(f"  content: {item.get('content', '')}")
        return "\n".join(lines)

    def _to_dict(self, item: Any) -> dict[str, Any]:
        payload = item.to_dict() if hasattr(item, "to_dict") else dict(item)
        payload.setdefault("summary", payload.get("summary") or payload.get("content", ""))
        return payload


__all__ = ["MemoryRetriever"]
