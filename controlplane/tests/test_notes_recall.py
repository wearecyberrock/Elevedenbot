"""Your vault notes in Assimilis memory recall: passages by meaning and words, cached, never kept as facts."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
import notes_recall  # noqa: E402

MODEL = Path('/var/lib/assimilis-controlplane/models/potion-base-8M')


class FakeMeaning:
    """Two-dimensional 'meaning': networking vs. food, enough to test thresholds without the model."""
    def vector(self, text):
        t = text.lower()
        net = sum(t.count(w) for w in ('tcp', 'network', 'packet', 'handshake', 'router'))
        food = sum(t.count(w) for w in ('dinner', 'rice', 'chicken', 'cook'))
        if not net and not food:
            return None
        n = (net ** 2 + food ** 2) ** 0.5
        return (net / n, food / n)


class NotesRecallTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.vault = Path(tmp.name) / 'assimilis-memory'
        (self.vault / 'school' / 'COMP2190').mkdir(parents=True)
        (self.vault / '.obsidian').mkdir()
        (self.vault / 'school' / 'COMP2190' / 'Week 3.md').write_text(
            '---\ntags: [comp2190]\n---\n# Week 3\n\n## Handshake\nTCP opens a connection with a handshake: SYN, SYN-ACK, ACK. '
            'See [[Week 2|last week]] and ![[board.png]].\n\n## Routers\nA router forwards each packet by its address.\n', encoding='utf-8')
        (self.vault / 'Recipes.md').write_text('# Rice\nCook the rice and chicken for dinner on Sunday.\n', encoding='utf-8')
        (self.vault / '.obsidian' / 'notes.md').write_text('# Hidden\nTCP handshake in settings\n', encoding='utf-8')
        self.cache = Path(tmp.name) / 'index.json'

    def recall(self, meaning=None):
        return notes_recall.NotesRecall(self.vault, model_dir=Path('/nonexistent'), cache_path=self.cache, meaning=meaning)

    def test_passages_drop_frontmatter_and_embeds_and_keep_link_text(self):
        parts = notes_recall.passages('Week 3', (self.vault / 'school/COMP2190/Week 3.md').read_text())
        self.assertEqual([p['heading'] for p in parts], ['Handshake', 'Routers'])
        self.assertIn('See last week and .', parts[0]['text'])
        self.assertNotIn('tags:', parts[0]['text'])

    def test_meaning_finds_the_right_passage_and_skips_unrelated_and_hidden_notes(self):
        r = self.recall(FakeMeaning())
        found = r.search('how does the tcp handshake work')
        self.assertEqual([(f['path'], f['heading']) for f in found][:1], [('school/COMP2190/Week 3.md', 'Handshake')])
        self.assertNotIn('Recipes.md', [f['path'] for f in found])
        self.assertTrue(all(not f['path'].startswith('.obsidian') for f in found))
        self.assertEqual(r.search('hello there'), [])

    def test_without_the_model_words_still_match(self):
        r = self.recall(False)
        found = r.search('rice chicken dinner')
        self.assertEqual([f['path'] for f in found], ['Recipes.md'])
        self.assertEqual(r.search('chicken'), [], 'one shared word is not enough')

    def test_the_index_is_cached_and_only_changed_notes_are_read_again(self):
        r = self.recall(FakeMeaning())
        self.assertEqual(r.refresh(), 2)
        self.assertEqual(r.refresh(), 0)
        again = self.recall(FakeMeaning())
        self.assertEqual(again.refresh(), 0, 'a new process reuses the cache')
        self.assertEqual(oct(os.stat(self.cache).st_mode & 0o777), '0o600')
        note = self.vault / 'Recipes.md'
        note.write_text('# Rice\nCook rice for dinner.\nNow with a network router too.\n', encoding='utf-8')
        os.utime(note, ns=(1, 10 ** 18))
        self.assertEqual(again.refresh(), 1)
        note.unlink()
        self.assertEqual(again.refresh(), 1)
        self.assertNotIn('Recipes.md', json.loads(self.cache.read_text())['files'])

    def test_block_says_these_are_notes(self):
        block = notes_recall.block([dict(path='school/COMP2190/Week 3.md', heading='Handshake', text='SYN, SYN-ACK, ACK', score=1)])
        self.assertTrue(block.startswith('From your notes'))
        self.assertIn('- school/COMP2190/Week 3 › Handshake: SYN, SYN-ACK, ACK', block)
        self.assertEqual(notes_recall.block([]), '')

    @unittest.skipUnless((MODEL / 'model.safetensors').exists(), 'the meaning model is installed on the server only')
    def test_the_real_model_matches_close_wording(self):
        # A small static model: it links close wordings, not distant paraphrases.
        r = notes_recall.NotesRecall(self.vault, model_dir=MODEL, cache_path=self.cache)
        self.assertEqual([(f['path'], f['heading']) for f in r.search('how does a tcp connection start')][:1],
                         [('school/COMP2190/Week 3.md', 'Handshake')])
        self.assertEqual(r.search('what time is it'), [])


class NoteLanguageRecallTests(unittest.TestCase):
    """Private parts are never recalled, compact() parts shrink once due, and the add-on pages are not notes."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.vault = Path(tmp.name) / 'assimilis-memory'
        (self.vault / '_assimilis').mkdir(parents=True)
        (self.vault / '_assimilis' / 'Lab.md').write_text('# Lab\nTCP handshake router packet code here\n')
        (self.vault / 'CONFIG.md').write_text('# Settings\nTCP handshake router packet config\n')
        self.note = self.vault / 'Networks.md'
        self.note.write_text('# Handshake\nTCP opens a connection with a handshake and a router forwards each packet.\n'
                             'My router password hint is private(the blue dog) ok\n'
                             '# Long proof\ncompact(1h, the result only)\n' + 'The packet handshake proof goes on and on. ' * 20 + '\n')
        self.cache = Path(tmp.name) / 'index.json'

    def recall(self):
        return notes_recall.NotesRecall(self.vault, model_dir=Path('/nonexistent'), cache_path=self.cache, meaning=None)

    def everything(self, r):
        r.refresh()
        return {rel: ' '.join(p['text'] for p in e['passages']) for rel, e in r.files.items()}

    def test_add_ons_and_settings_are_not_notes(self):
        self.assertEqual(list(self.everything(self.recall())), ['Networks.md'])

    def test_private_parts_are_never_recalled(self):
        text = self.everything(self.recall())['Networks.md']
        self.assertNotIn('blue dog', text)
        self.assertIn('My router password hint is ok', text)

    def test_compact_parts_shrink_once_due_without_the_file_changing(self):
        r = self.recall()
        fresh = self.everything(r)['Networks.md']
        self.assertGreater(fresh.count('goes on and on'), 10, 'not due yet: recalled in full')
        self.assertIsNotNone(r.files['Networks.md']['recheck'])
        two_hours_ago = self.note.stat().st_mtime - 7200
        os.utime(self.note, (two_hours_ago, two_hours_ago))
        later = self.everything(r)['Networks.md']
        self.assertIn('(compacted: use only the result only)', later)
        self.assertLess(len(later), len(fresh) / 2)


if __name__ == '__main__':
    unittest.main()
