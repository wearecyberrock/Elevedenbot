"""Quests: daily (with progressive overload), weekly, side, hidden, penalty, goals, plans, assessment, redemption."""
from datetime import timedelta
import math

from .engine import clamp, day_start, rank, stamp, stats_index

DAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
REWARDS = {
    'daily': dict(xp=20, coins=10), 'penalty': dict(xp=20, coins=0), 'weekly': dict(xp=100, coins=50),
    'side': dict(xp=30, coins=15), 'hidden': dict(xp=80, coins=40), 'goal': dict(xp=150, coins=50),
    'plan': dict(xp=15, coins=5), 'assessment': dict(xp=60, coins=20, ap=1),
    'redemption': dict(xp=30, coins=0, gains={'spirit.integrity': 0.3}),
}
OVERLOAD_RATE = {'Casual': 0.05, 'Hunter': 0.075, 'Monarch': 0.10}
HUNTER_TARGET = {'pushups': 100, 'situps': 100, 'squats': 100, 'run': 10}
SIDE_TARGET = {'reps': 20, 'min': 20, 's': 60, 'km': 1, 'pages': 10, 'h': 1, 'day': 1, 'class': 1, 'task': 1}
HIDDEN = (dict(key='triple', title='Log 3 different trackers in one day', unit='day', target=1),
          dict(key='dawn', title='Wake before 05:30', unit='day', target=1),
          dict(key='centurion', title='100 push-ups in a single day', unit='day', target=1))
ASSESS = {
    'flesh.combat': dict(title='Assessment: Combat', also='skills.combat_technique', steps=[
        dict(module='combat_training', option='shadowbox', min=6, label='Shadowbox 2 rounds (6 min)'),
        dict(module='pushups', min=1, label='Push-up test: one max set'),
        dict(module='plank', min=1, label='Plank test: hold as long as you can'),
        dict(module='self_defence_quiz', min=1, label='Self-defence quiz (ask me for it)')]),
    'mind.memory': dict(title='Assessment: Memory', steps=[dict(module='memory_quiz', min=1, label='Memory quiz (ask me for it)')]),
    'skills.coding': dict(title='Assessment: Coding', steps=[dict(module='coding', min=30, label='One 30-minute coding session')]),
}


def reward(kind, streak_days=0):
    r = dict(REWARDS.get(kind, REWARDS['side']))
    if streak_days >= 7 and r.get('coins'):
        r['coins'] = int(math.floor(r['coins'] * 1.5))
    return r


def monday(day):
    return day - timedelta(days=day.weekday())


def wake_target(day, settings):
    t = settings.get('targets') or {}
    return (t.get(DAYS[day.weekday()]) or t.get('default') or {}).get('wake') or settings.get('wake_time') or '06:30'


def bed_target(day, settings):
    t = settings.get('targets') or {}
    return (t.get(DAYS[day.weekday()]) or t.get('default') or {}).get('bed') or '22:15'


def _fmt12(value):
    h, m = (int(x) for x in value.split(':'))
    return '%d:%02d%s' % ((h % 12) or 12, m, 'am' if h < 12 else 'pm')


def daily(day, settings, modules, overload, tz, streak_days=0, penalty=()):
    """The day's 'Preparation to Become Strong' set."""
    out = []
    start, end = day_start(day, tz), day_start(day + timedelta(days=1), tz)
    templates = {}
    for m in modules.values():
        if m.get('status') != 'active':
            continue
        for t in m.get('missions') or ():
            if t.get('type') == 'daily':
                templates[t['key']] = (m, t)
    for key in settings.get('daily') or ['wake']:
        if key not in templates:
            continue
        m, t = templates[key]
        mid = 'd-%s-%s' % (day.isoformat(), key)
        if key == 'wake':
            target_time = wake_target(day, settings)
            out.append(dict(id=mid, type='daily', key=key, module='wake', title=t['title'].replace('{time}', _fmt12(target_time)),
                            desc='First activity or check-in by %s' % target_time, progress=0, target=1, unit='check',
                            status='open', reward=reward('daily', streak_days), due=stamp(day, target_time, tz),
                            window=[start, end], day=day.isoformat()))
            continue
        state = overload.get(key)
        target = state['target'] if state else t.get('target', 1)
        target = int(target) if float(target).is_integer() else target
        goal = HUNTER_TARGET.get(key)
        desc = ('→ %s (Hunter)' % goal) if goal and state and state.get('max', goal) >= goal else (('→ %s' % state['max']) if state else '')
        out.append(dict(id=mid, type='daily', key=key, module=m['id'], title=t['title'].replace('{target}', str(target)),
                        desc=desc, progress=0, target=target, unit=t.get('unit', m['unit']), status='open',
                        reward=reward('daily', streak_days), due=end, window=[start, end], day=day.isoformat()))
    for key, target in penalty:
        if key in templates:
            m, t = templates[key]
            out.append(dict(id='x-%s-%s' % (day.isoformat(), key), type='penalty', key=key, module=m['id'],
                            title='Penalty Zone: ' + t['title'].replace('{target}', str(target)), desc='Failed yesterday: doubled',
                            progress=0, target=target, unit=t.get('unit', m['unit']), status='open',
                            reward=reward('penalty'), due=end, window=[start, end], day=day.isoformat()))
    return out


