"""End-to-end API tests for HES V2 local-first Bearer device auth, WebView session exchange,
Auto-Evolution, Living Journal, Telemetry, Rules, and HMAC-signed live popups."""
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
for p in (str(ROOT / 'controlplane'), str(ROOT / 'organelle')):
    if p not in sys.path:
        sys.path.insert(0, p)

from api import Application
from hes import HesStore, popups as POP
from storage import Store


def call_wsgi(app, method, path, *, host='127.0.0.1:8765', origin=None, cookie=None, auth=None, body=None, query=''):
    raw = json.dumps(body).encode('utf-8') if body is not None else b''
    env = {
        'REQUEST_METHOD': method,
        'PATH_INFO': path,
        'QUERY_STRING': query,
        'HTTP_HOST': host,
        'REMOTE_ADDR': '127.0.0.1',
        'CONTENT_TYPE': 'application/json' if body is not None else '',
        'CONTENT_LENGTH': str(len(raw)),
        'wsgi.input': io.BytesIO(raw),
    }
    if origin:
        env['HTTP_ORIGIN'] = origin
    if cookie:
        env['HTTP_COOKIE'] = cookie
    if auth:
        env['HTTP_AUTHORIZATION'] = auth
    captured = {}

    def start(status, hdrs):
        captured['status'] = int(status.split(' ', 1)[0])
        captured['headers'] = hdrs

    data = b''.join(app(env, start))
    return captured['status'], captured['headers'], json.loads(data.decode('utf-8') or '{}')


class HesV2ApiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state = Path(self.tmp.name) / 'accounts'
        self.skills = Path(self.tmp.name) / 'skills'
        self.store = Store(self.state, 'SHAKIRCREATOR')
        creator = self.store.user(self.store.creator_id)
        self.store.set_creator_password(creator, 'StrongLocalPass123!')
        self.hes = HesStore(self.state / 'hes', self.store.user, skills_root=self.skills)
        self.origin = 'http://127.0.0.1:8765'
        self.app = Application(self.store, origin=self.origin, hes=self.hes)
        # Log in once as owner via cookie to onboard and pair a phone
        st, hdrs, _ = call_wsgi(
            self.app, 'POST', '/v1/login',
            origin=self.origin,
            body={'username': 'SHAKIRCREATOR', 'password': 'StrongLocalPass123!'},
        )
        self.assertEqual(st, 200)
        cookie_hdr = next(v for k, v in hdrs if k.lower() == 'set-cookie')
        self.cookie = cookie_hdr.split(';', 1)[0]
        from hes.tests.helpers import answers as hes_answers
        st, _, _ = call_wsgi(
            self.app, 'POST', '/v1/hes/onboarding',
            origin=self.origin, cookie=self.cookie,
            body={'answers': hes_answers(name='Shakir', timezone='UTC')},
        )
        self.assertEqual(st, 200)

    def tearDown(self):
        self.tmp.cleanup()

    def test_local_first_bearer_device_flow_without_cookies_or_vps(self):
        # 1. Pair Android phone from browser
        st, _, paired = call_wsgi(
            self.app, 'POST', '/v1/hes/devices/pair',
            origin=self.origin, cookie=self.cookie,
            body={'name': 'Shakir Android', 'platform': 'android'},
        )
        self.assertEqual(st, 201)
        token = paired['token']
        secret = paired['hmac_secret']
        auth = 'Bearer ' + token

        # 2. Phone calls from a LAN Host header (no cookies, no Origin!) -> works cleanly
        st, _, rules_res = call_wsgi(self.app, 'GET', '/v1/hes/rules', host='192.168.1.42:8765', auth=auth)
        self.assertEqual(st, 200)
        self.assertGreaterEqual(len(rules_res['rules']), 3)

        # 3. Phone sends telemetry batch including gym place + workout -> auto-evolves gym!
        st, _, tel_res = call_wsgi(
            self.app, 'POST', '/v1/hes/telemetry',
            host='192.168.1.42:8765', auth=auth,
            body={'items': [
                {'kind': 'place', 'place': 'Gym', 'minutes': 60},
                {'kind': 'app_usage', 'app': 'VSCode', 'minutes': 120},
            ]},
        )
        self.assertEqual(st, 200)
        self.assertIn('gym', tel_res['telemetry']['evolved'])
        self.assertTrue((self.skills / 'gym' / 'SKILL.md').is_file())

        # 4. Phone logs a gym workout record and receives next progressive split
        st, _, rec_res = call_wsgi(
            self.app, 'POST', '/v1/hes/evolution/gym/record',
            host='192.168.1.42:8765', auth=auth,
            body={'kind': 'workout', 'data': {'split': 'Push', 'duration_min': 60}},
        )
        self.assertEqual(st, 201)
        self.assertEqual(rec_res['evolution']['next_recommendation']['split'], 'Pull')

        # 5. Phone fires a reflex trigger -> receives HMAC-signed hard popup
        st, _, trg_res = call_wsgi(
            self.app, 'POST', '/v1/hes/trigger',
            host='192.168.1.42:8765', auth=auth,
            body={'rule_id': 'rule-adult-guard', 'matched': 'xvideos.com', 'platform': 'android'},
        )
        self.assertEqual(st, 200)
        self.assertTrue(POP.verify_popup(trg_res['popup'], trg_res['popup']['hmac_sig'], secret))

        # 6. Phone exchanges Bearer token for a WebView session cookie for `/hes`
        st, hdrs, sess = call_wsgi(
            self.app, 'POST', '/v1/hes/devices/session',
            host='192.168.1.42:8765', auth=auth, body={},
        )
        self.assertEqual(st, 200)
        self.assertTrue(sess['authenticated'])
        self.assertTrue(any(k.lower() == 'set-cookie' for k, _ in hdrs))

        # 7. Connection info, voice status, and popup talk-back work via paired device Bearer auth
        st, _, health = call_wsgi(self.app, 'GET', '/v1/hes/alert-health', origin=self.origin, cookie=self.cookie)
        self.assertEqual(st, 200)
        self.assertTrue(health['health']['local_first'])
        self.assertEqual(health['health']['channels']['android']['paired'], 1)
        self.assertEqual(health['health']['voice']['default_persona'], 'jarvis')

        st, _, vstat = call_wsgi(self.app, 'GET', '/v1/hes/voice/status', host='192.168.1.42:8765', auth=auth)
        self.assertEqual(st, 200)
        self.assertEqual(vstat['voice']['default_persona'], 'jarvis')

        st, _, vrep = call_wsgi(
            self.app, 'POST', '/v1/hes/voice/reply',
            host='192.168.1.42:8765', auth=auth,
            body={'text': 'Finished Push day at the gym', 'speak': False},
        )
        self.assertEqual(st, 200)
        self.assertTrue(vrep['ok'])
        self.assertTrue(vrep['reply'])


if __name__ == '__main__':
    unittest.main()
