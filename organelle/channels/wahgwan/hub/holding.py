"""Holding message while a customer waits for staff (legacy instanceService
behaviour): fixed template, no inference, at most one per interval, none once a
staff reply is pending or confirmed. Sent through the normal outbox lifecycle,
so a failed or uncertain send is never reported as delivered.
"""
import json
import uuid
from typing import Any

TEMPLATE = ('Thanks for your patience. Your request is with the {company} team (ref {ref}). '
            'A staff member will reply right here in this chat.')
PAYMENT = ' To speed things up, please send your payment receipt or transfer reference if you haven’t already.'
PAYMENT_WORDS = ('payment', 'receipt', 'paid', 'refund')


def _base36(number):
    digits = '0123456789abcdefghijklmnopqrstuvwxyz'
    text = ''
    while True:
        number, remainder = divmod(number, 36)
        text = digits[remainder] + text
        if not number:
            return text


class HoldingMethods:
    _bot_row: Any
    _lane_human: Any
    _dispatch_event: Any
    _handoff: Any
    _outbound_full: Any
    _policy_admits: Any
    _hd_away: Any

    @staticmethod
    def _hold_text(bot, handoff, ref):
        if bot['hold_text']:
            return bot['hold_text'].replace('{ref}', ref)
        payment = any(word in (handoff.get('reason') or '').lower() for word in PAYMENT_WORDS)
        return TEMPLATE.format(company=bot['label'], ref=ref) + (PAYMENT if payment else '')

    def _maybe_hold(self, db, scope, account_id, bot_id, conversation, address, now):
        handoff = self._handoff(db, scope, bot_id, conversation)
        if not handoff or not handoff['ai_paused'] or handoff.get('first_reply_at'):
            return
        bot = self._bot_row(db, scope, bot_id)
        if not bot['enabled'] or not bot['hold_enabled']:
            return
        if now - (handoff.get('last_hold_at') or 0) < bot['hold_minutes'] * 60:
            return
        if self._lane_human(db, scope, account_id, conversation, ('approved', 'leased', 'sending')):
            return
        if self._outbound_full(db, scope) or not self._policy_admits(db, scope, account_id, conversation):
            return
        # At most one outstanding hold per conversation.
        if any(json.loads(raw).get('origin') == 'hold' for raw, in db.execute(
                "SELECT data FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('approved','leased','sending')",
                (scope, account_id, conversation))):
            return
        ref = handoff.get('ref') or 'EV-' + address[-4:] + '-' + _base36(int((handoff.get('opened_at') or now) // 60))[-3:].upper()
        data = dict(account_id=account_id, bot_id=bot_id, conversation_id=conversation, recipient=address,
                    # Outside business hours the help desk's away message stands in for the usual one.
                    text=self._hd_away(db, scope, now, ref) or self._hold_text(bot, handoff, ref),
                    origin='hold', channel='whatsapp', connection_mode='cloud')
        message_id, identifier = uuid.uuid4().hex, uuid.uuid4().hex
        event = 'hold:' + identifier
        db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)',
                   (message_id, scope, account_id, conversation, event, json.dumps(data, sort_keys=True),
                    json.dumps(dict(data, id=message_id, event_id=event, attachments=[], status='holding'))))
        db.execute('INSERT INTO outbox(id,scope,message_id,account_id,conversation_id,status,data,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
                   (identifier, scope, message_id, account_id, conversation, 'approved', json.dumps(data), now, now))
        self._dispatch_event(db, scope, identifier, 'hold_approved')
        # Bookkeeping only: the handoff control version is unchanged.
        handoff.update(ref=ref, last_hold_at=now, hold_count=handoff.get('hold_count', 0) + 1)
        db.execute('UPDATE handoffs SET data=? WHERE scope=? AND bot_id=? AND conversation_id=?',
                   (json.dumps(handoff), scope, bot_id, conversation))

    def _cancel_holds(self, db, scope, account_id, conversation, now):
        rows = db.execute("SELECT id,data FROM outbox WHERE scope=? AND account_id=? AND conversation_id=? AND status IN ('approved','leased')",
                          (scope, account_id, conversation)).fetchall()
        for identifier, raw in rows:
            if json.loads(raw).get('origin') == 'hold':
                db.execute("UPDATE outbox SET status='cancelled',lease_until=NULL,updated_at=? WHERE id=?", (now, identifier))
                self._dispatch_event(db, scope, identifier, 'hold_superseded')
