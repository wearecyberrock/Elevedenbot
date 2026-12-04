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
from wahgwan_link import Channel, LinkService, country_for
import assimilis_tools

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
                    profile = 'JSON only' in message['system']
                    memory = '{"name":"Andre","experience_level":"beginner","country":"unknown","communication_style":"brief","summary":"Andre is a beginner asking about price.","stage":"pricing","next_step":"offer the Starter plan","answered":["name: Andre","experience: beginner"]}'
                    text = memory if profile else (self.reply(message) if callable(self.reply) else self.reply)
                    first = message['attempts'][0]
                    self.write(type='inferred', req=message['req'], ok=True, text=text, provider=first['provider'], model=first['model'])
                elif message['type'] == 'media_text':
                    self.inferred.append(message)
                    self.write(type='media_done', req=message['req'], ok=True, text='how much is the course')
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
        self.assertEqual(infer['attempts'], [dict(provider='openai', model='fixture-model', key='sk-fixture-only-123456')])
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

    def test_creator_self_image_requires_bound_line_and_rechecks_authority(self):
        from unittest.mock import patch,Mock
        creator=self.store.developer();account=self.hub.create_account(creator,dict(label='media-owner',channel='whatsapp',connection_mode='qr'))
        self.hub.set_link_enabled(creator,account['id'],True)
        self.hub.set_link_state(account['id'],'connected',number='+18765550100')
        channel=Mock();channel.request.return_value={'ok':True,'media':{'mimetype':'image/png','data':'fixture'}}
        with patch.object(self.service,'connected',return_value=channel),patch.object(self.service,'owner_agent',return_value={'ok':True,'text':'MCP screenshot'}) as owner:
            result=self.service.media_text(account['id'],'wa:+18765550100','owner-image','image','',own=True)
            self.assertIn('MCP screenshot',result);self.assertEqual(owner.call_args.args[0],'owner_media')
            owner.reset_mock()
            self.service.media_text(account['id'],'wa:+18765550999','foreign','image','',own=True)
            owner.assert_not_called()
            # A customer's image on the creator's own line (no media key of its own) is read as evidence.
            self.service.media_text(account['id'],'wa:+18765550100','forwarded','image','',own=False)
            self.assertEqual(owner.call_args.kwargs.get('purpose'),'evidence')

    def test_owner_prefix_is_not_duplicated(self):
        result=self.service.owner_text({'ok':True,'text':'Assimilis · Assimilis · Hello','engine':'fixture'},self.account['id'])
        self.assertEqual(result,'Assimilis · Hello')

    def test_local_voice_route_is_requested_without_saved_api_attempts(self):
        from unittest.mock import patch
        fake = self.link()
        with patch.object(self.service, 'attempts', return_value=[]):
            result=self.service.media_text(self.account['id'],'wa:+18765550000','local-voice','voice','')
        self.assertIn('how much is the course',result)
        media=[m for m in fake.inferred if m['type']=='media_text'][-1]
        self.assertEqual(media['attempts'],[])
        self.assertEqual(media['account'],self.account['id'])

    def test_client_image_never_borrows_creator_vision(self):
        from unittest.mock import patch
        fake=self.link()
        with patch.object(self.service,'attempts',return_value=[]),patch.object(self.service,'owner_agent') as owner:
            self.service.media_text(self.account['id'],'wa:+18765550000','client-image','image','')
            owner.assert_not_called()

    def test_voice_note_is_transcribed_with_the_clients_key_and_answered(self):
        fake = self.link()
        self.inbound(fake, '', identifier='voice-1', media_type='ptt')
        wait(lambda: fake.sent)
        media = [m for m in fake.inferred if m['type'] == 'media_text'][0]
        self.assertEqual((media['kind'], media['attempts'][0]['key']), ('voice', 'sk-fixture-only-123456'))
        self.assertEqual(self.chat()['messages'][0]['text'], '[Voice note] how much is the course')
        reply = [m for m in fake.inferred if m['type'] == 'infer'][0]
        self.assertEqual(reply['messages'][-1]['text'], '[Voice note] how much is the course')

    def test_quiet_leads_get_follow_ups_only_when_switched_on_and_never_after_bye(self):
        fake = self.link(reply='Want me to send the details?')
        for identifier, number, text in (('f1', '+18765550001', 'How much is it?'), ('f2', '+18765550002', 'Ok bye'),
                                         ('f3', '+18765550003', 'Me a go sleep now'), ('f4', '+18765550004', 'Tell me more')):
            self.inbound(fake, text, identifier=identifier, number=number)
        wait(lambda: len(fake.sent) == 4)
        later = time.time() + 3600
        self.assertEqual(self.service.follow_up_pass(now=later), 0, 'off by default')
        config = self.hub.bot_config(self.client, self.bot['id'])
        self.hub.update_bot_settings(self.client, self.bot['id'], dict(revision=config['revision'], follow_up_minutes=10))
        self.hub.set_hunt(self.client, self.account['id'], 'wa:+18765550004', True)
        self.assertEqual(self.service.follow_up_pass(now=time.time() + 60), 0, 'not quiet long enough yet')
        self.assertEqual(self.service.follow_up_pass(now=later), 2, 'f1 and the hunt lead f4; never bye or sleep')
        wait(lambda: len(fake.sent) == 6)
        self.assertEqual(sorted(m['to'] for m in fake.sent[4:]), ['18765550001', '18765550004'])
        followups = [m for m in fake.inferred if m['type'] == 'infer' and 'Follow-up' in m['system']]
        self.assertEqual(len(followups), 2)
        self.assertEqual(self.chat('+18765550001')['messages'][-1]['origin'], 'followup')
        wait(lambda: self.chat('+18765550004')['messages'][-1]['delivery'] == 'provider_accepted')
        much_later = time.time() + 4 * 3600
        self.assertEqual(self.service.follow_up_pass(now=much_later), 1, 'hunt mode gets one more; standard leads only one')
        self.hub.change_handoff(self.client, dict(bot_id=self.bot['id'], conversation_id='wa:+18765550004', action='open', version=0, reason='mine'))
        self.assertEqual(self.service.follow_up_pass(now=much_later + 3600), 0, 'a person took over')

    def test_a_repeated_reply_is_rewritten_once_then_withheld_for_a_person(self):
        drafts = iter(['Hi! The course is USD 150. Want to start?', 'Hi! The course is USD 150. Want to start?',
                       'Great question: it runs four weeks with live sessions. Shall I book you in?'])
        fake = self.link(reply=lambda message: next(drafts))
        self.inbound(fake, 'How much?', identifier='r1')
        wait(lambda: len(fake.sent) == 1)
        wait(lambda: len(self.chat()['messages']) >= 2 and self.chat()['messages'][-1]['delivery'] == 'provider_accepted')  # the first reply is committed as sent in the chat history before the customer answers
        self.inbound(fake, 'And how long is it?', identifier='r2')
        wait(lambda: len(fake.sent) == 2)
        retry = [m for m in fake.inferred if 'first draft was rejected' in m.get('system', '')]
        self.assertEqual(len(retry), 1)
        self.assertIn('repeats your earlier message', retry[0]['system'])
        self.assertEqual(fake.sent[1]['text'], 'Great question: it runs four weeks with live sessions. Shall I book you in?')
        # Two repeats in a row: nothing is sent and a person is asked to step in.
        fake.reply = 'Hi! The course is USD 150. Want to start?'
        self.inbound(fake, 'Hello??', identifier='r3')
        wait(lambda: self.chat()['handoff'] and self.chat()['handoff']['ai_paused'])
        self.assertEqual(len(fake.sent), 2)
        self.assertIn('repeating itself', self.chat()['handoff']['reason'])

    def test_memory_is_kept_and_known_facts_are_never_asked_again(self):
        fake = self.link(reply=lambda message: "What's your name?" if 'rejected' not in message['system'] else 'Nice, Andre. Starter is USD 50. Want it?')
        self.inbound(fake, 'Hi my name is Andre, how much?', identifier='m1')
        wait(lambda: len(fake.sent) == 1)
        wait(lambda: self.chat()['profile']['memory'].get('stage') == 'pricing')
        memory_call = [m for m in fake.inferred if 'JSON only' in m['system']][0]
        self.assertEqual([t['role'] for t in memory_call['messages']], ['user'], 'one transcript message ending with the customer')
        wait(lambda: len(self.chat()['messages']) >= 2 and self.chat()['messages'][-1]['delivery'] == 'provider_accepted')  # the first reply is committed as sent in the chat history before the customer answers
        self.inbound(fake, 'ok', identifier='m2')
        wait(lambda: len(fake.sent) == 2)
        replies = [m for m in fake.inferred if 'JSON only' not in m['system']]
        self.assertIn('Already answered: name: Andre', replies[-1]['system'])
        self.assertIn('do not greet or introduce the business again', replies[-1]['system'])
        self.assertIn('first draft was rejected', replies[-1]['system'])
        self.assertEqual(fake.sent[1]['text'], 'Nice, Andre. Starter is USD 50. Want it?')

    def test_chat_notes_spot_repeats_and_complaints(self):
        turns = [dict(role='user', text='Can I get more info?'), dict(role='assistant', text='Hi! May I have your name?'),
                 dict(role='user', text='Can I get more info?')]
        notes = ' '.join(LinkService.chat_notes(turns))
        self.assertIn('same message again', notes)
        self.assertIn('give real information', notes)
        self.assertIn('You ask this already', 'You ask this already')
        self.assertIn('Apologise', ' '.join(LinkService.chat_notes([dict(role='assistant', text='x'), dict(role='user', text='You ask this already')])))
        check = LinkService.repetition_problem
        turns = [dict(role='assistant', text='Hi! Welcome to BURMONTE.'), dict(role='user', text='I am Andre')]
        self.assertIn('name', check(None, "Nice! What's your name?", turns, {'memory': {'answered': ['name: Andre']}}))
        self.assertIsNone(check(None, "Nice! What's your name?", turns, {'name': 'Dre', 'memory': {}}), 'a display name alone is not known')
        self.assertIn('budget', check(None, 'How much are you looking to invest?', turns, {'budget_tier': 'low', 'memory': {}}))
        self.assertIn('greets', check(None, 'Thanks for reaching out to BURMONTE!', turns, {'memory': {}}))
        self.assertIsNone(check(None, 'The Starter plan is USD 50 a month.', turns, {'memory': {}}))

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
        self.assertIn('Close on the Starter plan.', [i for i in fake.inferred[count:] if 'JSON only' not in i['system']][0]['system'])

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
                mock.patch.object(deployment_app, 'LINK_SOCKET', str(self.path.parent / 'deploy.sock')), \
                mock.patch.object(deployment_app, 'OWNER_SOCKET', str(self.path.parent / 'deploy-owner.sock')), \
                mock.patch.object(deployment_app, 'AGENTS_SOCKET', str(self.path.parent / 'deploy-agents.sock')), \
                mock.patch.object(deployment_app, 'MEMORY_SOCKET', str(self.path.parent / 'deploy-memory.sock')):
            app = deployment_app.build_application(store=self.store, hub=self.hub, enable_link=True)
            self.addCleanup(app.application.link.close)
            self.assertTrue((self.path.parent / 'deploy.sock').exists())

    def test_country_comes_from_the_longest_calling_code(self):
        self.assertEqual(country_for('+18765550000'), 'Jamaica')
        self.assertEqual(country_for('+12125550000'), 'United States or Canada')
        self.assertEqual(country_for('+447700900000'), 'United Kingdom')
        self.assertEqual(country_for('+2348012345678'), 'Nigeria')


