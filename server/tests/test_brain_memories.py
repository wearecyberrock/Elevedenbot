"""DAOP Phase 7, slice 3: every dot is a real memory or object, and you can search and fly to it.

A memory store in the galaxy opens into its memories, one dot each, read from /api/world/memory (search, up to
200, the server's own limit). A search box flies to the best-matching dot and selects it. Objects, tools, stores and
chats already open on double-click (sysmapAct).
"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JS = (ROOT / 'server' / 'static' / 'assimilis-notes.js').read_text(encoding='utf-8')

SCRIPT = r"""
const src = require('fs').readFileSync(process.argv[1], 'utf8');
const start = src.indexOf('  const smExcerpt = ');
const end = src.indexOf('  function sysmapBuildGraph(obj) {', start);
const { smExcerpt, smFind, smFlyTo } = new Function(src.slice(start, end) + '\nreturn { smExcerpt, smFind, smFlyTo };')();
const nodes = [{ id: 'core', label: 'Assimilis', x: 0, y: 0 }, { id: 'a', label: 'Customer notes', x: 300, y: -120 },
  { id: 'b', label: 'Notes', x: -50, y: 80 }, { id: 'c', label: 'My notes about customers', x: 10, y: 10 },
  { id: 'm', label: 'Lee asked about…', info: 'fact: Lee asked about the Tuesday delivery window', x: 5, y: 5 }];
const rt = { nodes, zoom: 0.4, panX: 0, panY: 0 };
const out = {};
out.best = smFind(rt, 'notes').id;          // starts with wins, then the shortest
out.contains = smFind(rt, 'customer').id;
out.text = smFind(rt, 'tuesday').id;         // a memory is found by its words, not just its short label
out.none = smFind(rt, 'zebra');
out.empty = smFind(rt, '  ');
smFlyTo(rt, nodes[1], 1.2);
out.fly = [rt.zoom, rt.panX, rt.panY, rt.userMoved];
out.ex = [smExcerpt('  short   text '), smExcerpt('x'.repeat(60)).length, smExcerpt('')];
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class BrainSearchTests(unittest.TestCase):
    def test_search_flies_to_the_best_match_and_memories_get_short_labels(self):
        run = subprocess.run(['node', '-e', SCRIPT, str(ROOT / 'server' / 'static' / 'assimilis-notes.js')],
                             capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        out = json.loads(run.stdout.strip().splitlines()[-1])
        self.assertEqual(out['best'], 'b')
        self.assertEqual(out['contains'], 'a')
        self.assertEqual(out['text'], 'm')
        self.assertIsNone(out['none'])
        self.assertIsNone(out['empty'])
        self.assertEqual(out['fly'], [1.2, -360, 144, True])                 # centred on the dot
        self.assertEqual(out['ex'], ['short text', 40, 'Memory'])


class BrainMemoryWiringTests(unittest.TestCase):
    def method(self, name):
        start = JS.index('    ' + name)
        return JS[start:JS.index('\n    },\n', start)]

    def test_a_store_opens_into_its_memories(self):
        enter = self.method('async sysmapEnter(id, nodeId) {')
        self.assertIn("op: 'search', store: n.storeId, query: '', limit: 200", enter)    # the server's own limit
        self.assertIn('entries: (r && r.entries) || []', enter)
        self.assertIn('rt.entered = null', enter)                                       # the same button closes it
        build = JS[JS.index('  function sysmapBuildGraph(obj) {'):JS.index('  // Repulsion between the dots')]
        self.assertIn("id: 'mem:' + rt.entered.store + ':' + e.id", build)
        self.assertIn('parent: home.id', build)
        self.assertIn("kind: 'leaf'", build[build.index('if (rt.entered)'):])          # counted against the cap
        self.assertIn('storeId: o.storeId', build)                                      # canvas stores open too

    def test_the_detail_panel_and_toolbar_offer_it(self):
        detail = JS[JS.index('  function sysmapDetailHtml(obj) {'):JS.index('  function sysmapRecentHtml() {')]
        self.assertIn("'Hide its memories' : 'Show its memories'", detail)
        body = JS[JS.index('  function buildSysmapBodyHtml(obj) {'):JS.index('  function updateSysmapChrome(obj) {')]
        self.assertIn('class="sm-search" type="search"', body)
        self.assertIn("AssimilisWorld.sysmapFind('${jsStr(obj.id)}',this.value)", body)
        self.assertIn('aria-label="Find a star and fly to it"', body)


if __name__ == '__main__':
    unittest.main()
