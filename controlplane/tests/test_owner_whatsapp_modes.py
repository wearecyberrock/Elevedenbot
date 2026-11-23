"""The owner's WhatsApp chat: the local time in every prompt, no repeated replies, auto mode on/off.
All state is disposable; no agent, transport or provider is ever started."""
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from storage import Store
from hub import HubStore
import owner_agent
from wahgwan_link import LinkService

NUMBER = '+1' + '8765550100'


class OwnerWhatsAppModesTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.store = Store(root / 'store', 'SHAKIRCREATOR')
        self.creator = self.store.developer()
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.creator, dict(label='Owner', channel='whatsapp', connection_mode='qr'))
        self.service = LinkService(self.store, self.hub, socket_path=root / 'unused.sock', link_uid=os.getuid())
        self.service.run_approved = mock.Mock()
        self.hub.set_link_enabled(self.creator, self.account['id'], True)
        self.hub.set_link_state(self.account['id'], 'connected', number=NUMBER)
        self.service.send_text = mock.Mock(return_value={'ok': True})

    def say(self, text, ident=None, **kw):
        with mock.patch.object(self.service, 'owner_line', return_value=True):
            return self.service.self_chat(self.account['id'], 'wa:' + NUMBER, NUMBER, ident or 'm%f' % time.time(), text, **kw)

    def last_reply(self):
        return self.service.send_text.call_args.args[-1]

    # Wrong time: the agent is told the owner's local time; replies use it too.

    def test_owner_now_is_local_jamaica_time(self):
        at = 1794600000   # 2026-11-13 20:00 UTC
        self.assertEqual(self.service.owner_now(self.creator['id'], at), 'Friday 13 November 2026, 3:00 PM (America/Jamaica)')
        self.assertEqual(self.service.owner_clock(self.creator['id'], at), '3:00 PM')

    def test_every_owner_turn_carries_the_clock(self):
        channel = mock.Mock()
        channel.request.return_value = dict(ok=True, text='hi')
        self.service.owner_channel = channel
        self.service.owner_agent('owner_turn', actor=self.creator, text='hello', history=[], who='x', act=False)
        sent = channel.request.call_args.args[0]
        self.assertIn('(America/Jamaica)', sent['now'])

    def test_prompt_has_clock_and_no_repeat_and_clean_history(self):
        captured = {}

        def fake_run(argv, timeout, cwd, tool_env=None):
            captured.setdefault('argv', argv)
            return 'ok', None
        history = [dict(role='user', text='make a poster'), dict(role='assistant', text='Assimilis · Here is the poster.'),
                   dict(role='assistant', text='[HES] Morning! Drink water.'), dict(role='assistant', text='Assimilis · Here is the poster.'),
                   dict(role='user', text='thanks')]
        with mock.patch.object(owner_agent, 'run', side_effect=fake_run):
            owner_agent.owner_turn(dict(text='what time is it', who='Shak', history=history, work=True,
                                        now='Friday 13 November 2026, 8:20 AM (America/Jamaica)'), '/tmp')
        prompt = captured['argv'][2]
        self.assertTrue(prompt.startswith('It is now Friday 13 November 2026, 8:20 AM (America/Jamaica).'))
        self.assertIn('Do not repeat', prompt)
        self.assertNotIn('[HES]', prompt)
        self.assertNotIn('Assimilis · ', prompt)
        self.assertEqual(prompt.count('Here is the poster.'), 1)          # repeats collapsed
        self.assertIn('-t', captured['argv'])                               # work mode: no terminal

    # Repetition: the same answer is not sent twice to the same chat.

    def test_identical_reply_to_the_same_chat_is_not_sent_twice(self):
        reply = 'Assimilis · Here is the full plan for the shop: three posts, one offer and a follow-up message.'
        self.assertFalse(self.service.duplicate_send('a', 'wa:1', reply))
        self.assertTrue(self.service.duplicate_send('a', 'wa:1', reply))
        self.assertTrue(self.service.duplicate_send('a', 'wa:1', reply.replace('  ', ' ').upper()))
        self.assertFalse(self.service.duplicate_send('a', 'wa:2', reply))   # another chat is fine
        self.assertFalse(self.service.duplicate_send('a', 'wa:1', 'Assimilis · Saved.'))
        self.assertFalse(self.service.duplicate_send('a', 'wa:1', 'Assimilis · Saved.'))   # short control replies may repeat

    # Auto mode.

    def test_auto_mode_on_off_and_status_persist(self):
        self.say('auto mode')
        self.assertIn('Auto mode ON', self.last_reply())
        self.assertTrue(self.service.auto_mode('wa:' + NUMBER))
        again = LinkService(self.store, self.hub, socket_path=Path(self.hub.root) / 'x.sock', link_uid=os.getuid())
        self.assertTrue(again.auto_mode('wa:' + NUMBER))                    # survives a restart
        self.say('auto mode?')
        self.assertIn('Auto mode is ON', self.last_reply())
        self.say('Auto mode off')
        self.assertIn('Auto mode OFF', self.last_reply())
        self.assertFalse(self.service.auto_mode('wa:' + NUMBER))

    def test_auto_mode_runs_commands_without_approval(self):
        self.service.set_auto_mode('wa:' + NUMBER, True)
        done = []
        self.service.owner_reply = mock.Mock(side_effect=lambda *a, **k: done.append(k) or 'Assimilis · Restarted it.')
        self.say('restart the nginx server please')
        deadline = time.monotonic() + 2
        while not done and time.monotonic() < deadline:
            time.sleep(.01)
        self.assertEqual(done[0].get('auto'), True)
        self.assertEqual(self.hub.owner_requests(self.creator), [])          # nothing waits for approval
        deadline = time.monotonic() + 2
        while self.service.send_text.call_args is None and time.monotonic() < deadline:
            time.sleep(.01)
        self.assertEqual(self.last_reply(), 'Assimilis · Restarted it.')

    def test_auto_mode_off_commands_ask_first(self):
        self.service.owner_reply = mock.Mock()
        self.say('restart the nginx server please')
        self.service.owner_reply.assert_not_called()
        self.assertIn('approve', self.last_reply())
        self.assertEqual(self.hub.owner_requests(self.creator)[0]['status'], 'waiting')

    def test_auto_mode_cannot_be_switched_by_a_forwarded_or_old_message(self):
        self.say('auto mode', forwarded=True)
        self.assertFalse(self.service.auto_mode('wa:' + NUMBER))
        self.say('auto mode on', timestamp=time.time() - 900)
        self.assertFalse(self.service.auto_mode('wa:' + NUMBER))
        self.assertIn('not changed', self.last_reply())

    def test_auto_mode_is_creator_only(self):
        admin = self.store.create_user(self.creator, dict(username='fixtureadmin', role='admin', password='Fixture-password-123'))
        other = self.hub.create_account(admin, dict(label='Admin line', channel='whatsapp', connection_mode='qr'))
        self.hub.set_link_enabled(admin, other['id'], True)
        self.hub.set_link_state(other['id'], 'connected', number='+18765550300')
        with mock.patch.object(self.service, 'owner_line', return_value=True), \
                mock.patch.object(self.service, 'owner_reply', return_value='Assimilis · ok') as reply:
            self.service.self_chat(other['id'], 'wa:+18765550300', '+18765550300', 'adm', 'auto mode')
        self.assertFalse(self.service.auto_mode('wa:+18765550300'))
        self.assertNotIn('Auto mode ON', ''.join(str(c) for c in self.service.send_text.call_args_list))
        reply.assert_called_once()


if __name__ == '__main__':
    unittest.main()
