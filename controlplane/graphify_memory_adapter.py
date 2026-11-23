"""Assimilis Graphify Memory Adapter: AST Knowledge Graph integration for Eden Memory.

Provides deterministic AST parsing, codebase-to-graph extraction, and subgraph
retrieval to optimize memory recall and achieve 80-95% token reduction on
codebase/architecture queries vs naive file dumping.
"""
from __future__ import annotations

import json
import logging
import os
import re
import subprocess
from pathlib import Path
from typing import Any

log = logging.getLogger("assimilis.graphify")

GRAPHIFY_BIN = os.environ.get("GRAPHIFY_BIN", "/usr/local/bin/graphify")
DEFAULT_OUT_DIR = "graphify-out"


class GraphifyMemoryAdapter:
    """Bridges Eden Memory with Graphify AST knowledge graphs."""

    def __init__(self, workspace_path: str | Path):
        self.workspace_path = Path(workspace_path).resolve()
        self.graph_dir = self.workspace_path / DEFAULT_OUT_DIR
        self.graph_file = self.graph_dir / "graph.json"

    def is_available(self) -> bool:
        """Check if graphify CLI is available on the system."""
        return Path(GRAPHIFY_BIN).exists() and os.access(GRAPHIFY_BIN, os.X_OK)

    def is_indexed(self) -> bool:
        """Check if the workspace has an active graph.json."""
        return self.graph_file.exists() and self.graph_file.stat().st_size > 0

    def update_graph(self, force: bool = False, no_cluster: bool = True) -> dict[str, Any]:
        """Run graphify update on the workspace to extract deterministic AST knowledge graph."""
        if not self.is_available():
            return {"ok": False, "error": f"graphify binary not found at {GRAPHIFY_BIN}"}

        cmd = [GRAPHIFY_BIN, "update", str(self.workspace_path)]
        if no_cluster:
            cmd.append("--no-cluster")
        if force:
            cmd.append("--force")

        try:
            res = subprocess.run(
                cmd,
                cwd=str(self.workspace_path),
                capture_output=True,
                text=True,
                timeout=120,
            )
            success = res.returncode == 0
            stats = self.get_graph_stats() if success else {}
            return {
                "ok": success,
                "stdout": res.stdout[:500],
                "stderr": res.stderr[:500] if not success else "",
                "stats": stats,
            }
        except Exception as exc:
            log.exception("graphify update failed for %s", self.workspace_path)
            return {"ok": False, "error": str(exc)}

    def get_graph_stats(self) -> dict[str, Any]:
        """Read summary stats from the graph.json file."""
        if not self.is_indexed():
            return {"indexed": False, "node_count": 0, "edge_count": 0}

        try:
            data = json.loads(self.graph_file.read_text(encoding="utf-8"))
            nodes = data.get("nodes", [])
            edges = data.get("edges", [])
            file_types = {}
            for n in nodes:
                ft = n.get("file_type", "unknown")
                file_types[ft] = file_types.get(ft, 0) + 1
            return {
                "indexed": True,
                "node_count": len(nodes),
                "edge_count": len(edges),
                "file_types": file_types,
                "graph_path": str(self.graph_file),
            }
        except Exception as exc:
            return {"indexed": False, "error": str(exc)}

    def query_subgraph(self, query: str, max_nodes: int = 6) -> dict[str, Any]:
        """Find relevant nodes in the graph and return 1-hop connections with high token density."""
        if not self.is_indexed():
            return {"ok": False, "error": "Knowledge graph not built yet. Run update_graph() first."}

        try:
            data = json.loads(self.graph_file.read_text(encoding="utf-8"))
        except Exception as exc:
            return {"ok": False, "error": f"Failed to parse graph.json: {exc}"}

        nodes = data.get("nodes", [])
        edges = data.get("edges", [])

        # Build index for fast lookup
        node_map = {n["id"]: n for n in nodes}
        edge_map: dict[str, list[dict]] = {}
        for e in edges:
            src, tgt = e.get("source"), e.get("target")
            if src:
                edge_map.setdefault(src, []).append(e)
            if tgt and tgt != src:
                edge_map.setdefault(tgt, []).append(e)

        # Keyword match query tokens
        query_words = set(re.findall(r"[a-z0-9_-]{2,}", query.lower()))
        scored_nodes = []

        for n in nodes:
            nid = n.get("id", "").lower()
            label = n.get("label", "").lower()
            source = n.get("source_file", "").lower()
            score = 0
            for w in query_words:
                if w in nid:
                    score += 3
                if w in label:
                    score += 2
                if w in source:
                    score += 1
            if score > 0:
                scored_nodes.append((score, n))

        scored_nodes.sort(key=lambda x: x[0], reverse=True)
        top_nodes = [item[1] for item in scored_nodes[:max_nodes]]

        # Build concise context block
        context_lines = []
        for n in top_nodes:
            nid = n["id"]
            lbl = n.get("label", nid)
            src = f"{n.get('source_file', '')}:{n.get('source_location', '')}"
            ft = n.get("file_type", "symbol")
            related = edge_map.get(nid, [])[:4]
            rel_strs = []
            for r in related:
                other = r.get("target") if r.get("source") == nid else r.get("source")
                rel_kind = r.get("relation", "connected")
                rel_strs.append(f"{rel_kind} -> {other}")

            conn_summary = f" ({', '.join(rel_strs)})" if rel_strs else ""
            context_lines.append(f"- [{ft}] {lbl} ({src}){conn_summary}")

        context_block = "\n".join(context_lines)
        return {
            "ok": True,
            "matched_count": len(top_nodes),
            "context_block": context_block,
            "nodes": top_nodes,
        }

    def explain_symbol(self, symbol_id: str) -> dict[str, Any]:
        """Call graphify explain <symbol_id> to get plain-language structure."""
        if not self.is_available():
            return {"ok": False, "error": "graphify binary not found"}

        cmd = [GRAPHIFY_BIN, "explain", symbol_id, "--graph", str(self.graph_file)]
        try:
            res = subprocess.run(
                cmd,
                cwd=str(self.workspace_path),
                capture_output=True,
                text=True,
                timeout=30,
            )
            return {
                "ok": res.returncode == 0,
                "output": res.stdout.strip(),
                "error": res.stderr.strip() if res.returncode != 0 else "",
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def calculate_token_savings(self, raw_files_byte_size: int, graph_context_tokens: int) -> dict[str, Any]:
        """Estimate token savings vs naive raw file dumping.

        Rule of thumb: ~4 characters per token in code/prose.
        """
        raw_tokens = max(1, raw_files_byte_size // 4)
        savings_tokens = max(0, raw_tokens - graph_context_tokens)
        reduction_ratio = round(raw_tokens / max(1, graph_context_tokens), 1)
        reduction_pct = round((1.0 - (graph_context_tokens / max(1, raw_tokens))) * 100, 1)

        return {
            "naive_raw_tokens": raw_tokens,
            "graph_tokens": graph_context_tokens,
            "tokens_saved": savings_tokens,
            "reduction_ratio": f"{reduction_ratio}x",
            "token_reduction_percent": f"{reduction_pct}%",
        }
