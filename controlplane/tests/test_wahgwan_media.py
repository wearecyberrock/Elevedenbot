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
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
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

    def test_revocation_after_download_cannot_store_bytes(self):
        for revoke in ('actor', 'delete', 'rotate'):
            with self.subTest(revoke=revoke):
                self.setUp()
                original = self.hub.store_media
                def store(*args, **kwargs):
                    if revoke == 'actor':
                        self.store.set_enabled(self.store.developer(), self.owner['id'], False)
                    elif revoke == 'delete':
                        self.vault.delete(self.owner, self.account['id'])
                    else:
                        self.vault.put(self.owner, self.account['id'], dict(CLOUD, access_token='ROTATED'))
                    return original(*args, **kwargs)
                self.hub.store_media = store
                result, http = self.run_with(self.meta(), (200, JPEG))
                self.assertEqual(result['outcome'], 'credential_unavailable')
                self.assertEqual(len(http.calls), 2)
                self.store.set_enabled(self.store.developer(), self.owner['id'], True)
                self.assertNotEqual(self.attachment()['status'], 'stored')
                self.assertFalse(list((self.hub.root / 'media').rglob('*')))

    def test_foreign_actor_cannot_claim_or_fail_media(self):
        other = self.store.create_user(self.store.developer(), dict(username='bob', role='client', tenant_id='other', password='Fixture-password-only'))
        result = MediaFetcher(self.hub, self.vault, http_client=FakeHTTP()).run_once(other, self.account['id'])
        self.assertEqual(result['outcome'], 'credential_unavailable')
        self.assertEqual(self.attachment()['status'], 'pending')
        self.assertEqual(len(self.hub.pending_media(self.account['id'])), 1)

    def test_revocation_during_real_sqlite_lock_wait_is_fenced(self):
        import sqlite3
        import threading
        from unittest.mock import patch
        for change in ('actor', 'tenant', 'delete', 'rotate'):
            with self.subTest(change=change):
                self.setUp()
                downloaded, proceed, waiting, done = (threading.Event() for _ in range(4))
                results, errors = [], []
                original_store = self.hub.store_media
                def store(*args, **kwargs):
                    downloaded.set()
                    if not proceed.wait(5):
                        raise AssertionError('fixture barrier timed out')
                    return original_store(*args, **kwargs)
                self.hub.store_media = store
                def run():
                    try:
                        results.append(self.run_with(self.meta(), (200, JPEG))[0])
                    except BaseException as error:
                        errors.append(error)
                    finally:
                        done.set()
                worker = threading.Thread(target=run)
                worker.start()
                blocker = None
                try:
                    self.assertTrue(downloaded.wait(5))
                    path = self.store.db_path if change in ('actor', 'tenant') else self.vault.path
                    blocker = sqlite3.connect(path, timeout=5)
                    blocker.execute('BEGIN IMMEDIATE')
                    if change == 'actor':
                        blocker.execute('UPDATE users SET enabled=0 WHERE id=?', (self.owner['id'],))
                    elif change == 'tenant':
                        blocker.execute('UPDATE users SET tenant_id=? WHERE id=?', ('other', self.owner['id']))
                    elif change == 'delete':
                        blocker.execute('DELETE FROM credentials')
                        blocker.execute('UPDATE configuration_revisions SET revision=revision+1')
                    else:
                        # Same ciphertext with an advanced revision is still a
                        # revoked original credential snapshot (ABA protection).
                        blocker.execute('UPDATE configuration_revisions SET revision=revision+1')
                    connect = sqlite3.connect
                    def traced(database, *args, **kwargs):
                        db = connect(database, *args, **kwargs)
                        target = str(database) == str(self.store.db_path) if change in ('actor', 'tenant') else 'credentials.sqlite3' in str(database)
                        if threading.current_thread() is worker and target:
                            db.set_trace_callback(lambda sql: waiting.set() if sql == 'BEGIN IMMEDIATE' else None)
                        return db
                    with patch.object(sqlite3, 'connect', traced):
                        proceed.set()
                        self.assertTrue(waiting.wait(5), 'worker did not reach the held SQLite lock')
                        self.assertFalse(done.wait(0.05), 'commit escaped a held authority lock')
                        blocker.commit()
                        worker.join(5)
                    self.assertFalse(worker.is_alive())
                    self.assertEqual(errors, [])
                    self.assertEqual(results[0]['outcome'], 'credential_unavailable')
                    self.assertFalse((self.hub.root / 'media').exists())
                    from contextlib import closing
                    with closing(connect(self.hub.path)) as db:
                        attachment = json.loads(db.execute('SELECT data FROM messages').fetchone()[0])['attachments'][0]
                    self.assertEqual(attachment['status'], 'failed')
                finally:
                    proceed.set()
                    if blocker is not None:
                        blocker.close()
                    worker.join(5)

    def test_final_hub_lock_wait_pins_authority_and_rechecks_account(self):
        import sqlite3
        import threading
        from contextlib import closing
        from unittest.mock import patch
        for reconfigure in (False, True):
            with self.subTest(reconfigure=reconfigure):
                self.setUp()
                downloaded, proceed, waiting = (threading.Event() for _ in range(3))
                results, errors = [], []
                original_store = self.hub.store_media
                def store(*args, **kwargs):
                    downloaded.set()
                    if not proceed.wait(5):
                        raise AssertionError('fixture barrier timed out')
                    return original_store(*args, **kwargs)
                self.hub.store_media = store
                def run():
                    try:
                        results.append(self.run_with(self.meta(), (200, JPEG))[0])
                    except BaseException as error:
                        errors.append(error)
                worker = threading.Thread(target=run)
                worker.start()
                blocker = None
                try:
                    self.assertTrue(downloaded.wait(5))
                    blocker = sqlite3.connect(self.hub.path)
                    blocker.execute('BEGIN IMMEDIATE')
                    if reconfigure:
                        account = json.loads(blocker.execute('SELECT data FROM accounts').fetchone()[0])
                        account['connection_mode'] = 'qr'
                        blocker.execute('UPDATE accounts SET data=?', (json.dumps(account),))
                    connect = sqlite3.connect
                    def traced(database, *args, **kwargs):
                        db = connect(database, *args, **kwargs)
                        if threading.current_thread() is worker and str(database) == str(self.hub.path):
                            db.set_trace_callback(lambda sql: waiting.set() if sql == 'BEGIN IMMEDIATE' else None)
                        return db
                    with patch.object(sqlite3, 'connect', traced):
                        proceed.set()
                        self.assertTrue(waiting.wait(5))
                        # These are real concurrent SQLite writers, not checks
                        # called before the final hub lock acquisition.
                        for path in (self.store.db_path, self.vault.path):
                            with closing(connect(path, timeout=0)) as db:
                                with self.assertRaisesRegex(sqlite3.OperationalError, 'locked'):
                                    db.execute('BEGIN IMMEDIATE')
                        blocker.commit()
                        worker.join(5)
                    self.assertFalse(worker.is_alive())
                    self.assertEqual(errors, [])
                    self.assertEqual(results[0]['outcome'], 'credential_unavailable' if reconfigure else 'stored')
                    self.assertEqual((self.hub.root / 'media').exists(), not reconfigure)
                finally:
                    proceed.set()
                    if blocker is not None:
                        blocker.close()
                    worker.join(5)

    def test_malformed_metadata_url_is_terminal(self):
        for url in ('https://lookaside.fbsbx.com:invalid/whatsapp_business/attachments/?mid=1',
                    'https://[lookaside.fbsbx.com/x', 42, {'unexpected': 'object'}):
            with self.subTest(url=url):
                self.setUp()
                result, http = self.run_with(self.meta(url=url))
                self.assertEqual(result['outcome'], 'download_failed')
                self.assertEqual(len(http.calls), 1)
                self.assertEqual(self.attachment()['status'], 'failed')
                self.assertIsNone(self.run_with()[0])

    def test_missing_credential_fails_without_network(self):
        self.vault.delete(self.owner, self.account['id'])
        result, http = self.run_with()
        self.assertEqual((result['outcome'], http.calls), ('credential_unavailable', []))


if __name__ == '__main__':
    unittest.main()
