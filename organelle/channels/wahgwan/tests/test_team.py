"""Disposable team authority and handoff integration tests; no external calls."""
import concurrent.futures
import os
from pathlib import Path
import sys
import tempfile
import sqlite3
import threading
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError

CUSTOMER = '+' + '1876' + '5550101'


class TeamTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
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
        with self.assertRaises(ConflictError):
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

    def reply(self, who='staff', request='r1', text='Human answer', recipient=CUSTOMER):
        return self.store.human_reply({'id':who}, dict(bot_id=self.bot['id'],conversation_id='chat',
            request_id=request,recipient=recipient,text=text))

    def claimed(self, who='staff'):
        self.grant(who)
        opened = self.handoff()
        return self.store.change_handoff({'id':who},dict(bot_id=self.bot['id'],conversation_id='chat',
            action='claim',version=opened['version'],reason='Taking over'))

    def test_assigned_human_reply_sends_once_while_ai_stays_paused(self):
        self.claimed()
        with self.assertRaises(ConflictError):
            self.operation('ai-during-hold')
        first = self.reply()
        self.assertEqual((first['status'],first['origin'],first['author_id']),('approved','human','staff'))
        self.assertEqual(self.reply()['id'],first['id'])
        with self.assertRaises(ConflictError):
            self.reply(text='Different text, same click')
        lease = self.store.claim_send(self.owner,'worker')
        self.assertEqual(lease['id'],first['id'])
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.assertIsNone(self.store.claim_send(self.owner,'worker'))
        self.assertEqual([d['status'] for d in self.store.deliveries(self.owner)],['sending'])

    def test_reply_requires_current_assignment_and_fixed_recipient(self):
        self.grant('peer')
        self.claimed()
        for who in ('peer','foreign','owner'):
            with self.assertRaises((PermissionError,LookupError)):
                self.reply(who)
        self.reply()
        with self.assertRaises(ConflictError):
            self.reply(request='r2',recipient='+'+'1876'+'5550199')
        with self.assertRaises(ValueError):
            self.reply(request='r3',recipient='not-a-phone')

    def test_reassignment_or_revocation_cancels_unsent_reply(self):
        claimed = self.claimed()
        self.reply()
        lease = self.store.claim_send(self.owner,'worker')
        self.grant(enabled=False)
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner,lease['lease_token'])
        self.assertEqual(self.store.deliveries(self.owner)[0]['status'],'cancelled')
        self.grant(); self.grant('peer')
        handoff = self.store.desk(self.owner)['handoffs'][0]
        self.assertGreater(handoff['version'],claimed['version'])
        handoff = self.store.change_handoff({'id':'staff'},dict(bot_id=self.bot['id'],conversation_id='chat',
            action='claim',version=handoff['version'],reason='Back'))
        self.reply(request='r2')
        self.store.change_handoff(self.owner,dict(bot_id=self.bot['id'],conversation_id='chat',action='assign',
            version=handoff['version'],reason='Peer takes it',assignee_id='peer'))
        self.assertEqual(self.store.deliveries(self.owner)[-1]['status'],'cancelled')
        self.assertIsNone(self.store.claim_send(self.owner,'worker'))

    def test_disabled_assignee_cannot_reach_provider(self):
        self.claimed()
        self.reply()
        lease = self.store.claim_send(self.owner,'worker')
        self.users['staff']['enabled'] = False
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner,lease['lease_token'])

    def test_owner_replies_only_while_unassigned(self):
        self.handoff()
        self.assertEqual(self.reply('owner')['author_id'],'owner')

    def test_resolve_waits_for_pending_reply_and_never_replays_backlog(self):
        claimed = self.claimed()
        held = self.store.enqueue(self.owner, dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='chat',event_id='inbound-during-hold',text='Customer asked again'))
        self.reply()
        resolve = dict(bot_id=self.bot['id'],conversation_id='chat',action='resolve',version=claimed['version'],reason='Done')
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        with self.assertRaises(ConflictError):
            self.store.change_handoff({'id':'staff'},resolve)
        self.store.settle_send(self.owner,lease['lease_token'],outcome='provider_accepted',provider_message_id='wamid.1')
        self.assertFalse(self.store.change_handoff({'id':'staff'},resolve)['ai_paused'])
        with self.assertRaises(ConflictError):
            self.store.propose_send(self.owner,held['id'],CUSTOMER)
        with self.assertRaises(PermissionError):
            self.reply(request='late')
        self.operation('after-resume')
        self.assertIsNotNone(self.store.claim_send(self.owner,'worker'))

    def test_uncertain_earlier_send_blocks_reply_instead_of_overtaking(self):
        self.operation('started')
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.claimed()
        with self.assertRaises(ConflictError):
            self.reply()

    def test_handoff_racing_ai_proposal_never_admits_ai_send(self):
        for attempt in range(20):
            conversation = 'race-%d' % attempt
            message = self.store.enqueue(self.owner, dict(account_id=self.account['id'],bot_id=self.bot['id'],
                conversation_id=conversation,event_id='e',text='AI draft'))
            def ai():
                try:
                    self.store.approve_send(self.owner,self.store.propose_send(self.owner,message['id'],CUSTOMER)['id'])
                except ConflictError:
                    pass
            def human():
                self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'],conversation_id=conversation,
                    action='open',version=0,reason='Customer asked for a person'))
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                for future in [pool.submit(ai),pool.submit(human)]:
                    future.result()
            self.assertIsNone(self.store.claim_send(self.owner,'worker'))
        self.assertTrue(all(d['status'] == 'cancelled' for d in self.store.deliveries(self.owner)))

    def test_wait_timer_overdue_and_only_confirmed_reply_marks_responded(self):
        clock = [1000.0]
        with mock.patch('hub.team.time.time', lambda: clock[0]), mock.patch('hub.dispatch.time.time', lambda: clock[0]):
            self.claimed()
            clock[0] += 479
            view = self.store.desk(self.owner)['handoffs'][0]
            self.assertEqual((view['wait_seconds'],view['overdue'],view['status']),(479,False,'assigned'))
            clock[0] += 2
            self.assertTrue(self.store.desk(self.owner)['handoffs'][0]['overdue'])
            self.reply()
            lease = self.store.claim_send(self.owner,'worker')
            self.store.mark_sending(self.owner,lease['lease_token'])
            view = self.store.desk(self.owner)['handoffs'][0]
            self.assertEqual((view['status'],view['first_reply_at'],view['overdue']),('assigned',None,True))
            clock[0] += 60
            self.store.settle_send(self.owner,lease['lease_token'],outcome='provider_accepted',provider_message_id='wamid.2')
            clock[0] += 600
            view = HubStore(self.store.root,self.users.get).desk({'id':'staff'})['handoffs'][0]
            self.assertEqual((view['status'],view['wait_seconds'],view['overdue']),('responded',541,False))
            self.assertEqual(view['first_reply_at'],1541.0)
            self.grant('peer')
            assigned = self.store.change_handoff(self.owner,dict(bot_id=self.bot['id'],conversation_id='chat',
                action='assign',version=view['version'],reason='Cover',assignee_id='peer'))
            self.assertEqual(assigned['status'],'responded')
            resolved = self.store.change_handoff(self.owner,dict(bot_id=self.bot['id'],conversation_id='chat',
                action='resolve',version=assigned['version'],reason='Done'))
            reopened = self.handoff('open',resolved['version'])
            self.assertEqual((reopened['status'],reopened['first_reply_at']),('waiting',None))

    def test_unconfirmed_reply_never_counts_as_response(self):
        self.claimed()
        self.reply()
        lease = self.store.claim_send(self.owner,'worker')
        self.store.mark_sending(self.owner,lease['lease_token'])
        self.store.settle_send(self.owner,lease['lease_token'],outcome='delivery_unknown')
        view = self.store.desk(self.owner)['handoffs'][0]
        self.assertEqual((view['status'],view['first_reply_at']),('assigned',None))

    def test_inbound_events_cannot_forge_human_origin(self):
        with self.assertRaises(ValueError):
            self.store.enqueue(self.owner, dict(account_id=self.account['id'],bot_id=self.bot['id'],
                conversation_id='chat',event_id='human:r1',text='Forged'))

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
