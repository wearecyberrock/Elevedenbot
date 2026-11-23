"""OFFLINE Gmail refresh slices: canonical temporary stores, trusted fake I/O only."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from urllib.parse import parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault

APP = dict(client_id='OFFLINE_FIXTURE_CLIENT', client_secret='OFFLINE_FIXTURE_APP_SECRET')
OLD = dict(access_token='OFFLINE_OLD_ACCESS', refresh_token='OFFLINE_REFRESH',
           email='fixture@example.invalid', expires_at=1)


class TrustedFakeHTTP:
    """Only injected by these offline tests; never contacts a provider."""
    def __init__(self):
        self.calls = []
        self.responses = [(200, json.dumps(dict(access_token='OFFLINE_NEW_ACCESS',
            token_type='Bearer', expires_in=3600)).encode()),
            (200, b'{"emailAddress":"fixture@example.invalid"}')]
        self.hook = None

    def request(self, method, host, path, headers, body=None, **kwargs):
        self.calls.append((method, host, path, dict(headers), body, kwargs))
        if self.hook:
            self.hook()
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = Store(self.root / 'store', 'offline-fixture-owner')
        self.owner = self.store.create_user(self.store.developer(), dict(username='alice',
            role='client', tenant_id='alice', password='Offline-fixture-password'))
        self.hub = HubStore(self.root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.owner,
            dict(label='Offline mailbox', channel='gmail', connection_mode='oauth'))
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid:
                    return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(self.root / 'vault', self.store.user, account)
        self.aid = self.account['id']
        self.vault.put(self.owner, self.aid, OLD)
        self.http = TrustedFakeHTTP()

    def refresher(self):
        self.assertIsNotNone(importlib.util.find_spec('wahgwan_gmail_refresh'),
                             'Trusted Gmail refresher is not implemented')
        from wahgwan_gmail_refresh import GmailRefresher
        return GmailRefresher(self.vault, http_client=self.http, oauth_app=APP)

    def queue(self, event='offline-event'):
        bot = self.hub.create_bot(self.owner,
            dict(label='Offline mail bot', account_id=self.aid, playbook='fixture'))
        message = self.hub.enqueue(self.owner, dict(account_id=self.aid, bot_id=bot['id'],
            conversation_id='offline-thread', event_id=event, text='Offline approved text'))
        operation = self.hub.propose_send(self.owner, message['id'], 'recipient@example.invalid')
        return self.hub.approve_send(self.owner, operation['id'])

    def sender(self, refresher=True):
        import inspect
        from wahgwan_sender import SendCoordinator
        self.assertIn('gmail_refresher', inspect.signature(SendCoordinator).parameters,
                      'Sender has no trusted refresher seam')
        return SendCoordinator(self.hub, self.vault, worker_id='offline-worker',
            http_client=self.http, gmail_refresher=self.refresher() if refresher else None)

    def blocked_refresh(self, mutate):
        from concurrent.futures import ThreadPoolExecutor
        import threading
        arrived, release = threading.Event(), threading.Event()
        def barrier():
            if len(self.http.calls) == 1:
                arrived.set()
                if not release.wait(5):
                    raise RuntimeError('Offline fixture barrier expired')
        self.http.hook = barrier
        before = self.vault.snapshot(self.owner, self.aid)
        refresher = self.refresher()
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(refresher.refresh, self.owner, self.aid, before)
            try:
                self.assertTrue(arrived.wait(3))
                mutate()
            finally:
                release.set()
            with self.assertRaises((PermissionError, LookupError)):
                future.result(timeout=5)
        return before

    def test_disconnect_during_refresh_cannot_resurrect_configuration(self):
        self.blocked_refresh(lambda: self.vault.delete(self.owner, self.aid))
        self.assertIsNone(self.vault.snapshot(self.owner, self.aid)['config'])

    def test_reconfigure_during_refresh_preserves_the_new_config(self):
        newer = dict(OLD, access_token='OFFLINE_RECONFIGURED_ACCESS')
        self.blocked_refresh(lambda: self.vault.put(self.owner, self.aid, newer))
        self.assertEqual(self.vault.snapshot(self.owner, self.aid)['config'], newer)

    def test_revocation_during_refresh_never_saves_a_response(self):
        before = self.blocked_refresh(lambda: self.store.set_enabled(
            self.store.developer(), self.owner['id'], False))
        self.store.set_enabled(self.store.developer(), self.owner['id'], True)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_two_concurrent_refreshes_have_exactly_one_cas_winner(self):
        from concurrent.futures import ThreadPoolExecutor
        import threading
        from wahgwan_gmail_refresh import GmailRefresher
        barrier = threading.Barrier(2)
        clients = [TrustedFakeHTTP(), TrustedFakeHTTP()]
        for client in clients:
            def hook(client=client):
                if len(client.calls) == 1:
                    barrier.wait(timeout=5)
            client.hook = hook
        before = self.vault.snapshot(self.owner, self.aid)
        def attempt(client):
            try:
                return GmailRefresher(self.vault, http_client=client, oauth_app=APP).refresh(
                    self.owner, self.aid, before)
            except PermissionError:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, clients))
        winners = [item for item in results if item is not None]
        self.assertEqual(len(winners), 1)
        self.assertEqual(winners[0], self.vault.snapshot(self.owner, self.aid))
        self.assertEqual(winners[0]['revision'], before['revision'] + 1)
        self.assertEqual([len(c.calls) for c in clients], [2, 2])

    def test_sender_default_no_refresher_fails_closed_without_io(self):
        operation = self.queue()
        sender = self.sender(refresher=False)
        self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertIsNone(sender.run_once(self.owner))
        self.assertEqual(self.http.calls, [])

    def test_sender_transient_refresh_failure_never_retries_or_sends(self):
        operation = self.queue()
        self.http.responses = [TimeoutError('OFFLINE_EXCEPTION_SECRET')]
        before = self.vault.snapshot(self.owner, self.aid)
        sender = self.sender()
        self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertIsNone(sender.run_once(self.owner))
        self.assertEqual(len(self.http.calls), 1)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_sender_does_not_adopt_config_changed_after_refresh_commit(self):
        operation = self.queue()
        sender = self.sender()
        original = sender.gmail_refresher.refresh
        def reconfigure(actor, aid, snapshot):
            result = original(actor, aid, snapshot)
            self.vault.put(actor, aid, dict(OLD, access_token='OFFLINE_RECONFIGURED',
                                          expires_at=int(time.time()) + 3600))
            return result
        sender.gmail_refresher.refresh = reconfigure
        self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(len(self.http.calls), 2)

    def test_sender_credential_change_during_profile_fails_before_admission(self):
        operation = self.queue()
        self.http.responses += [(200, b'{"emailAddress":"fixture@example.invalid"}')]
        def change():
            if len(self.http.calls) == 3:
                self.vault.delete(self.owner, self.aid)
        self.http.hook = change
        def forbidden(*args):
            self.fail('Changed credential reached admission')
        self.hub.mark_sending = forbidden
        self.assertEqual(self.sender().run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(len(self.http.calls), 3)

    def test_wrong_mailbox_response_is_not_saved(self):
        self.http.responses[1] = (200, b'{"emailAddress":"other@example.invalid"}')
        before = self.vault.snapshot(self.owner, self.aid)
        with self.assertRaisesRegex(LookupError, '^Gmail refresh unavailable$'):
            self.refresher().refresh(self.owner, self.aid, before)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_approved_explicit_scope_is_accepted(self):
        from wahgwan_connectors import transport
        status, raw = self.http.responses[0]
        self.http.responses[0] = (status, json.dumps(dict(json.loads(raw),
            scope=' '.join(transport.GMAIL_MINIMAL_SCOPES))).encode())
        before = self.vault.snapshot(self.owner, self.aid)
        self.assertEqual(self.refresher().refresh(self.owner, self.aid, before)['revision'], before['revision'] + 1)

    def test_sender_valid_grant_never_invokes_refresher(self):
        self.vault.put(self.owner, self.aid, dict(OLD, expires_at=int(time.time()) + 3600))
        operation = self.queue()
        self.http.responses = [(200, b'{"emailAddress":"fixture@example.invalid"}'),
                               (200, b'{"id":"offline-valid-mail"}')]
        sender = self.sender()
        def forbidden(*args):
            self.fail('Unexpired grant must not trigger refresh')
        sender.gmail_refresher.refresh = forbidden
        self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='provider_accepted'))
        self.assertEqual([c[0] for c in self.http.calls], ['GET', 'POST'])

    def test_sender_rechecks_revision_after_refreshed_grant_admission(self):
        operation = self.queue()
        self.http.responses += [(200, b'{"emailAddress":"fixture@example.invalid"}')]
        mark = self.hub.mark_sending
        def changed(actor, token):
            result = mark(actor, token)
            self.vault.delete(actor, self.aid)
            return result
        self.hub.mark_sending = changed
        self.assertEqual(self.sender().run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(len(self.http.calls), 3)

    def test_refresh_selected_account_and_canonical_identity_cannot_be_forged(self):
        before = self.vault.snapshot(self.owner, self.aid)
        other = self.hub.create_account(self.owner,
            dict(label='Other offline mailbox', channel='gmail', connection_mode='oauth'))
        self.vault.put(self.owner, other['id'], dict(OLD, email='other@example.invalid'))
        with self.assertRaises(PermissionError):
            self.refresher().refresh(self.owner, other['id'], before)
        outsider = self.store.create_user(self.store.developer(), dict(username='bob',
            role='client', tenant_id='bob', password='Offline-fixture-password'))
        forged = dict(outsider, role='developer', tenant_id='alice')
        with self.assertRaises((PermissionError, LookupError)):
            self.refresher().refresh(forged, self.aid, before)
        self.assertEqual(self.http.calls, [])
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_provider_revoked_grant_is_sanitized_without_retry_or_persistence(self):
        self.http.responses = [(400, b'{"error":"invalid_grant","detail":"OFFLINE_PROVIDER_SECRET"}')]
        before = self.vault.snapshot(self.owner, self.aid)
        with self.assertRaisesRegex(LookupError, '^Gmail refresh unavailable$') as caught:
            self.refresher().refresh(self.owner, self.aid, before)
        import traceback
        formatted = ''.join(traceback.format_exception(caught.exception))
        self.assertNotIn('OFFLINE_PROVIDER_SECRET', formatted)
        self.assertNotIn(APP['client_secret'], formatted)
        self.assertEqual(len(self.http.calls), 1)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_sender_rechecks_expiry_after_admission_lock_wait(self):
        import types
        from unittest.mock import patch
        operation = self.queue()
        self.http.responses += [(200, b'{"emailAddress":"fixture@example.invalid"}'),
                                (200, b'{"id":"offline-mail-id"}')]
        clock = [time.time()]
        mark = self.hub.mark_sending
        def delayed(actor, token):
            result = mark(actor, token)
            clock[0] += 7200
            return result
        self.hub.mark_sending = delayed
        sender = self.sender()
        with patch('wahgwan_sender.time', types.SimpleNamespace(time=lambda: clock[0])):
            self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(len(self.http.calls), 3)

    def test_sender_refuses_grant_expiring_during_profile_before_admission(self):
        import types
        from unittest.mock import patch
        operation = self.queue()
        self.http.responses += [(200, b'{"emailAddress":"fixture@example.invalid"}'),
                                (200, b'{"id":"offline-mail-id"}')]
        clock = [time.time()]
        def delay():
            if len(self.http.calls) == 3:
                clock[0] += 7200
        self.http.hook = delay
        admitted = []
        mark = self.hub.mark_sending
        def record(actor, token):
            admitted.append(True)
            return mark(actor, token)
        self.hub.mark_sending = record
        sender = self.sender()
        with patch('wahgwan_sender.time', types.SimpleNamespace(time=lambda: clock[0])):
            self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='failed'))
        self.assertEqual(admitted, [])
        self.assertEqual(len(self.http.calls), 3)

    def test_sender_refreshes_expired_grant_and_uses_exact_new_snapshot(self):
        operation = self.queue()
        self.http.responses += [(200, b'{"emailAddress":"fixture@example.invalid"}'),
                                (200, b'{"id":"offline-mail-id"}')]
        before = self.vault.snapshot(self.owner, self.aid)
        mark = self.hub.mark_sending
        def admitted(actor, token):
            snapshot = self.vault.snapshot(actor, self.aid)
            self.assertEqual(snapshot['revision'], before['revision'] + 1)
            self.assertEqual(snapshot['config']['access_token'], 'OFFLINE_NEW_ACCESS')
            return mark(actor, token)
        self.hub.mark_sending = admitted
        sender = self.sender()
        self.assertEqual(sender.run_once(self.owner), dict(id=operation['id'], outcome='provider_accepted'))
        self.assertIsNone(sender.run_once(self.owner))
        self.assertEqual([c[:3] for c in self.http.calls], [
            ('POST', 'oauth2.googleapis.com', '/token'),
            ('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/profile'),
            ('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/profile'),
            ('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/send')])
        self.assertEqual(self.http.calls[-1][3]['Authorization'], 'Bearer OFFLINE_NEW_ACCESS')
        import base64
        from email import policy
        from email.parser import BytesParser
        encoded = json.loads(self.http.calls[-1][4])['raw']
        message = BytesParser(policy=policy.default).parsebytes(
            base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))
        self.assertEqual(message['From'], OLD['email'])
        self.assertEqual(message['To'], 'recipient@example.invalid')
        self.assertEqual(message.get_content().strip(), 'Offline approved text')

    def test_profile_is_bounded_before_any_refresh_save(self):
        before = self.vault.snapshot(self.owner, self.aid)
        for raw in (json.dumps(dict(emailAddress=OLD['email'], extra='x' * 32768)).encode(),
                    b'{"emailAddress":"wrong@example.invalid","emailAddress":"fixture@example.invalid"}'):
            self.http.responses = [TrustedFakeHTTP().responses[0], (200, raw)]
            with self.assertRaisesRegex(LookupError, '^Gmail refresh unavailable$'):
                self.refresher().refresh(self.owner, self.aid, before)
            self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_refresh_rejects_forged_private_snapshot_before_network(self):
        from copy import deepcopy
        before = self.vault.snapshot(self.owner, self.aid)
        candidates = []
        for field, value in [('email', 'other@example.invalid'), ('refresh_token', 'OFFLINE_FOREIGN_REFRESH')]:
            candidate = deepcopy(before)
            candidate['config'][field] = value
            candidates.append(candidate)
        candidate = deepcopy(before)
        candidate['config'] = None
        candidates.append(candidate)
        for index, candidate in enumerate(candidates):
            with self.subTest(case=index), self.assertRaises(PermissionError):
                self.refresher().refresh(self.owner, self.aid, candidate)
        self.assertEqual(self.http.calls, [])
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_grant_expiring_during_network_response_is_not_saved(self):
        from unittest.mock import patch
        import types
        clock = [100.0]
        status, raw = self.http.responses[0]
        self.http.responses[0] = (status, json.dumps(dict(json.loads(raw), expires_in=1)).encode())
        def delay():
            if len(self.http.calls) == 2:
                clock[0] = 102.0
        self.http.hook = delay
        before = self.vault.snapshot(self.owner, self.aid)
        with patch('wahgwan_gmail_refresh.time', types.SimpleNamespace(time=lambda: clock[0])), \
                patch('hub.credentials.time', types.SimpleNamespace(time=lambda: clock[0])):
            with self.assertRaisesRegex(LookupError, 'expired'):
                self.refresher().refresh(self.owner, self.aid, before)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_only_trusted_exact_app_and_injected_transport_can_select_authority(self):
        from wahgwan_gmail_refresh import GmailRefresher
        for app in (None, {}, dict(APP, provider_url='https://evil.invalid'),
                    dict(APP, client_secret='bad\nsecret'), dict(APP, actor=self.owner),
                    dict(APP, client_id=True)):
            with self.subTest(app_type=type(app).__name__), self.assertRaises(ValueError):
                GmailRefresher(self.vault, http_client=self.http, oauth_app=app)
        with self.assertRaises(ValueError):
            GmailRefresher(self.vault, http_client=None, oauth_app=APP)
        app = dict(APP)
        refresher = GmailRefresher(self.vault, http_client=self.http, oauth_app=app)
        app['client_secret'] = 'MUTATED_OUTSIDE_CONSTRUCTOR'
        self.assertEqual(refresher.oauth_app, APP)

    def test_untrusted_token_responses_are_bounded_strict_and_sanitized(self):
        valid = dict(access_token='OFFLINE_NEW_ACCESS', token_type='Bearer', expires_in=3600)
        invalid = [dict(valid, token_type='MAC'), dict(valid, expires_in=True),
            dict(valid, expires_in=0), dict(valid, expires_in=86401),
            dict(valid, expires_in=1.5), dict(valid, access_token='x' * 8193),
            dict(valid, access_token='bad\r\nvalue'), dict(valid, refresh_token=''),
            dict(valid, refresh_token=None), dict(valid, scope='https://evil.invalid/scope'),
            dict(valid, scope=True), dict(valid, provider_url='https://evil.invalid'),
            {k: v for k, v in valid.items() if k != 'token_type'},
            {k: v for k, v in valid.items() if k != 'expires_in'}]
        responses = [(200, json.dumps(item).encode()) for item in invalid]
        responses += [(302, b'OFFLINE_PROVIDER_SECRET'), (429, b'OFFLINE_PROVIDER_SECRET'),
            (503, b'OFFLINE_PROVIDER_SECRET'), (200, b'[]'), (200, b'not-json'),
            (200, b' ' * 32769), (True, json.dumps(valid).encode()),
            (200, b'{"access_token":"first","access_token":"second","token_type":"Bearer","expires_in":3600}')]
        before = self.vault.snapshot(self.owner, self.aid)
        for index, response in enumerate(responses):
            with self.subTest(case=index):
                self.http.responses = [response]
                self.http.calls = []
                with self.assertRaisesRegex(LookupError, '^Gmail refresh unavailable$') as caught:
                    self.refresher().refresh(self.owner, self.aid, before)
                self.assertIsNone(caught.exception.__cause__)
                self.assertEqual(len(self.http.calls), 1)
                self.assertEqual(self.vault.snapshot(self.owner, self.aid), before)

    def test_refresh_rotates_refresh_token_only_when_returned(self):
        status, raw = self.http.responses[0]
        self.http.responses[0] = (status, json.dumps(dict(json.loads(raw),
            refresh_token='OFFLINE_ROTATED_REFRESH')).encode())
        before = self.vault.snapshot(self.owner, self.aid)
        result = self.refresher().refresh(self.owner, self.aid, before)
        self.assertEqual(result['config']['refresh_token'], 'OFFLINE_ROTATED_REFRESH')
        reopened = ConnectorVault(self.vault.root, self.store.user, self.vault.resolve_account)
        self.assertEqual(result, reopened.snapshot(self.owner, self.aid))
        self.assertNotIn(b'OFFLINE_ROTATED_REFRESH', self.vault.path.read_bytes())

    def test_refresh_preserves_token_and_binds_fixed_grant_and_mailbox(self):
        before = self.vault.snapshot(self.owner, self.aid)
        result = self.refresher().refresh(self.owner, self.aid, before)
        self.assertEqual(result, self.vault.snapshot(self.owner, self.aid))
        self.assertEqual(result['revision'], before['revision'] + 1)
        self.assertEqual(result['config']['refresh_token'], OLD['refresh_token'])
        self.assertEqual(result['config']['email'], OLD['email'])
        self.assertEqual(result['config']['access_token'], 'OFFLINE_NEW_ACCESS')
        self.assertGreater(result['config']['expires_at'], time.time())
        token, profile = self.http.calls
        self.assertEqual(token[:3], ('POST', 'oauth2.googleapis.com', '/token'))
        self.assertEqual(parse_qs(token[4].decode()), {k: [v] for k, v in
            dict(APP, grant_type='refresh_token', refresh_token=OLD['refresh_token']).items()})
        self.assertEqual(profile[:3], ('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/profile'))
        self.assertEqual(profile[3]['Authorization'], 'Bearer OFFLINE_NEW_ACCESS')
        for path in (self.vault.path, self.vault.key_path):
            for value in (*APP.values(), OLD['refresh_token'], 'OFFLINE_NEW_ACCESS'):
                self.assertNotIn(value.encode(), path.read_bytes())
        metadata = json.dumps(self.vault.metadata(self.owner, self.aid))
        self.assertNotIn('access_token', metadata)
        self.assertNotIn('refresh_token', metadata)


if __name__ == '__main__':
    unittest.main()
