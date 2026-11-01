"""Meaning-based recall for Assimilis memory, in plain Python (no numpy, no network).

The model is Model2Vec potion-base-8M (MIT): one vector per word piece, and a text's meaning is the
average of its pieces. That is enough for "how do I bill BURMONTE?" to find "Invoices go out in JMD",
which shares no word with it. The files are pinned by SHA-256 and read once; without them memory
falls back to word matching, so a missing model never breaks a reply.
"""
from __future__ import annotations

from array import array
import hashlib
import json
import math
from pathlib import Path
import struct
import threading
import unicodedata

MODEL = 'potion-base-8M'
REVISION = 'bf8b056651a2c21b8d2565580b8569da283cab23'
FILES = {
    'model.safetensors': 'f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2',
    'vocab.txt': '1394523a67ddd404a825428018c0582a6998bcfa044ecbcbf1f4d71adb94c61c',
}
MAX_WORD = 100
MAX_PIECES = 512


def _sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            digest.update(chunk)
    return digest.hexdigest()


def _punctuation(ch):
    code = ord(ch)
    if 33 <= code <= 47 or 58 <= code <= 64 or 91 <= code <= 96 or 123 <= code <= 126:
        return True
    return unicodedata.category(ch).startswith('P')


def _chinese(code):
    return (0x4E00 <= code <= 0x9FFF or 0x3400 <= code <= 0x4DBF or 0x20000 <= code <= 0x2A6DF or 0x2A700 <= code <= 0x2B73F
            or 0x2B740 <= code <= 0x2B81F or 0x2B820 <= code <= 0x2CEAF or 0xF900 <= code <= 0xFAFF or 0x2F800 <= code <= 0x2FA1F)


def basic_words(text):
    """BERT's normaliser and pre-tokeniser: clean, lowercase, split on spaces and punctuation."""
    out, word = [], []
    for ch in (text or '').lower():
        code = ord(ch)
        if code == 0 or code == 0xFFFD or (unicodedata.category(ch) in ('Cc', 'Cf') and ch not in '\t\n\r'):
            continue
        if ch.isspace() or unicodedata.category(ch) == 'Zs':
            if word:
                out.append(''.join(word)); word = []
        elif _punctuation(ch) or _chinese(code):
            if word:
                out.append(''.join(word)); word = []
            out.append(ch)
        else:
            word.append(ch)
    if word:
        out.append(''.join(word))
    return out


class Meaning:
    """Text -> unit vector; similar(a, b) is the cosine of two such vectors."""

    def __init__(self, folder, *, verify=True):
        folder = Path(folder)
        if verify:
            for name, expected in FILES.items():
                if _sha256(folder / name) != expected:
                    raise ValueError('Memory model file %s does not match its pinned checksum' % name)
        self.vocab = {}
        with open(folder / 'vocab.txt', encoding='utf-8') as f:
            for index, line in enumerate(f):
                self.vocab[line.rstrip('\n')] = index
        with open(folder / 'model.safetensors', 'rb') as f:
            size = struct.unpack('<Q', f.read(8))[0]
            if size > 1 << 20:
                raise ValueError('Unexpected memory model layout')
            header = json.loads(f.read(size))['embeddings']
            if header['dtype'] != 'F32' or len(header['shape']) != 2 or header['shape'][0] != len(self.vocab):
                raise ValueError('Unexpected memory model layout')
            self.rows, self.dim = header['shape']
            start, end = header['data_offsets']
            if end - start != self.rows * self.dim * 4:
                raise ValueError('Unexpected memory model layout')
            f.seek(8 + size + start)
            self.table = array('f')
            self.table.fromfile(f, self.rows * self.dim)
        if struct.pack('=I', 1) != struct.pack('<I', 1):
            self.table.byteswap()
        self.unknown = self.vocab.get('[UNK]')
        self.cache = {}
        self.lock = threading.Lock()

    def pieces(self, text):
        ids = []
        for word in basic_words(text):
            if len(word) > MAX_WORD:
                continue
            start, found = 0, []
            while start < len(word):
                end, piece = len(word), None
                while start < end:
                    candidate = word[start:end] if start == 0 else '##' + word[start:end]
                    if candidate in self.vocab:
                        piece = self.vocab[candidate]
                        break
                    end -= 1
                if piece is None:
                    found = []
                    break
                found.append(piece)
                start = end
            ids.extend(found)
            if len(ids) >= MAX_PIECES:
                break
        return [i for i in ids[:MAX_PIECES] if i != self.unknown]

    def vector(self, text):
        key = text or ''
        with self.lock:
            hit = self.cache.get(key)
        if hit is not None:
            return hit
        ids = self.pieces(key)
        total = [0.0] * self.dim
        for i in ids:
            row = self.table[i * self.dim:(i + 1) * self.dim]
            for d in range(self.dim):
                total[d] += row[d]
        norm = math.sqrt(sum(v * v for v in total))
        vec = tuple(v / norm for v in total) if norm else None
        with self.lock:
            if len(self.cache) > 4000:
                self.cache.clear()
            self.cache[key] = vec
        return vec

    def similar(self, a, b):
        va, vb = self.vector(a), self.vector(b)
        if va is None or vb is None:
            return 0.0
        return sum(x * y for x, y in zip(va, vb))


def load(folder):
    """The model in this folder, or None when it is missing or does not verify (memory then matches words)."""
    try:
        return Meaning(folder)
    except (OSError, ValueError, KeyError):
        return None
