"""Web chat through the accounts API: public visitor routes on the real hub."""
import io, json, os, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
sys.path.insert(0, str(ROOT / 'organelle/channels/wahgwan'))
from storage import Store  # noqa: E402
from api import Application  # noqa: E402
from hub import HubStore  # noqa: E402

VISITOR = 'Vis1tor_' + 'x' * 20


class WebchatApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.store = Store(Path(self.tmp.name) / 'acc', 'SHAKIRCREATOR')
        self.owner = self.store.create_user(self.store.developer(), {'username': 'shop-a', 'role': 'client', 'tenant_id': 'a', 'password': 'Disposable-fixture-password'})
        self.hub = HubStore(Path(self.tmp.name) / 'hub', self.store.user)
        self.app = Application(self.store, origin='https://fixture.invalid', hub=self.hub)
        self.account = self.hub.create_account({'id': self.owner['id']}, dict(label='Website', channel='webchat', connection_mode='native'))
        self.bot = self.hub.create_bot({'id': self.owner['id']}, dict(label='Shop', account_id=self.account['id'], playbook='p'))
        self.base = '/v1/wahgwan/webchat/' + self.account['id'] + '/messages'

    def call(self, method, path, body=None, query='', origin='https://shop-a.example', ip='203.0.113.9'):
        raw = json.dumps(body).encode() if body is not None else b''
        env = dict(REQUEST_METHOD=method, PATH_INFO=path, QUERY_STRING=query, HTTP_HOST='fixture.invalid', REMOTE_ADDR=ip,
                   CONTENT_TYPE='application/json', CONTENT_LENGTH=str(len(raw)), **{'wsgi.input': io.BytesIO(raw)})
        if origin:
            env['HTTP_ORIGIN'] = origin
        out = []
        def start(status, headers): out.append((int(status.split()[0]), dict(headers)))
        data = b''.join(self.app(env, start))
        return out[0][0], (json.loads(data) if out[0][1].get('Content-Type', '').startswith('application/json') else data), out[0][1]

    def test_widget_loads_and_a_visitor_talks_to_the_inbox(self):
        st, js, h = self.call('GET', '/v1/wahgwan/webchat/widget.js', origin=None)
        self.assertEqual(st, 200)
        self.assertIn(b'textContent', js)                          # visitor text is never rendered as HTML
        st, body, h = self.call('POST', self.base, {'visitor': VISITOR, 'text': 'Do you have size 9?', 'client_id': 'msg00001'})
        self.assertEqual((st, body['stored']), (200, True))
        self.assertEqual(h['Access-Control-Allow-Origin'], 'https://shop-a.example')
        owner = {'id': self.owner['id']}
        self.assertEqual(self.hub.chats(owner, self.account['id'])[0]['last_text'], 'Do you have size 9?')
        self.hub.change_handoff(owner, dict(bot_id=self.bot['id'], conversation_id='web:' + VISITOR, action='open', version=0, reason='Owner'))
        self.hub.human_reply(owner, dict(bot_id=self.bot['id'], conversation_id='web:' + VISITOR, request_id='r1', text='Yes, in black.'))
        st, body, _ = self.call('GET', self.base, query='visitor=' + VISITOR)
        self.assertEqual([m['text'] for m in body['messages']], ['Do you have size 9?', 'Yes, in black.'])

    def test_the_one_queue_is_for_the_signed_in_business_only(self):
        self.call('POST', self.base, {'visitor': VISITOR, 'text': 'Open on Sunday?', 'client_id': 'msg00003'})

        def get(cookie=True, query='', method='GET'):
            env = dict(REQUEST_METHOD=method, PATH_INFO='/v1/wahgwan/queue', QUERY_STRING=query, HTTP_HOST='fixture.invalid',
                       HTTP_ORIGIN='https://fixture.invalid', CONTENT_TYPE='application/json', CONTENT_LENGTH='2',
                       HTTP_COOKIE='assimilis_session=' + self.store.session(self.owner['id']) if cookie else '',
                       **{'wsgi.input': io.BytesIO(b'{}')})
            out = []
            data = json.loads(b''.join(self.app(env, lambda st, h: out.append(int(st.split()[0])))))
            return out[0], data
        status, body = get()
        self.assertEqual(status, 200)
        self.assertEqual((body['queue']['total'], body['queue']['channels']), (1, {'webchat': 1}))
        row = body['queue']['conversations'][0]
        self.assertEqual((row['account_id'], row['channel'], row['last_text']), (self.account['id'], 'webchat', 'Open on Sunday?'))
        self.assertEqual(get(cookie=False)[0], 401)
        self.assertEqual(get(query='limit=5')[0], 400)
        self.assertEqual(get(method='POST')[0], 405)

    def test_bad_requests_fail_closed(self):
        self.assertEqual(self.call('GET', self.base, query='visitor=short')[0], 400)
        self.assertEqual(self.call('GET', self.base, query='visitor=' + VISITOR + '&tenant=x')[0], 400)
        self.assertEqual(self.call('POST', self.base, {'visitor': VISITOR, 'text': 'hi', 'client_id': 'msg00002', 'admin': True})[0], 400)
        self.assertEqual(self.call('GET', '/v1/wahgwan/webchat/nope/messages', query='visitor=' + VISITOR)[0], 404)
        self.assertEqual(self.call('DELETE', self.base)[0], 405)

    def test_owner_can_limit_which_websites_carry_the_chat(self):
        with self.hub._tx() as db:
            row = db.execute('SELECT data FROM accounts WHERE id=?', (self.account['id'],)).fetchone()
            data = dict(json.loads(row[0]), webchat_origins=['https://shop-a.example'])
            db.execute('UPDATE accounts SET data=? WHERE id=?', (json.dumps(data), self.account['id']))
        self.assertEqual(self.call('GET', self.base, query='visitor=' + VISITOR, origin='https://evil.example')[0], 403)
        self.assertEqual(self.call('GET', self.base, query='visitor=' + VISITOR)[0], 200)

    def test_each_address_is_rate_limited(self):
        codes = [self.call('GET', self.base, query='visitor=' + VISITOR, ip='198.51.100.7')[0] for _ in range(61)]
        self.assertEqual(codes[-1], 429)
        self.assertEqual(self.call('GET', self.base, query='visitor=' + VISITOR, ip='198.51.100.8')[0], 200)


if __name__ == '__main__':
    unittest.main()
