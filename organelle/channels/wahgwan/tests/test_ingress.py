"""Verified inbound routing into the hub; events are pre-verified fixtures, no network."""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, CapacityError

CUSTOMER = '1876' + '5550101'


def text(message_id, sender=CUSTOMER, body='Hello'):
    return dict(event_type='inbound_message', phone_number_id='111', message_id=message_id,
                **{'from': sender}, timestamp=None, type='text', text=body)


class IngressTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, role='client', tenant_id=name, enabled=True) for name in ('owner','other')}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='p'))

    def ingest(self, *events, account=None):
        return self.store.ingest_whatsapp((account or self.account)['id'], list(events))

    def test_inbound_is_routed_deduplicated_and_addressed(self):
        self.assertEqual(self.ingest(text('wamid.A'), text('wamid.A'))['stored'], 1)
        self.assertEqual(self.ingest(text('wamid.A'))['duplicates'], 1)
        [message] = self.store.messages(self.owner)
        self.assertEqual((message['bot_id'],message['conversation_id'],message['sender']),
                         (self.bot['id'],'wa:+'+CUSTOMER,'+'+CUSTOMER))
        self.assertEqual((message['origin'],message['text'],message['status']),('inbound','Hello','received'))
        self.assertEqual(self.store.messages({'id':'other'}), [])

    def test_unsupported_media_is_explicit_and_bad_senders_are_dropped(self):
        image = dict(text('wamid.B'), type='image', text=None)
        result = self.ingest(image, text('wamid.C', sender='+1'), text('wamid.D', sender='abc'), dict(text('wamid.E'), message_id=None))
        self.assertEqual((result['stored'],result['rejected']),(1,3))
        [message] = self.store.messages(self.owner)
        self.assertEqual((message['text'],message['unsupported_type']),('','image'))

    def test_other_tenant_account_ids_cannot_be_reached_by_label(self):
        foreign = self.store.create_account({'id':'other'}, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.ingest(text('wamid.F'), account=foreign)
        self.assertEqual(self.store.messages(self.owner), [])
        self.assertEqual(len(self.store.messages({'id':'other'})), 1)
        with self.assertRaises(LookupError):
            self.store.ingest_whatsapp('missing', [text('wamid.G')])
        gmail = self.store.create_account(self.owner, dict(label='Mail',channel='gmail',connection_mode='oauth'))
        with self.assertRaises(LookupError):
            self.ingest(text('wamid.H'), account=gmail)

    def test_without_bot_inbound_is_kept_unrouted(self):
        bare = self.store.create_account(self.owner, dict(label='Spare',channel='whatsapp',connection_mode='cloud'))
        self.assertEqual(self.ingest(text('wamid.I'), account=bare)['stored'], 1)
        unrouted = [m for m in self.store.messages(self.owner) if m['account_id']==bare['id']]
        self.assertIsNone(unrouted[0]['bot_id'])

    def test_capacity_rejects_the_whole_batch_for_provider_retry(self):
        self.store.capacity['max_inbound_per_hour'] = 1
        with self.assertRaises(CapacityError):
            self.ingest(text('wamid.J'), text('wamid.K'))
        self.assertEqual(self.store.messages(self.owner), [])

    def test_receipts_are_monotonic_and_bound_to_recipient(self):
        message = self.store.enqueue(self.owner, dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='wa:+'+CUSTOMER,event_id='seed',text='AI draft'))
        operation = self.store.propose_send(self.owner,message['id'],'+'+CUSTOMER)
        self.store.approve_send(self.owner,operation['id'])
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.store.settle_send(self.owner,lease['lease_token'],outcome='provider_accepted',provider_message_id='wamid.OUT')
        receipt = lambda status, recipient=CUSTOMER: dict(event_type='receipt', phone_number_id='111',
            message_id='wamid.OUT', recipient_id=recipient, status=status, timestamp='1')
        self.assertEqual(self.ingest(receipt('delivered', '18765550199'))['receipts'], 0)
        self.ingest(receipt('read'), receipt('delivered'), receipt('failed'))
        self.assertEqual(self.store.deliveries(self.owner)[0]['status'], 'read')
        self.assertEqual(self.ingest(dict(receipt('sent'), message_id='wamid.UNKNOWN'))['receipts'], 0)

    def test_verified_address_replaces_first_reply_pin(self):
        self.ingest(text('wamid.L'))
        conversation = 'wa:+'+CUSTOMER
        opened = self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'],conversation_id=conversation,
            action='open',version=0,reason='Needs a person'))
        self.assertEqual(opened['customer'], '+'+CUSTOMER)
        reply = self.store.human_reply(self.owner, dict(bot_id=self.bot['id'],conversation_id=conversation,
            request_id='r1',text='Owner here'))
        self.assertEqual(reply['recipient'], '+'+CUSTOMER)
        with self.assertRaises(ValueError):
            self.store.human_reply(self.owner, dict(bot_id=self.bot['id'],conversation_id=conversation,
                request_id='r2',text='Elsewhere',recipient='+18765550199'))


if __name__ == '__main__':
    unittest.main()
