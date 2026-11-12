"""STAGED connector HTTP tests: disposable state, synthetic secrets, loopback only."""
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from socketserver import ThreadingMixIn
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'organelle/channels/wahgwan'))
from api import Application
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault

ORIGIN = 'https://connector.fixture.invalid'
CLOUD = dict(access_token='SYNTHETIC_ACCESS_ONLY', phone_number_id='12345', graph_version='v23.0',
             app_secret='SYNTHETIC_APP_ONLY', verify_token='SYNTHETIC_VERIFY_ONLY')

class Quiet(WSGIRequestHandler):
    def log_message(self, *args): pass

class Threaded(ThreadingMixIn, WSGIServer):
    daemon_threads = True

class ConnectorHTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root / 'store', 'fixture-owner')
        self.users = [self.store.create_user(self.store.developer(), dict(username=name, role='client',
                      tenant_id=name, password='Fixture-password-only')) for name in ('alice', 'bob')]
        self.tokens = [self.store.session(user['id']) for user in self.users]
        self.hub = HubStore(root / 'hub', self.store.user)
        self.accounts = [self.hub.create_account(user, dict(label='same', channel='whatsapp',
                         connection_mode='cloud')) for user in self.users]
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid: return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.app = Application(self.store, origin=ORIGIN, hub=self.hub)
        self.server = make_server('127.0.0.1', 0, self.app, server_class=Threaded, handler_class=Quiet)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.close)

    def close(self):
        self.server.shutdown(); self.thread.join(5); self.server.server_close()

    def request(self, action='connection', method='GET', body=None, user=0, aid=None, headers=None):
        path = '/v1/wahgwan/accounts/' + (aid or self.accounts[0]['id']) + '/' + action
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        values = {'Host': 'connector.fixture.invalid', 'Origin': ORIGIN, 'Content-Type': 'application/json',
                  'Cookie': 'assimilis_session=' + (self.tokens[user] if user is not None else 'invalid')}
        values.update(headers or {})
        try:
            conn.request(method, path, json.dumps(body or {}), values)
            response = conn.getresponse()
            return response.status, json.loads(response.read())
        finally: conn.close()

    def enable(self, **kwargs):
        from wahgwan_connectors import ConnectorManager
        manager = ConnectorManager(self.vault, origin=ORIGIN, **kwargs)
        self.app = Application(self.store, origin=ORIGIN, hub=self.hub, connectors=manager)
        self.server.set_app(self.app)

    def test_default_disabled_then_owned_metadata_and_foreign_denial(self):
        self.assertEqual(self.request()[0], 404)
        self.enable()
        status, data = self.request()
        self.assertEqual(status, 200)
        self.assertEqual(data, {'connection': {'configured': False, 'channel': 'whatsapp',
                                             'validation': 'not_verified', 'status': 'disconnected'}})
        self.assertEqual(self.request(user=1)[0], 404)
        self.assertEqual(self.request(user=None)[0], 401)
        self.assertEqual(self.request(headers={'Host': 'evil.invalid'})[0], 403)
        self.assertEqual(self.request('disconnect', 'POST', headers={'Origin': 'https://evil.invalid'})[0], 403)

    def test_cloud_save_metadata_no_leak_and_scoped_disconnect(self):
        self.enable()
        self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD})[0], 200)
        status, data = self.request()
        self.assertEqual(status, 200)
        self.assertTrue(data['connection']['configured'])
        self.assertEqual(data['connection']['validation'], 'not_verified')
        self.assertEqual(data['connection']['status'], 'configured')
        serialized = json.dumps(data)
        for key in CLOUD:
            self.assertNotIn(key, serialized)
            self.assertNotIn(CLOUD[key], serialized)
        self.assertNotIn(CLOUD['access_token'].encode(), self.vault.path.read_bytes())
        self.assertEqual(self.request('disconnect', 'POST', user=1)[0], 404)
        self.assertTrue(self.request()[1]['connection']['configured'])
        self.assertEqual(self.request('disconnect', 'POST')[0], 200)
        self.assertFalse(self.request()[1]['connection']['configured'])
        self.assertEqual(len(self.hub.accounts(self.users[0])), 1)

    def test_setup_rejects_claims_foreign_accounts_and_gmail_token_save(self):
        self.enable()
        for field in ('role', 'user_id', 'tenant_id', 'url'):
            status, _ = self.request('credentials', 'POST', {'credential': CLOUD, field: 'forged'})
            self.assertEqual(status, 400)
        self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD}, user=1,
                                     headers={'X-Role': 'developer', 'X-User-ID': self.users[0]['id']})[0], 404)
        mail = self.hub.create_account(self.users[0], dict(label='mail', channel='gmail', connection_mode='oauth'))
        self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD}, aid=mail['id'])[0], 400)
        qr = self.hub.create_account(self.users[0], dict(label='qr', channel='whatsapp', connection_mode='qr'))
        self.assertEqual(self.request(aid=qr['id'])[0], 400)
        self.store.set_enabled(self.store.developer(), self.users[0]['id'], False)
        self.assertEqual(self.request()[0], 401)

    def provider_fixture(self):
        from wahgwan_connectors import transport
        outer = self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self): self.respond()
            def do_POST(self): self.respond()
            def respond(self):
                raw = self.rfile.read(int(self.headers.get('Content-Length', 0)))
                outer.provider.seen.append((self.command, self.path, dict(self.headers), raw))
                status, payload = outer.provider.responses.pop(0)
                hook = getattr(outer.provider, 'before_response', None)
                if hook is not None: hook()
                data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
                self.send_response(status)
                self.send_header('Location', 'https://evil.invalid/stolen')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers(); self.wfile.write(data)
        self.provider = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.provider.responses = []; self.provider.seen = []; self.targets = []
        thread = threading.Thread(target=self.provider.serve_forever, daemon=True); thread.start()
        def close():
            self.provider.shutdown(); thread.join(5); self.provider.server_close()
        self.addCleanup(close)
        class LocalFixtureClient(transport.HTTPClient):
            def _connection(self, host, timeout):
                outer.assertIn(host, ('graph.facebook.com', 'oauth2.googleapis.com', 'gmail.googleapis.com'))
                outer.targets.append(host)
                return http.client.HTTPConnection('127.0.0.1', outer.provider.server_port, timeout=timeout)
        return LocalFixtureClient()

    def test_cloud_explicit_verify_pinned_fixture_and_sanitized_failure(self):
        self.enable()
        self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD})[0], 200)
        self.assertEqual(self.request('verify', 'POST')[0], 503)
        self.enable(http_client=self.provider_fixture())
        self.assertEqual(self.request('verify', 'POST', {'url': 'https://evil.invalid'})[0], 400)
        self.assertEqual(self.request('verify', 'POST', user=1)[0], 404)
        self.assertEqual(self.provider.seen, [])
        self.provider.responses.append((200, {'id': CLOUD['phone_number_id']}))
        self.assertEqual(self.request('verify', 'POST'), (200, {'verification': {
                         'status': 'verified', 'phone_number_id': '12345'}}))
        self.assertEqual(self.targets, ['graph.facebook.com'])
        self.assertEqual(self.provider.seen[0][:2], ('GET', '/v23.0/12345?fields=verified_name,display_phone_number,id'))
        self.assertEqual(self.provider.seen[0][2]['Authorization'], 'Bearer ' + CLOUD['access_token'])
        self.assertEqual(self.request()[1]['connection']['validation'], 'not_verified')
        for status, payload in [(200, {'id': 'other-secret'}), (503, {'error': CLOUD}),
                                (302, {}), (200, b'not-json'), (200, [])]:
            self.provider.responses.append((status, payload))
            before = len(self.provider.seen)
            self.assertEqual(self.request('verify', 'POST'), (503, {'error': 'connector_unavailable'}))
            self.assertEqual(len(self.provider.seen), before + 1)

    def test_old_cloud_response_cannot_verify_reconfigured_phone_with_same_metadata(self):
        import time
        from concurrent.futures import ThreadPoolExecutor
        from unittest.mock import patch
        self.enable(http_client=self.provider_fixture())
        arrived, release = threading.Event(), threading.Event()
        def barrier():
            arrived.set()
            if not release.wait(4): raise RuntimeError('Fixture barrier timed out')
        self.provider.before_response = barrier
        self.provider.responses.append((200, {'id': CLOUD['phone_number_id']}))
        with patch('hub.credentials.time.time', return_value=time.time()):
            self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD})[0], 200)
            before = self.request()[1]
            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(self.request, 'verify', 'POST')
                try:
                    self.assertTrue(arrived.wait(3))
                    newer = dict(CLOUD, phone_number_id='67890', access_token='SYNTHETIC_NEW_ACCESS')
                    self.assertEqual(self.request('credentials', 'POST', {'credential': newer})[0], 200)
                    self.assertEqual(self.request()[1], before)
                finally:
                    release.set()
                self.assertEqual(pending.result(timeout=5)[0], 403)
        self.assertEqual(self.vault.read_for_transport(self.users[0], self.accounts[0]['id']), newer)

    def test_cloud_response_after_disconnect_is_not_verified(self):
        self.enable(http_client=self.provider_fixture())
        self.assertEqual(self.request('credentials', 'POST', {'credential': CLOUD})[0], 200)
        self.provider.responses.append((200, {'id': CLOUD['phone_number_id']}))
        def disconnect_before_response():
            self.assertEqual(self.request('disconnect', 'POST')[0], 200)
        self.provider.before_response = disconnect_before_response
        self.assertEqual(self.request('verify', 'POST')[0], 403)
        self.assertFalse(self.request()[1]['connection']['configured'])

    def gmail(self):
        return self.hub.create_account(self.users[0], dict(label='mail', channel='gmail', connection_mode='oauth'))['id']

    def oauth_app(self):
        return dict(client_id='synthetic-google-client', client_secret='SYNTHETIC_GOOGLE_APP_SECRET',
                    redirect_uri=ORIGIN + '/reviewed-callback')

    def test_oauth_start_owned_account_fixed_app_and_no_network(self):
        from urllib.parse import urlsplit, parse_qs
        from wahgwan_connectors import ConnectorManager
        aid = self.gmail()
        self.enable()
        self.assertEqual(self.request('oauth/start', 'POST', aid=aid), (503, {'error': 'connector_unavailable'}))
        client = self.provider_fixture()
        for redirect in ('https://evil.invalid/cb', ORIGIN + '/cb#bad', ORIGIN + '/cb?bad=1'):
            with self.assertRaises(ValueError):
                ConnectorManager(self.vault, origin=ORIGIN, oauth_app=dict(self.oauth_app(), redirect_uri=redirect))
        self.enable(http_client=client, oauth_app=self.oauth_app())
        for key in ('redirect_uri', 'client_id', 'client_secret', 'base_url', 'role'):
            self.assertEqual(self.request('oauth/start', 'POST', {key: 'forged'}, aid=aid)[0], 400)
        self.assertEqual(self.request('oauth/start', 'POST', user=1, aid=aid)[0], 404)
        self.assertEqual(self.request('oauth/start', 'POST')[0], 400)
        status, body = self.request('oauth/start', 'POST', aid=aid)
        self.assertEqual(status, 200)
        oauth = body['oauth']; parsed = urlsplit(oauth['authorization_url']); query = parse_qs(parsed.query)
        self.assertEqual((parsed.scheme, parsed.netloc, parsed.path), ('https', 'accounts.google.com', '/o/oauth2/v2/auth'))
        self.assertEqual(query['redirect_uri'], [self.oauth_app()['redirect_uri']])
        self.assertEqual(query['client_id'], [self.oauth_app()['client_id']])
        self.assertEqual(query['prompt'], ['consent'])
        self.assertEqual(len(query['state'][0]), 43)
        self.assertNotIn(query['state'][0].encode(), self.vault.path.read_bytes())
        self.assertNotIn(self.oauth_app()['client_secret'], json.dumps(body))
        self.assertEqual(self.provider.seen, [])
        self.assertFalse(self.request(aid=aid)[1]['connection']['configured'])
        self.assertEqual(self.request('disconnect', 'POST', aid=aid)[0], 200)
        with self.assertRaises(PermissionError): self.vault.consume_oauth(self.users[0], aid, query['state'][0])

    def start_state(self, aid):
        from urllib.parse import parse_qs, urlsplit
        status, data = self.request('oauth/start', 'POST', aid=aid)
        self.assertEqual(status, 200)
        return parse_qs(urlsplit(data['oauth']['authorization_url']).query)['state'][0]

    def grant(self, **values):
        from wahgwan_connectors import transport
        return dict(dict(access_token='SYNTHETIC_MAIL_ACCESS', refresh_token='SYNTHETIC_MAIL_REFRESH',
                         expires_in=3600, token_type='Bearer', scope=' '.join(transport.GMAIL_MINIMAL_SCOPES)), **values)

    def test_oauth_complete_profile_bound_encrypted_and_replay_denied(self):
        import time
        from urllib.parse import parse_qs
        aid = self.gmail(); other = self.gmail()
        self.enable(http_client=self.provider_fixture(), oauth_app=self.oauth_app())
        state = self.start_state(aid)
        body = {'state': state, 'code': 'synthetic-code'}
        self.assertEqual(self.request('oauth/complete', 'POST', body, user=1, aid=aid)[0], 404)
        self.assertEqual(self.request('oauth/complete', 'POST', body, aid=other)[0], 403)
        self.assertEqual(self.request('oauth/complete', 'POST', dict(body, email='forged@example.test'), aid=aid)[0], 400)
        self.assertEqual(self.request('oauth/complete', 'GET', body, aid=aid)[0], 404)
        self.assertEqual(self.provider.seen, [])
        self.provider.responses.extend([(200, self.grant()), (200, {'emailAddress': 'actual@example.test'})])
        before = int(time.time())
        status, data = self.request('oauth/complete', 'POST', body, aid=aid)
        self.assertEqual(status, 200)
        self.assertTrue(data['connection']['configured'])
        self.assertEqual(data['connection']['validation'], 'not_verified')
        self.assertEqual(data['verification'], {'status': 'verified', 'email': 'actual@example.test'})
        saved = self.vault.read_for_transport(self.users[0], aid)
        self.assertEqual(saved['email'], 'actual@example.test')
        self.assertEqual(saved['refresh_token'], self.grant()['refresh_token'])
        self.assertGreaterEqual(saved['expires_at'], before + 3600)
        self.assertLessEqual(saved['expires_at'], int(time.time()) + 3600)
        self.assertNotIn(saved['access_token'].encode(), self.vault.path.read_bytes())
        self.assertNotIn(saved['refresh_token'], json.dumps(data))
        self.assertEqual(self.targets, ['oauth2.googleapis.com', 'gmail.googleapis.com'])
        self.assertEqual(self.provider.seen[0][:2], ('POST', '/token'))
        form = parse_qs(self.provider.seen[0][3].decode())
        self.assertEqual(form, {**{k:[v] for k,v in self.oauth_app().items()}, 'code':['synthetic-code'],
                               'grant_type':['authorization_code']})
        self.assertEqual(self.provider.seen[1][:2], ('GET', '/gmail/v1/users/me/profile'))
        self.assertEqual(self.provider.seen[1][2]['Authorization'], 'Bearer ' + saved['access_token'])
        self.assertEqual(self.request('oauth/complete', 'POST', body, aid=aid)[0], 403)
        self.assertEqual(len(self.provider.seen), 2)
        state = self.start_state(aid)
        self.provider.responses.extend([(200, self.grant()), (200, {'emailAddress': 'another@example.test'})])
        self.assertEqual(self.request('oauth/complete', 'POST', {'state':state, 'code':'new-code'}, aid=aid),
                         (503, {'error':'connector_unavailable'}))
        self.assertEqual(self.vault.read_for_transport(self.users[0], aid), saved)
        self.assertFalse(self.request(aid=other)[1]['connection']['configured'])

    def test_disconnect_unconfigured_during_oauth_cannot_restore_credentials(self):
        from concurrent.futures import ThreadPoolExecutor
        aid = self.gmail()
        self.enable(http_client=self.provider_fixture(), oauth_app=self.oauth_app())
        state = self.start_state(aid)
        self.provider.responses.extend([(200, self.grant()), (200, {'emailAddress': 'old@example.test'})])
        arrived, release = threading.Event(), threading.Event()
        def barrier():
            if len(self.provider.seen) == 2:
                arrived.set()
                if not release.wait(4): raise RuntimeError('Fixture barrier timed out')
        self.provider.before_response = barrier
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(self.request, 'oauth/complete', 'POST',
                                  {'state': state, 'code': 'fixture-code'}, aid=aid)
            try:
                self.assertTrue(arrived.wait(3))
                self.assertEqual(self.request('disconnect', 'POST', aid=aid)[0], 200)
            finally:
                release.set()
            self.assertEqual(pending.result(timeout=5)[0], 403)
        self.assertFalse(self.request(aid=aid)[1]['connection']['configured'])

    def test_newer_oauth_commit_wins_and_old_mailbox_is_not_confirmed(self):
        from concurrent.futures import ThreadPoolExecutor
        self.enable(http_client=self.provider_fixture(), oauth_app=self.oauth_app())
        for disconnect in (False, True):
            with self.subTest(disconnect=disconnect):
                aid = self.gmail()
                old_state = self.start_state(aid)
                old_email = 'old@example.test'
                new_email = 'new@example.test' if disconnect else old_email
                self.provider.responses.extend([(200, self.grant()), (200, {'emailAddress': old_email})])
                arrived, release = threading.Event(), threading.Event()
                target = len(self.provider.seen) + 2
                def barrier():
                    if len(self.provider.seen) == target:
                        arrived.set()
                        if not release.wait(4): raise RuntimeError('Fixture barrier timed out')
                self.provider.before_response = barrier
                with ThreadPoolExecutor(max_workers=1) as pool:
                    pending = pool.submit(self.request, 'oauth/complete', 'POST',
                                          {'state': old_state, 'code': 'old-code'}, aid=aid)
                    try:
                        self.assertTrue(arrived.wait(3))
                        if disconnect:
                            self.assertEqual(self.request('disconnect', 'POST', aid=aid)[0], 200)
                        new_state = self.start_state(aid)
                        self.provider.responses.extend([(200, self.grant(access_token='SYNTHETIC_NEW_MAIL')),
                                                        (200, {'emailAddress': new_email})])
                        status, data = self.request('oauth/complete', 'POST',
                                                   {'state': new_state, 'code': 'new-code'}, aid=aid)
                        self.assertEqual(status, 200)
                        self.assertEqual(data['verification']['email'], new_email)
                    finally:
                        release.set()
                    self.assertEqual(pending.result(timeout=5)[0], 403)
                saved = self.vault.read_for_transport(self.users[0], aid)
                self.assertEqual(saved['access_token'], 'SYNTHETIC_NEW_MAIL')
                self.assertEqual(saved['email'], new_email)

    def test_canonical_disable_or_tenant_change_during_provider_response_denies_commit(self):
        from concurrent.futures import ThreadPoolExecutor
        self.enable(http_client=self.provider_fixture(), oauth_app=self.oauth_app())
        for mutation in ('disabled', 'tenant'):
            with self.subTest(mutation=mutation):
                aid = self.gmail()
                state = self.start_state(aid)
                self.provider.responses.extend([(200, self.grant()), (200, {'emailAddress': 'old@example.test'})])
                arrived, release = threading.Event(), threading.Event()
                target = len(self.provider.seen) + 2
                def barrier():
                    if len(self.provider.seen) == target:
                        arrived.set()
                        if not release.wait(4): raise RuntimeError('Fixture barrier timed out')
                self.provider.before_response = barrier
                with ThreadPoolExecutor(max_workers=1) as pool:
                    pending = pool.submit(self.request, 'oauth/complete', 'POST',
                                          {'state': state, 'code': 'fixture-code'}, aid=aid)
                    try:
                        self.assertTrue(arrived.wait(3))
                        with self.store.db() as db:
                            if mutation == 'disabled':
                                db.execute('UPDATE users SET enabled=0 WHERE id=?', (self.users[0]['id'],))
                            else:
                                db.execute('UPDATE users SET tenant_id=? WHERE id=?', ('bob', self.users[0]['id']))
                    finally:
                        release.set()
                    self.assertIn(pending.result(timeout=5)[0], (403, 404))
                with self.store.db() as db:
                    db.execute('UPDATE users SET enabled=1,tenant_id=? WHERE id=?', ('alice', self.users[0]['id']))
                self.assertFalse(self.request(aid=aid)[1]['connection']['configured'])

    def test_oauth_completion_failure_burns_state_without_saving(self):
        aid = self.gmail()
        self.enable(http_client=self.provider_fixture(), oauth_app=self.oauth_app())
        for responses in ([(200, self.grant(refresh_token=None))], [(503, {'error': 'SECRET_RAW_BODY'})],
                          [(302, {})], [(200, b'bad-json')],
                          [(200, self.grant()), (200, {'emailAddress': True})],
                          [(200, self.grant()), (200, {'emailAddress': 'bad\r\nidentity'})],
                          [(200, self.grant()), (503, {'error': 'SECRET_PROFILE_BODY'})]):
            state = self.start_state(aid); before = len(self.provider.seen)
            self.provider.responses.extend(responses)
            body = {'state':state, 'code':'fixture-code'}
            self.assertEqual(self.request('oauth/complete', 'POST', body, aid=aid),
                             (503, {'error':'connector_unavailable'}))
            self.assertEqual(len(self.provider.seen), before + len(responses))
            self.assertFalse(self.request(aid=aid)[1]['connection']['configured'])
            self.assertEqual(self.request('oauth/complete', 'POST', body, aid=aid)[0], 403)
            self.assertEqual(len(self.provider.seen), before + len(responses))

if __name__ == '__main__': unittest.main()
