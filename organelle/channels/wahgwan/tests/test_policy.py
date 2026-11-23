"""Send window, tenant pause, global kill switch and retention; fake clock, no network."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError

CUSTOMER = '1876' + '5550101'
CONVERSATION = 'wa:+' + CUSTOMER
DAY = 86400


def text(message_id, sender=CUSTOMER):
    return dict(event_type='inbound_message', message_id=message_id, **{'from': sender}, type='text', text='Hi')


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'other': dict(id='other', role='client', tenant_id='two', enabled=True),
                      'creator': dict(id='creator', role='developer', enabled=True),
                      'admin': dict(id='admin', role='admin', enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.clock = [1_000_000.0]
        for module in ('ingress', 'team', 'dispatch', 'config', 'policy', 'customers'):
            patcher = mock.patch('hub.%s.time.time' % module, lambda: self.clock[0])
            patcher.start(); self.addCleanup(patcher.stop)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='p'))
        self.store.ingest_whatsapp(self.account['id'], [text('in-1')])

    def queue(self, event, conversation=CONVERSATION):
        message = self.store.enqueue(self.owner, dict(account_id=self.account['id'], bot_id=self.bot['id'],
            conversation_id=conversation, event_id=event, text='AI draft'))
        return self.store.approve_send(self.owner, self.store.propose_send(self.owner, message['id'], '+' + CUSTOMER)['id'])

    def test_free_form_send_only_inside_the_24_hour_window(self):
        self.queue('e1')
        lease = self.store.claim_send(self.owner, 'worker')
        self.clock[0] += DAY + 1
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner, lease['lease_token'])
        with self.assertRaises(ConflictError):
            self.queue('e2')
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, action='open', version=0, reason='Help'))
        with self.assertRaises(ConflictError):
            self.store.human_reply(self.owner, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION, request_id='r1', text='Late'))
        self.store.ingest_whatsapp(self.account['id'], [text('in-2')])
        self.assertEqual(self.store.human_reply(self.owner, dict(bot_id=self.bot['id'], conversation_id=CONVERSATION,
            request_id='r2', text='Back in window'))['status'], 'approved')

    def test_tenant_pause_stops_admission_and_is_owner_scoped(self):
        operation = self.queue('e1')
        self.assertEqual(self.store.set_policy(self.owner, dict(paused=True))['paused'], True)
        self.assertIsNone(self.store.claim_send(self.owner, 'worker'))
        self.assertEqual(self.store.policy({'id':'other'})['paused'], False)
        self.store.set_policy(self.owner, dict(paused=False))
        lease = self.store.claim_send(self.owner, 'worker')
        self.store.set_policy(self.owner, dict(paused=True))
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner, lease['lease_token'])
        self.assertEqual(lease['id'], operation['id'])
        for bad in (dict(paused='yes'), dict(retention_days=7), dict(retention_days=4000), dict(tenant='two')):
            with self.assertRaises(ValueError):
                self.store.set_policy(self.owner, bad)

    def test_global_kill_switch_is_creator_only_and_stops_every_tenant(self):
        self.queue('e1')
        for actor in (self.owner, {'id':'admin'}):
            with self.assertRaises(PermissionError):
                self.store.set_global_kill(actor, True)
        self.store.set_global_kill({'id':'creator'}, True)
        self.assertTrue(self.store.policy(self.owner)['global_kill'])
        self.assertIsNone(self.store.claim_send(self.owner, 'worker'))
        self.store.set_global_kill({'id':'creator'}, False)
        self.assertIsNotNone(self.store.claim_send(self.owner, 'worker'))

    def test_retention_purges_only_settled_expired_conversations(self):
        self.store.set_policy(self.owner, dict(retention_days=30))
        self.store.ingest_whatsapp(self.account['id'], [text('in-b', sender='18765550102')])
        self.queue('e1', conversation='wa:+18765550102')
        lease = self.store.claim_send(self.owner, 'worker')
        self.store.mark_sending(self.owner, lease['lease_token'])
        self.store.settle_send(self.owner, lease['lease_token'], outcome='delivery_unknown')
        self.clock[0] += 29 * DAY
        self.assertEqual(self.store.purge_retention(self.owner), dict(purged=0, held=0, undated=0))
        self.clock[0] += 2 * DAY
        self.assertEqual(self.store.purge_retention(self.owner), dict(purged=1, held=1, undated=0))
        self.assertEqual([c['address'] for c in self.store.customers(self.owner, {})['customers']], ['+18765550102'])
        self.assertEqual(self.store.ingest_whatsapp(self.account['id'], [text('in-1')])['stored'], 0)
        self.assertEqual(self.store.purge_retention({'id':'other'}), dict(purged=0, held=0, undated=0))


if __name__ == '__main__':
    unittest.main()
