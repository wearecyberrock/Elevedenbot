"""Vocabulary richness: MTLD (measure of textual lexical diversity) and the share of rarer words."""
from . import lexicon
from .writing import WORD
from .wa_activity import is_agent_text

TTR_THRESHOLD = 0.72


def _factors(tokens):
    factors, types, count = 0.0, set(), 0
    for t in tokens:
        types.add(t)
        count += 1
        if len(types) / count <= TTR_THRESHOLD:
            factors += 1
            types, count = set(), 0
    if count:
        factors += (1 - len(types) / count) / (1 - TTR_THRESHOLD)
    return factors


def mtld(tokens):
    if not tokens:
        return 0.0
    vals = []
    for seq in (tokens, tokens[::-1]):
        f = _factors(seq)
        vals.append(len(seq) / f if f else float(len(seq)))
    return sum(vals) / 2


def analyze(text):
    """Per-message counts that roll up without keeping any text."""
    if not isinstance(text, str) or is_agent_text(text):
        return None
    tokens = [t.lower() for t in WORD.findall(text)]
    if len(tokens) < 3:
        return None
    common = lexicon.common()
    rare = sum(1 for t in tokens if len(t) >= 6 and t not in common and lexicon.known(t))
    return dict(tokens=len(tokens), factors=round(_factors(tokens), 4), rare=rare)


def rollup(rows):
    """Daily score 0-100 from message counts; None when there is too little text."""
    tokens = sum(r['tokens'] for r in rows)
    if tokens < 50:
        return None
    factors = sum(r['factors'] for r in rows)
    value = min(150.0, tokens / factors) if factors > 0 else 150.0
    rare_share = sum(r['rare'] for r in rows) / tokens
    score = 70 * min(1.0, value / 120) + 30 * min(1.0, rare_share / 0.2)
    return round(score, 1)
