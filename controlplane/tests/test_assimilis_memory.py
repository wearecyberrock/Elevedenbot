"""Assimilis Agent OS Prime, Stage 7: workspace memory and the Assimilis Memory Language."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from assimilis_memory import WorkspaceMemory


class MemoryLanguageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.memory = WorkspaceMemory(Path(self.tmp.name) / 'memory')

    def tearDown(self):
        self.tmp.cleanup()

    def test_remember_block_tags_and_always_pin(self):
        reply, steps = self.memory.learn_steps('acme', 'Done.\n```remember\nPrices are in JMD. #always #pricing\n- We open at 9 #hours\n```')
        self.assertEqual(reply, 'Done.')
        self.assertEqual(len(steps), 2)
        waiting = {c['content']: c['tags'] for c in self.memory.items('acme')['candidates']}
        self.assertEqual(waiting, {'Prices are in JMD.': ['always', 'pricing'], 'We open at 9': ['hours']})
        self.assertEqual(self.memory.recall('acme', 'anything at all'), '', 'candidates never reach the prompt')
        for item in self.memory.items('acme')['candidates']:
            self.memory.keep('acme', item['id'])
        block, steps = self.memory.recall_steps('acme', 'unrelated question about shipping')
        self.assertIn('Prices are in JMD.', block, '#always is given on every turn')
        self.assertNotIn('We open at 9', block)
        self.assertIn('assimilating', [s['stage'] for s in steps])

    def test_duplicates_merge_and_secrets_are_refused(self):
        first = self.memory.add('acme', 'Delivery on Fridays', source='person', trusted=True)
        again = self.memory.add('acme', 'delivery  on fridays', source='agent', trusted=False)
        self.assertEqual((first['id'], again['version'], again['kept']), (again['id'], 2, True))
        for secret in ('my key is sk-abcdefghijk', 'password: hunter2', 'token ' + 'A' * 48):
            with self.assertRaises(ValueError):
                self.memory.add('acme', secret, source='person', trusted=True)
        _, steps = self.memory.learn_steps('acme', 'ok\n```remember\nkey sk-abcdefghijklmnop\n```')
        self.assertEqual(steps[0]['stage'], 'verification')

    def test_plurals_match(self):
        self.memory.add('acme', 'Invoices go out in JMD', source='person', trusted=True)
        self.assertIn('Invoices go out in JMD', self.memory.recall('acme', 'Draft the invoice for Kingston'))
        self.assertEqual(self.memory.recall('acme', 'The business address'), '', 'address is not a plural of addres')

    def test_workspaces_are_separate_and_names_are_checked(self):
        self.memory.add('acme', 'Acme sells shoes', source='person', trusted=True)
        self.assertEqual(self.memory.items('other')['facts'], [])
        with self.assertRaises(ValueError):
            self.memory.items('../etc')
        with self.assertRaises(LookupError):
            self.memory.forget('other', self.memory.items('acme')['facts'][0]['id'])
        stages = self.memory.trace('acme')['stages']
        self.assertIn('assimilating', stages)


if __name__ == '__main__':
    unittest.main()
