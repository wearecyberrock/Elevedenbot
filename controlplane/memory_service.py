from __future__ import annotations

from pathlib import Path
from typing import Any, Iterable

from memory_compact import MemoryCompactor
from memory_core import MemoryRegistry
from memory_graph import MemoryGraph
from memory_policy import MemoryPolicyEngine
from memory_retrieval import MemoryRetriever


class MemoryService:
    """Convenience layer that combines registry, graph, retrieval, compaction, and policy."""

    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.registry = MemoryRegistry(self.root / "memory")
        self.graph = MemoryGraph(self.root / "graph")
        self.policy = MemoryPolicyEngine()
        self.compactor = MemoryCompactor()
        self.retriever = MemoryRetriever(self.registry, self.graph)

    def create_fact(
        self,
        *,
        source: str,
        content: str,
        tags: Iterable[str] | None = None,
        trust: float = 0.5,
        confidence: float = 0.5,
        provenance: dict[str, Any] | None = None,
        summary: str | None = None,
    ) -> dict[str, Any]:
        item = self.registry.create(
            kind="fact",
            source=source,
            content=content,
            tags=tags,
            trust=trust,
            confidence=confidence,
            provenance=provenance,
            summary=summary,
        )
        return item.to_dict()

    def create_node(self, *, node_id: str, kind: str, source: str, content: str, **metadata: Any) -> dict[str, Any]:
        return self.graph.add_node(node_id=node_id, kind=kind, source=source, content=content, **metadata)

    def link(self, *, source: str, target: str, relation: str, confidence: float = 0.5, provenance: dict[str, Any] | None = None) -> dict[str, Any]:
        edge = self.graph.add_edge(source=source, target=target, relation=relation, confidence=confidence, provenance=provenance)
        return edge.to_dict()

    def retrieve_context(self, *, kind: str | None = None, tag: str | None = None, query_text: str | None = None, min_trust: float = 0.0, max_items: int = 8) -> str:
        return self.retriever.build_context(
            kind=kind,
            tag=tag,
            min_trust=min_trust,
            query_text=query_text,
            max_items=max_items,
        )

    def compact_context(self, *, kind: str | None = None, tag: str | None = None, query_text: str | None = None, max_items: int = 8) -> list[dict[str, Any]]:
        items = self.retriever.query(
            kind=kind,
            tag=tag,
            query_text=query_text,
            min_trust=0.0,
            max_items=max_items,
        )
        return self.compactor.compact_items((self.registry.get(entry["id"]) for entry in items), max_items=max_items)

    def policy_decision(self, item: Any) -> dict[str, Any]:
        return self.policy.evaluate(item).to_dict()

    def promote_if_needed(self, item: Any) -> dict[str, Any]:
        decision = self.policy.evaluate(item)
        if decision.action == "compact":
            compacted = self.compactor.abstract(item)
            return {"decision": decision.to_dict(), "compacted": compacted}
        return {"decision": decision.to_dict(), "item": item.to_dict()}
