"""Link engine over a real Unix socket, real Store and HubStore, and a fake link client."""
import json
import os
from pathlib import Path
import queue
import socket
import sys
import tempfile
import threading
import time
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService, country_for

QR = 'data:image/png;base64,' + 'A' * 200


class FakeLink:
    """Plays the link service: answers infer and send, records what it was asked."""

    def __init__(self, path, *, reply='Hi! The mentorship is four weeks. Want the details?', send_ok=True):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(str(path))
        self.reply, self.send_ok = reply, send_ok
        self.inferred, self.sent, self.other = [], [], queue.Queue()
        self.buffer = b''
        threading.Thread(target=self.read, daemon=True).start()
        self.write(type='hello', version=1)

    def write(self, **value):
        self.sock.sendall(json.dumps(value).encode() + b'\n')

    def read(self):
        while True:
            try:
                chunk = self.sock.recv(65536)
            except OSError:
                return
            if not chunk:
                return
            self.buffer += chunk
            while b'\n' in self.buffer:
                line, self.buffer = self.buffer.split(b'\n', 1)
                message = json.loads(line)
                if message['type'] == 'infer':
                    self.inferred.append(message)
                    text = '{"name":"Andre","experience_level":"beginner","country":"unknown","communication_style":"brief"}' if message['json'] else self.reply
                    self.write(type='inferred', req=message['req'], ok=True, text=text)
                elif message['type'] == 'send':
                    self.sent.append(message)
                    if self.send_ok is None:
                        continue  # never answers: the engine must not guess
                    self.write(type='sent', op=message['op'], ok=self.send_ok, definite=False,
                               provider_id='true_%s@c.us_%d' % (message['to'], len(self.sent)) if self.send_ok else None)
                else:
                    self.other.put(message)

    def close(self):
        self.sock.close()


def wait(condition, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.02)
    raise AssertionError('condition not met in time')


class LinkEngineTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.client = self.store.create_user(self.store.developer(), dict(username='burmonte', role='client', tenant_id='burmonte',
                                                                           password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.client, dict(label='BURMONTE', channel='whatsapp', connection_mode='qr'))
        self.bot = self.hub.create_bot(self.client, dict(account_id=self.account['id'], label='BURMONTE sales',
                                                         playbook='Mentorship is USD 150 for four weeks.'))
        self.store.save_credential(self.client, 'openai', 'sk-fixture-only-123456')
        config = self.hub.bot_config(self.client, self.bot['id'])
        self.hub.update_bot_settings(self.client, self.bot['id'], dict(revision=config['revision'], provider='openai', model='fixture-model'))
        self.hub.set_link_enabled(self.client, self.account['id'], True)
        self.service = LinkService(self.store, self.hub, socket_path=root / 'link.sock', link_uid=os.getuid(), workers=2, poll=0.05).start()
        self.addCleanup(self.service.close)
        self.path = root / 'link.sock'

    def link(self, **options):
        fake = FakeLink(self.path, **options)
        self.addCleanup(fake.close)
        self.assertEqual(fake.other.get(timeout=5), dict(type='accounts', accounts=[self.account['id']]))
        fake.write(type='state', account=self.account['id'], state='connected', number='+18765550100')
        wait(lambda: self.hub.link_status(self.client, self.account['id'])['state'] == 'connected')
        return fake

    def inbound(self, fake, text, *, identifier='wamid-1', number='+18765550000', **extra):
        fake.write(type='inbound', account=self.account['id'],
                   message=dict(id=identifier, number=number, text=text, timestamp=int(time.time()), name='Dre', **extra))

    def chat(self, number='+18765550000'):
        return self.hub.chat(self.client, self.account['id'], 'wa:' + number)

    def test_customer_message_gets_an_automatic_ai_reply_through_the_outbox(self):
        fake = self.link()
        self.inbound(fake, 'Hi my name is Andre, how much is the mentorship?')
        wait(lambda: fake.sent)
        [send] = fake.sent
        self.assertEqual((send['account'], send['to']), (self.account['id'], '18765550000'))
        self.assertEqual(send['text'], 'Hi! The mentorship is four weeks. Want the details?')
        infer = fake.inferred[0]
        self.assertEqual((infer['provider'], infer['model'], infer['key']), ('openai', 'fixture-model', 'sk-fixture-only-123456'))
        self.assertIn('Mentorship is USD 150', infer['system'])
        self.assertEqual(infer['messages'][-1], dict(role='user', text='Hi my name is Andre, how much is the mentorship?'))
        wait(lambda: [m['delivery'] for m in self.chat()['messages']] == [None, 'provider_accepted'])
        wait(lambda: self.chat()['profile']['experience_level'] == 'beginner')
        profile = self.chat()['profile']
        self.assertEqual((profile['country'], profile['name'], profile['communication_style']), ('Jamaica', 'Andre', 'brief'))
        # A redelivered message is stored once and answered once.
        self.inbound(fake, 'Hi my name is Andre, how much is the mentorship?')
        time.sleep(0.3)
        self.assertEqual(len(fake.sent), 1)

    def test_qr_is_shown_only_to_the_owner_scope_and_only_while_fresh(self):
        fake = FakeLink(self.path)
        self.addCleanup(fake.close)
        fake.other.get(timeout=5)
        fake.write(type='qr', account=self.account['id'], image=QR)
        wait(lambda: self.hub.link_status(self.client, self.account['id'])['state'] == 'waiting_for_scan')
        self.assertEqual(self.service.response(self.client, 'GET', self.account['id'], {})[1]['link']['qr'], QR)
        other = self.store.create_user(self.store.developer(), dict(username='other', role='client', tenant_id='other',
                                                                     password='Fixture-password-only'))
        with self.assertRaises(LookupError):
            self.service.response(other, 'GET', self.account['id'], {})
        self.service.qr[self.account['id']] = (QR, time.monotonic() - 1)
        self.assertNotIn('qr', self.service.response(self.client, 'GET', self.account['id'], {})[1]['link'])
        fake.write(type='qr', account=self.account['id'], image='data:image/png;base64,<script>')
        time.sleep(0.2)
        self.assertNotIn('qr', self.service.response(self.client, 'GET', self.account['id'], {})[1]['link'])

    def test_reply_typed_on_the_phone_pauses_ai_for_that_chat(self):
        fake = self.link()
        self.inbound(fake, 'Hello?', identifier='wamid-a')
        wait(lambda: len(fake.sent) == 1)
        self.inbound(fake, 'I will handle this one myself', identifier='phone-1', from_me=True)
        wait(lambda: self.chat()['handoff'] and self.chat()['handoff']['ai_paused'])
        self.inbound(fake, 'Ok thanks', identifier='wamid-b')
        time.sleep(0.4)
        self.assertEqual(len(fake.sent), 1, 'no AI reply while a person is handling the chat')
        self.assertEqual([m['origin'] for m in self.chat()['messages']], ['inbound', 'ai', 'phone', 'inbound'])

    def test_our_own_sends_echoed_back_are_not_treated_as_phone_replies(self):
        fake = self.link()
        self.inbound(fake, 'Hello?')
        wait(lambda: [m['delivery'] for m in self.chat()['messages']][-1:] == ['provider_accepted'])
        self.inbound(fake, fake.sent[0]['text'], identifier='true_18765550000@c.us_1', from_me=True)
        time.sleep(0.3)
        self.assertIsNone(self.chat()['handoff'])

    def test_without_a_client_key_nothing_is_sent_and_the_owner_sees_why(self):
        self.store.delete_credential(self.client, 'openai')
        fake = self.link()
        self.inbound(fake, 'Hello?')
        wait(lambda: 'AI is off' in (self.hub.link_status(self.client, self.account['id'])['detail'] or ''))
        self.assertEqual((fake.inferred, fake.sent), ([], []))

    def test_unanswered_send_becomes_delivery_unknown_and_is_never_retried(self):
        import wahgwan_link
        self.addCleanup(setattr, wahgwan_link, 'SEND_TIMEOUT', wahgwan_link.SEND_TIMEOUT)
        wahgwan_link.SEND_TIMEOUT = 0.3
        fake = self.link(send_ok=None)
        self.inbound(fake, 'Hello?')
        wait(lambda: [m['delivery'] for m in self.chat()['messages']][-1:] == ['delivery_unknown'])
        time.sleep(0.4)
        self.assertEqual(len(fake.sent), 1)

    def test_hunt_mode_adds_the_bots_hunt_playbook(self):
        fake = self.link()
        self.inbound(fake, 'Hello?', identifier='wamid-a')
        wait(lambda: len(fake.inferred) >= 1)
        self.assertNotIn('HUNT MODE', fake.inferred[0]['system'])
        config = self.hub.bot_config(self.client, self.bot['id'])
        self.hub.update_bot_settings(self.client, self.bot['id'], dict(revision=config['revision'], hunt_playbook='Close on the Starter plan.'))
        self.hub.set_hunt(self.client, self.account['id'], 'wa:+18765550000', True)
        count = len(fake.inferred)
        self.inbound(fake, 'Tell me more', identifier='wamid-b')
        wait(lambda: any('HUNT MODE' in i['system'] for i in fake.inferred[count:]))
        self.assertIn('Close on the Starter plan.', [i for i in fake.inferred[count:] if not i['json']][0]['system'])

    def test_switching_linking_off_tells_the_link_service(self):
        fake = self.link()
        self.service.response(self.client, 'POST', self.account['id'], {'action': 'unlink'})
        self.assertEqual(fake.other.get(timeout=5), dict(type='logout', account=self.account['id']))
        self.assertEqual(fake.other.get(timeout=5), dict(type='accounts', accounts=[]))
        self.assertEqual(self.hub.link_status(self.client, self.account['id'])['state'], 'off')
        with self.assertRaises(ValueError):
            self.service.response(self.client, 'POST', self.account['id'], {'action': 'reboot'})

    def test_browser_routes_for_link_chats_chat_and_hunt(self):
        import io
        from deployment_app import AccountDeployment
        app = AccountDeployment(self.store, hub=self.hub, link=self.service)
        token = self.store.session(self.client['id'])
        def call(method, path, body=None, query=''):
            raw = json.dumps(body or {}).encode()
            env = dict(REQUEST_METHOD=method, PATH_INFO=path, QUERY_STRING=query, HTTP_HOST='elevedenbot.tech',
                       HTTP_ORIGIN='https://elevedenbot.tech', CONTENT_TYPE='application/json', CONTENT_LENGTH=str(len(raw)),
                       HTTP_COOKIE='__Host-assimilis_account=' + token, REMOTE_ADDR='127.0.0.1', **{'wsgi.input': io.BytesIO(raw)})
            status = []
            data = json.loads(b''.join(app(env, lambda s, h: status.append(int(s.split()[0])))))
            return status[0], data
        fake = self.link()
        self.inbound(fake, 'Hello there')
        wait(lambda: len(fake.sent) == 1)
        account = self.account['id']
        status, data = call('GET', '/v1/wahgwan/link/' + account)
        self.assertEqual((status, data['link']['state'], data['link']['number'], data['link']['service']),
                         (200, 'connected', '+18765550100', 'online'))
        status, data = call('GET', '/v1/wahgwan/chats', query='account_id=' + account)
        self.assertEqual(status, 200)
        [row] = data['chats']
        self.assertEqual((row['conversation_id'], row['country'], row['last_origin']), ('wa:+18765550000', 'Jamaica', 'ai'))
        self.assertIn(row['name'], ('Dre', 'Andre'), 'display name until the customer states theirs')
        wait(lambda: call('GET', '/v1/wahgwan/chat', query='account_id=%s&conversation_id=wa:%%2B18765550000' % account)[1]['chat']['messages'][-1]['delivery'] == 'provider_accepted')
        status, data = call('GET', '/v1/wahgwan/chat', query='account_id=%s&conversation_id=wa:%%2B18765550000&after=1' % account)
        self.assertEqual([m['origin'] for m in data['chat']['messages']], ['ai'])
        self.assertEqual(call('POST', '/v1/wahgwan/hunt', dict(account_id=account, conversation_id='wa:+18765550000', on=True))[1]['hunt']['hunt'], True)
        self.assertEqual(call('GET', '/v1/wahgwan/chat', query='account_id=' + account)[0], 400)
        self.assertEqual(call('GET', '/v1/wahgwan/webhooks/whatsapp/x')[0], 404)

    def test_end_to_end_with_the_real_node_link_service(self):
        import subprocess
        script = ROOT / 'organelle/channels/wahgwan/link/fixture_link.cjs'
        process = subprocess.Popen(['node', str(script), str(self.path), str(self.path.parent)], stdout=subprocess.PIPE, text=True)
        self.addCleanup(process.stdout.close)
        self.addCleanup(process.wait, 5)
        self.addCleanup(process.terminate)
        lines = []
        reader = threading.Thread(target=lambda: lines.extend(line for line in process.stdout), daemon=True)
        reader.start()
        wait(lambda: any('"sent"' in line for line in lines), timeout=15)
        sent = json.loads(next(line for line in lines if '"sent"' in line))['sent']
        self.assertEqual(sent, dict(to='18765550000@c.us', text='It is USD 150 for four weeks. Want to start?'))
        wait(lambda: [m['delivery'] for m in self.chat()['messages']] == [None, 'provider_accepted'])
        wait(lambda: self.chat()['profile']['interest'] == 'mentorship')
        self.assertEqual(self.hub.link_status(self.client, self.account['id'])['number'], '+18765550100')

    def test_deployment_needs_the_numeric_link_uid(self):
        # A user-name lookup would connect() to systemd-userdb, which the accounts unit forbids.
        import deployment_app
        from unittest import mock
        for value in ('', 'assimilis-link', '0'):
            with mock.patch.dict(os.environ, {'ASSIMILIS_WAHGWAN_LINK_UID': value}), self.assertRaises(RuntimeError):
                deployment_app.build_application(store=self.store, hub=self.hub, enable_link=True)
        with mock.patch.dict(os.environ, {'ASSIMILIS_WAHGWAN_LINK_UID': str(os.getuid() or 1)}), \
                mock.patch.object(deployment_app, 'LINK_SOCKET', str(self.path.parent / 'deploy.sock')):
            app = deployment_app.build_application(store=self.store, hub=self.hub, enable_link=True)
            self.addCleanup(app.application.link.close)
            self.assertTrue((self.path.parent / 'deploy.sock').exists())

    def test_country_comes_from_the_longest_calling_code(self):
        self.assertEqual(country_for('+18765550000'), 'Jamaica')
        self.assertEqual(country_for('+12125550000'), 'United States or Canada')
        self.assertEqual(country_for('+447700900000'), 'United Kingdom')
        self.assertEqual(country_for('+2348012345678'), 'Nigeria')


if __name__ == '__main__':
    unittest.main()
