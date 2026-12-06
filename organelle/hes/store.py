"""HesStore: per-user HES state in a private SQLite file. Storage safety copies HubStore exactly."""
from contextlib import contextmanager
from datetime import date, timedelta
import hashlib
import hmac
import json
import logging
import os
from pathlib import Path
import re
import secrets as _secrets
import sqlite3
import stat
import time
import uuid

from . import adaptive, engine, evolution as EV, journal as JRN, library, mirror as MIR, missions as M, money as MO, onboarding, parse, popups as POP, telemetry as TEL, voice as VOI
from .agent import HES_MARK
from .engine import day_of, day_start, local, stamp
from .schema import (CapacityError, ConflictError, MAX_ACTIVE, MAX_AGENT_MODULES_PER_DAY, check_event, ops_list,
                     slug, validate_module, validate_op)
from .sensors import ai_dependency, sleep as sleep_sensor, social, timetable, vocabulary, writing
from .sensors.wa_activity import BUCKET, bucket, is_agent_text

# Windows (Assimilis Desktop) has no O_NOFOLLOW; O_BINARY keeps bytes untranslated there. Both are 0 elsewhere.
_NOFOLLOW = getattr(os, 'O_NOFOLLOW', 0)
_BINARY = getattr(os, 'O_BINARY', 0)

# Money entries the person made themselves (typed, told the agent, a receipt photo); imports are not proof.
PERSON_MONEY_SOURCES = ('manual', 'agent', 'photo')

log = logging.getLogger('hes')
MONTH = re.compile(r'^\d{4}-(0[1-9]|1[0-2])$')
MONEY_DATE = re.compile(r'^(?:(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?|(\d{1,2}:\d{2}))$')
ROLES = ('developer', 'admin', 'client')
USER_SOURCES = ('user', 'web', 'whatsapp_self', 'whatsapp', 'command')
PING_BUDGET = 4
# Alarms go to the popup and WhatsApp at once; one still unacknowledged after this long is escalated to Gmail.
ALARM_KINDS = ('checkin', 'activity', 'quest_due')
ESCALATE_AFTER = 300
DAY = 86400
# A quest only a guess completed waits this long (after its deadline) for "Did you?".
CONFIRM_DAYS = 7
HISTORY_DAYS = 14
# Bump to recount every account's auto-completed quests under the current rules.
XP_RULES = 3
TABLES = ('subjects', 'events', 'modules', 'module_history', 'missions', 'abilities_state', 'activity', 'writing',
          'social_daily', 'coverage', 'snapshots', 'adaptations', 'backlog', 'notifications', 'pending_logs', 'checkins', 'money',
          'hes_journal', 'hes_devices', 'hes_telemetry', 'hes_telemetry_daily', 'hes_rules', 'hes_popups', 'hes_evolutions', 'hes_domain_records')
EMAIL = re.compile(r'[^@\s]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+')
SETTINGS_KEYS = ('name', 'pronouns', 'timezone', 'why', 'difficulty', 'pings', 'quiet_start', 'quiet_end', 'penalty_zone',
                 'consent', 'shop', 'dictionary', 'title', 'wake_time', 'sleep_time', 'commute_min', 'classes',
                 'work_blocks', 'enabled', 'preclass_checkins', 'money', 'negative_scoring', 'alarm_email', 'alert_channels')
# Where every HES alert goes (pings, reminders and alarms); each can be switched off.
ALERT_CHANNELS = ('popup', 'whatsapp', 'email')
HELP = ('hes status · hes quests · hes money · hes budget food 15000 · hes sleep 11:40pm-6:30am · hes undo · hes confirm · '
        'hes done <quest> · hes shop · hes redeem <item> · hes disable <tracker> · hes enable <tracker>\n'
        'Or just tell me: "did 20 pushups", "ran 3km", "slept 11:30 woke 6", "spent 1500 on lunch at KFC", "got paid 60000".')


def _authority(source):
    if source in ('system', 'sensor'):
        return 'system'
    return 'user' if source in USER_SOURCES else 'agent'


def _fmt_q(q):
    return ('%d' % q) if float(q).is_integer() else ('%.2f' % q).rstrip('0').rstrip('.')


