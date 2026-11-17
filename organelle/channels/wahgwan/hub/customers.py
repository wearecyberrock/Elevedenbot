"""Owner-only customer directory, checked corrections, exports and deletion.

Facts come from verified ingress (address, first/last seen) or an audited
owner correction; nothing is inferred and unknown stays None. Deletion is
local only: provider copies and earlier backups are outside this store, and
the UI must say so. Tombstoned event keys stop provider replays re-importing
deleted history; a genuinely new message starts a new record.
"""
import csv
import hashlib
import io
import json
import time
from typing import Any

STAGES = ('new', 'interested', 'won', 'lost', 'support')
FORMULA = ('=', '+', '-', '@', '\t', '\r')


class CustomerMethods:
    _scope: Any
    _tx: Any
    _text: Any
    _fields: Any
    _dispatch_scope: Any
    _dispatch_event: Any
    _account: Any
    _delivery: Any
    _operation: Any
    _config_view: Any
    _bot_row: Any
    _blob_path: Any
    _profile_view: Any

    @staticmethod
    def _customers_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS customer_profiles (
            scope TEXT NOT NULL, account_id TEXT NOT NULL, conversation_id TEXT NOT NULL,
            data TEXT NOT NULL, PRIMARY KEY(scope,account_id,conversation_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS deleted_events (
            scope TEXT NOT NULL, account_id TEXT NOT NULL, key_hash TEXT NOT NULL,
            deleted_at REAL NOT NULL, PRIMARY KEY(scope,account_id,key_hash))''')
        db.execute('''CREATE TABLE IF NOT EXISTS customer_audit (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, actor_id TEXT NOT NULL,
            event TEXT NOT NULL, data TEXT NOT NULL, at REAL NOT NULL)''')

    @staticmethod
    def _event_hash(conversation_id, event_id):
        return hashlib.sha256(json.dumps([conversation_id, event_id]).encode()).hexdigest()

    @staticmethod
    def _tombstoned(db, scope, account_id, conversation_id, event_id):
        return db.execute('SELECT 1 FROM deleted_events WHERE scope=? AND account_id=? AND key_hash=?',
                          (scope, account_id, CustomerMethods._event_hash(conversation_id, event_id))).fetchone() is not None

    @staticmethod
    def _customer_audit(db, scope, actor, event, data):
        db.execute('INSERT INTO customer_audit(scope,actor_id,event,data,at) VALUES(?,?,?,?,?)',
                   (scope, actor['id'], event, json.dumps(data), time.time()))

    def _customer_rows(self, db, scope):
        labels = {row[0]: json.loads(row[1])['label'] for row in db.execute('SELECT id,data FROM accounts WHERE scope=?', (scope,))}
        # One pass each over messages and profiles, not a query per customer.
        counts, last_text = {}, {}
        for account_id, conversation, text in db.execute(
                "SELECT account_id,conversation_id,json_extract(data,'$.text') FROM messages WHERE scope=? ORDER BY seq", (scope,)):
            counts[(account_id, conversation)] = counts.get((account_id, conversation), 0) + 1
            if text:
                last_text[(account_id, conversation)] = text
        profiles = {(a, c): json.loads(d) for a, c, d in db.execute(
            'SELECT account_id,conversation_id,data FROM customer_profiles WHERE scope=?', (scope,))}
        rows = []
        for account_id, conversation, address, first, last in db.execute(
                'SELECT account_id,conversation_id,address,first_seen,last_seen FROM conversation_addresses WHERE scope=? ORDER BY last_seen DESC',
                (scope,)).fetchall():
            key = (account_id, conversation)
            profile = profiles.get(key, {})
            view = self._profile_view(profile)
            rows.append(dict(account_id=account_id, account=labels.get(account_id), conversation_id=conversation, address=address,
                             first_seen=first, last_seen=last, message_count=counts.get(key, 0),
                             last_message=last_text.get(key),
                             name=view['name'], stage=profile.get('stage'), notes=profile.get('notes'),
                             country=view['country'], experience_level=view['experience_level'],
                             budget_tier=view['budget_tier'], communication_style=view['communication_style'],
                             interest=view['interest'], hunt=view['hunt'],
                             corrected_by=profile.get('corrected_by'), corrected_at=profile.get('corrected_at')))
        return rows

    def customers(self, actor, data):
        self._fields(data, (), ('query', 'account_id', 'offset', 'limit'))
        query = data.get('query', '')
        self._text(query, 120, empty=True)
        offset, limit = data.get('offset', 0), data.get('limit', 50)
        if type(offset) is not int or offset < 0 or type(limit) is not int or not 1 <= limit <= 100:
            raise ValueError('Invalid page')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            rows = self._customer_rows(db, scope)
        needle = query.strip().lower()
        if 'account_id' in data:
            rows = [row for row in rows if row['account_id'] == data['account_id']]
        if needle:
            rows = [row for row in rows if any(needle in str(row[key] or '').lower()
                                               for key in ('address', 'name', 'account', 'conversation_id', 'last_message'))]
        return dict(total=len(rows), customers=rows[offset:offset + limit])

    def correct_customer(self, actor, data):
        self._fields(data, ('account_id', 'conversation_id'), ('name', 'stage', 'notes'))
        # None clears a checked fact back to unknown.
        if data.get('name') is not None:
            self._text(data['name'], 120)
        if 'notes' in data:
            self._text(data['notes'], 2000, empty=True)
        if data.get('stage') is not None and data['stage'] not in STAGES:
            raise ValueError('Unknown stage')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            key = (scope, data['account_id'], data['conversation_id'])
            if not db.execute('SELECT 1 FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone():
                raise LookupError('Customer unavailable')
            row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
            profile = json.loads(row[0]) if row else {}
            changes = {k: data[k] for k in ('name', 'stage', 'notes') if k in data}
            profile.update(changes, corrected_by=actor['id'], corrected_at=time.time(), source='owner_checked')
            db.execute('INSERT INTO customer_profiles VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET data=excluded.data',
                       (*key, json.dumps(profile)))
            self._customer_audit(db, scope, actor, 'customer_corrected', dict(conversation_id=data['conversation_id'], fields=sorted(changes)))
            return next(r for r in self._customer_rows(db, scope) if r['conversation_id'] == data['conversation_id'] and r['account_id'] == data['account_id'])

    def export_snapshot(self, actor):
        """Consistent owner snapshot. Holds no vault material, leases or workers."""
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            accounts = [json.loads(row[0]) for row in db.execute('SELECT data FROM accounts WHERE scope=? ORDER BY rowid', (scope,))]
            bots = [self._config_view(db, scope, self._bot_row(db, scope, row[0]))
                    for row in db.execute('SELECT id FROM bots WHERE scope=? ORDER BY rowid', (scope,)).fetchall()]
            messages = [json.loads(row[0]) for row in db.execute('SELECT data FROM messages WHERE scope=? ORDER BY seq', (scope,))]
            handoffs = [json.loads(row[0]) for row in db.execute('SELECT data FROM handoffs WHERE scope=?', (scope,))]
            deliveries = [self._delivery(self._operation(db, scope, row[0]))
                          for row in db.execute('SELECT id FROM outbox WHERE scope=? ORDER BY seq', (scope,)).fetchall()]
            customers = self._customer_rows(db, scope)
            self._customer_audit(db, scope, actor, 'export', dict(messages=len(messages), customers=len(customers)))
        return dict(exported_at=time.time(), scope_kind=json.loads(scope)[0], accounts=accounts, bots=bots,
                    customers=customers, messages=messages, handoffs=handoffs, deliveries=deliveries)

    def customers_csv(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            rows = self._customer_rows(db, scope)
            self._customer_audit(db, scope, actor, 'csv_export', dict(customers=len(rows)))
        # Spreadsheet-safe: a cell that could start a formula is forced to text.
        cell = lambda value: "'" + value if isinstance(value, str) and value.startswith(FORMULA) else ('' if value is None else value)
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(['address', 'name', 'stage', 'account', 'messages', 'first_seen', 'last_seen', 'last_message'])
        for row in rows:
            writer.writerow([cell(row[key]) for key in ('address', 'name', 'stage', 'account', 'message_count', 'first_seen', 'last_seen', 'last_message')])
        return out.getvalue()

    def delete_customer(self, actor, data):
        from . import ConflictError
        self._fields(data, ('account_id', 'conversation_id', 'confirm'))
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            key = (scope, data['account_id'], data['conversation_id'])
            row = db.execute('SELECT address FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchone()
            if not row:
                raise LookupError('Customer unavailable')
            if data['confirm'] != row[0]:
                raise ValueError('Type the customer address exactly to confirm')
            if db.execute("SELECT 1 FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('sending','delivery_unknown')", key).fetchone():
                raise ConflictError('A send is in progress or uncertain; resolve it first')
            count = self._delete_conversation(db, scope, data['account_id'], data['conversation_id'])
            self._customer_audit(db, scope, actor, 'customer_deleted', dict(messages=count))
            return dict(messages_deleted=count, local_only=True)

    def _delete_conversation(self, db, scope, account_id, conversation_id):
        """Caller has excluded in-progress/uncertain sends. Returns messages removed."""
        key = (scope, account_id, conversation_id)
        now = time.time()
        for operation, in db.execute("SELECT id FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('pending_approval','approved','leased')", key).fetchall():
            self._dispatch_event(db, scope, operation, 'customer_deleted_cancelled')
        events = db.execute('SELECT event_id,data FROM messages WHERE scope=? AND account_id=? AND conversation_id=?', key).fetchall()
        digests = {a['sha256'] for _, raw in events for a in json.loads(raw).get('attachments', []) if a.get('sha256')}
        for event_id, _ in events:
            db.execute('INSERT OR IGNORE INTO deleted_events VALUES(?,?,?,?)', (scope, account_id, self._event_hash(conversation_id, event_id), now))
        # The help desk's notes, mentions, labels and attributes on this conversation go too.
        db.execute('DELETE FROM hd_mentions WHERE scope=? AND note_id IN (SELECT id FROM hd_notes WHERE scope=? AND account_id=? AND conversation_id=?)',
                   (scope, *key))
        for table in ('outbox', 'messages', 'handoffs', 'customer_profiles', 'conversation_addresses', 'hd_notes', 'hd_conversations'):
            db.execute(f'DELETE FROM {table} WHERE scope=? AND account_id=? AND conversation_id=?', key)
        # Audit rows keep the event, never the deleted customer's identity or content.
        for table in ('team_audit', 'customer_audit'):
            for seq, raw in db.execute(f'SELECT seq,data FROM {table} WHERE scope=?', (scope,)).fetchall():
                if json.loads(raw).get('conversation_id') == conversation_id:
                    db.execute(f'UPDATE {table} SET data=? WHERE seq=?', ('{"redacted": true}', seq))
        # Remove blobs no remaining message in this scope still references.
        remaining = {a.get('sha256') for row in db.execute('SELECT data FROM messages WHERE scope=?', (scope,))
                     for a in json.loads(row[0]).get('attachments', [])}
        for digest in digests - remaining:
            _, path = self._blob_path(scope, digest)
            path.unlink(missing_ok=True)
        return len(events)
