"""The help desk (Chatwoot · assimilated, 2026-11-17) on the hub's own conversations: labels, private notes with
@mentions, saved replies, contact attributes, saved views, business hours with an away message, automation rules and
reports. Our own code: Chatwoot's MIT part was read for its feature list only, and nothing from its enterprise/ folder.

Who may do what:
* The owner (the same scope as the inbox) sets everything up and sees every conversation and the reports.
* Staff see only the conversations of bots they are granted, like the desk: there they can label, note, mention,
  set attributes and read the saved replies. Mentions reach only people who can see the conversation.
* Rules change desk data only (labels, attributes, notes that mention people). They never send, assign, or pause the
  AI. A broken rule never loses the customer's message: it is skipped.
"""
import json
import math
import re
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

DAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')
DAY_NAMES = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
LIMITS = dict(labels=50, canned=60, attributes=30, rules=20, views=20, notes=200, conv_labels=10, mentions=10)
LABEL = re.compile(r'[a-z0-9][a-z0-9 _-]{0,31}')
SHORT = re.compile(r'[a-z0-9][a-z0-9_-]{0,31}')
KEY = re.compile(r'[a-z][a-z0-9_]{0,31}')
CHANNEL = re.compile(r'[a-z][a-z0-9_]{0,23}')
CLOCK = re.compile(r'([01][0-9]|2[0-3]):[0-5][0-9]|24:00')
COLOURS = ('green', 'blue', 'amber', 'red', 'violet', 'grey')
ATTR_TYPES = ('text', 'number', 'date', 'list', 'checkbox')
STATUSES = ('all', 'waiting', 'ai', 'hunt')
REPORT_DAYS = (7, 30, 90)
SENT = ('provider_accepted', 'sent', 'delivered', 'read', 'confirmed_delivered')
PEOPLE = ('human', 'phone')
HOLDING = ('hold',)
TAGS_LIMIT = 5000


def _hhmm(clock):
    hours, minutes = clock.split(':')
    return int(hours) * 60 + int(minutes)


def _median(values):
    values = sorted(values)
    if not values:
        return None
    middle = len(values) // 2
    return int(values[middle] if len(values) % 2 else (values[middle - 1] + values[middle]) / 2)


def _blank_hours():
    return dict(on=False, tz='UTC', days={d: [] for d in DAYS}, away='')


def _blank():
    return dict(labels=[], canned=[], attributes=[], hours=_blank_hours(), rules=[])


