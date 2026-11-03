"""Your vault notes in Assimilis memory recall (the owner's main chat).

The vault (assimilis-memory/, the same Markdown that Obsidian, Notes and Syncthing edit) is split into short
passages, each with its note title and heading. A message recalls the passages closest to it in meaning
(memory_meaning, the same model facts use) and by shared words; without the model it matches words only.
Notes are recalled, never turned into kept facts. Vectors are cached on disk by file size and mtime, so a
note is read again only after it changed (an edit from a phone arrives through Syncthing or Notes).
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

import memory_meaning
import note_language
from assimilis_memory import words

PASSAGE = 700
MAX_FILES = 3000
MAX_BYTES = 1_000_000
MATCH = 0.5          # meaning closeness that counts on its own (passages are longer and noisier than facts)
WORDS_SHARE = 0.6    # or this share of the message's words, with at least two of them
NEAR = 0.4           # or fairly close in meaning and sharing a word
LIMIT = 3
FRONT = re.compile(r'\A---\n.*?\n---\n', re.S)
EMBED = re.compile(r'!\[\[[^\]]*\]\]')
LINK = re.compile(r'\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]')


def default_vault():
    return Path(os.environ.get('ASSIMILIS_NOTES_VAULT') or Path.home() / 'workspace' / 'assimilis-memory')


def default_model():
    return Path(os.environ.get('ASSIMILIS_MEMORY_MODEL') or '/var/lib/assimilis-controlplane/models/' + memory_meaning.MODEL)


def default_cache():
    return Path(os.environ.get('ASSIMILIS_NOTES_INDEX') or Path.home() / '.hermes' / 'cache' / 'assimilis-notes-index.json')


def passages(title, text):
    """Plain passages of at most ~PASSAGE characters, each knowing its note and heading.
    The text should already be note_language.for_recall()'d: no private parts, compacted parts shrunk."""
    text = FRONT.sub('', text or '')
    text = EMBED.sub('', text)
    text = LINK.sub(lambda m: m.group(2) or m.group(1), text)
    out, heading, buf = [], '', []

    def flush():
        body = ' '.join(' '.join(buf).split())
        if len(body) >= 20:
            out.append(dict(heading=heading, text=body))
        buf.clear()

    for line in text.split('\n'):
        h = re.match(r'^(#{1,6})\s+(.*)$', line)
        if h:
            flush()
            heading = h.group(2).strip()[:120]
            continue
        if not line.strip() and sum(len(b) for b in buf) >= PASSAGE // 2:
            flush()
            continue
        buf.append(line.strip())
        if sum(len(b) for b in buf) >= PASSAGE:
            flush()
    flush()
    return out


