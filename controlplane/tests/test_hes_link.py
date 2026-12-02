"""HES wiring in the link engine and the account API, over real sockets with a stand-in HES."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService, HES_MARK
from test_wahgwan_link import FakeLink, FakeOwner, wait


class FakeHes:
    """Records what the link asks; answers like HesStore's contract (organelle/hes/README.md)."""

    def __init__(self, enabled=('*',)):
        self.enabled, self.observed, self.applied, self.ticks = set(enabled), [], [], []
        self.pings = []

    def subject(self, actor):
        return dict(enabled='*' in self.enabled or actor['id'] in self.enabled, onboarded=True)

    def escalations(self, user_id, now):
        return []

    def push_subscriptions(self, user_id):
        return []

    def drop_push_subscription(self, user_id, endpoint):
        pass

    def mark_escalated(self, user_id, key, now):
        return True

    def command(self, actor, text):
        return 'Status Window · Level 1 · Rank E' if text.lower().startswith('hes status') else None

    def quick_log(self, actor, text, source):
        if text.startswith('did 20 pushups'):
            return dict(parsed=True, applied=[1], ack='Logged 20 push-ups · Strength +0.1')
        return dict(parsed=False, applied=[], ack='')

    def prompt_context(self, actor):
        return 'HES summary: Level 1.'

    def apply_ops(self, actor, ops, source):
        self.applied.append((actor['id'], ops, source))
        return dict(applied=ops, rejected=[], announcements=['New module unlocked: No Soda'])

    def observe(self, user_id, signal):
        self.observed.append((user_id, signal))

    def enabled_users(self):
        return list(self.enabled - {'*'})

    def tick(self, user_id, now):
        self.ticks.append(user_id)
        pings, self.pings = self.pings, []
        return pings

    def status_text(self, actor):
        return 'Level 1'


BLOCK = 'Nice work cutting soda.\n```hes\n{"ops":[{"op":"define_tracker","module":{"id":"abstain-soda"}}]}\n```'


class OwnerHesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.owner_user = self.store.developer()
        self.store.set_creator_password(self.owner_user, 'Disposable-cli-pass-123')
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.owner_user, dict(label='Shakir', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(self.owner_user, self.account['id'], True)
        self.hes = FakeHes(enabled=(self.owner_user['id'],))
        self.path, self.owner_path = root / 'link.sock', root / 'owner.sock'
        self.service = LinkService(self.store, self.hub, socket_path=self.path, link_uid=os.getuid(), owner_socket_path=self.owner_path,
                                   owner_uid=os.getuid(), workers=2, poll=0.05, hes=self.hes).start()
        self.addCleanup(self.service.close)

    def link(self, number='+18765550100'):
        fake = FakeLink(self.path)
        self.addCleanup(fake.close)
        fake.other.get(timeout=5)
        fake.write(type='state', account=self.account['id'], state='connected', number=number)
        wait(lambda: self.hub.link_status(self.owner_user, self.account['id'])['state'] == 'connected')
        return fake

    def owner(self, result):
        fake = FakeOwner(self.owner_path, result)
        self.addCleanup(fake.close)
        wait(lambda: self.service.owner_channel is not None)
        return fake

    def own(self, fake, text, identifier, **extra):
        message = dict(id=identifier, number='+18765550100', text=text, timestamp=int(time.time()), self=True)
        message.update(extra)
        fake.write(type='inbound', account=self.account['id'], message=message)

    def test_hes_commands_and_quick_logs_answer_at_once_without_an_agent(self):
        agents = self.owner(lambda m: dict(ok=True, engine='claude', text='unused'))
        fake = self.link()
        self.own(fake, 'hes status', 's1')
        wait(lambda: fake.sent)
        self.assertEqual(fake.sent[0]['text'], HES_MARK + 'Status Window · Level 1 · Rank E')
        self.own(fake, 'did 20 pushups', 's2')
        wait(lambda: len(fake.sent) == 2)
        self.assertEqual(fake.sent[1]['text'], HES_MARK + 'Logged 20 push-ups · Strength +0.1')
        self.assertEqual(agents.inferred, [], 'no agent run for commands or parsed logs')

    def test_owner_turn_carries_hes_context_and_the_block_is_applied_and_stripped(self):
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text=BLOCK))
        fake = self.link()
        self.own(fake, "I'm going to stop drinking soda", 's3')
        wait(lambda: fake.sent)
        [request] = agents.inferred
        self.assertIn('HES summary: Level 1.', request['hes'])
        self.assertNotIn('```', fake.sent[0]['text'])
        self.assertIn('Nice work cutting soda.', fake.sent[0]['text'])
        self.assertIn(HES_MARK + 'New module unlocked: No Soda', fake.sent[0]['text'])
        [(user, ops, source)] = self.hes.applied
        self.assertEqual((user, ops[0]['op'], source), (self.owner_user['id'], 'define_tracker', 'agent_owner'))
        self.assertFalse(request['act'], 'a life statement never runs tools')

    def test_system_requests_still_wait_for_approval_with_hes_on(self):
        agents = self.owner(lambda m: dict(ok=True, engine='hermes', text='unused'))
        fake = self.link()
        self.own(fake, 'I want to restart the webui service', 's6')
        wait(lambda: fake.sent)
        self.assertIn('Reply approve or yes to proceed', fake.sent[0]['text'])
        self.assertEqual(agents.inferred, [])

    def test_our_hes_pings_coming_back_are_ignored(self):
        agents = self.owner(lambda m: dict(ok=True, engine='claude', text='unused'))
        fake = self.link()
        self.own(fake, HES_MARK + 'Daily Quest: 20 push-ups', 's4')
        time.sleep(0.4)
        self.assertEqual((agents.inferred, fake.sent), ([], []))
        self.assertFalse([s for _, s in self.hes.observed if s['kind'] == 'own_message'], 'not the owner\'s own words')

    def test_signals_use_whatsapp_time_and_only_own_text(self):
        fake = self.link()
        sent_at = int(time.time()) - 3600
        fake.write(type='inbound', account=self.account['id'], message=dict(
            id='p1', number='+18761234567', text='i dont no wat u mean', timestamp=sent_at, from_me=True))
        fake.write(type='inbound', account=self.account['id'], message=dict(
            id='c1', number='+18761234567', text='Contact private words', timestamp=sent_at, name='Dre'))
        wait(lambda: len(self.hes.observed) >= 2)
        signals = {s['ref']: s for _, s in self.hes.observed}
        self.assertEqual((signals['p1']['kind'], signals['p1']['at'], signals['p1']['text']), ('own_message', sent_at, 'i dont no wat u mean'))
        self.assertEqual((signals['c1']['kind'], signals['c1']['text']), ('contact_message', None), 'contacts are never scored')
        wait(lambda: self.hub.chat(self.owner_user, self.account['id'], 'wa:+18761234567')['messages'])
        phone = [m for m in self.hub.chat(self.owner_user, self.account['id'], 'wa:+18761234567')['messages'] if m['origin'] == 'phone']
        self.assertTrue(phone)

    def test_creator_hes_does_not_fall_back_to_another_connected_line(self):
        fake = self.link()
        self.hes.pings = [dict(kind='morning', key='2026-10-27', text='[HES] Daily Quest')]
        self.service.hes_pass()
        self.assertEqual(fake.sent, [], 'do not leak creator HES alerts to a non-HES line')

    def test_pings_go_to_the_owners_hes_self_chat_and_coverage_is_recorded(self):
        fake = self.link(number='+18768090451')
        self.hes.pings = [dict(kind='morning', key='2026-10-27', text='[HES] Daily Quest: wake by 5:30 · 20 push-ups')]
        self.assertEqual(self.service.hes_pass(), 1)
        self.assertEqual((fake.sent[0]['to'], fake.sent[0]['text']), ('18768090451', '[HES] Daily Quest: wake by 5:30 · 20 push-ups'))
        self.assertTrue([s for u, s in self.hes.observed if s['kind'] == 'coverage' and u == self.owner_user['id']])
        self.assertEqual(self.service.hes_pass(), 0, 'nothing due twice')

    def test_alarm_goes_to_popup_and_whatsapp_and_escalation_only_to_email(self):
        fake = self.link(number='+18768090451')
        pushes = []
        self.service.hes_push = lambda uid, payload=None: pushes.append(uid) or 1
        self.hes.pings = [dict(kind='checkin', key='checkin:x', text='Take meds', alarm=True)]
        self.assertEqual(self.service.hes_pass(), 2)
        self.assertEqual(pushes, [self.owner_user['id']])
        self.assertEqual(fake.sent[0]['text'], '[HES] Take meds')
        self.assertEqual(self.service.notify(self.owner_user['id'], dict(key='k', text='t', source='hes'), channel='email'), 0)

    def test_creator_test_alert_uses_only_the_designated_self_chat(self):
        other = self.hub.create_account(self.owner_user, dict(label='Other owner line', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(self.owner_user, other['id'], True)
        self.hub.set_link_state(other['id'], 'connected', number='+15555550200')
        fake = self.link(number='+18768090451')
        result = self.service.test_alerts(self.owner_user['id'])
        self.assertEqual(result['whatsapp']['lines'], 1)
        self.assertEqual(len(fake.sent), 1)
        self.assertEqual((fake.sent[0]['account'], fake.sent[0]['to']), (self.account['id'], '18768090451'))

    def test_a_test_alert_goes_through_every_channel_once_a_minute(self):
        from wahgwan_link import TEST_ALERT_PAYLOAD, TEST_ALERT_TEXT
        fake = self.link(number='+18768090451')
        pushes, mails = [], []
        self.hes.push_subscriptions = lambda uid: [dict(endpoint='https://push.example/1')]
        self.service.hes_push = lambda uid, payload=None: pushes.append(payload) or 1
        self.service.send_email = lambda uid, to, subject, body: mails.append((to, subject)) or True
        self.hes.alarm_email = lambda uid: 'me@example.com'
        result = self.service.test_alerts(self.owner_user['id'])
        self.assertEqual(pushes, [TEST_ALERT_PAYLOAD])
        self.assertEqual(fake.sent[0]['to'], '18768090451')
        self.assertEqual(fake.sent[0]['text'], HES_MARK + TEST_ALERT_TEXT, 'marked so it is never read back as the owner\'s words')
        self.assertEqual(mails, [('me@example.com', 'Assimilis test alert')])
        self.assertEqual((result['popup'], result['whatsapp']['sent'], result['email']),
                         (dict(devices=1, sent=1), 1, dict(set=True, sent=True, to='m…@example.com')))
        self.assertEqual(result['whatsapp']['detail'], [dict(line='+187…51', sent=True)])
        with self.assertRaises(ValueError):
            self.service.test_alerts(self.owner_user['id'])
        # Root control socket: the creator only, with an optional address override.
        self.service.alert_tests.clear()
        self.assertFalse(self.service.owner_memory(dict(op='test_alerts', email='not an address'))['ok'])
        done = self.service.owner_memory(dict(op='test_alerts', email='other@example.org'))
        self.assertEqual((done['ok'], mails[-1][0]), (True, 'other@example.org'))
        # Another account by username: its own channels (no line here, so only the email).
        friend = self.store.create_user(self.owner_user, dict(username='melbourne', role='client', tenant_id='melbourne',
                                                              password='Fixture-password-only'))
        done = self.service.owner_memory(dict(op='test_alerts', user='melbourne', email='friend@example.org'))
        self.assertEqual((done['ok'], done['result']['whatsapp']['lines'], mails[-1][0]), (True, 0, 'friend@example.org'))
        self.assertEqual(self.service.owner_memory(dict(op='test_alerts', user='nobody'))['error'], 'no such account')
        self.assertFalse(self.service.owner_memory(dict(op='test_alerts', user='../x'))['ok'])
        self.assertTrue(friend['id'] in self.service.alert_tests, 'the limit is per account')

    def test_a_test_alert_reports_what_is_missing(self):
        self.service.send_email = lambda *a: self.fail('no address, no email')
        result = self.service.test_alerts(self.owner_user['id'])
        self.assertEqual(result['popup'], dict(devices=0, sent=0))
        self.assertEqual((result['whatsapp']['lines'], result['email']['set']), (0, False))

    def test_hes_tool_round_trip_through_the_spool_and_the_bridge(self):
        import assimilis_hes
        agents = self.owner(lambda m: dict(ok=True))
        agents.write(type='hes_call', req='h1', kind='hes', action='ops', ops=[{'op': 'log_event', 'module': 'pushups', 'quantity': 20}])
        wait(lambda: any(m.get('type') == 'hes_call_done' for m in agents.inferred))
        done = [m for m in agents.inferred if m.get('type') == 'hes_call_done'][0]
        self.assertTrue(done['ok'])
        self.assertEqual(self.hes.applied[0][2], 'agent_owner')
        spool = self.path.parent / 'spool'
        def bridge():
            deadline = time.time() + 5
            while time.time() < deadline:
                for item in spool.glob('*.json'):
                    request = json.loads(item.read_text())
                    (spool / (item.stem + '.result')).write_text(json.dumps(dict(ok=request['kind'] == 'hes', result={'status': 'Level 1'})))
                    item.unlink()
                    return
                time.sleep(0.05)
        threading.Thread(target=bridge, daemon=True).start()
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = assimilis_hes.main(['status'], spool=spool, wait=5)
        self.assertEqual((code, json.loads(out.getvalue())['result']['status']), (0, 'Level 1'))

    def test_hes_off_for_this_person_means_plain_agent_turns(self):
        self.hes.enabled = set()
        agents = self.owner(lambda m: dict(ok=True, engine='claude', text='Hello.\n```hes\n{"ops":[]}\n```'))
        fake = self.link()
        self.own(fake, 'hes status', 's5')
        wait(lambda: fake.sent)
        self.assertNotIn('hes', agents.inferred[0], 'no HES context when HES is off')
        self.assertEqual(self.hes.applied, [])


class HesApiTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.creator = self.store.developer()
        self.store.set_creator_password(self.creator, 'Disposable-cli-pass-123')
        self.hes = FakeHes()
        self.hes.history = lambda actor, days: [dict(date='2026-10-27', level=1)]

    def app(self, hes):
        from deployment_app import AccountDeployment
        return AccountDeployment(self.store, hes=hes)

    def call(self, app, method, path, body=None, *, origin='https://elevedenbot.tech', cookie=True):
        raw = json.dumps(body or {}).encode()
        env = dict(REQUEST_METHOD=method, PATH_INFO=path.split('?')[0], QUERY_STRING=path.partition('?')[2],
                   HTTP_HOST='elevedenbot.tech', HTTP_ORIGIN=origin, CONTENT_TYPE='application/json',
                   CONTENT_LENGTH=str(len(raw)), REMOTE_ADDR='127.0.0.1', **{'wsgi.input': io.BytesIO(raw)})
        if cookie:
            env['HTTP_COOKIE'] = '__Host-assimilis_creator=' + self.store.session(self.creator['id'])
        status = []
        data = json.loads(b''.join(app(env, lambda s, h: status.append(int(s.split()[0])))))
        return status[0], data

    def test_alert_routes_require_identity_and_reject_foreign_selectors(self):
        self.hes.alerts = lambda actor: {'notifications': [], 'reminders': [], 'principal': actor['id']}
        self.hes.cancel_reminder = lambda actor, rid: {'cancelled': rid == 'fixture'}
        app = self.app(self.hes)
        self.assertEqual(self.call(app, 'GET', '/v1/hes/alerts', cookie=False)[0], 401)
        code, payload = self.call(app, 'GET', '/v1/hes/alerts')
        self.assertEqual(code, 200)
        self.assertEqual(payload['alerts']['principal'], self.creator['id'])
        self.assertEqual(self.call(app, 'GET', '/v1/hes/alerts?user_id=foreign')[0], 400)
        self.assertEqual(self.call(app, 'POST', '/v1/hes/reminders/fixture/cancel', {'user_id':'foreign'})[0], 400)
        self.assertEqual(self.call(app, 'POST', '/v1/hes/reminders/fixture/cancel', {})[1], {'cancelled':True})
        self.assertEqual(self.call(app, 'POST', '/v1/hes/reminders/fixture/cancel', {}, origin='https://evil.example')[0], 403)

    def test_test_alert_route(self):
        class Link:
            def test_alerts(self, user_id):
                return dict(user=user_id)
        from hes_api import HesRoutes
        self.assertEqual(HesRoutes(self.hes, Link()).response(self.creator, 'POST', 'alerts/test', {}, {}),
                         (200, {'test': dict(user=self.creator['id'])}))
        self.assertEqual(HesRoutes(self.hes).response(self.creator, 'POST', 'alerts/test', {}, {})[0], 404)
        with self.assertRaises(ValueError):
            HesRoutes(self.hes, Link()).response(self.creator, 'POST', 'alerts/test', {}, {'user_id': 'foreign'})

    def test_push_key_route_answers(self):
        class Link:
            def hes_push_public_key(self):
                return 'BPublicKeyFixture'
        from hes_api import HesRoutes
        self.assertEqual(HesRoutes(self.hes, Link()).response(self.creator, 'GET', 'push/key', {}, None), (200, {'key': 'BPublicKeyFixture'}))
        self.assertEqual(HesRoutes(self.hes).response(self.creator, 'GET', 'push/key', {}, None)[0], 404)
        # Exactly what Chrome's PushSubscription.toJSON() sends.
        saved = []
        self.hes.save_push_subscription = lambda actor, body: saved.append(body) or {'subscribed': True}
        chrome = {'endpoint': 'https://fcm.googleapis.com/fcm/send/abc', 'expirationTime': None, 'keys': {'p256dh': 'BKey', 'auth': 'secret'}}
        self.assertEqual(HesRoutes(self.hes, Link()).response(self.creator, 'POST', 'push/subscribe', {}, chrome), (200, {'subscribed': True}))
        self.assertEqual(saved, [chrome])
        with self.assertRaises(ValueError):
            HesRoutes(self.hes, Link()).response(self.creator, 'POST', 'push/subscribe', {}, dict(chrome, user_id='other'))

    def test_calendar_route_and_timed_logs(self):
        calls = []
        self.hes.calendar = lambda actor, start=None, days=7: calls.append(('cal', start, days)) or {'items': []}
        self.hes.quick_log = lambda actor, text, source, at=None: calls.append(('log', text, at)) or {'parsed': True}
        self.hes.settings = lambda actor: {'timezone': 'America/Jamaica'}
        from hes_api import HesRoutes
        class Link:
            def hes_free_text(self, actor, text):
                calls.append(('agent', text))
                return 'job'
        routes = HesRoutes(self.hes, Link())
        self.assertEqual(routes.response(self.creator, 'GET', 'calendar', {'start': ['2026-11-02'], 'days': ['7']}, None), (200, {'calendar': {'items': []}}))
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'GET', 'calendar', {'days': ['90']}, None)
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'GET', 'calendar', {'user': ['x']}, None)
        self.assertEqual(routes.response(self.creator, 'POST', 'log', {}, {'text': 'gym 45 min', 'at': 1793632800})[0], 201)
        self.hes.quick_log = lambda actor, text, source, at=None: {'parsed': False}
        self.assertEqual(routes.response(self.creator, 'POST', 'log', {}, {'text': 'studied the networks chapter', 'at': 1793632800}), (202, {'pending': 'job'}))
        self.assertIn('(This happened on ', calls[-1][1])
        self.assertIn('EST', calls[-1][1], 'the agent gets the time in the person\'s timezone')
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'POST', 'log', {}, {'text': 'x', 'at': 'noon'})
        self.assertEqual(calls[:2], [('cal', '2026-11-02', 7), ('log', 'gym 45 min', 1793632800)])

    def test_money_adviser_route_sends_a_brief_to_the_own_agent_and_saves_the_answer(self):
        saved, sent = [], []
        self.hes.money_advice_prompt = lambda actor, question='': 'BRIEF: ' + question
        self.hes.money_advice_save = lambda uid, question, reply: saved.append((uid, question, reply))
        class Link:
            def hes_free_text(self, actor, text, on_done=None):
                sent.append(text)
                on_done('Cut takeout to J$8,000.')
                return 'job7'
        from hes_api import HesRoutes
        routes = HesRoutes(self.hes, Link())
        self.assertEqual(routes.response(self.creator, 'POST', 'money/advice', {}, {'question': 'Cheaper laptop?'}), (202, {'pending': 'job7'}))
        self.assertEqual((sent, saved), (['BRIEF: Cheaper laptop?'], [(self.creator['id'], 'Cheaper laptop?', 'Cut takeout to J$8,000.')]))
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'POST', 'money/advice', {}, {'question': 'x', 'user_id': 'other'})
        self.assertEqual(HesRoutes(self.hes).response(self.creator, 'POST', 'money/advice', {}, {})[0], 404)

    def test_routes_are_off_unless_hes_is_switched_on(self):
        self.assertEqual(self.call(self.app(None), 'GET', '/v1/hes/status')[0], 404)

    def test_sign_in_origin_and_queries_are_enforced(self):
        app = self.app(self.hes)
        self.assertEqual(self.call(app, 'GET', '/v1/hes/status', cookie=False)[0], 401)
        self.assertEqual(self.call(app, 'POST', '/v1/hes/log', {'text': 'did 20 pushups'}, origin='https://evil.example')[0], 403)
        self.assertEqual(self.call(app, 'GET', '/v1/hes/stats?days=30')[1], {'history': [dict(date='2026-10-27', level=1)]})
        self.assertEqual(self.call(app, 'GET', '/v1/hes/stats?user=someone')[0], 400)
        self.assertEqual(self.call(app, 'GET', '/v1/hes/status')[1]['subject']['enabled'], True)

    def test_logs_parse_at_once_or_wait_for_the_agent(self):
        class Link:
            def hes_free_text(self, actor, text):
                return 'job1'
        from hes_api import HesRoutes
        routes = HesRoutes(self.hes, Link())
        self.assertEqual(routes.response(self.creator, 'POST', 'log', {}, {'text': 'did 20 pushups'})[0], 201)
        self.assertEqual(routes.response(self.creator, 'POST', 'log', {}, {'text': 'I want to learn boxing'}), (202, {'pending': 'job1'}))
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'POST', 'log', {}, {'text': 'x', 'user': 'other'})
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'POST', 'delete', {}, {'confirm': 'yes'})


    def test_money_routes_pass_only_known_fields(self):
        calls = []
        self.hes.money = lambda actor, **kw: calls.append(('list', kw)) or {}
        self.hes.money_add = lambda actor, data, source: calls.append(('add', data, source)) or {}
        self.hes.money_update = lambda actor, item, patch: calls.append(('update', item, patch)) or {}
        self.hes.money_delete = lambda actor, item: calls.append(('delete', item)) or {'deleted': True}
        from hes_api import HesRoutes
        routes = HesRoutes(self.hes)
        routes.response(self.creator, 'GET', 'money', {'month': ['2026-10'], 'q': ['kfc']}, None)
        self.assertEqual(routes.response(self.creator, 'POST', 'money', {}, {'amount': 1500, 'category': 'food'})[0], 201)
        routes.response(self.creator, 'POST', 'money/abc123', {}, {'status': 'applied'})
        routes.response(self.creator, 'DELETE', 'money/abc123', {}, None)
        self.assertEqual(calls, [('list', {'month': '2026-10', 'q': 'kfc'}), ('add', {'amount': 1500, 'category': 'food'}, 'manual'),
                                 ('update', 'abc123', {'status': 'applied'}), ('delete', 'abc123')])
        for body in ({'amount': 5, 'source': 'gmail'}, {'category': 'food'}):
            with self.assertRaises(ValueError):
                routes.response(self.creator, 'POST', 'money', {}, body)
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'GET', 'money', {'user': ['other']}, None)
        with self.assertRaises(ValueError):
            routes.response(self.creator, 'POST', 'money/abc123', {}, {'ref': 'x'})

if __name__ == '__main__':
    unittest.main()
