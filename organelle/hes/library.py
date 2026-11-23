"""Built-in module library, abilities and titles (all data files)."""
import json

from .engine import HERE, load
from .schema import slug

HABIT_ALIASES = {
    'soda': ['soda', 'soft drink', 'soft drinks', 'coke', 'pepsi', 'bigga'],
    'junk food': ['junk food', 'fast food', 'chips', 'fried chicken'],
    'smoking': ['smoking', 'smoke', 'smoked', 'cigarette', 'cigarettes', 'weed', 'spliff'],
    'vaping': ['vaping', 'vape', 'vaped'],
    'alcohol': ['alcohol', 'drink', 'drinking', 'drank', 'beer', 'rum', 'liquor'],
    'doom-scrolling': ['doom-scrolling', 'doom scrolling', 'doomscrolling', 'scrolling', 'tiktok'],
    'procrastination': ['procrastination', 'procrastinating', 'procrastinated'],
    'gambling': ['gambling', 'gamble', 'gambled', 'betting', 'bet'],
}


def builtin():
    out = {}
    for path in sorted((HERE / 'modules').glob('*.json')):
        m = json.loads(path.read_text('utf-8'))
        out[m['id']] = m
    return out


def abstain_module(habit, *, created_by='system', reason=None):
    habit = habit.strip().lower()[:30]
    template = builtin()['abstain']
    title = ' '.join(w[:1].upper() + w[1:] for w in habit.replace('-', '- ').split()).replace('- ', '-')
    m = json.loads(json.dumps(template).replace('{habit}', habit))
    m.pop('template', None)
    m.update(id='abstain-' + slug(habit), name=('No ' + title)[:40], created_by=created_by,
             aliases=HABIT_ALIASES.get(habit, [habit])[:12])
    if reason:
        m['reason'] = reason[:200]
    return m


def abilities():
    return load('abilities.json')['abilities']


def titles():
    return load('abilities.json')['titles']
