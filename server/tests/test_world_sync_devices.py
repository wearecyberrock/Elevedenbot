"""DAOP 6.2, sync's first slice: two stand-in devices edit the same canvas, one of them offline, and both end up
with the same canvas, with nothing lost (docs/SYNC.md).

Each device runs the World's own merge code (the "Sync merge" block of static/assimilis-notes.js, in Node) and saves
through the real server code (api/world_canvas.py). The device's steps mirror the World's scheduleServerSync and
pullServerCanvas: save with the copy it last agreed on; when the server refuses (409), fetch, reconcile and save again.
"""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JS = (ROOT / 'server' / 'static' / 'assimilis-notes.js').read_text(encoding='utf-8')

BRIDGE = r'''
const src = require('fs').readFileSync(process.argv[1], 'utf8');
const keys = src.match(/const SYNC_KEYS = \[[^\]]*\];/)[0];
const start = src.indexOf('  // ---- Sync merge (DAOP 6.2');
const end = src.indexOf('  // ---- Sync merge: end.');
const api = new Function(keys + src.slice(start, end) +
  'return { syncBaseOf, reconcileCanvas, differsFromBase, sameLists, stampEdits };')();
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { fn, args } = JSON.parse(line);
  let out;
  try { out = { ok: api[fn](...args) }; } catch (e) { out = { error: String(e && e.stack || e) }; }
  process.stdout.write(JSON.stringify(out) + '\n');
});
'''


class Bridge:
    """The World's merge functions, running in Node."""

    def __init__(self):
        self.proc = subprocess.Popen(['node', '-e', BRIDGE, str(ROOT / 'server' / 'static' / 'assimilis-notes.js')],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def __call__(self, fn, *args):
        self.proc.stdin.write(json.dumps({'fn': fn, 'args': list(args)}) + '\n')
        self.proc.stdin.flush()
        out = json.loads(self.proc.stdout.readline())
        if 'error' in out:
            raise AssertionError(out['error'])
        return out['ok']

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)
        self.proc.stdout.close()
        self.proc.stderr.close()


class Device:
    """One Assimilis (a browser, the desktop app or a phone): its own canvas and its own agreed copy."""

    def __init__(self, name, test):
        self.name, self.t = name, test
        self.canvas = {'objects': [], 'wires': [], 'groups': [], 'ink': [], 'savedAt': 0}
        self.base = None
        self.pending = None
        self.online = True
        self.kept_both = []
        self.stamps = True          # False: a World from before edit times (it saves no stamps)

    # Editing: every local save stamps what changed and queues the latest canvas for the server (the World's
    # saveWorld and scheduleServerSync).
    def edit(self, change):
        change(self.canvas)
        now = self.t.now()
        if self.stamps:
            self.canvas = self.t.bridge('stampEdits', self.canvas, now)
        self.canvas['savedAt'] = now
        self.pending = json.dumps(self.canvas)

    def obj(self, oid):
        return next((o for o in self.canvas['objects'] if o['id'] == oid), None)

    def sync(self):
        """Rounds until this device has nothing left to send: what its timer and its 20-second poll do."""
        for _ in range(6):
            if not self.online:
                return
            if self.pending:
                job, self.pending = self.pending, None
                saved_at = json.loads(job)['savedAt']
                res, status = self.t.server({'op': 'put', 'id': 'default', 'data': job, 'saved_at': saved_at,
                                             'base_saved_at': self.base['savedAt'] if self.base else 0})
                if status == 200:
                    self.base = self.t.bridge('syncBaseOf', json.loads(job), res['saved_at'])
                    continue
                self.t.assertEqual(status, 409, res)
            self.pull()
            if not self.pending:
                return
        raise AssertionError(f'{self.name} never settled')

    def pull(self):
        res, _ = self.t.server({'op': 'get', 'id': 'default'})
        if not isinstance(res.get('data'), str):
            if self.canvas['objects']:
                self.pending = json.dumps(self.canvas)
            return
        remote_at = res['saved_at']
        if self.base and remote_at <= self.base['savedAt']:
            if not self.pending and self.t.bridge('differsFromBase', self.canvas, self.base):
                self.pending = json.dumps(self.canvas)          # changes made offline, perhaps before a reload
            return
        r = self.t.bridge('reconcileCanvas', self.canvas, json.loads(res['data']), self.base, remote_at, self.t.now())
        self.canvas, self.base = r['merged'], r['base']
        self.kept_both += [c['key'] for c in r['conflicts']]
        if r['push']:
            self.pending = json.dumps(self.canvas)


