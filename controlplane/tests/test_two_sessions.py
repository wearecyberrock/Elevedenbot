"""Real loopback HTTP, disposable state, one browser-style cookie jar."""
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from http.cookies import SimpleCookie
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, WSGIRequestHandler, make_server
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from deployment_app import AccountDeployment
from storage import Store

class ThreadedServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True
class QuietHandler(WSGIRequestHandler):
    def log_message(self, *args): pass

class TwoSessionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.store = Store(self.tmp.name, 'SHAKIRCREATOR')
        self.owner = self.store.developer()
        self.password = 'Disposable-fixture-password'
        self.store.set_creator_password(self.owner, self.password)
        self.client = self.store.create_user(self.owner, dict(username='fixtureclient', role='client', tenant_id='fixturebusiness', password=self.password))
        self.app = AccountDeployment(self.store)
        self.server = make_server('127.0.0.1', 0, self.app, server_class=ThreadedServer, handler_class=QuietHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.jar = {}
    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(); self.tmp.cleanup()
    def request(self, method, path, body=None, cookie=None, **headers):
        headers = {'Host':'elevedenbot.tech', 'Origin':'https://elevedenbot.tech', 'Content-Type':'application/json',
                   'Cookie': cookie if cookie is not None else '; '.join(k+'='+v for k,v in self.jar.items()), **headers}
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        try:
            connection.request(method, path, json.dumps(body or {}), headers)
            response = connection.getresponse(); data = json.loads(response.read())
            for key, value in response.getheaders():
                if key.lower() == 'set-cookie':
                    parsed = SimpleCookie(value)
                    for name, item in parsed.items():
                        if item['max-age'] == '0': self.jar.pop(name, None)
                        else: self.jar[name] = item.value
            return response.status, data, response.getheaders()
        finally: connection.close()
    def login(self, username):
        return self.request('POST', '/v1/login', {'username':username, 'password':self.password})
    def me(self, session=None):
        extra = {'X-Assimilis-Session':session} if session else {}
        status, data, _ = self.request('GET', '/v1/me', **extra)
        return status, data.get('user', {}).get('id')

    def test_creator_and_client_stay_signed_in_together(self):
        self.assertEqual(self.login('SHAKIRCREATOR')[1], {'authenticated':True,'session':'creator'})
        self.assertEqual(self.login('fixtureclient')[1], {'authenticated':True,'session':'account'})
        self.assertEqual(set(self.jar), {'__Host-assimilis_creator','__Host-assimilis_account'})
        self.assertEqual(self.me('creator'), (200, self.owner['id']))
        self.assertEqual(self.me('account'), (200, self.client['id']))
        self.assertEqual(self.me(), (200, self.client['id']), 'account pages use the client cookie')

    def test_signing_out_one_keeps_the_other(self):
        self.login('SHAKIRCREATOR'); self.login('fixtureclient')
        self.assertEqual(self.request('POST', '/v1/logout')[0], 200)
        self.assertEqual(set(self.jar), {'__Host-assimilis_creator'})
        self.assertEqual(self.me(), (200, self.owner['id']), 'with no client cookie the creator cookie is used')
        self.login('fixtureclient')
        self.assertEqual(self.request('POST', '/v1/logout', **{'X-Assimilis-Session':'creator'})[0], 200)
        self.assertEqual(set(self.jar), {'__Host-assimilis_account'})
        self.assertEqual(self.me('creator')[0], 401)
        self.assertEqual(self.me(), (200, self.client['id']))

    def test_selector_cannot_borrow_a_session(self):
        self.login('fixtureclient')
        account = self.jar['__Host-assimilis_account']
        # A client token placed in the creator cookie is still the client.
        self.assertEqual(self.me_with('__Host-assimilis_creator='+account, 'creator'), (200, self.client['id']))
        for session in ('creator', 'developer', 'admin', ''):
            self.assertEqual(self.me_with('__Host-assimilis_account='+account, session)[0], 401, session)

    def test_duplicate_cookies_and_extra_login_fields_fail_closed(self):
        self.login('SHAKIRCREATOR')
        creator = '__Host-assimilis_creator='+self.jar['__Host-assimilis_creator']
        self.assertEqual(self.me_with(creator+'; '+creator, 'creator')[0], 401)
        self.assertEqual(self.me_with(creator+'; '+creator, None)[0], 401)
        self.assertEqual(self.request('POST','/v1/login',{'username':'fixtureclient','password':self.password,'role':'developer'})[0], 400)

    def me_with(self, cookie, session):
        extra = {'X-Assimilis-Session':session} if session is not None else {}
        status, data, _ = self.request('GET', '/v1/me', cookie=cookie, **extra)
        return status, data.get('user', {}).get('id')

if __name__ == '__main__': unittest.main()
