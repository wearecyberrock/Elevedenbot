"""Questionnaire answers -> starting stats (0-20), class, modules, quests, targets and settings."""
import math

from .engine import clamp, classify, default_assessed, finite, fmt_minutes, hhmm, load, minutes, stats_index
from .library import abstain_module, builtin
from .schema import slug

DAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
DIFFICULTY = {'Casual': 0.75, 'Hunter': 1.0, 'Monarch': 1.3}
DIFF_ORDER = {'casual': 0, 'hunter': 1, 'monarch': 2}
FREQ = {'never': 0, '1-2/week': 1, '3-4/week': 2, '5+/week': 3}
DEFAULT_SHOP = [dict(item='gaming', label='1 h of gaming', cost=50), dict(item='snack', label='A treat', cost=30),
                dict(item='movie', label='Movie night', cost=80)]
START_MAX = 20.0
SLEEP_NEED = 8 * 60 + 15
PREP = 60


def questionnaire():
    return load('questionnaire.json')


def _questions():
    return {q['id']: q for g in questionnaire()['groups'] for q in g['questions']}


def _schedule(value):
    if not isinstance(value, list) or len(value) > 40:
        raise ValueError('Invalid schedule')
    out = []
    for item in value:
        if not isinstance(item, dict) or item.keys() - {'title', 'day', 'start', 'end'}:
            raise ValueError('Invalid schedule entry')
        title = item.get('title')
        if not isinstance(title, str) or not title.strip() or len(title) > 40:
            raise ValueError('Schedule entries need a title')
        if item.get('day') not in DAYS:
            raise ValueError('Schedule day must be mon..sun')
        if minutes(item.get('start')) >= minutes(item.get('end')):
            raise ValueError('Schedule start must be before end')
        out.append(dict(title=title.strip(), day=item['day'], start=item['start'], end=item['end']))
    return out


def normalize(answers):
    if not isinstance(answers, dict):
        raise ValueError('Answers must be an object')
    qs = _questions()
    unknown = set(answers) - set(qs)
    if unknown:
        raise ValueError('Unknown answers: ' + ', '.join(sorted(unknown))[:200])
    out = {}
    for qid, q in qs.items():
        value = answers.get(qid)
        if value is None or value == '':
            if q.get('required'):
                raise ValueError('Answer required: ' + qid)
            out[qid] = q.get('default', [] if q['type'] in ('multi', 'schedule') else None)
            continue
        t = q['type']
        if t == 'text':
            if not isinstance(value, str) or len(value) > q.get('max', 140):
                raise ValueError('Invalid answer: ' + qid)
            value = value.strip()
            if q.get('required') and not value:
                raise ValueError('Answer required: ' + qid)
        elif t == 'number':
            if not finite(value) or isinstance(value, bool) or not q.get('min', 0) <= value <= q.get('max', 1e6):
                raise ValueError('Invalid answer: ' + qid)
        elif t == 'select':
            if value not in q['options']:
                raise ValueError('Invalid answer: ' + qid)
        elif t == 'multi':
            if not isinstance(value, list) or len(value) > 12 or not all(isinstance(v, str) and 0 < len(v.strip()) <= 40 for v in value):
                raise ValueError('Invalid answer: ' + qid)
            if not q.get('allow_other') and set(value) - set(q['options']):
                raise ValueError('Invalid answer: ' + qid)
            value = list(dict.fromkeys(v.strip().lower() for v in value))
        elif t == 'scale':
            if type(value) is not int or not 1 <= value <= 5:
                raise ValueError('Invalid answer: ' + qid)
        elif t == 'time':
            hhmm(value)
        elif t == 'bool':
            if not isinstance(value, bool):
                raise ValueError('Invalid answer: ' + qid)
        elif t == 'schedule':
            value = _schedule(value)
        out[qid] = value
    return out