class NotesRecall:
    def __init__(self, vault=None, model_dir=None, cache_path=None, meaning=None):
        self.vault = Path(vault or default_vault())
        self.model_dir = Path(model_dir or default_model())
        self.cache_path = Path(cache_path or default_cache())
        self._meaning = meaning
        self.lock = threading.Lock()
        self.files = {}      # rel path -> {'sig': [size, mtime_ns], 'passages': [{heading, text, vec}]}
        self.loaded = False

    @property
    def meaning(self):
        if self._meaning is None and (self.model_dir / 'model.safetensors').exists():
            self._meaning = memory_meaning.load(self.model_dir) or False
        return self._meaning or None

    def _load_cache(self):
        if self.loaded:
            return
        self.loaded = True
        try:
            data = json.loads(self.cache_path.read_text(encoding='utf-8'))
            if data.get('vault') == str(self.vault) and data.get('model') == memory_meaning.MODEL:
                self.files = data.get('files') or {}
        except (OSError, ValueError):
            self.files = {}

    def _save_cache(self):
        try:
            self.cache_path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=self.cache_path.parent, prefix='.notes-index-')
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                json.dump(dict(vault=str(self.vault), model=memory_meaning.MODEL, files=self.files), f)
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.cache_path)
        except OSError:
            pass

    def _scan(self):
        found = {}
        if not self.vault.is_dir():
            return found
        for dirpath, dirnames, filenames in os.walk(self.vault, followlinks=False):
            top = Path(dirpath) == self.vault
            # _assimilis/ holds the Assimilis Notes add-ons and CONFIG.md its settings: code, not notes.
            dirnames[:] = [d for d in dirnames if not d.startswith('.') and not (top and d == '_assimilis')]
            for name in filenames:
                if name.startswith('.') or not name.lower().endswith('.md') or (top and name == 'CONFIG.md'):
                    continue
                p = Path(dirpath) / name
                try:
                    st = p.lstat()
                except OSError:
                    continue
                if p.is_symlink() or st.st_size > MAX_BYTES:
                    continue
                found[p.relative_to(self.vault).as_posix()] = (p, [st.st_size, st.st_mtime_ns])
                if len(found) >= MAX_FILES:
                    return found
        return found

    def refresh(self):
        """Bring the index up to date with the vault; returns how many notes were (re)read."""
        with self.lock:
            self._load_cache()
            found = self._scan()
            meaning = self.meaning
            changed = 0
            for rel in [r for r in self.files if r not in found]:
                del self.files[rel]
                changed += 1
            now = time.time()
            for rel, (path, sig) in found.items():
                have = self.files.get(rel)
                # A compact(...) part coming due changes what recall sees without the file changing.
                waiting = have and have.get('recheck') and have['recheck'] <= now
                if have and have.get('sig') == sig and (have.get('vectors') or not meaning) and not waiting:
                    continue
                try:
                    text = path.read_text(encoding='utf-8', errors='replace')
                except OSError:
                    continue
                title = rel[:-3]
                text, next_change = note_language.for_recall(text, datetime.fromtimestamp(sig[1] / 1e9))
                items = passages(title, text)
                for item in items:
                    vec = meaning.vector(title + ' — ' + item['heading'] + ': ' + item['text']) if meaning else None
                    item['vec'] = [round(v, 4) for v in vec] if vec else None
                self.files[rel] = dict(sig=sig, passages=items, vectors=bool(meaning),
                                       recheck=next_change.timestamp() if next_change else None)
                changed += 1
            if changed:
                self._save_cache()
            return changed

    def search(self, query, limit=LIMIT):
        """The passages that match this message, best first: [{path, heading, text, score}]."""
        self.refresh()
        terms = words(query)
        meaning = self.meaning
        qvec = meaning.vector((query or '')[:2000]) if meaning else None
        scored = []
        with self.lock:
            for rel, entry in self.files.items():
                title_words = words(rel[:-3].replace('/', ' '))
                for item in entry.get('passages') or []:
                    overlap = len(terms & (words(item['heading'] + ' ' + item['text']) | title_words))
                    close = sum(a * b for a, b in zip(qvec, item['vec'])) if qvec and item.get('vec') else 0.0
                    share = overlap / len(terms) if terms else 0.0
                    good = close >= MATCH or (overlap >= 2 and share >= WORDS_SHARE) or (close >= NEAR and overlap >= 1)
                    if good:
                        scored.append((close + share, rel, item))
        scored.sort(key=lambda s: s[0], reverse=True)
        out, seen = [], set()
        for score, rel, item in scored:
            if (rel, item['heading']) in seen:
                continue
            seen.add((rel, item['heading']))
            out.append(dict(path=rel, heading=item['heading'], text=item['text'], score=round(score, 3)))
            if len(out) >= limit:
                break
        return out


def block(found):
    """The prompt block for recalled notes (they are the person's notes, not confirmed facts)."""
    if not found:
        return ''
    lines = []
    for f in found:
        where = f['path'][:-3] + (' › ' + f['heading'] if f['heading'] else '')
        lines.append('- %s: %s' % (where, f['text'][:PASSAGE]))
    return ('From your notes (the person\'s own Markdown notes in their vault; use them, and say which note '
            'when it helps):\n' + '\n'.join(lines))
