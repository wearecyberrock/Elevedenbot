"""Web chat: visitors on a business's website talk to the same inbox as WhatsApp."""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, CapacityError  # noqa: E402
from engine import adapters  # noqa: E402

VISITOR = 'v' * 10 + 'AbC123_-xyz'          # 21+ chars, as the widget makes them
VISITOR = VISITOR + 'Q'
OTHER = 'o' * 30


class WebchatTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name) / 'hub', self.users.get)
        self.owner = {'id': 'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Website', channel='webchat', connection_mode='native'))
        self.bot = self.store.create_bot(self.owner, dict(label='Shop', account_id=self.account['id'], playbook='p'))

    def test_visitor_message_reaches_the_inbox_and_a_reply_reaches_the_visitor(self):
        self.assertTrue(self.store.webchat_post(self.account['id'], VISITOR, 'Do you deliver to Portmore?', 'msg00001')['stored'])
        self.assertTrue(self.store.webchat_post(self.account['id'], VISITOR, 'Do you deliver to Portmore?', 'msg00001')['duplicate'])
        [row] = self.store.chats(self.owner, self.account['id'])
        self.assertEqual((row['conversation_id'], row['last_text']), ('web:' + VISITOR, 'Do you deliver to Portmore?'))
        # The owner takes over and replies; the visitor's widget receives it.
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id='web:' + VISITOR, action='open', version=0, reason='Owner answers'))
        self.store.human_reply(self.owner, dict(bot_id=self.bot['id'], conversation_id='web:' + VISITOR, request_id='r1', text='Yes, every Friday.'))
        got = self.store.webchat_poll(self.account['id'], VISITOR)
        self.assertEqual([(m['from'], m['text']) for m in got['messages']],
                         [('you', 'Do you deliver to Portmore?'), ('business', 'Yes, every Friday.')])
        chat = self.store.chat(self.owner, self.account['id'], 'web:' + VISITOR)
        self.assertEqual(chat['messages'][-1]['delivery'], 'delivered')       # shown as delivered in the inbox
        self.assertEqual(self.store.webchat_poll(self.account['id'], VISITOR, got['cursor'])['messages'], [])

    def test_visitors_only_see_their_own_conversation(self):
        self.store.webchat_post(self.account['id'], VISITOR, 'Private question', 'msg00002')
        self.assertEqual(self.store.webchat_poll(self.account['id'], OTHER)['messages'], [])
        for bad in ('short', '../../etc', 'a' * 65, 'web:' + VISITOR):
            with self.assertRaises(ValueError):
                self.store.webchat_poll(self.account['id'], bad)

    def test_only_webchat_accounts_take_web_messages_and_bad_input_is_refused(self):
        wa = self.store.create_account(self.owner, dict(label='Phone', channel='whatsapp', connection_mode='cloud'))
        with self.assertRaises(LookupError):
            self.store.webchat_post(wa['id'], VISITOR, 'hi', 'msg00003')
        with self.assertRaises(ValueError):
            self.store.webchat_post(self.account['id'], VISITOR, '', 'msg00004')
        with self.assertRaises(ValueError):
            self.store.webchat_post(self.account['id'], VISITOR, 'x' * 2001, 'msg00005')
        for i in range(10):
            self.store.webchat_post(self.account['id'], VISITOR, 'spam %d' % i, 'spam%05d' % i)
        with self.assertRaises(CapacityError):
            self.store.webchat_post(self.account['id'], VISITOR, 'one more', 'spam99999')

    def test_web_chat_is_listed_as_live(self):
        self.assertEqual(adapters.get('webchat').describe()['status'], 'live')


if __name__ == '__main__':
    unittest.main()
