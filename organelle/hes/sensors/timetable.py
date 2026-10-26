"""Class timetable: what is on today and which check-ins are due (10 minutes before class)."""
from datetime import datetime, time as dtime

from ..engine import hhmm, local

DAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
LEAD = 600


def classes_on(cal_date, schedule):
    day = DAYS[cal_date.weekday()]
    return sorted((c for c in schedule or () if c.get('day') == day), key=lambda c: c['start'])


def starts(cal_date, schedule, tz):
    out = []
    for c in classes_on(cal_date, schedule):
        h, m = hhmm(c['start'])
        out.append((datetime.combine(cal_date, dtime(h, m), tzinfo=tz).timestamp(), c))
    return out


def due(now, schedule, tz, lead=LEAD):
    """Classes starting within the next `lead` seconds."""
    today = local(now, tz).date()
    return [(at, c) for at, c in starts(today, schedule, tz) if now <= at <= now + lead]


def count_week(monday, schedule, upto=None):
    from datetime import timedelta
    n = 0
    for i in range(7):
        d = monday + timedelta(days=i)
        if upto is None or d <= upto:
            n += len(classes_on(d, schedule))
    return n
