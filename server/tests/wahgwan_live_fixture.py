"""TEST ONLY: real Application, HubStore and LinkService (no socket, no network) with a
linked BURMONTE-style line and synthetic chats, served over a disposable HTTPS origin."""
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
from socketserver import ThreadingMixIn
from wsgiref.simple_server import make_server, WSGIServer, WSGIRequestHandler

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from api import Application
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService, country_for


class Quiet(WSGIRequestHandler):
    def log_message(self, *args): pass


class Threaded(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    def process_request_thread(self, request, address):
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
    with tempfile.TemporaryDirectory(prefix='wahgwan-live-', dir=os.environ['TMPDIR']) as directory:
        root = Path(directory)
        store = Store(root / 'store', 'fixture-owner')
        client = store.create_user(store.developer(), dict(username='burmonte', role='client', tenant_id='burmonte', password='Fixture-password-only'))
        hub = HubStore(root / 'hub', store.user)
        account = hub.create_account(client, dict(label='BURMONTE line', channel='whatsapp', connection_mode='qr'))
        bot = hub.create_bot(client, dict(account_id=account['id'], label='BURMONTE sales', playbook='Synthetic playbook.'))
        link = LinkService(store, hub, socket_path=root / 'unused.sock', link_uid=os.getuid())
        link.google_client_path = str(root / 'google-client.json')
        now, counter = int(time.time()), [0]

        def inbound(number, text, reply=None, name=None):
            counter[0] += 1
            conversation = 'wa:' + number
            hub.ingest_whatsapp(account['id'], [dict(event_type='message', type='text', message_id='m%d' % counter[0], text=text,
                                                     timestamp=str(now), **{'from': number[1:]})])
            hub.merge_auto_profile(account['id'], conversation, {'country': country_for(number)}, 'phone_prefix')
            if name:
                hub.merge_auto_profile(account['id'], conversation, {'name': name}, 'whatsapp_name')
            if reply:
                message = hub.enqueue(client, dict(account_id=account['id'], bot_id=bot['id'], conversation_id=conversation,
                                                   event_id='ai:m%d' % counter[0], text=reply))
                hub.approve_send(client, hub.propose_send(client, message['id'], number)['id'])
                lease = hub.claim_send(client, 'fixture', 60)
                hub.mark_sending(client, lease['lease_token'])
                hub.settle_send(client, lease['lease_token'], outcome='provider_accepted', provider_message_id='p%d' % counter[0])

        for index in range(14):
            inbound('+18765550000', 'Question %d about the mentorship' % index, 'Answer %d from the AI' % index, name='Andre')
        inbound('+447700900123', 'Hello from London', 'Hi! How can we help?', name='Keisha')
        hub.merge_auto_profile(account['id'], 'wa:+18765550000', {'communication_style': 'brief', 'experience_level': 'beginner'}, 'customer_statement')
        hub.set_hunt(client, account['id'], 'wa:+18765550000', True)

        def reply(start, status, data):
            start(status, [('Content-Type', 'application/json'), ('Cache-Control', 'no-store')])
            return [json.dumps(data).encode()]

        def app(env, start):
            expected = '127.0.0.1:' + str(server.server_port)
            if env.get('HTTP_HOST') != expected:
                return reply(start, '403 Forbidden', {})
            path = env['PATH_INFO']
            if path == '/__fixture/login':
                start('200 OK', [('Set-Cookie', 'assimilis_session=' + store.session(client['id']) + '; HttpOnly; Secure; SameSite=Strict; Path=/'),
                                 ('Content-Type', 'application/json')])
                return [b'{}']
            if path == '/__fixture/login-creator':
                start('200 OK', [('Set-Cookie', 'assimilis_session=' + store.session(store.developer()['id']) + '; HttpOnly; Secure; SameSite=Strict; Path=/'),
                                 ('Content-Type', 'application/json')])
                return [b'{}']
            if path == '/__fixture/inbound' and env['REQUEST_METHOD'] == 'POST':
                data = json.loads(env['wsgi.input'].read(int(env['CONTENT_LENGTH'])))
                inbound(data['number'], data['text'], data.get('reply'))
                return reply(start, '200 OK', {})
            if path == '/__fixture/link' and env['REQUEST_METHOD'] == 'POST':
                data = json.loads(env['wsgi.input'].read(int(env['CONTENT_LENGTH'])))
                if data.get('qr'):
                    link.qr[account['id']] = (data['qr'], time.monotonic() + 60)
                hub.set_link_state(account['id'], data['state'], number=data.get('number'))
                return reply(start, '200 OK', {})
            if path == '/__fixture/state':
                return reply(start, '200 OK', dict(link=hub.link_status(client, account['id']), credentials=store.credentials(client),
                                                   deliveries=[d['status'] for d in hub.deliveries(client)]))
            if path.startswith('/assimilis-api/'):
                return api(dict(env, PATH_INFO=path[len('/assimilis-api'):]), start)
            files = {'/wahgwan': 'wahgwan.html', '/wahgwan.js': 'wahgwan.js', '/wahgwan.css': 'wahgwan.css', '/assimilis-app': 'app.html',
                     '/assimilis-app.js': 'app.js', '/assimilis-app.css': 'app.css', '/assimilis-google-bridge.gs': 'assimilis-google-bridge.gs'}
            if path not in files:
                return reply(start, '404 Not Found', {})
            file = ROOT / 'server/deployment' / files[path]
            start('200 OK', [('Content-Type', {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.gs': 'text/plain'}[file.suffix]), ('Cache-Control', 'no-store')])
            return [file.read_bytes()]

        server = make_server('127.0.0.1', 0, app, server_class=Threaded, handler_class=Quiet)
        origin = 'https://127.0.0.1:%d' % server.server_port
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', str(root / 'test.key'), '-out', str(root / 'test.crt'),
                        '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], check=True, capture_output=True)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(root / 'test.crt', root / 'test.key')
        server.tls = tls
        api = Application(store, origin=origin, hub=hub, link=link)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        print(json.dumps(dict(origin=origin, account=account['id'], bot=bot['id'])), flush=True)
        stop.wait()
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
