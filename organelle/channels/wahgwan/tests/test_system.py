"""System overview: totals only, developer/admin only, never message text."""
import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore

PRIVATE = 'Private customer words'


class SystemTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, username=name.title(), role=role, tenant_id=tenant, enabled=True)
                      for name, role, tenant in [('alpha','client','alpha-ltd'),('beta','client','beta-co'),
                                                ('staff','staff','alpha-ltd'),('admin','admin',None),('dev','developer',None)]}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.alpha = self.store.create_account({'id':'alpha'}, dict(label='Alpha phone',channel='whatsapp',connection_mode='cloud'))
        self.store.create_account({'id':'alpha'}, dict(label='Alpha mail',channel='gmail',connection_mode='oauth'))
        beta = self.store.create_account({'id':'beta'}, dict(label='Beta phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot({'id':'alpha'}, dict(label='Sales',account_id=self.alpha['id'],playbook='Alpha secret playbook'))
        self.store.create_bot({'id':'beta'}, dict(label='Desk',account_id=beta['id'],playbook='Beta secret playbook'))
        self.store.enqueue({'id':'alpha'}, dict(account_id=self.alpha['id'],bot_id=self.bot['id'],
                           conversation_id='wa:customer-chat',event_id='e1',text=PRIVATE))
        with mock.patch('hub.team.time.time', return_value=time.time()-600):
            self.store.change_handoff({'id':'alpha'}, dict(bot_id=self.bot['id'],conversation_id='wa:customer-chat',
                                      action='open',version=0,reason='Needs a person'))

    def test_only_developer_and_admin_see_the_overview(self):
        for who in ('alpha','beta','staff'):
            with self.subTest(who=who), self.assertRaises(PermissionError):
                self.store.system_overview({'id':who})
        self.users['dev']['enabled'] = False
        with self.assertRaises(PermissionError):
            self.store.system_overview({'id':'dev'})
        with self.assertRaises(PermissionError):
            self.store.system_overview({'id':'admin','role':'client'} | {'id':'nobody'})
        self.assertIn('totals', self.store.system_overview({'id':'admin'}))

    def test_totals_per_client_and_daily_series_without_private_content(self):
        overview = self.store.system_overview({'id':'admin'})
        totals = overview['totals']
        self.assertEqual((totals['tenants'],totals['accounts'],totals['bots']),(2,3,2))
        self.assertEqual((totals['handoffs_waiting'],totals['handoffs_overdue']),(1,1))
        self.assertEqual((totals['sends_failed'],totals['sends_uncertain']),(0,0))
        tenants = {t['label']:t for t in overview['tenants']}
        self.assertEqual(set(tenants),{'alpha-ltd','beta-co'})
        self.assertEqual((tenants['alpha-ltd']['accounts'],tenants['alpha-ltd']['bots'],tenants['alpha-ltd']['connected']),(2,1,0))
        self.assertEqual(tenants['alpha-ltd']['playbook_versions'],[1])
        self.assertEqual(tenants['alpha-ltd']['handoffs_waiting'],1)
        self.assertEqual(len(overview['daily']),14)
        today = overview['daily'][-1]
        self.assertEqual(today['day'],time.strftime('%Y-%m-%d',time.gmtime()))
        self.assertEqual((today['messages'],today['handoffs']),(1,1))
        self.assertIsNone(today['first_response_seconds'])
        text = json.dumps(overview)
        for secret in (PRIVATE,'customer-chat','secret playbook','Needs a person','Alpha phone',self.alpha['id'],self.bot['id']):
            self.assertNotIn(secret,text,'aggregates only')


if __name__ == '__main__':
    unittest.main()
