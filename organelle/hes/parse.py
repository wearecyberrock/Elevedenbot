"""Deterministic quick parser for short self-reports, plus the `hes ...` commands."""
from datetime import datetime, time as dtime, timedelta
import re

from .engine import local

MAX_LEN = 120
FILLER = frozenset('''i and my the today just this morning evening tonight already also a an some did done have has had went
to of in on again finally yes so then with me we it all'''.split())
NUM = r'(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|a hundred|hundred)'
WORDNUM = dict(one=1, two=2, three=3, four=4, five=5, six=6, seven=7, eight=8, nine=9, ten=10, fifteen=15, twenty=20,
               thirty=30, forty=40, fifty=50, hundred=100, **{'a hundred': 100})
TIME = r'(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?'
UNIT = r'(km|k|mi|miles?|m|mins?|minutes?|h|hrs?|hours?|s|secs?|seconds?|pages?|pg|reps?|rounds?|chapters?|jmd|usd|\$)'
DONE = r'(?:i\s+)?(?:just\s+)?(?:did|done|finished|completed|logged|knocked out|got in)?\s*'
WHEN = r'(?:\s+(?:today|this morning|this evening|tonight))?(?:\s+(?:at|@)\s*' + TIME + r')?'
UNIT_NORMAL = {'k': 'km', 'mile': 'mi', 'miles': 'mi', 'mins': 'min', 'minute': 'min', 'minutes': 'min', 'hrs': 'h', 'hr': 'h',
               'hour': 'h', 'hours': 'h', 'sec': 's', 'secs': 's', 'second': 's', 'seconds': 's', 'page': 'pages',
               'pg': 'pages', 'rep': 'reps', 'round': 'rounds', 'chapter': 'chapters'}
COMMANDS = ('status', 'quests', 'sleep', 'undo', 'redeem', 'disable', 'enable', 'help', 'done', 'confirm', 'shop', 'money', 'budget')
COMMAND_ALIASES = dict(stats='status', profile='status', quest='quests', missions='quests', mission='quests', commands='help',
                       spending='money', budgets='budget')


def _num(value):
    return float(WORDNUM.get(value, value)) if value is not None else None


def _minutes(h, m, ap, role='any'):
    h, m = int(h), int(m or 0)
    if h > 23 or m > 59:
        raise ValueError('Invalid time')
    ap = (ap or '').replace('.', '')
    if ap == 'pm' and h < 12:
        h += 12
    elif ap == 'am' and h == 12:
        h = 0
    elif not ap and h <= 12:
        if role == 'bed' and 7 <= h <= 11:
            h += 12
        elif role == 'bed' and h == 12:
            h = 0
        elif role == 'any' and h < 6:
            h += 12
    return h * 60 + m


