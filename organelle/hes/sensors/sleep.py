"""Sleep inference from own-message gaps, with coverage holes so link outages do not look like sleep."""
from datetime import datetime, time as dtime, timedelta

from .wa_activity import BUCKET

MIN_GAP = 3 * 3600
BED_PAD = 600
WAKE_PAD = 900
FINAL_HOUR = 15


def _at(cal, h, m, tz):
    return datetime.combine(cal, dtime(h, m), tzinfo=tz).timestamp()


def infer(times, wake_date, tz, coverage=None, now=None):
    """Night ending on calendar date `wake_date`.

    Longest gap of 3 h or more that starts 20:00-08:00 and ends 03:00-14:00.
    bed = start + 10 min, wake = end - 15 min. `coverage` is a set of 10-minute buckets
    in which the link was connected (None = unknown). Returns None when nothing can be said yet.
    """
    prev = wake_date - timedelta(days=1)
    lo, hi = _at(prev, 12, 0, tz), _at(wake_date, FINAL_HOUR, 0, tz)
    if now is not None:
        hi = min(hi, now)
    ts = sorted(t for t in times if lo <= t <= hi)
    start_lo, start_hi = _at(prev, 20, 0, tz), _at(wake_date, 8, 0, tz)
    end_lo, end_hi = _at(wake_date, 3, 0, tz), _at(wake_date, 14, 0, tz)
    best = None
    for a, b in zip(ts, ts[1:]):
        if b - a >= MIN_GAP and start_lo <= a <= start_hi and end_lo <= b <= end_hi:
            if best is None or b - a > best[1] - best[0]:
                best = (a, b)
    provisional = now is None or now < _at(wake_date, FINAL_HOUR, 0, tz)
    if best is None:
        night = [t for t in ts if start_lo <= t <= start_hi]
        late = [t for t in night if _at(wake_date, 2, 0, tz) <= t <= _at(wake_date, 5, 0, tz)]
        if len(night) >= 4 and late and (now is None or now >= _at(wake_date, 8, 0, tz)):
            return dict(date=wake_date.isoformat(), all_nighter=True, bed=None, wake=None, hours=0.0,
                        confidence=0.5, status='pending_confirm', provisional=provisional)
        return None
    a, b = best
    bed, wake = a + BED_PAD, b - WAKE_PAD
    hours = round(max(0.0, wake - bed) / 3600, 2)
    conf = 0.9
    evening = [t for t in ts if _at(prev, 18, 0, tz) <= t <= a]
    if len(evening) < 2:
        conf -= 0.15
    if hours > 12:
        conf -= 0.2
    elif hours < 3.5:
        conf -= 0.1
    hole = 0.0
    if coverage is not None:
        buckets = range(int(a // BUCKET) + 1, int(b // BUCKET))
        if buckets:
            hole = sum(1 for k in buckets if k not in coverage) / len(buckets)
        if hole > 0.25:
            conf -= 0.4
    conf = round(max(0.0, conf), 2)
    return dict(date=wake_date.isoformat(), all_nighter=False, bed=bed, wake=wake, hours=hours, confidence=conf,
                coverage_hole=round(hole, 2), status='applied' if conf >= 0.6 else 'pending_confirm',
                provisional=provisional)
