from __future__ import annotations

import json
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any, Iterable
import uuid


@dataclass
class MemoryEdge:
    """Directed relation between memory elements."""

    id: str
    source: str
    target: str
    relation: str
    confidence: float = 0.5
    provenance: dict[str, Any] = field(default_factory=dict)
    created_at: str = ""

    @classmethod
    def new(cls, *, source: str, target: str, relation: str, confidence: float = 0.5, provenance: dict[str, Any] | None = None) -> "MemoryEdge":
        return cls(
            id=f"edge-{uuid.uuid4().hex[:12]}",
            source=source,
            target=target,
            relation=relation,
            confidence=_clamp(confidence),
            provenance=provenance or {},
            created_at=_utc_now_iso(),
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class MemoryGraph:
    """A lightweight graph layer for memory nodes and relations."""

    def __init__(self, root: str | Path):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.nodes_path = self.root / "memory_graph_nodes.json"
        self.edges_path = self.root / "memory_graph_edges.json"
        self._nodes: dict[str, dict[str, Any]] = {}
        self._edges: dict[str, MemoryEdge] = {}
        self._load()

    def _load(self) -> None:
        if self.nodes_path.exists():
            try:
                payload = json.loads(self.nodes_path.read_text(encoding="utf-8") or "{}")
            except json.JSONDecodeError:
                payload = {}
            self._nodes = payload
        else:
            self._nodes = {}
        if self.edges_path.exists():
            try:
                payload = json.loads(self.edges_path.read_text(encoding="utf-8") or "{}")
            except json.JSONDecodeError:
                payload = {}
            self._edges = {edge_id: MemoryEdge(**raw) for edge_id, raw in payload.items()}
        else:
            self._edges = {}

    def _save_nodes(self) -> None:
        _write_atomic(self.nodes_path, json.dumps(self._nodes, indent=2, sort_keys=True))

    def _save_edges(self) -> None:
        payload = {edge_id: edge.to_dict() for edge_id, edge in self._edges.items()}
        _write_atomic(self.edges_path, json.dumps(payload, indent=2, sort_keys=True))

    def add_node(self, *, node_id: str, kind: str, source: str, content: str, **metadata: Any) -> dict[str, Any]:
        entry = {
            "id": node_id,
            "kind": kind,
            "source": source,
            "content": content,
            "metadata": metadata,
            "updated_at": _utc_now_iso(),
        }
        self._nodes[node_id] = entry
        self._save_nodes()
        return dict(entry)

    def get_node(self, node_id: str) -> dict[str, Any]:
        if node_id not in self._nodes:
            raise KeyError(f"memory node {node_id!r} not found")
        return dict(self._nodes[node_id])

    def add_edge(self, *, source: str, target: str, relation: str, confidence: float = 0.5, provenance: dict[str, Any] | None = None) -> MemoryEdge:
        if source not in self._nodes or target not in self._nodes:
            raise KeyError("source and target nodes must exist before linking")
        edge = MemoryEdge.new(
            source=source,
            target=target,
            relation=relation,
            confidence=confidence,
            provenance=provenance,
        )
        self._edges[edge.id] = edge
        self._save_edges()
        return edge

    def edges_for(self, *, node_id: str, relation: str | None = None) -> list[MemoryEdge]:
        matches = [edge for edge in self._edges.values() if edge.source == node_id or edge.target == node_id]
        if relation is not None:
            matches = [edge for edge in matches if edge.relation == relation]
        return sorted(matches, key=lambda item: item.created_at)

    def neighbors(self, *, node_id: str, relation: str | None = None) -> list[str]:
        items = self.edges_for(node_id=node_id, relation=relation)
        return sorted({edge.target for edge in items if edge.source == node_id} | {edge.source for edge in items if edge.target == node_id})

    def query(self, *, kind: str | None = None, relation: str | None = None, node_id: str | None = None) -> list[dict[str, Any]]:
        if node_id is not None:
            results = [self.get_node(node_id)]
            if relation is not None:
                related = []
                for edge in self.edges_for(node_id=node_id, relation=relation):
                    if edge.source == node_id:
                        related.append(self.get_node(edge.target))
                    else:
                        related.append(self.get_node(edge.source))
                results.extend(related)
            if kind is not None:
                results = [entry for entry in results if entry.get("kind") == kind]
            return results

        results = list(self._nodes.values())
        if kind is not None:
            results = [entry for entry in results if entry.get("kind") == kind]
        if relation is not None:
            related_ids = {edge.source for edge in self._edges.values() if edge.relation == relation}
            related_ids |= {edge.target for edge in self._edges.values() if edge.relation == relation}
            results = [entry for entry in results if entry.get("id") in related_ids]
        return [dict(entry) for entry in results]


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
