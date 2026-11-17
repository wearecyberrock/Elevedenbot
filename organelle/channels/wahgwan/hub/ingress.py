"""Verified provider ingress into the hub. Callers must authenticate the provider
request (signature/challenge) before calling; nothing here trusts a browser.
The account id alone selects scope; payload claims never choose a tenant.
"""
import json
import re
import time
import uuid
from typing import Any

SENDER = re.compile(r'[1-9][0-9]{6,14}')


class IngressMethods:
    _tx: Any
    _budget: Any
    _apply_receipt: Any
    _maybe_hold: Any
    _hd_inbound: Any
    _attachment: Any
    _tombstoned: Any
    capacity: dict

    @staticmethod
    def _ingress_init(db):
        db.execute('''CREATE TABLE IF NOT EXISTS conversation_addresses (
            scope TEXT NOT NULL, account_id TEXT NOT NULL, conversation_id TEXT NOT NULL,
            address TEXT NOT NULL, first_seen REAL NOT NULL, last_seen REAL NOT NULL,
            PRIMARY KEY(scope,account_id,conversation_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS ingress_audit (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, account_id TEXT NOT NULL,
            event TEXT NOT NULL, at REAL NOT NULL)''')

    @staticmethod
    def _ingress_account(db, account_id, channel):
        if not isinstance(account_id, str):
            raise LookupError('Account unavailable')
        row = db.execute('SELECT scope,data FROM accounts WHERE id=?', (account_id,)).fetchone()
        if not row or json.loads(row[1])['channel'] != channel:
            raise LookupError('Account unavailable')
        return row[0], json.loads(row[1])

    def ingress_scope(self, account_id, channel):
        """Scope of an account for provider-authenticated ingress only."""
        with self._tx() as db:
            return self._ingress_account(db, account_id, channel)

    @staticmethod
    def _routed_bot(db, scope, account_id):
        rows = db.execute('SELECT data FROM bots WHERE scope=? AND account_id=? ORDER BY rowid', (scope, account_id)).fetchall()
        bots = [json.loads(row[0]) for row in rows]
        enabled = [bot for bot in bots if bot.get('enabled', True)]
        return (enabled or bots or [{}])[0].get('id')

    @staticmethod
    def conversation_address(db, scope, account_id, conversation_id):
        row = db.execute('SELECT address FROM conversation_addresses WHERE scope=? AND account_id=? AND conversation_id=?',
                         (scope, account_id, conversation_id)).fetchone()
        return row[0] if row else None

    def ingest_whatsapp(self, account_id, events):
        """Store verified Cloud API events atomically; capacity rejects the batch for provider retry."""
        from . import CapacityError
        result = dict(stored=0, duplicates=0, rejected=0, receipts=0)
        with self._tx() as db:
            scope, _ = self._ingress_account(db, account_id, 'whatsapp')
            bot_id = self._routed_bot(db, scope, account_id)
            now = time.time()
            recent = db.execute('''SELECT COUNT(*) FROM messages WHERE scope=? AND json_extract(data,'$.origin')='inbound'
                AND json_extract(data,'$.received_at')>?''', (scope, now - 3600)).fetchone()[0]
            for event in events:
                if event.get('event_type') == 'receipt':
                    result['receipts'] += self._ingest_receipt(db, scope, account_id, event)
                    continue
                sender, identifier = event.get('from'), event.get('message_id')
                if (not isinstance(sender, str) or not SENDER.fullmatch(sender)
                        or not isinstance(identifier, str) or not 1 <= len(identifier) <= 256):
                    result['rejected'] += 1
                    continue
                address = '+' + sender
                conversation = 'wa:' + address
                media = event.get('media') if isinstance(event.get('media'), dict) else None
                body = event.get('text') if event.get('type') == 'text' else (media or {}).get('caption')
                if body is not None and (not isinstance(body, str) or len(body) > 65536):
                    result['rejected'] += 1
                    continue
                key = (scope, account_id, conversation, 'wa:' + identifier)
                if (db.execute('SELECT 1 FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?', key).fetchone()
                        or self._tombstoned(db, scope, account_id, conversation, key[3])):
                    result['duplicates'] += 1
                    continue
                if recent >= self.capacity['max_inbound_per_hour']:
                    raise CapacityError('Inbound rate bound reached')
                recent += 1
                stamp = event.get('timestamp')
                # The customer-service window runs from when the customer wrote,
                # not when a (possibly retried) webhook reached us.
                seen = min(now, float(stamp)) if isinstance(stamp, str) and stamp.isdigit() else now
                data = dict(account_id=account_id, bot_id=bot_id, conversation_id=conversation, event_id=key[3],
                            text=body or '', origin='inbound', sender=address,
                            # Video and stickers stay explicitly unsupported.
                            attachments=[self._attachment(event['type'], media)] if media and event['type'] not in ('video', 'sticker') else [],
                            provider_timestamp=event.get('timestamp') if isinstance(event.get('timestamp'), str) else None,
                            id=uuid.uuid4().hex, status='received', received_at=now)
                if event.get('type') != 'text' and not data['attachments']:
                    # Never pretend content was read.
                    data['unsupported_type'] = str(event.get('type') or 'unknown')[:32]
                payload = json.dumps({k: data[k] for k in ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text', 'sender')}, sort_keys=True)
                db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                           (data['id'], *key, payload, json.dumps(data)))
                db.execute('''INSERT INTO conversation_addresses VALUES(?,?,?,?,?,?)
                    ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET last_seen=MAX(last_seen,excluded.last_seen)''',
                           (scope, account_id, conversation, address, seen, seen))
                result['stored'] += 1
                self._hd_inbound(db, scope, account_id, conversation, body or '', now)   # the help desk's rules
                if bot_id:
                    self._maybe_hold(db, scope, account_id, bot_id, conversation, address, now)
            db.execute('INSERT INTO ingress_audit(scope,account_id,event,at) VALUES(?,?,?,?)',
                       (scope, account_id, json.dumps(result, sort_keys=True), now))
        return result

    def _ingest_receipt(self, db, scope, account_id, event):
        provider_id, status, recipient = event.get('message_id'), event.get('status'), event.get('recipient_id')
        if not isinstance(provider_id, str) or status not in ('sent', 'delivered', 'read', 'failed'):
            return 0
        row = db.execute('SELECT data FROM outbox WHERE scope=? AND account_id=? AND provider_id=?',
                         (scope, account_id, provider_id)).fetchone()
        if not row or json.loads(row[0])['recipient'] != '+' + str(recipient):
            return 0
        return int(self._apply_receipt(db, scope, account_id, provider_id, status) is not None)
