import tempfile
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from memory_trace import MemoryTrace


class MemoryTraceTests(unittest.TestCase):
    def test_trace_records_reasoning_compaction_and_assimilation(self):
        trace = MemoryTrace(session_id="demo-session")
        trace.thinking(message="The user asks for memory-aware context.", query="auth session")
        trace.compacting(message="Trim stale context into a compact summary.", items=5)
        trace.merging(message="Merge duplicate facts about session validation.", sources=2)
        trace.assimilating(message="Promote verified security knowledge into long-term memory.", confidence=0.92)
        trace.verifying(message="Validated against unit tests and trust rules.", passed=True)

        self.assertEqual(len(trace.events), 5)
        self.assertEqual(trace.events[0].stage, "thinking")
        self.assertEqual(trace.events[1].stage, "compacting")
        self.assertEqual(trace.events[2].stage, "merging")
        self.assertEqual(trace.events[3].stage, "assimilating")
        self.assertEqual(trace.events[4].stage, "verification")

        summary = trace.summary()
        self.assertEqual(summary["session_id"], "demo-session")
        self.assertGreaterEqual(summary["total_events"], 5)
        self.assertEqual(summary["stages"]["thinking"], 1)
        self.assertEqual(summary["stages"]["compacting"], 1)

    def test_trace_render_shows_user_visible_steps(self):
        trace = MemoryTrace(session_id="render-demo")
        trace.retrieving(message="Select trusted facts from memory graph.", hits=3)
        trace.compacting(message="Summarize the retrieved context.")
        rendered = trace.render()
        self.assertTrue(any("retrieval" in line for line in rendered))
        self.assertTrue(any("compacting" in line for line in rendered))


if __name__ == "__main__":
    unittest.main()
