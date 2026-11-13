"""Exact existing Requests from authenticated creator chat; all state is disposable."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
from wahgwan_link import LinkService


class OwnerChatApprovalTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.creator = self.store.developer()
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.creator, dict(label='Owner', channel='whatsapp', connection_mode='qr'))
        self.service = LinkService(self.store, self.hub, socket_path=root / 'unused.sock', link_uid=os.getuid())
        # Never connect a runtime or transport, even if a command is accidentally dispatched.
        self.execute = mock.Mock()
        self.service.run_approved = self.execute

    def request(self, text='restart fixture service'):
        return self.hub.add_owner_request(self.account['id'], text)

    def test_web_chat_rejects_exact_existing_request_without_model_or_provider(self):
        identifier = self.request()
        self.assertTrue(self.service.agent_turn(self.creator, 'reject ' + identifier))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'declined')
        self.execute.assert_not_called()
        messages = self.hub.agent_messages(self.creator)
        self.assertEqual([m['role'] for m in messages], ['user', 'assistant'])
        self.assertTrue(all(m['source'] == 'web' for m in messages))
        self.assertIn(identifier, messages[-1]['text'])

    def test_web_yes_requires_a_confirmation_shown_in_that_chat(self):
        identifier = self.request()
        # Existing Requests elsewhere must not make an ordinary yes execute work.
        self.assertIsNone(self.service.owner_chat_decision(self.creator, 'yes'))
        self.assertIn(identifier, self.service.owner_chat_decision(self.creator, 'requests'))
        self.assertIn('approved', self.service.owner_chat_decision(self.creator, 'yes'))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'approved')
        import time
        deadline = time.monotonic() + 2
        while not self.execute.called and time.monotonic() < deadline:
            time.sleep(.01)
        self.execute.assert_called_once()
        self.assertIn('already', self.service.owner_chat_decision(self.creator, 'yes'))

    def test_whatsapp_self_chat_short_approval_and_loop_marker(self):
        number = '+1' + '8765550100'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        identifier = self.request()
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'show', 'requests')
        shown = self.service.send_text.call_args.args[-1]
        self.assertTrue(shown.startswith('Assimilis · '))
        self.assertIn(identifier, shown)
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'confirm', 'approve')
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'approved')
        self.assertIn('approved', self.service.send_text.call_args.args[-1])
        self.service.send_text.reset_mock()
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'echo', shown)
        self.service.send_text.assert_not_called()

    def test_new_self_chat_request_does_not_require_web_approval(self):
        number = '+1' + '8765550100'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        self.request('Older unrelated fixture work')
        with mock.patch.object(self.service, 'owner_line', return_value=True), mock.patch('wahgwan_link.commands.is_system_request', return_value=True):
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'new-request', 'restart fixture service')
        reply = self.service.send_text.call_args.args[-1]
        self.assertNotIn('Approve it in Wha Gwan', reply)
        self.assertIn('approve', reply)
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'decision', 'no')
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'declined')
        self.execute.assert_not_called()

    def test_whatsapp_forwarded_or_old_self_commands_cannot_decide(self):
        import time
        number = '+1' + '8765550100'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        identifier = self.request()
        self.service.handle_inbound(self.account['id'], dict(id='forwarded', number=number,
            text='approve ' + identifier, self=True, forwarded=True, timestamp=int(time.time())))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.service.handle_inbound(self.account['id'], dict(id='old', number=number,
            text='approve ' + identifier, self=True, timestamp=int(time.time() - 600)))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_unrelated_chat_turn_clears_short_confirmation(self):
        identifier = self.request()
        self.service.agent_turn(self.creator, 'requests')
        # The normal turn may fail provider admission; it must still invalidate old confirmation.
        with self.assertRaises(ValueError):
            self.service.agent_turn(self.creator, 'What is the weather?')
        self.assertIsNone(self.service.owner_chat_decision(self.creator, 'yes'))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_ambiguous_pending_confirmation_shows_ids_and_never_executes(self):
        identifiers = [self.request('restart fixture A'), self.request('restart fixture B')]
        listing = self.service.owner_chat_decision(self.creator, 'requests')
        for identifier in identifiers:
            self.assertIn(identifier, listing)
        for word in ('approve', 'yes', 'reject', 'no'):
            reply = self.service.owner_chat_decision(self.creator, word)
            self.assertIn('Which request?', reply)
            for identifier in identifiers:
                self.assertIn(identifier, reply)
        self.assertEqual({r['status'] for r in self.hub.owner_requests(self.creator)}, {'waiting'})
        self.execute.assert_not_called()

    def test_noncreator_claims_and_foreign_ids_do_not_authorize(self):
        identifier = self.request()
        admin = self.store.create_user(self.creator, dict(username='fixtureadmin', role='admin', password='Fixture-password-123'))
        foreign = self.hub.create_account(admin, dict(label='Admin', channel='whatsapp', connection_mode='qr'))
        foreign_id = self.hub.add_owner_request(foreign['id'], 'foreign fixture request')
        forged = dict(admin, role='developer', username='SHAKIRCREATOR', creator=True)
        self.assertIn('canonical creator', self.service.owner_chat_decision(forged, 'approve ' + identifier))
        self.assertIsNone(self.service.owner_chat_decision(forged, 'yes'))
        self.assertIn('unavailable', self.service.owner_chat_decision(self.creator, 'approve ' + foreign_id))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.assertEqual(self.hub.owner_requests(admin)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_old_requests_and_expired_confirmations_are_not_chat_approved(self):
        import time
        identifier = self.request()
        self.service.owner_chat_decision(self.creator, 'requests')
        with self.hub._tx() as db:
            db.execute('UPDATE owner_chat_confirmations SET shown_at=?', (time.time() - 301,))
        self.assertIn('expired', self.service.owner_chat_decision(self.creator, 'yes'))
        with self.hub._tx() as db:
            db.execute('UPDATE owner_requests SET created_at=? WHERE id=?', (time.time() - 86401, identifier))
        self.assertIn('expired', self.service.owner_chat_decision(self.creator, 'approve ' + identifier))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_confirmation_is_source_and_conversation_scoped(self):
        self.request()
        self.service.owner_chat_decision(self.creator, 'requests')
        self.assertIsNone(self.service.owner_chat_decision(self.creator, 'yes', conversation='another-chat'))
        self.assertIsNone(self.service.owner_chat_decision(self.creator, 'yes', source='schedule'))
        self.execute.assert_not_called()

    def test_concurrent_short_approval_claims_existing_request_once(self):
        from concurrent.futures import ThreadPoolExecutor
        import threading
        identifier = self.request()
        self.service.owner_chat_decision(self.creator, 'requests')
        barrier = threading.Barrier(2)
        def decide():
            barrier.wait(timeout=5)
            return self.service.owner_chat_decision(self.creator, 'yes')
        with ThreadPoolExecutor(max_workers=2) as pool:
            replies = list(pool.map(lambda _: decide(), range(2)))
        self.assertEqual(sum('Execution queued' in r for r in replies), 1)
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'approved')
        self.assertIn('already', self.service.owner_chat_decision(self.creator, 'approve ' + identifier))
        import time
        deadline = time.monotonic() + 2
        while not self.execute.called and time.monotonic() < deadline:
            time.sleep(.01)
        self.execute.assert_called_once()

    def test_malformed_exact_ids_do_not_choose_a_pending_request(self):
        identifier = self.request()
        for token in (identifier[:8], identifier.upper(), identifier + ' extra', '<' + identifier + '>'):
            with self.subTest(token=token):
                self.assertIn('exact', self.service.owner_chat_decision(self.creator, 'approve ' + token))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_whatsapp_wrong_link_number_and_other_owner_account_are_denied(self):
        number, wrong = '+1' + '8765550100', '+1' + '8765550200'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        identifier = self.request()
        self.service.self_chat(self.account['id'], 'wa:' + wrong, wrong, 'wrong-number', 'approve ' + identifier)
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        other = self.hub.create_account(self.creator, dict(label='Other', channel='whatsapp', connection_mode='qr'))
        other_id = self.hub.add_owner_request(other['id'], 'other account request')
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'wrong-account', 'approve ' + other_id)
        self.assertEqual({r['status'] for r in self.hub.owner_requests(self.creator)}, {'waiting'})
        self.execute.assert_not_called()

    def test_canonical_identity_is_rechecked_after_database_lock(self):
        import threading
        import time
        identifier = self.request()
        self.service.owner_chat_decision(self.creator, 'requests')
        reached_lock = threading.Event()
        original_scope = self.hub._scope
        def observed_scope(actor):
            scope = original_scope(actor)
            reached_lock.set()
            return scope
        result = []
        with self.hub._tx():
            with mock.patch.object(self.hub, '_scope', side_effect=observed_scope):
                worker = threading.Thread(target=lambda: result.append(self.service.owner_chat_decision(self.creator, 'yes')))
                worker.start()
                self.assertTrue(reached_lock.wait(2))
                with self.store.db() as db:
                    db.execute("UPDATE users SET role='admin' WHERE id=?", (self.creator['id'],))
        worker.join(5)
        self.assertFalse(worker.is_alive())
        self.assertIn('canonical creator', result[0])
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()

    def test_http_authenticated_creator_chat_rejects_without_inference(self):
        import io
        import json
        from deployment_app import AccountDeployment
        app = AccountDeployment(self.store, hub=self.hub, link=self.service)
        self.store.set_creator_password(self.creator, 'Disposable-fixture-password-123')
        token = self.store.session(self.creator['id'])
        identifier = self.request()
        def post(cookie, text):
            raw = json.dumps({'text': text}).encode()
            env = dict(REQUEST_METHOD='POST', PATH_INFO='/v1/assimilis/agent/messages',
                HTTP_HOST='elevedenbot.tech', HTTP_ORIGIN='https://elevedenbot.tech',
                CONTENT_TYPE='application/json', CONTENT_LENGTH=str(len(raw)),
                HTTP_COOKIE=cookie, REMOTE_ADDR='127.0.0.1', **{'wsgi.input': io.BytesIO(raw)})
            status = []
            body = json.loads(b''.join(app(env, lambda s, h: status.append(int(s.split()[0])))))
            return status[0], body
        status, _ = post('', 'reject ' + identifier)
        self.assertIn(status, (401, 403))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.assertEqual(post('__Host-assimilis_creator=' + token, 'requests')[0], 202)
        self.assertEqual(post('__Host-assimilis_creator=' + token, 'no')[0], 202)
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'declined')
        self.execute.assert_not_called()

    def test_decision_transaction_rechecks_linked_number(self):
        number, old = '+1' + '8765550100', '+1' + '8765550200'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        identifier = self.request()
        context = dict(creator_id=self.store.creator_id, source='whatsapp', conversation='wa:' + old,
                       account_id=self.account['id'], number=old)
        with self.assertRaises((PermissionError, LookupError)):
            self.hub.decide_owner_request(self.creator, identifier, True, chat=context)
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')

    def test_whatsapp_new_request_itself_shows_a_short_confirmation(self):
        number = '+1' + '8765550100'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'new-request', 'restart fixture service')
        [request] = self.hub.owner_requests(self.creator)
        self.assertNotIn(request['id'], self.service.send_text.call_args.args[-1])
        self.assertIn('approve or yes', self.service.send_text.call_args.args[-1])
        self.service.self_chat(self.account['id'], 'wa:' + number, number, 'short-yes', 'yes')
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'approved')

    def test_ambiguous_prompt_cannot_silently_retarget_after_external_decision(self):
        first, second = self.request('restart A'), self.request('restart B')
        self.service.owner_chat_decision(self.creator, 'requests')
        self.hub.decide_owner_request(self.creator, first, False)
        reply = self.service.owner_chat_decision(self.creator, 'yes')
        self.assertIn('Which request?', reply)
        statuses = {r['id']: r['status'] for r in self.hub.owner_requests(self.creator)}
        self.assertEqual(statuses[second], 'waiting')
        self.execute.assert_not_called()

    def test_late_model_reply_cannot_leave_an_unrelated_short_confirmation_armed(self):
        self.request()
        self.service.agent_turn(self.creator, 'requests')
        scope = self.hub._scope(self.creator)
        self.service._agent_finished(dict(scope=scope, source='web', notify=None),
                                     dict(ok=True, text='An earlier ordinary answer.'))
        self.assertIsNone(self.service.owner_chat_decision(self.creator, 'yes'))
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')
        self.execute.assert_not_called()


class OwnerLinePolicyTests(OwnerChatApprovalTests):
    """Owner's verified WhatsApp: content work runs without approval; commands ask once, then a standing window."""

    def connect(self):
        number = '+1' + '8765550100'
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=number)
        self.service.send_text = mock.Mock(return_value={'ok': True})
        return number

    def test_only_commands_and_messages_to_other_people_need_approval(self):
        from engine import commands
        for work in ('create a flyer for the Friday sale', 'write a sales message I can use', 'make an image of a gold bar',
                     'change my notes for tomorrow', 'fix the grammar in this paragraph', 'update my shopping list'):
            self.assertFalse(commands.is_command_request(work), work)
        for command in ('restart nginx', 'deploy the new release', 'delete the old backups', 'install docker',
                        'push the code to main', 'send this to the client', 'pay the invoice', 'git pull on the vps'):
            self.assertTrue(commands.is_command_request(command), command)

    def test_work_mode_runs_without_a_terminal(self):
        import owner_agent
        argv = dict(owner_agent.agents(False, work=True))['hermes']('do it')
        self.assertEqual(argv[argv.index('-t') + 1], owner_agent.WORK_TOOLSETS)
        self.assertNotIn('terminal', owner_agent.WORK_TOOLSETS.split(','))
        self.assertNotIn('--yolo', argv)
        self.assertIn('--yolo', dict(owner_agent.agents(True))['hermes']('do it'))
        self.assertNotIn('-t', dict(owner_agent.agents(True))['hermes']('do it'))

    def test_content_request_runs_as_work_without_saving_a_request(self):
        number = self.connect()
        self.service.owner_agent = mock.Mock(return_value={'ok': True, 'text': 'Here is your flyer text.'})
        with mock.patch.object(self.service, 'owner_line', return_value=True):
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'w1', 'create a flyer for the Friday sale')
        self.assertEqual(self.hub.owner_requests(self.creator), [])
        kwargs = self.service.owner_agent.call_args.kwargs
        self.assertEqual((kwargs['act'], kwargs['work']), (False, True))
        self.execute.assert_not_called()

    def test_one_approval_covers_follow_up_commands_until_stop(self):
        number = self.connect()
        with mock.patch.object(self.service, 'owner_line', return_value=True):
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'c1', 'restart fixture service')
            self.assertIn('approve', self.service.send_text.call_args.args[-1])
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'c2', 'approve')
            self.assertEqual(self.execute.call_count, 1)
            self.assertIn('without asking', self.service.send_text.call_args.args[-1])
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'c3', 'deploy fixture release')
            self.assertEqual(self.execute.call_count, 2)                      # no second prompt
            self.assertIn('Running under your approval', self.service.send_text.call_args.args[-1])
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'c4', 'stop')
            self.assertIn('Standing approval ended', self.service.send_text.call_args.args[-1])
            self.service.self_chat(self.account['id'], 'wa:' + number, number, 'c5', 'restart fixture service again')
            self.assertEqual(self.execute.call_count, 2)                      # asks again after stop
            self.assertIn('approve', self.service.send_text.call_args.args[-1])

    def test_standing_window_expires(self):
        number = self.connect()
        self.service._standing['wa:' + number] = 1.0                            # long expired
        self.assertEqual(self.service.standing_until('wa:' + number), 0)


if __name__ == '__main__':
    unittest.main()
