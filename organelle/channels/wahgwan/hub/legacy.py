"""Copy a legacy bot's conversation history into a client workspace.

Operator-run import only. Records keep their original time and are marked
`imported`; customer names arrive as imported facts and never replace a name
the owner has checked. Event keys are content hashes, so a rerun stores
nothing twice, and deleted customers stay deleted.
"""
import hashlib
import json
import re
import uuid
from typing import Any

ROLES = {'customer': 'inbound', 'bot': 'legacy_reply', 'staff': 'legacy_reply'}
CONVERSATION = re.compile(r'wa:\+[1-9][0-9]{7,14}|wa-lid:[0-9]{5,20}')
ADDRESS = re.compile(r'\+[1-9][0-9]{7,14}|lid:[0-9]{5,20}')


class LegacyImportMethods:
    _tx: Any
    _scope: Any
    _dispatch_scope: Any
    _account: Any
    _bot_row: Any
    _tombstoned: Any
    _text: Any

    def import_history(self, actor, *, account_id, bot_id, conversation_id, address, name, entries):
        if not isinstance(conversation_id, str) or not CONVERSATION.fullmatch(conversation_id):
            raise ValueError('Unsupported legacy conversation')
        if not isinstance(address, str) or not ADDRESS.fullmatch(address):
            raise ValueError('Unsupported legacy address')
        if name is not None:
            self._text(name, 120)
        if not isinstance(entries, list) or len(entries) > 5000:
            raise ValueError('Entries must be a bounded list')
        for entry in entries:
            if (not isinstance(entry, dict) or set(entry) != {'role', 'text', 'at'} or entry['role'] not in ROLES
                    or not isinstance(entry['text'], str) or len(entry['text']) > 65536
                    or type(entry['at']) not in (int, float) or not 0 < entry['at'] < 10**11):
                raise ValueError('Invalid legacy entry')
        scope = self._scope(actor)
        result = dict(stored=0, duplicates=0)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            self._account(db, scope, account_id)
            if self._bot_row(db, scope, bot_id).get('account_id') != account_id:
                raise LookupError('Bot unavailable')
            seen = [entry['at'] for entry in entries if entry['role'] == 'customer']
            for entry in sorted(entries, key=lambda e: e['at']):
                digest = hashlib.sha256(json.dumps([entry['role'], entry['at'], entry['text']]).encode()).hexdigest()
                event_id = 'legacy:' + digest[:40]
                key = (scope, account_id, conversation_id, event_id)
                if (db.execute('SELECT 1 FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?', key).fetchone()
                        or self._tombstoned(db, scope, account_id, conversation_id, event_id)):
                    result['duplicates'] += 1
                    continue
                origin = ROLES[entry['role']]
                data = dict(account_id=account_id, bot_id=bot_id, conversation_id=conversation_id, event_id=event_id,
                            text=entry['text'], origin=origin, id=uuid.uuid4().hex, status='imported', imported='legacy')
                data['received_at' if origin == 'inbound' else 'created_at'] = float(entry['at'])
                if origin == 'inbound':
                    data['sender'] = address
                payload = json.dumps({k: data.get(k) for k in ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text', 'sender')}, sort_keys=True)
                db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                           (data['id'], *key, payload, json.dumps(data)))
                result['stored'] += 1
            if result['stored'] and seen:
                db.execute('''INSERT INTO conversation_addresses VALUES(?,?,?,?,?,?)
                    ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET
                    first_seen=MIN(first_seen,excluded.first_seen), last_seen=MAX(last_seen,excluded.last_seen)''',
                           (scope, account_id, conversation_id, address, min(seen), max(seen)))
            if name and result['stored']:
                row = db.execute('SELECT data FROM customer_profiles WHERE scope=? AND account_id=? AND conversation_id=?',
                                 (scope, account_id, conversation_id)).fetchone()
                profile = json.loads(row[0]) if row else {}
                if profile.get('source') != 'owner_checked' and not profile.get('name'):
                    profile.update(name=name, source='imported_legacy')
                    db.execute('''INSERT INTO customer_profiles VALUES(?,?,?,?) ON CONFLICT(scope,account_id,conversation_id)
                        DO UPDATE SET data=excluded.data''', (scope, account_id, conversation_id, json.dumps(profile)))
        return result
