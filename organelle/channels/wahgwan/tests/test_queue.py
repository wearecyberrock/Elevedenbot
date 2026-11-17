"""DAOP phase 5: one queue for every channel the business has connected.

The Communication object shows many conversations, across many accounts, in one list: the ones that need a person
first, then the ones being hunted, then the newest. Each row names its account and channel, so a reply goes back the
way the message came. The queue reads only; replies still follow the hub's rules (take over first)."""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore  # noqa: E402
from engine import adapters  # noqa: E402

ANN, BEN, CAT = ('a' * 22, 'b' * 22, 'c' * 22)


class QueueTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'other': dict(id='other', role='client', tenant_id='two', enabled=True),
                      'staff': dict(id='staff', role='staff', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name) / 'hub', self.users.get)
        self.owner = {'id': 'owner'}
        self.site = self.store.create_account(self.owner, dict(label='Website', channel='webchat', connection_mode='native'))
        self.shop = self.store.create_account(self.owner, dict(label='Shop site', channel='webchat', connection_mode='native'))
        self.bot = self.store.create_bot(self.owner, dict(label='Desk', account_id=self.site['id'], playbook='p'))
        self.store.create_bot(self.owner, dict(label='Shop', account_id=self.shop['id'], playbook='p'))
        self.store.webchat_post(self.site['id'], ANN, 'Do you deliver?', 'msg00001')
        self.store.webchat_post(self.shop['id'], BEN, 'Price for 20 boxes?', 'msg00002')
        self.store.webchat_post(self.site['id'], CAT, 'Open on Sunday?', 'msg00003')

    def test_every_account_lands_in_one_queue_with_its_channel(self):
        q = self.store.queue(self.owner)
        self.assertEqual((q['total'], q['needs_person'], q['accounts'], q['channels']), (3, 0, 2, {'webchat': 3}))
        rows = q['conversations']
        self.assertEqual([r['conversation_id'] for r in rows], ['web:' + CAT, 'web:' + BEN, 'web:' + ANN])   # newest first
        self.assertEqual({r['conversation_id']: r['account_id'] for r in rows},
                         {'web:' + ANN: self.site['id'], 'web:' + BEN: self.shop['id'], 'web:' + CAT: self.site['id']})
        self.assertEqual(rows[1]['account_label'], 'Shop site')
        self.assertTrue(all(r['channel'] == 'webchat' and r['last_text'] for r in rows))

    def test_who_needs_a_person_comes_first_then_hunting(self):
        self.store.set_hunt(self.owner, self.shop['id'], 'web:' + BEN, True)
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id='web:' + ANN, action='open',
                                                   version=0, reason='Owner answers'))
        q = self.store.queue(self.owner)
        self.assertEqual([r['conversation_id'] for r in q['conversations']], ['web:' + ANN, 'web:' + BEN, 'web:' + CAT])
        self.assertEqual(q['needs_person'], 1)
        self.assertEqual(len(self.store.queue(self.owner, limit=1)['conversations']), 1)
        for bad in (0, 501, '5', True):
            with self.assertRaises(ValueError):
                self.store.queue(self.owner, limit=bad)

    def test_another_business_and_staff_see_none_of_it(self):
        self.assertEqual(self.store.queue({'id': 'other'})['total'], 0)
        with self.assertRaises(PermissionError):
            self.store.queue({'id': 'staff'})
        with self.assertRaises(PermissionError):
            self.store.queue({'id': 'nobody'})

    def test_outlook_and_chatwoot_are_listed_honestly_as_coming(self):
        listed = {c['id']: c for c in adapters.channels()}
        for cid, name in (('outlook', 'Outlook'), ('chatwoot', 'Chatwoot')):
            self.assertEqual((listed[cid]['name'], listed[cid]['status'], listed[cid]['capabilities']), (name, 'coming_soon', []))
            with self.assertRaises(adapters.NotBuilt):
                adapters.get(cid).send_operation('x', 'y')


if __name__ == '__main__':
    unittest.main()
