"""Deterministic adaptive detectors. Each returns ops that go through apply_ops(source='system')."""
from collections import Counter
from datetime import timedelta

from .engine import day_of

COOLDOWN = 7 * 86400
DAY = 86400


def _recent(events, module, now, days):
    return [e for e in events if e.get('module') == module and e.get('status') == 'applied' and now - days * DAY <= e['at'] <= now]


def skipping_classes(ctx):
    if not ctx['settings'].get('student'):
        return None
    att = _recent(ctx['events'], 'class_attendance', ctx['now'], 7)
    skipped = sum(1 for e in att if float(e.get('quantity') or 0) <= 0)
    if skipped < 2:
        return None
    return dict(metric=dict(skipped=skipped), text='You missed %d classes this week. Pre-class check-ins are on.' % skipped, ops=[
        dict(op='set_flag', flag='preclass_checkins', value=True),
        dict(op='propose_mission', type='side', key='scholar', title='Scholar quest: attend your next 5 classes',
             module='class_attendance', target=5, unit='classes')])


def sleep_debt(ctx):
    nights = [float(e['quantity']) for e in _recent(ctx['events'], 'sleep', ctx['now'], 7)]
    if len(nights) < 4:
        return None
    avg = sum(nights) / len(nights)
    if avg >= 6.5:
        return None
    bed = ctx.get('bed') or '22:30'
    return dict(metric=dict(avg_sleep=round(avg, 2)), text='Sleep debt: %.1f h a night. Sleep Recovery plan started.' % avg, ops=[
        dict(op='propose_mission', type='side', key='sleep-recovery', title='Sleep Recovery: 21 h of sleep over 3 nights',
             module='sleep', target=21, unit='h'),
        dict(op='checkin', at=bed, text='Sleep Recovery: lights out by %s tonight.' % bed)])


def comms_decline(ctx):
    scores = ctx.get('writing_daily') or []
    today = ctx['today']
    recent = [s for d, s in scores if (today - d).days < 7]
    prior = [s for d, s in scores if 7 <= (today - d).days < 28]
    if len(recent) < 3 or len(prior) < 5:
        return None
    a7, a28 = sum(recent) / len(recent), sum(prior) / len(prior)
    if a7 >= a28 - 5:
        return None
    words = [w for w, _ in Counter(ctx.get('misspellings') or []).most_common(8)]
    return dict(metric=dict(avg7=round(a7, 1), avg28=round(a28, 1)), text='Your writing dipped this week. Spelling quiz unlocked.', ops=[
        dict(op='propose_mission', type='side', key='spelling-quiz', title='Spelling quiz: ' + ', '.join(words[:5]) if words else 'Spelling quiz',
             module='spelling_quiz', target=60, unit='score', data=dict(words=words))])


def exercise_lapse(ctx):
    fit = {mid for mid, m in ctx['modules'].items() if m.get('domain', '').startswith('fitness.')}
    evs = [e for e in ctx['events'] if e.get('module') in fit and e.get('status') == 'applied']
    now = ctx['now']
    recent = [e for e in evs if e['at'] >= now - 5 * DAY]
    before = [e for e in evs if now - 28 * DAY <= e['at'] < now - 5 * DAY]
    if recent or not before:
        return None
    return dict(metric=dict(days_since=round((now - max(e['at'] for e in before)) / DAY, 1)),
                text='Five days without training. Comeback mission ready.', ops=[
        dict(op='propose_mission', type='side', key='comeback', title='Comeback: 10 push-ups today', module='pushups', target=10, unit='reps')])


def ai_dependency_high(ctx):
    evs = _recent(ctx['events'], 'ai_dependency', ctx['now'], 7)
    d = sum(1 for e in evs if float(e.get('quantity') or 0) < 0)
    l = sum(1 for e in evs if float(e.get('quantity') or 0) > 0)
    if d + l < 5 or d / (d + l) <= 0.6:
        return None
    return dict(metric=dict(delegate_share=round(d / (d + l), 2)), text='Teach mode on: try first, then ask.', ops=[
        dict(op='set_flag', flag='teach_mode', value=True),
        dict(op='propose_mission', type='side', key='try-first', title='Try first: 3 tasks attempted for 20 min before asking AI',
             target=3, unit='tasks')])


def abstain_relapse(ctx):
    out = []
    for mid, m in ctx['modules'].items():
        if m['kind'] != 'abstain_streak' or m.get('status') != 'active':
            continue
        if any(float(e.get('quantity') or 0) <= 0 for e in _recent(ctx['events'], mid, ctx['now'], 3)):
            out.append(m)
    if not out:
        return None
    m = out[0]
    return dict(metric=dict(module=m['id']), text='Evening check-in set for %s.' % m['name'], ops=[
        dict(op='checkin', at='20:00', module=m['id'], text='Evening check-in: how is %s going today? One day at a time.' % m['name'])])


def quest_difficulty(ctx):
    """quest_too_hard / quest_too_easy on overload dailies over the last 7 days."""
    results = []
    for key, rows in (ctx.get('daily_history') or {}).items():
        last = rows[-7:]
        if len(last) < 7:
            continue
        done = sum(1 for r in last if r['status'] == 'done')
        if done <= 2:
            results.append(('quest_too_hard:' + key, dict(metric=dict(done=done), text='Quest eased: %s' % key,
                                                          ops=[dict(op='adjust_target', key=key, factor=0.85)])))
        elif done == 7 and sum(1 for r in last if r['progress'] >= 1.5 * r['target']) >= 4:
            results.append(('quest_too_easy:' + key, dict(metric=dict(done=done), text='Quest raised: %s' % key,
                                                          ops=[dict(op='adjust_target', key=key, factor=1.15)])))
    return results


DETECTORS = (('skipping_classes', skipping_classes), ('sleep_debt', sleep_debt), ('comms_decline', comms_decline),
             ('exercise_lapse', exercise_lapse), ('ai_dependency_high', ai_dependency_high),
             ('abstain_relapse', abstain_relapse))


def run(ctx, last_runs):
    """[(detector, result)] for detectors that fire and are out of cooldown. `last_runs`: {detector: at}."""
    now = ctx['now']
    out = []
    for name, fn in DETECTORS:
        if now - last_runs.get(name, 0) < COOLDOWN:
            continue
        r = fn(ctx)
        if r:
            out.append((name, r))
    for name, r in quest_difficulty(ctx):
        if now - last_runs.get(name, 0) >= COOLDOWN:
            out.append((name, r))
    return out
