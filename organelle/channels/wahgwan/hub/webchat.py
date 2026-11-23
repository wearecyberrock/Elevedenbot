"""Web chat: a chat bubble a business puts on its own website.

A visitor's browser makes a random visitor id (unguessable, 22 to 64 characters)
and keeps it; that id is the conversation. The visitor can only post to and read
their own conversation on a webchat account that the owner switched on. Messages
land in the same inbox as WhatsApp (conversation "web:<visitor>"), with the same
duplicate checks, inbound rate bound, audit, holds and handoffs.

Delivery has no provider: a reply is "delivered" when it is stored for the widget,
so the poll settles approved replies for that conversation. Replies waiting for
approval, cancelled or held never reach the visitor.
"""
import json
import re
import time
import uuid
from typing import Any

VISITOR = re.compile(r'[A-Za-z0-9_-]{22,64}')
CLIENT_ID = re.compile(r'[A-Za-z0-9_-]{8,64}')
ORIGIN = re.compile(r'https?://[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?')   # a website's origin, safe to put in a CSP
SHOWN = ('approved', 'leased', 'sending', 'provider_accepted', 'sent', 'delivered', 'read', 'confirmed_delivered')


class WebchatMethods:
    _tx: Any
    _ingress_account: Any
    _routed_bot: Any
    _tombstoned: Any
    _maybe_hold: Any
    _hd_inbound: Any
    _dispatch_event: Any
    capacity: dict

    def _webchat_account(self, db, account_id):
        scope, account = self._ingress_account(db, account_id, 'webchat')
        if account.get('webchat_enabled') is False:
            raise LookupError('Account unavailable')
        return scope, account

    def webchat_origin_allowed(self, account_id, origin):
        """The owner may limit which websites can carry the bubble; no list means any site."""
        with self._tx() as db:
            _, account = self._webchat_account(db, account_id)
        allowed = account.get('webchat_origins') or []
        return not allowed or origin in allowed

    def webchat_frame(self, account_id):
        """What the chat page inside Chatwoot's website SDK needs: the websites that may frame it.

        limited False: no list, so any site may (as webchat_origin_allowed). limited True: only these origins; a list
        whose entries are all malformed allows none, never any."""
        with self._tx() as db:
            _, account = self._webchat_account(db, account_id)
        listed = account.get('webchat_origins') or []
        origins = [o for o in listed if isinstance(o, str) and ORIGIN.fullmatch(o)]
        return dict(origins=origins, limited=bool(listed))

    def webchat_post(self, account_id, visitor, text, client_id, name=None):
        from . import CapacityError
        if not isinstance(visitor, str) or not VISITOR.fullmatch(visitor):
            raise ValueError('Invalid visitor')
        if not isinstance(client_id, str) or not CLIENT_ID.fullmatch(client_id):
            raise ValueError('Invalid message id')
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 2000:
            raise ValueError('Message must be 1 to 2000 characters')
        if name is not None and (not isinstance(name, str) or len(name) > 80):
            raise ValueError('Invalid name')
        now = time.time()
        with self._tx() as db:
            scope, _ = self._webchat_account(db, account_id)
            bot_id = self._routed_bot(db, scope, account_id)
            conversation = 'web:' + visitor
            key = (scope, account_id, conversation, 'web:' + client_id)
            if (db.execute('SELECT 1 FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?', key).fetchone()
                    or self._tombstoned(db, scope, account_id, conversation, key[3])):
                return dict(stored=False, duplicate=True)
            recent = db.execute('''SELECT COUNT(*) FROM messages WHERE scope=? AND json_extract(data,'$.origin')='inbound'
                AND json_extract(data,'$.received_at')>?''', (scope, now - 3600)).fetchone()[0]
            if recent >= self.capacity['max_inbound_per_hour']:
                raise CapacityError('Inbound rate bound reached')
            mine = db.execute('''SELECT COUNT(*) FROM messages WHERE scope=? AND account_id=? AND conversation_id=?
                AND json_extract(data,'$.origin')='inbound' AND json_extract(data,'$.received_at')>?''',
                              (scope, account_id, conversation, now - 60)).fetchone()[0]
            if mine >= 10:
                raise CapacityError('Too many messages; wait a minute')
            address = 'web:' + visitor
            data = dict(account_id=account_id, bot_id=bot_id, conversation_id=conversation, event_id=key[3],
                        text=text.strip(), origin='inbound', sender=address, attachments=[],
                        visitor_name=(name or '').strip()[:80] or None,
                        id=uuid.uuid4().hex, status='received', received_at=now)
            payload = json.dumps({k: data[k] for k in ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text', 'sender')}, sort_keys=True)
            db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                       (data['id'], *key, payload, json.dumps(data)))
            db.execute('''INSERT INTO conversation_addresses VALUES(?,?,?,?,?,?)
                ON CONFLICT(scope,account_id,conversation_id) DO UPDATE SET last_seen=MAX(last_seen,excluded.last_seen)''',
                       (scope, account_id, conversation, address, now, now))
            self._hd_inbound(db, scope, account_id, conversation, data['text'], now)   # the help desk's rules
            if bot_id:
                self._maybe_hold(db, scope, account_id, bot_id, conversation, address, now)
            db.execute('INSERT INTO ingress_audit(scope,account_id,event,at) VALUES(?,?,?,?)',
                       (scope, account_id, json.dumps({'webchat': 'stored'}), now))
        return dict(stored=True, duplicate=False)

    def webchat_poll(self, account_id, visitor, after=0):
        """The visitor's own conversation: what they wrote and the replies that may be shown."""
        if not isinstance(visitor, str) or not VISITOR.fullmatch(visitor):
            raise ValueError('Invalid visitor')
        if type(after) is not int or after < 0:
            raise ValueError('Invalid cursor')
        now = time.time()
        with self._tx() as db:
            scope, _ = self._webchat_account(db, account_id)
            conversation = 'web:' + visitor
            # Approved replies for this conversation are delivered by being stored here.
            for oid, in db.execute('''SELECT id FROM outbox WHERE scope=? AND account_id=? AND conversation_id=?
                                      AND status IN ('approved','leased','sending')''', (scope, account_id, conversation)).fetchall():
                db.execute("UPDATE outbox SET status='delivered',lease_token=NULL,updated_at=? WHERE id=?", (now, oid))
                self._dispatch_event(db, scope, oid, 'webchat_delivered')
            status = {m: s for m, s in db.execute('SELECT message_id,status FROM outbox WHERE scope=? AND account_id=? AND conversation_id=?',
                                                  (scope, account_id, conversation))}
            rows = db.execute('''SELECT seq,id,data FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND seq>?
                                 ORDER BY seq LIMIT 200''', (scope, account_id, conversation, after)).fetchall()
        out = []
        for seq, identifier, raw in rows:
            d = json.loads(raw)
            if d.get('origin') == 'inbound':
                out.append(dict(seq=seq, from_='you', text=d.get('text') or '', at=d.get('received_at')))
            elif status.get(identifier) in SHOWN or status.get(identifier) == 'delivered':
                out.append(dict(seq=seq, from_='business', text=d.get('text') or '', at=d.get('created_at')))
        for m in out:
            m['from'] = m.pop('from_')
        return dict(messages=out, cursor=rows[-1][0] if rows else after)
