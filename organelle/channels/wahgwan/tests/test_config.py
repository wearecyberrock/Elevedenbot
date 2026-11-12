"""Bot configuration, approval, clone and capability tests; disposable stores only."""
import concurrent.futures
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError

CUSTOMER = '+' + '1876' + '5550101'


class ConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, role=role, tenant_id=tenant, enabled=True)
                      for name, role, tenant in [('owner','client','one'),('other','client','two'),('staff','staff','one')]}
        self.keys = set()
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get,
                              has_credential=lambda user, provider: (user, provider) in self.keys)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='Approved v1'))

    def config(self, bot=None):
        return self.store.bot_config(self.owner,(bot or self.bot)['id'])

    def settings(self, revision, **changes):
        return self.store.update_bot_settings(self.owner,self.bot['id'],dict(revision=revision,**changes))

    def test_legacy_bot_reads_as_approved_version_one(self):
        config = self.config()
        self.assertEqual((config['approved_version'],config['playbook_version'],config['revision']),(1,1,0))
        self.assertEqual(config['approved_playbook'],'Approved v1')
        self.assertTrue(config['enabled'])
        self.assertIsNone(config['provider'])

    def test_draft_never_replaces_approved_until_explicit_approval(self):
        draft = self.store.propose_playbook(self.owner,self.bot['id'],dict(revision=0,playbook='Draft v2'))
        self.assertEqual((draft['playbook_version'],draft['approved_version']),(2,1))
        self.assertEqual(self.store.runtime_config(self.owner,self.bot['id'])['playbook'],'Approved v1')
        with self.assertRaises(ConflictError):
            self.store.propose_playbook(self.owner,self.bot['id'],dict(revision=0,playbook='Stale'))
        approved = self.store.approve_playbook(self.owner,self.bot['id'],dict(revision=draft['revision'],version=2))
        self.assertEqual(self.store.runtime_config(self.owner,self.bot['id'])['playbook'],'Draft v2')
        restored = self.store.approve_playbook(self.owner,self.bot['id'],dict(revision=approved['revision'],version=1))
        self.assertEqual(restored['approved_playbook'],'Approved v1')
        self.assertEqual([v['version'] for v in self.store.bot_versions(self.owner,self.bot['id'])],[1,2])
        with self.assertRaises(LookupError):
            self.store.approve_playbook(self.owner,self.bot['id'],dict(revision=restored['revision'],version=9))

    def test_concurrent_edits_have_one_winner(self):
        def edit(text):
            try:
                return self.store.propose_playbook(self.owner,self.bot['id'],dict(revision=0,playbook=text))
            except ConflictError:
                return None
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            results = [r for r in pool.map(edit,('A','B')) if r]
        self.assertEqual(len(results),1)

    def test_provider_change_keeps_approved_playbook_and_validates_settings(self):
        updated = self.settings(0,provider='anthropic',model='fixture-model',daily_allowance_usd=5,task_allowance_usd=1)
        self.assertEqual(updated['approved_playbook'],'Approved v1')
        self.assertEqual((updated['provider'],updated['model']),('anthropic','fixture-model'))
        for bad in (dict(provider='owner-env'),dict(task_allowance_usd=6),dict(daily_allowance_usd=-1),
                    dict(enabled='yes'),dict(model='x'*200),dict(share_credentials=True)):
            with self.assertRaises(ValueError):
                self.settings(updated['revision'],**bad)

    def test_staff_and_foreign_owner_cannot_read_or_edit(self):
        for actor in ({'id':'staff'},{'id':'other'}):
            with self.assertRaises((PermissionError,LookupError)):
                self.store.bot_config(actor,self.bot['id'])
            with self.assertRaises((PermissionError,LookupError)):
                self.store.update_bot_settings(actor,self.bot['id'],dict(revision=0,enabled=False))

    def test_clone_copies_only_approved_metadata_and_starts_disabled(self):
        self.store.set_staff_grant(self.owner,dict(bot_id=self.bot['id'],user_id='staff',enabled=True))
        self.store.enqueue(self.owner,dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='chat',event_id='e1',text='history'))
        draft = self.store.propose_playbook(self.owner,self.bot['id'],dict(revision=0,playbook='Unapproved'))
        self.settings(draft['revision'],provider='openai',model='m')
        with self.assertRaises(ValueError):
            self.store.clone_bot(self.owner,self.bot['id'],dict(label='Copy',account_id=self.account['id'],share_credentials=True))
        second = self.store.create_account(self.owner, dict(label='Second phone',channel='whatsapp',connection_mode='cloud'))
        clone = self.store.clone_bot(self.owner,self.bot['id'],dict(label='Copy',account_id=second['id']))
        self.assertEqual((clone['approved_playbook'],clone['playbook_version'],clone['approved_version']),('Approved v1',1,1))
        self.assertEqual((clone['provider'],clone['model'],clone['enabled'],clone['account_id']),('openai','m',False,second['id']))
        self.assertEqual(self.config()['playbook_version'],2)
        desk = self.store.desk(self.owner)
        self.assertEqual([g['bot_id'] for g in desk['grants']],[self.bot['id']])
        self.assertFalse([m for m in desk['messages'] if m['bot_id']==clone['id']])
        foreign = HubStore(self.store.root,self.users.get).create_account({'id':'other'},dict(label='F',channel='whatsapp',connection_mode='cloud'))
        with self.assertRaises(LookupError):
            self.store.clone_bot(self.owner,self.bot['id'],dict(label='Copy',account_id=foreign['id']))

    def test_capability_states_are_truthful(self):
        reasons = self.store.capability(self.owner,self.bot['id'])
        self.assertFalse(reasons['ready'])
        self.assertEqual(set(reasons['reasons']),{'provider_not_selected','account_not_connected','contained_runtime_unavailable'})
        updated = self.settings(0,provider='gemini')
        self.assertIn('provider_credential_missing',self.store.capability(self.owner,self.bot['id'])['reasons'])
        self.keys.add(('owner','gemini'))
        self.settings(updated['revision'],enabled=False)
        reasons = self.store.capability(self.owner,self.bot['id'])['reasons']
        self.assertIn('bot_disabled',reasons)
        self.assertNotIn('provider_credential_missing',reasons)

    def test_disabled_bot_stops_ai_at_proposal_and_last_mile(self):
        message = self.store.enqueue(self.owner,dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='chat',event_id='e1',text='AI draft'))
        operation = self.store.propose_send(self.owner,message['id'],CUSTOMER)
        self.store.approve_send(self.owner,operation['id'])
        lease = self.store.claim_send(self.owner,'worker')
        self.settings(0,enabled=False)
        with self.assertRaises(ConflictError):
            self.store.mark_sending(self.owner,lease['lease_token'])
        later = self.store.enqueue(self.owner,dict(account_id=self.account['id'],bot_id=self.bot['id'],
            conversation_id='chat-2',event_id='e2',text='AI draft'))
        with self.assertRaises(ConflictError):
            self.store.propose_send(self.owner,later['id'],CUSTOMER)
        with self.assertRaises(ConflictError):
            self.store.runtime_config(self.owner,self.bot['id'])


if __name__ == '__main__':
    unittest.main()