def starting_stats(a):
    freq = FREQ[a['exercise_freq']]
    pushups, plank, run = a.get('max_pushups'), a.get('max_plank_sec'), a.get('max_run_km')
    sleep_q = a.get('sleep_quality') or 3
    s = {}
    s['flesh.strength'] = (pushups / 3 if pushups is not None else 0) * 0.6 + (2 + freq * 3.5) * (0.4 if pushups is not None else 1)
    endu = [2 + freq * 3.5]
    if plank is not None:
        endu.append(plank / 9)
    if run is not None:
        endu.append(run * 3)
    s['flesh.endurance'] = sum(endu) / len(endu)
    s['flesh.agility'] = 2 + freq * 2.5
    s['flesh.flexibility'] = 2 + freq * 1.5
    s['flesh.vitality'] = sleep_q * 2.5 + (3 if 7 * 60 <= (minutes(a['wake_time']) - minutes(a['sleep_time'])) % 1440 <= 10 * 60 else 0)
    s['flesh.presence'] = 5 + (2 if freq >= 2 else 0) + (1.5 if a.get('grooming_routine') == 'Structured AM/PM routine' else (0.5 if a.get('grooming_routine') == 'Basic' else 0))
    s['mind.intellect'] = 4 + min(8, (a.get('study_hours') or 0) * 1.5) + {'never': 0, 'monthly': 1, 'weekly': 3, 'daily': 5}[a['reading']]
    focus, scroll = a.get('focus') or 3, a.get('doomscroll') or 3
    s['mind.focus'] = 5 + focus * 2.5 - scroll * 1.5
    soc_conf = a.get('social_confidence') or 3
    s['mind.communication'] = 5 + soc_conf * 1.5
    s['mind.emotional_balance'] = 6 + sleep_q * 1.5
    s['mind.social_bond'] = 5 + soc_conf * 1.5
    s['spirit.willpower'] = 5 + freq * 1.5 + (2 if minutes(a['wake_time']) <= 6 * 60 else 0) + min(3, len(a.get('habits_to_start') or ()))
    s['spirit.integrity'] = 10
    s['spirit.faith'] = 8 if a['faith_matters'] else 6
    s['spirit.growth'] = 5 + min(5, len(a.get('skills_to_grow') or ())) + (2 if a.get('why') else 0)
    grow = set(a.get('skills_to_grow') or ())
    hobbies = (a.get('hobbies') or '').lower()
    s['skills.math'] = 4 + (3 if 'math' in grow else 0)
    s['skills.art'] = 2 + (4 if 'art' in grow or any(w in hobbies for w in ('draw', 'paint', 'art', 'sketch')) else 0)
    s['skills.school'] = (6 + min(6, (a.get('study_hours') or 0) * 1.5)) if a['student'] else 0
    out = {k: 0.0 for k in stats_index()}
    for k, v in s.items():
        out[k] = round(clamp(v, 0, START_MAX), 1)
    return out


def _commitments(a):
    return list(a.get('classes') or ()) + list(a.get('work_blocks') or ())


def targets(a):
    """Per-weekday wake and bed targets: bedtime = first commitment - commute - 60 min - 8 h 15 m."""
    default_wake = minutes(a.get('wake_time') or '06:30')
    commute = int(a.get('commute_min') or 0)
    out = {}
    for day in DAYS:
        starts = [minutes(c['start']) for c in _commitments(a) if c['day'] == day]
        wake = default_wake
        if starts:
            wake = min(min(starts) - commute - PREP, default_wake + 120)
            wake = max(wake, 4 * 60)
        out[day] = dict(wake=fmt_minutes(wake), bed=fmt_minutes(wake - SLEEP_NEED))
    out['default'] = dict(wake=fmt_minutes(default_wake), bed=fmt_minutes(default_wake - SLEEP_NEED))
    return out


def overload_start(template, a, difficulty, injured):
    o = template['overload']
    mult = DIFFICULTY[difficulty] * (0.5 if injured else 1.0)
    source = a.get(o['from'])
    if source is not None and source > 0:
        target = source * o['ratio'] * mult
    else:
        target = o['default'] * (0.5, 0.75, 1.0, 1.4)[FREQ[a['exercise_freq']]] * mult
    step = o.get('step', 1)
    top = o['max'] * (0.5 if injured else 1)
    target = clamp(math.floor(target / step + 0.5) * step, o['min'], top)
    return dict(target=target, max=top, step=step)