def _latest(minute_of_day, now, tz, slack=3600):
    """Most recent local occurrence of minute_of_day that is not more than `slack` in the future."""
    now_l = local(now, tz)
    cand = datetime.combine(now_l.date(), dtime(minute_of_day // 60, minute_of_day % 60), tzinfo=tz).timestamp()
    while cand > now + slack:
        cand -= 86400
    return cand


def sleep_range(text, now, tz):
    """'11:40pm-6:30am', '11:30 woke 6' -> (bed, wake, hours) or None."""
    m = re.match(r'^\s*(?:at\s+|from\s+)?' + TIME + r'\s*(?:,|and|-|–|to|until|till)?\s*(?:(?:woke|woken|got)(?:\s+up)?|up)?\s*(?:at\s+)?' + TIME + r'\s*$', text, re.I)
    if not m:
        return None
    try:
        bed_m = _minutes(m.group(1), m.group(2), m.group(3), 'bed')
        wake_m = _minutes(m.group(4), m.group(5), m.group(6), 'wake')
    except ValueError:
        return None
    wake = _latest(wake_m, now, tz)
    span = (wake_m - bed_m) % 1440
    if not span or span > 16 * 60:
        return None
    return wake - span * 60, wake, round(span / 60, 2)


def _when(m, offset, now, tz):
    if m.group(offset) is None:
        return None
    return _latest(_minutes(m.group(offset), m.group(offset + 1), m.group(offset + 2)), now, tz)


def _alias_map(modules, kinds):
    out = {}
    for m in modules.values():
        if m.get('status') != 'active' or m.get('sensor') or m['kind'] not in kinds:
            continue
        for a in m.get('aliases') or ():
            out.setdefault(a.lower(), m)
    return out


def _alt(words):
    return '|'.join(re.escape(w) for w in sorted(words, key=len, reverse=True))


def _option(module, phrase):
    for o in module.get('options') or ():
        if o[:5] in phrase.replace('defense', 'defence'):
            return o
    return None


def _fits(module, unit):
    if unit is None:
        return True
    unit = UNIT_NORMAL.get(unit, unit)
    units = {k.lower() for k in module.get('units') or ()} | {module['unit'].lower()}
    return unit in units


def _entry(module, quantity, unit, at, conf, note=None, phrase='', data=None):
    e = dict(module=module['id'], quantity=quantity, unit=UNIT_NORMAL.get(unit, unit) if unit else None, at=at,
             confidence=conf, note=note, option=_option(module, phrase), data=data or {})
    return e


def _one(text, modules, now, tz):
    t = text.strip().lower().rstrip('.! ')
    t = re.sub(r'\s+', ' ', t)
    if not t:
        return None
    m = re.match(r'^(?:i\s+)?(?:slept|went to (?:bed|sleep))\s+(.*)$', t)
    if m and modules.get('sleep', {}).get('status') == 'active':
        r = sleep_range(m.group(1), now, tz)
        if r:
            bed, wake, hours = r
            return [dict(module='sleep', quantity=hours, unit='h', at=wake, confidence=0.95, note=None, option=None,
                         data=dict(bed=bed, wake=wake))]
        h = re.match(r'^(?:for\s+)?' + NUM + r'\s*(h|hrs?|hours?)$', m.group(1))
        if h:
            return [dict(module='sleep', quantity=_num(h.group(1)), unit='h', at=now, confidence=0.92, note=None, option=None, data={})]
    m = re.match(r'^(?:i\s+)?(?:woke|got)\s+up(?:\s+at)?\s+' + TIME + r'(?:\s+today)?$', t)
    if m and modules.get('wake', {}).get('status') == 'active':
        at = _latest(_minutes(m.group(1), m.group(2), m.group(3), 'wake'), now, tz)
        return [dict(module='wake', quantity=1, unit=None, at=at, confidence=0.95, note=None, option=None, data={})]
    m = re.match(r'^mood\s*(?:is|:)?\s*([1-5])(?:\s*/\s*5)?$', t)
    if m and modules.get('mood', {}).get('status') == 'active':
        return [dict(module='mood', quantity=int(m.group(1)), unit=None, at=now, confidence=0.95, note=None, option=None, data={})]
    m = re.match(r'^(?:i\s+)?(?:skipped|missed|bunked|didn\'?t go to)\s+(?:my\s+)?(?:class|lecture|lab|tutorial)(?:\s+today)?$', t)
    if m and modules.get('class_attendance', {}).get('status') == 'active':
        return [dict(module='class_attendance', quantity=0, unit=None, at=now, confidence=0.92, note=None, option=None, data={})]
    abstain = [x for x in modules.values() if x.get('status') == 'active' and x['kind'] == 'abstain_streak' and x.get('aliases')]
    for mod in abstain:
        alias = _alt(mod['aliases'])
        if re.match(r'^(?:no|zero|stayed off|clean from|clean of|avoided|skipped|didn\'?t have|didn\'?t drink|didn\'?t smoke|no more)\s+(?:' + alias + r')(?:\s+(?:today|again))?$', t):
            return [dict(module=mod['id'], quantity=1, unit=None, at=now, confidence=0.92, note=None, option=None, data={})]
        if re.match(r'^(?:i\s+)?(?:had|drank|ate|smoked|vaped|relapsed(?: on)?|slipped(?: on)?|caved(?: on)?)\s+(?:a\s+|some\s+|one\s+)?(?:' + alias + r')(?:\s+today)?$', t):
            return [dict(module=mod['id'], quantity=0, unit=None, at=now, confidence=0.92, note=None, option=None, data={})]
    numeric = _alias_map(modules, ('count', 'duration', 'amount'))
    if numeric:
        alias = _alt(numeric)
        m = re.match(r'^' + DONE + NUM + r'\s*' + UNIT + r'?\s*(?:of\s+)?(' + alias + r')' + WHEN + r'$', t)
        if m:
            mod, unit = numeric[m.group(3)], m.group(2)
            if _fits(mod, unit):
                return [_entry(mod, _num(m.group(1)), unit, _when(m, 4, now, tz), 0.95, phrase=m.group(3))]
        m = re.match(r'^(?:i\s+)?(?:just\s+)?(' + alias + r')\s+(?:for\s+)?' + NUM + r'\s*' + UNIT + r'?(?:\s+of\s+[a-z]+)?'
                     r'(?:\s+(?:for|on)\s+([a-z0-9 ]{1,40}?))?' + WHEN + r'$', t)
        if m:
            mod, unit = numeric[m.group(1)], m.group(3)
            note = m.group(4)
            if _fits(mod, unit) and (unit or mod['kind'] in ('count', 'amount')):
                original = re.search(re.escape(note), text, re.I).group(0) if note else None
                return [_entry(mod, _num(m.group(2)), unit, _when(m, 5, now, tz), 0.95, note=original, phrase=m.group(1))]
        m = re.match(r'^(' + alias + r')\s*(?:was|is|:|-)?\s*' + NUM + r'\s*' + UNIT + r'?$', t)
        if m:
            mod, unit = numeric[m.group(1)], m.group(3)
            if _fits(mod, unit):
                return [_entry(mod, _num(m.group(2)), unit, None, 0.92, phrase=m.group(1))]
    booleans = [x for x in modules.values() if x.get('status') == 'active' and not x.get('sensor') and x['kind'] == 'boolean']
    words = re.findall(r"[a-z']+", t)
    for mod in booleans:
        rest = ' ' + ' '.join(words) + ' '
        hit = False
        for a in sorted(mod.get('aliases') or (), key=len, reverse=True):
            pat = ' ' + a + ' '
            if pat in rest:
                hit = True
                rest = rest.replace(pat, ' ')
        if hit and all(w in FILLER for w in rest.split()):
            return [dict(module=mod['id'], quantity=1, unit=None, at=now, confidence=0.92, note=None, option=None, data={})]
    return None


def parse(text, modules, now, tz):
    """[{'module','quantity','unit','at','confidence','note','option','data'}] or [] when this needs an agent."""
    if not isinstance(text, str) or len(text) > MAX_LEN or '?' in text or not text.strip():
        return []
    if re.match(r'^\s*hes\b', text, re.I):
        return []
    whole = _one(text, modules, now, tz)
    if whole:
        return whole
    parts = [p for p in re.split(r'\s*(?:,|;|\band\b|\bthen\b|\bplus\b)\s*', text.strip(), flags=re.I) if p.strip()]
    if len(parts) < 2 or len(parts) > 4:
        return []
    out = []
    for p in parts:
        r = _one(p, modules, now, tz)
        if not r:
            return []
        out.extend(r)
    return out


def command(text):
    """('status'|..., arg) for `hes ...` commands, or None when the text is not one."""
    if not isinstance(text, str):
        return None
    m = re.match(r'^\s*hes(?:\s+(.*?))?\s*$', text, re.I | re.S)
    if not m:
        return None
    rest = (m.group(1) or '').strip()
    if not rest:
        return 'help', ''
    word, _, arg = rest.partition(' ')
    word = COMMAND_ALIASES.get(word.lower(), word.lower())
    if word not in COMMANDS:
        return None
    return word, arg.strip()
