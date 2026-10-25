"""Media fetcher over the real hub and vault with a recording fake HTTP client."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault
from wahgwan_media import MediaFetcher
from wahgwan_connectors import transport

CLOUD = dict(access_token='SYNTHETIC_ACCESS_ONLY', phone_number_id='12345', graph_version='v23.0')
JPEG = b'\xff\xd8\xff\xe0' + b'fixture' * 20


class FakeHTTP:
    def __init__(self, *responses):
        self.calls, self.responses = [], list(responses)

    def request(self, method, host, path, headers, body=None, timeout=None, max_bytes=None):
        self.calls.append((host, path, max_bytes))
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


class FetcherTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root / 'store', 'fixture-owner')
        self.owner = self.store.create_user(self.store.developer(), dict(username='alice', role='client',
                     tenant_id='alice', password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.owner, dict(label='Phone', channel='whatsapp', connection_mode='cloud'))
        self.hub.create_bot(self.owner, dict(label='Sales', account_id=self.account['id'], playbook='p'))
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid: return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.vault.put(self.owner, self.account['id'], CLOUD)
        self.hub.ingest_whatsapp(self.account['id'], [dict(event_type='inbound_message', message_id='wamid.A',
            **{'from': '18765550101'}, type='image', text=None,
            media=dict(id='media-1', mime_type='image/jpeg', sha256=hashlib.sha256(JPEG).hexdigest(), caption='Receipt'))])

    def meta(self, **changes):
        body = dict(id='media-1', url='https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1', mime_type='image/jpeg', file_size=len(JPEG))
        body.update(changes)
        return 200, json.dumps(body).encode()

    def attachment(self):
        return self.hub.messages(self.owner)[0]['attachments'][0]

    def run_with(self, *responses):
        http = FakeHTTP(*responses)
        return MediaFetcher(self.hub, self.vault, http_client=http).run_once(self.owner, self.account['id']), http

    def test_verified_download_is_stored_with_bounded_read(self):
        result, http = self.run_with(self.meta(), (200, JPEG))
        self.assertEqual(result['outcome'], 'stored')
        self.assertEqual(http.calls[0][:2], ('graph.facebook.com', '/v23.0/media-1'))
        self.assertEqual(http.calls[1], ('lookaside.fbsbx.com', '/whatsapp_business/attachments/?mid=1', self.hub.max_media_bytes))
        self.assertEqual(self.attachment()['status'], 'stored')
        self.assertIsNone(self.run_with()[0])

    def test_foreign_url_host_is_never_fetched(self):
        for url in ('https://evil.example/x', 'http://lookaside.fbsbx.com/x', 'https://lookaside.fbsbx.com:8443/x', 'https://user@lookaside.fbsbx.com/x'):
            with self.subTest(url=url):
                self.setUp()
                result, http = self.run_with(self.meta(url=url))
                self.assertEqual((result['outcome'], len(http.calls)), ('download_failed', 1))
                self.assertEqual(self.attachment()['status'], 'failed')

    def test_oversize_mismatch_and_tampering_fail_explicitly(self):
        cases = [((self.meta(file_size=10**9),), 'too_large', 1),
                 ((self.meta(id='media-other'),), 'download_failed', 1),
                 ((self.meta(), (200, JPEG + b'x')), 'hash_mismatch', 2),
                 ((self.meta(mime_type='image/png'), (200, JPEG)), 'type_mismatch', 2),
                 ((self.meta(), transport.TransportError('Response size exceeded safe limit')), 'too_large', 2),
                 ((transport.TransportError('timeout', is_uncertain=True),), 'download_failed', 1)]
        for responses, outcome, calls in cases:
            with self.subTest(outcome=outcome):
                self.setUp()
                result, http = self.run_with(*responses)
                self.assertEqual((result['outcome'], len(http.calls)), (outcome, calls))
                self.assertEqual(self.attachment()['status'], 'failed')
                self.assertIsNone(self.run_with()[0])

    def test_missing_credential_fails_without_network(self):
        self.vault.delete(self.owner, self.account['id'])
        result, http = self.run_with()
        self.assertEqual((result['outcome'], http.calls), ('credential_unavailable', []))


if __name__ == '__main__':
    unittest.main()