class HelpdeskMethods:
    _tx: Any
    _text: Any
    _fields: Any
    _scope: Any
    _identity: Any
    _user_scope: Any
    _dispatch_scope: Any
    _desk_scope: Any
    _team_event: Any
    resolve_user: Any

    @staticmethod
    def _helpdesk_init(db):
        db.execute('CREATE TABLE IF NOT EXISTS hd_settings (scope TEXT PRIMARY KEY, data TEXT NOT NULL)')
        db.execute('''CREATE TABLE IF NOT EXISTS hd_conversations (scope TEXT NOT NULL, account_id TEXT NOT NULL,
            conversation_id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(scope,account_id,conversation_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS hd_notes (id TEXT PRIMARY KEY, scope TEXT NOT NULL, account_id TEXT NOT NULL,
            conversation_id TEXT NOT NULL, data TEXT NOT NULL, at REAL NOT NULL)''')
        db.execute('CREATE INDEX IF NOT EXISTS hd_notes_lane ON hd_notes(scope,account_id,conversation_id)')
        db.execute('''CREATE TABLE IF NOT EXISTS hd_mentions (scope TEXT NOT NULL, user_id TEXT NOT NULL, note_id TEXT NOT NULL,
            at REAL NOT NULL, read_at REAL, PRIMARY KEY(scope,user_id,note_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS hd_views (scope TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT NOT NULL,
            PRIMARY KEY(scope,user_id))''')

    # ---- who is asking ------------------------------------------------------------------------------------------
    def _hd_who(self, actor):
        """(scope, user, owner?): the owner by the inbox's own scope, staff by the desk's."""
        user = self._identity(actor)
        if user.get('role') == 'staff':
            return self._desk_scope(actor), user, False
        return self._scope(actor), user, True

    def _hd_recheck(self, actor, scope, owner):
        # Called inside the transaction: membership is resolved again, as the desk does.
        if owner:
            self._dispatch_scope(actor, scope)
        elif self._desk_scope(actor) != scope:
            raise PermissionError('Scope changed')

    @staticmethod
    def _hd_granted(db, scope, user_id, account_id):
        return db.execute('''SELECT 1 FROM bots b JOIN staff_grants g ON g.scope=b.scope AND g.bot_id=b.id
            WHERE b.scope=? AND b.account_id=? AND g.user_id=?''', (scope, account_id, user_id)).fetchone() is not None

    def _hd_people(self, db, scope, account_id, me):
        """Who can be told about a conversation, never the asker: the owner and the staff granted on it.
        The hub keeps no list of people, so the owner is whoever last changed a staff grant (staff exist only once
        the owner grants them), checked again like everyone else."""
        ids = [r[0] for r in db.execute('''SELECT DISTINCT g.user_id FROM bots b JOIN staff_grants g ON g.scope=b.scope AND g.bot_id=b.id
            WHERE b.scope=? AND b.account_id=? ORDER BY g.user_id''', (scope, account_id))]
        row = db.execute("SELECT actor_id FROM team_audit WHERE scope=? AND event='grant_changed' ORDER BY seq DESC LIMIT 1",
                         (scope,)).fetchone()
        if row:
            ids.insert(0, row[0])
        people = []
        for uid in dict.fromkeys(ids):
            if uid == me:
                continue
            try:
                self._hd_person(db, scope, uid, account_id)
            except ValueError:
                continue
            target = self._hd_user(uid) or {}
            name = target.get('display_name') or ('The owner' if target.get('role') == 'client' else uid)
            people.append(dict(id=uid, name=str(name)[:80], owner=target.get('role') == 'client'))
        return people

    def _hd_lane(self, db, scope, user, owner, account_id, conversation_id):
        self._text(account_id, 128)
        self._text(conversation_id, 512)
        key = (scope, account_id, conversation_id)
        if not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?', key[:2]).fetchone():
            raise LookupError('Account unavailable')
        if not owner and not self._hd_granted(db, scope, user['id'], account_id):
            raise LookupError('Conversation unavailable')
        if not (db.execute('SELECT 1 FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
                or db.execute('SELECT 1 FROM messages WHERE scope=? AND account_id=? AND conversation_id=? LIMIT 1', key).fetchone()):
            raise LookupError('Conversation unavailable')
        return key

    def _hd_user(self, user_id):
        """The control plane's lookup raises for an unknown or disabled person; here that is just "nobody"."""
        if not isinstance(user_id, str) or not 0 < len(user_id) <= 128:
            return None
        try:
            return self.resolve_user(user_id)
        except (PermissionError, LookupError, KeyError):
            return None

    def _hd_person(self, db, scope, user_id, account_id=None):
        """An enabled person of this business: the owner, or staff. For a conversation, staff must be granted on it."""
        target = self._hd_user(user_id)
        if not target or target.get('enabled') is not True:
            raise ValueError('Unknown person')
        if target.get('role') == 'staff':
            if not target.get('tenant_id') or json.dumps(['business', target['tenant_id']]) != scope:
                raise ValueError('Unknown person')
            if account_id is not None and not self._hd_granted(db, scope, user_id, account_id):
                raise ValueError('That person cannot see this conversation')
        else:
            try:
                if self._user_scope(target) != scope:
                    raise ValueError('Unknown person')
            except PermissionError:
                raise ValueError('Unknown person') from None
        return user_id

    # ---- settings -----------------------------------------------------------------------------------------------
    @staticmethod
    def _hd_settings(db, scope):
        row = db.execute('SELECT data FROM hd_settings WHERE scope=?', (scope,)).fetchone()
        data = json.loads(row[0]) if row else {}
        out = _blank()
        out.update({k: data[k] for k in out if k in data})
        return out

    @staticmethod
    def _hd_labels(value):
        if not isinstance(value, list) or len(value) > LIMITS['labels']:
            raise ValueError('Up to %d labels' % LIMITS['labels'])
        out, seen = [], set()
        for item in value:
            if not isinstance(item, dict) or set(item) - {'name', 'colour'}:
                raise ValueError('A label has a name and a colour')
            name = str(item.get('name', '')).strip().lower()
            colour = item.get('colour', 'green')
            if not LABEL.fullmatch(name) or name in seen:
                raise ValueError('Label names are 1 to 32 letters, numbers, spaces, - or _, each used once')
            if colour not in COLOURS:
                raise ValueError('Unknown colour')
            seen.add(name)
            out.append(dict(name=name, colour=colour))
        return out

    @staticmethod
    def _hd_canned(value):
        if not isinstance(value, list) or len(value) > LIMITS['canned']:
            raise ValueError('Up to %d saved replies' % LIMITS['canned'])
        out, seen = [], set()
        for item in value:
            if not isinstance(item, dict) or set(item) != {'short', 'text'}:
                raise ValueError('A saved reply has a short name and its text')
            short = str(item['short']).strip().lower()
            if not SHORT.fullmatch(short) or short in seen:
                raise ValueError('Short names are 1 to 32 letters, numbers, - or _, each used once')
            if not isinstance(item['text'], str) or not 1 <= len(item['text'].strip()) <= 1000:
                raise ValueError('A saved reply is 1 to 1000 characters')
            seen.add(short)
            out.append(dict(short=short, text=item['text'].strip()))
        return out

    @staticmethod
    def _hd_attributes(value):
        if not isinstance(value, list) or len(value) > LIMITS['attributes']:
            raise ValueError('Up to %d attributes' % LIMITS['attributes'])
        out, seen = [], set()
        for item in value:
            if not isinstance(item, dict) or not {'key', 'label', 'type'} <= set(item) or set(item) - {'key', 'label', 'type', 'options'}:
                raise ValueError('An attribute has a key, a label and a type')
            key, label, kind = str(item['key']).strip(), str(item['label']).strip(), item['type']
            if not KEY.fullmatch(key) or key in seen:
                raise ValueError('Attribute keys are 1 to 32 lowercase letters, numbers or _, starting with a letter, each used once')
            if not 1 <= len(label) <= 40:
                raise ValueError('An attribute label is 1 to 40 characters')
            if kind not in ATTR_TYPES:
                raise ValueError('Unknown attribute type')
            entry = dict(key=key, label=label, type=kind)
            if kind == 'list':
                options = item.get('options')
                if (not isinstance(options, list) or not 1 <= len(options) <= 20
                        or any(not isinstance(o, str) or not 1 <= len(o.strip()) <= 40 for o in options)
                        or len({o.strip() for o in options}) != len(options)):
                    raise ValueError('A list attribute has 1 to 20 different options of up to 40 characters')
                entry['options'] = [o.strip() for o in options]
            elif 'options' in item:
                raise ValueError('Only a list attribute has options')
            seen.add(key)
            out.append(entry)
        return out

    @staticmethod
    def _hd_hours(value):
        if not isinstance(value, dict) or set(value) != {'on', 'tz', 'days', 'away'}:
            raise ValueError('Business hours have on, tz, days and away')
        if type(value['on']) is not bool:
            raise ValueError('On must be Boolean')
        tz = value['tz']
        try:
            if not isinstance(tz, str) or not 1 <= len(tz) <= 64:
                raise ValueError
            ZoneInfo(tz)
        except Exception:
            raise ValueError('Unknown time zone') from None
        days = value['days']
        if not isinstance(days, dict) or set(days) - set(DAYS):
            raise ValueError('Days are mon to sun')
        clean = {}
        for day in DAYS:
            spans = days.get(day, [])
            if not isinstance(spans, list) or len(spans) > 3:
                raise ValueError('Up to three opening spans a day')
            out = []
            for span in spans:
                if (not isinstance(span, list) or len(span) != 2 or any(not isinstance(c, str) or not CLOCK.fullmatch(c) for c in span)
                        or _hhmm(span[0]) >= _hhmm(span[1])):
                    raise ValueError('Each span is [opens, closes] as HH:MM, opening first')
                out.append([span[0], span[1]])
            out.sort(key=lambda s: _hhmm(s[0]))
            if any(_hhmm(a[1]) > _hhmm(b[0]) for a, b in zip(out, out[1:])):
                raise ValueError('Opening spans on one day must not overlap')
            clean[day] = out
        if not isinstance(value['away'], str) or len(value['away']) > 1000:
            raise ValueError('The away message is up to 1000 characters')
        return dict(on=value['on'], tz=tz, days=clean, away=value['away'].strip())

    def _hd_rules(self, db, scope, value, settings):
        if not isinstance(value, list) or len(value) > LIMITS['rules']:
            raise ValueError('Up to %d rules' % LIMITS['rules'])
        labels = {l['name'] for l in settings['labels']}
        out = []
        for item in value:
            if not isinstance(item, dict) or not {'name', 'on', 'when', 'then'} <= set(item) or set(item) - {'id', 'name', 'on', 'when', 'then'}:
                raise ValueError('A rule has a name, on, when and then')
            name = str(item['name']).strip()
            if not 1 <= len(name) <= 60 or type(item['on']) is not bool:
                raise ValueError('A rule name is 1 to 60 characters, and on is Boolean')
            when, then = item['when'], item['then']
            if not isinstance(when, dict) or set(when) - {'channels', 'words', 'first', 'closed'}:
                raise ValueError('When takes channels, words, first and closed')
            if not isinstance(then, dict) or not then or set(then) - {'labels', 'attrs', 'notify', 'note'}:
                raise ValueError('Then takes labels, attrs, notify and note, at least one')
            channels = when.get('channels', [])
            words = when.get('words', [])
            if not isinstance(channels, list) or len(channels) > 10 or any(not isinstance(c, str) or not CHANNEL.fullmatch(c) for c in channels):
                raise ValueError('Unknown channel')
            if (not isinstance(words, list) or len(words) > 10
                    or any(not isinstance(w, str) or not 1 <= len(w.strip()) <= 40 for w in words)):
                raise ValueError('Up to 10 words of up to 40 characters')
            for flag in ('first', 'closed'):
                if flag in when and type(when[flag]) is not bool:
                    raise ValueError(flag + ' must be Boolean')
            add = then.get('labels', [])
            if not isinstance(add, list) or len(add) > LIMITS['conv_labels'] or any(l not in labels for l in add):
                raise ValueError('A rule adds labels you have made')
            attrs = self._hd_values(then.get('attrs', {}), settings['attributes'])
            notify = then.get('notify', [])
            if not isinstance(notify, list) or len(notify) > LIMITS['mentions']:
                raise ValueError('A rule tells up to %d people' % LIMITS['mentions'])
            notify = [self._hd_person(db, scope, p) for p in dict.fromkeys(notify)]
            note = then.get('note', '')
            if not isinstance(note, str) or len(note) > 300:
                raise ValueError('A rule note is up to 300 characters')
            clean_when = dict(channels=channels, words=[w.strip().lower() for w in words])
            clean_when.update({f: when[f] for f in ('first', 'closed') if f in when})
            rid = item.get('id') if isinstance(item.get('id'), str) and re.fullmatch(r'r-[0-9a-f]{12}', item.get('id', '')) else 'r-' + uuid.uuid4().hex[:12]
            out.append(dict(id=rid, name=name, on=item['on'], when=clean_when,
                            then=dict(labels=add, attrs=attrs, notify=notify, note=note.strip())))
        return out

    @staticmethod
    def _hd_values(values, definitions):
        """Attribute values checked against the owner's definitions. None or '' takes a value away."""
        if not isinstance(values, dict) or len(values) > LIMITS['attributes']:
            raise ValueError('Unknown attributes')
        kinds = {d['key']: d for d in definitions}
        out = {}
        for key, value in values.items():
            spec = kinds.get(key)
            if not spec:
                raise ValueError('Unknown attribute: ' + str(key)[:32])
            if value is None or value == '':
                out[key] = None
                continue
            kind = spec['type']
            if kind == 'text' and not (isinstance(value, str) and len(value) <= 200):
                raise ValueError(spec['label'] + ' is text of up to 200 characters')
            if kind == 'number' and (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)):
                raise ValueError(spec['label'] + ' is a number')
            if kind == 'date':
                try:
                    if not isinstance(value, str) or len(value) != 10:
                        raise ValueError
                    date.fromisoformat(value)
                except ValueError:
                    raise ValueError(spec['label'] + ' is a date (YYYY-MM-DD)') from None
            if kind == 'list' and value not in spec.get('options', []):
                raise ValueError(spec['label'] + ' is one of its options')
            if kind == 'checkbox' and type(value) is not bool:
                raise ValueError(spec['label'] + ' is yes or no')
            out[key] = value.strip() if isinstance(value, str) else value
        return out

    # ---- business hours ---------------------------------------------------------------------------------------
    @staticmethod
    def _hd_open(hours, now):
        """(open now?, when it next opens, as 'today 09:00', 'tomorrow 09:00' or 'Monday 09:00')."""
        if not hours.get('on'):
            return True, ''
        local = datetime.fromtimestamp(now, ZoneInfo(hours['tz']))
        minute = local.hour * 60 + local.minute
        for opens, closes in hours['days'].get(DAYS[local.weekday()], []):
            if _hhmm(opens) <= minute < _hhmm(closes):
                return True, ''
        for step in range(8):
            day = local + timedelta(days=step)
            for opens, _ in hours['days'].get(DAYS[day.weekday()], []):
                if step == 0 and _hhmm(opens) <= minute:
                    continue
                return False, ('today ' if step == 0 else 'tomorrow ' if step == 1 else DAY_NAMES[day.weekday()] + ' ') + opens
        return False, ''

    def _hd_away(self, db, scope, now, ref=''):
        """The away message while closed, for the holding message; None when open or none is set."""
        hours = self._hd_settings(db, scope)['hours']
        if not hours['on'] or not hours['away']:
            return None
        is_open, opens = self._hd_open(hours, now)
        if is_open:
            return None
        return hours['away'].replace('{opens}', opens or 'soon').replace('{ref}', ref)

    # ---- the inbound hook -------------------------------------------------------------------------------------
    def _hd_inbound(self, db, scope, account_id, conversation, text, now):
        """Run the owner's rules on a customer's message, inside the ingest transaction."""
        try:
            settings = self._hd_settings(db, scope)
            rules = [r for r in settings['rules'] if r.get('on')]
            if not rules:
                return
            account = db.execute('SELECT data FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone()
            channel = json.loads(account[0]).get('channel', '') if account else ''
            first = db.execute('''SELECT COUNT(*) FROM messages WHERE scope=? AND account_id=? AND conversation_id=?
                AND json_extract(data,'$.origin')='inbound' ''', (scope, account_id, conversation)).fetchone()[0] <= 1
            is_open = self._hd_open(settings['hours'], now)[0]
            words = str(text or '').lower()
            labels = {l['name'] for l in settings['labels']}
            known = {a['key'] for a in settings['attributes']}
            key = (scope, account_id, conversation)
            for rule in rules:
                when, then = rule['when'], rule['then']
                if when.get('channels') and channel not in when['channels']:
                    continue
                if when.get('words') and not any(w in words for w in when['words']):
                    continue
                if when.get('first') and not first:
                    continue
                if when.get('closed') and is_open:
                    continue
                conv = self._hd_conv(db, *key)
                add = [l for l in then.get('labels', []) if l in labels and l not in conv['labels']]
                conv['labels'] = (conv['labels'] + add)[:LIMITS['conv_labels']]
                for k, v in (then.get('attrs') or {}).items():
                    if k in known:
                        if v is None:
                            conv['attrs'].pop(k, None)
                        else:
                            conv['attrs'][k] = v
                self._hd_put_conv(db, key, conv)
                if then.get('notify') or then.get('note'):
                    people = []
                    for person in then.get('notify', []):
                        try:
                            people.append(self._hd_person(db, scope, person, account_id))
                        except ValueError:
                            continue          # someone who left, or lost the grant
                    body = then.get('note') or ('The rule “%s” matched: “%s”' % (rule['name'], str(text or '')[:200]))
                    self._hd_add_note(db, key, dict(author_id='', rule=rule['name'], text=body), people, now)
        except (ValueError, LookupError, KeyError, TypeError, PermissionError, json.JSONDecodeError):
            return    # a rule must never lose the customer's message

    # ---- conversations ----------------------------------------------------------------------------------------
    @staticmethod
    def _hd_conv(db, scope, account_id, conversation_id):
        row = db.execute('SELECT data FROM hd_conversations WHERE scope=? AND account_id=? AND conversation_id=?',
                         (scope, account_id, conversation_id)).fetchone()
        data = json.loads(row[0]) if row else {}
        return dict(labels=list(data.get('labels', [])), attrs=dict(data.get('attrs', {})))

    @staticmethod
    def _hd_put_conv(db, key, conv):
        db.execute('''INSERT INTO hd_conversations VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id)
            DO UPDATE SET data=excluded.data''', (*key, json.dumps(dict(labels=conv['labels'], attrs=conv['attrs']))))

    @staticmethod
    def _hd_add_note(db, key, note, mentions, now):
        if db.execute('SELECT COUNT(*) FROM hd_notes WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()[0] >= LIMITS['notes']:
            raise ValueError('This conversation has %d notes: delete some first' % LIMITS['notes'])
        identifier = 'note-' + uuid.uuid4().hex[:16]
        data = dict(note, mentions=list(mentions))
        db.execute('INSERT INTO hd_notes VALUES(?,?,?,?,?,?)', (identifier, *key, json.dumps(data), now))
        for person in mentions:
            db.execute('INSERT OR IGNORE INTO hd_mentions VALUES(?,?,?,?,NULL)', (key[0], person, identifier, now))
        return identifier

    def _hd_notes(self, db, key):
        rows = db.execute('SELECT id,data,at FROM hd_notes WHERE scope=? AND account_id=? AND conversation_id=? ORDER BY at',
                          key).fetchall()
        return [dict(json.loads(raw), id=identifier, at=at) for identifier, raw, at in rows]

    # ---- reports ----------------------------------------------------------------------------------------------
    def _hd_report(self, db, scope, days, now):
        since = now - days * 86400
        hours = self._hd_settings(db, scope)['hours']
        zone = ZoneInfo(hours['tz']) if hours.get('on') else timezone.utc
        channels = {i: json.loads(d).get('channel', '') for i, d in db.execute('SELECT id,data FROM accounts WHERE scope=?', (scope,))}
        first_seen, active, by_day = {}, set(), {}
        messages_in = 0
        for account_id, conversation, raw in db.execute(
                "SELECT account_id,conversation_id,data FROM messages WHERE scope=? AND json_extract(data,'$.origin')='inbound'", (scope,)):
            at = json.loads(raw).get('received_at')
            if not isinstance(at, (int, float)):
                continue
            lane = (account_id, conversation)
            first_seen[lane] = min(first_seen.get(lane, at), at)
            if at >= since:
                messages_in += 1
                active.add(lane)
                day = datetime.fromtimestamp(at, zone).date().isoformat()
                by_day.setdefault(day, dict(day=day, messages=0, new=0))['messages'] += 1
        new = [lane for lane, at in first_seen.items() if at >= since]
        for lane in new:
            day = datetime.fromtimestamp(first_seen[lane], zone).date().isoformat()
            by_day.setdefault(day, dict(day=day, messages=0, new=0))['new'] += 1
        replies = dict(ai=0, person=0, holding=0)
        for raw, status in db.execute('SELECT data,status FROM outbox WHERE scope=? AND created_at>=?', (scope, since)):
            if status not in SENT:
                continue
            origin = json.loads(raw).get('origin') or 'ai'
            replies['person' if origin in PEOPLE else 'holding' if origin in HOLDING else 'ai'] += 1
        # Handoff history comes from the team log: the handoffs table keeps only each conversation's latest one.
        opened = resolved = 0
        first_response, resolution, agents = [], [], {}
        for event, raw, at in db.execute("SELECT event,data,at FROM team_audit WHERE scope=? AND at>=? AND event IN ('handoff_open','handoff_resolve')",
                                         (scope, since)):
            value = json.loads(raw)
            if event == 'handoff_open':
                opened += 1
                continue
            resolved += 1
            start, reply, end = value.get('opened_at'), value.get('first_reply_at'), value.get('resolved_at')
            agent = agents.setdefault(value.get('assignee_id') or '', dict(id=value.get('assignee_id') or '', resolved=0, waits=[]))
            agent['resolved'] += 1
            if isinstance(start, (int, float)) and isinstance(reply, (int, float)) and reply >= start:
                first_response.append(reply - start)
                agent['waits'].append(reply - start)
            if isinstance(start, (int, float)) and isinstance(end, (int, float)) and end >= start:
                resolution.append(end - start)
        waiting = sum(1 for raw, in db.execute('SELECT data FROM handoffs WHERE scope=?', (scope,)) if json.loads(raw).get('ai_paused'))
        tags = {(a, c): json.loads(d) for a, c, d in db.execute('SELECT account_id,conversation_id,data FROM hd_conversations WHERE scope=?', (scope,))}
        defined = [l['name'] for l in self._hd_settings(db, scope)['labels']]
        by_label = [dict(label=name, conversations=sum(1 for lane in active if name in tags.get(lane, {}).get('labels', [])))
                    for name in defined]
        by_channel = {}
        for account_id, _ in active:
            name = channels.get(account_id, '')
            by_channel[name] = by_channel.get(name, 0) + 1
        return dict(days=days, since=since, conversations=len(active), new=len(new), messages_in=messages_in,
                    replies=replies, handoffs=dict(opened=opened, resolved=resolved, waiting_now=waiting),
                    first_response=dict(median_s=_median(first_response), count=len(first_response)),
                    resolution=dict(median_s=_median(resolution), count=len(resolution)),
                    by_agent=sorted((dict(id=a['id'], resolved=a['resolved'], median_first_response_s=_median(a['waits']))
                                     for a in agents.values()), key=lambda a: -a['resolved']),
                    by_label=by_label, by_channel=[dict(channel=k, conversations=v) for k, v in sorted(by_channel.items())],
                    by_day=[by_day[d] for d in sorted(by_day)], timezone=hours['tz'] if hours.get('on') else 'UTC',
                    csat=None)

    # ---- the one entry point ----------------------------------------------------------------------------------
    def helpdesk(self, actor, body):
        if not isinstance(body, dict) or not isinstance(body.get('op'), str):
            raise ValueError('An op is required')
        op = body['op']
        args = {k: v for k, v in body.items() if k != 'op'}
        scope, user, owner = self._hd_who(actor)
        now = time.time()
        lane_ops = ('conversation', 'tag', 'attrs', 'note')
        with self._tx() as db:
            self._hd_recheck(actor, scope, owner)
            settings = self._hd_settings(db, scope)
            if op == 'settings':
                self._fields(args, ())
                is_open, opens = self._hd_open(settings['hours'], now)
                return dict(settings, open=is_open, opens=opens, owner=owner, me=user['id'])
            if op == 'save_settings':
                if not owner:
                    raise PermissionError('Business owner required')
                self._fields(args, ('part', 'value'))
                part, value = args['part'], args['value']
                if part == 'labels':
                    settings['labels'] = self._hd_labels(value)
                elif part == 'canned':
                    settings['canned'] = self._hd_canned(value)
                elif part == 'attributes':
                    settings['attributes'] = self._hd_attributes(value)
                elif part == 'hours':
                    settings['hours'] = self._hd_hours(value)
                elif part == 'rules':
                    settings['rules'] = self._hd_rules(db, scope, value, settings)
                else:
                    raise ValueError('Unknown settings part')
                db.execute('INSERT INTO hd_settings VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET data=excluded.data',
                           (scope, json.dumps(settings)))
                self._team_event(db, scope, actor, 'helpdesk_' + part, dict(count=len(value) if isinstance(value, list) else 1))
                is_open, opens = self._hd_open(settings['hours'], now)
                return dict(settings, open=is_open, opens=opens, owner=owner, me=user['id'])
            if op in lane_ops:
                required = dict(conversation=(), tag=('labels',), attrs=('values',), note=('text',))[op]
                self._fields(args, ('account_id', 'conversation_id', *required), ('mentions',) if op == 'note' else ())
                key = self._hd_lane(db, scope, user, owner, args['account_id'], args['conversation_id'])
                conv = self._hd_conv(db, *key)
                if op == 'tag':
                    names = args['labels']
                    defined = {l['name'] for l in settings['labels']}
                    if (not isinstance(names, list) or len(names) > LIMITS['conv_labels']
                            or any(not isinstance(n, str) or n not in defined for n in names)):
                        raise ValueError('Up to %d of the labels you have made' % LIMITS['conv_labels'])
                    conv['labels'] = list(dict.fromkeys(names))
                    self._hd_put_conv(db, key, conv)
                elif op == 'attrs':
                    for k, v in self._hd_values(args['values'], settings['attributes']).items():
                        if v is None:
                            conv['attrs'].pop(k, None)
                        else:
                            conv['attrs'][k] = v
                    self._hd_put_conv(db, key, conv)
                elif op == 'note':
                    text = args['text']
                    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 2000:
                        raise ValueError('A note is 1 to 2000 characters')
                    mentions = args.get('mentions', [])
                    if not isinstance(mentions, list) or len(mentions) > LIMITS['mentions']:
                        raise ValueError('Up to %d mentions' % LIMITS['mentions'])
                    people = [self._hd_person(db, scope, p, key[1]) for p in dict.fromkeys(mentions)]
                    self._hd_add_note(db, key, dict(author_id=user['id'], text=text.strip()), [p for p in people if p != user['id']], now)
                labels = {l['name'] for l in settings['labels']}
                return dict(account_id=key[1], conversation_id=key[2], labels=[l for l in conv['labels'] if l in labels],
                            attrs=conv['attrs'], notes=self._hd_notes(db, key), people=self._hd_people(db, scope, key[1], user['id']))
            if op == 'delete_note':
                self._fields(args, ('id',))
                self._text(args['id'], 64)
                row = db.execute('SELECT account_id,conversation_id,data FROM hd_notes WHERE scope=? AND id=?', (scope, args['id'])).fetchone()
                if not row:
                    raise LookupError('Note unavailable')
                self._hd_lane(db, scope, user, owner, row[0], row[1])
                if not owner and json.loads(row[2]).get('author_id') != user['id']:
                    raise PermissionError('Only the author or the owner deletes a note')
                db.execute('DELETE FROM hd_notes WHERE scope=? AND id=?', (scope, args['id']))
                db.execute('DELETE FROM hd_mentions WHERE scope=? AND note_id=?', (scope, args['id']))
                return dict(deleted=args['id'])
            if op == 'mentions':
                self._fields(args, ())
                rows = db.execute('''SELECT m.note_id,m.at,m.read_at,n.account_id,n.conversation_id,n.data FROM hd_mentions m
                    JOIN hd_notes n ON n.id=m.note_id AND n.scope=m.scope WHERE m.scope=? AND m.user_id=?
                    ORDER BY (m.read_at IS NOT NULL), m.at DESC LIMIT 100''', (scope, user['id'])).fetchall()
                out = []
                for note_id, at, read_at, account_id, conversation, raw in rows:
                    if not owner and not self._hd_granted(db, scope, user['id'], account_id):
                        continue      # the grant was taken away since
                    data = json.loads(raw)
                    out.append(dict(note_id=note_id, account_id=account_id, conversation_id=conversation, at=at,
                                    read=read_at is not None, author_id=data.get('author_id', ''), rule=data.get('rule', ''),
                                    text=data.get('text', '')[:300]))
                return dict(mentions=out, unread=sum(1 for m in out if not m['read']))
            if op == 'read':
                self._fields(args, ('ids',))
                ids = args['ids']
                if ids == 'all':
                    db.execute('UPDATE hd_mentions SET read_at=? WHERE scope=? AND user_id=? AND read_at IS NULL', (now, scope, user['id']))
                elif isinstance(ids, list) and len(ids) <= 100 and all(isinstance(i, str) and len(i) <= 64 for i in ids):
                    for i in ids:
                        db.execute('UPDATE hd_mentions SET read_at=? WHERE scope=? AND user_id=? AND note_id=? AND read_at IS NULL',
                                   (now, scope, user['id'], i))
                else:
                    raise ValueError('ids is a list of note ids, or "all"')
                return dict(read=True)
            if op == 'views':
                self._fields(args, ())
                row = db.execute('SELECT data FROM hd_views WHERE scope=? AND user_id=?', (scope, user['id'])).fetchone()
                return dict(views=json.loads(row[0]) if row else [])
            if op == 'save_views':
                self._fields(args, ('views',))
                views = self._hd_views(args['views'], settings)
                db.execute('INSERT INTO hd_views VALUES(?,?,?) ON CONFLICT(scope,user_id) DO UPDATE SET data=excluded.data',
                           (scope, user['id'], json.dumps(views)))
                return dict(views=views)
            if op == 'tags':
                self._fields(args, ())
                labels = {l['name'] for l in settings['labels']}
                out = []
                for account_id, conversation, raw in db.execute(
                        'SELECT account_id,conversation_id,data FROM hd_conversations WHERE scope=? LIMIT ?', (scope, TAGS_LIMIT)):
                    if not owner and not self._hd_granted(db, scope, user['id'], account_id):
                        continue
                    data = json.loads(raw)
                    out.append(dict(account_id=account_id, conversation_id=conversation,
                                    labels=[l for l in data.get('labels', []) if l in labels], attrs=data.get('attrs', {})))
                return dict(tags=out)
            if op == 'report':
                if not owner:
                    raise PermissionError('Business owner required')
                self._fields(args, ('days',))
                if args['days'] not in REPORT_DAYS or type(args['days']) is not int:
                    raise ValueError('Reports cover 7, 30 or 90 days')
                return self._hd_report(db, scope, args['days'], now)
        raise ValueError('Unknown op')

    def _hd_views(self, views, settings):
        if not isinstance(views, list) or len(views) > LIMITS['views']:
            raise ValueError('Up to %d saved views' % LIMITS['views'])
        keys = {a['key'] for a in settings['attributes']}
        out, seen = [], set()
        for view in views:
            if not isinstance(view, dict) or set(view) != {'name', 'filter'} or not isinstance(view['filter'], dict):
                raise ValueError('A view has a name and a filter')
            name = str(view['name']).strip()
            if not 1 <= len(name) <= 40 or name in seen:
                raise ValueError('View names are 1 to 40 characters, each used once')
            f = view['filter']
            if set(f) - {'status', 'stage', 'label', 'channel', 'query', 'attr', 'value'}:
                raise ValueError('Unknown filter field')
            clean = dict(status=f.get('status', 'all'))
            if clean['status'] not in STATUSES:
                raise ValueError('Unknown status')
            for field, limit in (('stage', 24), ('label', 32), ('channel', 24), ('query', 80), ('attr', 32), ('value', 80)):
                if field in f and f[field] not in ('', None):
                    if not isinstance(f[field], str) or len(f[field]) > limit:
                        raise ValueError('Invalid ' + field)
                    clean[field] = f[field]
            if clean.get('attr') and clean['attr'] not in keys:
                raise ValueError('Unknown attribute')
            seen.add(name)
            out.append(dict(name=name, filter=clean))
        return out
