"""Send admission policy and retention.

Every outbound operation is admitted only while: the platform kill switch is
off (Creator-only), the tenant is not paused, and, for a WhatsApp conversation
with a verified customer, the customer wrote within the last 24 hours (Meta's
customer-service window; template messages are a separate, unbuilt gate).
Retention removes expired conversations like an owner deletion, but never one
with a send in progress or uncertain.
"""
import json
import time
from typing import Any

WINDOW_SECONDS = 24 * 60 * 60
DAY = 24 * 60 * 60


class PolicyMethods:
    _scope: Any
    _tx: Any
    _fields: Any
    _identity: Any
    _dispatch_scope: Any
    _dispatch_event: Any
    _delete_conversation: Any
    _customer_audit: Any

    @staticmethod
    def _policy_init(db):
        db.execute('CREATE TABLE IF NOT EXISTS scope_policy (scope TEXT PRIMARY KEY, data TEXT NOT NULL)')
        db.execute('CREATE TABLE IF NOT EXISTS hub_policy (key TEXT PRIMARY KEY, value TEXT NOT NULL)')

    @staticmethod
    def _scope_policy(db, scope):
        row = db.execute('SELECT data FROM scope_policy WHERE scope=?', (scope,)).fetchone()
        return dict(dict(paused=False, retention_days=None), **(json.loads(row[0]) if row else {}))

    @staticmethod
    def _global_kill(db):
        row = db.execute("SELECT value FROM hub_policy WHERE key='global_kill'").fetchone()
        return bool(row and row[0] == '1')

    @staticmethod
    def _window_open(db, scope, account_id, conversation_id):
        account = db.execute('SELECT data FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone()
        if not account or json.loads(account[0])['channel'] != 'whatsapp':
            return True
        row = db.execute('SELECT last_seen FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?',
                         (scope, account_id, conversation_id)).fetchone()
        # Lanes without verified ingress carry no window evidence here.
        return row is None or time.time() - row[0] <= WINDOW_SECONDS

    def _policy_admits(self, db, scope, account_id, conversation_id):
        return (not self._global_kill(db) and not self._scope_policy(db, scope)['paused']
                and self._window_open(db, scope, account_id, conversation_id))

    def _require_window(self, db, scope, account_id, conversation_id):
        from . import ConflictError
        if not self._window_open(db, scope, account_id, conversation_id):
            raise ConflictError('Customer service window closed; the customer must write first')

    def policy(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            return dict(self._scope_policy(db, scope), global_kill=self._global_kill(db))

    def set_policy(self, actor, data):
        self._fields(data, (), ('paused', 'retention_days'))
        if 'paused' in data and type(data['paused']) is not bool:
            raise ValueError('Paused must be Boolean')
        days = data.get('retention_days')
        if days is not None and (type(days) is not int or not 30 <= days <= 3650):
            raise ValueError('Retention must be 30 to 3650 days, or none')
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            policy = dict(self._scope_policy(db, scope), **data)
            db.execute('INSERT INTO scope_policy VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET data=excluded.data', (scope, json.dumps(policy)))
            self._dispatch_event(db, scope, None, 'policy_changed')
            return dict(policy, global_kill=self._global_kill(db))

    def set_global_kill(self, actor, killed):
        if type(killed) is not bool:
            raise ValueError('Kill switch must be Boolean')
        if self._identity(actor).get('role') != 'developer':
            raise PermissionError('Creator required')
        with self._tx() as db:
            if self._identity(actor).get('role') != 'developer':
                raise PermissionError('Creator required')
            db.execute("INSERT INTO hub_policy VALUES('global_kill',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", ('1' if killed else '0',))
            return dict(global_kill=killed)

    @staticmethod
    def _expired_lanes(db, scope, cutoff, result):
        """Lanes whose latest known activity is before cutoff. Verified lanes use
        customer time; others the newest message/outbox time. Legacy rows with
        no time are counted as undated and kept, never guessed."""
        latest = {(a, c): t for a, c, t in db.execute(
            'SELECT account_id,conversation_id,last_seen FROM conversation_addresses WHERE scope=?', (scope,))}
        verified = set(latest)
        for a, c, t in db.execute('''SELECT account_id,conversation_id,MAX(COALESCE(json_extract(data,'$.created_at'),json_extract(data,'$.received_at')))
                                     FROM messages WHERE scope=? GROUP BY account_id,conversation_id''', (scope,)):
            if (a, c) not in verified:
                latest[(a, c)] = t
        for a, c, t in db.execute('SELECT account_id,conversation_id,MAX(updated_at) FROM outbox WHERE scope=? GROUP BY account_id,conversation_id', (scope,)):
            if (a, c) not in verified:
                latest[(a, c)] = max(t, latest.get((a, c)) or 0)
        result['undated'] = sum(1 for t in latest.values() if t is None)
        return [key for key, t in latest.items() if t is not None and t < cutoff]

    def purge_retention(self, actor):
        scope = self._scope(actor)
        result = dict(purged=0, held=0, undated=0)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            days = self._scope_policy(db, scope)['retention_days']
            if days is None:
                return result
            cutoff = time.time() - days * DAY
            for account_id, conversation in self._expired_lanes(db, scope, cutoff, result):
                if db.execute("SELECT 1 FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('sending','delivery_unknown')",
                              (scope, account_id, conversation)).fetchone():
                    result['held'] += 1
                    continue
                self._delete_conversation(db, scope, account_id, conversation)
                result['purged'] += 1
            self._customer_audit(db, scope, actor, 'retention_purge', result)
        return result
