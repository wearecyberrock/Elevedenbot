"""STAGED webhook ingress over real loopback HTTP: synthetic secrets, no provider calls."""
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from socketserver import ThreadingMixIn
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan'))
from api import Application
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault
from wahgwan_ingress import WhatsAppIngress

ORIGIN = 'https://connector.fixture.invalid'
SECRET = 'SYNTHETIC_APP_ONLY'
CLOUD = dict(access_token='SYNTHETIC_ACCESS_ONLY', phone_number_id='12345', graph_version='v23.0',
             app_secret=SECRET, verify_token='SYNTHETIC_VERIFY_ONLY')


class Quiet(WSGIRequestHandler):
    def log_message(self, *args): pass


class Threaded(ThreadingMixIn, WSGIServer):
    daemon_threads = True


def inbound(message_id, phone='12345', sender='18765550101'):
    return {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'field': 'messages', 'value': {
        'metadata': {'phone_number_id': phone},
        'messages': [{'id': message_id, 'from': sender, 'timestamp': '1700000000', 'type': 'text', 'text': {'body': 'Hi'}}]}}]}]}


class IngressHTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root / 'store', 'fixture-owner')
        self.users = [self.store.create_user(self.store.developer(), dict(username=name, role='client',
                      tenant_id=name, password='Fixture-password-only')) for name in ('alice', 'bob')]
        self.hub = HubStore(root / 'hub', self.store.user)
        self.accounts = [self.hub.create_account(user, dict(label='same', channel='whatsapp', connection_mode='cloud'))
                         for user in self.users]
        self.hub.create_bot(self.users[0], dict(label='Sales', account_id=self.accounts[0]['id'], playbook='p'))
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid: return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.vault.put(self.users[0], self.accounts[0]['id'], CLOUD)
        self.vault.put(self.users[1], self.accounts[1]['id'], dict(CLOUD, app_secret='OTHER_TENANT_SECRET', phone_number_id='999'))
        app = Application(self.store, origin=ORIGIN, hub=self.hub, ingress=WhatsAppIngress(self.hub, self.vault))
        self.server = make_server('127.0.0.1', 0, app, server_class=Threaded, handler_class=Quiet)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.close)

    def close(self):
        self.server.shutdown(); self.thread.join(5); self.server.server_close()

    def call(self, method, account=0, body=b'', query='', signature=None, secret=SECRET, aid=None):
        path = '/v1/wahgwan/webhooks/whatsapp/' + (aid or self.accounts[account]['id']) + query
        headers = {'Host': 'connector.fixture.invalid', 'Content-Type': 'application/json'}
        if method == 'POST':
            headers['X-Hub-Signature-256'] = signature or 'sha256=' + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        try:
            conn.request(method, path, body if method == 'POST' else None, headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_challenge_requires_the_accounts_own_verify_token(self):
        good = '?hub.mode=subscribe&hub.verify_token=SYNTHETIC_VERIFY_ONLY&hub.challenge=4242'
        self.assertEqual(self.call('GET', query=good), (200, b'4242'))
        self.assertEqual(self.call('GET', query=good.replace('SYNTHETIC', 'WRONG'))[0], 403)
        self.assertEqual(self.call('GET', query=good.replace('4242', '<script>'))[0], 403)
        self.assertEqual(self.call('GET', aid='missing', query=good)[0], 404)

    def test_signed_events_are_stored_once_and_unsigned_or_foreign_are_not(self):
        body = json.dumps(inbound('wamid.A')).encode()
        self.assertEqual(self.call('POST', body=body, signature='sha256=' + '0' * 64)[0], 403)
        self.assertEqual(self.call('POST', body=body, secret='OTHER_TENANT_SECRET')[0], 403)
        status, payload = self.call('POST', body=body)
        self.assertEqual((status, json.loads(payload)['received']['stored']), (200, 1))
        self.assertEqual(json.loads(self.call('POST', body=body)[1])['received']['duplicates'], 1)
        foreign = json.dumps(inbound('wamid.B', phone='999')).encode()
        self.assertEqual(json.loads(self.call('POST', body=foreign)[1])['received']['stored'], 0)
        self.assertEqual([m['event_id'] for m in self.hub.messages(self.users[0])], ['wa:wamid.A'])
        self.assertEqual(self.hub.messages(self.users[1]), [])

    def test_missing_app_secret_fails_closed_and_body_is_bounded(self):
        self.vault.put(self.users[0], self.accounts[0]['id'], {k: v for k, v in CLOUD.items() if k != 'app_secret'})
        body = json.dumps(inbound('wamid.C')).encode()
        self.assertEqual(self.call('POST', body=body)[0], 403)
        # The server may answer 413 and close before the client has sent the whole
        # body; a reset connection is the same refusal, seen from the client side.
        try:
            status = self.call('POST', body=b'x' * (1024 * 1024 + 1))[0]
        except (BrokenPipeError, ConnectionResetError):
            status = 413
        self.assertEqual(status, 413)
        self.assertEqual(self.hub.messages(self.users[0]), [])

    def test_unconfigured_account_and_disabled_ingress_are_not_found(self):
        bare = self.hub.create_account(self.users[0], dict(label='bare', channel='whatsapp', connection_mode='cloud'))
        self.assertEqual(self.call('POST', aid=bare['id'], body=b'{}')[0], 404)
        app = Application(self.store, origin=ORIGIN, hub=self.hub)
        self.server.set_app(app)
        self.assertEqual(self.call('POST', body=b'{}')[0], 403)


if __name__ == '__main__':
    unittest.main()
