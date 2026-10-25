"""Disposable team authority and handoff integration tests; no external calls."""
import concurrent.futures
import os
from pathlib import Path
import sys
import tempfile
import sqlite3
import threading
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError


class TeamTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, role=role, tenant_id=tenant, enabled=True)
                      for name, role, tenant in [('owner','client','one'),('other','client','two'),
                                                ('staff','staff','one'),('peer','staff','one'),
                                                ('foreign','staff','two'),('admin','admin','one')]}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.owner = {'id':'owner'}
        self.staff = {'id':'staff'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='Private policy'))

    def grant(self, user='staff', enabled=True):
        return self.store.set_staff_grant(self.owner, dict(bot_id=self.bot['id'],user_id=user,enabled=enabled))

    def handoff(self, action='open', version=0, **extra):
        return self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'],
            conversation_id='chat', action=action, version=version, reason='Needs support', **extra))

    def operation(self, event):
        message = self.store.enqueue(self.owner, dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='chat',event_id=event,text='AI draft'))
        operation = self.store.propose_send(self.owner,message['id'],'+'+'1876'+'5550101')
        self.store.approve_send(self.owner,operation['id'])
        return operation

    def test_handoff_atomically_cancels_unstarted_work_and_resume_never_replays(self):
        self.operation('before')
        lease = self.store.claim_send(self.owner,'worker')
        handoff = self.handoff()
        self.assertEqual(handoff['status'],'waiting')
        self.assertTrue(handoff['ai_paused'])
        self.assertEqual(self.store.deliveries(self.owner)[0]['status'],'cancelled')
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner,lease['lease_token'])
        self.operation('during')
        self.assertIsNone(self.store.claim_send(self.owner,'worker'))
        self.handoff('resolve',handoff['version'])
        self.assertIsNone(self.store.claim_send(self.owner,'worker'))
        self.operation('future')
        self.assertIsNotNone(self.store.claim_send(self.owner,'worker'))

    def test_handoff_after_send_start_is_unknown_and_resolve_keeps_lane_fenced(self):
        self.operation('started')
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        opened = self.handoff()
        self.assertEqual(self.store.deliveries(self.owner)[0]['status'],'delivery_unknown')
        self.handoff('resolve',opened['version'])
        self.operation('later')
        self.assertIsNone(self.store.claim_send(self.owner,'worker'))

    def test_atomic_claim_grant_removal_and_restart(self):
        self.grant(); self.grant('peer')
        opened = self.handoff()
        def claim(who):
            try:
                return self.store.change_handoff({'id':who},dict(bot_id=self.bot['id'],conversation_id='chat',
                    action='claim',version=opened['version'],reason='Taking over'))
            except ConflictError:
                return None
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            results = list(pool.map(claim,('staff','peer')))
        winners = [result for result in results if result]
        self.assertEqual(len(winners),1)
        won = winners[0]
        loser = 'peer' if won['assignee_id']=='staff' else 'staff'
        with self.assertRaises(PermissionError):
            self.store.change_handoff({'id':loser},dict(bot_id=self.bot['id'],conversation_id='chat',
                action='resolve',version=won['version'],reason='Not mine'))
        self.grant(won['assignee_id'],False)
        self.assertEqual(self.store.desk({'id':won['assignee_id']})['handoffs'],[])
        saved = HubStore(self.store.root,self.users.get).desk(self.owner)['handoffs'][0]
        self.assertEqual(saved['status'],'waiting')
        self.assertIsNone(saved['assignee_id'])
        self.assertTrue(saved['ai_paused'])

    def test_granted_desk_is_bot_scoped_and_revocable(self):
        self.assertEqual(self.store.desk(self.staff)['bots'], [])
        self.grant()
        desk = self.store.desk(self.staff)
        self.assertEqual([b['id'] for b in desk['bots']], [self.bot['id']])
        self.assertNotIn('playbook', desk['bots'][0])
        self.assertEqual(desk['messages'], [])
        self.grant(enabled=False)
        self.assertEqual(self.store.desk(self.staff)['bots'], [])
        for who in ('foreign','admin','owner'):
            with self.assertRaises((PermissionError, LookupError)):
                self.grant(who)
        with self.assertRaises(PermissionError):
            self.store.set_staff_grant(self.staff, dict(bot_id=self.bot['id'],user_id='peer',enabled=True))

    def test_real_lock_wait_rechecks_staff_disable_tenant_and_grant_revocation(self):
        self.grant()
        self.handoff()
        for change in ('disable','tenant','grant'):
            with self.subTest(change=change):
                self.users['staff'].update(enabled=True,tenant_id='one')
                self.grant()
                preflight = threading.Event()
                def resolve(uid):
                    result = dict(self.users[uid])
                    if uid == 'staff': preflight.set()
                    return result
                self.store.resolve_user = resolve
                lock = sqlite3.connect(self.store.path)
                lock.execute('BEGIN IMMEDIATE')
                pool = concurrent.futures.ThreadPoolExecutor(1)
                try:
                    future = pool.submit(self.store.change_handoff,self.staff,dict(bot_id=self.bot['id'],
                        conversation_id='chat',action='claim',version=1,reason='Race'))
                    self.assertTrue(preflight.wait(3))
                    if change == 'disable': self.users['staff']['enabled'] = False
                    elif change == 'tenant': self.users['staff']['tenant_id'] = 'two'
                    else: lock.execute('DELETE FROM staff_grants WHERE user_id=?',('staff',))
                    lock.commit()
                    with self.assertRaises(PermissionError): future.result(5)
                finally:
                    lock.close(); pool.shutdown(wait=True)
                    self.store.resolve_user = self.users.get
        self.assertEqual(self.store.desk(self.owner)['handoffs'][0]['version'],1)

    def test_foreign_bots_unknown_fields_bool_versions_and_assignee_escalation_denied(self):
        self.grant()
        opened = self.handoff()
        base = dict(bot_id=self.bot['id'],conversation_id='chat',action='assign',version=opened['version'],reason='Reassign')
        for who in ('foreign','admin','owner'):
            with self.assertRaises(PermissionError):
                self.store.change_handoff(self.owner,dict(base,assignee_id=who))
        with self.assertRaises((PermissionError, LookupError)):
            self.store.change_handoff({'id':'other'},dict(base,assignee_id='staff'))
        for field in ({'verified':True},{'version':True},{'ai_paused':False},{'tenant_id':'one'}):
            with self.assertRaises(ValueError):
                self.store.change_handoff(self.owner,dict(base,assignee_id='staff',**field))
        assigned = self.store.change_handoff(self.owner,dict(base,assignee_id='staff'))
        self.assertEqual(assigned['assignee_id'],'staff')
        self.users['staff']['enabled'] = False
        with self.assertRaises(PermissionError):self.store.desk(self.staff)

    def test_grants_exclude_sibling_bot_history_and_account_settings(self):
        sibling = self.store.create_bot(self.owner,dict(label='Secret bot',account_id=self.account['id'],playbook='Never staff'))
        self.store.enqueue(self.owner,dict(account_id=self.account['id'],bot_id=sibling['id'],conversation_id='chat',event_id='secret',text='SIBLING PRIVATE'))
        self.grant()
        self.assertEqual(self.store.desk(self.staff)['messages'],[])
        with self.assertRaises(PermissionError):self.store.accounts(self.staff)
        with self.assertRaises(PermissionError):self.store.enqueue(self.staff,dict())

    def test_wait_timer_and_audit_are_scoped_and_survive_restart(self):
        from unittest.mock import patch
        self.grant()
        with patch('hub.team.time.time',return_value=1000):opened=self.handoff()
        with patch('hub.team.time.time',return_value=1481):
            desk=self.store.desk(self.owner)
        self.assertEqual(desk['handoffs'][0]['wait_seconds'],481)
        self.assertTrue(desk['handoffs'][0]['overdue'])
        self.assertEqual(desk['audit'][-1]['event'],'handoff_open')
        self.assertEqual(self.store.desk({'id':'other'})['audit'],[])
        self.assertTrue(all(row['event'].startswith('handoff_') for row in self.store.desk(self.staff)['audit']))
        self.handoff('resolve',opened['version'])
        reopened=HubStore(self.store.root,self.users.get).desk(self.owner)
        self.assertFalse(reopened['handoffs'][0]['overdue'])
        self.assertEqual(reopened['audit'][-1]['event'],'handoff_resolve')


if __name__ == '__main__':
    unittest.main()
