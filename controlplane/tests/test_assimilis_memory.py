"""Assimilis Agent OS Prime, Stage 7: workspace memory and the Assimilis Memory Language."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assimilis_memory
from assimilis_memory import WorkspaceMemory


class FakeMeaning:
    """Stands in for the meaning model: words in the same group mean the same thing."""
    GROUPS = [{'bill', 'invoice', 'invoices', 'pay', 'charge'}, {'office', 'located', 'address', 'portmore', 'kingston'}]

    def similar(self, a, b):
        wa, wb = set(a.lower().replace('?', ' ').split()), set(b.lower().split())
        if a.lower() == b.lower():
            return 1.0
        if 'office' in wa and 'office' in wb:
            return 0.9
        return 0.8 if any(wa & g and wb & g for g in self.GROUPS) else 0.05


def full(block):
    """The facts given in full (before the headline index)."""
    return block.split('Also in memory')[0]


class MemoryLanguageTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(assimilis_memory.GraphifyMemoryAdapter, 'is_indexed', return_value=False)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.memory = WorkspaceMemory(Path(self.tmp.name) / 'memory')

    def tearDown(self):
        self.tmp.cleanup()

    def test_remember_block_tags_and_always_pin(self):
        self.memory.save_settings('acme', {'review': True})
        reply, steps = self.memory.learn_steps('acme', 'Done.\n```remember\nPrices are in JMD. #always #pricing\n- We open at 9 #hours\n```')
        self.assertEqual(reply, 'Done.')
        self.assertEqual(len(steps), 2)
        waiting = {c['content']: c['tags'] for c in self.memory.items('acme')['candidates']}
        self.assertEqual(waiting, {'Prices are in JMD.': ['always', 'pricing'], 'We open at 9': ['hours']})
        self.assertEqual(self.memory.recall('acme', 'anything at all'), '', 'candidates never reach the prompt')
        for item in self.memory.items('acme')['candidates']:
            self.memory.keep('acme', item['id'])
        block, steps = self.memory.recall_steps('acme', 'unrelated question about shipping')
        self.assertIn('Prices are in JMD.', full(block), '#always is given on every turn')
        self.assertNotIn('We open at 9', full(block))
        self.assertIn('- We open at 9', block.split('Also in memory')[1], 'other kept facts are listed as headlines')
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
        found = self.memory.recall_full('acme', 'The business address')
        self.assertEqual(found['count'], 0, 'address is not a plural of addres')
        self.assertTrue(found['block'].startswith('Also in memory'), 'it is still listed as a headline')
        self.assertEqual(WorkspaceMemory(Path(self.tmp.name) / 'empty').recall('acme', 'anything'), '', 'nothing kept, nothing sent')

    def test_workspaces_are_separate_and_names_are_checked(self):
        self.memory.add('acme', 'Acme sells shoes', source='person', trusted=True)
        self.assertEqual(self.memory.items('other')['facts'], [])
        with self.assertRaises(ValueError):
            self.memory.items('../etc')
        with self.assertRaises(LookupError):
            self.memory.forget('other', self.memory.items('acme')['facts'][0]['id'])
        stages = self.memory.trace('acme')['stages']
        self.assertIn('assimilating', stages)



class MeaningIndexWhyTests(unittest.TestCase):
    """Recall by meaning, the headline index, reasons (why:) and replace-or-keep-both."""

    def setUp(self):
        patcher = patch.object(assimilis_memory.GraphifyMemoryAdapter, 'is_indexed', return_value=False)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.memory = WorkspaceMemory(Path(self.tmp.name) / 'memory', meaning=FakeMeaning())

    def tearDown(self):
        self.tmp.cleanup()

    def test_meaning_finds_a_fact_that_shares_no_word(self):
        self.memory.add('acme', 'Invoices go out in JMD', source='person', trusted=True)
        self.memory.add('acme', 'Deliveries go out on Fridays', source='person', trusted=True)
        found = self.memory.recall_full('acme', 'How should I bill BURMONTE?')
        self.assertEqual(found['count'], 1)
        self.assertIn('Invoices go out in JMD', full(found['block']))
        self.assertNotIn('Deliveries', full(found['block']))
        self.assertIn('by words and meaning', found['steps'][0]['message'])
        words_only = WorkspaceMemory(Path(self.tmp.name) / 'words', model_dir=Path(self.tmp.name) / 'no-model')
        words_only.add('acme', 'Invoices go out in JMD', source='person', trusted=True)
        self.assertIsNone(words_only.meaning(), 'no model installed: memory still works on words')
        self.assertEqual(words_only.recall_full('acme', 'How should I bill BURMONTE?')['count'], 0)
        self.assertIn('by words', words_only.recall_full('acme', 'x')['steps'][0]['message'])

    def test_index_lists_the_rest_within_a_budget(self):
        for n in range(45):
            self.memory.add('acme', 'Supplier number %d delivers crate type %d on schedule %d' % (n, n, n), source='person', trusted=True)
        found = self.memory.recall_full('acme', 'What is the weather?')
        self.assertEqual(found['count'], 0)
        index = found['block'].split('\n')[1:]
        self.assertTrue(0 < len(index) == found['listed'] <= assimilis_memory.INDEX_LINES)
        self.assertLessEqual(sum(len(line) - 2 for line in index), assimilis_memory.INDEX_CHARS)
        self.assertIn('retrieval', [s['stage'] for s in found['steps']])

    def test_why_travels_with_the_fact(self):
        _, steps = self.memory.learn_steps('acme', 'Sure.\n```remember\nNever message clients on Sundays #always\nwhy: they complained about weekend texts\nWHY: a second reason is ignored\n```')
        [fact] = self.memory.items('acme')['facts']
        self.assertEqual((fact['content'], fact['why'], fact['tags'], fact['learned']),
                         ('Never message clients on Sundays', 'they complained about weekend texts', ['always'], True))
        self.assertTrue(steps[0]['message'].startswith('Learned: '))
        block = self.memory.recall('acme', 'Text the customer now')
        self.assertIn('- Never message clients on Sundays (why: they complained about weekend texts)', block)
        added = self.memory.add('acme', 'Quotes use the blue letterhead', source='person', trusted=True, why='  brand   rules ')
        self.assertEqual(added['why'], 'brand rules')
        for bad in ('x' * 301, 'password: hunter2', 7):
            with self.assertRaises(ValueError):
                self.memory.add('acme', 'Another fact', source='person', trusted=True, why=bad)

    def test_learned_facts_are_kept_at_once_and_can_be_undone(self):
        old = self.memory.add('acme', 'The office is in Portmore', source='person', trusted=True)
        _, steps = self.memory.learn_steps('acme', 'Noted.\n```remember\nThe office is in Kingston now\nWe sell shoes\n```')
        self.assertTrue(steps[0]['message'].startswith('Learned a change (was: The office is in Portmore)'))
        facts = {f['content']: f for f in self.memory.items('acme')['facts']}
        self.assertEqual(set(facts), {'The office is in Kingston now', 'We sell shoes'}, 'no approval needed; the old fact is retired')
        self.assertEqual(facts['The office is in Kingston now']['was'], dict(id=old['id'], content='The office is in Portmore'))
        self.assertIn('Kingston', self.memory.recall('acme', 'Where is the office?'))
        undone = self.memory.undo('acme', facts['The office is in Kingston now']['id'])
        self.assertEqual(undone['restored']['content'], 'The office is in Portmore')
        self.assertEqual({f['content'] for f in self.memory.items('acme')['facts']}, {'The office is in Portmore', 'We sell shoes'})
        with self.assertRaises(ValueError):
            self.memory.undo('acme', old['id'])
        undone = self.memory.undo('acme', facts['We sell shoes']['id'])
        self.assertIsNone(undone['restored'])
        self.assertEqual(self.memory.items('acme')['candidates'], [])
        self.assertEqual(self.memory.items('acme')['settings'], dict(review=False))
        for bad in ({'review': 'yes'}, {}, {'review': True, 'x': 1}, None):
            with self.assertRaises(ValueError):
                self.memory.save_settings('acme', bad)

    def test_a_changed_fact_is_offered_as_its_replacement(self):
        self.memory.save_settings('acme', {'review': True})
        old = self.memory.add('acme', 'The office is in Portmore', source='person', trusted=True)
        _, steps = self.memory.learn_steps('acme', 'Noted.\n```remember\nThe office is in Kingston now\n```')
        self.assertTrue(steps[0]['message'].startswith('Proposed a change'))
        [candidate] = self.memory.items('acme')['candidates']
        self.assertEqual(candidate['replaces'], dict(id=old['id'], content='The office is in Portmore'))
        kept = self.memory.keep('acme', candidate['id'])
        self.assertNotIn('replaces', kept)
        self.assertEqual([f['content'] for f in self.memory.items('acme')['facts']], ['The office is in Kingston now'])
        self.assertIn('Replaced the older memory with this one', [e['message'] for e in self.memory.trace('acme')['events']])
        # Keep both: an unrelated-looking change stays beside the old fact.
        self.memory.learn_steps('acme', 'ok\n```remember\nThe office is in Spanish Town on Mondays\n```')
        [candidate] = self.memory.items('acme')['candidates']
        self.memory.keep('acme', candidate['id'], replace=False)
        self.assertEqual(len(self.memory.items('acme')['facts']), 2)
        # The person's own words are never treated as a replacement, and unrelated proposals are plain proposals.
        self.memory.add('acme', 'The office is in Ocho Rios', source='person', trusted=True)
        self.assertEqual(len(self.memory.items('acme')['facts']), 3)
        self.memory.learn_steps('acme', 'ok\n```remember\nWe sell shoes\n```')
        self.assertNotIn('replaces', self.memory.items('acme')['candidates'][0])

    def test_without_the_model_near_identical_wording_still_counts_as_a_change(self):
        memory = WorkspaceMemory(Path(self.tmp.name) / 'plain', model_dir=Path(self.tmp.name) / 'no-model')
        memory.add('acme', 'Invoices go out in JMD every month', source='person', trusted=True)
        memory.learn_steps('acme', 'ok\n```remember\nInvoices go out in USD every month\n```')
        [fact] = memory.items('acme')['facts']
        self.assertEqual((fact['content'], fact['was']['content']), ('Invoices go out in USD every month', 'Invoices go out in JMD every month'))


if __name__ == '__main__':
    unittest.main()
