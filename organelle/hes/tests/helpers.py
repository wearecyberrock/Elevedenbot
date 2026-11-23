"""Shared fixtures for the HES unit tests: a fixed clock, fake users and questionnaire answers."""
from datetime import datetime
import os
from pathlib import Path
import tempfile
import unittest
from zoneinfo import ZoneInfo

from hes.store import HesStore

JM = ZoneInfo('America/Jamaica')
HOUR = 3600
DAY = 86400


def at(y, mo, d, h=12, mi=0):
    return datetime(y, mo, d, h, mi, tzinfo=JM).timestamp()


# Tuesday 27 October 2026, 10:00 in Jamaica.
T0 = at(2026, 10, 27, 10)

USERS = {
    'dev': dict(role='developer', enabled=True),
    'admin': dict(role='admin', enabled=True),
    'client': dict(role='client', enabled=True),
    'client2': dict(role='client', enabled=True),
    'staff': dict(role='staff', enabled=True),
    'off': dict(role='client', enabled=False),
}

# Shak's timetable as onboarding takes it.
CLASSES = [
    dict(title='COMP2130', day='mon', start='10:00', end='11:00'),
    dict(title='COMP2130 lab', day='wed', start='09:00', end='11:00'),
    dict(title='COMP2140', day='tue', start='13:00', end='15:00'),
    dict(title='COMP2140', day='wed', start='13:00', end='15:00'),
    dict(title='FOUN1014', day='mon', start='17:00', end='18:00'),
    dict(title='FOUN1014', day='tue', start='17:00', end='18:00'),
]


def resolve_user(uid):
    user = USERS.get(uid)
    return dict(user, id=uid) if user else None


def actor(uid):
    return dict(id=uid, role=(USERS.get(uid) or {}).get('role'), tenant_id='tenant-' + uid)


def answers(**over):
    a = dict(name='Shak', timezone='America/Jamaica', why='Become an all-round human', wake_time='05:30',
             sleep_time='22:30', commute_min=30, student=True, classes=CLASSES, exercise_freq='3-4/week',
             sleep_quality=3, study_hours=2, hobbies='drawing', skills_to_grow=['coding', 'math', 'combat'], focus=3,
             doomscroll=4, reading='monthly', faith_matters=True, habits_to_quit=[], habits_to_start=['reading'],
             difficulty='Hunter', pings=True, quiet_start='23:30', quiet_end='05:00', penalty_zone=False,
             consent_writing=True, consent_contacts_meta=False, consent_contacts_content=False)
    a.update(over)
    return {k: v for k, v in a.items() if v is not None}


class Clock:
    def __init__(self, now=T0):
        self.now = float(now)

    def __call__(self):
        return self.now

    def set(self, now):
        self.now = float(now)

    def advance(self, seconds):
        self.now += seconds


class StoreCase(unittest.TestCase):
    """A fresh HesStore in a private temp dir per test, on a controllable clock."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.tmp = Path(temp.name)
        self.clock = Clock()
        self.store = self.open()

    def open(self):
        return HesStore(self.tmp / 'hes', resolve_user, secret='s' * 40, clock=self.clock)

    def onboard(self, uid='dev', **over):
        return self.store.onboard(actor(uid), answers(**over))

    def event_rows(self, uid='dev'):
        with self.store._tx() as db:
            return self.store._events(db, uid)

    def mission(self, uid, mission_id):
        with self.store._tx() as db:
            rows = [m for m in self.store._mission_rows(db, uid) if m['id'] == mission_id]
        return rows[0] if rows else None
