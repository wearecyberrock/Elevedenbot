"""HES engine: pure functions. Stats are always a deterministic replay of the events."""
from collections import defaultdict
from datetime import datetime, time as dtime, timedelta, timezone
import json
import math
from pathlib import Path
import re
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
DAY_HOUR = 4  # the HES day starts at local 04:00
LADDER = ((10, 'E'), (25, 'D'), (40, 'C'), (55, 'B'), (70, 'A'), (85, 'S'), (95, 'SS'))
RANKS = ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'EX', 'National', 'Monarch')
DAILY_STAT_CAP = 0.8
MODULE_DAILY_CAP = 0.6
MODULE_XP_DAY = 25
# XP is for effort the person reports. Passive data (sensor guesses, imported money, the system's own
# records) still moves stats where a module says so, but never pays XP.
PASSIVE_SOURCES = ('sensor', 'system', 'gmail', 'import', 'statement', 'photo')
DECAY = 0.05
SCORE_KINDS = ('score', 'quiz', 'checkin')


def load(name):
    return json.loads((HERE / name).read_text('utf-8'))


def stats_index():
    return {s['id']: dict(s, branch=b['id']) for b in load('tree.json')['branches'] for s in b['stats']}


def default_assessed():
    return sorted(k for k, s in stats_index().items() if not s.get('unassessed'))


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def finite(v):
    return type(v) in (int, float) and math.isfinite(v)


def rank(v):
    for limit, name in LADDER:
        if v < limit:
            return name
    if v <= 100:
        return 'SSS'
    if v <= 115:
        return 'EX'
    if v <= 130:
        return 'National'
    return 'Monarch'


def zone(name):
    try:
        return ZoneInfo(name or 'America/Jamaica')
    except Exception:
        return timezone(timedelta(hours=-5))


def local(at, tz):
    return datetime.fromtimestamp(at, tz)


def day_of(at, tz):
    return (local(at, tz) - timedelta(hours=DAY_HOUR)).date()


HHMM = re.compile(r'^([01]?\d|2[0-3]):([0-5]\d)$')


def hhmm(value):
    m = HHMM.match(value) if isinstance(value, str) else None
    if not m:
        raise ValueError('Time must be HH:MM')
    return int(m.group(1)), int(m.group(2))


def minutes(value):
    h, m = hhmm(value)
    return h * 60 + m


def fmt_minutes(total):
    total %= 1440
    return '%02d:%02d' % divmod(int(total), 60)


def stamp(day, value, tz):
    """Epoch of local wall-clock HH:MM on the HES day `day` (times before 04:00 fall on the next calendar date)."""
    h, m = hhmm(value)
    cal = day + timedelta(days=1) if h < DAY_HOUR else day
    return datetime.combine(cal, dtime(h, m), tzinfo=tz).timestamp()


def day_start(day, tz):
    return datetime.combine(day, dtime(DAY_HOUR, 0), tzinfo=tz).timestamp()


def xp_to_next(level):
    return round(100 * level ** 1.5)


def level_from(xp_total, allow_negative=False):
    level, rest = 1, int(xp_total) if allow_negative else max(0, int(xp_total))
    while rest >= xp_to_next(level):
        rest -= xp_to_next(level)
        level += 1
    return level, rest, xp_to_next(level)


def ap_for_level(level):
    return sum(1 + (1 if n % 5 == 0 else 0) for n in range(2, level + 1))


def power(stats, assessed):
    return round(sum(stats[s] for s in assessed if s in stats), 1)


def overall_rank(stats, assessed):
    values = [stats[s] for s in assessed if s in stats]
    return rank(sum(values) / len(values)) if values else 'E'


def classify(stats, assessed):
    data = load('classes.json')
    top = sorted((s for s in assessed if s in stats and not s.startswith('materials.')), key=lambda s: (-stats[s], s))[:2]
    if len(top) < 2 or stats[top[0]] <= 0:
        return data['fallback']

    def fits(stat, want):
        return stat == want or ('.' not in want and stat.split('.')[0] == want)
    a, b = top
    for entry in data['classes']:
        x, y = entry['match']
        if (fits(a, x) and fits(b, y)) or (fits(a, y) and fits(b, x)):
            return entry['name']
    return data['fallback']


