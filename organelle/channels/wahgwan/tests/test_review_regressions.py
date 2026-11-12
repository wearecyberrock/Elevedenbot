"""Regressions for the R15 integrated review findings; fake clock, no network."""
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError, CapacityError

CUSTOMER = '1876' + '5550101'
CONVERSATION = 'wa:+' + CUSTOMER
DAY = 86400


def text(message_id, sender=CUSTOMER, timestamp=None):
    return dict(event_type='inbound_message', message_id=message_id, **{'from': sender}, type='text', text='Hi',
                timestamp=timestamp)


class ReviewRegressionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'staff': dict(id='staff', role='staff', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.clock = [1_000_000.0]
        for module in ('ingress', 'team', 'dispatch', 'config', 'policy', 'customers'):
            patcher = mock.patch('hub.%s.time.time' % module, lambda: self.clock[0])
            patcher.start(); self.addCleanup(patcher.stop)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='p'))
        self.store.set_staff_grant(self.owner, dict(bot_id=self.bot['id'], user_id='staff', enabled=True))

    def ingest(self, *events):
        return self.store.ingest_whatsapp(self.account['id'], list(events))

    def claimed(self):
        opened = self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION,
            action='open', version=0, reason='Help'))
        return self.store.change_handoff({'id':'staff'}, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION,
            action='claim', version=opened['version'], reason='Mine'))

    def holds(self, status=None):
        return [d for d in self.store.deliveries(self.owner) if d.get('origin') == 'hold' and status in (None, d['status'])]

    def test_inbound_does_not_consume_pending_outbound_capacity(self):
        self.store.capacity['max_pending'] = 2
        for n in range(5):
            self.assertEqual(self.ingest(text('m%d' % n))['stored'], 1)
        self.claimed()
        self.assertEqual(self.store.human_reply({'id':'staff'}, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION,
            request_id='r1', text='Hi'))['status'], 'approved')

    def test_inbound_rate_bound_rejects_the_batch(self):
        self.store.capacity['max_inbound_per_hour'] = 2
        self.ingest(text('m1'), text('m2'))
        with self.assertRaises(CapacityError):
            self.ingest(text('m3'))
        self.clock[0] += 3601
        self.assertEqual(self.ingest(text('m3'))['stored'], 1)

    def test_owner_confirmed_staff_reply_counts_as_response_and_stops_holds(self):
        self.ingest(text('m1'))
        self.claimed()
        self.store.human_reply({'id':'staff'}, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, request_id='r1', text='Hi'))
        lease = self.store.claim_send(self.owner, 'worker')
        self.store.mark_sending(self.owner, lease['lease_token'])
        self.store.settle_send(self.owner, lease['lease_token'], outcome='delivery_unknown')
        self.store.confirm_unknown(self.owner, lease['id'], True)
        handoff = self.store.desk(self.owner)['handoffs'][0]
        self.assertEqual(handoff['status'], 'responded')
        self.clock[0] += 3600
        self.ingest(text('m2'))
        self.assertEqual(self.holds(), [])

    def test_holds_obey_pause_never_stack_and_expire(self):
        self.ingest(text('m1'))
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, action='open', version=0, reason='Help'))
        self.store.set_policy(self.owner, dict(paused=True))
        self.ingest(text('m2'))
        self.assertEqual(self.holds(), [])
        self.store.set_policy(self.owner, dict(paused=False))
        self.ingest(text('m3'))
        self.clock[0] += 3600
        self.ingest(text('m4'))
        self.assertEqual(len(self.holds('approved')), 1)
        self.clock[0] += 3600
        self.assertIsNone(self.store.claim_send(self.owner, 'worker'))
        self.assertEqual(self.holds('approved'), [])

    def test_resolve_cancels_unsent_replies_but_waits_for_in_flight(self):
        self.ingest(text('m1'))
        claimed = self.claimed()
        resolve = dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, action='resolve', version=claimed['version'], reason='Done')
        self.store.human_reply({'id':'staff'}, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, request_id='r1', text='Hi'))
        lease = self.store.claim_send(self.owner, 'worker')
        self.store.mark_sending(self.owner, lease['lease_token'])
        with self.assertRaises(ConflictError):
            self.store.change_handoff({'id':'staff'}, resolve)
        self.store.settle_send(self.owner, lease['lease_token'], outcome='provider_accepted', provider_message_id='w1')
        self.store.human_reply({'id':'staff'}, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, request_id='r2', text='Again'))
        self.clock[0] += DAY + 1
        self.assertFalse(self.store.change_handoff({'id':'staff'}, resolve)['ai_paused'])
        self.assertEqual(self.store.deliveries(self.owner)[-1]['status'], 'cancelled')

    def test_deletion_redacts_the_customer_from_audit_rows(self):
        self.ingest(text('m1'))
        self.claimed()
        self.store.correct_customer(self.owner, dict(account_id=self.account['id'], conversation_id=CONVERSATION, name='Ann'))
        self.store.delete_customer(self.owner, dict(account_id=self.account['id'], conversation_id=CONVERSATION, confirm='+' + CUSTOMER))
        db = sqlite3.connect(self.store.path)
        for table in ('team_audit', 'customer_audit', 'dispatch_audit', 'ingress_audit'):
            for row in db.execute('SELECT * FROM %s' % table):
                self.assertNotIn(CUSTOMER, json.dumps(row), table)
                self.assertNotIn('Ann', json.dumps(row), table)
        db.close()

    def test_window_uses_the_provider_message_time(self):
        late = str(int(self.clock[0] - 30 * 3600))
        self.ingest(text('m1', timestamp=late))
        message = self.store.enqueue(self.owner, dict(account_id=self.account['id'], bot_id=self.bot['id'],
            conversation_id=CONVERSATION, event_id='e1', text='AI draft'))
        with self.assertRaises(ConflictError):
            self.store.propose_send(self.owner, message['id'], '+' + CUSTOMER)
        self.ingest(text('m2', timestamp=str(int(self.clock[0] + 10 * DAY))))
        self.assertLessEqual(self.store.customers(self.owner, {})['customers'][0]['last_seen'], self.clock[0])

    def test_retention_covers_lanes_without_verified_ingress(self):
        self.store.set_policy(self.owner, dict(retention_days=30))
        self.store.enqueue(self.owner, dict(account_id=self.account['id'], bot_id=self.bot['id'],
            conversation_id='local-lane', event_id='e1', text='Local'))
        self.clock[0] += 31 * DAY
        self.assertEqual(self.store.purge_retention(self.owner)['purged'], 1)
        self.assertEqual(self.store.messages(self.owner), [])

    def test_checked_name_and_stage_can_be_cleared(self):
        self.ingest(text('m1'))
        target = dict(account_id=self.account['id'], conversation_id=CONVERSATION)
        self.store.correct_customer(self.owner, dict(target, name='Wrong', stage='won'))
        row = self.store.correct_customer(self.owner, dict(target, name=None, stage=None))
        self.assertEqual((row['name'], row['stage']), (None, None))


if __name__ == '__main__':
    unittest.main()
