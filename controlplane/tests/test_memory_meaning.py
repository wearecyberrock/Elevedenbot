"""The meaning model reader: plain-Python Model2Vec, pinned files, safe fallback."""
from array import array
import json
import math
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import memory_meaning
from memory_meaning import Meaning, basic_words

LIVE_MODEL = Path(os.environ.get('ASSIMILIS_MEMORY_MODEL', '/var/lib/assimilis-controlplane/models/' + memory_meaning.MODEL))


def tiny_model(folder, rows):
    """A safetensors table and vocab.txt in the same layout as potion-base-8M."""
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'vocab.txt').write_text(''.join(word + '\n' for word, _ in rows), encoding='utf-8')
    data = array('f', [v for _, vec in rows for v in vec]).tobytes()
    header = json.dumps({'embeddings': {'dtype': 'F32', 'shape': [len(rows), len(rows[0][1])], 'data_offsets': [0, len(data)]}}).encode()
    (folder / 'model.safetensors').write_bytes(struct.pack('<Q', len(header)) + header + data)
    return folder


class MeaningTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.folder = tiny_model(Path(temp.name) / 'model', [
            ('[PAD]', [0, 0, 0]), ('[UNK]', [5, 5, 5]), ('bill', [1, 0, 0]), ('invoice', [0.9, 0.1, 0]),
            ('##s', [0, 0, 0.1]), ('weather', [0, 0, 1]), ('the', [0.01, 0.01, 0.01])])

    def test_word_pieces_vectors_and_similarity(self):
        meaning = Meaning(self.folder, verify=False)
        vocab = {v: k for k, v in meaning.vocab.items()}
        self.assertEqual([vocab[i] for i in meaning.pieces('Invoices!')], ['invoice', '##s'], 'the ! has no piece and is dropped')
        self.assertEqual(meaning.pieces('zzz'), [], 'unknown words never count')
        vec = meaning.vector('the bill')
        self.assertAlmostEqual(math.sqrt(sum(v * v for v in vec)), 1.0, places=5)
        self.assertGreater(meaning.similar('bill', 'Invoices'), 0.9)
        self.assertLess(meaning.similar('bill', 'weather'), 0.1)
        self.assertEqual(meaning.similar('bill', 'qqq'), 0.0, 'a text with no known word matches nothing')
        self.assertIs(meaning.vector('the bill'), vec, 'vectors are cached')

    def test_bert_style_splitting(self):
        self.assertEqual(basic_words("Shakir's  INVOICE,\tdue today\x00!"), ['shakir', "'", 's', 'invoice', ',', 'due', 'today', '!'])

    def test_pinned_checksums_and_fallback(self):
        self.assertIsNone(memory_meaning.load(self.folder), 'files that do not match the pinned checksums are refused')
        self.assertIsNone(memory_meaning.load(self.folder.parent / 'missing'))
        (self.folder / 'model.safetensors').write_bytes(b'\x00' * 8)
        with self.assertRaises(ValueError):
            Meaning(self.folder, verify=False)

    @unittest.skipUnless(os.access(LIVE_MODEL / 'model.safetensors', os.R_OK), 'meaning model not installed here')
    def test_the_installed_model_matches_rewording(self):
        meaning = memory_meaning.load(LIVE_MODEL)
        self.assertIsNotNone(meaning, 'the installed model verifies against its pinned checksums')
        facts = ['We open at 9 on weekdays', 'Shakir signs off emails with Bless up', 'Never message clients on Sundays']
        for question, want in (('what time do we start work?', 0), ('how do I end this email?', 1), ('can I text the customer, it is Sunday', 2)):
            best = max(range(len(facts)), key=lambda i: meaning.similar(question, facts[i]))
            self.assertEqual(best, want, question)


if __name__ == '__main__':
    unittest.main()