def overload_step(state, done_days, difficulty, key):
    """Weekly progressive overload: +5-10% when at least 5 of the last 7 dailies were completed."""
    if done_days < 5 or state['target'] >= state['max']:
        return None
    step = state.get('step', 1)
    grown = state['target'] * (1 + OVERLOAD_RATE.get(difficulty, 0.075))
    new = max(state['target'] + step, math.floor(grown / step + 0.5) * step)
    new = min(state['max'], new)
    return int(new) if float(new).is_integer() else round(new, 1)


def weekly(mon, settings, modules, tz, classes_this_week=0, money_active=False):
    start, end = day_start(mon, tz), day_start(mon + timedelta(days=7), tz)
    base = dict(type='weekly', status='open', reward=reward('weekly'), due=end, window=[start, end], day=mon.isoformat(), progress=0)
    out = [dict(base, id='w-%s-workouts' % mon, key='workouts', title='Work out 5 of 7 days', target=5, unit='days')]
    if modules.get('sleep', {}).get('status') == 'active':
        out.append(dict(base, id='w-%s-sleep' % mon, key='sleep', module='sleep', title='Average 7 h of sleep', target=7, unit='h'))
    if settings.get('student') and modules.get('class_attendance', {}).get('status') == 'active' and classes_this_week:
        out.append(dict(base, id='w-%s-attendance' % mon, key='attendance', module='class_attendance',
                        title='Attend all %d classes' % classes_this_week, target=classes_this_week, unit='classes'))
    if settings.get('student') and modules.get('study', {}).get('status') == 'active':
        out.append(dict(base, id='w-%s-study' % mon, key='study', module='study', title='Study 6 hours', target=360, unit='min'))
    if money_active:
        out.append(dict(base, id='w-%s-money-days' % mon, key='money-days', title='Track your money 5 of 7 days', target=5, unit='days'))
        out.append(dict(base, id='w-%s-no-spend' % mon, key='no-spend', title='2 no-spend days', target=2, unit='days'))
    return out


def side(mon, stats, assessed, modules, tz, names=None):
    index = stats_index()
    start, end = day_start(mon, tz), day_start(mon + timedelta(days=7), tz)
    weakest = sorted((s for s in assessed if not s.startswith('materials.')), key=lambda s: (stats.get(s, 0), s))
    out, used = [], set()
    for stat in weakest:
        best = None
        for m in sorted(modules.values(), key=lambda m: m['id']):
            if m.get('status') != 'active' or m.get('sensor') or m['kind'] not in ('count', 'duration', 'amount', 'boolean') or m['id'] in used:
                continue
            gain = sum(f['gain'] / f.get('per', 1) for f in m.get('feeds') or () if f['stat'] == stat)
            if gain > 0 and m['domain'] != 'materials.wealth' and (best is None or gain > best[0]):
                best = (gain, m)
        if not best:
            continue
        m = best[1]
        used.add(m['id'])
        target = SIDE_TARGET.get(m['unit'], 1) * (3 if m['kind'] != 'boolean' else 3)
        name = (names or {}).get(stat) or index[stat]['name']
        out.append(dict(id='s-%s-%s' % (mon, m['id']), type='side', key=m['id'], module=m['id'],
                        title='%s: %s %s this week' % (m['name'], target, m['unit']), desc='Boost %s (%s)' % (name, rank(stats.get(stat, 0))),
                        progress=0, target=target, unit=m['unit'], status='open', reward=reward('side'), due=end,
                        window=[start, end], day=mon.isoformat()))
        if len(out) == 2:
            break
    return out


def hidden(mon, tz):
    start, end = day_start(mon, tz), day_start(mon + timedelta(days=7), tz)
    return [dict(id='h-%s-%s' % (mon, h['key']), type='hidden', key=h['key'], title=h['title'], desc='', progress=0,
                 target=h['target'], unit=h['unit'], status='hidden', reward=reward('hidden'), due=end,
                 window=[start, end], day=mon.isoformat()) for h in HIDDEN]


def assessments(assessed, modules, now):
    out = []
    for stat, a in ASSESS.items():
        if stat in assessed or not all(modules.get(s['module'], {}).get('status') == 'active' for s in a['steps']):
            continue
        out.append(dict(id='a-' + stat.replace('.', '-'), type='assessment', key=stat, title=a['title'],
                        desc=' · '.join(s['label'] for s in a['steps']), progress=0, target=len(a['steps']), unit='steps',
                        status='open', reward=reward('assessment'), due=None, window=[now - 7 * 86400, None],
                        steps=[dict(s, done=False) for s in a['steps']]))
    return out


def _in(e, window):
    lo, hi = window
    return e.get('status') == 'applied' and (lo is None or e['at'] >= lo) and (hi is None or e['at'] < hi)


