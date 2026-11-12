"""Holding messages while staff wait: fake clock, verified ingress fixtures, no network."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore

CUSTOMER = '1876' + '5550101'
CONVERSATION = 'wa:+' + CUSTOMER


def text(message_id):
    return dict(event_type='inbound_message', phone_number_id='111', message_id=message_id,
                **{'from': CUSTOMER}, timestamp=None, type='text', text='Anyone there?')


class HoldingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'staff': dict(id='staff', role='staff', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sunrise Tours',account_id=self.account['id'],playbook='p'))
        self.clock = [100000.0]
        for target in ('hub.ingress.time.time','hub.team.time.time','hub.dispatch.time.time','hub.config.time.time'):
            patcher = mock.patch(target, lambda: self.clock[0])
            patcher.start(); self.addCleanup(patcher.stop)
        self.store.ingest_whatsapp(self.account['id'], [text('first')])

    def open(self, reason='Payment receipt question'):
        return self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'],conversation_id=CONVERSATION,
            action='open',version=0,reason=reason))

    def holds(self):
        return [d for d in self.store.deliveries(self.owner) if d.get('origin') == 'hold']

    def test_one_hold_per_interval_with_reference_and_none_for_duplicates(self):
        self.open()
        self.store.ingest_whatsapp(self.account['id'], [text('second'), text('second')])
        [hold] = self.holds()
        self.assertEqual((hold['status'],hold['recipient']),('approved','+'+CUSTOMER))
        self.assertRegex(hold['text'], r'^Thanks for your patience\. Your request is with the Sunrise Tours team \(ref EV-0101-[0-9A-Z]{1,3}\)\.')
        self.assertIn('payment receipt or transfer reference', hold['text'])
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.store.settle_send(self.owner,lease['lease_token'],outcome='provider_accepted',provider_message_id='wamid.H1')
        self.clock[0] += 599
        self.store.ingest_whatsapp(self.account['id'], [text('third')])
        self.assertEqual(len(self.holds()), 1)
        self.clock[0] += 1
        self.store.ingest_whatsapp(self.account['id'], [text('fourth')])
        self.assertEqual(len(self.holds()), 2)
        self.assertEqual(self.holds()[0]['text'], self.holds()[1]['text'])

    def test_hold_is_sendable_while_ai_paused_and_failure_is_not_delivery(self):
        self.open('Customer asked for a person')
        self.store.ingest_whatsapp(self.account['id'], [text('second')])
        lease = self.store.claim_send(self.owner,'worker')
        self.assertEqual(lease['origin'],'hold')
        self.assertNotIn('payment', lease['text'])
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.store.settle_send(self.owner,lease['lease_token'],outcome='failed')
        self.assertEqual(self.holds()[0]['status'],'failed')
        self.assertIsNone(self.store.desk(self.owner)['handoffs'][0]['first_reply_at'])

    def test_no_hold_once_staff_reply_is_pending_or_confirmed(self):
        self.store.set_staff_grant(self.owner, dict(bot_id=self.bot['id'],user_id='staff',enabled=True))
        opened = self.open()
        self.store.ingest_whatsapp(self.account['id'], [text('second')])
        self.store.change_handoff({'id':'staff'}, dict(bot_id=self.bot['id'],conversation_id=CONVERSATION,
            action='claim',version=opened['version'],reason='Mine'))
        self.assertEqual(self.holds()[0]['status'],'cancelled')
        self.store.human_reply({'id':'staff'}, dict(bot_id=self.bot['id'],conversation_id=CONVERSATION,
            request_id='r1',text='Here now'))
        self.clock[0] += 3600
        self.store.ingest_whatsapp(self.account['id'], [text('third')])
        self.assertEqual(len(self.holds()), 1)
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.store.settle_send(self.owner,lease['lease_token'],outcome='provider_accepted',provider_message_id='wamid.H')
        self.clock[0] += 3600
        self.store.ingest_whatsapp(self.account['id'], [text('fourth')])
        self.assertEqual(len(self.holds()), 1)

    def test_owner_controls_wording_interval_and_switch(self):
        config = self.store.bot_config(self.owner,self.bot['id'])
        for bad in (dict(hold_minutes=0),dict(hold_minutes=1441),dict(hold_text='x'*1001),dict(hold_enabled='on')):
            with self.assertRaises(ValueError):
                self.store.update_bot_settings(self.owner,self.bot['id'],dict(revision=config['revision'],**bad))
        config = self.store.update_bot_settings(self.owner,self.bot['id'],dict(revision=config['revision'],
            hold_minutes=1,hold_text='Hold on, ref {ref}. {unknown}'))
        self.open()
        self.store.ingest_whatsapp(self.account['id'], [text('second')])
        self.assertRegex(self.holds()[0]['text'], r'^Hold on, ref EV-0101-[0-9A-Z]+\. \{unknown\}$')
        self.store.update_bot_settings(self.owner,self.bot['id'],dict(revision=config['revision'],hold_enabled=False))
        self.clock[0] += 120
        self.store.ingest_whatsapp(self.account['id'], [text('third')])
        self.assertEqual(len(self.holds()), 1)

    def test_no_hold_without_open_handoff_or_when_bot_disabled(self):
        self.store.ingest_whatsapp(self.account['id'], [text('second')])
        self.assertEqual(self.holds(), [])
        config = self.store.bot_config(self.owner,self.bot['id'])
        self.store.update_bot_settings(self.owner,self.bot['id'],dict(revision=config['revision'],enabled=False))
        self.open()
        self.store.ingest_whatsapp(self.account['id'], [text('third')])
        self.assertEqual(self.holds(), [])

    def test_resolve_cancels_unsent_hold(self):
        opened = self.open()
        self.store.ingest_whatsapp(self.account['id'], [text('second')])
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'],conversation_id=CONVERSATION,
            action='resolve',version=opened['version'],reason='Done'))
        self.assertEqual(self.holds()[0]['status'],'cancelled')


if __name__ == '__main__':
    unittest.main()
