"""TEST ONLY: disposable WSGI + synthetic loopback provider, never live state.
HTTPS browser uses a disposable self-signed loopback-only test certificate;
the production Application retains its exact Host/Origin authority checks.
"""
import http.client
import json
import os
from pathlib import Path
import signal
import ssl
import subprocess

import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs
from wsgiref.simple_server import make_server, WSGIServer, WSGIRequestHandler

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
sys.path.insert(0, str(ROOT / 'organelle/channels/wahgwan'))
from api import Application
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault
from wahgwan_connectors import ConnectorManager, transport

CALLBACK = '/wahgwan-oauth-callback'
class Quiet(WSGIRequestHandler):
    def log_message(self, *args): pass
class Threaded(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    def process_request_thread(self, request, address):
        # Chrome may preconnect without sending TLS yet; never block accept().
        try:
            request.settimeout(5)
            request = self.tls.wrap_socket(request, server_side=True)
        except (OSError, ssl.SSLError):
            request.close()
            return
        super().process_request_thread(request, address)

def main():
    stop = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    with tempfile.TemporaryDirectory(prefix='wahgwan-ui-', dir=os.environ['TMPDIR']) as directory:
        root = Path(directory)
        store = Store(root / 'store', 'fixture-owner')
        users = [store.create_user(store.developer(), dict(username=name, role='client', tenant_id=name,
                 password='Fixture-password-only')) for name in ('alice', 'bob')]
        staff = store.create_user(store.developer(), dict(username='staff',role='staff',tenant_id='alice',password='Fixture-password-only'))

        hub = HubStore(root / 'hub', store.user)
        cloud = hub.create_account(users[0], dict(label='Studio phone', channel='whatsapp', connection_mode='cloud'))
        mail = hub.create_account(users[0], dict(label='Studio mail', channel='gmail', connection_mode='oauth'))
        foreign = hub.create_account(users[1], dict(label='Private Bob phone', channel='whatsapp', connection_mode='cloud'))
        bot = hub.create_bot(users[0], dict(account_id=cloud['id'], label='Reception desk', playbook='Synthetic test instructions.'))
        hub.enqueue(users[0],dict(account_id=cloud['id'],bot_id=bot['id'],conversation_id='support-chat',event_id='fixture-event',text='Synthetic support request'))
        def account(actor, aid):
            for item in hub.accounts(actor):
                if item['id'] == aid: return item
            raise LookupError('Account unavailable')
        vault = ConnectorVault(root / 'vault', store.user, account)
        controls = {'disabled': False, 'delay': 0, 'provider_failure': False}
        counts = {'cloud': 0, 'exchange': 0, 'profile': 0, 'landing_with_cookie': 0, 'landing_without_cookie': 0}
        class Provider(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self): self.respond()
            def do_POST(self): self.respond()
            def respond(self):
                raw = self.rfile.read(int(self.headers.get('Content-Length', 0)))
                status = 200
                if self.command == 'GET' and self.path == '/v23.0/12345?fields=verified_name,display_phone_number,id':
                    assert self.headers['Authorization'] == 'Bearer SYNTHETIC_ACCESS_ONLY'
                    counts['cloud'] += 1
                    time.sleep(controls['delay'])
                    payload = {'id': '12345'}
                elif self.command == 'POST' and self.path == '/token':
                    form = parse_qs(raw.decode())
                    assert form['code'] == ['synthetic-code']
                    assert form['client_id'] == ['synthetic-google-client']
                    assert form['client_secret'] == ['SYNTHETIC_APP_ONLY']
                    assert form['redirect_uri'] == [origin + CALLBACK]
                    counts['exchange'] += 1
                    payload = dict(access_token='SYNTHETIC_MAIL_ACCESS', refresh_token='SYNTHETIC_MAIL_REFRESH',
                                   expires_in=3600, token_type='Bearer', scope=' '.join(transport.GMAIL_MINIMAL_SCOPES))
                elif self.command == 'GET' and self.path == '/gmail/v1/users/me/profile':
                    assert self.headers['Authorization'] == 'Bearer SYNTHETIC_MAIL_ACCESS'
                    counts['profile'] += 1
                    payload = {'emailAddress': 'fixture@example.test'}
                else:
                    raise AssertionError('Unexpected provider method/path')
                if controls['provider_failure']: status, payload = 503, {'error': 'synthetic failure'}
                data = json.dumps(payload).encode()
                self.send_response(status); self.send_header('Content-Length', str(len(data))); self.end_headers()
                self.wfile.write(data)
        provider = ThreadingHTTPServer(('127.0.0.1', 0), Provider)
        class LocalClient(transport.HTTPClient):
            def request(self, method, host, path, headers=None, body=None):
                assert (method, host, path) in (
                    ('GET', 'graph.facebook.com', '/v23.0/12345?fields=verified_name,display_phone_number,id'),
                    ('POST', 'oauth2.googleapis.com', '/token'),
                    ('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/profile'))
                return super().request(method, host, path, headers, body)
            def _connection(self, host, timeout):
                assert host in ('graph.facebook.com', 'oauth2.googleapis.com', 'gmail.googleapis.com')
                return http.client.HTTPConnection('127.0.0.1', provider.server_port, timeout=timeout)
        server = None
        def reply(start, status, data, headers=()):
            start(status, [('Content-Type', 'application/json'), ('Cache-Control', 'no-store'), *headers])
            return [json.dumps(data).encode()]
        def app(env, start):
            expected = '127.0.0.1:' + str(server.server_port)
            local = 'https://' + expected
            if env.get('HTTP_HOST') != expected or (env.get('HTTP_ORIGIN') not in (None, local)):
                return reply(start, '403 Forbidden', {'error': 'fixture origin denied'})
            path = env['PATH_INFO']
            if path == CALLBACK:
                counts['landing_with_cookie' if env.get('HTTP_COOKIE') else 'landing_without_cookie'] += 1
            if path == '/__fixture/login':
                idx = 1 if env['QUERY_STRING'] == 'bob' else 0
                identity = staff if env['QUERY_STRING'] == 'staff' else users[idx]
                return reply(start, '200 OK', {'ok': True}, [('Set-Cookie', 'assimilis_session=' + store.session(identity['id']) + '; HttpOnly; Secure; SameSite=Strict; Path=/')])
            if path == '/__fixture/control' and env['REQUEST_METHOD'] == 'POST':
                data = json.loads(env['wsgi.input'].read(int(env['CONTENT_LENGTH'])))
                assert not set(data) - set(controls)
                controls.update(data)
                return reply(start, '200 OK', {'ok': True})
            if path == '/__fixture/counts': return reply(start, '200 OK', counts)
            if path.startswith('/assimilis-api/'):
                env = dict(env, PATH_INFO=path[len('/assimilis-api'):])
                return (disabled if controls['disabled'] else enabled)(env, start)
            files = {'/wahgwan':'wahgwan.html', CALLBACK:'wahgwan-oauth-callback.html',
                     '/wahgwan.js':'wahgwan.js', '/wahgwan.css':'wahgwan.css',
                     '/wahgwan-oauth-callback.js':'wahgwan-oauth-callback.js'}
            if path == '/assimilis-login': return reply(start, '200 OK', {'fixture': 'login'})
            if path not in files or not (ROOT / 'webui/deployment' / files[path]).exists():
                return reply(start, '404 Not Found', {'error':'not_found'})
            file = ROOT / 'webui/deployment' / files[path]
            mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css'}[file.suffix]
            start('200 OK', [('Content-Type',mime), ('Referrer-Policy','no-referrer'), ('Cache-Control','no-store')])
            return [file.read_bytes()]
        server = make_server('127.0.0.1', 0, app, server_class=Threaded, handler_class=Quiet)
        origin = 'https://127.0.0.1:' + str(server.server_port)
        # Disposable certificate only. No production authority/origin rewriting.
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
                        '-keyout', str(root / 'test.key'), '-out', str(root / 'test.crt'),
                        '-days', '1', '-subj', '/CN=127.0.0.1',
                        '-addext', 'subjectAltName=IP:127.0.0.1'],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(root / 'test.crt', root / 'test.key')
        server.tls = tls
        manager = ConnectorManager(vault, origin=origin, http_client=LocalClient(), oauth_app=dict(
            client_id='synthetic-google-client', client_secret='SYNTHETIC_APP_ONLY', redirect_uri=origin + CALLBACK))
        enabled = Application(store, origin=origin, hub=hub, connectors=manager)
        disabled = Application(store, origin=origin, hub=hub)
        threads = [threading.Thread(target=s.serve_forever, daemon=True) for s in (provider, server)]
        try:
            for thread in threads: thread.start()
            print(json.dumps(dict(origin=origin, cloud=cloud['id'],
                                  mail=mail['id'], foreign=foreign['id'], principal=users[0]['id'],bot=bot['id'],staff=staff['id'])), flush=True)
            stop.wait()
        finally:
            for service in (server, provider): service.shutdown(); service.server_close()
            for thread in threads: thread.join(5)

if __name__ == '__main__': main()