def note(oid, text, **extra):
    return dict({'id': oid, 'type': 'note', 'title': oid, 'text': text, 'x': 0, 'y': 0, 'w': 300, 'h': 200}, **extra)


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class TwoDeviceSyncTests(unittest.TestCase):
    def setUp(self):
        import os
        import tempfile
        from api import world_canvas
        self.tmp = tempfile.mkdtemp(prefix='assimilis-sync-')
        self._env = os.environ.get('ASSIMILIS_WORLD_CANVAS_DIR')
        os.environ['ASSIMILIS_WORLD_CANVAS_DIR'] = self.tmp
        self.server = world_canvas.handle
        self.bridge = Bridge()
        self.clock = 1_000_000
        self.a, self.b = Device('laptop', self), Device('phone', self)
        # Both start from the same synced canvas.
        self.a.edit(lambda c: c['objects'].extend([note('n1', 'first'), note('n2', 'second'), note('n3', 'third')]))
        self.a.sync()
        self.b.sync()
        self.assertSame()

    def tearDown(self):
        import os
        self.bridge.close()
        shutil.rmtree(self.tmp, ignore_errors=True)
        if self._env is None:
            os.environ.pop('ASSIMILIS_WORLD_CANVAS_DIR', None)
        else:
            os.environ['ASSIMILIS_WORLD_CANVAS_DIR'] = self._env

    def now(self):
        self.clock += 10
        return self.clock

    def assertSame(self):
        """Both devices and the server hold the same canvas."""
        server = json.loads(self.server({'op': 'get', 'id': 'default'})[0]['data'])
        self.assertTrue(self.bridge('sameLists', self.a.canvas, self.b.canvas), (self.a.canvas, self.b.canvas))
        self.assertTrue(self.bridge('sameLists', self.a.canvas, server))
        if self.a.stamps and self.b.stamps:                       # and the same edit time for every object
            self.assertEqual(self.a.canvas['edits'], self.b.canvas['edits'])
            self.assertEqual(self.a.canvas['edits'], server['edits'])
            self.assertEqual(set(self.a.canvas['edits']['objects']), {o['id'] for o in self.a.canvas['objects']})

    def settle(self):
        for d in (self.a, self.b, self.a, self.b):
            d.sync()
        self.assertSame()

    def test_an_offline_edit_reconciles_when_the_device_is_back(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(text='edited offline on the laptop'))
        self.a.edit(lambda c: c['objects'].append(note('n4', 'made offline')))
        self.a.sync()                                                    # nothing goes out while offline
        self.b.edit(lambda c: c['objects'][1].update(title='renamed on the phone'))
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertEqual(self.a.obj('n1')['text'], 'edited offline on the laptop')
        self.assertEqual(self.a.obj('n2')['title'], 'renamed on the phone')
        self.assertIsNotNone(self.b.obj('n4'))
        self.assertEqual(self.a.kept_both + self.b.kept_both, [])

    def test_changes_to_different_fields_of_one_object_both_stay(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(x=500, y=40))       # moved on the laptop
        self.b.edit(lambda c: c['objects'][0].update(text='rewritten on the phone'))
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertEqual((self.b.obj('n1')['x'], self.b.obj('n1')['text']), (500, 'rewritten on the phone'))
        self.assertEqual(len(self.a.canvas['objects']), 3)               # no copy

    def test_the_same_text_changed_on_both_keeps_both_versions(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(text='the laptop version'))
        self.b.edit(lambda c: c['objects'][0].update(text='the phone version'))     # saved later
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertEqual(self.a.obj('n1')['text'], 'the phone version')           # the newer save stays in place
        copies = [o for o in self.b.canvas['objects'] if o.get('conflictOf') == 'n1']
        self.assertEqual(len(copies), 1)
        self.assertEqual(copies[0]['text'], 'the laptop version')                 # and nothing is lost
        self.assertEqual(copies[0]['title'], 'n1 (other version)')
        self.assertEqual(self.a.kept_both, ['n1'])

    def test_when_both_move_one_object_the_newer_place_wins_without_a_copy(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(x=100))
        self.b.edit(lambda c: c['objects'][0].update(x=900))
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertEqual(self.a.obj('n1')['x'], 900)
        self.assertEqual(len(self.a.canvas['objects']), 3)

    def test_an_edit_beats_a_delete_on_either_side(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'].pop(0))                                  # n1 deleted on the laptop
        self.a.edit(lambda c: c['objects'][0].update(text='n2 edited on the laptop'))
        self.b.edit(lambda c: c['objects'][0].update(text='n1 edited on the phone'))
        self.b.edit(lambda c: c['objects'].pop(1))                                  # n2 deleted on the phone
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertEqual(self.a.obj('n1')['text'], 'n1 edited on the phone')
        self.assertEqual(self.b.obj('n2')['text'], 'n2 edited on the laptop')

    def test_a_delete_of_an_untouched_object_holds(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'].pop(2))                                  # n3 deleted offline
        self.b.edit(lambda c: c['objects'][0].update(text='phone edit'))
        self.b.sync()
        self.a.online = True
        self.settle()
        self.assertIsNone(self.b.obj('n3'))

    def test_offline_edits_kept_through_a_reload_still_go_up(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(text='typed offline, then the tab was closed'))
        self.a.pending = None                                                       # a reload forgets the queue
        self.a.online = True
        self.settle()
        self.assertEqual(self.b.obj('n1')['text'], 'typed offline, then the tab was closed')

    # ---- A per-object edit time (sync's second slice): "newer" is judged for each object, not for each save.
    def test_the_object_edited_later_stays_even_when_the_other_device_saved_last(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(text='the laptop version, typed first'))
        self.b.edit(lambda c: c['objects'][0].update(text='the phone version, typed second'))
        self.b.sync()
        self.a.edit(lambda c: c['objects'][2].update(text='n3, so the laptop saved last'))
        self.assertGreater(self.a.canvas['savedAt'], self.b.canvas['savedAt'])
        self.a.online = True
        self.settle()
        self.assertEqual(self.b.obj('n1')['text'], 'the phone version, typed second')
        copies = [o for o in self.a.canvas['objects'] if o.get('conflictOf') == 'n1']
        self.assertEqual([c['text'] for c in copies], ['the laptop version, typed first'])
        self.assertEqual(self.b.obj('n3')['text'], 'n3, so the laptop saved last')
        # The copy is as old as the version it holds, and n1 is as new as the phone's edit.
        edits = self.a.canvas['edits']['objects']
        self.assertLess(edits[copies[0]['id']]['t'], edits['n1']['t'])

    def test_the_later_move_wins_even_when_the_other_device_saved_last(self):
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(x=100))
        self.b.edit(lambda c: c['objects'][0].update(x=900))             # moved later
        self.b.sync()
        self.a.edit(lambda c: c['objects'][1].update(text='the laptop saves last'))
        self.a.online = True
        self.settle()
        self.assertEqual(self.a.obj('n1')['x'], 900)
        self.assertEqual(len(self.a.canvas['objects']), 3)

    def test_an_edit_time_survives_a_sync_it_had_no_part_in(self):
        self.b.edit(lambda c: c['objects'][0].update(text='phone edit'))
        self.b.sync()
        at = self.b.canvas['edits']['objects']['n1']['t']
        self.a.edit(lambda c: c['objects'][1].update(text='laptop edit, later'))
        self.settle()
        self.assertEqual(self.a.canvas['edits']['objects']['n1']['t'], at)
        self.assertGreater(self.a.canvas['edits']['objects']['n2']['t'], at)

    def test_a_world_from_before_edit_times_falls_back_to_the_newer_save(self):
        self.b.stamps = False
        self.b.canvas.pop('edits', None)                                 # an older World keeps no stamps
        self.a.online = False
        self.a.edit(lambda c: c['objects'][0].update(text='the laptop version'))
        self.b.edit(lambda c: c['objects'][0].update(text='the phone version'))     # saved later, no stamps
        self.b.sync()
        self.a.online = True
        for d in (self.a, self.b, self.a, self.b):
            d.sync()
        self.assertTrue(self.bridge('sameLists', self.a.canvas, self.b.canvas))
        self.assertEqual(self.a.obj('n1')['text'], 'the phone version')
        self.assertEqual(len([o for o in self.a.canvas['objects'] if o.get('conflictOf') == 'n1']), 1)

    def test_a_canvas_saved_before_edit_times_is_not_stamped_as_edited_now(self):
        old = {'objects': [note('n1', 'first')], 'wires': [], 'groups': [], 'ink': [], 'savedAt': 500}
        stamped = self.bridge('stampEdits', old, 9_000)
        self.assertEqual(stamped['edits']['objects']['n1']['t'], 500)    # its last save, not now
        stamped['objects'].append(note('n9', 'new'))
        stamped['objects'][0]['text'] = 'edited'
        again = self.bridge('stampEdits', stamped, 9_500)
        self.assertEqual({k: v['t'] for k, v in again['edits']['objects'].items()}, {'n1': 9_500, 'n9': 9_500})
        self.assertEqual(self.bridge('stampEdits', again, 9_900)['edits'], again['edits'])     # unchanged: same stamps

    def test_the_world_stamps_edits_at_every_save(self):
        save = JS[JS.index('function saveWorld('):JS.index('function saveWorld(') + 700]
        self.assertIn('stampEdits(root, now);', save)
        pull = JS[JS.index('async function pullServerCanvas('):JS.index('function startServerSyncPolling(')]
        self.assertIn('local.edits = r.merged.edits;', pull)

    def test_the_world_retries_when_it_is_back_online(self):
        block = JS[JS.index('function scheduleServerSync('):JS.index('async function pushCanvasNow(')]
        self.assertNotIn('syncFailures > 5) return', block)                         # it never gives up
        self.assertIn('Math.min(60000, 3000 * 2 ** syncFailures)', block)          # it backs off instead
        self.assertIn("window.addEventListener('online', ", JS)
        pull = JS[JS.index('async function pullServerCanvas('):JS.index('function startServerSyncPolling(')]
        self.assertIn('reconcileCanvas(local, remote, base, remoteAt, Date.now())', pull)
        self.assertIn('differsFromBase(rootState(), base)', pull)


if __name__ == '__main__':
    unittest.main()
