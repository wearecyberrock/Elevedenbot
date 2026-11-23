"""Send coordinator over the real hub and vault with a recording fake HTTP client."""
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault
from wahgwan_sender import SendCoordinator
from wahgwan_connectors import transport

CLOUD = dict(access_token='SYNTHETIC_ACCESS_ONLY', phone_number_id='12345', graph_version='v23.0',
             app_secret='SYNTHETIC_APP_ONLY', verify_token='SYNTHETIC_VERIFY_ONLY')
CUSTOMER = '+' + '1876' + '5550101'


class FakeHTTP:
    def __init__(self):
        self.calls, self.responses = [], []

    def request(self, method, host, path, headers, body=None, timeout=None):
        self.calls.append(dict(method=method, host=host, path=path, body=json.loads(body) if body else None))
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


class SenderTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root / 'store', 'fixture-owner')
        self.owner = self.store.create_user(self.store.developer(), dict(username='alice', role='client',
                     tenant_id='alice', password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.owner, dict(label='Phone', channel='whatsapp', connection_mode='cloud'))
        self.bot = self.hub.create_bot(self.owner, dict(label='Sales', account_id=self.account['id'], playbook='p'))
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid: return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.vault.put(self.owner, self.account['id'], CLOUD)
        self.http = FakeHTTP()
        self.sender = SendCoordinator(self.hub, self.vault, worker_id='worker-1', http_client=self.http)

    def queue(self, event, conversation='chat', text='Approved text', account=None):
        account = account or self.account
        bot = self.bot if account is self.account else self.gmail_bot
        message = self.hub.enqueue(self.owner, dict(account_id=account['id'], bot_id=bot['id'],
            conversation_id=conversation, event_id=event, text=text))
        recipient = CUSTOMER if account['channel'] == 'whatsapp' else 'customer@example.com'
        operation = self.hub.propose_send(self.owner, message['id'], recipient)
        return self.hub.approve_send(self.owner, operation['id'])

    def status(self, identifier):
        return next(d['status'] for d in self.hub.deliveries(self.owner) if d['id'] == identifier)

    def accepted(self, wamid='wamid.OUT'):
        return 200, json.dumps({'messages': [{'id': wamid}]}).encode()

    def test_one_send_of_the_exact_approved_payload(self):
        operation = self.queue('e1')
        self.http.responses.append(self.accepted())
        self.assertEqual(self.sender.run_once(self.owner), dict(id=operation['id'], outcome='provider_accepted'))
        [call] = self.http.calls
        self.assertEqual((call['method'], call['host'], call['path']), ('POST', 'graph.facebook.com', '/v23.0/12345/messages'))
        self.assertEqual(call['body'], {'messaging_product': 'whatsapp', 'to': CUSTOMER[1:], 'type': 'text', 'text': {'body': 'Approved text'}})
        self.assertEqual(self.status(operation['id']), 'provider_accepted')
        self.assertIsNone(self.sender.run_once(self.owner))

    def test_uncertain_send_is_never_retried_and_blocks_its_conversation(self):
        first = self.queue('e1')
        second = self.queue('e2')
        other = self.queue('e3', conversation='other-chat')
        self.http.responses += [transport.TransportError('timeout', is_uncertain=True), self.accepted('wamid.2')]
        self.assertEqual(self.sender.run_once(self.owner)['outcome'], 'delivery_unknown')
        self.assertEqual(self.sender.run_once(self.owner)['id'], other['id'])
        self.assertIsNone(self.sender.run_once(self.owner))
        self.assertEqual(len(self.http.calls), 2)
        self.assertEqual((self.status(first['id']), self.status(second['id'])), ('delivery_unknown', 'approved'))

    def test_owner_confirmation_unblocks_without_resending(self):
        first = self.queue('e1')
        second = self.queue('e2')
        self.http.responses += [transport.TransportError('timeout', is_uncertain=True), self.accepted('wamid.2')]
        self.sender.run_once(self.owner)
        staff = self.store.create_user(self.store.developer(), dict(username='desk', role='staff', tenant_id='alice', password='Fixture-password-only'))
        with self.assertRaises(PermissionError):
            self.hub.confirm_unknown(staff, first['id'], True)
        with self.assertRaises(ValueError):
            self.hub.confirm_unknown(self.owner, first['id'], 'yes')
        self.assertEqual(self.hub.confirm_unknown(self.owner, first['id'], False)['status'], 'confirmed_not_delivered')
        with self.assertRaises(ValueError):
            self.hub.confirm_unknown(self.owner, first['id'], True)
        self.assertEqual(self.sender.run_once(self.owner), dict(id=second['id'], outcome='provider_accepted'))
        self.assertEqual(len(self.http.calls), 2)
        self.assertEqual(self.status(first['id']), 'confirmed_not_delivered')

    def test_definite_rejection_fails_and_the_conversation_continues(self):
        first = self.queue('e1')
        self.queue('e2')
        self.http.responses += [transport.TransportError('rejected', status_code=400), self.accepted()]
        self.assertEqual(self.sender.run_once(self.owner), dict(id=first['id'], outcome='failed'))
        self.assertEqual(self.sender.run_once(self.owner)['outcome'], 'provider_accepted')

    def test_credential_change_after_lease_sends_nothing(self):
        operation = self.queue('e1')
        original = self.hub.mark_sending
        def rotate_then_mark(actor, token):
            self.vault.put(self.owner, self.account['id'], dict(CLOUD, access_token='ROTATED_SYNTHETIC'))
            return original(actor, token)
        self.hub.mark_sending = rotate_then_mark
        self.assertEqual(self.sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(self.http.calls, [])

    def test_handoff_after_lease_denies_admission_without_network(self):
        operation = self.queue('e1')
        original = self.hub.mark_sending
        def handoff_then_mark(actor, token):
            self.hub.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id='chat',
                action='open', version=0, reason='Customer asked for a person'))
            return original(actor, token)
        self.hub.mark_sending = handoff_then_mark
        self.assertEqual(self.sender.run_once(self.owner), dict(id=operation['id'], outcome='not_admitted'))
        self.assertEqual(self.http.calls, [])
        self.assertEqual(self.status(operation['id']), 'cancelled')

    def test_missing_credential_fails_without_network(self):
        operation = self.queue('e1')
        self.vault.delete(self.owner, self.account['id'])
        self.assertEqual(self.sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(self.http.calls, [])

    def test_gmail_verifies_the_mailbox_before_sending(self):
        gmail = self.hub.create_account(self.owner, dict(label='Mail', channel='gmail', connection_mode='oauth'))
        self.gmail_bot = self.hub.create_bot(self.owner, dict(label='Mail bot', account_id=gmail['id'], playbook='p'))
        self.vault.put(self.owner, gmail['id'], dict(access_token='SYNTHETIC_GMAIL', refresh_token='SYNTHETIC_REFRESH',
                       email='shop@example.com', expires_at=int(time.time()) + 3600))
        operation = self.queue('m1', account=gmail)
        self.http.responses += [(200, json.dumps({'emailAddress': 'someone-else@example.com'}).encode())]
        self.assertEqual(self.sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual([c['method'] for c in self.http.calls], ['GET'])
        second = self.queue('m2', conversation='mail-2', account=gmail)
        self.http.responses += [(200, json.dumps({'emailAddress': 'shop@example.com'}).encode()), (200, b'{"id":"gm-1"}')]
        self.assertEqual(self.sender.run_once(self.owner), dict(id=second['id'], outcome='provider_accepted'))
        self.vault.put(self.owner, gmail['id'], dict(access_token='SYNTHETIC_GMAIL', refresh_token='SYNTHETIC_REFRESH',
                       email='shop@example.com', expires_at=int(time.time()) - 1))
        third = self.queue('m3', conversation='mail-3', account=gmail)
        calls = len(self.http.calls)
        self.assertEqual(self.sender.run_once(self.owner), dict(id=third['id'], outcome='failed'))
        self.assertEqual(len(self.http.calls), calls)


if __name__ == '__main__':
    unittest.main()