class HesStore:
    def __init__(self, root, resolve_user, *, secret=None, clock=time.time, skills_root=None):
        self.root = Path(os.path.abspath(root))
        self.resolve_user = resolve_user
        self.clock = clock
        self.skills_root = skills_root
        self._safe_paths()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._safe_paths()
        self.root.chmod(0o700, follow_symlinks=False)
        self.path = self.root / 'hes.sqlite3'
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | _NOFOLLOW, 0o600)
        try:
            os.fchmod(fd, 0o600)
        finally:
            os.close(fd)
        self.secret = secret.encode() if isinstance(secret, str) else (secret or self._load_secret())
        with self._tx() as db:
            db.execute('CREATE TABLE IF NOT EXISTS subjects (user_id TEXT PRIMARY KEY, data TEXT NOT NULL)')
            db.execute('''CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
                user_id TEXT NOT NULL, kind TEXT NOT NULL, module TEXT, at REAL NOT NULL, status TEXT NOT NULL,
                dedupe_key TEXT, data TEXT NOT NULL, UNIQUE(user_id, dedupe_key))''')
            db.execute('CREATE INDEX IF NOT EXISTS events_user_at ON events(user_id, at)')
            db.execute('CREATE TABLE IF NOT EXISTS modules (user_id TEXT NOT NULL, id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, id))')
            db.execute('''CREATE TABLE IF NOT EXISTS module_history (seq INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
                module_id TEXT NOT NULL, at REAL NOT NULL, source TEXT NOT NULL, action TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('''CREATE TABLE IF NOT EXISTS missions (user_id TEXT NOT NULL, id TEXT NOT NULL, type TEXT NOT NULL,
                day TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, id))''')
            db.execute('CREATE TABLE IF NOT EXISTS abilities_state (user_id TEXT NOT NULL, ability_id TEXT NOT NULL, unlocked_at REAL NOT NULL, PRIMARY KEY(user_id, ability_id))')
            db.execute('''CREATE TABLE IF NOT EXISTS activity (user_id TEXT NOT NULL, ref TEXT NOT NULL, at REAL NOT NULL,
                who TEXT NOT NULL, conversation TEXT, self_chat INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, ref))''')
            db.execute('CREATE INDEX IF NOT EXISTS activity_user_at ON activity(user_id, at)')
            db.execute('CREATE TABLE IF NOT EXISTS writing (user_id TEXT NOT NULL, ref TEXT NOT NULL, day TEXT NOT NULL, at REAL NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, ref))')
            db.execute('CREATE TABLE IF NOT EXISTS social_daily (user_id TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, day))')
            db.execute('CREATE TABLE IF NOT EXISTS coverage (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, PRIMARY KEY(user_id, bucket))')
            db.execute('CREATE TABLE IF NOT EXISTS snapshots (user_id TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, day))')
            db.execute('''CREATE TABLE IF NOT EXISTS adaptations (seq INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
                detector TEXT NOT NULL, at REAL NOT NULL, data TEXT NOT NULL, outcome TEXT)''')
            db.execute('CREATE TABLE IF NOT EXISTS backlog (user_id TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, id))')
            db.execute('''CREATE TABLE IF NOT EXISTS notifications (user_id TEXT NOT NULL, key TEXT NOT NULL, kind TEXT NOT NULL,
                at REAL NOT NULL, day TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY(user_id, key))''')
            db.execute('''CREATE TABLE IF NOT EXISTS pending_logs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at REAL NOT NULL,
                status TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('''CREATE TABLE IF NOT EXISTS checkins (user_id TEXT NOT NULL, id TEXT NOT NULL, at REAL NOT NULL,
                status TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, id))''')
            db.execute('''CREATE TABLE IF NOT EXISTS alarms (user_id TEXT NOT NULL, key TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
                created_at REAL NOT NULL, escalated_at REAL, acked_at REAL, PRIMARY KEY(user_id, key))''')
            db.execute('''CREATE TABLE IF NOT EXISTS push_subscriptions (user_id TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL,
                auth TEXT NOT NULL, created_at REAL NOT NULL, PRIMARY KEY(user_id, endpoint))''')
            db.execute('''CREATE TABLE IF NOT EXISTS money (user_id TEXT NOT NULL, id TEXT NOT NULL, at REAL NOT NULL, status TEXT NOT NULL,
                ref TEXT, data TEXT NOT NULL, PRIMARY KEY(user_id, id), UNIQUE(user_id, ref))''')
            db.execute('CREATE INDEX IF NOT EXISTS money_user_at ON money(user_id, at)')
            # HES V2: Living Journal, Paired Devices (Android + Desktop), Phone/PC Telemetry, Reflex Rules, Live Popups, Auto-Evolution
            db.execute('''CREATE TABLE IF NOT EXISTS hes_journal (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at REAL NOT NULL,
                source TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('CREATE INDEX IF NOT EXISTS hes_journal_user_at ON hes_journal(user_id, at)')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_devices (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
                platform TEXT NOT NULL, token_hash TEXT UNIQUE NOT NULL, hmac_secret TEXT NOT NULL, created_at REAL NOT NULL,
                last_seen REAL NOT NULL, data TEXT NOT NULL)''')
            db.execute('CREATE INDEX IF NOT EXISTS hes_devices_user ON hes_devices(user_id)')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_telemetry (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT NOT NULL,
                platform TEXT NOT NULL, kind TEXT NOT NULL, at REAL NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('CREATE INDEX IF NOT EXISTS hes_telemetry_user_at ON hes_telemetry(user_id, at)')
            db.execute('CREATE TABLE IF NOT EXISTS hes_telemetry_daily (user_id TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(user_id, day))')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_rules (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, enabled INTEGER NOT NULL,
                data TEXT NOT NULL)''')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_popups (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT,
                created_at REAL NOT NULL, expires_at REAL NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('CREATE INDEX IF NOT EXISTS hes_popups_user_status ON hes_popups(user_id, status, created_at)')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_evolutions (user_id TEXT NOT NULL, domain TEXT NOT NULL, updated_at REAL NOT NULL,
                data TEXT NOT NULL, PRIMARY KEY(user_id, domain))''')
            db.execute('''CREATE TABLE IF NOT EXISTS hes_domain_records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, domain TEXT NOT NULL,
                at REAL NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL)''')
            db.execute('CREATE INDEX IF NOT EXISTS hes_domain_records_idx ON hes_domain_records(user_id, domain, at)')

    # ---- storage safety (same as HubStore) ----
    def _safe_paths(self):
        for path in (*reversed(self.root.parents), self.root):
            try:
                info = path.lstat()
            except FileNotFoundError:
                continue
            if not stat.S_ISDIR(info.st_mode):
                raise ValueError('Storage path must be a real directory without symlinks')
        for name in ('hes.sqlite3', 'hes.sqlite3-journal', 'hes.sqlite3-wal', 'hes.sqlite3-shm', 'secret'):
            try:
                info = (self.root / name).lstat()
            except FileNotFoundError:
                continue
            if not stat.S_ISREG(info.st_mode) or info.st_nlink > 1:
                raise ValueError('Database files must be regular private files without links')

    def _load_secret(self):
        path = self.root / 'secret'
        try:
            fd = os.open(path, os.O_RDONLY | _NOFOLLOW | _BINARY)
        except FileNotFoundError:
            value = _secrets.token_hex(32).encode()
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | _NOFOLLOW | _BINARY, 0o600)
            try:
                os.fchmod(fd, 0o600)
                os.write(fd, value)
            finally:
                os.close(fd)
            return value
        try:
            value = os.read(fd, 256).strip()
        finally:
            os.close(fd)
        if len(value) < 32:
            raise ValueError('HES secret file is invalid')
        return value

    @contextmanager
    def _tx(self):
        self._safe_paths()
        db = sqlite3.connect(self.path, timeout=30)
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def _identity(self, actor):
        if not isinstance(actor, dict) or not isinstance(actor.get('id'), str) or not actor['id']:
            raise PermissionError('Authenticated identity required')
        user = self.resolve_user(actor['id'])
        if not user or user.get('enabled') is not True:
            raise PermissionError('Account unavailable')
        if user.get('role') not in ROLES:
            raise PermissionError('HES is not available for this role')
        return actor['id']

    def _ref(self, value):
        return hmac.new(self.secret, str(value).encode('utf-8', 'replace'), hashlib.sha256).hexdigest()[:32]

    # ---- rows ----
    @staticmethod
    def _subject(db, uid):
        row = db.execute('SELECT data FROM subjects WHERE user_id=?', (uid,)).fetchone()
        return json.loads(row[0]) if row else None

    @staticmethod
    def _put_subject(db, uid, subj):
        db.execute('INSERT OR REPLACE INTO subjects VALUES (?,?)', (uid, json.dumps(subj)))

    def _onboarded(self, db, uid):
        subj = self._subject(db, uid)
        if not subj or not subj.get('onboarded'):
            raise ConflictError('HES is not set up yet')
        return subj

    @staticmethod
    def _modules(db, uid):
        return {r[0]: json.loads(r[1]) for r in db.execute('SELECT id, data FROM modules WHERE user_id=? ORDER BY id', (uid,))}

    @staticmethod
    def _put_module(db, uid, m, source, action, now, before=None):
        db.execute('INSERT OR REPLACE INTO modules VALUES (?,?,?,?)', (uid, m['id'], m['status'], json.dumps(m)))
        db.execute('INSERT INTO module_history (user_id, module_id, at, source, action, data) VALUES (?,?,?,?,?,?)',
                   (uid, m['id'], now, source, action, json.dumps(dict(before=before, after=m))))

    @staticmethod
    def _events(db, uid, since=None):
        if since is None:
            rows = db.execute('SELECT seq, data, status FROM events WHERE user_id=? ORDER BY at, seq', (uid,))
        else:
            rows = db.execute('SELECT seq, data, status FROM events WHERE user_id=? AND at>=? ORDER BY at, seq', (uid, since))
        out = []
        for seq, data, status in rows:
            e = json.loads(data)
            e['seq'], e['status'] = seq, status
            out.append(e)
        return out

    @staticmethod
    def _event(db, uid, event_id):
        row = db.execute('SELECT seq, data, status FROM events WHERE user_id=? AND id=?', (uid, event_id)).fetchone()
        if not row:
            raise LookupError('Event not found')
        e = json.loads(row[1])
        e['seq'], e['status'] = row[0], row[2]
        return e

    @staticmethod
    def _insert_event(db, uid, e, dedupe=None):
        if dedupe:
            row = db.execute('SELECT id, status FROM events WHERE user_id=? AND dedupe_key=?', (uid, dedupe)).fetchone()
            if row:
                return None
        db.execute('INSERT INTO events (id, user_id, kind, module, at, status, dedupe_key, data) VALUES (?,?,?,?,?,?,?,?)',
                   (e['id'], uid, e['kind'], e.get('module'), e['at'], e['status'], dedupe, json.dumps(e)))
        return e

    @staticmethod
    def _set_status(db, uid, event_id, status):
        db.execute('UPDATE events SET status=? WHERE user_id=? AND id=?', (status, uid, event_id))

    @staticmethod
    def _tz(subj):
        return engine.zone(subj['settings'].get('timezone'))

    def _replay(self, db, uid, subj, until=None, events=None):
        return engine.replay(subj['baseline'], self._modules(db, uid), library.abilities(),
                             events if events is not None else self._events(db, uid), subj['settings'], until=until)

    @staticmethod
    def _feed(subj, now, text):
        subj.setdefault('feed', []).append(dict(at=now, text=text))
        subj['feed'] = subj['feed'][-30:]

    def _sync_feed(self, db, uid, subj, now):
        """_sync for callers that do not show its announcements themselves; they go to the profile feed."""
        notes = self._sync(db, uid, subj, now)
        for n in notes:
            self._feed(subj, now, n)
        return notes

    @staticmethod
    def _names(subj):
        names = {k: s['name'] for k, s in engine.stats_index().items()}
        if not subj['settings'].get('faith', True):
            names['spirit.faith'] = 'Purpose'
        return names

    # ---- subject / onboarding ----
    def subject(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            subj = self._subject(db, uid)
        if not subj:
            return dict(enabled=False, onboarded=False, consent={}, settings={}, created_at=None)
        return dict(enabled=bool(subj.get('enabled')), onboarded=bool(subj.get('onboarded')), consent=subj.get('consent', {}),
                    settings=subj.get('settings', {}), created_at=subj.get('created_at'))

    @staticmethod
    def questionnaire():
        return onboarding.questionnaire()

    def onboard(self, actor, answers):
        uid = self._identity(actor)
        result = onboarding.onboard(answers)
        now = self.clock()
        with self._tx() as db:
            if self._subject(db, uid) and self._subject(db, uid).get('onboarded'):
                raise ConflictError('Already onboarded; use reassess')
            for table in TABLES:
                if table in ('hes_devices', 'hes_rules'):
                    continue
                db.execute('DELETE FROM %s WHERE user_id=?' % table, (uid,))
            subj = dict(enabled=True, onboarded=True, consent=result['consent'], settings=result['settings'],
                        created_at=now, answers=result['answers'], overload=result['overload'],
                        baseline=dict(result['baseline'], start=now), state={}, feed=[])
            subj['state']['notified'] = dict(level=1, rank=engine.overall_rank(result['baseline']['stats'], result['baseline']['assessed']),
                                             **{'class': result['class']})
            for m in result['modules'].values():
                self._put_module(db, uid, validate_module(m, source='system', assessed=result['baseline']['assessed']), 'system', 'create', now)
            for g in result['goals']:
                self._put_mission(db, uid, M.goal(g['key'], g['title'], now))
            self._feed(subj, now, 'System awakened. Class: %s' % result['class'])
            self._put_subject(db, uid, subj)
            self._sync(db, uid, subj, now)
            self._put_subject(db, uid, subj)
        for dom in result['settings'].get('auto_evolve_domains') or ():
            try:
                self.evolve_domain(actor, dom)
            except Exception:
                pass
        return self.profile(actor)

    def reassess(self, actor, answers):
        uid = self._identity(actor)
        result = onboarding.onboard(answers)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            keep = {k: subj['settings'][k] for k in ('shop', 'dictionary', 'title', 'teach_mode') if k in subj['settings']}
            subj['settings'] = dict(result['settings'], **keep)
            subj['consent'] = result['consent']
            subj['answers'] = result['answers']
            for key, state in result['overload'].items():
                subj['overload'].setdefault(key, state)
                subj['overload'][key]['max'] = state['max']
                subj['overload'][key]['target'] = min(subj['overload'][key]['target'], state['max'])
            existing = self._modules(db, uid)
            for mid, m in result['modules'].items():
                if mid not in existing:
                    self._put_module(db, uid, validate_module(m, source='system', assessed=subj['baseline']['assessed']), 'system', 'create', now)
            for mid, m in existing.items():
                if m.get('created_by') == 'system' and mid not in result['modules'] and m.get('requires') and m['status'] == 'active':
                    before = dict(m)
                    m['status'] = 'disabled'
                    self._put_module(db, uid, m, 'system', 'disable', now, before)
            subj['state']['reassessed_at'] = now
            self._feed(subj, now, 'Re-assessment complete')
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._profile(db, uid, subj, now)

    # ---- profile ----
    def profile(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._profile(db, uid, subj, now)

    def _profile(self, db, uid, subj, now, r=None):
        events = self._events(db, uid)
        r = r or self._replay(db, uid, subj, until=now, events=events)
        names = self._names(subj)
        hist = r['history']
        week_ago = hist[-8]['stats'] if len(hist) >= 8 else {}
        branches = []
        for b in engine.load('tree.json')['branches']:
            stats = []
            for s in b['stats']:
                sid = s['id']
                v = r['stats'][sid]
                assessed = sid in r['assessed']
                base = week_ago.get(sid, r['floor'].get(sid, v)) if assessed else v
                stats.append(dict(id=sid, name=names[sid], value=round(v, 1), cap=r['caps'][sid], rank=engine.rank(v),
                                  assessed=assessed, delta7=round(v - base, 2) if assessed else 0.0))
            assessed_vals = [x['value'] for x in stats if x['assessed']]
            branches.append(dict(id=b['id'], name=b['name'] if b['id'] != 'spirit' else 'Spirit', stats=stats,
                                 rank=engine.rank(sum(assessed_vals) / len(assessed_vals)) if assessed_vals else 'E'))
        counts = self._counts(db, uid, subj, r, events, now)
        titles = self._titles(counts)
        title = subj['settings'].get('title') if subj['settings'].get('title') in titles else titles[-1]
        mods = self._modules(db, uid)
        tz = self._tz(subj)
        today = day_of(now, tz)
        streaks = []
        for mid, m in mods.items():
            if m['status'] != 'active' or m['kind'] in ('score', 'ratio', 'quiz', 'checkin'):
                continue
            cur, _ = engine.streak(engine.day_totals(events, mid, tz), today, m['kind'])
            if cur:
                streaks.append(dict(id=mid, name=m['name'], days=cur))
        streaks.sort(key=lambda s: (-s['days'], s['id']))
        daily = [x for x in self._mission_rows(db, uid, day=today.isoformat()) if x['type'] in ('daily', 'penalty')]
        dyn = subj.get('dynamic_class') or {}
        cur_class = dyn.get('name') or r['class'] or 'Unproven'
        evolutions = self._list_evolutions(db, uid, tz, now)
        tel_summ = self._telemetry_summary(db, uid, days=7, now=now, tz=tz)
        layout = EV.compute_layout(evolutions, tel_summ, subj.get('hes_layout'))
        return dict(onboarded=True,
                    user=dict(name=subj['settings'].get('name', ''), title=title, pronouns=subj['settings'].get('pronouns', ''),
                              **{'class': cur_class},
                              class_reason=dyn.get('reason') or '',
                              class_updated_at=dyn.get('at'),
                              class_history=list(reversed((subj.get('class_history') or [])[-12:]))),
                    level=r['level'], xp=r['xp'], xp_next=r['xp_next'], ap=r['ap'], coins=r['coins'], rank=r['rank'],
                    power=r['power'], branches=branches, abilities=self._ability_list(r, counts), titles=titles,
                    streaks=streaks[:8], today=dict(done=sum(1 for x in daily if x['status'] == 'done'), total=len(daily)),
                    recent=list(reversed(subj.get('feed', [])[-8:])),
                    # "Why did I get this XP?": every XP change, newest first.
                    xp_log=list(reversed(r.get('xp_log', [])))[:40], xp_total=r.get('xp_total', 0),
                    layout=layout,
                    evolved_domains=[dict(domain=e['domain'], title=e['title'], headline=(e.get('next_recommendation') or {}).get('headline', ''),
                                          records_count=e.get('records_count', 0), skill_path=e.get('skill_path', '')) for e in evolutions[:8]])

    def history(self, actor, days=30):
        uid = self._identity(actor)
        if type(days) is not int or not 1 <= days <= 366:
            raise ValueError('days must be 1-366')
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            return self._replay(db, uid, subj, until=now)['history'][-days:]

    # ---- events ----
    @staticmethod
    def _public_event(e):
        return {k: e.get(k) for k in ('id', 'seq', 'kind', 'module', 'quantity', 'unit', 'at', 'source', 'status', 'confidence', 'summary', 'note', 'data')}

    def events(self, actor, after=0, limit=100):
        uid = self._identity(actor)
        if not engine.finite(after) or type(limit) is not int or not 1 <= limit <= 500:
            raise ValueError('Invalid paging')
        with self._tx() as db:
            rows = db.execute('SELECT seq, data, status FROM events WHERE user_id=? AND seq>? ORDER BY seq LIMIT ?', (uid, after, limit)).fetchall()
        out = []
        for seq, data, status in rows:
            e = json.loads(data)
            e['seq'], e['status'] = seq, status
            out.append(self._public_event(e))
        return out

    # ---- calendar and sheet ----
    def calendar(self, actor, start=None, days=7):
        """Everything in a date range, each with its time: the person's logs (guesses and imports marked passive),
        quests (done, failed, waiting for 'Did you?', open, planned), classes and work blocks, reminders and money.
        start: 'YYYY-MM-DD' (local; default today), days: 1-42. Days run midnight to midnight here, not from 04:00."""
        uid = self._identity(actor)
        if type(days) is not int or not 1 <= days <= 42:
            raise ValueError('days must be 1 to 42')
        now = self.clock()
        from datetime import datetime, time as dtime
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            tz = self._tz(subj)
            try:
                first = date.fromisoformat(start) if start else local(now, tz).date()
            except (TypeError, ValueError):
                raise ValueError('start must be YYYY-MM-DD') from None
            midnight = lambda d: datetime.combine(d, dtime(0, 0), tzinfo=tz).timestamp()
            try:
                lo, hi = midnight(first), midnight(first + timedelta(days=days))
            except (OverflowError, ValueError, OSError):
                raise ValueError('start is outside the dates the calendar can show') from None
            # Use the existing replay, including logs outside this midnight range in the same HES day.
            event_xp = self._replay(db, uid, subj, until=now).get('module_event_xp', {})
            mods = self._modules(db, uid)
            items = []
            for e in self._events(db, uid, lo):
                if e['at'] >= hi or e.get('status') not in ('applied', 'pending_confirm') or not e.get('module') \
                        or e.get('kind') in ('mission', 'assess', 'ability', 'redeem', 'limit_break'):
                    continue
                m = mods.get(e['module'], {})
                passive = not engine.earns_xp(m, e) if m else True
                minutes = float(e.get('quantity') or 0) if m.get('unit') == 'min' else 0
                items.append(dict(id='e-' + e['id'], kind='log', title=e.get('summary') or m.get('name') or e['module'],
                                  start=e['at'], end=e['at'] + minutes * 60 if minutes > 0 else None, module=e['module'],
                                  status='done' if e['status'] == 'applied' else 'pending', source=e.get('source'),
                                  passive=passive, xp=event_xp.get(e['id'], 0), event_id=e['id']))
            for m in self._mission_rows(db, uid):
                if m['status'] == 'hidden' or m['type'] == 'assessment':
                    continue
                win = m.get('window') or [None, None]
                if m['type'] == 'plan':
                    at, end = win[0], win[1]
                elif m['status'] == 'done':
                    at, end = m.get('completed_at') or m.get('due'), None
                else:
                    at, end = m.get('due'), None
                if at is None or not lo <= at < hi:
                    continue
                public = self._public_mission(m)
                items.append(dict(id='m-' + m['id'], kind='plan' if m['type'] == 'plan' else 'quest', title=public['title'],
                                  start=at, end=end, status=m['status'] if m['status'] != 'open' or (m.get('due') or 9e12) > now else 'failed',
                                  quest_type=m['type'], mission_id=m['id'], reason=m.get('fail_reason') or m.get('confirm_reason'),
                                  xp=(m.get('reward') or {}).get('xp', 0) if m['status'] == 'done' else 0))
            settings = subj['settings']
            for kind, key in (('class', 'classes'), ('work', 'work_blocks')):
                for i in range(days):
                    d = first + timedelta(days=i)
                    for c in timetable.classes_on(d, settings.get(key) or []):
                        try:
                            h1, m1 = engine.hhmm(c['start'])
                            h2, m2 = engine.hhmm(c.get('end') or c['start'])
                        except (KeyError, ValueError):
                            continue
                        start_at = datetime.combine(d, dtime(h1, m1), tzinfo=tz).timestamp()
                        end_at = datetime.combine(d, dtime(h2, m2), tzinfo=tz).timestamp()
                        items.append(dict(id='%s-%s-%s' % (kind, d.isoformat(), c['start']), kind=kind, title=c.get('title') or kind.title(),
                                          start=start_at, end=end_at if end_at > start_at else None,
                                          status='past' if (end_at if end_at > start_at else start_at) < now else 'planned'))
            for cid, at, st, data in db.execute('SELECT id, at, status, data FROM checkins WHERE user_id=? AND at>=? AND at<?', (uid, lo, hi)):
                items.append(dict(id='r-' + cid, kind='reminder', title=json.loads(data).get('text') or 'Reminder', start=at, end=None,
                                  status='planned' if st == 'pending' else st, reminder_id=cid))
            for e in self._money_rows(db, uid, lo, hi):
                pm = self._public_money(e)
                verb = 'Got' if pm.get('direction') == 'in' else 'Spent'
                title = '%s %s · %s%s' % (verb, MO.fmt(pm.get('amount') or 0, pm.get('currency') or 'JMD'), pm.get('label') or 'Other',
                                          (' · ' + pm['merchant']) if pm.get('merchant') else '')
                items.append(dict(id='$-' + str(pm['id']), kind='money', title=title, start=pm['at'], end=None,
                                  status='done' if pm['status'] == 'applied' else 'pending', source=pm.get('source'),
                                  passive=pm.get('source') not in ('manual', 'agent', 'photo')))
            items.sort(key=lambda x: (x['start'], x['kind'], x['id']))
            return dict(start=first.isoformat(), days=days, timezone=settings.get('timezone', 'UTC'), now=now, items=items)

    def undo_event(self, actor, event_id):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            e = self._event(db, uid, event_id)
            if e['kind'] in ('mission', 'ability', 'assess', 'redeem', 'limit_break'):
                raise ValueError('Only logged activities can be undone')
            if e['status'] in ('undone', 'deleted'):
                raise ConflictError('Event already undone')
            self._set_status(db, uid, event_id, 'undone')
            e['status'] = 'undone'
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._public_event(e)

    def confirm_event(self, actor, event_id):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            e = self._event(db, uid, event_id)
            if e['status'] != 'pending_confirm':
                raise ConflictError('Event is not waiting for confirmation')
            self._set_status(db, uid, event_id, 'applied')
            e['status'] = 'applied'
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._public_event(e)

    def _log(self, db, uid, subj, module_id, quantity, unit, at, source, *, confidence=1.0, note=None, option=None,
             data=None, dedupe=None, now=None):
        now = now or self.clock()
        mods = self._modules(db, uid)
        m = mods.get(module_id)
        if not m:
            raise LookupError('No tracker called %s' % module_id)
        if m.get('sensor') and _authority(source) != 'system' and module_id != 'ai_dependency':
            raise ValueError('%s is measured by a sensor' % m['name'])
        q, status = check_event(m, quantity, unit, at, now, confidence, option)
        if m['kind'] in ('boolean', 'abstain_streak') and _authority(source) != 'system':
            same = [e for e in self._events(db, uid, day_start(day_of(at, self._tz(subj)), self._tz(subj)))
                    if e['module'] == module_id and e['status'] == 'applied' and day_of(e['at'], self._tz(subj)) == day_of(at, self._tz(subj))]
            if module_id not in ('class_attendance',) and any(float(e['quantity']) == q and e.get('source') != 'sensor' for e in same):
                raise ConflictError('%s is already logged today' % m['name'])
        summary = '%s %s' % (_fmt_q(q), m['name'] if m['kind'] in ('count', 'duration', 'amount') and m['unit'] in ('reps',) else m['unit'])
        if m['kind'] in ('count', 'duration', 'amount') and m['unit'] not in ('reps',):
            summary = '%s %s %s' % (m['name'], _fmt_q(q), m['unit'])
        elif m['kind'] in ('boolean', 'abstain_streak'):
            summary = m['name'] + ('' if q > 0 else (' (relapse)' if m['kind'] == 'abstain_streak' else ' (missed)'))
        elif m['kind'] == 'ratio':
            summary = '%s: %s' % (m['name'], option or ('learn' if q > 0 else 'delegate' if q < 0 else 'neutral'))
        elif m['kind'] in ('score', 'quiz', 'checkin'):
            summary = '%s %s' % (m['name'], _fmt_q(q))
        e = dict(id=uuid.uuid4().hex, kind=module_id, module=module_id, quantity=q, unit=m['unit'], at=float(at), source=source,
                 status=status, confidence=round(float(confidence), 2), summary=summary[:80], note=note,
                 data=dict(data or {}, **({'option': option} if option else {})), created_at=now)
        if self._insert_event(db, uid, e, dedupe) is None:
            return None
        tz = self._tz(subj)
        if module_id in ('sleep', 'wake') and _authority(source) != 'system':
            # A logged night replaces the inferred one, and a later bed-to-wake log replaces an earlier one (naps stay).
            ranged = module_id == 'sleep' and e['data'].get('bed') is not None
            for old in self._events(db, uid, at - 2 * DAY):
                if old['id'] == e['id'] or old['module'] != module_id or old['status'] not in ('applied', 'pending_confirm') \
                        or day_of(old['at'], tz) != day_of(at, tz):
                    continue
                if old['source'] == 'sensor' or (ranged and (old.get('data') or {}).get('bed') is not None):
                    self._set_status(db, uid, old['id'], 'superseded')
        if module_id == 'integrity' and q > 0 and status == 'applied':
            self._put_mission(db, uid, M.redemption(e['id'], now, tz))
        return e

    # ---- ops ----
    def apply_ops(self, actor, ops, source):
        uid = self._identity(actor)
        if not isinstance(source, str) or not source or len(source) > 32:
            raise ValueError('Invalid source')
        ops = ops_list(ops)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            result = self._apply(db, uid, subj, ops, source, now)
            self._put_subject(db, uid, subj)
            return result

    def _apply(self, db, uid, subj, ops, source, now):
        before = self._replay(db, uid, subj, until=now)
        applied, rejected, notes = [], [], []
        authority = _authority(source)
        for op in ops:
            try:
                o = validate_op(op, authority)
                applied.append(self._apply_one(db, uid, subj, o, source, authority, now, notes))
            except (ValueError, LookupError, PermissionError) as exc:
                rejected.append(dict(op=op.get('op') if isinstance(op, dict) else None, error=str(exc)[:200]))
        notes.extend(self._sync(db, uid, subj, now, before=before))
        for n in notes:
            self._feed(subj, now, n)
        return dict(applied=applied, rejected=rejected, announcements=notes)

    def _at(self, value, subj, now):
        if value is None:
            return now
        if isinstance(value, str):
            h, m = engine.hhmm(value)
            return parse._latest(h * 60 + m, now, self._tz(subj))
        return float(value)

    def _apply_one(self, db, uid, subj, o, source, authority, now, notes):
        name = o['op']
        tz = self._tz(subj)
        if name == 'log_event':
            conf = o.get('confidence', 1.0 if authority == 'user' else 0.85)
            e = self._log(db, uid, subj, o['module'], o.get('quantity'), o.get('unit'), self._at(o.get('at'), subj, now), source,
                          confidence=conf, note=o.get('note'), option=o.get('option'), now=now)
            if e and e['status'] == 'pending_confirm':
                notes.append('Needs your confirmation: %s' % e['summary'])
            return dict(op=name, event=self._public_event(e) if e else None)
        if name == 'ai.request':
            mods = self._modules(db, uid)
            if mods.get('ai_dependency', {}).get('status') != 'active':
                return dict(op=name, event=None)
            e = self._log(db, uid, subj, 'ai_dependency', None, None, now, source, confidence=0.9, option=o['class'],
                          note=o.get('topic'), now=now)
            return dict(op=name, event=self._public_event(e) if e else None)
        if name == 'quiz_result':
            mods = self._modules(db, uid)
            if mods.get(o['module'], {}).get('kind') != 'quiz':
                raise ValueError('Not a quiz tracker')
            e = self._log(db, uid, subj, o['module'], o['score'], None, now, source if authority != 'agent' else 'agent',
                          confidence=0.9, data=dict(questions=o.get('questions')), now=now)
            return dict(op=name, event=self._public_event(e) if e else None)
        if name == 'define_tracker':
            return self._define(db, uid, subj, o, source, authority, now, notes)
        if name == 'propose_mission':
            key = o.get('key') or slug(o['title'])
            mid = 'm-%s-%s' % (key, day_of(now, tz).isoformat())
            if db.execute('SELECT 1 FROM missions WHERE user_id=? AND id=?', (uid, mid)).fetchone():
                return dict(op=name, mission=None)
            open_count = db.execute("SELECT COUNT(*) FROM missions WHERE user_id=? AND status='open' AND id LIKE 'm-%'", (uid,)).fetchone()[0]
            if open_count >= 20:
                raise CapacityError('Too many open proposed missions')
            module = o.get('module')
            if module and module not in self._modules(db, uid):
                raise LookupError('No tracker called %s' % module)
            due = stamp(date.fromisoformat(o['due']), '23:59', tz) if o.get('due') else now + 7 * DAY
            kind = 'side' if o['type'] in ('side', 'weekly') else o['type']
            m = dict(id=mid, type=kind, key=key, module=module, title=o['title'], desc=o.get('desc', ''), progress=0,
                     target=o.get('target', 1), unit=o.get('unit') or 'check', status='open', reward=M.reward(kind),
                     due=due, window=[now, due], source=source, data=o.get('data') or {})
            self._put_mission(db, uid, m)
            notes.append('New quest: ' + m['title'])
            return dict(op=name, mission=self._public_mission(m))
        if name == 'plan':
            p = M.plan(o, tz)
            mods = self._modules(db, uid)
            if p.get('module') and p['module'] not in mods:
                raise LookupError('No tracker called %s' % p['module'])
            if p.get('module') and mods[p['module']]['unit'] != 'min':
                p.update(target=1, unit=mods[p['module']]['unit'])
            self._put_mission(db, uid, p)
            return dict(op=name, mission=self._public_mission(p))
        if name == 'checkin':
            day = date.fromisoformat(o['date']) if o.get('date') else local(now, tz).date()
            h, mi = engine.hhmm(o['at'])
            from datetime import datetime, time as dtime
            at = datetime.combine(day, dtime(h, mi), tzinfo=tz).timestamp()
            if at < now and not o.get('date'):
                at += DAY
            cid = hashlib.sha256(('%s|%s' % (at, o['text'])).encode()).hexdigest()[:16]
            pending = db.execute("SELECT COUNT(*) FROM checkins WHERE user_id=? AND status='pending'", (uid,)).fetchone()[0]
            if pending >= 20:
                raise CapacityError('Too many pending check-ins')
            db.execute('INSERT OR IGNORE INTO checkins VALUES (?,?,?,?,?)',
                       (uid, cid, at, 'pending', json.dumps(dict(id=cid, at=at, text=o['text'], module=o.get('module'), source=source))))
            return dict(op=name, checkin=dict(id=cid, at=at, text=o['text']))
        if name == 'add_backlog':
            count = db.execute('SELECT COUNT(*) FROM backlog WHERE user_id=?', (uid,)).fetchone()[0]
            if count >= 100:
                raise CapacityError('Backlog is full')
            for (data,) in db.execute('SELECT data FROM backlog WHERE user_id=?', (uid,)):
                if json.loads(data)['title'].lower() == o['title'].lower():
                    return dict(op=name, item=json.loads(data))
            item = dict(id=uuid.uuid4().hex[:12], title=o['title'], kind=o['kind'], rationale=o['rationale'],
                        status='proposed', created_at=now, source=source)
            db.execute('INSERT INTO backlog VALUES (?,?,?)', (uid, item['id'], json.dumps(item)))
            notes.append('Added to the Evolution backlog: ' + item['title'])
            return dict(op=name, item=item)
        if name == 'money':
            via = o.get('via') or ('agent' if authority == 'agent' else 'manual')
            data = dict(o['entry'])
            data['at'] = self._money_at(data.get('at'), subj, now)
            e = self._money_add(db, uid, subj, data, via, now, ref=o.get('ref'))
            if e is None:
                return dict(op=name, entry=None, duplicate=True)
            notes.append(self._money_ack(db, uid, subj, e, now))
            return dict(op=name, entry=self._public_money(e))
        if name == 'budget':
            self._money_budget(subj, o['category'], o['amount'])
            notes.append('Budget set: %s %s a month' % (MO.LABELS[o['category']], MO.fmt(o['amount'])) if o['amount']
                         else 'Budget removed: ' + MO.LABELS[o['category']])
            return dict(op=name, category=o['category'], amount=o['amount'])
        if name == 'money_goal':
            plan = self._money_goal_insert(subj, {k: o[k] for k in ('title', 'target', 'saved', 'currency', 'due')}, now)
            notes.append('Savings goal: %s, %s %s a month until %s' % (plan['title'], plan['currency'], plan['monthly'], plan['due']))
            return dict(op=name, goal=plan)
        if name == 'query_money':
            first = date(int(o['month'][:4]), int(o['month'][5:]), 1) if o.get('month') else MO.month_of(now, tz)
            rows, summ = self._money_month(db, uid, subj, first, now)
            if o.get('category'):
                rows = [e for e in rows if e['category'] == o['category']]
            if o.get('q'):
                want = o['q'].lower()
                rows = [e for e in rows if want in ' '.join([e.get('merchant') or '', e.get('note') or ''] + [i['name'] for i in e['items']]).lower()]
            compact = {k: summ[k] for k in ('month', 'spent', 'income', 'saved', 'savings_rate', 'by_category', 'top_merchants', 'pending')}
            return dict(op=name, summary=compact, entries=[dict(date=local(e['at'], tz).strftime('%Y-%m-%d'), amount=e['amount'], currency=e['currency'],
                                                                 direction=e['direction'], category=e['category'], merchant=e.get('merchant'),
                                                                 items=[i['name'] for i in e['items']][:6], status=e['status']) for e in rows[:20]])
        if name == 'query_stats':
            r = self._replay(db, uid, subj, until=now)
            names = self._names(subj)
            want = set(o.get('stats') or r['assessed'])
            cur_class = (subj.get('dynamic_class') or {}).get('name') or r['class'] or 'Unproven'
            return dict(op=name, level=r['level'], rank=r['rank'], power=r['power'], **{'class': cur_class},
                        stats={names[s]: round(r['stats'][s], 1) for s in r['assessed'] if s in want})
        if name == 'set_class':
            res = self._set_class(subj, o['name'], o.get('reason') or '', by=source, now=now)
            notes.append('Class updated: %s%s' % (res['name'], (' — ' + res['reason']) if res.get('reason') else ''))
            return dict(op=name, **res)
        if name == 'journal':
            entry, evolved = self._add_journal(db, uid, subj, o['text'], source=source, now=now,
                                               summary=o.get('summary'), mood=o.get('mood'), energy=o.get('energy'),
                                               tags=o.get('tags'), domains=o.get('domains'), triggers=o.get('triggers'),
                                               people=o.get('people'), lessons=o.get('lessons'))
            notes.append('Journal saved: ' + entry['summary'][:80])
            for ev in evolved:
                notes.append('HES auto-evolved: %s (skill + tracker + calendar)' % ev['title'])
            return dict(op=name, entry=entry, evolved=evolved)
        if name == 'evolve_domain':
            ev = self._evolve_domain(db, uid, subj, o['domain'], now=now, title=o.get('title'), goal=o.get('goal'),
                                     category=o.get('category'), schedule=o.get('schedule'),
                                     recommendations=o.get('recommendations'), tracker=o.get('tracker'),
                                     skill_instructions=o.get('skill_instructions'), reason='Agent-triggered evolution')
            notes.append('HES evolved %s: Hermes skill + tracker + schedule ready' % ev['title'])
            return dict(op=name, evolution=ev)
        if name == 'domain_record':
            rec, ev = self._add_domain_record(db, uid, subj, o['domain'], o['kind'], o['data'], now=now)
            notes.append('Logged %s record (%s)' % (o['domain'], o['kind']))
            return dict(op=name, record=rec, next_recommendation=ev.get('next_recommendation'))
        if name == 'push_popup':
            pop = self._create_popup(db, uid, subj, o, now=now)
            notes.append('System popup queued (%s): %s' % (pop['mode'], pop['title']))
            return dict(op=name, popup=pop)
        if name == 'manage_rule':
            rule = self._upsert_rule(db, uid, o['rule'])
            notes.append('Reflex rule saved: ' + rule['name'])
            return dict(op=name, rule=rule)
        if name == 'adjust_target':
            state = subj['overload'].get(o['key'])
            if not state:
                raise LookupError('No overload quest %s' % o['key'])
            step = state.get('step', 1)
            new = max(step, min(state['max'], round(state['target'] * o['factor'] / step) * step))
            state['target'] = int(new) if float(new).is_integer() else new
            notes.append('Quest difficulty adjusted: %s → %s' % (o['key'], _fmt_q(state['target'])))
            return dict(op=name, key=o['key'], target=state['target'])
        if name == 'set_flag':
            subj['settings'][o['flag']] = o['value']
            return dict(op=name, flag=o['flag'], value=o['value'])
        if name == 'assess':
            e = dict(id=uuid.uuid4().hex, kind='assess', module=None, quantity=o['value'], unit='value', at=now, source='system',
                     status='applied', confidence=1.0, summary='Assessed %s' % o['stat'], data=dict(stat=o['stat'], value=o['value']))
            self._insert_event(db, uid, e, 'assess:' + o['stat'])
            return dict(op=name, stat=o['stat'])
        raise ValueError('Unsupported op')

    def _define(self, db, uid, subj, o, source, authority, now, notes):
        body = dict(o['module'])
        mods = self._modules(db, uid)
        habit = o.get('habit')
        if body.get('kind') == 'abstain_streak' and (habit or not body.get('feeds')):
            habit = habit or body.get('name', 'habit').lower().replace('no ', '', 1)
            template = library.abstain_module(habit, created_by=authority)
            for key in ('feeds', 'relapse', 'checkins', 'milestones', 'goal', 'unit', 'domain'):
                body.setdefault(key, template.get(key))
            body.setdefault('id', template['id'])
            body.setdefault('name', template['name'])
            body.setdefault('aliases', template['aliases'])
        if 'id' not in body and body.get('name'):
            body['id'] = slug(body['name'])
        existing = mods.get(body.get('id'))
        body.pop('created_by', None)
        if authority == 'agent':
            body.pop('status', None)
        if existing:
            m = validate_module(body, source=authority, assessed=subj['baseline']['assessed'] + self._replay(db, uid, subj, until=now)['assessed'], existing=existing)
            self._put_module(db, uid, m, source, 'update', now, existing)
            note = 'Tracker updated: ' + m['name']
        else:
            r = self._replay(db, uid, subj, until=now)
            m = validate_module(body, source=authority, assessed=r['assessed'])
            active = sum(1 for x in mods.values() if x['status'] == 'active')
            if m['status'] == 'active' and active >= MAX_ACTIVE:
                raise CapacityError('At most %d active trackers' % MAX_ACTIVE)
            if authority == 'agent':
                since = day_start(day_of(now, self._tz(subj)), self._tz(subj))
                made = db.execute("SELECT COUNT(*) FROM module_history WHERE user_id=? AND action='create' AND at>=? AND source NOT IN ('system','user','web','whatsapp_self','whatsapp','command')",
                                  (uid, since)).fetchone()[0]
                if made >= MAX_AGENT_MODULES_PER_DAY:
                    raise CapacityError('At most %d new trackers a day from the agent' % MAX_AGENT_MODULES_PER_DAY)
            self._put_module(db, uid, m, source, 'create', now)
            note = 'New module unlocked: ' + m['name']
        notes.append(note)
        mission = None
        if o.get('mission'):
            mo = o['mission']
            title = mo.get('title') if isinstance(mo.get('title'), str) and 0 < len(mo['title']) <= 80 else m['name']
            target = mo.get('target', 1)
            if not engine.finite(target) or not 0 < target <= 1e5:
                target = 1
            kind = mo.get('type') if mo.get('type') in ('side', 'goal') else 'side'
            mid = 'm-%s-%s' % (m['id'], day_of(now, self._tz(subj)).isoformat())
            due = now + max(7, min(90, target if m['kind'] == 'abstain_streak' else 7) + 1) * DAY
            mission = dict(id=mid, type=kind, key=m['id'], module=m['id'], title=title.strip(), desc=m.get('reason', ''),
                           progress=0, target=target, unit=m['unit'], status='open', reward=M.reward(kind), due=due,
                           window=[now, due], source=source)
            self._put_mission(db, uid, mission)
        return dict(op='define_tracker', module=self._public_module(m), mission=self._public_mission(mission) if mission else None)

    # ---- quick log and commands ----
    def quick_log(self, actor, text, source, at=None):
        """at: when it happened (a tapped calendar slot): the default time for anything the text does not date itself."""
        uid = self._identity(actor)
        if not isinstance(text, str) or len(text) > parse.MAX_LEN or not text.strip():
            return dict(parsed=False, applied=[], ack='')
        now = self.clock()
        if at is not None and (not engine.finite(at) or isinstance(at, bool) or not now - 31 * DAY <= at <= now + 300):
            raise ValueError('A log time must be within the last month and not in the future')
        with self._tx() as db:
            subj = self._subject(db, uid)
            if not subj or not subj.get('onboarded') or not subj.get('enabled'):
                return dict(parsed=False, applied=[], ack='')
            spend = MO.parse(text, at or now, self._tz(subj))
            if spend:
                try:
                    e = self._money_add(db, uid, subj, spend, 'manual', now)
                except ValueError as exc:
                    return dict(parsed=True, applied=[], ack=HES_MARK + str(exc)[:200])
                for n in self._sync(db, uid, subj, now):
                    self._feed(subj, now, n)
                self._put_subject(db, uid, subj)
                return dict(parsed=True, applied=[self._public_money(e)], ack=HES_MARK + self._money_ack(db, uid, subj, e, now))
            mods = {k: v for k, v in self._modules(db, uid).items()}
            entries = parse.parse(text, mods, at or now, self._tz(subj))
            if not entries or any(e['confidence'] < 0.9 for e in entries):
                return dict(parsed=False, applied=[], ack='')
            before = self._replay(db, uid, subj, until=now)
            applied, errors = [], []
            for x in entries:
                try:
                    e = self._log(db, uid, subj, x['module'], x['quantity'], x['unit'], x['at'] or at or now, source,
                                  confidence=x['confidence'], note=x.get('note'), option=x.get('option'), data=x.get('data'), now=now)
                    if e:
                        applied.append(self._public_event(e))
                        subj.setdefault('state', {})['last_log'] = dict(kind='event', id=e['id'], at=now)
                except (ValueError, LookupError) as exc:
                    errors.append(str(exc))
            if not applied:
                if errors:
                    return dict(parsed=True, applied=[], ack=HES_MARK + errors[0])
                return dict(parsed=False, applied=[], ack='')
            notes = self._sync(db, uid, subj, now, before=before)
            for n in notes:
                self._feed(subj, now, n)
            self._put_subject(db, uid, subj)
            parts = []
            for e in applied:
                parts.append(('Logged: ' if e['status'] == 'applied' else 'Needs confirming (reply "hes confirm"): ') + e['summary'])
            return dict(parsed=True, applied=applied, ack=HES_MARK + ' · '.join(parts + notes[:3]))

    def command(self, actor, text):
        cmd = parse.command(text)
        if cmd is None:
            return None
        uid = self._identity(actor)
        name, arg = cmd
        now = self.clock()
        with self._tx() as db:
            subj = self._subject(db, uid)
        if not subj or not subj.get('onboarded'):
            return HES_MARK + 'HES is not set up yet. Open Tools → HES to awaken the System.'
        try:
            if name == 'help':
                return HES_MARK + HELP
            if name == 'status':
                return self.status_text(actor)
            if name == 'quests':
                return self._quests_text(actor)
            if name == 'shop':
                shop = subj['settings'].get('shop') or []
                coins = self.profile(actor)['coins']
                return HES_MARK + 'Shop (%d coins): ' % coins + ' · '.join('%s %s (%d)' % (i['item'], i.get('label', ''), i['cost']) for i in shop)
            if name == 'sleep':
                tz = self._tz(subj)
                r = parse.sleep_range(arg, now, tz)
                if not r:
                    return HES_MARK + 'Try: hes sleep 11:40pm-6:30am'
                bed, wake, hours = r
                with self._tx() as db:
                    subj = self._onboarded(db, uid)
                    self._log(db, uid, subj, 'sleep', hours, 'h', wake, 'whatsapp_self', data=dict(bed=bed, wake=wake), now=now)
                    notes = self._sync_feed(db, uid, subj, now)
                    self._put_subject(db, uid, subj)
                return HES_MARK + 'Sleep logged: %s-%s (%s h).' % (local(bed, tz).strftime('%H:%M'), local(wake, tz).strftime('%H:%M'), _fmt_q(hours)) + (' ' + ' · '.join(notes) if notes else '')
            if name == 'money':
                with self._tx() as db:
                    subj = self._onboarded(db, uid)
                    first = MO.month_of(now, self._tz(subj))
                    if arg.strip().lower() == 'last':
                        first = MO.previous_month(first)
                    elif arg.strip():
                        if not MONTH.fullmatch(arg.strip()):
                            return HES_MARK + 'Try: hes money · hes money last · hes money 2026-10'
                        first = date(int(arg[:4]), int(arg[5:7]), 1)
                    return self._money_text(db, uid, subj, first, now)
            if name == 'budget':
                with self._tx() as db:
                    subj = self._onboarded(db, uid)
                    hit = re.match(r'^(.*?)\s+(?:to\s+)?(\d[\d,]*(?:\.\d+)?)\s*(k)?$', arg.strip().lower())
                    if not hit:
                        _, budgets = self._money_conf(subj)
                        if not budgets:
                            return HES_MARK + 'No budgets yet. Try: hes budget food 15000'
                        return HES_MARK + 'Budgets a month: ' + ' · '.join('%s %s' % (MO.LABELS[k], MO.fmt(v)) for k, v in sorted(budgets.items()))
                    cat = MO.category(hit.group(1), 'out')
                    if cat == 'savings' or (cat == 'other' and hit.group(1).strip() != 'other'):
                        return HES_MARK + 'Which category? ' + ', '.join(c for c in MO.OUT if c != 'savings')
                    value = float(hit.group(2).replace(',', '')) * (1000 if hit.group(3) else 1)
                    self._money_budget(subj, cat, value)
                    self._put_subject(db, uid, subj)
                return HES_MARK + ('Budget set: %s %s a month.' % (MO.LABELS[cat], MO.fmt(value)) if value else 'Budget removed: ' + MO.LABELS[cat])
            if name == 'undo':
                last = (subj.get('state') or {}).get('last_log') or {}
                if last.get('kind') == 'money' and now - last.get('at', 0) <= 2 * DAY:
                    with self._tx() as db:
                        row = db.execute("SELECT data FROM money WHERE user_id=? AND id=? AND status!='deleted'", (uid, last['id'])).fetchone()
                    if row:
                        e = json.loads(row[0])
                        self.money_delete(actor, last['id'])
                        return HES_MARK + 'Undone: %s %s' % (MO.fmt(e['amount'], e['currency']), e.get('merchant') or MO.LABELS[e['category']])
                with self._tx() as db:
                    row = db.execute("""SELECT id FROM events WHERE user_id=? AND status IN ('applied','pending_confirm') AND module IS NOT NULL
                        AND json_extract(data,'$.source') NOT IN ('sensor','system') AND at>=? ORDER BY seq DESC LIMIT 1""", (uid, now - 2 * DAY)).fetchone()
                if not row:
                    return HES_MARK + 'Nothing recent to undo.'
                e = self.undo_event(actor, row[0])
                return HES_MARK + 'Undone: ' + e['summary']
            if name == 'confirm':
                with self._tx() as db:
                    money_row = db.execute("SELECT id, data FROM money WHERE user_id=? AND status='pending_confirm' ORDER BY at DESC LIMIT 1", (uid,)).fetchone()
                if money_row:
                    e = self.money_update(actor, money_row[0], dict(status='applied'))
                    return HES_MARK + 'Confirmed: %s %s' % (MO.fmt(e['amount'], e['currency']), e.get('merchant') or e['label'])
                with self._tx() as db:
                    row = db.execute("SELECT id FROM events WHERE user_id=? AND status='pending_confirm' ORDER BY seq DESC LIMIT 1", (uid,)).fetchone()
                if not row:
                    return HES_MARK + 'Nothing is waiting for confirmation.'
                e = self.confirm_event(actor, row[0])
                return HES_MARK + 'Confirmed: ' + e['summary']
            if name == 'redeem':
                r = self.redeem(actor, arg)
                return HES_MARK + 'Redeemed %s for %d coins. %d left. Enjoy it.' % (r['item'], r['cost'], r['coins'])
            if name in ('disable', 'enable'):
                mods = self.modules(actor)
                want = arg.strip().lower()
                hit = [m for m in mods if want and (m['id'] == want or m['name'].lower() == want or want in m['name'].lower())]
                if not hit:
                    return HES_MARK + 'No tracker matches "%s".' % arg[:40]
                m = self.set_module_status(actor, hit[0]['id'], 'disabled' if name == 'disable' else 'active')
                return HES_MARK + '%s %s.' % (m['name'], 'disabled' if name == 'disable' else 'enabled')
            if name == 'done':
                ms = self.missions(actor)
                want = arg.strip().lower()
                pool = [x for group in ms.values() for x in group if x['status'] in ('open',)]
                hit = [x for x in pool if want and (x['id'] == want or want in x['title'].lower())]
                if not hit:
                    return HES_MARK + 'No open quest matches "%s".' % arg[:40]
                x = self.complete_mission(actor, hit[0]['id'])
                return HES_MARK + 'Quest %s: %s' % ('complete' if x['status'] == 'done' else 'updated', x['title'])
        except (ValueError, LookupError) as exc:
            return HES_MARK + str(exc)[:200]
        return HES_MARK + HELP

    def _quests_text(self, actor):
        ms = self.missions(actor)
        lines = [HES_MARK + 'Quests']
        for group, label in (('daily', 'Daily: Preparation to Become Strong'), ('weekly', 'Weekly'), ('side', 'Side')):
            if ms[group]:
                lines.append(label)
                for x in ms[group]:
                    mark = '✓' if x['status'] == 'done' else ('✗' if x['status'] == 'failed' else '·')
                    lines.append(' %s %s %s/%s %s' % (mark, x['title'], _fmt_q(x['progress']), _fmt_q(x['target']), x.get('desc') or ''))
        return '\n'.join(l.rstrip() for l in lines)

    # ---- modules ----
    def _module_week(self, m, events, tz, today, settings, quests):
        """When the module is due, this week day by day, and today in words.
        quests: {(module, day): mission} for daily quests of the last 7 days."""
        now_day = local(self.clock(), tz).date()

        def at_clock(epoch):
            t = local(epoch, tz)
            when = '%d:%02d%s' % ((t.hour % 12) or 12, t.minute, 'am' if t.hour < 12 else 'pm')
            return when + (' tomorrow' if t.date() > now_day else '')
        daily_keys = set(settings.get('daily') or ['wake'])
        has_daily = any(t.get('type') == 'daily' and t.get('key') in daily_keys for t in m.get('missions') or ())
        if m['id'] == 'wake':
            schedule = 'Every day, by your wake-up target (%s today)' % M._fmt12(M.wake_target(today, settings))
        elif m['kind'] == 'abstain_streak':
            schedule = 'Every day: a clean day counts, a relapse breaks the streak'
        elif m['id'] == 'class_attendance' and settings.get('classes'):
            days = sorted({c['day'] for c in settings['classes'] if c.get('day') in M.DAYS}, key=M.DAYS.index)
            schedule = 'Class days: ' + ', '.join(d.title() for d in days)
        elif has_daily:
            schedule = 'Every day, by 4am (when your HES day ends)'
        else:
            schedule = 'Whenever you do it (no daily quest)'
        logged = {}
        for e in events:
            if e.get('module') == m['id'] and e.get('status') == 'applied':
                logged.setdefault(day_of(e['at'], tz), []).append(e)
        week = []
        for i in range(6, -1, -1):
            d = today - timedelta(days=i)
            q = quests.get((m['id'], d.isoformat()))
            evs = logged.get(d, [])
            if q is not None:
                state = {'done': 'done', 'failed': 'missed', 'confirm': 'confirm'}.get(q['status'], 'open' if d == today else 'missed')
            elif m['kind'] == 'abstain_streak':
                state = 'missed' if any(float(e.get('quantity') or 0) <= 0 for e in evs) else ('done' if evs else ('open' if d == today else 'none'))
            else:
                state = 'logged' if evs else ('open' if d == today else 'none')
            week.append(dict(date=d.isoformat(), state=state))
        q, evs = quests.get((m['id'], today.isoformat())), logged.get(today, [])
        total = sum(max(0.0, float(e.get('quantity') or 0)) for e in evs)
        amount = ('%s %s' % (_fmt_q(total), m.get('unit') or '')).strip()
        if q is not None:
            if q['status'] == 'done':
                text = 'Today: done' + (' at ' + at_clock(q['completed_at']) if q.get('completed_at') else '')
            elif q['status'] == 'failed':
                text = 'Today: missed (it was due by %s)' % at_clock(q['due']) if q.get('due') else 'Today: missed'
            elif q['status'] == 'confirm':
                text = 'Today: waiting for you to confirm on the Quests page'
            else:
                text = 'Today: due by %s' % at_clock(q['due']) if q.get('due') else 'Today: not done yet'
                if q.get('target') and m['id'] != 'wake':
                    text += ' · %s of %s %s so far' % (_fmt_q(min(total, float(q['target']))), _fmt_q(float(q['target'])), m.get('unit') or '')
        elif m['kind'] == 'abstain_streak':
            text = 'Today: relapsed' if any(float(e.get('quantity') or 0) <= 0 for e in evs) else 'Today: clean so far'
        elif evs:
            text = 'Today: logged %d time%s (%s)' % (len(evs), '' if len(evs) == 1 else 's', amount)
        else:
            text = 'Today: nothing logged yet'
        return dict(schedule=schedule, week=week, today_text=text)

    def _public_module(self, m, events=None, tz=None, today=None):
        out = {k: m.get(k) for k in ('id', 'name', 'domain', 'kind', 'unit', 'status', 'created_by', 'reason', 'desc', 'aliases', 'options', 'goal', 'feeds', 'locked_fields')}
        out['widget'] = m.get('ui', {}).get('widget')
        if events is not None:
            totals = engine.day_totals(events, m['id'], tz)
            cur, best = engine.streak(totals, today, m['kind'])
            series = []
            for i in range(13, -1, -1):
                d = today - timedelta(days=i)
                series.append([d.isoformat(), round(totals.get(d, (0, False))[0], 2)])
            if m['kind'] in ('score', 'quiz', 'checkin', 'ratio'):
                vals = {}
                for e in events:
                    if e['module'] == m['id'] and e['status'] == 'applied':
                        vals.setdefault(day_of(e['at'], tz), []).append(float(e['quantity']))
                series = [[d, round(sum(vals[date.fromisoformat(d)]) / len(vals[date.fromisoformat(d)]), 2) if date.fromisoformat(d) in vals else None] for d, _ in series]
            summary = dict(today=series[-1][1] or 0, streak=cur, best=best, goal=m.get('goal'), series=series)
            if m['kind'] == 'ratio':
                recent = [float(e['quantity']) for e in events if e['module'] == m['id'] and e['status'] == 'applied' and e['at'] >= self.clock() - 28 * DAY]
                summary['delegate_share'] = round(ai_dependency.share(['delegate' if q < 0 else 'learn' if q > 0 else 'neutral' for q in recent]), 2)
                summary['requests'] = len(recent)
            out['summary'] = summary
        return out

    def modules(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            tz = self._tz(subj)
            # Bring today's quests up to date first (as the Quests page does), so "Today" is accurate.
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            events = self._events(db, uid, now - 60 * DAY)
            today = day_of(now, tz)
            quests = {}
            for q in self._mission_rows(db, uid):
                if q['type'] in ('daily', 'penalty') and q.get('module') and q.get('day', '') >= (today - timedelta(days=6)).isoformat():
                    if q['type'] == 'daily' or (q['module'], q['day']) not in quests:
                        quests[(q['module'], q['day'])] = q
            out = []
            for m in self._modules(db, uid).values():
                if m.get('template'):
                    continue
                pm = self._public_module(m, events, tz, today)
                pm.update(self._module_week(m, events, tz, today, subj['settings'], quests))
                out.append(pm)
            return out

    def set_module_status(self, actor, module_id, status):
        uid = self._identity(actor)
        if status not in ('active', 'disabled'):
            raise ValueError('Status must be active or disabled')
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            mods = self._modules(db, uid)
            m = mods.get(module_id)
            if not m:
                raise LookupError('Tracker not found')
            if status == 'active' and m['status'] != 'active' and sum(1 for x in mods.values() if x['status'] == 'active') >= MAX_ACTIVE:
                raise CapacityError('At most %d active trackers' % MAX_ACTIVE)
            before = dict(m)
            m['status'] = status
            m['locked_fields'] = sorted(set(m.get('locked_fields') or ()) | {'status'})
            self._put_module(db, uid, m, 'user', 'status', now, before)
            self._feed(subj, now, '%s %s' % (m['name'], 'enabled' if status == 'active' else 'disabled'))
            self._put_subject(db, uid, subj)
            return self._public_module(m)

    def delete_module(self, actor, module_id):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            m = self._modules(db, uid).get(module_id)
            if not m:
                raise LookupError('Tracker not found')
            db.execute('DELETE FROM modules WHERE user_id=? AND id=?', (uid, module_id))
            db.execute("UPDATE events SET status='deleted' WHERE user_id=? AND module=?", (uid, module_id))
            db.execute('INSERT INTO module_history (user_id, module_id, at, source, action, data) VALUES (?,?,?,?,?,?)',
                       (uid, module_id, now, 'user', 'delete', json.dumps(dict(before=m, after=None))))
            db.execute("DELETE FROM missions WHERE user_id=? AND status='open' AND json_extract(data,'$.module')=?", (uid, module_id))
            self._feed(subj, now, 'Tracker deleted: ' + m['name'])
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return dict(deleted=True)

    # ---- missions ----
    @staticmethod
    def _put_mission(db, uid, m):
        day = m.get('day') or ''
        db.execute('INSERT OR REPLACE INTO missions VALUES (?,?,?,?,?,?)', (uid, m['id'], m['type'], day, m['status'], json.dumps(m)))

    @staticmethod
    def _mission_rows(db, uid, day=None, status=None):
        q, args = 'SELECT data, status FROM missions WHERE user_id=?', [uid]
        if day is not None:
            q += ' AND day=?'
            args.append(day)
        if status is not None:
            q += ' AND status=?'
            args.append(status)
        out = []
        for data, st in db.execute(q, args):
            m = json.loads(data)
            m['status'] = st
            out.append(m)
        return out

    @staticmethod
    def _live_missions(db, uid, now):
        out = []
        for data, st in db.execute("""SELECT data, status FROM missions WHERE user_id=? AND (status IN ('open','hidden','confirm')
                OR (status='failed' AND json_extract(data,'$.key')='wake' AND json_extract(data,'$.due')>=?)
                OR (status='done' AND json_extract(data,'$.auto') AND json_extract(data,'$.completed_at')>=?))""", (uid, now - 8 * DAY, now - 8 * DAY)):
            m = json.loads(data)
            m['status'] = st
            out.append(m)
        return out

    @staticmethod
    def _public_mission(m):
        if m is None:
            return None
        out = {k: m.get(k) for k in ('id', 'type', 'title', 'desc', 'progress', 'target', 'unit', 'status', 'reward', 'due', 'key', 'module',
                                     'day', 'completed_at', 'confirm_reason', 'fail_reason')}
        if m.get('steps'):
            out['steps'] = [dict(label=s['label'], done=s.get('done', False)) for s in m['steps']]
        if m['type'] == 'hidden' and m['status'] not in ('done', 'confirm'):
            out.update(title='???', desc='Hidden quest', status='hidden', key=None, progress=0)
        return out

    def _daily_streak(self, db, uid, today):
        rows = {}
        for data, st in db.execute("SELECT data, status FROM missions WHERE user_id=? AND type='daily' AND day>=?",
                                   (uid, (today - timedelta(days=60)).isoformat())):
            rows.setdefault(json.loads(data)['day'], []).append(st)
        n, d = 0, today - timedelta(days=1)
        while rows.get(d.isoformat()) and all(s == 'done' for s in rows[d.isoformat()]):
            n += 1
            d -= timedelta(days=1)
        return n

    def _complete(self, db, uid, m, now, notes, events):
        failed = db.execute('SELECT id FROM events WHERE user_id=? AND dedupe_key=?',
                            (uid, 'failure:' + m['id'])).fetchone()
        if failed:
            self._set_status(db, uid, failed[0], 'undone')
        r = dict(m['reward'])
        e = dict(id=uuid.uuid4().hex, kind='mission', module=None, quantity=1, unit='quest', at=now, source='system',
                 status='applied', confidence=1.0, summary='Quest complete: ' + m['title'][:60],
                 data=dict(mission=m['id'], type=m['type'], key=m.get('key'), target=m.get('target'), **r))
        dedupe = 'mission:' + m['id']
        row = db.execute('SELECT id, status FROM events WHERE user_id=? AND dedupe_key=?', (uid, dedupe)).fetchone()
        if row:
            if row[1] != 'applied':
                self._set_status(db, uid, row[0], 'applied')
        else:
            self._insert_event(db, uid, e, dedupe)
            events.append(e)
        m['status'] = 'done'
        m['completed_at'] = now
        self._put_mission(db, uid, m)
        bits = ['+%d XP' % r.get('xp', 0)] + (['+%d coins' % r['coins']] if r.get('coins') else []) + (['+%d AP' % r['ap']] if r.get('ap') else [])
        notes.append('Quest complete: %s (%s)' % (m['title'] if m['type'] != 'hidden' else 'Hidden: ' + m['title'], ', '.join(bits)))
        if m['type'] == 'assessment':
            for stat, value in (m.get('assess_values') or M.assessment_values(m, events)).items():
                self._insert_event(db, uid, dict(id=uuid.uuid4().hex, kind='assess', module=None, quantity=value, unit='value', at=now,
                                                 source='system', status='applied', confidence=1.0, summary='Assessed ' + stat,
                                                 data=dict(stat=stat, value=value)), 'assess:' + stat)
            notes.append('Stat unlocked: ' + m['title'].replace('Assessment: ', ''))

    def _sync(self, db, uid, subj, now, before=None):
        """Ensure today's/this week's quests exist, update progress, complete or fail them. Returns announcements."""
        tz = self._tz(subj)
        today = day_of(now, tz)
        mon = M.monday(today)
        mods = self._modules(db, uid)
        settings = subj['settings']
        state = subj.setdefault('state', {})
        notes = []
        all_events = self._events(db, uid)
        events = [e for e in all_events if e['at'] >= now - 60 * DAY]
        r = before or self._replay(db, uid, subj, until=now, events=all_events)
        if state.get('overload_week') != mon.isoformat():
            if state.get('overload_week'):
                for key, st in subj.get('overload', {}).items():
                    done = db.execute("SELECT COUNT(*) FROM missions WHERE user_id=? AND type='daily' AND status='done' AND day>=? AND day<? AND json_extract(data,'$.key')=?",
                                      (uid, (mon - timedelta(days=7)).isoformat(), mon.isoformat(), key)).fetchone()[0]
                    new = M.overload_step(st, done, settings.get('difficulty', 'Hunter'), key)
                    if new is not None:
                        old, st['target'] = st['target'], new
                        notes.append('Quest upgraded: %s %s → %s' % (key, _fmt_q(old), _fmt_q(new)))
            state['overload_week'] = mon.isoformat()
        streak_days = self._daily_streak(db, uid, today)
        if not db.execute("SELECT 1 FROM missions WHERE user_id=? AND day=? AND type='daily'", (uid, today.isoformat())).fetchone():
            for m in M.daily(today, settings, mods, subj.get('overload', {}), tz, streak_days):
                self._put_mission(db, uid, m)
            state['penalty'] = {k: v for k, v in (state.get('penalty') or {}).items() if k >= today.isoformat()}
        if not db.execute("SELECT 1 FROM missions WHERE user_id=? AND day=? AND type='weekly'", (uid, mon.isoformat())).fetchone():
            n_classes = timetable.count_week(mon, settings.get('classes') or [])
            for m in M.weekly(mon, settings, mods, tz, n_classes, money_active=self._money_active(db, uid)) + M.side(mon, r['stats'], r['assessed'], mods, tz, self._names(subj)) + M.hidden(mon, tz):
                self._put_mission(db, uid, m)
        elif self._money_active(db, uid) and not db.execute("SELECT 1 FROM missions WHERE user_id=? AND id=?", (uid, 'w-%s-money-days' % mon)).fetchone():
            # money tracking started mid-week: add this week's money quests now, not next Monday
            for m in M.weekly(mon, settings, mods, tz, 0, money_active=True):
                if m['key'] in ('money-days', 'no-spend'):
                    self._put_mission(db, uid, m)
        self._money_sync(db, uid, subj, now, r['assessed'])
        existing = {row[0] for row in db.execute("SELECT id FROM missions WHERE user_id=? AND type='assessment'", (uid,))}
        for m in M.assessments(r['assessed'], mods, now):
            if m['id'] not in existing:
                self._put_mission(db, uid, m)
        if state.get('xp_rules') != XP_RULES:
            self._recount_guessed(db, uid, subj, now, all_events, mods)
            state['xp_rules'] = XP_RULES
        person = self._person_events(events, mods)
        for m in self._live_missions(db, uid, now):
            if m['status'] == 'done' and not m.get('auto'):
                continue
            if m['status'] == 'failed' and (m.get('key') != 'wake' or m.get('denied')):
                continue
            win = m.get('window') or [None, None]
            if win[0] is not None and win[0] > now:
                continue
            manual = m['type'] in ('goal', 'redemption') or (m['type'] in ('side', 'plan') and not m.get('module')) or m.get('manual')
            # mine: progress from what the person reported; m['progress']: from everything, guesses included.
            if m.get('key') in ('materials.wealth', 'money-days', 'no-spend'):
                m['progress'] = self._money_progress(db, uid, subj, m, now)
                mine = self._money_progress(db, uid, subj, m, now, person_only=True)
                if m['key'] == 'materials.wealth':
                    m['assess_values'] = {'materials.wealth': MO.wealth_value(self._money_rows(db, uid, now - 30 * DAY, now + 1, ('applied',)))}
            elif not manual:
                if m['type'] == 'assessment':
                    m['steps'] = M.assessment_steps(m, events)
                m['progress'] = M.progress(m, events, tz, mods, settings)
                mine = m['progress'] if m['type'] == 'assessment' else M.progress(m, person, tz, mods, settings)
            else:
                mine = m.get('progress', 0)
            expired = m.get('due') is not None and now >= m['due']
            reached = not manual and m['target'] > 0 and m['progress'] >= m['target'] and (m.get('key') != 'wake' or m['progress'] >= 1)
            proven = reached and mine >= m['target']
            if m['status'] == 'confirm':
                if proven:
                    m.pop('confirm_reason', None)
                    m['auto'] = True
                    self._complete(db, uid, m, now, notes, events)
                elif m.get('due') is not None and now >= m['due'] + CONFIRM_DAYS * DAY:
                    m['status'], m['fail_reason'] = 'failed', 'Not confirmed within %d days' % CONFIRM_DAYS
                    self._put_mission(db, uid, m)
                continue
            if m['status'] == 'done' and m.get('auto'):
                if reached and not proven:
                    self._ask_confirm(db, uid, m)
                    continue
                if m['progress'] < m['target']:
                    m['status'] = 'open'
                    m.pop('auto', None)
                    row = db.execute('SELECT id FROM events WHERE user_id=? AND dedupe_key=?', (uid, 'mission:' + m['id'])).fetchone()
                    if row:
                        self._set_status(db, uid, row[0], 'undone')
                    self._put_mission(db, uid, m)
                continue
            if proven:
                m['auto'] = True
                self._complete(db, uid, m, now, notes, events)
                continue
            if reached:
                # Only a guess (message times) or an absence (no receipts) says it happened: ask, pay nothing yet.
                if m['status'] != 'confirm':
                    self._ask_confirm(db, uid, m)
                    notes.append('Did you? %s (confirm it on the Quests page)' % (m['title'] if m['type'] != 'hidden' else 'Hidden quest'))
                continue
            if expired:
                m['status'] = 'failed'
                m['fail_reason'] = 'Not done by the deadline'
                # Opt-in, prospective only, and deduplicated per quest. Corrected
                # on-time wake reports undo this debit in _complete.
                if settings.get('negative_scoring') and m['type'] in ('daily', 'weekly', 'penalty') \
                        and m['due'] >= settings.get('negative_scoring_since', now):
                    feeds = mods.get(m.get('module'), {}).get('feeds') or []
                    targets = {f['stat'] for f in feeds} or {'spirit.willpower'}
                    debit = dict(xp=-abs(m.get('reward', {}).get('xp', 20)),
                                 coins=-abs(m.get('reward', {}).get('coins', 10)),
                                 gains={s: -0.2 / len(targets) for s in targets}, mission=m['id'])
                    e = dict(id=uuid.uuid4().hex, kind='mission', module=None, quantity=1, unit='quest',
                             at=m['due'], source='system', status='applied', confidence=1.0,
                             summary='Quest failed: ' + m['title'][:60], data=debit)
                    if self._insert_event(db, uid, e, 'failure:' + m['id']):
                        notes.append('Quest failed: %s (%d XP, %d coins)' % (m['title'], debit['xp'], debit['coins']))
                if m['type'] == 'daily' and settings.get('penalty_zone') and m.get('key') != 'wake' \
                        and mods.get(m.get('module'), {}).get('kind') in ('count', 'duration', 'amount'):
                    nxt = (date.fromisoformat(m['day']) + timedelta(days=1)).isoformat()
                    pen = state.setdefault('penalty', {}).setdefault(nxt, [])
                    if not any(p[0] == m['key'] for p in pen):
                        pen.append([m['key'], min(int(m['target']) * 2 if float(m['target']).is_integer() else m['target'] * 2, 300)])
            self._put_mission(db, uid, m)
        # Yesterday's dailies fail in the loop above, after today's set exists, so penalties are added here.
        pen = [tuple(x) for x in (state.get('penalty') or {}).get(today.isoformat(), [])] if settings.get('penalty_zone') else []
        if pen:
            for m in M.daily(today, settings, mods, subj.get('overload', {}), tz, streak_days, pen):
                if m['type'] == 'penalty' and not db.execute('SELECT 1 FROM missions WHERE user_id=? AND id=?', (uid, m['id'])).fetchone():
                    self._put_mission(db, uid, m)
        after = self._replay(db, uid, subj, until=now)
        if before is not None:
            if after['level'] > before['level']:
                notes.append('Level up! Lv %d → Lv %d (+%d AP)' % (before['level'], after['level'], engine.ap_for_level(after['level']) - engine.ap_for_level(before['level'])))
            if engine.RANKS.index(after['rank']) > engine.RANKS.index(before['rank']):
                notes.append('Rank up! Overall rank %s' % after['rank'])
        notified = state.setdefault('notified', {})
        if notified.get('class') and after['class'] != notified.get('class'):
            notes.append('Class change: %s → %s' % (notified['class'], after['class']))
        notified['class'] = after['class']
        counts = self._counts(db, uid, subj, after, all_events, now)
        earned = self._titles(counts)
        known = set(state.get('titles') or ['Novice'])
        for t in earned:
            if t not in known:
                notes.append('Title earned: ' + t)
        state['titles'] = earned
        avail = {a['id'] for a in self._ability_list(after, counts) if a['available']}
        for a in library.abilities():
            if a['id'] in avail and a['id'] not in set(state.get('abilities_seen') or ()):
                notes.append('Ability available: %s (%d AP)' % (a['name'], a['cost_ap']))
        state['abilities_seen'] = sorted(set(state.get('abilities_seen') or ()) | avail)
        db.execute('INSERT OR REPLACE INTO snapshots VALUES (?,?,?)', (uid, today.isoformat(), json.dumps(after['history'][-1] if after['history'] else {})))
        return notes

    def missions(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._mission_groups(db, uid, subj, now)

    def _mission_groups(self, db, uid, subj, now):
        tz = self._tz(subj)
        today = day_of(now, tz)
        mon = M.monday(today)
        out = dict(daily=[], weekly=[], side=[], hidden=[], goals=[], plans=[])
        rows = []
        # Only today's and this week's dated quests, plus the undated kinds; past days' dailies pile up otherwise.
        for data, st in db.execute("""SELECT data, status FROM missions WHERE user_id=? AND (day IN (?, ?)
                OR (day='' AND type IN ('goal', 'plan', 'side', 'assessment', 'redemption')))""", (uid, today.isoformat(), mon.isoformat())):
            m = json.loads(data)
            m['status'] = st
            rows.append(m)
        for m in sorted(rows, key=lambda m: (m.get('due') or 9e12, m['id'])):
            t = m['type']
            if t in ('daily', 'penalty') and m.get('day') == today.isoformat():
                out['daily'].append(m)
            elif t == 'weekly' and m.get('day') == mon.isoformat():
                out['weekly'].append(m)
            elif t == 'hidden' and m.get('day') == mon.isoformat():
                out['hidden'].append(m)
            elif t == 'goal':
                out['goals'].append(m)
            elif t == 'plan' and (m.get('due') or 0) >= now - DAY:
                out['plans'].append(m)
            elif t == 'side' and m.get('day') == mon.isoformat():
                out['side'].append(m)
            elif t in ('side', 'assessment', 'redemption') and not m.get('day') and (m['status'] == 'open' or (m.get('completed_at') or 0) >= now - 7 * DAY):
                out['side'].append(m)
        # "Did you?" quests from any day, and the last two weeks of finished ones (newest first) with reasons.
        out['confirm'] = [m for m in self._mission_rows(db, uid, status='confirm')]
        out['confirm'].sort(key=lambda m: (m.get('due') or 0), reverse=True)
        history = []
        for data, st in db.execute("""SELECT data, status FROM missions WHERE user_id=? AND status IN ('done','failed')
                AND json_extract(data,'$.due')>=?""", (uid, now - HISTORY_DAYS * DAY)):
            m = json.loads(data)
            m['status'] = st
            history.append(m)
        out['history'] = sorted(history, key=lambda m: (m.get('completed_at') or m.get('due') or 0), reverse=True)[:60]
        return {k: [self._public_mission(m) for m in v] for k, v in out.items()}

    @staticmethod
    def _person_events(events, mods):
        """What the person reported: not a passive source, and not a sensor tracker the agent or system fills in."""
        return [e for e in events if e.get('source') not in engine.PASSIVE_SOURCES
                and not mods.get(e.get('module'), {}).get('sensor')]

    @staticmethod
    def _confirm_reason(m):
        if m.get('key') == 'no-spend':
            return 'No spending was recorded on those days. Did you really spend nothing?'
        if m.get('key') == 'money-days':
            return 'Your money was tracked from Gmail receipts, not by you. Count it?'
        if m.get('key') in ('wake', 'dawn') or m.get('module') == 'wake':
            return 'Your wake-up time was guessed from when you first messaged. Did you really wake by then?'
        return 'This was detected automatically, not reported by you. Did you really do it?'

    def _ask_confirm(self, db, uid, m):
        """Move a quest to 'confirm' and take back any reward a guess earned."""
        row = db.execute('SELECT id FROM events WHERE user_id=? AND dedupe_key=?', (uid, 'mission:' + m['id'])).fetchone()
        if row:
            self._set_status(db, uid, row[0], 'undone')
        m.pop('auto', None)
        m.pop('completed_at', None)
        m['status'], m['confirm_reason'] = 'confirm', self._confirm_reason(m)
        self._put_mission(db, uid, m)

    def _recount_guessed(self, db, uid, subj, now, all_events, mods):
        """One-time recount (XP rules v2): every quest that completed by itself is checked against what the person
        reported. Unproven ones go back to 'confirm' (recent) or 'failed' (older), and their reward is taken back."""
        tz, settings = self._tz(subj), subj['settings']
        person = self._person_events(all_events, mods)
        for m in self._mission_rows(db, uid, status='done'):
            if not m.get('auto') or m['type'] in ('goal', 'redemption', 'assessment'):
                continue
            if m.get('key') in ('materials.wealth', 'money-days', 'no-spend'):
                mine = self._money_progress(db, uid, subj, m, now, person_only=True)
            else:
                mine = M.progress(m, person, tz, mods, settings)
            if mine >= m['target']:
                continue
            if m.get('due') is None or now < m['due'] + CONFIRM_DAYS * DAY:
                self._ask_confirm(db, uid, m)
            else:
                row = db.execute('SELECT id FROM events WHERE user_id=? AND dedupe_key=?', (uid, 'mission:' + m['id'])).fetchone()
                if row:
                    self._set_status(db, uid, row[0], 'undone')
                m.pop('auto', None)
                m['status'], m['fail_reason'] = 'failed', 'Only detected automatically and never confirmed'
                self._put_mission(db, uid, m)

    def confirm_mission(self, actor, mission_id, did):
        """Answer a 'Did you?' quest: yes completes it with its reward, no fails it."""
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            rows = [m for m in self._mission_rows(db, uid, status='confirm') if m['id'] == mission_id]
            if not rows:
                raise LookupError('No quest waiting for confirmation')
            m, notes = rows[0], []
            m.pop('confirm_reason', None)
            if did:
                self._complete(db, uid, m, now, notes, [])
            else:
                m['status'], m['fail_reason'], m['denied'] = 'failed', 'You said you did not', True
                self._put_mission(db, uid, m)
                notes.append('Quest not done: ' + m['title'])
            for n in notes:
                self._feed(subj, now, n)
            self._put_subject(db, uid, subj)
            return self._public_mission(m)

    def complete_mission(self, actor, mission_id):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            rows = [m for m in self._mission_rows(db, uid) if m['id'] == mission_id]
            if not rows:
                raise LookupError('Quest not found')
            m = rows[0]
            if m['status'] != 'open':
                raise ConflictError('Quest is not open')
            if m.get('due') is not None and now >= m['due']:
                raise ConflictError('Quest deadline has passed')
            if m['type'] in ('weekly', 'hidden', 'assessment'):
                raise ValueError('This quest completes from your logs')
            win = m.get('window') or [None, None]
            if win[0] is not None and win[0] > now:
                raise ValueError('This quest has not started yet')
            if m.get('module') and m['type'] != 'goal':
                mods = self._modules(db, uid)
                if m['module'] == 'wake':
                    self._log(db, uid, subj, 'wake', 1, None, now, 'web', now=now)
                else:
                    rest = max(0, m['target'] - M.progress(m, self._events(db, uid, now - 8 * DAY), self._tz(subj), mods))
                    if rest > 0 and mods[m['module']]['kind'] in ('count', 'duration', 'amount'):
                        self._log(db, uid, subj, m['module'], rest, None, now, 'web', now=now)
                    elif rest > 0:
                        self._log(db, uid, subj, m['module'], 1, None, now, 'web', now=now)
                notes = self._sync(db, uid, subj, now)
            else:
                m['progress'] = m['target']
                notes = []
                self._complete(db, uid, m, now, notes, self._events(db, uid, now - 60 * DAY))
                notes.extend(self._sync(db, uid, subj, now))
            for n in notes:
                self._feed(subj, now, n)
            self._put_subject(db, uid, subj)
            m = [x for x in self._mission_rows(db, uid) if x['id'] == mission_id][0]
            return self._public_mission(m)

    # ---- abilities, titles, rewards ----
    def _counts(self, db, uid, subj, r, events, now):
        tz = self._tz(subj)
        c = dict(missions={}, streak={}, events={}, level=r['level'], stats=r['stats'], ai_low_weeks=0)
        for data, st in db.execute("SELECT data, status FROM missions WHERE user_id=? AND status='done'", (uid,)):
            m = json.loads(data)
            keys = []
            if m['type'] in ('daily', 'penalty'):
                keys.append(m.get('key'))
                if m.get('key') in M.HUNTER_TARGET and float(m.get('target') or 0) >= M.HUNTER_TARGET[m['key']]:
                    keys.append('%s@%s' % (m['key'], M.HUNTER_TARGET[m['key']]))
            elif m['type'] == 'weekly':
                keys.append('weekly:' + str(m.get('key')))
            else:
                keys.append(m['type'])
            for k in keys:
                c['missions'][k] = c['missions'].get(k, 0) + 1
        today = day_of(now, tz)
        mods = {e.get('module') for e in events if e.get('module')}
        kinds = {mid: m['kind'] for mid, m in self._modules(db, uid).items()}
        for mid in mods:
            c['streak'][mid] = engine.streak(engine.day_totals(events, mid, tz), today, kinds.get(mid, 'count'))[1]
        for e in events:
            if e.get('status') == 'applied' and e.get('module'):
                opt = (e.get('data') or {}).get('option')
                c['events'][e['module']] = c['events'].get(e['module'], 0) + 1
                if opt:
                    k = '%s:%s' % (e['module'], opt)
                    c['events'][k] = c['events'].get(k, 0) + 1
        mon = M.monday(today)
        weeks = 0
        for i in range(1, 13):
            lo, hi = day_start(mon - timedelta(days=7 * i), tz), day_start(mon - timedelta(days=7 * (i - 1)), tz)
            qs = [float(e['quantity']) for e in events if e.get('module') == 'ai_dependency' and e.get('status') == 'applied' and lo <= e['at'] < hi]
            labels = ['delegate' if q < 0 else 'learn' if q > 0 else 'neutral' for q in qs]
            if len(qs) >= 3 and ai_dependency.share(labels) < 0.3:
                weeks += 1
            else:
                break
        c['ai_low_weeks'] = weeks
        return c

    @staticmethod
    def _met(req, c):
        if req.get('phase'):
            return False
        if req.get('level') and c['level'] < req['level']:
            return False
        for s, v in (req.get('stat') or {}).items():
            if c['stats'].get(s, 0) < v:
                return False
        for k, v in (req.get('missions') or {}).items():
            if c['missions'].get(k, 0) < v:
                return False
        for k, v in (req.get('events') or {}).items():
            if c['events'].get(k, 0) < v:
                return False
        for k, v in (req.get('streak') or {}).items():
            options = k.split('|')
            best = max([c['streak'].get(x, 0) for x in c['streak'] for o in options
                        if x == o or (o.endswith('*') and x.startswith(o[:-1]))] or [0])
            if best < v:
                return False
        for k, v in (req.get('metric') or {}).items():
            if c.get(k, 0) < v:
                return False
        return True

    def _titles(self, c):
        return [t['name'] for t in library.titles() if self._met(t.get('requires') or {}, c)]

    def _ability_list(self, r, c):
        out = []
        for a in library.abilities():
            unlocked = a['id'] in r['unlocked']
            out.append(dict(id=a['id'], name=a['name'], desc=a['desc'], unlocked=unlocked,
                            available=not unlocked and self._met(a.get('requires') or {}, c),
                            cost_ap=a.get('cost_ap', 1), requires=a.get('requires_text', ''), grants=a.get('grants', {})))
        return out

    def abilities(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            events = self._events(db, uid)
            r = self._replay(db, uid, subj, until=now, events=events)
            return self._ability_list(r, self._counts(db, uid, subj, r, events, now))

    def unlock_ability(self, actor, ability_id):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            events = self._events(db, uid)
            r = self._replay(db, uid, subj, until=now, events=events)
            items = {a['id']: a for a in self._ability_list(r, self._counts(db, uid, subj, r, events, now))}
            a = items.get(ability_id)
            if not a:
                raise LookupError('Ability not found')
            if a['unlocked']:
                raise ConflictError('Already unlocked')
            if not a['available']:
                raise ValueError('Requirements not met: ' + a['requires'])
            if r['ap'] < a['cost_ap']:
                raise ValueError('Not enough AP')
            e = dict(id=uuid.uuid4().hex, kind='ability', module=None, quantity=a['cost_ap'], unit='AP', at=now, source='user',
                     status='applied', confidence=1.0, summary='Ability unlocked: ' + a['name'], data=dict(ability=ability_id))
            self._insert_event(db, uid, e, 'ability:' + ability_id)
            db.execute('INSERT OR REPLACE INTO abilities_state VALUES (?,?,?)', (uid, ability_id, now))
            self._feed(subj, now, 'New Ability: ' + a['name'])
            self._put_subject(db, uid, subj)
            return dict(a, unlocked=True, available=False)

    def redeem(self, actor, item):
        uid = self._identity(actor)
        if not isinstance(item, str) or not item.strip():
            raise ValueError('Name an item from your shop')
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            shop = {i['item'].lower(): i for i in subj['settings'].get('shop') or []}
            entry = shop.get(item.strip().lower())
            if not entry:
                raise LookupError('Not in your shop: %s' % item.strip()[:40])
            r = self._replay(db, uid, subj, until=now)
            if r['coins'] < entry['cost']:
                raise ValueError('Not enough coins (%d of %d)' % (r['coins'], entry['cost']))
            e = dict(id=uuid.uuid4().hex, kind='redeem', module=None, quantity=entry['cost'], unit='coins', at=now, source='user',
                     status='applied', confidence=1.0, summary='Redeemed ' + entry['item'], data=dict(item=entry['item'], cost=entry['cost']))
            self._insert_event(db, uid, e)
            self._feed(subj, now, 'Redeemed: %s' % entry.get('label') or entry['item'])
            self._put_subject(db, uid, subj)
            return dict(item=entry['item'], cost=entry['cost'], coins=r['coins'] - entry['cost'])

    # ---- backlog ----
    def backlog(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            return [json.loads(r[0]) for r in db.execute('SELECT data FROM backlog WHERE user_id=? ORDER BY rowid', (uid,))]

    def approve_backlog(self, actor, item_id):
        uid = self._identity(actor)
        with self._tx() as db:
            row = db.execute('SELECT data FROM backlog WHERE user_id=? AND id=?', (uid, item_id)).fetchone()
            if not row:
                raise LookupError('Backlog item not found')
            item = json.loads(row[0])
            if item['status'] != 'proposed':
                raise ConflictError('Only proposed items can be approved')
            item.update(status='approved', approved_at=self.clock())
            db.execute('UPDATE backlog SET data=? WHERE user_id=? AND id=?', (json.dumps(item), uid, item_id))
            return item

    # ---- settings, export, delete ----
    def settings(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            return self._onboarded(db, uid)['settings']

    def save_settings(self, actor, patch):
        uid = self._identity(actor)
        if not isinstance(patch, dict) or not patch:
            raise ValueError('Settings patch must be a non-empty object')
        unknown = set(patch) - set(SETTINGS_KEYS)
        if unknown:
            raise ValueError('Unknown settings: ' + ', '.join(sorted(unknown))[:200])
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            s = dict(subj['settings'])
            for k, v in patch.items():
                if k in ('name', 'pronouns', 'why', 'title'):
                    if not isinstance(v, str) or len(v) > (140 if k == 'why' else 40) or (k == 'name' and not v.strip()):
                        raise ValueError('Invalid ' + k)
                    s[k] = v.strip()
                elif k == 'timezone':
                    if not isinstance(v, str) or len(v) > 64:
                        raise ValueError('Invalid timezone')
                    s[k] = v
                elif k == 'difficulty':
                    if v not in onboarding.DIFFICULTY:
                        raise ValueError('Invalid difficulty')
                    s[k] = v
                elif k in ('pings', 'penalty_zone', 'enabled', 'preclass_checkins', 'negative_scoring'):
                    if not isinstance(v, bool):
                        raise ValueError('Invalid ' + k)
                    if k == 'enabled':
                        subj['enabled'] = v
                    else:
                        if k == 'negative_scoring' and v and not s.get(k):
                            s['negative_scoring_since'] = self.clock()
                        s[k] = v
                elif k in ('quiet_start', 'quiet_end', 'wake_time', 'sleep_time'):
                    engine.hhmm(v)
                    s[k] = v
                elif k == 'alarm_email':
                    # Where an unacknowledged alarm is emailed; '' turns the email step off.
                    if not isinstance(v, str) or len(v) > 120 or (v.strip() and not EMAIL.fullmatch(v.strip())):
                        raise ValueError('Invalid alarm email')
                    s[k] = v.strip()
                elif k == 'alert_channels':
                    if not isinstance(v, dict) or set(v) - set(ALERT_CHANNELS) or not all(isinstance(x, bool) for x in v.values()):
                        raise ValueError('Invalid alert channels')
                    s[k] = {c: v.get(c, (s.get(k) or {}).get(c, True)) for c in ALERT_CHANNELS}
                elif k == 'commute_min':
                    if not engine.finite(v) or isinstance(v, bool) or not 0 <= v <= 240:
                        raise ValueError('Invalid commute')
                    s[k] = v
                elif k in ('classes', 'work_blocks'):
                    s[k] = onboarding._schedule(v)
                elif k == 'consent':
                    if not isinstance(v, dict) or set(v) - {'writing', 'contacts_meta', 'contacts_content'} or not all(isinstance(x, bool) for x in v.values()):
                        raise ValueError('Invalid consent')
                    s['consent'] = dict(s.get('consent') or {}, **v)
                    subj['consent'] = s['consent']
                elif k == 'shop':
                    if not isinstance(v, list) or len(v) > 20:
                        raise ValueError('Invalid shop')
                    items = []
                    for i in v:
                        if not isinstance(i, dict) or set(i) - {'item', 'label', 'cost'} or not isinstance(i.get('item'), str) \
                                or not 0 < len(i['item']) <= 24 or type(i.get('cost')) is not int or not 1 <= i['cost'] <= 100000:
                            raise ValueError('Invalid shop item')
                        items.append(dict(item=i['item'].strip().lower(), label=str(i.get('label') or i['item'])[:40], cost=i['cost']))
                    s['shop'] = items
                elif k == 'money':
                    s['money'] = self._money_settings(dict(s.get('money') or {}, **v) if isinstance(v, dict) else v)
                elif k == 'dictionary':
                    if not isinstance(v, list) or len(v) > 500 or not all(isinstance(w, str) and 0 < len(w) <= 40 for w in v):
                        raise ValueError('Invalid dictionary')
                    s['dictionary'] = sorted({w.strip().lower() for w in v})
            if {'classes', 'work_blocks', 'commute_min', 'wake_time'} & patch.keys():
                s['targets'] = onboarding.targets(s)
            subj['settings'] = s
            self._put_subject(db, uid, subj)
            return s

    def export(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            subj = self._subject(db, uid)
            out = dict(subject=subj, exported_at=self.clock())
            for table in TABLES[1:]:
                cols = [d[1] for d in db.execute('PRAGMA table_info(%s)' % table)]
                rows = []
                for row in db.execute('SELECT * FROM %s WHERE user_id=?' % table, (uid,)):
                    item = dict(zip(cols, row))
                    item.pop('user_id', None)
                    if isinstance(item.get('data'), str):
                        try:
                            item['data'] = json.loads(item['data'])
                        except ValueError:
                            pass
                    rows.append(item)
                out[table] = rows
            return out

    def delete_all(self, actor, *, keep_devices=False):
        uid = self._identity(actor)
        with self._tx() as db:
            for table in TABLES:
                if keep_devices and table in ('hes_devices', 'hes_rules'):
                    continue
                db.execute('DELETE FROM %s WHERE user_id=?' % table, (uid,))
        return dict(deleted=True)

    # ---- pending agent logs (web POST log -> 202) ----
    def create_pending(self, actor, text):
        uid = self._identity(actor)
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            raise ValueError('Invalid log text')
        pid = uuid.uuid4().hex
        with self._tx() as db:
            self._onboarded(db, uid)
            if db.execute("SELECT COUNT(*) FROM pending_logs WHERE user_id=? AND status='running'", (uid,)).fetchone()[0] >= 5:
                raise CapacityError('Too many logs in flight')
            db.execute('INSERT INTO pending_logs VALUES (?,?,?,?,?)', (pid, uid, self.clock(), 'running', json.dumps(dict(text=text))))
        return pid

    def pending(self, actor, pending_id):
        uid = self._identity(actor)
        with self._tx() as db:
            row = db.execute('SELECT status, data FROM pending_logs WHERE id=? AND user_id=?', (pending_id, uid)).fetchone()
        if not row:
            raise LookupError('Pending log not found')
        data = json.loads(row[1])
        out = dict(id=pending_id, status=row[0])
        if 'result' in data:
            out['result'] = data['result']
        return out

    def finish_pending(self, user_id, pending_id, status, result=None):
        if status not in ('done', 'failed'):
            raise ValueError('Invalid pending status')
        with self._tx() as db:
            row = db.execute('SELECT data FROM pending_logs WHERE id=? AND user_id=?', (pending_id, user_id)).fetchone()
            if not row:
                raise LookupError('Pending log not found')
            data = json.loads(row[0])
            data.pop('text', None)
            data['result'] = result
            db.execute('UPDATE pending_logs SET status=?, data=? WHERE id=?', (status, json.dumps(data), pending_id))

    # ---- money (ledger, budgets, Wealth) ----
    @staticmethod
    def _money_conf(subj):
        m = subj['settings'].get('money') or {}
        return m.get('usd_rate') or MO.RATE, {k: v for k, v in (m.get('budgets') or {}).items() if v}

    @staticmethod
    def _money_rows(db, uid, lo=None, hi=None, statuses=('applied', 'pending_confirm')):
        q = 'SELECT data, status FROM money WHERE user_id=? AND status IN (%s)' % ','.join('?' * len(statuses))
        args = [uid, *statuses]
        if lo is not None:
            q += ' AND at>=?'
            args.append(lo)
        if hi is not None:
            q += ' AND at<?'
            args.append(hi)
        out = []
        for data, st in db.execute(q + ' ORDER BY at DESC', args):
            e = json.loads(data)
            e['status'] = st
            out.append(e)
        return out

    @staticmethod
    def _money_active(db, uid):
        return bool(db.execute("SELECT 1 FROM money WHERE user_id=? AND status!='deleted' LIMIT 1", (uid,)).fetchone())

    @staticmethod
    def _public_money(e):
        out = {k: e.get(k) for k in ('id', 'at', 'direction', 'amount', 'currency', 'amount_jmd', 'category', 'merchant', 'items',
                                     'method', 'note', 'source', 'status', 'confidence')}
        out['label'] = MO.LABELS.get(e.get('category'), e.get('category'))
        return out

    def _money_at(self, value, subj, now):
        """None, epoch, 'HH:MM', 'YYYY-MM-DD' (noon) or 'YYYY-MM-DD HH:MM', in the person's timezone."""
        if value is None:
            return now
        if not isinstance(value, str):
            if not engine.finite(value) or isinstance(value, bool):
                raise ValueError('Invalid money date')
            return float(value)
        from datetime import datetime, time as dtime
        tz = self._tz(subj)
        m = MONEY_DATE.match(value.strip())
        if not m:
            raise ValueError('Money date must be HH:MM, YYYY-MM-DD or YYYY-MM-DD HH:MM')
        day, hm = m.group(1), m.group(2) or m.group(3)
        if not day:
            return self._at(hm, subj, now)
        h, mi = engine.hhmm(hm) if hm else (12, 0)
        return datetime.combine(date.fromisoformat(day), dtime(h, mi), tzinfo=tz).timestamp()

    def _money_add(self, db, uid, subj, data, source, now, ref=None):
        rate, _ = self._money_conf(subj)
        e = MO.entry(data, now=now, rate=rate, source=source)
        threshold = 0.6 if source in ('manual', 'agent') else 0.95
        status = 'applied' if e['confidence'] >= threshold and e['amount_jmd'] <= 1000000 else 'pending_confirm'
        refh = self._ref('money|' + ref) if ref else None
        if refh and db.execute('SELECT 1 FROM money WHERE user_id=? AND ref=?', (uid, refh)).fetchone():
            return None
        e.update(id=uuid.uuid4().hex[:16], created_at=now)
        db.execute('INSERT INTO money VALUES (?,?,?,?,?,?)', (uid, e['id'], e['at'], status, refh, json.dumps(e)))
        e['status'] = status
        subj.setdefault('state', {})['last_log'] = dict(kind='money', id=e['id'], at=now)
        return e

    def _money_month(self, db, uid, subj, first, now):
        tz = self._tz(subj)
        lo, hi = MO.month_range(first, tz)
        plo, phi = MO.month_range(MO.previous_month(first), tz)
        _, budgets = self._money_conf(subj)
        rows = self._money_rows(db, uid, lo, hi)
        return rows, MO.summary(rows, first, budgets, tz, now, last=self._money_rows(db, uid, plo, phi))

    def _money_ack(self, db, uid, subj, e, now):
        if e['status'] != 'applied':
            return 'Needs confirming (HES page → Money, or "hes confirm"): %s %s' % (MO.fmt(e['amount'], e['currency']), e.get('merchant') or MO.LABELS[e['category']])
        _, s = self._money_month(db, uid, subj, MO.month_of(now, self._tz(subj)), now)
        money = MO.fmt(e['amount'], e['currency']) + (' (%s)' % MO.fmt(e['amount_jmd']) if e['currency'] == 'USD' else '')
        what = ' · '.join(x for x in (MO.LABELS[e['category']], e.get('merchant')) if x)
        if e['direction'] == 'in':
            tail = 'saved this month %s' % MO.fmt(s['saved']) + (' (%d%%)' % round(100 * s['savings_rate']) if s['savings_rate'] is not None else '')
            return 'Income %s · %s · %s' % (money, what, tail)
        row = next((r for r in s['by_category'] if r['category'] == e['category']), None)
        if row and row['budget']:
            tail = '%s %s of %s (%d%%)' % (MO.LABELS[e['category']], MO.fmt(row['spent']), MO.fmt(row['budget']), row['pct'])
        else:
            tail = 'spent this month %s' % MO.fmt(s['spent'])
        return 'Spent %s · %s · %s' % (money, what, tail)

    def _money_findings(self, db, uid, subj, first, now):
        """The accountant's findings for a month: recurring charges, unusual spends and category trends."""
        from . import money_planning as MP
        tz = self._tz(subj)
        lo, hi = MO.month_range(first, tz)
        plo, phi = MO.month_range(MO.previous_month(first), tz)
        def annotate(rows):
            for e in rows:
                e['month'] = local(e['at'], tz).strftime('%Y-%m')
            return rows
        recent = annotate(self._money_rows(db, uid, min(lo, now - 90 * DAY), min(hi, now + 1), ('applied',)))
        return MP.insights(recent, annotate(self._money_rows(db, uid, lo, hi, ('applied',))),
                           annotate(self._money_rows(db, uid, plo, phi, ('applied',))), MO.LABELS, MO.fmt)

    def _money_goal_insert(self, subj, data, now):
        from . import money_planning as MP
        today = local(now, self._tz(subj)).date()
        goal = MP.validate_goal(data, today)
        state = subj.setdefault('state', {})
        goals = list(state.get('financial_goals') or [])
        if len(goals) >= 20:
            raise ValueError('Keep at most 20 financial goals')
        goal.update(id=uuid.uuid4().hex[:16])
        goals.append(goal)
        state['financial_goals'] = goals
        return MP.goal_plan(goal, today)

    def money_advice_prompt(self, actor, question=''):
        """What the person's own agent gets when they ask the adviser: this month's figures, findings, budgets and
        goals (no raw entries), their question, and how to answer."""
        from . import money_planning as MP
        uid = self._identity(actor)
        if not isinstance(question, str) or len(question) > 500:
            raise ValueError('Ask in at most 500 characters')
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            tz = self._tz(subj)
            first = MO.month_of(now, tz)
            rows, s = self._money_month(db, uid, subj, first, now)
            report = MP.report(rows)
            goals = [MP.goal_plan(g, local(now, tz).date()) for g in (subj.get('state', {}).get('financial_goals') or [])]
            findings = self._money_findings(db, uid, subj, first, now)
            _, budgets = self._money_conf(subj)
        lines = ['Act as my accountant and financial adviser. Figures are from my HES money ledger for %s (confirmed entries).' % first.strftime('%B %Y')]
        for cur, row in report['currencies'].items():
            lines.append('%s: income %s, spending %s, to savings %s, left %s, subscriptions %s. By category: %s.' % (
                cur, row['income'], row['spent'], row['savings_transfers'], row['remaining'], row['subscriptions'],
                ', '.join('%s %s' % (MO.LABELS.get(k, k), v) for k, v in row['categories'].items()) or 'none'))
        if budgets:
            lines.append('Monthly budgets: ' + ', '.join('%s %s' % (MO.LABELS.get(k, k), MO.fmt(v)) for k, v in sorted(budgets.items())) + '.')
        lines += ['Finding: ' + f['text'] for f in findings]
        lines += ['Goal "%s": %s %s, saved %s, due %s, needs %s a month.' % (g['title'], g['currency'], g['target'], g['saved'], g['due'], g['monthly']) for g in goals]
        lines.append('My question: ' + (question.strip() or 'How am I doing, and what should I change this month?'))
        lines.append('Answer in plain text, under 300 words: a one-line summary, then up to 5 specific recommendations with amounts. '
                     'If I mention something I want to buy, suggest cheaper options with real prices and where to buy (search the web if you can). '
                     'Say for each goal whether I am on track. Use only these figures; do not log anything.')
        return '\n'.join(lines)

    def money_advice_save(self, user_id, question, reply):
        """Trusted: keep the adviser's latest answers (5) so the Money page can show them again."""
        if not self._allowed(user_id) or not isinstance(reply, str) or not reply.strip():
            return
        with self._tx() as db:
            subj = self._subject(db, user_id)
            if not subj:
                return
            state = subj.setdefault('state', {})
            state['money_advice'] = (list(state.get('money_advice') or []) + [dict(at=self.clock(), question=(question or '')[:500], reply=reply.strip()[:3500])])[-5:]
            self._put_subject(db, user_id, subj)

    def money_goal_add(self, actor, data):
        from . import money_planning as MP
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            plan = self._money_goal_insert(subj, data, now)
            self._put_subject(db, uid, subj)
            return plan

    def money_goal_delete(self, actor, goal_id):
        uid = self._identity(actor)
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            state = subj.setdefault('state', {})
            goals = list(state.get('financial_goals') or [])
            if not any(g.get('id') == goal_id for g in goals):
                raise LookupError('Financial goal not found')
            state['financial_goals'] = [g for g in goals if g.get('id') != goal_id]
            self._put_subject(db, uid, subj)
            return dict(deleted=True)

    def money(self, actor, month=None, q=None, category=None):
        """{summary, entries} for one calendar month (default this one), optionally searched."""
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            tz = self._tz(subj)
            first = MO.month_of(now, tz)
            if month is not None:
                if not isinstance(month, str) or not MONTH.fullmatch(month):
                    raise ValueError('Month must be YYYY-MM')
                first = date(int(month[:4]), int(month[5:]), 1)
            rows, s = self._money_month(db, uid, subj, first, now)
            from . import money_planning as MP
            report = MP.report(rows)
            goals = [MP.goal_plan(g, local(now, tz).date()) for g in (subj.get('state', {}).get('financial_goals') or [])]
            findings = self._money_findings(db, uid, subj, first, now)
            advice = list(reversed(subj.get('state', {}).get('money_advice') or []))[:5]
            if category is not None:
                rows = [e for e in rows if e['category'] == category]
            if q:
                want = q.strip().lower()[:60]
                rows = [e for e in rows if want in ' '.join([e.get('merchant') or '', e.get('note') or ''] + [i['name'] for i in e['items']]).lower()]
            rate, budgets = self._money_conf(subj)
            return dict(summary=s, report=report, goals=goals, insights=findings, advice=advice, entries=[self._public_money(e) for e in rows[:500]], budgets=budgets, usd_rate=rate,
                        categories=[dict(id=c, label=MO.LABELS[c], direction='out') for c in MO.OUT] +
                                   [dict(id=c, label=MO.LABELS[c], direction='in') for c in MO.IN])

    def money_add(self, actor, data, source='manual'):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            if not isinstance(data, dict):
                raise ValueError('Money entry must be an object')
            data = dict(data)
            data['at'] = self._money_at(data.get('at'), subj, now)
            e = self._money_add(db, uid, subj, data, source, now)
            notes = self._sync(db, uid, subj, now)
            for n in notes:
                self._feed(subj, now, n)
            self._put_subject(db, uid, subj)
            return dict(entry=self._public_money(e), ack=self._money_ack(db, uid, subj, e, now))

    def money_update(self, actor, entry_id, patch):
        uid = self._identity(actor)
        if not isinstance(patch, dict) or not patch or set(patch) - {'direction', 'amount', 'currency', 'category', 'merchant',
                                                                     'items', 'method', 'note', 'at', 'status'}:
            raise ValueError('Unsupported money fields')
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            row = db.execute("SELECT data, status FROM money WHERE user_id=? AND id=? AND status!='deleted'", (uid, entry_id)).fetchone()
            if not row:
                raise LookupError('Money entry not found')
            old, status = json.loads(row[0]), row[1]
            if 'status' in patch:
                if patch['status'] != 'applied':
                    raise ValueError('status can only be set to applied (confirm)')
                status = 'applied'
            fields = {k: old.get(k) for k in ('direction', 'amount', 'currency', 'category', 'merchant', 'items', 'method', 'note', 'at')}
            fields.update({k: v for k, v in patch.items() if k != 'status'})
            if 'at' in patch:
                fields['at'] = self._money_at(patch['at'], subj, now)
            if 'direction' in patch and 'category' not in patch:
                fields['category'] = None
            rate = old.get('rate') if old.get('currency') == 'USD' and fields['currency'] == 'USD' else self._money_conf(subj)[0]
            e = MO.entry(dict(fields, confidence=1.0), now=max(now, fields['at'] if engine.finite(fields['at']) else now),
                         rate=rate, source=old.get('source', 'manual'))
            e.update(id=old['id'], created_at=old.get('created_at'), edited_at=now)
            db.execute('UPDATE money SET at=?, status=?, data=? WHERE user_id=? AND id=?', (e['at'], status, json.dumps(e), uid, entry_id))
            e['status'] = status
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return self._public_money(e)

    def money_delete(self, actor, entry_id):
        """Deleted entries keep their hashed ref, so a Gmail alert is never imported twice."""
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            cur = db.execute("UPDATE money SET status='deleted' WHERE user_id=? AND id=? AND status!='deleted'", (uid, entry_id))
            if not cur.rowcount:
                raise LookupError('Money entry not found')
            self._sync_feed(db, uid, subj, now)
            self._put_subject(db, uid, subj)
            return dict(deleted=True)

    def _money_text(self, db, uid, subj, first, now):
        rows, s = self._money_month(db, uid, subj, first, now)
        lines = [HES_MARK + 'MONEY · ' + first.strftime('%B %Y'),
                 'Spent %s · Income %s · Saved %s%s' % (MO.fmt(s['spent']), MO.fmt(s['income']), MO.fmt(s['saved']),
                                                       ' (%d%%)' % round(100 * s['savings_rate']) if s['savings_rate'] is not None else '')]
        if s['by_category']:
            lines.append(' · '.join('%s %s%s' % (r['label'], MO.fmt(r['spent']), ' / %s' % MO.fmt(r['budget']) if r['budget'] else '')
                                    for r in s['by_category'][:6]))
        if s['top_merchants']:
            lines.append('Top: ' + ' · '.join('%s %s' % (m['merchant'], MO.fmt(m['spent'])) for m in s['top_merchants'][:4]))
        if s.get('last_month') and s['last_month']['spent']:
            lines.append('Last month you spent %s.' % MO.fmt(s['last_month']['spent']))
        if s['pending']:
            lines.append('%d to confirm on the HES page (Money).' % s['pending'])
        if not s['count'] and not s['pending']:
            lines.append('Nothing logged yet. Try "spent 1500 on lunch at KFC" or "got paid 60000".')
        return '\n'.join(lines)

    def _money_budget(self, subj, cat, value):
        m = dict(subj['settings'].get('money') or {})
        budgets = dict(m.get('budgets') or {})
        if value:
            budgets[cat] = value
        else:
            budgets.pop(cat, None)
        m['budgets'] = budgets
        subj['settings'] = dict(subj['settings'], money=self._money_settings(m))

    @staticmethod
    def _money_settings(v):
        if not isinstance(v, dict) or set(v) - {'usd_rate', 'budgets'}:
            raise ValueError('Invalid money settings')
        out = {}
        if v.get('usd_rate') is not None:
            if not engine.finite(v['usd_rate']) or isinstance(v['usd_rate'], bool) or not 1 <= v['usd_rate'] <= 1000:
                raise ValueError('USD rate must be 1-1000')
            out['usd_rate'] = v['usd_rate']
        budgets = v.get('budgets') or {}
        if not isinstance(budgets, dict) or set(budgets) - (set(MO.OUT) - {'savings'}):
            raise ValueError('Budgets are per spending category')
        for k, b in budgets.items():
            if not engine.finite(b) or isinstance(b, bool) or not 0 <= b <= 1e8:
                raise ValueError('Invalid budget for %s' % k)
        out['budgets'] = {k: b for k, b in budgets.items() if b}
        return out

    def _money_sync(self, db, uid, subj, now, assessed):
        """Daily Wealth score (from yesterday back) and the Wealth assessment quest."""
        tz = self._tz(subj)
        state = subj.setdefault('state', {})
        today = day_of(now, tz)
        if not self._money_active(db, uid):
            return
        _, budgets = self._money_conf(subj)
        if state.get('wealth_day') != today.isoformat():
            state['wealth_day'] = today.isoformat()
            end = day_start(today, tz)
            week, month = self._money_rows(db, uid, end - 7 * DAY, end, ('applied',)), self._money_rows(db, uid, end - 30 * DAY, end, ('applied',))
            score = MO.wealth_score(week, month, budgets) if week else None
            if score is not None and self._modules(db, uid).get('wealth', {}).get('status') == 'active':
                try:
                    self._log(db, uid, subj, 'wealth', score, None, end - 60, 'sensor', confidence=0.9,
                              dedupe='wealth:' + (today - timedelta(days=1)).isoformat(), now=now)
                except ValueError:
                    pass
        if 'materials.wealth' not in assessed and not db.execute(
                "SELECT 1 FROM missions WHERE user_id=? AND id='a-materials-wealth'", (uid,)).fetchone():
            self._put_mission(db, uid, dict(id='a-materials-wealth', type='assessment', key='materials.wealth', title='Assessment: Wealth',
                                            desc='Log your income · set a monthly budget · track money on 14 days', progress=0, target=3,
                                            unit='steps', status='open', reward=M.reward('assessment'), due=None, window=[now, None],
                                            steps=MO.wealth_steps([], budgets, tz)))

    def _money_progress(self, db, uid, subj, m, now, person_only=False):
        """person_only: count only entries the person made (typed, told the agent, a receipt photo), not imports.
        A no-spend day is an absence, so it never counts as proven."""
        tz = self._tz(subj)
        if person_only and m['key'] == 'no-spend':
            return 0
        if m['key'] == 'materials.wealth':
            # Progress shows the full ledger (imports included), but XP/AP (person_only) counts only entries
            # the person made, so Gmail/statement imports never award phantom XP.
            _, budgets = self._money_conf(subj)
            rows = self._money_rows(db, uid, now - 30 * DAY, now + 1, ('applied',))
            m['steps'] = MO.wealth_steps(rows, budgets, tz)
            if person_only:
                rows = [e for e in rows if e.get('source') in PERSON_MONEY_SOURCES]
                return sum(1 for x in MO.wealth_steps(rows, budgets, tz) if x['done'])
            return sum(1 for x in m['steps'] if x['done'])
        lo, hi = m['window']
        rows = self._money_rows(db, uid, lo, hi, ('applied',))
        if person_only:
            rows = [e for e in rows if e.get('source') in PERSON_MONEY_SOURCES]
        days = {local(e['at'], tz).date() for e in rows}
        if m['key'] == 'money-days':
            return len(days)
        # no-spend: finished days of the window without spending, counted only while money is being tracked
        spent = {local(e['at'], tz).date() for e in MO.spending(rows)}
        start, today = local(lo, tz).date(), local(now, tz).date()
        if not rows:
            return 0
        return sum(1 for i in range(7) if start + timedelta(days=i) < today and start + timedelta(days=i) not in spent)

    def _money_pings(self, db, uid, subj, now):
        out = self._money_week_ping(db, uid, subj, now)
        _, budgets = self._money_conf(subj)
        if not budgets:
            return out
        tz = self._tz(subj)
        first = MO.month_of(now, tz)
        _, s = self._money_month(db, uid, subj, first, now)
        month = first.strftime('%Y-%m')
        for r in s['by_category']:
            if not r['budget'] or r['pct'] is None or r['pct'] < 80:
                continue
            level = 100 if r['pct'] >= 100 else 80
            if db.execute("SELECT 1 FROM notifications WHERE user_id=? AND key=?", (uid, 'budget:%s:%s:100' % (r['category'], month))).fetchone():
                continue
            text = ('%s budget is used up: %s of %s.' if level == 100 else '%s budget: %s of %s (%d%%) with %d days left.') % (
                (r['label'], MO.fmt(r['spent']), MO.fmt(r['budget'])) + (() if level == 100 else (r['pct'], s['days_left'])))
            out.append(('budget', 'budget:%s:%s:%d' % (r['category'], month, level), text))
        return out

    def _money_week_ping(self, db, uid, subj, now):
        """Monday from 08:00: last week's money in one line, through every alert channel. Once a week."""
        from . import money_planning as MP
        tz = self._tz(subj)
        t = local(now, tz)
        if t.weekday() != 0 or t.hour < 8:
            return []
        monday = t.date()
        key = 'money-week:' + monday.isoformat()
        if db.execute('SELECT 1 FROM notifications WHERE user_id=? AND key=?', (uid, key)).fetchone():
            return []
        from datetime import datetime, time as dtime
        lo = datetime.combine(monday - timedelta(days=7), dtime(0, 0), tzinfo=tz).timestamp()
        hi = datetime.combine(monday, dtime(0, 0), tzinfo=tz).timestamp()
        goals = [MP.goal_plan(g, monday) for g in (subj.get('state', {}).get('financial_goals') or [])]
        text = MP.weekly_text(self._money_rows(db, uid, lo, hi, ('applied',)), MO.fmt, MO.LABELS, goals)
        return [('money_week', key, text)] if text else []

    # ---- agent context and status window ----
    def prompt_context(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject(db, uid)
            if not subj or not subj.get('onboarded') or not subj.get('enabled'):
                return ''
            r = self._replay(db, uid, subj, until=now)
            mods = self._modules(db, uid)
            tz = self._tz(subj)
            daily = [m for m in self._mission_rows(db, uid, day=day_of(now, tz).isoformat())]
            pending = db.execute("SELECT COUNT(*) FROM events WHERE user_id=? AND status='pending_confirm'", (uid,)).fetchone()[0]
            money_line = ''
            if self._money_active(db, uid):
                _, ms = self._money_month(db, uid, subj, MO.month_of(now, tz), now)
                over = [r for r in ms['by_category'] if r['pct'] is not None and r['pct'] >= 100]
                near = [r for r in ms['by_category'] if r['pct'] is not None and 80 <= r['pct'] < 100]
                money_line = 'Money %s: spent %s, income %s' % (ms['month'], MO.fmt(ms['spent']), MO.fmt(ms['income']))
                for label, rows in (('over budget', over), ('near budget', near)):
                    if rows:
                        money_line += '; %s: %s' % (label, ', '.join('%s %d%%' % (r['category'], r['pct']) for r in rows[:3]))
        names = self._names(subj)
        s = subj['settings']
        lnow = local(now, tz)
        # Their clock first: HES ops carry "at"/"date" values, so the agent must not guess the time or the day.
        lines = ['Their local time now: %s %s (%s); write "at" and "date" values in this time.' % (
                     lnow.strftime('%A %Y-%m-%d'), lnow.strftime('%H:%M'), getattr(tz, 'key', None) or str(tz)),
                 'HES: %s · Lv %d %s · Rank %s · Power %s · %d coins' % (s.get('name', ''), r['level'], r['class'], r['rank'], r['power'], r['coins'])]
        if s.get('teach_mode'):
            lines.append('Teach mode ON: guide them to do it themselves; do not do graded work for them.')
        if daily:
            lines.append('Today: ' + '; '.join('%s %s/%s%s' % (m['title'], _fmt_q(m.get('progress', 0)), _fmt_q(m['target']), ' done' if m['status'] == 'done' else '') for m in daily))
        weak = sorted((x for x in r['assessed'] if not x.startswith('materials.')), key=lambda x: r['stats'][x])[:2]
        lines.append('Weakest: ' + ', '.join('%s %s' % (names[x], engine.rank(r['stats'][x])) for x in weak))
        lines.append('Trackers: ' + ', '.join('%s(%s%s)' % (mid, m['kind'], ',' + m['unit'] if m['kind'] in ('count', 'duration', 'amount') else '')
                                            for mid, m in mods.items() if m['status'] == 'active'))
        if pending:
            lines.append('%d log(s) waiting for their confirmation.' % pending)
        if money_line:
            lines.append(money_line)
        out = '\n'.join(lines)
        while len(out.encode('utf-8')) > 1500:
            out = out[:-20]
        return out

    def status_text(self, actor):
        p = self.profile(actor)
        lines = [HES_MARK + 'STATUS WINDOW',
                 '%s · %s · %s' % (p['user']['name'], p['user']['title'], p['user']['class']),
                 'Lv %d · XP %d/%d · Rank %s · Power %s' % (p['level'], p['xp'], p['xp_next'], p['rank'], _fmt_q(p['power'])),
                 'AP %d · Coins %d · Quests today %d/%d' % (p['ap'], p['coins'], p['today']['done'], p['today']['total'])]
        idx = engine.stats_index()
        for b in p['branches']:
            stats = [s for s in b['stats'] if s['assessed']]
            if not stats:
                continue
            short = lambda s: idx[s['id']].get('alt_short') if s['name'] == 'Purpose' else idx[s['id']]['short']
            lines.append('%s [%s] ' % (b['name'].upper(), b['rank']) + ' '.join('%s %s%s' % (short(s), _fmt_q(round(s['value'], 1)), s['rank']) for s in stats))
        if p['streaks']:
            lines.append('Streaks: ' + ', '.join('%s %dd' % (s['name'], s['days']) for s in p['streaks'][:4]))
        avail = [a['name'] for a in p['abilities'] if a['available']]
        if avail:
            lines.append('Abilities ready: ' + ', '.join(avail[:3]))
        return '\n'.join(lines)

    # ---- passive sensors ----
    def enabled_users(self):
        with self._tx() as db:
            return [uid for uid, data in db.execute('SELECT user_id, data FROM subjects')
                    if json.loads(data).get('enabled') and json.loads(data).get('onboarded')]

    def _allowed(self, user_id):
        try:
            user = self.resolve_user(user_id)
        except Exception:
            return False
        return bool(user) and user.get('enabled') is True and user.get('role') in ROLES

    def observe(self, user_id, signal):
        """Record a passive signal. Never raises."""
        try:
            self._observe(user_id, signal)
        except Exception:
            log.exception('hes observe failed')

    def _observe(self, user_id, signal):
        if not isinstance(signal, dict) or not isinstance(user_id, str) or not engine.finite(signal.get('at')):
            return
        kind, at = signal.get('kind'), float(signal['at'])
        with self._tx() as db:
            subj = self._subject(db, user_id)
            if not subj or not subj.get('enabled') or not subj.get('onboarded') or not self._allowed(user_id):
                return
            consent = subj.get('consent') or {}
            if kind == 'coverage':
                db.execute('INSERT OR IGNORE INTO coverage VALUES (?,?)', (user_id, bucket(at)))
                return
            ref = self._ref('%s|%s|%s' % (kind, signal.get('ref') or '', at if not signal.get('ref') else ''))
            conv = self._ref(signal['conversation']) if signal.get('conversation') else None
            text = signal.get('text') if isinstance(signal.get('text'), str) else None
            if kind == 'own_message':
                if text and is_agent_text(text):
                    return
                db.execute('INSERT OR IGNORE INTO activity VALUES (?,?,?,?,?,?)',
                           (user_id, ref, at, 'own', conv, 1 if signal.get('self_chat') else 0))
                if text and consent.get('writing') and not parse.command(text):
                    w = writing.analyze(text, subj['settings'].get('dictionary') or ())
                    v = vocabulary.analyze(text)
                    if w:
                        d = day_of(at, self._tz(subj)).isoformat()
                        db.execute('INSERT OR IGNORE INTO writing VALUES (?,?,?,?,?)', (user_id, ref, d, at, json.dumps(dict(w, vocab=v))))
            elif kind == 'contact_message':
                if consent.get('contacts_meta'):
                    db.execute('INSERT OR IGNORE INTO activity VALUES (?,?,?,?,?,?)', (user_id, ref, at, 'contact', conv, 1 if signal.get('self_chat') else 0))
            elif kind == 'agent_request':
                if text and not is_agent_text(text):
                    label, conf = ai_dependency.classify(text)
                    if self._modules(db, user_id).get('ai_dependency', {}).get('status') == 'active' and abs(at - self.clock()) < 7 * DAY:
                        self._log(db, user_id, subj, 'ai_dependency', None, None, at, 'sensor', confidence=conf, option=label,
                                  dedupe='ai:' + ref, now=max(self.clock(), at))

    def alerts(self, actor):
        """Own-account durable notification history; generation is not delivery."""
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            notifications = [dict(key=k, kind=kind, at=at, text=text, delivery='generated')
                             for k, kind, at, text in db.execute(
                                 'SELECT key,kind,at,text FROM notifications WHERE user_id=? AND at>=? ORDER BY at DESC,key DESC LIMIT 50',
                                 (uid, now - 7 * DAY))]
            reminders = [dict(id=cid, at=at, text=json.loads(data)['text']) for cid, at, data in db.execute(
                "SELECT id,at,data FROM checkins WHERE user_id=? AND status='pending' ORDER BY at LIMIT 64", (uid,))]
            alarms = [dict(key=k, kind=kind, text=text, at=at, escalated=bool(esc)) for k, kind, text, at, esc in db.execute(
                'SELECT key,kind,text,created_at,escalated_at FROM alarms WHERE user_id=? AND acked_at IS NULL AND created_at>=? '
                'ORDER BY created_at DESC LIMIT 20', (uid, now - 7 * DAY))]
            return dict(principal_id=uid, notifications=notifications, reminders=reminders, alarms=alarms,
                        channels={c: (subj['settings'].get('alert_channels') or {}).get(c, True) is not False for c in ALERT_CHANNELS},
                        timezone=subj['settings'].get('timezone', 'UTC'),
                        enabled=bool(subj.get('enabled') and subj['settings'].get('pings', True)),
                        quiet_now=self._quiet(subj, now), daily_limit=PING_BUDGET, server_time=now)

    def cancel_reminder(self, actor, reminder_id):
        uid = self._identity(actor)
        if not isinstance(reminder_id, str) or not 1 <= len(reminder_id) <= 128:
            raise ValueError('Invalid reminder id')
        with self._tx() as db:
            self._onboarded(db, uid)
            cur = db.execute("UPDATE checkins SET status='cancelled' WHERE user_id=? AND id=? AND status='pending'", (uid, reminder_id))
            return dict(cancelled=bool(cur.rowcount))

    def ack_alarm(self, actor, key):
        uid = self._identity(actor)
        if not isinstance(key, str) or not 1 <= len(key) <= 128:
            raise ValueError('Invalid alarm key')
        with self._tx() as db:
            self._onboarded(db, uid)
            cur = db.execute('UPDATE alarms SET acked_at=? WHERE user_id=? AND key=? AND acked_at IS NULL', (self.clock(), uid, key))
            return dict(acked=bool(cur.rowcount))

    def ack_latest_alarm(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            row = db.execute('SELECT key FROM alarms WHERE user_id=? AND acked_at IS NULL ORDER BY created_at DESC LIMIT 1', (uid,)).fetchone()
        return self.ack_alarm(actor, row[0]) if row else dict(acked=False)

    def escalations(self, user_id, now):
        """Unacknowledged alarms due for the Gmail step. Quiet hours hold them; call mark_escalated only after the send succeeds."""
        if not self._allowed(user_id):
            return []
        with self._tx() as db:
            subj = self._subject(db, user_id)
            if not subj or not subj.get('enabled') or not subj.get('onboarded') or self._quiet(subj, now):
                return []
            return [dict(key=k, kind=kind, text=text, at=at) for k, kind, text, at in db.execute(
                'SELECT key,kind,text,created_at FROM alarms WHERE user_id=? AND acked_at IS NULL AND escalated_at IS NULL '
                'AND created_at<=? ORDER BY created_at LIMIT 5', (user_id, now - ESCALATE_AFTER))]

    def alarm_email(self, user_id):
        """Trusted: the address this person chose for unacknowledged alarms, or ''."""
        if not self._allowed(user_id):
            return ''
        with self._tx() as db:
            subj = self._subject(db, user_id)
            return str(((subj or {}).get('settings') or {}).get('alarm_email') or '')

    def save_push_subscription(self, actor, sub):
        uid = self._identity(actor)
        endpoint, keys = sub.get('endpoint'), sub.get('keys') or {}
        if not isinstance(endpoint, str) or not endpoint.startswith('https://') or len(endpoint) > 1024:
            raise ValueError('Invalid push endpoint')
        p256dh, auth = keys.get('p256dh'), keys.get('auth')
        if not isinstance(p256dh, str) or not isinstance(auth, str) or len(p256dh) > 200 or len(auth) > 64:
            raise ValueError('Invalid push keys')
        with self._tx() as db:
            self._onboarded(db, uid)
            db.execute('INSERT OR REPLACE INTO push_subscriptions VALUES (?,?,?,?,?)', (uid, endpoint, p256dh, auth, self.clock()))
        return dict(subscribed=True)

    def alert_channels(self, user_id):
        """{popup, whatsapp, email}: all on unless the person switched one off."""
        if not self._allowed(user_id):
            return {c: False for c in ALERT_CHANNELS}
        with self._tx() as db:
            subj = self._subject(db, user_id)
        chosen = ((subj or {}).get('settings') or {}).get('alert_channels') or {}
        return {c: chosen.get(c, True) is not False for c in ALERT_CHANNELS}

    def push_subscriptions(self, user_id):
        with self._tx() as db:
            return [dict(endpoint=e, p256dh=p, auth=a) for e, p, a in db.execute(
                'SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?', (user_id,))]

    def drop_push_subscription(self, user_id, endpoint):
        with self._tx() as db:
            db.execute('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?', (user_id, endpoint))

    def mark_escalated(self, user_id, key, now):
        with self._tx() as db:
            cur = db.execute('UPDATE alarms SET escalated_at=? WHERE user_id=? AND key=? AND acked_at IS NULL AND escalated_at IS NULL',
                             (now, user_id, key))
            return bool(cur.rowcount)

    # ---- tick ----
    def tick(self, user_id, now):
        try:
            return self._tick(user_id, float(now))
        except Exception:
            log.exception('hes tick failed')
            return []

    def _tick(self, user_id, now):
        if not self._allowed(user_id):
            return []
        with self._tx() as db:
            subj = self._subject(db, user_id)
            if not subj or not subj.get('enabled') or not subj.get('onboarded'):
                return []
            tz = self._tz(subj)
            lnow = local(now, tz)
            state = subj.setdefault('state', {})
            hour_key = lnow.strftime('%Y-%m-%dT%H')
            notes = []
            if state.get('last_hour') != hour_key:
                self._rollups(db, user_id, subj, now)
                if lnow.hour >= sleep_sensor.FINAL_HOUR:
                    self._sleep_final(db, user_id, subj, now)
                today = day_of(now, tz)
                # Settle yesterday's quests first so the detectors judge a finished week.
                notes.extend(self._sync(db, user_id, subj, now))
                if state.get('adapt_day') != today.isoformat():
                    notes.extend(self._adapt(db, user_id, subj, now))
                    state['adapt_day'] = today.isoformat()
                db.execute('DELETE FROM coverage WHERE user_id=? AND bucket<?', (user_id, bucket(now - 30 * DAY)))
                db.execute('DELETE FROM activity WHERE user_id=? AND at<?', (user_id, now - 60 * DAY))
                db.execute('DELETE FROM writing WHERE user_id=? AND at<?', (user_id, now - 60 * DAY))
                state['last_hour'] = hour_key
            woke = self._wake_check(db, user_id, subj, now)
            if woke:
                notes.extend(self._sync(db, user_id, subj, now))
            seq = db.execute('SELECT COALESCE(MAX(seq),0) FROM events WHERE user_id=?', (user_id,)).fetchone()[0]
            # A pending ping is re-checked every tick: an undo changes no seq but can take the level back.
            if state.get('last_seq') != seq or state.get('levelup_pending'):
                r = self._replay(db, user_id, subj, until=now)
                notified = state.setdefault('notified', {})
                if r['level'] > notified.get('level', 1):
                    state['levelup_pending'] = 'Level up! You are now Lv %d. AP to spend: %d.' % (r['level'], r['ap'])
                elif engine.RANKS.index(r['rank']) > engine.RANKS.index(notified.get('rank', 'E')):
                    state['levelup_pending'] = 'Rank up! Overall rank is now %s.' % r['rank']
                else:
                    state.pop('levelup_pending', None)
                state['last_seq'] = seq
            levelup = state.get('levelup_pending')
            for n in notes:
                self._feed(subj, now, n)
            pings = self._pings(db, user_id, subj, now, levelup)
            self._put_subject(db, user_id, subj)
            return pings

    def _rollups(self, db, uid, subj, now):
        tz = self._tz(subj)
        mods = self._modules(db, uid)
        today = day_of(now, tz)
        consent = subj.get('consent') or {}
        for back in range(1, 4):
            d = today - timedelta(days=back)
            if day_start(d, tz) < subj['baseline']['start'] - DAY:
                continue
            at = day_start(d + timedelta(days=1), tz) - 60
            if now - at > 7 * DAY - 3600:
                continue
            rows = [json.loads(x[0]) for x in db.execute('SELECT data FROM writing WHERE user_id=? AND day=?', (uid, d.isoformat()))]
            if consent.get('writing') and rows:
                score = writing.rollup(rows)
                if score is not None and mods.get('writing', {}).get('status') == 'active':
                    self._log(db, uid, subj, 'writing', score, None, at, 'sensor', confidence=0.9, dedupe='writing:' + d.isoformat(), now=now,
                              data=dict(messages=len(rows)))
                vs = vocabulary.rollup([r['vocab'] for r in rows if r.get('vocab')])
                if vs is not None and mods.get('vocabulary', {}).get('status') == 'active':
                    self._log(db, uid, subj, 'vocabulary', vs, None, at, 'sensor', confidence=0.9, dedupe='vocabulary:' + d.isoformat(), now=now)
            if consent.get('contacts_meta'):
                lo, hi = day_start(d, tz), day_start(d + timedelta(days=1), tz)
                rows = db.execute('SELECT at, who, conversation FROM activity WHERE user_id=? AND at>=? AND at<? AND self_chat=0', (uid, lo, hi)).fetchall()
                if rows:
                    s = social.daily(rows)
                    db.execute('INSERT OR REPLACE INTO social_daily VALUES (?,?,?)', (uid, d.isoformat(), json.dumps(s)))
                    if mods.get('social', {}).get('status') == 'active' and s['conversations']:
                        self._log(db, uid, subj, 'social', s['score'], None, at, 'sensor', confidence=0.8, dedupe='social:' + d.isoformat(), now=now)

    def _own_times(self, db, uid, lo, hi):
        return [r[0] for r in db.execute("SELECT at FROM activity WHERE user_id=? AND who='own' AND at>=? AND at<=? ORDER BY at", (uid, lo, hi))]

    def _coverage(self, db, uid, lo, hi):
        if not db.execute('SELECT 1 FROM coverage WHERE user_id=? LIMIT 1', (uid,)).fetchone():
            return None
        return {r[0] for r in db.execute('SELECT bucket FROM coverage WHERE user_id=? AND bucket>=? AND bucket<=?', (uid, bucket(lo), bucket(hi)))}

    def _infer(self, db, uid, subj, cal, now):
        tz = self._tz(subj)
        lo, hi = now - 2 * DAY, now
        return sleep_sensor.infer(self._own_times(db, uid, lo, hi), cal, tz, self._coverage(db, uid, lo, hi), now)

    def _wake_check(self, db, uid, subj, now):
        """Detect this morning's wake from the end of the night gap (or first activity). Cheap; once a day."""
        tz = self._tz(subj)
        lnow = local(now, tz)
        if not 3 <= lnow.hour < 14:
            return False
        state = subj['state']
        cal = lnow.date().isoformat()
        if state.get('woke_day') == cal:
            return False
        if db.execute("SELECT 1 FROM events WHERE user_id=? AND module='wake' AND at>=? AND status IN ('applied','pending_confirm')",
                      (uid, day_start(day_of(now, tz), tz))).fetchone():
            state['woke_day'] = cal
            state.setdefault('wake_at', {})[cal] = now
            return False
        r = self._infer(db, uid, subj, lnow.date(), now)
        wake = conf = None
        if r and r.get('wake'):
            wake, conf = r['wake'], r['confidence']
            state['provisional_sleep'] = dict(r)
        elif r is None:
            start = day_start(day_of(now, tz), tz)
            first = [t for t in self._own_times(db, uid, start, now)]
            if first and not self._own_times(db, uid, first[0] - 3 * 3600, first[0] - 1):
                wake, conf = first[0], 0.65
        if wake is None:
            return False
        mods = self._modules(db, uid)
        if mods.get('wake', {}).get('status') == 'active':
            try:
                self._log(db, uid, subj, 'wake', 1, None, min(wake, now), 'sensor', confidence=conf, dedupe='wake:' + cal, now=now)
            except (ValueError, LookupError):
                pass
        state['woke_day'] = cal
        state.setdefault('wake_at', {})[cal] = now
        state['wake_at'] = {k: v for k, v in state['wake_at'].items() if k >= (lnow.date() - timedelta(days=3)).isoformat()}
        return True

    def _sleep_final(self, db, uid, subj, now):
        tz = self._tz(subj)
        cal = local(now, tz).date()
        lo = day_start(day_of(now, tz), tz) - 12 * 3600
        if db.execute("SELECT 1 FROM events WHERE user_id=? AND module='sleep' AND at>=? AND status IN ('applied','pending_confirm','superseded') AND json_extract(data,'$.source')!='sensor'",
                      (uid, lo)).fetchone():
            return
        r = self._infer(db, uid, subj, cal, now)
        if not r or r.get('all_nighter'):
            if r:
                subj['state']['all_nighter'] = cal.isoformat()
            return
        if self._modules(db, uid).get('sleep', {}).get('status') != 'active' or r['hours'] <= 0:
            return
        try:
            e = self._log(db, uid, subj, 'sleep', r['hours'], 'h', r['wake'], 'sensor', confidence=r['confidence'],
                          data=dict(bed=r['bed'], wake=r['wake'], inferred=True), dedupe='sleep:' + cal.isoformat(), now=now)
        except ValueError:
            return
        if e and e['status'] != 'applied':
            self._feed(subj, now, 'Sleep needs confirming: %s h (reply "hes confirm" or "hes sleep 11pm-6am")' % _fmt_q(r['hours']))

    def _adapt(self, db, uid, subj, now):
        tz = self._tz(subj)
        today = day_of(now, tz)
        events = self._events(db, uid, now - 28 * DAY)
        last = {}
        for det, at in db.execute('SELECT detector, MAX(at) FROM adaptations WHERE user_id=? GROUP BY detector', (uid,)):
            last[det] = at
        wd, miss = [], []
        for d, data in db.execute('SELECT day, data FROM writing WHERE user_id=? AND at>=?', (uid, now - 28 * DAY)):
            wd.append((d, json.loads(data)))
        byday = {}
        for d, w in wd:
            byday.setdefault(d, []).append(w)
            if (today - date.fromisoformat(d)).days < 7:
                miss.extend(w.get('misspellings') or [])
        daily_scores = [(date.fromisoformat(d), s) for d, rows in byday.items() for s in [writing.rollup(rows)] if s is not None]
        hist = {}
        # The difficulty detectors judge the last 7 days only, never an older run of dailies.
        for data, st in db.execute("SELECT data, status FROM missions WHERE user_id=? AND type='daily' AND day>=? AND day<? ORDER BY day",
                                   (uid, (today - timedelta(days=7)).isoformat(), today.isoformat())):
            m = json.loads(data)
            if m.get('key') in subj.get('overload', {}) and st in ('done', 'failed'):
                hist.setdefault(m['key'], []).append(dict(status=st, progress=m.get('progress', 0), target=m['target']))
        ctx = dict(now=now, today=today, events=events, modules=self._modules(db, uid), settings=subj['settings'],
                   writing_daily=daily_scores, misspellings=miss, daily_history=hist, bed=M.bed_target(today, subj['settings']))
        notes = []
        for name, res in adaptive.run(ctx, last):
            prev = db.execute('SELECT seq, data FROM adaptations WHERE user_id=? AND detector=? AND outcome IS NULL ORDER BY seq DESC LIMIT 1', (uid, name)).fetchone()
            if prev:
                db.execute('UPDATE adaptations SET outcome=? WHERE seq=?', (json.dumps(dict(metric_after=res['metric'], at=now)), prev[0]))
            out = self._apply(db, uid, subj, res['ops'], 'system', now)
            db.execute('INSERT INTO adaptations (user_id, detector, at, data) VALUES (?,?,?,?)',
                       (uid, name, now, json.dumps(dict(metric=res['metric'], ops=res['ops'], applied=len(out['applied']), rejected=out['rejected']))))
            notes.append(res['text'])
            if name in ('skipping_classes', 'sleep_debt', 'abstain_relapse', 'ai_dependency_high'):
                subj['state'].setdefault('adaptive_pings', []).append(dict(at=now, text=res['text'], key='%s:%s' % (name, today.isoformat())))
        subj['state']['adaptive_pings'] = (subj['state'].get('adaptive_pings') or [])[-5:]
        return notes

    # ---- pings ----
    def _quiet(self, subj, now):
        s = subj['settings']
        try:
            qs, qe = engine.minutes(s.get('quiet_start', '23:30')), engine.minutes(s.get('quiet_end', '05:00'))
        except ValueError:
            return False
        lnow = local(now, self._tz(subj))
        cur = lnow.hour * 60 + lnow.minute
        return (qs <= cur < qe) if qs < qe else (cur >= qs or cur < qe)

    def _pings(self, db, uid, subj, now, levelup):
        s = subj['settings']
        if not s.get('pings', True):
            return []
        tz = self._tz(subj)
        today = day_of(now, tz)
        lnow = local(now, tz)
        state = subj['state']
        sent = {r[0]: r[1] for r in db.execute('SELECT key, kind FROM notifications WHERE user_id=? AND day=?', (uid, today.isoformat()))}
        quiet = self._quiet(subj, now)
        bed_at = stamp(today, M.bed_target(today + timedelta(days=1), s), tz)
        cands = []
        mkey = 'morning:' + today.isoformat()
        woke = (state.get('wake_at') or {}).get(lnow.date().isoformat())
        morning_due = lnow.hour < 12 and lnow.hour >= engine.DAY_HOUR and (woke is not None or lnow.hour >= 7)
        if morning_due and mkey not in sent:
            cands.append(('morning', mkey, self._morning_text(db, uid, subj, now)))
        if levelup:
            last = db.execute("SELECT MAX(at) FROM notifications WHERE user_id=? AND kind='levelup'", (uid,)).fetchone()[0] or 0
            if now - last >= 3600:
                r = self._replay(db, uid, subj, until=now)
                cands.append(('levelup', 'levelup:%d:%s' % (r['level'], r['rank']), levelup))
        if s.get('student') and s.get('preclass_checkins', True):
            for at, c in timetable.due(now, s.get('classes') or [], tz):
                cands.append(('class', 'class:%s:%s:%s' % (local(at, tz).date().isoformat(), c['start'], slug(c['title'])),
                              '%s starts at %s. Reply "in class" when you are there.' % (c['title'], c['start'])))
        for cid, at, data in db.execute("SELECT id, at, data FROM checkins WHERE user_id=? AND status='pending' AND at<=?", (uid, now)).fetchall():
            if now - at > 2 * 3600:
                db.execute("UPDATE checkins SET status='expired' WHERE user_id=? AND id=?", (uid, cid))
                continue
            cands.append(('checkin', 'checkin:' + cid, json.loads(data)['text']))
        for p in self._mission_rows(db, uid, status='open'):
            if p.get('type') != 'plan' or not p.get('window'):
                continue
            start, end = p['window']
            if start - 600 <= now < end:
                cands.append(('activity', 'activity:' + p['id'], '%s starts at %s (ends %s).' % (
                    p['title'], local(start, tz).strftime('%H:%M'), local(end, tz).strftime('%H:%M'))))
            if end - 600 <= now:
                cands.append(('quest_due', 'quest_due:' + p['id'], '%s is due at %s.' % (p['title'], local(end, tz).strftime('%H:%M'))))
        cands.extend(self._money_pings(db, uid, subj, now))
        for a in state.get('adaptive_pings') or ():
            if now - a['at'] < 12 * 3600:
                cands.append(('adaptive', 'adaptive:' + a['key'], a['text']))
        nkey = 'nightly:' + today.isoformat()
        if bed_at - 1800 <= now < bed_at + 1800 and nkey not in sent:
            cands.append(('nightly', nkey, self._nightly_text(db, uid, subj, now)))
        lkey = 'late:' + today.isoformat()
        if now > bed_at + 1800 and now < day_start(today + timedelta(days=1), tz) and lkey not in sent:
            recent = db.execute("SELECT 1 FROM activity WHERE user_id=? AND who='own' AND at>=?", (uid, now - 600)).fetchone()
            if recent:
                cands.append(('late', lkey, 'It is past your %s bedtime. Phone down: tomorrow\'s quest starts at %s.' % (
                    local(bed_at, tz).strftime('%H:%M'), M.wake_target(today + timedelta(days=1), s))))
        if quiet:
            return []
        out = []
        count = len(sent)
        for kind, key, text in cands:
            if key in sent or any(o['key'] == key for o in out):
                continue
            reserve = (0 if mkey in sent or kind == 'morning' or lnow.hour >= 12 else 1) + (0 if nkey in sent or kind == 'nightly' or now >= bed_at + 1800 else 1)
            if kind not in ('morning', 'nightly') and count + reserve >= PING_BUDGET:
                continue
            if count >= PING_BUDGET:
                break
            text = HES_MARK + text if not text.startswith(HES_MARK) else text
            cur = db.execute('INSERT OR IGNORE INTO notifications VALUES (?,?,?,?,?,?)', (uid, key, kind, now, today.isoformat(), text))
            if cur.rowcount:
                out.append(dict(kind=kind, key=key, text=text, alarm=kind in ALARM_KINDS))
                count += 1
                if kind in ALARM_KINDS:
                    db.execute('INSERT OR IGNORE INTO alarms VALUES (?,?,?,?,?,NULL,NULL)',
                               (uid, key, kind, text[len(HES_MARK):], now))
                if kind == 'checkin':
                    db.execute("UPDATE checkins SET status='sent' WHERE user_id=? AND id=?", (uid, key.split(':', 1)[1]))
                if kind == 'levelup':
                    r = self._replay(db, uid, subj, until=now)
                    state.setdefault('notified', {}).update(level=r['level'], rank=r['rank'])
                    state.pop('levelup_pending', None)
        return out

    def _morning_text(self, db, uid, subj, now):
        self._sync_feed(db, uid, subj, now)
        tz = self._tz(subj)
        rows = [m for m in self._mission_rows(db, uid, day=day_of(now, tz).isoformat()) if m['type'] in ('daily', 'penalty')]
        lines = ['Daily Quest: Preparation to Become Strong']
        for m in rows:
            mark = '✓' if m['status'] == 'done' else '·'
            extra = ' (%s)' % m['desc'] if m.get('desc') and m.get('key') != 'wake' else ''
            lines.append('%s %s%s' % (mark, m['title'], extra))
        lines.append('Reply e.g. "did 20 pushups". Unfinished quests fail at 4am.')
        return '\n'.join(lines)

    def _nightly_text(self, db, uid, subj, now):
        tz = self._tz(subj)
        today = day_of(now, tz)
        rows = [m for m in self._mission_rows(db, uid, day=today.isoformat()) if m['type'] in ('daily', 'penalty')]
        r = self._replay(db, uid, subj, until=now)
        prev = r['history'][-2] if len(r['history']) >= 2 else None
        gains = []
        if prev:
            names = self._names(subj)
            for sid, v in r['stats'].items():
                d = v - prev['stats'].get(sid, v)
                if abs(d) >= 0.05 and sid in r['assessed']:
                    gains.append((d, names[sid]))
        gains.sort(reverse=True)
        lines = ['Nightly Report: quests %d/%d · Lv %d (%d/%d XP) · %d coins' % (
            sum(1 for m in rows if m['status'] == 'done'), len(rows), r['level'], r['xp'], r['xp_next'], r['coins'])]
        if gains:
            lines.append('Today: ' + ', '.join('%s %+.1f' % (n, d) for d, n in gains[:4]))
        open_q = [m['title'] for m in rows if m['status'] == 'open' and m.get('key') != 'wake']
        if open_q:
            lines.append('Still open: ' + '; '.join(open_q[:3]))
        asks = []
        mods = self._modules(db, uid)
        for mid, m in mods.items():
            if m['status'] == 'active' and m.get('checkins'):
                asks.append(m['checkins'][0]['text'])
        if asks:
            lines.append('Check-in: ' + ' '.join(asks[:2]))
        bed = M.bed_target(today + timedelta(days=1), subj['settings'])
        lines.append('Lights out by %s.' % bed)
        return '\n'.join(lines)

    # =========================================================================
    # HES V2: Dynamic Class, Living Journal, Auto-Evolution, Telemetry & Popups
    # =========================================================================

    def _subject_or_default(self, db, uid):
        subj = self._subject(db, uid)
        if subj is not None:
            return subj
        return dict(settings=dict(timezone='UTC'), feed=[], overload={}, dynamic_class=None, class_history=[], hes_layout={})

    # ---- Dynamic real-life Class (agent-owned) ----
    def _set_class(self, subj, name, reason, *, by='agent', now=None):
        now = float(now if now is not None else self.clock())
        clean_name = str(name or '').strip()[:40]
        if not clean_name:
            raise ValueError('Class name is required')
        clean_reason = str(reason or '').strip()[:240]
        prev = (subj.get('dynamic_class') or {}).get('name') or 'Unproven'
        entry = dict(name=clean_name, reason=clean_reason, by=str(by or 'agent')[:32], at=now, previous=prev)
        subj['dynamic_class'] = dict(name=clean_name, reason=clean_reason, by=entry['by'], at=now)
        hist = list(subj.get('class_history') or [])
        hist.append(entry)
        subj['class_history'] = hist[-30:]
        return entry

    def set_class(self, actor, name, reason='', *, by='agent'):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            res = self._set_class(subj, name, reason, by=by, now=now)
            self._feed(subj, now, 'Class changed: %s → %s%s' % (res['previous'], res['name'], (' — ' + res['reason']) if res['reason'] else ''))
            self._put_subject(db, uid, subj)
            return res

    # ---- Living Journal ----
    def _add_journal(self, db, uid, subj, raw_text, *, source='web', now=None, at=None,
                     summary=None, mood=None, energy=None, tags=None, domains=None,
                     triggers=None, people=None, lessons=None, adapted_ops=None, auto_evolve=True):
        now = float(now if now is not None else self.clock())
        ts = float(at) if isinstance(at, (int, float)) and not isinstance(at, bool) else now
        parsed = JRN.analyze_entry(
            raw_text, summary=summary, mood=mood, energy=energy,
            tags=tags, domains=domains, triggers=triggers, people=people,
            lessons=lessons, adapted_ops=adapted_ops,
        )
        jid = 'j-' + uuid.uuid4().hex[:14]
        record = dict(id=jid, at=ts, source=str(source or 'web')[:32], **parsed)
        db.execute('INSERT INTO hes_journal VALUES (?,?,?,?,?)',
                   (uid if False else jid, uid, ts, record['source'], json.dumps(record)))
        evolved = []
        if auto_evolve and parsed.get('domains'):
            # If a domain is already active or has enough evidence across recent journal/telemetry, evolve it!
            tz = self._tz(subj)
            existing = {r[0] for r in db.execute('SELECT domain FROM hes_evolutions WHERE user_id=?', (uid,))}
            recent_j = self._journal_rows(db, uid, days=30, now=now, limit=60)
            tel_summ = self._telemetry_summary(db, uid, days=14, now=now, tz=tz)
            evs = self._events(db, uid) if subj.get('onboarded') else []
            for cand in EV.detect_domains(recent_j, tel_summ, evs, existing):
                dom = cand['domain']
                if dom in parsed['domains'] and (dom in existing or cand['score'] >= 2):
                    ev = self._evolve_domain(db, uid, subj, dom, now=now,
                                             reason='; '.join(cand['reasons'][:2]),
                                             evidence_count=cand['score'])
                    evolved.append(ev)
        return record, evolved

    def _journal_rows(self, db, uid, *, days=30, q=None, tag=None, limit=60, now=None):
        now = float(now if now is not None else self.clock())
        cutoff = now - max(1, min(3660, int(days))) * DAY
        rows = db.execute(
            'SELECT data FROM hes_journal WHERE user_id=? AND at>=? ORDER BY at DESC LIMIT ?',
            (uid, cutoff, max(1, min(200, int(limit)))),
        ).fetchall()
        out = []
        ql = str(q or '').strip().lower()
        tl = str(tag or '').strip().lower()
        for (raw,) in rows:
            item = json.loads(raw)
            if tl and tl not in (item.get('tags') or []) and tl not in (item.get('domains') or []):
                continue
            if ql and ql not in (item.get('raw_text') or '').lower() and ql not in (item.get('summary') or '').lower():
                continue
            out.append(item)
        return out

    def add_journal(self, actor, text, *, source='web', at=None, summary=None, mood=None, energy=None,
                    tags=None, domains=None, triggers=None, people=None, lessons=None, auto_evolve=True):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            entry, evolved = self._add_journal(
                db, uid, subj, text, source=source, now=now, at=at,
                summary=summary, mood=mood, energy=energy, tags=tags, domains=domains,
                triggers=triggers, people=people, lessons=lessons, auto_evolve=auto_evolve,
            )
            if subj.get('onboarded'):
                self._feed(subj, now, 'Journal: ' + entry['summary'][:80])
                self._put_subject(db, uid, subj)
            return dict(entry=entry, evolved=evolved)

    def list_journal(self, actor, *, days=30, q=None, tag=None, limit=60):
        uid = self._identity(actor)
        with self._tx() as db:
            return self._journal_rows(db, uid, days=days, q=q, tag=tag, limit=limit, now=self.clock())

    # ---- Auto-Evolution & Self-Structuring Engine ----
    def _domain_records(self, db, uid, domain, limit=40, tz=None):
        rows = db.execute(
            'SELECT id, at, kind, data FROM hes_domain_records WHERE user_id=? AND domain=? ORDER BY at DESC LIMIT ?',
            (uid, domain, max(1, min(200, int(limit)))),
        ).fetchall()
        out = []
        for rid, at, kind, raw in rows:
            day_str = day_of(at, tz).isoformat() if tz else date.fromtimestamp(at).isoformat()
            out.append(dict(id=rid, domain=domain, at=at, day=day_str, kind=kind, data=json.loads(raw)))
        return out

    def _evolve_domain(self, db, uid, subj, domain, *, now=None, title=None, goal=None, category=None,
                       schedule=None, recommendations=None, tracker=None, skill_instructions=None,
                       reason='Auto-discovered by HES', evidence_count=None):
        now = float(now if now is not None else self.clock())
        tz = self._tz(subj)
        today = day_of(now, tz)
        dom = slug(domain, '_')
        if not dom:
            raise ValueError('Invalid domain')
        prev_row = db.execute('SELECT data FROM hes_evolutions WHERE user_id=? AND domain=?', (uid, dom)).fetchone()
        prev = json.loads(prev_row[0]) if prev_row else {}
        bp = EV.synthesize_blueprint(
            dom,
            title=title or prev.get('title'),
            goal=goal or prev.get('goal'),
            category=category or prev.get('category'),
            schedule=schedule if schedule is not None else prev.get('schedule'),
            recommendations=recommendations if recommendations is not None else prev.get('custom_recommendations'),
            tracker=tracker if tracker is not None else prev.get('tracker'),
            skill_instructions=skill_instructions or prev.get('skill_guidance'),
        )
        # 1. Create or link HES tracker module if onboarded and tracker defined
        tracker_id = None
        if bp.get('tracker') and subj.get('onboarded'):
            tdef = dict(bp['tracker'])
            tracker_id = tdef.get('id') or ('auto_' + dom)
            mods = self._modules(db, uid)
            if tracker_id not in mods:
                try:
                    assessed = set((subj.get('baseline') or {}).get('assessed') or ())
                    # Keep only feeds targeting assessed stats so validation never fails
                    tdef['feeds'] = [f for f in (tdef.get('feeds') or []) if f.get('stat') in assessed]
                    validated = validate_module(tdef, source='system', assessed=assessed)
                    db.execute('INSERT OR IGNORE INTO modules VALUES (?,?,?,?)',
                               (uid, validated['id'], validated['status'], json.dumps(validated)))
                    tracker_id = validated['id']
                except ValueError:
                    tracker_id = None
        # 2. Compute progressive next recommendation from structured domain records
        records = self._domain_records(db, uid, dom, limit=40, tz=tz)
        next_rec = EV.recommend_next(dom, bp, records, today)
        # 3. Synthesize and write real Hermes SKILL.md
        skill_md = EV.build_skill_markdown(bp, records, next_rec)
        skill_path = ''
        try:
            skill_path = EV.write_hermes_skill(dom, skill_md, skills_root=self.skills_root)
        except OSError as exc:
            log.warning('Could not write Hermes skill for %s: %s', dom, exc)
        # 4. Schedule upcoming calendar blocks in HES Calendar
        planned_ids = []
        if subj.get('onboarded'):
            for pop in EV.upcoming_calendar_ops(bp, today, horizon_days=7):
                p = M.plan(pop, tz)
                mods = self._modules(db, uid)
                if p.get('module') and p['module'] not in mods:
                    p['module'] = None
                if not db.execute('SELECT 1 FROM missions WHERE user_id=? AND id=?', (uid, p['id'])).fetchone():
                    self._put_mission(db, uid, p)
                planned_ids.append(p['id'])

        ev_count = int(evidence_count) if evidence_count is not None else int(prev.get('evidence_count') or 0) + 1
        evo = dict(
            domain=dom,
            title=bp['title'],
            category=bp.get('category', 'custom'),
            goal=bp['goal'],
            tracker_id=tracker_id or prev.get('tracker_id'),
            tracker=bp.get('tracker'),
            schedule=bp.get('schedule') or [],
            record_schema=bp.get('record_schema') or [],
            dashboard_widgets=bp.get('dashboard_widgets') or [],
            skill_guidance=bp.get('skill_guidance') or '',
            custom_recommendations=bp.get('custom_recommendations') or [],
            skill_path=skill_path,
            skill_name='hes-' + dom,
            next_recommendation=next_rec,
            planned_mission_ids=planned_ids,
            records_count=len(records),
            evidence_count=ev_count,
            priority_weight=float(prev.get('priority_weight') or 1.0),
            reason=str(reason or prev.get('reason') or '')[:240],
            created_at=prev.get('created_at') or now,
            updated_at=now,
        )
        db.execute('INSERT OR REPLACE INTO hes_evolutions VALUES (?,?,?,?)', (uid, dom, now, json.dumps(evo)))
        return evo

    def _list_evolutions(self, db, uid, tz, now):
        rows = db.execute('SELECT domain, data FROM hes_evolutions WHERE user_id=? ORDER BY updated_at DESC', (uid,)).fetchall()
        today = day_of(now, tz)
        out = []
        for dom, raw in rows:
            evo = json.loads(raw)
            recs = self._domain_records(db, uid, dom, limit=25, tz=tz)
            evo['records_count'] = len(recs)
            evo['next_recommendation'] = EV.recommend_next(dom, evo, recs, today)
            out.append(evo)
        return out

    def _add_domain_record(self, db, uid, subj, domain, kind, data, *, now=None, at=None):
        now = float(now if now is not None else self.clock())
        ts = float(at) if isinstance(at, (int, float)) and not isinstance(at, bool) else now
        dom = slug(domain, '_')
        if not dom:
            raise ValueError('Invalid domain')
        if not isinstance(data, dict):
            raise ValueError('Record data must be an object')
        clean_kind = str(kind or 'session').strip()[:32]
        rid = 'dr-' + uuid.uuid4().hex[:14]
        db.execute('INSERT INTO hes_domain_records VALUES (?,?,?,?,?,?)',
                   (rid, uid, dom, ts, clean_kind, json.dumps(data)))
        # Ensure domain is evolved and refresh Hermes skill + progressive recommendations
        evo = self._evolve_domain(db, uid, subj, dom, now=now, reason=f'Updated with {clean_kind} record')
        # Also log duration to linked HES tracker module if present
        dur = data.get('duration_min') or data.get('minutes')
        if subj.get('onboarded') and evo.get('tracker_id') and isinstance(dur, (int, float)) and dur > 0:
            try:
                self._log(db, uid, subj, evo['tracker_id'], float(dur), 'min', ts, 'agent',
                          confidence=0.95, note=str(data.get('split') or data.get('notes') or clean_kind)[:120], now=now)
            except (ValueError, LookupError):
                pass
        tz = self._tz(subj)
        rec = dict(id=rid, domain=dom, at=ts, day=day_of(ts, tz).isoformat(), kind=clean_kind, data=data)
        return rec, evo

    def evolve_domain(self, actor, domain, *, title=None, goal=None, category=None, schedule=None,
                      recommendations=None, tracker=None, skill_instructions=None, reason='Manual/Agent evolution'):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            evo = self._evolve_domain(
                db, uid, subj, domain, now=now, title=title, goal=goal, category=category,
                schedule=schedule, recommendations=recommendations, tracker=tracker,
                skill_instructions=skill_instructions, reason=reason,
            )
            if subj.get('onboarded'):
                self._feed(subj, now, 'HES evolved %s (skill + tracker + calendar)' % evo['title'])
                self._put_subject(db, uid, subj)
            return evo

    def run_auto_evolution(self, actor, *, domain=None):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            if domain:
                evo = self._evolve_domain(db, uid, subj, domain, now=now, reason='Explicit auto-evolution run')
                if subj.get('onboarded'):
                    self._put_subject(db, uid, subj)
                return dict(evolved=[evo], candidates=[dict(domain=evo['domain'], score=evo['evidence_count'], already_evolved=True, reasons=[evo['reason']])])
            existing = {r[0] for r in db.execute('SELECT domain FROM hes_evolutions WHERE user_id=?', (uid,))}
            jrows = self._journal_rows(db, uid, days=60, now=now, limit=120)
            tel_summ = self._telemetry_summary(db, uid, days=30, now=now, tz=tz)
            evs = self._events(db, uid) if subj.get('onboarded') else []
            cands = EV.detect_domains(jrows, tel_summ, evs, existing)
            evolved = []
            for c in cands:
                evo = self._evolve_domain(db, uid, subj, c['domain'], now=now,
                                          reason='; '.join(c['reasons'][:3]) or 'Auto-detected by HES',
                                          evidence_count=c['score'])
                evolved.append(evo)
            if subj.get('onboarded') and evolved:
                self._put_subject(db, uid, subj)
            return dict(evolved=evolved, candidates=cands)

    def get_evolution(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            evos = self._list_evolutions(db, uid, tz, now)
            tel_summ = self._telemetry_summary(db, uid, days=14, now=now, tz=tz)
            jrows = self._journal_rows(db, uid, days=30, now=now, limit=60)
            evs = self._events(db, uid) if subj.get('onboarded') else []
            cands = EV.detect_domains(jrows, tel_summ, evs, {e['domain'] for e in evos})
            layout = EV.compute_layout(evos, tel_summ, subj.get('hes_layout'))
            backlog_items = [json.loads(r[0]) for r in db.execute('SELECT data FROM backlog WHERE user_id=?', (uid,))]
            return dict(domains=evos, candidates=cands, layout=layout, backlog=backlog_items)

    def get_domain_detail(self, actor, domain):
        uid = self._identity(actor)
        dom = slug(domain, '_')
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            row = db.execute('SELECT data FROM hes_evolutions WHERE user_id=? AND domain=?', (uid, dom)).fetchone()
            if not row:
                raise LookupError('Domain %s is not evolved yet' % dom)
            evo = json.loads(row[0])
            recs = self._domain_records(db, uid, dom, limit=60, tz=tz)
            evo['records'] = recs
            evo['records_count'] = len(recs)
            evo['next_recommendation'] = EV.recommend_next(dom, evo, recs, day_of(now, tz))
            evo['skill_markdown'] = EV.build_skill_markdown(evo, recs, evo['next_recommendation'])
            return evo

    def add_domain_record(self, actor, domain, kind, data, *, at=None):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            rec, evo = self._add_domain_record(db, uid, subj, domain, kind, data, now=now, at=at)
            if subj.get('onboarded'):
                self._put_subject(db, uid, subj)
            return dict(record=rec, evolution=evo)

    def save_layout(self, actor, prefs):
        uid = self._identity(actor)
        if not isinstance(prefs, dict):
            raise ValueError('Layout preferences must be an object')
        clean = {}
        if 'pinned_domains' in prefs:
            if not isinstance(prefs['pinned_domains'], list) or len(prefs['pinned_domains']) > 20:
                raise ValueError('Invalid pinned_domains')
            clean['pinned_domains'] = [slug(x, '_') for x in prefs['pinned_domains'] if slug(x, '_')]
        if 'hidden_domains' in prefs:
            if not isinstance(prefs['hidden_domains'], list) or len(prefs['hidden_domains']) > 20:
                raise ValueError('Invalid hidden_domains')
            clean['hidden_domains'] = [slug(x, '_') for x in prefs['hidden_domains'] if slug(x, '_')]
        if 'tab_order' in prefs:
            if not isinstance(prefs['tab_order'], list) or len(prefs['tab_order']) > 20:
                raise ValueError('Invalid tab_order')
            clean['tab_order'] = [str(x).strip()[:24] for x in prefs['tab_order'] if str(x).strip()]
        now = self.clock()
        with self._tx() as db:
            subj = self._onboarded(db, uid)
            cur = dict(subj.get('hes_layout') or {})
            cur.update(clean)
            subj['hes_layout'] = cur
            self._put_subject(db, uid, subj)
            tz = self._tz(subj)
            evos = self._list_evolutions(db, uid, tz, now)
            tel_summ = self._telemetry_summary(db, uid, days=7, now=now, tz=tz)
            return EV.compute_layout(evos, tel_summ, cur)

    # ---- Paired Devices (Android Phone + Desktop PC — 100% Local or VPS) ----
    @staticmethod
    def _hash_device_token(token):
        return hashlib.sha256(str(token or '').encode('utf-8')).hexdigest()

    def pair_device(self, actor, name, *, platform='android', meta=None):
        uid = self._identity(actor)
        clean_name = re.sub(r'\s+', ' ', str(name or '')).strip()[:60]
        if not clean_name:
            raise ValueError('Device name is required')
        plat = str(platform or 'android').strip().lower()[:24]
        if plat not in ('android', 'desktop', 'windows', 'macos', 'linux', 'ios', 'web', 'assimilis'):
            raise ValueError('Unsupported device platform')
        now = self.clock()
        did = 'dev-' + uuid.uuid4().hex[:12]
        token = 'hes_' + _secrets.token_urlsafe(32)
        hmac_secret = _secrets.token_hex(32)
        info = dict(meta or {})
        with self._tx() as db:
            count = db.execute('SELECT COUNT(*) FROM hes_devices WHERE user_id=?', (uid,)).fetchone()[0]
            if count >= 25:
                raise CapacityError('Too many paired devices')
            db.execute('INSERT INTO hes_devices VALUES (?,?,?,?,?,?,?,?,?)',
                       (did, uid, clean_name, plat, self._hash_device_token(token), hmac_secret, now, now, json.dumps(info)))
        return dict(
            device=dict(id=did, name=clean_name, platform=plat, created_at=now, last_seen=now, meta=info),
            token=token,
            hmac_secret=hmac_secret,
        )

    def _devices_public(self, db, uid):
        rows = db.execute(
            'SELECT id, name, platform, created_at, last_seen, data FROM hes_devices WHERE user_id=? ORDER BY last_seen DESC',
            (uid,),
        ).fetchall()
        return [dict(id=r[0], name=r[1], platform=r[2], created_at=r[3], last_seen=r[4], meta=json.loads(r[5])) for r in rows]

    def list_devices(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            return self._devices_public(db, uid)

    def revoke_device(self, actor, device_id):
        uid = self._identity(actor)
        with self._tx() as db:
            cur = db.execute('DELETE FROM hes_devices WHERE user_id=? AND id=?', (uid, device_id))
            if not cur.rowcount:
                raise LookupError('Device not found')
        return dict(revoked=True, id=device_id)

    def authenticate_device_token(self, token):
        """Return (actor, device_dict) for a valid `hes_<token>` Bearer token, or (None, None)."""
        if not isinstance(token, str) or not token.startswith('hes_') or len(token) < 20:
            return None, None
        th = self._hash_device_token(token)
        now = self.clock()
        with self._tx() as db:
            row = db.execute(
                'SELECT id, user_id, name, platform, hmac_secret, data FROM hes_devices WHERE token_hash=?',
                (th,),
            ).fetchone()
            if not row:
                return None, None
            user = self.resolve_user(row[1])
            if not user or user.get('enabled') is not True:
                return None, None
            db.execute('UPDATE hes_devices SET last_seen=? WHERE id=?', (now, row[0]))
            return user, dict(id=row[0], user_id=row[1], name=row[2], platform=row[3], hmac_secret=row[4], meta=json.loads(row[5]))

    # ---- Phone & Desktop PC Telemetry (60-day raw prune, forever daily rollups) ----
    def _prune_old_telemetry(self, db, uid, now):
        cutoff = now - TEL.RETENTION_DAYS * DAY
        cur = db.execute('DELETE FROM hes_telemetry WHERE user_id=? AND at<?', (uid, cutoff))
        return cur.rowcount

    def _telemetry_summary(self, db, uid, *, days=7, now=None, tz=None):
        now = float(now if now is not None else self.clock())
        today = day_of(now, tz) if tz else date.fromtimestamp(now)
        start_day = (today - timedelta(days=max(1, int(days)) - 1)).isoformat()
        rows = db.execute(
            'SELECT day, data FROM hes_telemetry_daily WHERE user_id=? AND day>=? ORDER BY day ASC',
            (uid, start_day),
        ).fetchall()
        daily_rows = [(d, json.loads(raw)) for d, raw in rows]
        devices = self._devices_public(db, uid)
        return TEL.summarize_telemetry(daily_rows, devices)

    def ingest_telemetry(self, actor, items, *, device_id='local', platform='android'):
        uid = self._identity(actor)
        if not isinstance(items, list) or len(items) > TEL.MAX_BATCH_ITEMS:
            raise ValueError('items must be a list of at most %d records' % TEL.MAX_BATCH_ITEMS)
        plat = str(platform or 'android').strip().lower()[:24]
        did = str(device_id or 'local').strip()[:48]
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            default_cur = ((subj.get('settings') or {}).get('money') or {}).get('currency') or 'JMD'
            accepted = 0
            scrubbed = 0
            bank_logged = 0
            by_day = {}
            gym_minutes = 0.0
            sleep_hours = 0.0

            for raw in items:
                clean = TEL.sanitize_item(raw, now)
                if clean is None:
                    scrubbed += 1
                    continue
                d_str = day_of(clean['at'], tz).isoformat()
                tid = 'tel-' + uuid.uuid4().hex[:14]
                db.execute('INSERT INTO hes_telemetry VALUES (?,?,?,?,?,?,?,?)',
                           (tid, uid, did, plat, clean['kind'], clean['at'], d_str, json.dumps(clean)))
                by_day.setdefault(d_str, []).append(clean)
                accepted += 1

                # Auto-capture bank transaction notifications into HES Money
                if clean['kind'] == 'notification' and subj.get('onboarded'):
                    tx = TEL.parse_bank_notification(clean, default_currency=default_cur)
                    if tx:
                        try:
                            added = self._money_add(db, uid, subj, tx, 'notification', now, ref=tx['ref'])
                            if added is not None:
                                bank_logged += 1
                        except ValueError:
                            pass
                if clean['kind'] == 'health':
                    if clean.get('workout_minutes'):
                        gym_minutes += float(clean['workout_minutes'])
                    if clean.get('sleep_hours'):
                        sleep_hours = max(sleep_hours, float(clean['sleep_hours']))
                if clean['kind'] == 'place' and 'gym' in str(clean.get('place') or '').lower():
                    gym_minutes += float(clean.get('minutes') or 0)

            for d_str, day_items in by_day.items():
                prev_row = db.execute('SELECT data FROM hes_telemetry_daily WHERE user_id=? AND day=?', (uid, d_str)).fetchone()
                prev = json.loads(prev_row[0]) if prev_row else None
                updated = TEL.update_daily_rollup(prev, day_items, plat, tz)
                if bank_logged:
                    updated['bank_alerts'] = int(updated.get('bank_alerts') or 0) + bank_logged
                db.execute('INSERT OR REPLACE INTO hes_telemetry_daily VALUES (?,?,?)', (uid, d_str, json.dumps(updated)))

            if did != 'local':
                db.execute('UPDATE hes_devices SET last_seen=? WHERE user_id=? AND id=?', (now, uid, did))

            evolved = []
            if gym_minutes >= 20:
                evo = self._evolve_domain(db, uid, subj, 'gym', now=now, reason=f'Telemetry detected {gym_minutes:.0f} min gym/workout activity')
                evolved.append(evo['domain'])
            if sleep_hours > 0 and subj.get('onboarded'):
                try:
                    self._log(db, uid, subj, 'sleep', sleep_hours, 'h', now, 'sensor', confidence=0.9, note='Health telemetry', now=now)
                except (ValueError, LookupError):
                    pass

            pruned = self._prune_old_telemetry(db, uid, now)
            if subj.get('onboarded'):
                self._put_subject(db, uid, subj)
            return dict(accepted=accepted, scrubbed=scrubbed, bank_logged=bank_logged, pruned=pruned, evolved=evolved)

    def get_telemetry(self, actor, *, days=7):
        uid = self._identity(actor)
        if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= 366:
            raise ValueError('days must be 1-366')
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            return self._telemetry_summary(db, uid, days=days, now=now, tz=self._tz(subj))

    # ---- Synced Reflex Rules ----
    def _ensure_default_rules(self, db, uid):
        count = db.execute('SELECT COUNT(*) FROM hes_rules WHERE user_id=?', (uid,)).fetchone()[0]
        if count == 0:
            for r in POP.DEFAULT_RULES:
                db.execute('INSERT OR IGNORE INTO hes_rules VALUES (?,?,?,?)',
                           (r['id'], uid, 1 if r['enabled'] else 0, json.dumps(r)))

    def _upsert_rule(self, db, uid, raw_rule):
        rule = POP.validate_rule(raw_rule)
        db.execute('INSERT OR REPLACE INTO hes_rules VALUES (?,?,?,?)',
                   (rule['id'], uid, 1 if rule['enabled'] else 0, json.dumps(rule)))
        return rule

    def list_rules(self, actor):
        uid = self._identity(actor)
        with self._tx() as db:
            self._ensure_default_rules(db, uid)
            rows = db.execute('SELECT data FROM hes_rules WHERE user_id=? ORDER BY id', (uid,)).fetchall()
            return [json.loads(r[0]) for r in rows]

    def upsert_rule(self, actor, raw_rule):
        uid = self._identity(actor)
        with self._tx() as db:
            self._ensure_default_rules(db, uid)
            return self._upsert_rule(db, uid, raw_rule)

    def delete_rule(self, actor, rule_id):
        uid = self._identity(actor)
        with self._tx() as db:
            cur = db.execute('DELETE FROM hes_rules WHERE user_id=? AND id=?', (uid, rule_id))
            if not cur.rowcount:
                raise LookupError('Rule not found')
        return dict(deleted=True, id=rule_id)

    # ---- Real-Time Triggers & HMAC-Signed Live-Coded Popups ----
    def _sign_for_device(self, db, uid, popup, device_id=None):
        secret = None
        if device_id:
            row = db.execute('SELECT hmac_secret FROM hes_devices WHERE user_id=? AND id=?', (uid, device_id)).fetchone()
            if row:
                secret = row[0]
        if not secret:
            secret = self.secret.decode('utf-8', errors='ignore')
        out = dict(popup)
        out['hmac_sig'] = POP.sign_popup(out, secret)
        return out

    def _create_popup(self, db, uid, subj, raw_payload, *, now=None, device_id=None):
        now = float(now if now is not None else self.clock())
        cur_class = (subj.get('dynamic_class') or {}).get('name') or 'Unproven'
        spec = POP.sanitize_popup_request(raw_payload, now, class_name=cur_class)
        pid = 'pop-' + uuid.uuid4().hex[:14]
        popup = dict(id=pid, created_at=now, status='pending', device_id=device_id, **spec)
        db.execute('INSERT INTO hes_popups VALUES (?,?,?,?,?,?,?)',
                   (pid, uid, device_id, now, popup['expires_at'], 'pending', json.dumps(popup)))
        return self._sign_for_device(db, uid, popup, device_id=device_id)

    def push_popup(self, actor, payload, *, device_id=None):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            pop = self._create_popup(db, uid, subj, payload, now=now, device_id=device_id)
            if subj.get('onboarded'):
                self._feed(subj, now, 'System popup dispatched (%s): %s' % (pop['mode'], pop['title']))
                self._put_subject(db, uid, subj)
            return pop

    def handle_trigger(self, actor, payload, *, device_id=None):
        uid = self._identity(actor)
        if not isinstance(payload, dict):
            raise ValueError('Trigger payload must be an object')
        now = self.clock()
        rule_id = str(payload.get('rule_id') or '').strip()[:48]
        matched = str(payload.get('matched') or payload.get('domain') or payload.get('app') or 'trigger').strip()[:120]
        platform = str(payload.get('platform') or 'android').strip().lower()[:24]
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            self._ensure_default_rules(db, uid)
            rule = None
            if rule_id:
                row = db.execute('SELECT data FROM hes_rules WHERE user_id=? AND id=?', (uid, rule_id)).fetchone()
                if row:
                    rule = json.loads(row[0])
            mode = (rule or {}).get('mode') or str(payload.get('mode') or 'soft')
            lock_sec = int((rule or {}).get('lock_seconds') or payload.get('lock_seconds') or (20 if mode == 'hard' else 0))
            title = (rule or {}).get('name') or f'Intervention: {matched}'
            msg = (rule or {}).get('message') or f'HES caught {matched}. Reset focus immediately.'
            quest_title = (rule or {}).get('quest_title') or 'Emergency Reset: 20 push-ups + 10 min focus'
            pop = self._create_popup(db, uid, subj, dict(
                title=title,
                message=f'{msg} (Detected: {matched})',
                mode=mode,
                force_exit_app=bool((rule or {}).get('force_exit_app', mode == 'hard')),
                lock_seconds=lock_sec,
                quest_title=quest_title,
                target_platform=platform,
                rule_id=rule_id,
            ), now=now, device_id=device_id)
            # Log trigger into telemetry for Self-Mirror correlations
            d_str = day_of(now, self._tz(subj)).isoformat()
            db.execute('INSERT INTO hes_telemetry VALUES (?,?,?,?,?,?,?,?)',
                       ('trg-' + uuid.uuid4().hex[:14], uid, str(device_id or 'local'), platform, 'trigger', now, d_str,
                        json.dumps(dict(rule_id=rule_id, matched=matched, mode=mode, popup_id=pop['id']))))
            if subj.get('onboarded'):
                self._feed(subj, now, f'Reflex triggered ({mode}): {title} [{matched}]')
                self._put_subject(db, uid, subj)
            return dict(triggered=True, popup=pop)

    def list_popups(self, actor, *, device_id=None, status='pending', limit=20):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            # Expire stale pending popups automatically
            db.execute("UPDATE hes_popups SET status='expired' WHERE user_id=? AND status='pending' AND expires_at<?", (uid, now))
            if status == 'all':
                rows = db.execute('SELECT data, status FROM hes_popups WHERE user_id=? ORDER BY created_at DESC LIMIT ?',
                                  (uid, max(1, min(100, int(limit))))).fetchall()
            else:
                rows = db.execute('SELECT data, status FROM hes_popups WHERE user_id=? AND status=? ORDER BY created_at DESC LIMIT ?',
                                  (uid, status, max(1, min(100, int(limit))))).fetchall()
            out = []
            for raw, st in rows:
                p = json.loads(raw)
                p['status'] = st
                if device_id and p.get('device_id') and p['device_id'] != device_id:
                    continue
                out.append(self._sign_for_device(db, uid, p, device_id=device_id))
            return out

    def popup_action(self, actor, popup_id, action, payload=None):
        uid = self._identity(actor)
        act = str(action or '').strip().lower()
        if act not in ('accept_quest', 'complete', 'log_event', 'journal', 'dismiss', 'snooze'):
            raise ValueError('Invalid popup action')
        now = self.clock()
        extra = payload if isinstance(payload, dict) else {}
        with self._tx() as db:
            row = db.execute('SELECT data, status FROM hes_popups WHERE user_id=? AND id=?', (uid, popup_id)).fetchone()
            if not row:
                raise LookupError('Popup not found')
            pop = json.loads(row[0])
            subj = self._subject_or_default(db, uid)
            new_status = 'snoozed' if act == 'snooze' else 'resolved'
            pop['status'] = new_status
            pop['action'] = dict(kind=act, at=now, payload=extra)
            db.execute('UPDATE hes_popups SET status=?, data=? WHERE user_id=? AND id=?',
                       (new_status, json.dumps(pop), uid, popup_id))
            side_effect = {}
            if act == 'accept_quest' and subj.get('onboarded'):
                qtitle = str(extra.get('title') or pop.get('quest_title') or ('Emergency Quest: ' + pop.get('title', 'Reset')))[:80]
                op_res = self._apply_one(db, uid, subj, validate_op(dict(op='propose_mission', type='side', title=qtitle, target=1), 'agent'),
                                         'web', 'user', now, [])
                side_effect['mission'] = op_res.get('mission')
            elif act == 'journal':
                note = str(extra.get('note') or extra.get('text') or ('Popup reflection: ' + pop.get('title', '')))
                entry, _ = self._add_journal(db, uid, subj, note, source='popup', now=now)
                side_effect['journal'] = entry
            elif act == 'log_event' and subj.get('onboarded') and extra.get('module'):
                e = self._log(db, uid, subj, str(extra['module']), extra.get('quantity', 1), extra.get('unit'), now, 'web', now=now)
                side_effect['event'] = self._public_event(e) if e else None
            if subj.get('onboarded'):
                self._put_subject(db, uid, subj)
            return dict(popup_id=popup_id, status=new_status, action=act, **side_effect)

    # ---- Self-Mirror & Alert Health ----
    def mirror(self, actor, *, days=14):
        uid = self._identity(actor)
        if not isinstance(days, int) or isinstance(days, bool) or not 1 <= days <= 366:
            raise ValueError('days must be 1-366')
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            jrows = self._journal_rows(db, uid, days=days, now=now, limit=120)
            tel_summ = self._telemetry_summary(db, uid, days=days, now=now, tz=tz)
            evos = self._list_evolutions(db, uid, tz, now)
            evs = self._events(db, uid) if subj.get('onboarded') else []
            prof = self._profile(db, uid, subj, now) if subj.get('onboarded') else None
            money_summ = None
            if subj.get('onboarded'):
                try:
                    _, money_summ = self._money_month(db, uid, subj, MO.month_of(now, tz), now)
                except Exception:
                    money_summ = None
            return MIR.build_mirror(
                journal_entries=jrows,
                telemetry_summary=tel_summ,
                events=evs,
                money_summary=money_summ,
                profile=prof,
                evolutions=evos,
                days=days,
            )

    def alert_health(self, actor):
        uid = self._identity(actor)
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            devices = self._devices_public(db, uid)
            android = [d for d in devices if d['platform'] == 'android']
            desktop = [d for d in devices if d['platform'] in ('desktop', 'windows', 'macos', 'linux')]
            settings = subj.get('settings') or {}
            channels = settings.get('alert_channels') or list(ALERT_CHANNELS)
            return dict(
                local_first=True,
                channels=dict(
                    android=dict(enabled='popup' in channels, paired=len(android),
                                 online=sum(1 for d in android if now - d['last_seen'] < 900)),
                    desktop=dict(enabled='popup' in channels, paired=len(desktop),
                                 online=sum(1 for d in desktop if now - d['last_seen'] < 900)),
                    whatsapp=dict(enabled='whatsapp' in channels),
                    email=dict(enabled='email' in channels, configured=bool(settings.get('alarm_email') or os.environ.get('ASSIMILIS_HES_ALERT_EMAIL'))),
                ),
                voice=VOI.voice_status(),
                devices=devices,
            )

    # ---- JARVIS Voice (Fish Audio first) & Popup Talk-Back ----
    def voice_status(self, actor):
        self._identity(actor)
        return VOI.voice_status()

    def voice_speak(self, actor, text, *, persona='jarvis', voice_id=''):
        self._identity(actor)
        return VOI.synthesize_jarvis(text, persona=persona, voice_id=voice_id)

    def voice_reply(self, actor, text, *, popup_id='', popup_title='', mode='soft', speak=True, persona='jarvis', voice_id=''):
        uid = self._identity(actor)
        clean_text = str(text or '').strip()
        if not clean_text:
            raise ValueError('Reply text is required')
        now = self.clock()
        with self._tx() as db:
            subj = self._subject_or_default(db, uid)
            tz = self._tz(subj)
            dyn = subj.get('dynamic_class') or {}
            evos = self._list_evolutions(db, uid, tz, now)
            tel_summ = self._telemetry_summary(db, uid, days=3, now=now, tz=tz)
            totals = tel_summ.get('totals') or {}
            ctx = {
                'class': dyn.get('name') or 'Unproven',
                'evolved_domains': [e['domain'] for e in evos[:6]],
                'productive_min': float(totals.get('productive_min') or 0.0),
                'distraction_min': float(totals.get('distraction_min') or 0.0),
            }

        reply_text, ops, model_used = VOI.generate_jarvis_reply(
            clean_text, hes_context=ctx, popup_title=popup_title, popup_mode=mode,
        )

        ops_applied = []
        journal_saved = False
        popup_action_res = None
        if ops:
            try:
                res = self.apply_ops(actor, ops, 'agent')
                ops_applied = res.get('applied') or []
            except Exception:
                ops_applied = []
        else:
            # Try deterministic quick_log for activities/sleep/money
            try:
                ql = self.quick_log(actor, clean_text, 'web')
                if ql.get('parsed'):
                    ops_applied.append(ql)
            except Exception:
                pass

        # Save substantive spoken replies to the Living Journal if not already logged via ops
        already_journaled = any(isinstance(a, dict) and a.get('op') == 'journal' for a in ops_applied)
        if not already_journaled and len(clean_text.split()) >= 3:
            try:
                self.add_journal(actor, clean_text, source='voice')
                journal_saved = True
            except ValueError:
                pass

        # If talking back to an active popup, handle natural snooze/dismiss intents
        if popup_id and not str(popup_id).startswith(('offline-', 'test-', 'local-test-')):
            low = clean_text.lower()
            act_kind = 'snooze' if any(w in low for w in ('snooze', '10 min', '5 min', 'give me')) else (
                'dismiss' if any(w in low for w in ('done', 'closed', 'finished', 'ok', 'got it', 'acknowledged')) else None
            )
            if act_kind:
                try:
                    popup_action_res = self.popup_action(actor, popup_id, act_kind, {'note': clean_text})
                except Exception:
                    pass

        voice_payload = None
        if speak:
            try:
                voice_payload = VOI.synthesize_jarvis(reply_text, persona=persona, voice_id=voice_id)
            except Exception:
                voice_payload = {'ok': True, 'engine': 'device_tts', 'audio_b64': '', 'mime': '', 'text': reply_text}

        return {
            'ok': True,
            'heard': clean_text,
            'reply': reply_text,
            'model': model_used,
            'ops_applied': ops_applied,
            'journal_saved': journal_saved,
            'popup_action': popup_action_res,
            'voice': voice_payload,
        }


