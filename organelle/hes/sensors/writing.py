"""Writing quality of the person's OWN text: spelling, mechanics, shorthand and clarity.

score = 0.45 spelling + 0.25 mechanics + 0.15 abbreviation (shorthand) + 0.15 clarity, each 0..1.
Patois and names are allowlisted; agent and System messages are never scored.
"""
import re

from . import lexicon
from .wa_activity import is_agent_text

WORD = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")
SHORTHAND = frozenset('''u ur r y k kk pls plz thx tho cuz coz bc b4 gr8 idk lol lmao omg wat wut wen abt bout ppl msg txt rn
tbh smh nvm ty np yh wanna gonna gotta dunno lemme gimme cya ttyl brb imo btw ikr hbu wyd wbu sup'''.split())
MISSING_APOSTROPHE = frozenset('''dont cant wont didnt doesnt isnt wasnt werent arent im ive youre theyre thats whats couldnt
shouldnt wouldnt havent hasnt hadnt itll youll theyll ill id youd'''.split()) - {'ill', 'id'}
ELONGATED = re.compile(r'([a-z])\1{2,}', re.I)
MIN_WORDS = 3


def analyze(text, personal=()):
    """Metrics for one message, or None when it is too short, not the person's, or empty."""
    if not isinstance(text, str) or is_agent_text(text):
        return None
    tokens = WORD.findall(text)
    if len(tokens) < MIN_WORDS:
        return None
    extra = frozenset(w.lower() for w in personal)
    lower = [t.lower() for t in tokens]
    shorthand = [t for t in lower if t in SHORTHAND]
    missing = [t for t in lower if t in MISSING_APOSTROPHE]
    sentences = [s for s in re.split(r'[.!?\n]+', text) if WORD.search(s)]
    sentence_initial = set()
    for s in re.finditer(r'(?:^|[.!?\n])\s*([A-Za-z])', text):
        sentence_initial.add(s.start(1))
    candidates, misspelled = 0, []
    for m in WORD.finditer(text):
        t = m.group(0)
        low = t.lower()
        if low in SHORTHAND or low in MISSING_APOSTROPHE:
            continue
        if len(low) == 1 and low not in ('a', 'i'):
            continue
        if t[0].isupper() and m.start() not in sentence_initial and not t.isupper():
            continue  # likely a name
        if t.isupper() and len(t) <= 5 and len(t) > 1:
            continue  # acronym
        candidates += 1
        if not lexicon.known(low, extra):
            misspelled.append(low)
    spelling = 1.0 if not candidates else (candidates - len(misspelled)) / candidates
    lower_i = sum(1 for t in tokens if t == 'i' or t.startswith("i'"))
    lower_starts = sum(1 for s in sentences if WORD.search(s).group(0)[0].islower())
    contractions = sum(1 for t in lower if "'" in t) + len(missing)
    issues = lower_i + len(missing) + 0.5 * lower_starts + 0.5 * len(re.findall(r'[!?]{3,}', text))
    opportunities = max(1, len(sentences) + sum(1 for t in lower if t == 'i' or t.startswith("i'")) + contractions)
    mechanics = max(0.0, 1 - issues / opportunities)
    abbreviation = max(0.0, 1 - 3 * len(shorthand) / len(tokens))
    clarity = 1.0
    if len(tokens) / max(1, len(sentences)) > 35:
        clarity -= 0.3
    clarity -= min(0.4, 0.2 * len(ELONGATED.findall(text)))
    if len(tokens) >= 3 and text.upper() == text and any(c.isalpha() for c in text):
        clarity -= 0.2
    clarity = max(0.0, clarity)
    score = 0.45 * spelling + 0.25 * mechanics + 0.15 * abbreviation + 0.15 * clarity
    return dict(words=len(tokens), spelling=round(spelling, 3), mechanics=round(mechanics, 3),
                abbreviation=round(abbreviation, 3), clarity=round(clarity, 3), score=round(score, 3),
                misspellings=sorted(set(misspelled))[:10], shorthand=sorted(set(shorthand))[:10])


def rollup(rows):
    """Word-weighted daily score (0-100) over analysed messages."""
    words = sum(r['words'] for r in rows)
    if words < 20:
        return None
    return round(100 * sum(r['score'] * r['words'] for r in rows) / words, 1)