def feed_deltas(module, event):
    kind, q = module['kind'], float(event.get('quantity') or 0)
    out = defaultdict(float)
    if kind in ('boolean', 'abstain_streak') and q <= 0:
        for f in module.get('relapse') or ():
            out[f['stat']] += f['gain']
        return out
    lo, hi = (module.get('range') or [0, 100])[:2]
    for f in module.get('feeds') or ():
        g, per = f['gain'], f.get('per', 1) or 1
        if 'band' in f:
            blo, bhi = f['band']
            d = g if blo <= q <= bhi else -abs(g) * min(1.0, (blo - q if q < blo else q - bhi) / 2)
        elif kind in SCORE_KINDS:
            mid = f.get('mid', (lo + hi) / 2)
            span = (hi - mid) if q >= mid else (mid - lo)
            d = g * clamp((q - mid) / span, -1, 1) if span else 0.0
        elif kind in ('boolean', 'abstain_streak'):
            d = g
        elif kind == 'ratio':
            d = g * clamp(q, -1, 1)
        else:
            d = g * q / per
        out[f['stat']] += d
    return out


def module_xp(m):
    xp = m.get('xp')
    return 5 if xp is None else xp


def earns_xp(m, e):
    """An event pays module XP only when the person reported it and the module is not a passive tracker."""
    return (module_xp(m) > 0 and not m.get('sensor') and m.get('domain') != 'materials.wealth'
            and e.get('source') not in PASSIVE_SOURCES)