def module_set(a, consent):
    lib = builtin()
    need = dict(faith=a['faith_matters'], no_faith=not a['faith_matters'], student=a['student'],
                consent_writing=consent['writing'], consent_contacts_meta=consent['contacts_meta'])
    mods = {}
    for mid, m in lib.items():
        if m.get('template'):
            continue
        if m.get('requires') and not need.get(m['requires'], False):
            continue
        mods[mid] = m
    for habit in a.get('habits_to_quit') or ():
        m = abstain_module(habit, reason='You said you want to quit %s' % habit)
        mods[m['id']] = m
    return mods


def onboard(answers):
    a = normalize(answers)
    consent = dict(writing=a['consent_writing'], contacts_meta=a['consent_contacts_meta'],
                   contacts_content=a['consent_contacts_content'])
    difficulty = a['difficulty']
    injured = bool((a.get('injuries') or '').strip()) and (a['injuries'].strip().lower() not in ('none', 'no', 'n/a', 'nope'))
    stats = starting_stats(a)
    assessed = default_assessed()
    assessed = [s for s in assessed if not (s == 'skills.school' and not a['student'])]
    mods = module_set(a, consent)
    rank_of = {'casual': 0, 'hunter': 1, 'monarch': 2}[difficulty.lower()]
    overload, daily = {}, ['wake']
    for m in mods.values():
        for t in m.get('missions') or ():
            if t.get('type') != 'daily' or t['key'] == 'wake':
                continue
            if DIFF_ORDER.get(t.get('difficulty', 'casual'), 0) > rank_of:
                continue
            if t.get('overload'):
                overload[t['key']] = overload_start(t, a, difficulty, injured)
            daily.append(t['key'])
    settings = dict(
        name=a['name'], pronouns=a.get('pronouns') or '', timezone=a['timezone'], why=a.get('why') or '',
        difficulty=difficulty, pings=a['pings'], quiet_start=a['quiet_start'], quiet_end=a['quiet_end'],
        penalty_zone=a['penalty_zone'], consent=consent, faith=a['faith_matters'], student=a['student'],
        commute_min=a.get('commute_min') or 0, wake_time=a['wake_time'], sleep_time=a['sleep_time'],
        classes=a.get('classes') or [], work_blocks=a.get('work_blocks') or [],
        injuries=a.get('injuries') or '', physical_cap=0.5 if injured else 1.0, targets=targets(a),
        physique_goal=a.get('physique_goal') or 'Body recomposition',
        grooming_routine=a.get('grooming_routine') or 'Basic',
        screen_time_limit_h=a.get('screen_time_limit_h') or 3,
        phone_enforcement=a.get('phone_enforcement') or 'Soft JARVIS confront',
        social_goal=a.get('social_goal') or '',
        monthly_income_target=a.get('monthly_income_target'),
        wealth_focus=a.get('wealth_focus') or [],
        auto_evolve_domains=a.get('auto_evolve_domains') or [],
        shop=[dict(x) for x in DEFAULT_SHOP], dictionary=[], title='Novice', teach_mode=False,
        preclass_checkins=bool(a['student']), daily=daily)
    goals = []
    if a.get('why'):
        goals.append(dict(key='why', title=a['why'][:80]))
    if a.get('social_goal'):
        goals.append(dict(key='social-goal', title=a['social_goal'][:80]))
    for habit in a.get('habits_to_start') or ():
        goals.append(dict(key='start-' + slug(habit), title=('Make %s a habit (21 days)' % habit)[:80]))
    return dict(answers=a, settings=settings, consent=consent,
                baseline=dict(stats=stats, assessed=assessed, caps={}),
                modules=mods, overload=overload, goals=goals,
                **{'class': classify(stats, assessed)})
