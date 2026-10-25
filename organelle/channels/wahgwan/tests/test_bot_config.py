"""Scoped versioned bot metadata: no running prompts, provider calls or secrets."""
import os
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError


class BotConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']);self.addCleanup(self.tmp.cleanup)
        self.users={name:dict(id=name,role=role,enabled=True,tenant_id=tenant) for name,role,tenant in
                    [('owner','client','one'),('other','client','two'),('staff','staff','one')]}
        self.store=HubStore(Path(self.tmp.name)/'hub',self.users.get)
        self.actor={'id':'owner'}
        self.account=self.store.create_account(self.actor,dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot=self.store.create_bot(self.actor,dict(account_id=self.account['id'],label='Original',playbook='Approved original'))

    def test_edit_is_versioned_scoped_and_stale_edits_fail(self):
        updated=self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=1,label='Edited',playbook='Reviewed synthetic'))
        self.assertEqual(updated['version'],2)
        self.assertEqual(self.store.bots(self.actor)[0],updated)
        with self.assertRaises(ConflictError):
            self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=1,label='Stale',playbook='Stale'))
        history=self.store.bot_versions(self.actor,self.bot['id'])
        self.assertEqual([r['playbook'] for r in history],['Approved original','Reviewed synthetic'])
        for who in ('other','staff'):
            with self.assertRaises((LookupError,PermissionError)):
                self.store.edit_bot({'id':who},dict(bot_id=self.bot['id'],version=2,label='Bad',playbook='Bad'))
        with self.assertRaises(ValueError):
            self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=2,label='Bad',playbook='Bad',provider_key='forbidden'))

    def test_clone_has_clean_state_and_no_grants_or_credentials(self):
        self.store.set_staff_grant(self.actor,dict(bot_id=self.bot['id'],user_id='staff',enabled=True))
        self.store.change_handoff(self.actor,dict(bot_id=self.bot['id'],conversation_id='chat',action='open',version=0,reason='Help'))
        clone=self.store.clone_bot(self.actor,dict(bot_id=self.bot['id'],label='Copy'))
        self.assertNotEqual(clone['id'],self.bot['id'])
        self.assertNotEqual(clone['account_id'],self.account['id'])
        self.assertEqual(clone['playbook'],'Approved original')
        self.assertEqual(self.store.desk({'id':'staff'})['bots'][0]['id'],self.bot['id'])
        self.assertEqual(len(self.store.desk({'id':'staff'})['bots']),1)
        self.assertFalse(any(h['bot_id']==clone['id'] for h in self.store.desk(self.actor)['handoffs']))
        self.assertEqual(len(self.store.bot_versions(self.actor,clone['id'])),1)
        with self.assertRaises(ValueError):self.store.clone_bot(self.actor,dict(bot_id=self.bot['id'],label='Unsafe',shareCredentials=True))

    def test_unproposed_local_work_blocks_policy_edit(self):
        self.store.enqueue(self.actor,dict(account_id=self.account['id'],bot_id=self.bot['id'],conversation_id='chat',event_id='local',text='Old policy work'))
        with self.assertRaises(ConflictError):
            self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=1,label='Changed',playbook='Changed'))

    def test_pending_send_blocks_policy_edit(self):
        m=self.store.enqueue(self.actor,dict(account_id=self.account['id'],bot_id=self.bot['id'],conversation_id='chat',event_id='one',text='Draft'))
        op=self.store.propose_send(self.actor,m['id'],'+'+'1876'+'5550101')
        with self.assertRaises(ConflictError):
            self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=1,label='Changed',playbook='Changed'))
        self.store.cancel_send(self.actor,op['id'])
        self.assertEqual(self.store.edit_bot(self.actor,dict(bot_id=self.bot['id'],version=1,label='Changed',playbook='Changed'))['version'],2)

if __name__=='__main__':unittest.main()