def progress(mission, events, tz, modules=None, settings=None):
    """Recompute a mission's progress from the applied events (no side effects)."""
    win = mission.get('window') or [None, None]
    evs = [e for e in events if _in(e, win)]
    t, key = mission['type'], mission.get('key')
    if t in ('daily', 'penalty'):
        if key == 'wake':
            return 1 if any(e.get('module') == 'wake' and float(e.get('quantity') or 0) > 0 and e['at'] <= mission['due'] for e in evs) else 0
        return round(sum(float(e.get('quantity') or 0) for e in evs if e.get('module') == mission.get('module')), 2)
    if t == 'weekly':
        if key == 'workouts':
            days = {int((e['at'] - win[0]) // 86400) for e in evs if (modules or {}).get(e.get('module'), {}).get('domain', '').startswith('fitness.')}
            return len(days)
        if key == 'sleep':
            nights = [float(e['quantity']) for e in evs if e.get('module') == 'sleep']
            return round(sum(nights) / len(nights), 2) if len(nights) >= 4 else 0
        if key == 'attendance':
            return sum(1 for e in evs if e.get('module') == 'class_attendance' and float(e.get('quantity') or 0) > 0)
        return round(sum(float(e.get('quantity') or 0) for e in evs if e.get('module') == mission.get('module')), 2)
    if t in ('side', 'plan'):
        if not mission.get('module'):
            return mission.get('progress', 0)
        return round(sum(max(0.0, float(e.get('quantity') or 0)) for e in evs if e.get('module') == mission['module']), 2)
    if t == 'hidden':
        days = {}
        for e in evs:
            d = int((e['at'] - win[0]) // 86400)
            days.setdefault(d, []).append(e)
        if key == 'triple':
            # Trackers the person logs; sensor trackers (writing, AI dependency...) are the system's, not theirs.
            mine = lambda e: e.get('module') and not (modules or {}).get(e['module'], {}).get('sensor')
            return 1 if any(len({e['module'] for e in group if mine(e)}) >= 3 for group in days.values()) else 0
        if key == 'centurion':
            return 1 if any(sum(float(e.get('quantity') or 0) for e in group if e.get('module') == 'pushups') >= 100 for group in days.values()) else 0
        if key == 'dawn':
            from .engine import local
            return 1 if any(e.get('module') == 'wake' and local(e['at'], tz).hour * 60 + local(e['at'], tz).minute < 330 for e in evs) else 0
    if t == 'assessment':
        return sum(1 for s in assessment_steps(mission, events) if s['done'])
    return mission.get('progress', 0)


def assessment_steps(mission, events):
    win = mission.get('window') or [None, None]
    steps = []
    for s in mission.get('steps') or ():
        q = [float(e.get('quantity') or 0) for e in events if _in(e, win) and e.get('module') == s['module']
             and (not s.get('option') or (e.get('data') or {}).get('option') == s['option'])]
        best = max(q) if q else 0
        steps.append(dict(s, done=best >= s['min'], best=best))
    return steps


def assessment_values(mission, events):
    """Starting values (0-20) once an assessment's steps are done."""
    best = {s['module']: s['best'] for s in assessment_steps(mission, events)}
    stat = mission['key']
    if stat == 'flesh.combat':
        quiz = best.get('self_defence_quiz', 0)
        return {'flesh.combat': round(clamp(best.get('pushups', 0) / 6 + best.get('plank', 0) / 40 + 2, 0, 20), 1),
                'skills.combat_technique': round(clamp(quiz / 6 + best.get('combat_training', 0) / 6, 0, 20), 1)}
    if stat == 'mind.memory':
        return {stat: round(clamp(best.get('memory_quiz', 0) / 5, 0, 20), 1)}
    if stat == 'skills.coding':
        return {stat: round(clamp(4 + best.get('coding', 0) / 15, 0, 20), 1)}
    return {stat: 5.0}


def redemption(event_id, now, tz):
    return dict(id='r-' + event_id[:12], type='redemption', key='redemption',
                title='Redemption: make it right', desc='Apologise or repair it, then reflect on it. Mark it done when you have.',
                progress=0, target=1, unit='check', status='open', reward=reward('redemption'), due=now + 3 * 86400,
                window=[now, None])


def goal(key, title, now):
    return dict(id='g-' + key[:40], type='goal', key=key, title=title, desc='Main goal', progress=0, target=1, unit='check',
                status='open', reward=reward('goal'), due=None, window=[now, None])


def plan(op, tz):
    from datetime import date
    day = date.fromisoformat(op['date'])
    start, end = stamp(day, op['start'], tz), stamp(day, op['end'], tz)
    if end <= start:
        end += 86400
    pid = 'p-%s-%s-%s' % (op['date'], op['start'].replace(':', ''), ''.join(c for c in op['title'].lower() if c.isalnum())[:16])
    return dict(id=pid, type='plan', key='plan', module=op.get('module'), title=op['title'], desc='%s %s-%s' % (op['date'], op['start'], op['end']),
                progress=0, target=(end - start) / 60 if op.get('module') else 1, unit='min' if op.get('module') else 'check',
                status='open', reward=reward('plan'), due=end, window=[start, end])
