"""remember(...) and due(...) in notes are applied once each; private parts, code and the add-ons never are."""
from datetime import date
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
import notes_directives  # noqa: E402


class DirectivesTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.vault = Path(tmp.name) / 'vault'
        (self.vault / 'school').mkdir(parents=True)
        (self.vault / '_assimilis').mkdir()
        (self.vault / '.obsidian').mkdir()
        self.state = Path(tmp.name) / 'state' / 'applied.json'
        self.note = self.vault / 'school' / 'COMP2140.md'
        self.note.write_text('# COMP2140\nremember(my COMP2140 group is Ana and Kemar)\n'
                             'due(Nov 20 3pm, COMP2140 assignment 2)\n'
                             'private()\nremember(secret thing)\ndue(Nov 21, secret meeting)\nend()\n'
                             'not private: due(friday, Lab report)\n'
                             '```python\nremember("code")\n```\n')
        (self.vault / '_assimilis' / 'Lab.md').write_text('remember(add-on text)\n')
        (self.vault / '.obsidian' / 'x.md').write_text('remember(hidden)\n')
        (self.vault / 'CONFIG.md').write_text('remember(settings)\n')
        self.memory, self.hes = [], []

    def fake_memory(self, message):
        self.memory.append(message)
        return dict(ok=True)

    def fake_hes(self, ops, wait=0):
        self.hes.extend(ops)
        return dict(ok=True)

    def run_apply(self, **kw):
        return notes_directives.apply(self.vault, self.state, memory=self.fake_memory, hes=self.fake_hes,
                                      today=date(2026, 11, 3), **kw)

    def test_applies_each_call_once_and_skips_private_code_and_add_ons(self):
        report = self.run_apply()
        self.assertEqual([(r['verb'], r['ok']) for r in report], [('remember', True), ('due', True), ('due', True)])
        self.assertEqual(self.memory, [dict(op='learn', text='```remember\nmy COMP2140 group is Ana and Kemar\n```')])
        self.assertEqual(self.hes, [
            dict(op='checkin', text='Due: COMP2140 assignment 2', date='2026-11-20', at='15:00', module='study'),
            dict(op='checkin', text='Due: Lab report', date='2026-11-06', at='09:00', module='study')])
        self.assertEqual(self.run_apply(), [], 'nothing is applied twice')
        self.note.write_text(self.note.read_text() + 'remember(a new fact)\n')
        self.assertEqual([r['what'] for r in self.run_apply()], [['a new fact']])

    def test_dry_run_changes_nothing(self):
        self.assertEqual(len(self.run_apply(dry_run=True)), 3)
        self.assertEqual((self.memory, self.hes), ([], []))
        self.assertFalse(self.state.exists())

    def test_a_failure_is_retried_next_time(self):
        notes_directives.apply(self.vault, self.state, memory=lambda m: dict(ok=False, error='down'),
                               hes=lambda ops, wait=0: None, today=date(2026, 11, 3))
        self.assertEqual(len(self.run_apply()), 3)

    def test_hes_spool_request_shape(self):
        with tempfile.TemporaryDirectory() as spool:
            self.assertIsNone(notes_directives.send_hes([dict(op='checkin', text='x', at='09:00')], spool=spool))
            [request] = list(Path(spool).glob('*.json'))
            self.assertEqual(json.loads(request.read_text()), dict(kind='hes', action='ops', ops=[dict(op='checkin', text='x', at='09:00')]))
            self.assertEqual(request.stat().st_mode & 0o777, 0o600)


if __name__ == '__main__':
    unittest.main()
