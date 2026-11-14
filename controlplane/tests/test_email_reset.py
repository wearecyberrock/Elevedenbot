"""Account email and "forgot password" by emailed code: no account enumeration, short-lived single-use codes,
limited tries, and never for the creator."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import test_api as base  # noqa: E402


class EmailResetTests(unittest.TestCase):
    setUp = base.ApiTests.setUp
    tearDown = base.ApiTests.tearDown
    request = base.ApiTests.request

    def mail(self):
        sent = []
        self.app.email_reset.send = lambda to, subject, body: sent.append((to, subject, body)) or True
        self.app.email_reset.background = False
        return sent

    def code(self, sent):
        import re
        return re.search(r'code is (\d{6})', sent[-1][2]).group(1)

    def test_set_email_needs_the_current_password_and_is_own_account_only(self):
        self.assertEqual(self.request('POST', '/v1/email', {'email': 'a@example.com', 'current_password': 'wrong-password-123'}, token=self.token)[0], 400)
        self.assertEqual(self.request('POST', '/v1/email', {'email': 'not-an-email', 'current_password': 'Fixture-password-123'}, token=self.token)[0], 400)
        status, body, _ = self.request('POST', '/v1/email', {'email': 'Alice@Example.com', 'current_password': 'Fixture-password-123'}, token=self.token)
        self.assertEqual((status, body['email']), (200, 'Alice@Example.com'))
        self.assertEqual(self.request('GET', '/v1/email', token=self.token)[1], {'email': 'Alice@Example.com', 'masked': 'A***@Example.com'})
        self.assertEqual(self.request('GET', '/v1/email', token=self.other)[1]['email'], '')
        self.assertEqual(self.request('GET', '/v1/email')[0], 401)

    def test_forgot_password_by_username_or_email_then_reset_with_the_code(self):
        sent = self.mail()
        self.app.email_reset.set_email(self.a, 'alice@example.com', 'Fixture-password-123')
        old = self.store.session(self.a['id'])
        # Same answer for a real account, an unknown one and an account without email (no enumeration).
        for login in ('ALICE@example.com', 'nobody', 'bob'):
            self.assertEqual(self.request('POST', '/v1/password/forgot', {'login': login})[1], {'sent': True})
        self.assertEqual(len(sent), 1)
        self.app._login_attempts.clear()                     # five attempts per address per five minutes
        self.assertEqual(sent[0][0], 'alice@example.com')
        self.assertIn('15 minutes', sent[0][2])
        code = self.code(sent)
        wrong = '000000' if code != '000000' else '111111'
        self.assertEqual(self.request('POST', '/v1/password/reset', {'login': 'alice', 'code': wrong, 'password': 'Brand-new-password-1'})[0], 400)
        status, body, _ = self.request('POST', '/v1/password/reset', {'login': 'alice', 'code': code, 'password': 'Brand-new-password-1'})
        self.assertEqual((status, body), (200, {'changed': True}))
        self.assertIsNone(self.store.resolve_session(old))                       # every session signed out
        self.assertTrue(self.store.authenticate('alice', 'Brand-new-password-1'))
        # Single use.
        self.assertEqual(self.request('POST', '/v1/password/reset', {'login': 'alice', 'code': code, 'password': 'Another-password-22'})[0], 400)

    def test_codes_expire_allow_five_tries_and_are_rate_limited(self):
        sent = self.mail()
        clock = [1_000_000.0]
        self.app.email_reset.now = lambda: clock[0]
        self.app.email_reset.set_email(self.a, 'alice@example.com', 'Fixture-password-123')
        self.app.email_reset.request('alice')
        self.app.email_reset.request('alice')                                    # within a minute: no second code
        self.assertEqual(len(sent), 1)
        code = self.code(sent)
        wrong = '000000' if code != '000000' else '111111'
        for _ in range(5):
            with self.assertRaises(ValueError):
                self.app.email_reset.reset('alice', wrong, 'Brand-new-password-1')
        with self.assertRaises(ValueError):                                       # locked after five tries
            self.app.email_reset.reset('alice', code, 'Brand-new-password-1')
        clock[0] += 61
        self.app.email_reset.request('alice')
        code = self.code(sent)
        clock[0] += 15 * 60 + 1
        with self.assertRaises(ValueError):                                       # expired
            self.app.email_reset.reset('alice', code, 'Brand-new-password-1')
        for _ in range(10):
            clock[0] += 61
            self.app.email_reset.request('alice')
        self.assertLessEqual(len(sent), 2 + 5)                                    # five an hour

    def test_the_creator_is_never_reset_by_email(self):
        sent = self.mail()
        self.app.email_reset.on_register(self.owner['id'], 'owner@example.com')
        self.assertEqual(self.request('POST', '/v1/password/forgot', {'login': 'owner@example.com'})[1], {'sent': True})
        self.assertEqual(sent, [])

    def test_registration_keeps_the_email_and_the_privacy_acceptance(self):
        owner = self.store.session(self.owner['id'])
        token = self.request('POST', '/v1/invites', {'role': 'client', 'tenant_id': 'business-c'}, token=owner)[1]['invite']['token']
        payload = {'token': token, 'username': 'carol', 'password': 'Disposable-http-password-123', 'accept_privacy': True}
        self.assertEqual(self.request('POST', '/v1/register', dict(payload, email='bad'))[0], 400)
        self.assertEqual(self.request('POST', '/v1/register', dict(payload, email='carol@example.com'))[0], 201)
        carol = self.store.authenticate('carol', payload['password'])
        self.assertEqual(self.app.email_reset.email(carol), 'carol@example.com')
        with self.store.db() as db:
            self.assertEqual(db.execute('SELECT version FROM privacy_acceptance WHERE user_id=?', (carol['id'],)).fetchone()[0], '2026-11-14')

    def test_system_email_prefers_gmail_then_agentmail(self):
        import types
        from wahgwan_link import LinkService
        calls = []
        def runner(action, actor, timeout=None, **kw):
            calls.append(kw['transport'])
            return {'ok': kw['transport'] == 'agentmail'}
        env = {'GOOGLE_BRIDGE_URL': 'https://script.google.com/x', 'GOOGLE_BRIDGE_TOKEN': 't', 'AGENTMAIL_API_KEY': 'k', 'AGENTMAIL_INBOX_ID': 'i'}
        fake = types.SimpleNamespace(store=types.SimpleNamespace(creator_id='c', tool_env=lambda uid: env), runner=runner)
        self.assertTrue(LinkService.send_system_email(fake, 'a@example.com', 'S', 'B'))
        self.assertEqual(calls, ['bridge', 'agentmail'])
        env.clear()
        self.assertFalse(LinkService.send_system_email(fake, 'a@example.com', 'S', 'B'))


if __name__ == '__main__':
    unittest.main()
