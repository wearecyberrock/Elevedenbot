import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from memory_core import MemoryRegistry
from memory_graph import MemoryGraph


class MemoryCoreTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tmpdir.name)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_registry_creates_persists_and_filters_memory(self):
        registry = MemoryRegistry(self.root / "mem")
        item = registry.create(
            kind="fact",
            source="repo:test",
            content="Authentication is enforced via session validation.",
            tags=["auth", "security", "session"],
            trust=0.9,
            confidence=0.85,
            provenance={"source": "test-fixture"},
        )
        self.assertTrue(item.id.startswith("mem-"))
        self.assertEqual(item.kind, "fact")
        self.assertIn("auth", item.tags)

        list_result = registry.list(kind="fact", tag="security", min_trust=0.8)
        self.assertEqual(len(list_result), 1)
        self.assertEqual(list_result[0].id, item.id)

        reloaded = MemoryRegistry(self.root / "mem")
        self.assertEqual(reloaded.get(item.id).content, item.content)

    def test_registry_versions_memory_and_keeps_lineage(self):
        registry = MemoryRegistry(self.root / "mem")
        item = registry.create(
            kind="fact",
            source="repo:test",
            content="The system stores notes in a private scope.",
            tags=["notes"],
            trust=0.7,
            confidence=0.6,
        )

        updated = registry.version(
            item_id=item.id,
            content="The system stores notes in a private scope and in isolated contexts.",
            tags=["notes", "context"],
            trust=0.8,
            confidence=0.9,
            summary="notes are scoped and context-isolated",
        )

        self.assertEqual(updated.version, item.version + 1)
        self.assertEqual(updated.created_at, item.created_at)
        self.assertEqual(updated.parent_id, item.id)
        self.assertIn("context", updated.tags)

    def test_registry_archives_memory(self):
        registry = MemoryRegistry(self.root / "mem")
        item = registry.create(
            kind="fact",
            source="repo:test",
            content="This entry is archived.",
            tags=["archive"],
        )
        archived = registry.delete(item.id)
        self.assertEqual(archived.state, "archived")
        self.assertEqual(registry.get(item.id).state, "archived")


class MemoryGraphTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tmpdir.name)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_graph_adds_nodes_and_relations(self):
        graph = MemoryGraph(self.root / "graph")
        graph.add_node(node_id="auth_fact", kind="fact", source="repo:test", content="Session validation is required.")
        graph.add_node(node_id="session_code", kind="code", source="repo:test", content="session_cookie() validation route")
        edge = graph.add_edge(source="auth_fact", target="session_code", relation="supports", confidence=0.9, provenance={"reason": "same security domain"})

        self.assertEqual(edge.relation, "supports")
        self.assertIn("session_code", graph.neighbors(node_id="auth_fact", relation="supports"))
        self.assertIn("auth_fact", graph.neighbors(node_id="session_code", relation="supports"))

        results = graph.query(kind="fact")
        self.assertTrue(any(item["id"] == "auth_fact" for item in results))


if __name__ == "__main__":
    unittest.main()