class FakeOwner(FakeLink):
    """Plays the root owner-agent bridge."""

    def __init__(self, path, result):
        self.result = result
        super().__init__(path)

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
                self.inferred.append(message)
                self.write(type='owner_done', req=message['req'], **self.result(message))


class OwnerLineTests(LinkEngineTests):
    """The creator's own line: self chat goes to the owner agents, customers to the bot."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.client = self.store.developer()
        self.store.set_creator_password(self.client, 'Disposable-cli-pass-123')
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.client, dict(label='Shakir', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(self.client, self.account['id'], True)
        self.path = root / 'link.sock'
        self.service = LinkService(self.store, self.hub, socket_path=self.path, link_uid=os.getuid(), owner_socket_path=root / 'owner.sock',
                                   owner_uid=os.getuid(), workers=2, poll=0.05).start()
        self.addCleanup(self.service.close)
        self.owner_path = root / 'owner.sock'

    def test_customer_image_on_the_creators_line_is_read_as_evidence(self):
        # Owner decision 2026-11-14: receipts, bank transfers and IDs that customers send to the creator's own line are
        # read (tool-free, evidence prompt) with the creator's vision when the line has no media key of its own.
        from unittest.mock import patch, Mock
        self.hub.set_link_state(self.account['id'], 'connected', number='+18765550100')
        channel=Mock();channel.request.return_value={'ok':True,'media':{'mimetype':'image/jpeg','data':'fixture'}}
        with patch.object(self.service,'attempts',return_value=[]),patch.object(self.service,'connected',return_value=channel), \
                patch.object(self.service,'owner_agent',return_value={'ok':True,'text':'Kind: payment receipt\nConfidence: high'}) as owner:
            result=self.service.media_text(self.account['id'],'wa:+18765550000','client-image','image','')
            self.assertEqual(owner.call_args.kwargs.get('purpose'),'evidence')
            self.assertIn('Kind: payment receipt',result)
        # A client business's line (not the creator's) never uses the creator's vision.
        other=self.store.create_user(self.client,dict(username='biz',role='client',tenant_id='biz',password='Fixture-password-123'))
        acc=self.hub.create_account(other,dict(label='Biz',channel='whatsapp',connection_mode='qr'))
        with patch.object(self.service,'attempts',return_value=[]),patch.object(self.service,'owner_agent') as owner:
            self.service.media_text(acc['id'],'wa:+18765550001','biz-image','image','')
            owner.assert_not_called()

    test_client_image_never_borrows_creator_vision = None

    # The business-line tests from the parent class do not apply here.
    test_customer_message_gets_an_automatic_ai_reply_through_the_outbox = None
    test_qr_is_shown_only_to_the_owner_scope_and_only_while_fresh = None
    test_reply_typed_on_the_phone_pauses_ai_for_that_chat = None
    test_our_own_sends_echoed_back_are_not_treated_as_phone_replies = None
    test_without_a_client_key_nothing_is_sent_and_the_owner_sees_why = None
    test_unanswered_send_becomes_delivery_unknown_and_is_never_retried = None
    test_hunt_mode_adds_the_bots_hunt_playbook = None
    test_switching_linking_off_tells_the_link_service = None
    test_browser_routes_for_link_chats_chat_and_hunt = None
    test_end_to_end_with_the_real_node_link_service = None
    test_deployment_needs_the_numeric_link_uid = None
    test_voice_note_is_transcribed_with_the_clients_key_and_answered = None
    test_quiet_leads_get_follow_ups_only_when_switched_on_and_never_after_bye = None
    test_a_repeated_reply_is_rewritten_once_then_withheld_for_a_person = None
    test_memory_is_kept_and_known_facts_are_never_asked_again = None

    def owner(self, result):
        fake = FakeOwner(self.owner_path, result)
        self.addCleanup(fake.close)
        wait(lambda: self.service.owner_channel is not None)
        return fake

    def own(self, fake, text, identifier):
        fake.write(type='inbound', account=self.account['id'],
                   message=dict(id=identifier, number='+18765550100', text=text, timestamp=int(time.time()), self=True))

    def test_owner_bridge_keys_are_scoped_to_trusted_creator_id(self):
        from unittest import mock
        bridge = dict(GOOGLE_BRIDGE_URL='https://script.google.com/fixture', GOOGLE_BRIDGE_TOKEN='fixture-token')
        for name, value in dict(bridge, NOTION_API_KEY='not-for-owner', HERMES_HOME='/wrong').items():
            if name != 'HERMES_HOME':
                self.store.save_tool_key(self.client, name, value)
        channel = mock.Mock()
        channel.request.return_value = dict(ok=True)
        self.service.owner_channel = channel
        self.addCleanup(setattr, self.service, 'owner_channel', None)
        self.service.owner_agent('owner_turn', actor=self.client, text='status', who='any display name')
        payload = channel.request.call_args.args[0]
        self.assertEqual(payload['tool_env'], bridge)
        self.assertNotIn('actor', payload)
        admin = self.store.create_user(self.client, dict(username='adminfixture', role='admin', password='Fixture-password-only'))
        for actor in (admin, dict(self.client, id=admin['id']), None):
            with mock.patch.object(self.store, 'tool_env', side_effect=AssertionError('must not read vault')):
                self.service.owner_agent('owner_turn', actor=actor, text='status', who='SHAKIRCREATOR', tool_env=bridge)
            self.assertNotIn('tool_env', channel.request.call_args.args[0])
        self.service.owner_agent('customer_turn', actor=self.client, tool_env=bridge)
        self.assertNotIn('tool_env', channel.request.call_args.args[0])

    def test_self_chat_goes_to_the_owner_agents_and_the_answer_comes_back(self):
        self.store.save_tool_key(self.client, 'GOOGLE_BRIDGE_TOKEN', 'fixture-token')
        agents = self.owner(lambda m: dict(ok=True, engine='claude', text='All services are up.', failed=['hermes: quota', 'agy: timeout']))
        fake = self.link()
        self.own(fake, 'hey Eden how are the servers?', 'self-1')
        wait(lambda: fake.sent)
        [request] = agents.inferred
        self.assertEqual(request.get('tool_env'), {'GOOGLE_BRIDGE_TOKEN': 'fixture-token'})
        self.assertEqual((request['type'], request['text'], request['who'], request['act']), ('owner_turn', 'how are the servers?', 'SHAKIRCREATOR', False))
        self.assertEqual(fake.sent[0]['to'], '18765550100')
        self.assertEqual(fake.sent[0]['text'], 'Assimilis · All services are up.')
        self.own(fake, 'which agent answered that?', 'self-ask')
        wait(lambda: len(fake.sent) == 2)
        self.assertIn('came from claude', fake.sent[1]['text'])
        self.assertIn('hermes: quota', fake.sent[1]['text'])
        self.assertEqual(len(agents.inferred), 1, 'answered from memory, no agent run')
        # Our reply coming back into the self chat is not a new request, and neither is the old bot.
        self.own(fake, fake.sent[1]['text'], 'self-echo')
        self.own(fake, '[Eden] [Hermes] Received.', 'old-bot')
        self.own(fake, 'cmdshut', 'old-bot-command')
        time.sleep(0.4)
        self.assertEqual(len(agents.inferred), 1)

    def test_self_chat_recalls_and_learns_memory(self):
        tenant = self.service.tenant_id(self.hub._scope({'id': self.store.creator_id}))
        self.service.memory.add(tenant, 'Shakir favourite colour is red', source='person', trusted=True)
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text='Understood.\n```remember\nShakir prefers concise answers\nwhy: efficiency\n```'))
        fake = self.link()
        self.own(fake, 'What colour do I like?', 'self-mem-1')
        wait(lambda: fake.sent)
        req = agents.inferred[-1]
        self.assertIn('Shakir favourite colour is red', req.get('remembered', ''))
        self.assertIn('You have a long-term memory for this workspace', req.get('memory_prompt', ''))
        self.assertEqual(fake.sent[0]['text'], 'Assimilis · Understood.')
        facts = [f['content'] for f in self.service.memory.items(tenant)['facts']]
        self.assertIn('Shakir prefers concise answers', facts)
        # Note directive in user text
        self.own(fake, 'remember(office is in Portmore)', 'self-mem-2')
        wait(lambda: len(fake.sent) == 2)
        facts2 = [f['content'] for f in self.service.memory.items(tenant)['facts']]
        self.assertIn('office is in Portmore', facts2)

    def test_hes_free_text_supplies_trusted_actor_to_owner_bridge(self):
        from unittest import mock
        self.store.save_tool_key(self.client, 'GOOGLE_BRIDGE_TOKEN', 'fixture-token')
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text='Logged.'))
        with mock.patch.object(self.service, 'hes_context', return_value='HES contract'), mock.patch.object(
                self.service, 'hes_reply', return_value='Logged.'):
            req = self.service.hes_free_text(self.client, 'an unusual log')
            wait(lambda: self.service.hes_jobs[req]['status'] != 'running')
        self.assertEqual(self.service.hes_jobs[req]['status'], 'done')
        self.assertEqual(agents.inferred[0].get('tool_env'), {'GOOGLE_BRIDGE_TOKEN': 'fixture-token'})
        self.assertFalse(agents.inferred[0]['act'])

    def test_system_requests_wait_for_approval_in_the_workspace(self):
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text='Restarted.'))
        fake = self.link()
        self.own(fake, 'restart the webui service', 'self-2')
        wait(lambda: fake.sent)
        self.assertIn('Reply approve or yes to proceed, or no to stop.', fake.sent[0]['text'])
        self.assertNotIn('Approve it in Wha Gwan', fake.sent[0]['text'])
        self.assertEqual(agents.inferred, [], 'nothing runs before approval')
        [waiting] = self.service.owner_requests_response(self.client, 'GET', None, {})[1]['requests']
        self.assertEqual((waiting['text'], waiting['status']), ('restart the webui service', 'waiting'))
        self.service.owner_requests_response(self.client, 'POST', waiting['id'], {'approve': True})
        wait(lambda: len(fake.sent) == 2)
        self.assertEqual(agents.inferred[0].get('tool_env'), {})
        self.assertEqual((agents.inferred[0]['act'], fake.sent[1]['text']), (True, 'Assimilis · Restarted.'))
        with self.assertRaises(ValueError):
            self.service.owner_requests_response(self.client, 'POST', waiting['id'], {'approve': True})

    def test_the_creators_dashboard_chat_works_like_the_self_chat(self):
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text='Done.' if m['act'] else 'Morning, Shakir.'))
        fake = self.link()
        self.own(fake, 'hi', 'self-0')  # the line reports its own number as it comes up
        wait(lambda: fake.sent)
        texts = lambda: [m['text'] for m in self.hub.agent_messages(self.client)]
        status, data = self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'how is my day looking?'})
        self.assertEqual((status, data['queued']), (202, True))
        wait(lambda: 'Morning, Shakir.' in texts())
        request = agents.inferred[-1]
        self.assertEqual((request['type'], request['act'], request['who']), ('owner_turn', False, 'SHAKIRCREATOR'))
        self.assertNotIn(assimilis_tools.WELCOME, texts(), 'the owner gets no client welcome')
        self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'restart the webui service'})
        wait(lambda: any('Approve it in Wha Gwan' in t for t in texts()))
        runs = len(agents.inferred)
        [waiting] = self.service.owner_requests_response(self.client, 'GET', None, {})[1]['requests']
        self.assertEqual(waiting['text'], 'restart the webui service')
        self.service.owner_requests_response(self.client, 'POST', waiting['id'], {'approve': True})
        wait(lambda: any(t.startswith('Approved request done.') for t in texts()))
        self.assertEqual((len(agents.inferred), agents.inferred[-1]['act']), (runs + 1, True))

    def test_customers_on_the_owner_line_use_the_bot_then_tool_free_claude(self):
        agents = self.owner(lambda m: dict(ok=True, engine='claude', text='Hi! Shakir will get back to you.'))
        bot = self.hub.create_bot(self.client, dict(account_id=self.account['id'], label='Eden', playbook='Be friendly.'))
        config = self.hub.bot_config(self.client, bot['id'])
        self.hub.update_bot_settings(self.client, bot['id'], dict(revision=config['revision'], reply_only_to=['+18768127690']))
        fake = self.link()
        self.inbound(fake, 'Hello?', identifier='c1', number='+18761112222')
        time.sleep(0.4)
        self.assertEqual((agents.inferred, fake.sent), ([], []), 'numbers off the test list get no AI reply')
        self.inbound(fake, 'Yo Shakir, you there?', identifier='c2', number='+18768127690')
        wait(lambda: fake.sent)
        [request] = agents.inferred
        self.assertEqual(request['type'], 'customer_turn')
        self.assertIn('Be friendly.', request['system'])
        self.assertEqual((fake.sent[0]['to'], fake.sent[0]['text']), ('18768127690', 'Hi! Shakir will get back to you.'))


    def test_requests_route_through_the_http_application(self):
        import io
        from deployment_app import AccountDeployment
        app = AccountDeployment(self.store, hub=self.hub, link=self.service)
        token = self.store.session(self.client['id'])
        def call(method, path, body=None):
            raw = json.dumps(body or {}).encode()
            env = dict(REQUEST_METHOD=method, PATH_INFO=path, HTTP_HOST='elevedenbot.tech', HTTP_ORIGIN='https://elevedenbot.tech',
                       CONTENT_TYPE='application/json', CONTENT_LENGTH=str(len(raw)), HTTP_COOKIE='__Host-assimilis_creator=' + token,
                       REMOTE_ADDR='127.0.0.1', **{'wsgi.input': io.BytesIO(raw)})
            status = []
            data = json.loads(b''.join(app(env, lambda s, h: status.append(int(s.split()[0])))))
            return status[0], data
        identifier = self.hub.add_owner_request(self.account['id'], 'deploy the update')
        status, data = call('GET', '/v1/wahgwan/owner-requests')
        self.assertEqual((status, [r['id'] for r in data['requests']]), (200, [identifier]))
        self.assertEqual(call('POST', '/v1/wahgwan/owner-requests/' + identifier, {'approve': False})[1]['request']['status'], 'declined')


    def test_agents_send_proactively_from_the_owner_line_only(self):
        agents = self.owner(lambda m: dict(ok=True))
        fake = self.link()
        agents.write(type='owner_send', req='s1', to='+18761234567', text='Morning! New class at 7.')
        wait(lambda: any(m.get('type') == 'owner_send_done' for m in agents.inferred))
        done = [m for m in agents.inferred if m.get('type') == 'owner_send_done'][0]
        self.assertEqual((done['ok'], fake.sent[0]['to'], fake.sent[0]['text']), (True, '18761234567', 'Morning! New class at 7.'))
        chat = self.hub.chat(self.client, self.account['id'], 'wa:+18761234567')
        self.assertEqual([(m['origin'], m['text']) for m in chat['messages']], [('agent', 'Morning! New class at 7.')])
        self.assertIsNone(chat['handoff'], 'a proactive send does not pause AI')
        agents.write(type='owner_send', req='s2', to='12345', text='x')
        wait(lambda: len([m for m in agents.inferred if m.get('type') == 'owner_send_done']) == 2)
        self.assertFalse([m for m in agents.inferred if m.get('type') == 'owner_send_done'][1]['ok'])
        agents.write(type='owner_send', req='s3', to='+18761234567', text='From requested line', **{'from': '18765550100'})
        wait(lambda: len([m for m in agents.inferred if m.get('type') == 'owner_send_done']) == 3)
        self.assertTrue([m for m in agents.inferred if m.get('type') == 'owner_send_done'][2]['ok'])
        agents.write(type='owner_send', req='s4', to='+18761234567', text='Bad line', **{'from': '0000000000'})
        wait(lambda: len([m for m in agents.inferred if m.get('type') == 'owner_send_done']) == 4)
        self.assertFalse([m for m in agents.inferred if m.get('type') == 'owner_send_done'][3]['ok'])

    def test_send_tool_round_trip_through_the_spool(self):
        import assimilis_send
        spool = self.path.parent / 'spool'
        def bridge():
            deadline = time.time() + 5
            while time.time() < deadline:
                for item in spool.glob('*.json'):
                    request = json.loads(item.read_text())
                    (spool / (item.stem + '.result')).write_text(json.dumps(dict(ok=request['to'] == '+18761234567', provider_id='p1')))
                    item.unlink()
                    return
                time.sleep(0.05)
        threading.Thread(target=bridge, daemon=True).start()
        image = self.path.parent / 'flyer.png'
        image.write_bytes(b'\x89PNG fake')
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = assimilis_send.main(['--to', '+18761234567', '--from', '8763293677', '--text', 'Flyer', '--image', str(image)], spool=spool, wait=5)
        self.assertEqual((code, json.loads(out.getvalue())['provider_id']), (0, 'p1'))


class ClientAssistantTests(LinkEngineTests):
    def test_client_self_chat_answers_from_their_business_on_their_own_keys(self):
        fake = self.link(reply='Two chats today; Dre is waiting on a price.')
        self.inbound(fake, 'Hi my name is Andre, how much?', identifier='c1')
        wait(lambda: len(fake.sent) == 1)
        wait(lambda: self.chat()['profile'].get('name') == 'Andre')  # the stated name replaces the WhatsApp name 'Dre'
        fake.write(type='inbound', account=self.account['id'], message=dict(id='self-1', number='+18765550100', text='Who wrote today?',
                                                                            timestamp=int(time.time()), self=True))
        wait(lambda: len(fake.sent) == 2)
        self.assertEqual((fake.sent[1]['to'], fake.sent[1]['text']), ('18765550100', 'Wha Gwan · Two chats today; Dre is waiting on a price.'))
        prompt = [i for i in fake.inferred if 'private assistant' in i['system']][0]['system']
        self.assertIn('Andre', prompt)
        self.assertNotIn('18765550100', prompt.split('Chats')[1], 'the self chat is not listed as a customer')

    def test_fallbacks_are_tried_with_the_clients_own_keys_only(self):
        self.store.save_credential(self.client, 'anthropic', 'sk-ant-fixture-only-1234')
        config = self.hub.bot_config(self.client, self.bot['id'])
        self.hub.update_bot_settings(self.client, self.bot['id'], dict(revision=config['revision'], fallbacks=[
            dict(provider='anthropic', model='claude-haiku'), dict(provider='gemini', model='gemini-flash')]))
        fake = self.link()
        self.inbound(fake, 'Hello?')
        wait(lambda: fake.inferred)
        self.assertEqual([(a['provider'], a['model']) for a in fake.inferred[0]['attempts']],
                         [('openai', 'fixture-model'), ('anthropic', 'claude-haiku')], 'no gemini key saved, so no gemini attempt')


class FakeParallel(FakeLink):
    """Plays AssimilisParallel: answers agent turns and file requests."""

    def __init__(self, path):
        self.chatgpt_connected = False
        super().__init__(path)

    def read(self):
        while True:
            try:
                chunk = self.sock.recv(1 << 20)
            except OSError:
                return
            if not chunk:
                return
            self.buffer += chunk
            while b'\n' in self.buffer:
                line, self.buffer = self.buffer.split(b'\n', 1)
                message = json.loads(line)
                self.inferred.append(message)
                if message['type'] == 'agent_turn':
                    self.write(type='agent_done', req=message['req'], result=dict(ok=True, text='Here is your spending sheet.', files=['spending.xlsx']))
                elif message['type'] in ('send_email', 'web_push'):
                    self.write(type=message['type'] + '_done', req=message['req'], ok=True, status=201)
                elif message['type'].startswith('google_'):
                    connected = message['type'] == 'google_exchange'
                    self.write(type='google_done', req=message['req'], ok=True, connected=connected, scopes=['drive.file'] if connected else [])
                elif message['type'] == 'chatgpt':
                    action = message['request']['action']
                    reply = dict(start=dict(ok=True, url='https://auth.openai.com/codex/device', user_code='ABCD-1234', device_auth_id='dev-secret', interval=5),
                                 wait=dict(ok=True, waiting=True), status=dict(ok=True, connected=self.chatgpt_connected),
                                 disconnect=dict(ok=True, connected=False))[action]
                    self.write(type='chatgpt_done', req=message['req'], **reply)
                    if action == 'wait':
                        self.chatgpt_connected = True
                        self.write(type='agent_event', tenant=message['tenant'], event='chatgpt', ok=True)
                elif message['type'] == 'clawlink':
                    action = message['request']['action']
                    if action == 'finish':
                        self.clawlink_approved = getattr(self, 'clawlink_approved', 0) + 1
                    approved = getattr(self, 'clawlink_approved', 0) >= 2  # the first finish is before approval
                    reply = dict(begin=dict(ok=True, connected=False, url='https://claw-link.dev/hermes/approve/hbs_1'),
                                 finish=dict(ok=True, connected=True) if approved else dict(ok=False, waiting=True, error='Not approved yet.'),
                                 status=dict(ok=True, connected=approved), disconnect=dict(ok=True, connected=False))[action]
                    if action == 'disconnect':
                        self.clawlink_approved = 0
                    self.write(type='clawlink_done', req=message['req'], **reply)
                elif message['type'] == 'agent_file':
                    import base64
                    self.write(type='agent_file_done', req=message['req'], ok=True, mimetype='application/vnd.ms-excel',
                               data=base64.b64encode(b'sheet').decode())


class AgentTests(LinkEngineTests):
    """Each workspace's own Assimilis agent, run by AssimilisParallel."""

    def setUp(self):
        super().setUp()
        self.service.close()
        # A stopped fixture must not reuse its still-live process PID guard.
        self.path = self.path.parent / 'agents-link.sock'
        self.agents_path = self.path.parent / 'agents.sock'
        self.service = LinkService(self.store, self.hub, socket_path=self.path, link_uid=os.getuid(), owner_uid=os.getuid(),
                                   agents_socket_path=self.agents_path, workers=2, poll=0.05).start()
        self.addCleanup(self.service.close)

    def parallel(self):
        fake = FakeParallel(self.agents_path)
        self.addCleanup(fake.close)
        wait(lambda: self.service.agents_channel is not None)
        return fake

    def test_settings_owners_pick_models_admins_pick_tools(self):
        with self.assertRaises(ValueError):
            self.hub.set_agent_settings(self.client, dict(toolsets=['terminal']))
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        creator = self.store.developer()
        with self.assertRaises(ValueError):
            self.hub.set_agent_settings(creator, dict(toolsets=['computer_use']), scope='["business", "burmonte"]')
        settings = self.hub.set_agent_settings(creator, dict(toolsets=['web', 'file']), scope='["business", "burmonte"]')
        self.assertEqual((settings['provider'], settings['toolsets']), ('openai', ['web', 'file']))
        other = self.store.create_user(creator, dict(username='other', role='client', tenant_id='other', password='Fixture-password-only'))
        with self.assertRaises(PermissionError):
            self.hub.agent_settings(other, '["business", "burmonte"]')

    def test_web_chat_runs_a_jailed_turn_and_returns_files(self):
        fake = self.parallel()
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        status, data = self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'Make a spending sheet'})
        self.assertEqual((status, data['queued']), (202, True))
        wait(lambda: len(self.hub.agent_messages(self.client)) == 3)
        welcome = self.hub.agent_messages(self.client)[1]
        self.assertEqual((welcome['role'], welcome['text']), ('assistant', assimilis_tools.WELCOME), 'the first message gets the welcome')
        [turn] = [m for m in fake.inferred if m['type'] == 'agent_turn']
        job = turn['job']
        self.assertEqual((turn['tenant'], job['key'], job['text']), ('burmonte', 'sk-fixture-only-123456', 'Make a spending sheet'))
        self.assertIn('You are Assimilis', job['system'])
        self.assertIn('memory', job['toolsets'])
        reply = self.hub.agent_messages(self.client)[-1]
        self.assertEqual((reply['role'], reply['files']), ('assistant', ['spending.xlsx']))
        media_type, body = self.service.agent_file(self.client, 'spending.xlsx')
        self.assertEqual(body, b'sheet')
        self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'Thanks'})
        wait(lambda: len(self.hub.agent_messages(self.client)) == 5)
        self.assertEqual([m['text'] for m in self.hub.agent_messages(self.client)].count(assimilis_tools.WELCOME), 1, 'only once')

    def test_client_self_chat_goes_to_their_agent(self):
        fake = self.parallel()
        link = self.link()
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        link.write(type='inbound', account=self.account['id'], message=dict(id='self-a', number='+18765550100', text='Scan my receipts',
                                                                            timestamp=int(time.time()), self=True))
        wait(lambda: len(link.sent) == 2)
        self.assertEqual([m['to'] for m in link.sent], ['18765550100', '18765550100'])
        self.assertIn('Your space is yours alone', link.sent[0]['text'], 'the welcome comes first')
        self.assertIn('Here is your spending sheet.', link.sent[1]['text'])
        self.assertIn('spending.xlsx', link.sent[1]['text'])
        self.assertEqual([m['source'] for m in self.hub.agent_messages(self.client)], ['whatsapp', 'whatsapp', 'whatsapp'])

    def test_only_the_creator_sets_up_the_google_client_and_the_secret_never_comes_back(self):
        import stat
        self.service.google_client_path = str(self.path.parent / 'google-client.json')
        creator = self.store.developer()
        with self.assertRaises(PermissionError):
            self.service.agent_response(self.client, 'GET', 'agent/google-client', {}, {})
        self.assertEqual(self.service.agent_response(creator, 'GET', 'agent/google-client', {}, {})[1]['client']['configured'], False)
        for bad in (dict(client_id='nope', client_secret='GOCSPX-abcdefghijklmnopqrstuv'),
                    dict(client_id='123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', client_secret='x'),
                    dict(client_id='123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com')):
            with self.assertRaises(ValueError):
                self.service.agent_response(creator, 'POST', 'agent/google-client', {}, bad)
        good = dict(client_id='123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com', client_secret='GOCSPX-abcdefghijklmnopqrstuv')
        status, data = self.service.agent_response(creator, 'POST', 'agent/google-client', {}, good)
        self.assertEqual((status, data['client']['configured'], data['client']['client_id']), (200, True, good['client_id']))
        self.assertEqual(data['client']['redirect_uri'], 'https://elevedenbot.tech/wahgwan-oauth-callback')
        self.assertNotIn('GOCSPX', json.dumps(data))
        self.assertEqual(stat.S_IMODE(Path(self.service.google_client_path).stat().st_mode), 0o600)
        self.assertEqual(self.service.google_client()['client_secret'], good['client_secret'])
        self.assertEqual(self.service.agent_response(self.client, 'GET', 'agent/google', {}, {})[1]['google']['configured'], True)
        self.service.agent_response(creator, 'DELETE', 'agent/google-client', {}, {})
        self.assertIsNone(self.service.google_client())

    def test_google_disconnect_invalidates_only_same_workspace_pending_states(self):
        from unittest import mock
        self.service.google_client_path = str(self.path.parent / 'google-client.json')
        Path(self.service.google_client_path).write_text(json.dumps(dict(client_id='fixture', client_secret='fixture')))
        now = time.time()
        scope = self.hub._scope(self.client)
        other_scope = self.hub._scope(self.store.developer())
        self.service.google_pending = {
            'mine': dict(user=self.client['id'], scope=scope, verifier='v', expires=now + 600),
            'coworker': dict(user='someone-else', scope=scope, verifier='v', expires=now + 600),
            'other': dict(user=self.store.creator_id, scope=other_scope, verifier='v', expires=now + 600)}
        with mock.patch.object(self.service, 'runner', return_value=dict(ok=True)) as runner:
            status, data = self.service.google_response(self.client, 'POST', 'disconnect', {})
            self.assertEqual((status, data['google']['connected']), (200, False))
            self.assertEqual(set(self.service.google_pending), {'other'})
            with self.assertRaises(PermissionError):
                self.service.google_response(self.client, 'POST', 'finish', dict(code='fixture', state='mine'))
            self.assertEqual(runner.call_count, 1)

    def test_google_disconnect_propagates_runner_rejection(self):
        from unittest import mock
        self.service.google_client_path = str(self.path.parent / 'google-client.json')
        Path(self.service.google_client_path).write_text(json.dumps(dict(client_id='fixture', client_secret='fixture')))
        self.service.google_pending['mine'] = dict(user=self.client['id'], scope=self.hub._scope(self.client), verifier='v', expires=time.time() + 600)
        with mock.patch.object(self.service, 'runner', return_value=dict(ok=False, error='fixture disconnect failed')):
            status, data = self.service.google_response(self.client, 'POST', 'disconnect', {})
        self.assertEqual(status, 502)
        self.assertEqual(data['google']['error'], 'fixture disconnect failed')
        self.assertNotIn('connected', data['google'])
        self.assertNotIn('mine', self.service.google_pending)
        with mock.patch.object(self.service, 'runner', side_effect=LookupError('runner offline')):
            with self.assertRaisesRegex(LookupError, 'runner offline'):
                self.service.google_response(self.client, 'POST', 'disconnect', {})

    def test_google_sign_in_is_bound_to_the_person_who_started_it(self):
        from urllib.parse import urlparse, parse_qs
        fake = self.parallel()
        self.assertEqual(self.service.agent_response(self.client, 'GET', 'agent/google', {}, {})[1]['google']['configured'], False)
        with self.assertRaises(LookupError):
            self.service.agent_response(self.client, 'POST', 'agent/google/start', {}, {})
        secret = self.path.parent / 'google-client.json'
        secret.write_text(json.dumps(dict(client_id='cid.apps.googleusercontent.com', client_secret='csecret')))
        self.service.google_client_path = str(secret)
        url = self.service.agent_response(self.client, 'POST', 'agent/google/start', {}, {})[1]['authorization_url']
        query = parse_qs(urlparse(url).query)
        self.assertEqual((urlparse(url).netloc, query['code_challenge_method'], query['access_type']), ('accounts.google.com', ['S256'], ['offline']))
        self.assertEqual(query['scope'][0], 'openid email https://www.googleapis.com/auth/drive.file', 'by default only files Assimilis makes')
        chosen = self.service.agent_response(self.client, 'POST', 'agent/google/start', {}, dict(parts=['gmail', 'documents']))[1]['authorization_url']
        scope = parse_qs(urlparse(chosen).query)['scope'][0].split()
        self.assertIn('https://www.googleapis.com/auth/spreadsheets', scope)
        self.assertIn('https://www.googleapis.com/auth/gmail.send', scope)
        self.assertNotIn('https://www.googleapis.com/auth/calendar', scope)
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'agent/google/start', {}, dict(parts=['drive_everything']))
        state = query['state'][0]
        self.assertEqual(len(state), 43, 'the callback page accepts exactly this shape')
        intruder = self.store.create_user(self.store.developer(), dict(username='intruder', role='client', tenant_id='other', password='Fixture-password-only'))
        with self.assertRaises(PermissionError):
            self.service.agent_response(intruder, 'POST', 'agent/google/finish', {}, dict(code='c', state=state))
        with self.assertRaises(PermissionError):
            self.service.agent_response(self.client, 'POST', 'agent/google/finish', {}, dict(code='c', state=state)), 'a state is used once'
        state = parse_qs(urlparse(self.service.agent_response(self.client, 'POST', 'agent/google/start', {}, {})[1]['authorization_url']).query)['state'][0]
        status, data = self.service.agent_response(self.client, 'POST', 'agent/google/finish', {}, dict(code='c0de', state=state))
        self.assertEqual((status, data['google']['connected']), (200, True))
        [exchange] = [m for m in fake.inferred if m['type'] == 'google_exchange']
        self.assertEqual((exchange['tenant'], exchange['code'], exchange['client_secret']), ('burmonte', 'c0de', 'csecret'))
        self.assertNotIn('csecret', json.dumps(data), 'the client secret never goes back to the browser')

    def test_tool_keys_and_mcp_servers_reach_only_this_workspaces_run(self):
        fake = self.parallel()
        self.store.save_credential(self.client, 'openai', 'sk-fixture-agent-key-0000')
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        status, data = self.service.agent_response(self.client, 'POST', 'agent/tool-keys', {}, dict(name='AGENTMAIL_API_KEY', key='am_fixture_key_123'))
        self.assertEqual(status, 200)
        listed = self.service.agent_response(self.client, 'GET', 'agent/tool-keys', {}, {})[1]['tool_keys']
        self.assertEqual([k['name'] for k in listed if k['saved']], ['AGENTMAIL_API_KEY'])
        self.assertNotIn('am_fixture_key_123', json.dumps(listed), 'keys are never shown again')
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'agent/settings', {}, dict(mcp_servers={'x': dict(command='bash')}))
        self.service.agent_response(self.client, 'POST', 'agent/settings', {}, dict(mcp_servers={'notes': dict(npm='@acme/notes-mcp')}))
        self.service.agent_turn(self.client, 'Email my supplier')
        wait(lambda: any(m['type'] == 'agent_turn' for m in fake.inferred))
        [turn] = [m for m in fake.inferred if m['type'] == 'agent_turn']
        job = turn['job']
        self.assertEqual(job['tool_env'], {'AGENTMAIL_API_KEY': 'am_fixture_key_123'})
        self.assertEqual(job['mcp_servers'], {'notes': dict(command='npx', args=['-y', '@acme/notes-mcp'])})
        self.assertIn('email/agentmail', job['optional_skills'])
        self.assertIn('mcp', job['toolsets'])
        self.service.agent_response(self.client, 'DELETE', 'agent/tool-keys/AGENTMAIL_API_KEY', {}, {})
        self.assertEqual(self.store.tool_env(self.client['id']), {})

    def test_memory_reaches_the_prompt_only_after_the_person_keeps_it(self):
        fake = self.parallel()
        self.store.save_credential(self.client, 'openai', 'sk-fixture-agent-key-0000')
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        self.assertEqual(self.service.agent_response(self.client, 'POST', 'memory/settings', {}, {'review': True})[1]['settings'], {'review': True})
        status, data = self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'Deliveries to Portmore go out on Fridays'})
        self.assertEqual((status, data['memory']['kept']), (201, True))
        self.service._agent_finished(dict(scope=self.hub._scope(self.client), tenant='burmonte', source='web'),
                                     dict(ok=True, text='Noted.\n```remember\nThe owner prefers invoices in JMD\n```'))
        stored = self.hub.agent_messages(self.client)[-1]['text']
        self.assertEqual(stored, 'Noted.', 'the remember block is stripped before the person sees the reply')
        memory = self.service.agent_response(self.client, 'GET', 'memory', {}, {})[1]
        [candidate] = memory['memory']['candidates']
        self.assertEqual(candidate['content'], 'The owner prefers invoices in JMD')
        self.service.agent_turn(self.client, 'When do Portmore deliveries and invoices go out?')
        wait(lambda: any(m['type'] == 'agent_turn' for m in fake.inferred))
        system = [m for m in fake.inferred if m['type'] == 'agent_turn'][0]['job']['system']
        self.assertIn('Deliveries to Portmore go out on Fridays', system)
        self.assertNotIn('invoices in JMD', system, 'an unconfirmed candidate never reaches the model')
        asked = [m for m in self.hub.agent_messages(self.client) if m['role'] == 'user'][-1]
        self.assertIn('assimilating', [step['stage'] for step in asked['memory']], 'the chat shows the memory at work')
        replied = [m for m in self.hub.agent_messages(self.client) if m['text'] == 'Noted.'][0]
        self.assertTrue(replied['memory'][0]['message'].startswith('Proposed to remember'))
        self.service.agent_response(self.client, 'POST', 'memory/%s/keep' % candidate['id'], {}, {})
        self.assertEqual(len(self.service.agent_response(self.client, 'GET', 'memory', {}, {})[1]['memory']['facts']), 2)
        stages = self.service.agent_response(self.client, 'GET', 'memory/trace', {}, {})[1]['trace']['stages']
        for stage in ('retrieval', 'compacting', 'verification', 'assimilating'):
            self.assertIn(stage, stages)
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'my key is sk-abcdefghijklmnop'})
        other = self.store.create_user(self.store.developer(), dict(username='other', role='client', tenant_id='other', password='Fixture-password-only'))
        self.assertEqual(self.service.agent_response(other, 'GET', 'memory', {}, {})[1]['memory']['facts'], [])
        with self.assertRaises(LookupError):
            self.service.agent_response(other, 'POST', 'memory/%s/forget' % candidate['id'], {}, {})

    def test_memory_reasons_and_keep_both(self):
        status, data = self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'Invoices go out in JMD every month',
                                                                                       'why': 'Clients pay locally'})
        self.assertEqual((status, data['memory']['why']), (201, 'Clients pay locally'))
        self.service.agent_response(self.client, 'POST', 'memory/settings', {}, {'review': True})
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'memory', {}, {'content': 'Another fact', 'why': ['not', 'text']})
        self.service.memory.learn_steps('burmonte', 'ok\n```remember\nInvoices go out in USD every month\n```')
        [candidate] = self.service.agent_response(self.client, 'GET', 'memory', {}, {})[1]['memory']['candidates']
        self.assertEqual(candidate['replaces']['content'], 'Invoices go out in JMD every month')
        self.service.agent_response(self.client, 'POST', 'memory/%s/keep-both' % candidate['id'], {}, {})
        facts = self.service.agent_response(self.client, 'GET', 'memory', {}, {})[1]['memory']['facts']
        self.assertEqual(len(facts), 2, 'keep both leaves the older memory in place')
        # Review off (the default): the agent's facts are kept at once and can be undone.
        self.service.agent_response(self.client, 'POST', 'memory/settings', {}, {'review': False})
        self.service.memory.learn_steps('burmonte', 'ok\n```remember\nCoaching calls are on Thursdays\n```')
        learned = [f for f in self.service.agent_response(self.client, 'GET', 'memory', {}, {})[1]['memory']['facts'] if f['learned']]
        self.assertEqual([f['content'] for f in learned], ['Coaching calls are on Thursdays'])
        self.assertTrue(self.service.agent_response(self.client, 'POST', 'memory/%s/undo' % learned[0]['id'], {}, {})[1]['memory']['undone'])
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'memory/settings', {}, {'review': 'on'})

    def test_email_leaves_through_assimilis_parallel_never_from_this_service(self):
        fake = self.parallel()
        creator = self.store.developer()
        self.assertFalse(self.service.send_email(self.client['id'], 'owner@example.test', 'Hi', 'Body'), 'no route without a Bridge or AgentMail')
        for name, value in dict(GOOGLE_BRIDGE_URL='https://script.google.com/macros/s/fixture/exec', GOOGLE_BRIDGE_TOKEN='bridge-fixture').items():
            self.store.save_tool_key(creator, name, value)
        self.assertTrue(self.service.send_email(self.client['id'], 'owner@example.test', 'HES alarm', 'Body'))
        [mail] = [m for m in fake.inferred if m['type'] == 'send_email']
        self.assertEqual((mail['transport'], mail['url'], mail['to'], mail['tenant']),
                         ('bridge', 'https://script.google.com/macros/s/fixture/exec', 'owner@example.test', 'burmonte'))
        self.store.save_tool_key(self.client, 'AGENTMAIL_API_KEY', 'am_fixture_key_123')
        self.store.save_tool_key(self.client, 'AGENTMAIL_INBOX_ID', 'inbox@agentmail.to')
        self.assertTrue(self.service.send_email(self.client['id'], 'owner@example.test', 'Hi', 'Body'))
        mail = [m for m in fake.inferred if m['type'] == 'send_email'][-1]
        self.assertEqual((mail['transport'], mail['inbox']), ('agentmail', 'inbox@agentmail.to'), 'a person\'s own inbox comes first')

    def test_several_keys_per_provider_through_the_link(self):
        add = lambda key, label: self.service.agent_response(self.client, 'POST', 'agent/keys', {}, dict(provider='anthropic', key=key, label=label))
        first = add('sk-fixture-work-0000', 'Work')[1]['key']['slot']
        second = add('sk-fixture-home-0000', 'Home')[1]['key']['slot']
        listed = self.service.agent_response(self.client, 'GET', 'agent/keys', {}, {})[1]
        self.assertEqual([(k['label'], k['active']) for k in listed['keys'] if k['provider'] == 'anthropic'], [('Work', True), ('Home', False)])
        self.assertNotIn('sk-fixture', json.dumps(listed), 'keys are never shown again')
        self.service.agent_response(self.client, 'POST', 'agent/keys/anthropic/%s/use' % second, {}, {})
        self.assertEqual(self.store.credential_env(self.client['id'], 'anthropic')['ANTHROPIC_API_KEY'], 'sk-fixture-home-0000')
        self.service.agent_response(self.client, 'DELETE', 'agent/keys/anthropic/%s' % second, {}, {})
        self.assertEqual(self.store.credential_env(self.client['id'], 'anthropic')['ANTHROPIC_API_KEY'], 'sk-fixture-work-0000')
        self.assertEqual(self.service.agent_response(self.client, 'DELETE', 'agent/keys/nope/%s' % first, {}, {})[0], 404)

    def test_app_connections_are_off_until_an_admin_switches_them_on(self):
        self.assertNotIn('connections', self.hub.agent_settings(self.client)['toolsets'])
        with self.assertRaises(ValueError):
            self.hub.set_agent_settings(self.client, dict(toolsets=['web', 'connections']))
        creator = self.store.developer()
        scope = self.hub.agent_settings(self.client)['scope']
        self.hub.set_agent_settings(creator, dict(toolsets=['web', 'connections']), scope)
        self.assertEqual(self.hub.agent_settings(self.client)['toolsets'], ['web', 'connections'])

    def test_chatgpt_sign_in_keeps_the_device_id_on_the_server_and_needs_no_key(self):
        fake = self.parallel()
        status, data = self.service.agent_response(self.client, 'POST', 'agent/chatgpt/start', {}, {})
        self.assertEqual((status, data['chatgpt']['user_code'], data['chatgpt']['url']), (200, 'ABCD-1234', 'https://auth.openai.com/codex/device'))
        self.assertNotIn('dev-secret', json.dumps(data))
        [wait_] = [m for m in fake.inferred if m['type'] == 'chatgpt' and m['request']['action'] == 'wait']
        self.assertEqual(wait_['request']['device_auth_id'], 'dev-secret')
        scope = self.hub._scope(self.client)
        wait(lambda: any('ChatGPT is connected' in m['text'] for m in self.hub.agent_messages(self.client, 0)))
        self.assertEqual(self.service.agent_response(self.client, 'GET', 'agent/chatgpt', {}, {})[1]['chatgpt']['connected'], True)
        self.hub.set_agent_settings(self.client, dict(provider='chatgpt', model='gpt-6.1-sol'))
        self.service.agent_turn(self.client, 'Plan my week')
        wait(lambda: any(m['type'] == 'agent_turn' for m in fake.inferred))
        job = [m for m in fake.inferred if m['type'] == 'agent_turn'][0]['job']
        self.assertEqual((job['provider'], job['model'], job['key']), ('chatgpt', 'gpt-6.1-sol', ''))
        self.assertIn('assimilis/google-bridge', job['assimilis_skills'])
        self.assertTrue(scope)

    def test_clawlink_pairs_the_workspaces_own_account(self):
        fake = self.parallel()
        get = lambda: self.service.agent_response(self.client, 'GET', 'agent/clawlink', {}, {})[1]['clawlink']
        tile = lambda: [i for i in self.service.agent_response(self.client, 'GET', 'agent/integrations', {}, {})[1]['integrations']
                        if i['id'] == 'clawlink'][0]['state']
        self.assertEqual((get(), tile()), (dict(connected=False), 'ready'))
        status, data = self.service.agent_response(self.client, 'POST', 'agent/clawlink/begin', {}, {})
        self.assertEqual((status, data['clawlink']['url']), (200, 'https://claw-link.dev/hermes/approve/hbs_1'))
        early = self.service.agent_response(self.client, 'POST', 'agent/clawlink/finish', {}, {})[1]['clawlink']
        self.assertEqual((early['waiting'], early.get('connected')), (True, None))
        self.assertEqual(self.service.agent_response(self.client, 'POST', 'agent/clawlink/finish', {}, {})[1]['clawlink']['connected'], True)
        self.assertEqual((get(), tile()), (dict(connected=True), 'live'))
        [begin] = [m for m in fake.inferred if m['type'] == 'clawlink' and m['request']['action'] == 'begin']
        self.assertEqual(begin['tenant'], self.service.tenant_id(self.hub._scope(self.client)), 'paired in this workspace only')
        self.service.agent_response(self.client, 'POST', 'agent/clawlink/disconnect', {}, {})
        self.assertEqual(get(), dict(connected=False))
        self.assertEqual(self.service.agent_response(self.client, 'POST', 'agent/clawlink/other', {}, {})[0], 404)

    def test_payment_links_reach_the_whatsapp_bot_and_the_integrations_map(self):
        self.parallel()
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'agent/settings', {}, dict(payments=[dict(method='lynk', link='http://evil.example')]))
        self.service.agent_response(self.client, 'POST', 'agent/settings', {}, dict(payments=[
            dict(method='wipay', link='https://wipayfinancial.com/pay/burmonte'), dict(method='lynk', details='Send to @burmonte on Lynk')]))
        state = self.hub.engine_context(self.account['id'], 'wa:+18765550000')
        prompt = self.service.system_prompt(state)
        self.assertIn('=== How customers pay ===', prompt)
        self.assertIn('https://wipayfinancial.com/pay/burmonte', prompt)
        self.assertIn('Send to @burmonte on Lynk', prompt)
        states = {i['id']: i['state'] for i in self.service.agent_response(self.client, 'GET', 'agent/integrations', {}, {})[1]['integrations']}
        self.assertEqual((states['payments'], states['instagram'], states['docs'], states['stripe-api'], states['agentmail']),
                         ('live', 'planned', 'live', 'admin', 'ready'))

    def test_schedule_times_are_local_and_move_forward(self):
        import datetime
        nxt = self.hub.next_run
        # 2026-10-26 14:00 UTC is 09:00 in Jamaica (UTC-5).
        base = datetime.datetime(2026, 10, 26, 13, 0, tzinfo=datetime.timezone.utc).timestamp()
        self.assertEqual(nxt(dict(type='daily', time='09:00'), -300, base), base + 3600)
        self.assertEqual(nxt(dict(type='daily', time='09:00'), -300, base + 3600), base + 3600 + 86400)
        monday = nxt(dict(type='weekly', time='09:00', weekday=0), -300, base)
        self.assertEqual(datetime.datetime.fromtimestamp(monday, datetime.timezone(datetime.timedelta(hours=-5))).strftime('%A %H:%M'), 'Monday 09:00')
        self.assertIsNone(nxt(dict(type='once', date='2026-10-25', time='09:00'), -300, base))

    def test_schedules_run_once_and_deliver(self):
        fake = self.parallel()
        link = self.link()
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        self.inbound(link, 'Hi', identifier='known-1')  # +18765550000 is now in this workspace's chats
        wait(lambda: link.sent)
        with self.assertRaises(ValueError):
            self.hub.add_schedule(self.client, dict(kind='message', when=dict(type='daily', time='09:00'), to='+18761112222', text='Promo'))
        report = self.hub.add_schedule(self.client, dict(kind='agent', when=dict(type='daily', time='09:00'), prompt='Summarise yesterday',
                                                         deliver=['chat', 'whatsapp']))
        promo = self.hub.add_schedule(self.client, dict(kind='message', when=dict(type='daily', time='09:00'), to='+18765550000', text='Class at 7 tonight'))
        later = max(report['next_run'], promo['next_run']) + 1
        sent_before = len(link.sent)
        self.assertEqual(self.service.run_schedules(now=later), 2)
        self.assertEqual(self.service.run_schedules(now=later), 0, 'each schedule runs once per time')
        wait(lambda: len(link.sent) >= sent_before + 2)
        texts = {m['to']: m['text'] for m in link.sent[sent_before:]}
        self.assertEqual(texts['18765550000'], 'Class at 7 tonight')
        self.assertIn('Here is your spending sheet.', texts['18765550100'])
        [turn] = [m for m in fake.inferred if m['type'] == 'agent_turn']
        self.assertEqual(turn['job']['text'], '[Scheduled] Summarise yesterday')
        self.assertEqual([s['id'] for s in self.hub.schedules(self.client) if s['next_run'] > later], [report['id'], promo['id']])
        self.hub.delete_schedule(self.client, promo['id'])
        self.assertEqual(len(self.hub.schedules(self.client)), 1)

    def test_without_keys_or_when_switched_off_nothing_runs(self):
        fake = self.parallel()
        with self.assertRaises(ValueError):
            self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'hi'})
        self.hub.set_agent_settings(self.client, dict(provider='openai', model='gpt-4.1-mini'))
        self.hub.set_agent_settings(self.store.developer(), dict(enabled=False), scope='["business", "burmonte"]')
        with self.assertRaises(PermissionError):
            self.service.agent_response(self.client, 'POST', 'agent/messages', {}, {'text': 'hi'})
        self.assertEqual([m for m in fake.inferred if m['type'] == 'agent_turn'], [])


    def test_creator_hes_alert_uses_8090451_self_chat(self):
        link = self.link()
        creator = self.store.developer()
        creator_scope = self.hub._user_scope(creator)
        # Create bot line in creator scope
        bot_acc = self.hub.create_account(creator, dict(label='Assimilis Bot Line', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(creator, bot_acc['id'], True)
        self.hub.set_link_state(bot_acc['id'], 'connected', number='+18768090451')
        # Also create personal line in creator scope
        personal_acc = self.hub.create_account(creator, dict(label='Shakir Personal', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(creator, personal_acc['id'], True)
        self.hub.set_link_state(personal_acc['id'], 'connected', number='+18763293677')
        
        # owner_line_number must pick 8090451
        chosen_line = self.service.owner_line_number(creator_scope)
        self.assertIsNotNone(chosen_line)
        self.assertEqual(chosen_line[0], bot_acc['id'])
        self.assertEqual(chosen_line[1], '+18768090451')

        # HES reminders must use the designated line's own chat.
        sent_before = len(link.sent)
        sent = self.service.notify(creator['id'], dict(text='Wake up check'), line=chosen_line)
        self.assertEqual(sent, 1)
        self.assertEqual(link.sent[-1]['account'], bot_acc['id'])
        self.assertEqual(link.sent[-1]['to'], chosen_line[1].lstrip('+'))
        self.assertIn('Wake up check', link.sent[-1]['text'])

    def test_creator_inbound_from_3293677_treated_as_trusted_owner(self):
        link = self.link()
        creator = self.store.developer()
        creator_scope = self.hub._user_scope(creator)
        bot_acc = self.hub.create_account(creator, dict(label='Assimilis Bot Line', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(creator, bot_acc['id'], True)
        self.hub.set_link_state(bot_acc['id'], 'connected', number='+18768090451')

        # Inbound message from +18763293677 to the bot line asking for requests
        msg = dict(number='+18763293677', text='requests', id='creator-msg-1', timestamp=time.time())
        self.service.handle_inbound(bot_acc['id'], msg)
        wait(lambda: link.sent)
        self.assertEqual(link.sent[-1]['account'], bot_acc['id'])
        self.assertEqual(link.sent[-1]['to'], '18763293677')
        self.assertIn('No recent pending Requests', link.sent[-1]['text'])

    def test_owner_send_and_link_channel_accept_large_attachments(self):
        # Regression: 2 MB MAX_LINE dropped sockets when sending 4-6 MB attachments.
        link = self.link()
        creator = self.store.developer()
        acc = self.hub.create_account(creator, dict(label='Owner', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(creator, acc['id'], True)
        self.hub.set_link_state(acc['id'], 'connected', number='+18768090451')

        big_data = 'A' * (5 * 1024 * 1024)
        res = self.service.owner_send(dict(
            to='me',
            text='Notes zip',
            image=dict(mimetype='application/zip', data=big_data, filename='notes.zip'),
        ))
        self.assertTrue(res.get('ok'), res)
        self.assertEqual(len(link.sent[-1]['image']['data']), 5 * 1024 * 1024)

        left, right = socket.socketpair()
        received = []
        ch_left = Channel(left, received.append, lambda _: None)
        ch_right = Channel(right, lambda _: None, lambda _: None)
        self.addCleanup(ch_left.close)
        self.addCleanup(ch_right.close)
        ch_right.send(dict(type='owner_send', data=big_data))
        wait(lambda: received, timeout=5)
        self.assertEqual(len(received[0]['data']), 5 * 1024 * 1024)


if __name__ == '__main__':
    unittest.main()
