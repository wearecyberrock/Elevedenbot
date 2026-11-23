"""Copying a legacy bot's history into a client workspace: idempotent and scoped."""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore

NUMBER = '+' + '1876' + '5550101'


class LegacyImportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'import':dict(id='import',role='client',tenant_id='burmonte',enabled=True),
                      'rival':dict(id='rival',role='client',tenant_id='rival',enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.actor = {'id':'import'}
        self.account = self.store.create_account(self.actor, dict(label='BURMONTE WhatsApp',channel='whatsapp',connection_mode='qr'))
        self.bot = self.store.create_bot(self.actor, dict(label='BURMONTE',account_id=self.account['id'],playbook='Sell kindly.'))
        self.entries = [dict(role='customer',text='How much is the course?',at=1000.0),
                        dict(role='bot',text='It is 25,000 JMD.',at=1005.0),
                        dict(role='customer',text='Thanks',at=1100.0)]

    def run_import(self, actor=None, **extra):
        return self.store.import_history(actor or self.actor, **({'account_id':self.account['id'],'bot_id':self.bot['id'],
            'conversation_id':'wa:'+NUMBER,'address':NUMBER,'name':'Ann','entries':self.entries} | extra))

    def test_history_lands_once_with_honest_origins(self):
        self.assertEqual(self.run_import(), {'stored':3,'duplicates':0})
        self.assertEqual(self.run_import(), {'stored':0,'duplicates':3})
        messages = self.store.messages(self.actor, account_id=self.account['id'])
        self.assertEqual([(m['origin'],m['status']) for m in messages],
                         [('inbound','imported'),('legacy_reply','imported'),('inbound','imported')])
        customer = self.store.customers(self.actor, {})['customers'][0]
        self.assertEqual((customer['address'],customer['name'],customer['message_count']),(NUMBER,'Ann',3))
        self.assertEqual((customer['first_seen'],customer['last_seen']),(1000.0,1100.0))

    def test_owner_checked_names_win_and_deleted_customers_stay_deleted(self):
        self.run_import()
        self.store.correct_customer(self.actor, dict(account_id=self.account['id'],conversation_id='wa:'+NUMBER,name='Ann Brown'))
        self.run_import(name='Annie')
        self.assertEqual(self.store.customers(self.actor, {})['customers'][0]['name'],'Ann Brown')
        self.store.delete_customer(self.actor, dict(account_id=self.account['id'],conversation_id='wa:'+NUMBER,confirm=NUMBER))
        self.assertEqual(self.run_import()['stored'], 0, 'tombstoned events never come back')

    def test_scope_and_shape_are_enforced(self):
        with self.assertRaises((PermissionError, LookupError)):
            self.run_import(actor={'id':'rival'})
        for bad in (dict(conversation_id='group:1'),dict(address='Ann'),dict(entries=[dict(role='admin',text='x',at=1.0)]),
                    dict(entries=[dict(role='customer',text='x'*70000,at=1.0)]),dict(entries=[dict(role='customer',text='x',at='yesterday')])):
            with self.assertRaises(ValueError):
                self.run_import(**bad)
        self.assertEqual(self.run_import(conversation_id='wa-lid:12345',address='lid:12345')['stored'], 3)


if __name__ == '__main__':
    unittest.main()
