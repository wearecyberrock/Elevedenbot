"""Word lists: the system dictionary when present, else the bundled core list, plus the Patois/names allowlist."""
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'
SYSTEM_DICTS = ('/usr/share/dict/words', '/usr/share/dict/american-english', '/usr/share/dict/british-english')


def _read(path):
    try:
        lines = Path(path).read_text('utf-8', errors='ignore').splitlines()
    except OSError:
        return []
    return [w.strip().lower() for w in lines if w.strip() and not w.startswith('#')]


@lru_cache(maxsize=1)
def core():
    return tuple(dict.fromkeys(w for line in _read(DATA / 'words_core.txt') for w in line.split()))


@lru_cache(maxsize=1)
def common():
    return frozenset(core()[:1200])


@lru_cache(maxsize=1)
def allow():
    return frozenset(w for line in _read(DATA / 'allow_jm.txt') for w in line.split())


@lru_cache(maxsize=1)
def words():
    out = set(core()) | set(allow())
    for path in SYSTEM_DICTS:
        system = _read(path)
        if system:
            out.update(w for w in system if w.replace("'", '').isalpha())
            break
    return frozenset(out)


SUFFIXES = (("'s", ''), ('s', ''), ('es', ''), ('ies', 'y'), ('ied', 'y'), ('ed', ''), ('ed', 'e'), ('d', ''),
            ('ing', ''), ('ing', 'e'), ('ly', ''), ('ily', 'y'), ('er', ''), ('er', 'e'), ('est', ''), ('est', 'e'),
            ("n't", ''), ("'ll", ''), ("'re", ''), ("'ve", ''), ("'d", ''), ("'m", ''), ('ness', ''), ('ment', ''),
            ('ful', ''), ('less', ''), ('able', ''), ('ation', 'e'), ('ation', ''), ('al', ''))


def known(word, extra=()):
    w = word.lower().strip("'")
    lex = words()
    if not w or w in lex or w in extra:
        return True
    for suf, rep in SUFFIXES:
        if w.endswith(suf) and len(w) - len(suf) >= 2:
            stem = w[:-len(suf)] + rep
            if stem in lex or stem in extra:
                return True
            if suf in ('ing', 'ed', 'er', 'est') and len(stem) >= 3 and stem[-1] == stem[-2] and stem[:-1] in lex:
                return True
    return False