def replay(baseline, modules, abilities, events, settings, until=None):
    """Recompute everything from the baseline and the applied events. Pure and deterministic."""
    tz = zone((settings or {}).get('timezone'))
    negative = bool((settings or {}).get('negative_scoring'))
    index = stats_index()
    stats = {k: float((baseline.get('stats') or {}).get(k, 0.0)) for k in index}
    floor = dict(stats)
    assessed = set(baseline.get('assessed') or ()) & set(index)
    caps = {k: float((baseline.get('caps') or {}).get(k, 100.0)) for k in index}
    adefs = {a['id']: a for a in abilities}
    start_day = day_of(baseline.get('start', 0), tz)
    evs = sorted((e for e in events if e.get('status') == 'applied'), key=lambda e: (e['at'], str(e.get('id'))))
    end_at = until if until is not None else max([baseline.get('start', 0)] + [e['at'] for e in evs])
    end_day = max(start_day, day_of(end_at, tz))
    by_day = defaultdict(list)
    for e in evs:
        d = day_of(e['at'], tz)
        if d <= end_day:
            by_day[max(d, start_day)].append(e)
    last_fed = {k: start_day for k in index if k.startswith('flesh.')}
    xp = ap_bonus = ap_spent = 0
    module_event_xp = {}  # display allocations telescope to the same capped daily module XP
    xp_log = []  # every XP change with its reason, for "Why did I get this XP?"
    coins = 0.0
    passive, unlocked, history, level_ups = {}, [], [], []
    level, rnk = 1, overall_rank(stats, assessed)
    day = start_day
    while day <= end_day:
        raw = defaultdict(float)
        per_mod = defaultdict(lambda: defaultdict(float))
        xp_mod = defaultdict(float)
        day_xp_events = defaultdict(list)
        xp_count = defaultdict(int)
        trained = set()
        for e in by_day.get(day, ()):
            kind, data = e.get('kind'), e.get('data') or {}
            if kind == 'mission':
                xp += int(data.get('xp', 0))
                if int(data.get('xp', 0)):
                    xp_log.append(dict(day=day.isoformat(), at=e['at'], xp=int(data.get('xp', 0)), why=e.get('summary') or 'Quest'))
                coins += float(data.get('coins', 0))
                ap_bonus += int(data.get('ap', 0))
                for s, g in (data.get('gains') or {}).items():
                    if s in index and finite(g):
                        raw[s] += clamp(g, -0.6, 0.6)
            elif kind == 'assess':
                s = data.get('stat')
                if s in index and s not in assessed and finite(data.get('value')):
                    assessed.add(s)
                    stats[s] = floor[s] = clamp(float(data['value']), 0, 20)
            elif kind == 'ability':
                a = adefs.get(data.get('ability'))
                if a and a['id'] not in unlocked:
                    unlocked.append(a['id'])
                    ap_spent += int(a.get('cost_ap', 1))
                    p = (a.get('grants') or {}).get('passive')
                    if p and p.get('stat') in index:
                        passive[p['stat']] = min(10, passive.get(p['stat'], 0) + min(5, p.get('pct', 0)))
            elif kind == 'redeem':
                coins -= float(data.get('cost', 0))
            elif kind == 'limit_break':
                s = data.get('stat')
                if s in caps:
                    caps[s] = min(caps[s] + 15, 145.0)
            else:
                m = modules.get(e.get('module'))
                if not m:
                    continue
                for s, d in feed_deltas(m, e).items():
                    per_mod[m['id']][s] += d
                deltas = feed_deltas(m, e)
                if not earns_xp(m, e):
                    continue
                xp_count[m['id']] += 1
                previous_xp = xp_mod[m['id']]
                if not negative or e['at'] < settings.get('negative_scoring_since', 0) or any(d > 0 for d in deltas.values()):
                    xp_mod[m['id']] += module_xp(m)
                elif any(d < 0 for d in deltas.values()):
                    xp_mod[m['id']] -= module_xp(m)
                day_xp_events[m['id']].append((e['id'], xp_mod[m['id']] - previous_xp))
        for mid, deltas in per_mod.items():
            cap = min(MODULE_DAILY_CAP, modules[mid].get('daily_cap', MODULE_DAILY_CAP))
            total = sum(abs(v) for v in deltas.values())
            scale = cap / total if total > cap else 1.0
            for s, d in deltas.items():
                if s in assessed:
                    raw[s] += d * scale
                    if d > 0 and s.startswith('flesh.'):
                        trained.add(s)
        for mid, amount in sorted(xp_mod.items()):
            gained = int(clamp(amount, -MODULE_XP_DAY, MODULE_XP_DAY))
            running = 0
            for event_id, contribution in day_xp_events[mid]:
                before = int(clamp(running, -MODULE_XP_DAY, MODULE_XP_DAY))
                running += contribution
                module_event_xp[event_id] = int(clamp(running, -MODULE_XP_DAY, MODULE_XP_DAY)) - before
            if gained:
                xp += gained
                n = xp_count[mid]
                xp_log.append(dict(day=day.isoformat(), at=None, xp=gained,
                                   why='%s: %d log%s' % (modules[mid].get('name') or mid, n, '' if n == 1 else 's')))
        for s in index:
            if s not in assessed:
                continue
            d, v, cap = raw.get(s, 0.0), stats[s], caps[s]
            if d > 0:
                d *= clamp((cap - v) / 60, 0.05, 1) * (1 + passive.get(s, 0) / 100)
            elif d < 0:
                d *= clamp(v / 60, 0.2, 1)
            if s in trained:
                last_fed[s] = day
            elif s in last_fed and (day - last_fed[s]).days > 7:
                d -= min(DECAY, max(0.0, v - floor[s]))
            value = v + clamp(d, -DAILY_STAT_CAP, DAILY_STAT_CAP)
            stats[s] = round(min(value, cap) if negative else clamp(value, 0, cap), 4)
        new_level = level_from(xp, negative)[0]
        if new_level > level:
            level_ups.append((day.isoformat(), new_level))
            level = new_level
        new_rank = overall_rank(stats, assessed)
        rnk = new_rank
        history.append(dict(date=day.isoformat(), level=level, power=power(stats, assessed), rank=rnk,
                            stats={s: round(stats[s], 2) for s in sorted(assessed)}))
        day += timedelta(days=1)
    level, into, nxt = level_from(xp, negative)
    return dict(stats={k: round(v, 2) for k, v in stats.items()}, caps=caps, assessed=sorted(assessed),
                floor=floor, level=level, xp=into, xp_next=nxt, xp_total=xp,
                ap=ap_for_level(level) + ap_bonus - ap_spent, coins=int(math.floor(coins)),
                power=power(stats, assessed), rank=overall_rank(stats, assessed),
                **{'class': classify(stats, assessed)}, history=history, unlocked=unlocked,
                level_ups=level_ups, passive=passive, xp_log=xp_log, module_event_xp=module_event_xp)


def day_totals(events, module_id, tz):
    """{day: (total_quantity, relapsed)} over applied events of one module."""
    out = {}
    for e in events:
        if e.get('status') != 'applied' or e.get('module') != module_id:
            continue
        d = day_of(e['at'], tz)
        total, bad = out.get(d, (0.0, False))
        q = float(e.get('quantity') or 0)
        out[d] = (total + max(q, 0), bad or q <= 0)
    return out


def streak(totals, today, kind='count'):
    """(current, best) runs of qualifying days. Today counts once logged; an unlogged today keeps yesterday's run,
    while a relapse or miss logged today ends it."""
    good = {d for d, (q, bad) in totals.items() if q > 0 and not (kind == 'abstain_streak' and bad)}
    best = run = 0
    prev = None
    for d in sorted(good):
        run = run + 1 if prev and (d - prev).days == 1 else 1
        best = max(best, run)
        prev = d
    if today in totals and today not in good:
        return 0, best
    cur, d = 0, today if today in good else today - timedelta(days=1)
    while d in good:
        cur += 1
        d -= timedelta(days=1)
    return cur, best
