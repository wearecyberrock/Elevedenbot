"""Dispatch fixtures never connect a phone or send a provider request."""
import concurrent.futures,json,os,sys,tempfile,time,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from hub import HubStore,ConflictError

# Synthetic E.164 fixtures, composed to avoid display-redaction corrupting reviews.
PHONE = '+' + '1555' + '1234567'
ALTERNATE_PHONE = '+' + '1555' + '7654321'

class DispatchTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
  self.users={'a':{'id':'a','role':'client','tenant_id':'business-a','enabled':True},'b':{'id':'b','role':'client','tenant_id':'business-b','enabled':True}}
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]));self.actor=self.users['a'];self.other=self.users['b']
  self.account=self.hub.create_account(self.actor,dict(label='Fixture phone',channel='whatsapp',connection_mode='cloud'))
  self.bot=self.hub.create_bot(self.actor,dict(label='Fixture bot',account_id=self.account['id'],playbook='Approved fixture'))
 def tearDown(self):self.temp.cleanup()
 def message(self,event='one',conversation='thread',text='Fixture only'):
  return self.hub.enqueue(self.actor,dict(account_id=self.account['id'],bot_id=self.bot['id'],conversation_id=conversation,event_id=event,text=text))
 def test_proposal_is_explicit_immutable_idempotent_and_scoped(self):
  message=self.message();self.assertEqual(self.hub.deliveries(self.actor),[])
  operation=self.hub.propose_send(self.actor,message['id'],PHONE)
  self.assertEqual(operation['status'],'pending_approval');self.assertEqual(operation['text'],'Fixture only')
  self.assertEqual(self.hub.propose_send(self.actor,message['id'],PHONE)['id'],operation['id'])
  with self.assertRaises(ConflictError):self.hub.propose_send(self.actor,message['id'],ALTERNATE_PHONE)
  self.assertEqual(self.hub.deliveries(self.other),[])
  with self.assertRaises(LookupError):self.hub.approve_send(self.other,operation['id'])
  with self.assertRaises(ValueError):self.hub.propose_send(self.actor,self.message('two')['id'],'555 0100')
  self.assertEqual(self.hub.approve_send(self.actor,operation['id'])['status'],'approved')
  self.assertTrue(all('lease_token' not in row for row in self.hub.deliveries(self.actor)))

 def test_concurrent_claims_are_exclusive_and_conversation_fifo_is_preserved(self):
  first=self.hub.propose_send(self.actor,self.message('one')['id'],PHONE)
  second=self.hub.propose_send(self.actor,self.message('two')['id'],PHONE)
  self.assertIsNone(self.hub.claim_send(self.actor,'before-approval'))
  self.hub.approve_send(self.actor,first['id']);self.hub.approve_send(self.actor,second['id'])
  with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
   claims=list(pool.map(lambda n:self.hub.claim_send(self.actor,'worker-'+str(n)),range(8)))
  claimed=[r for r in claims if r is not None];self.assertEqual(len(claimed),1);lease=claimed[0]
  self.assertEqual(lease['id'],first['id']);self.assertEqual(lease['status'],'leased')
  with self.assertRaises(LookupError):self.hub.mark_sending(self.other,lease['lease_token'])
  self.assertEqual(self.hub.mark_sending(self.actor,lease['lease_token'])['status'],'sending')
  self.assertIsNone(self.hub.claim_send(self.actor,'blocked-next'))
  accepted=self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='fixture-provider-one')
  self.assertEqual(accepted['status'],'provider_accepted');self.assertNotIn('lease_token',accepted)
  self.assertEqual(self.hub.claim_send(self.actor,'next')['id'],second['id'])

 def test_pause_revocation_and_cancel_are_rechecked_before_send(self):
  operation=self.hub.propose_send(self.actor,self.message()['id'],PHONE);self.hub.approve_send(self.actor,operation['id'])
  self.hub.set_account_paused(self.actor,self.account['id'],True)
  self.assertIsNone(self.hub.claim_send(self.actor,'paused'))
  self.hub.set_account_paused(self.actor,self.account['id'],False);lease=self.hub.claim_send(self.actor,'worker')
  self.hub.set_account_paused(self.actor,self.account['id'],True)
  with self.assertRaises(ConflictError):self.hub.mark_sending(self.actor,lease['lease_token'])
  self.hub.set_account_paused(self.actor,self.account['id'],False);self.users['a']['enabled']=False
  with self.assertRaises(PermissionError):self.hub.mark_sending(self.actor,lease['lease_token'])
  self.users['a']['enabled']=True
  self.assertEqual(self.hub.cancel_send(self.actor,operation['id'])['status'],'cancelled')
  with self.assertRaises(ConflictError):self.hub.mark_sending(self.actor,lease['lease_token'])
  with self.assertRaises(ValueError):self.hub.set_account_paused(self.actor,self.account['id'],'false')
  with self.assertRaises(LookupError):self.hub.set_account_paused(self.other,self.account['id'],True)
  operation=self.hub.propose_send(self.actor,self.message('second')['id'],PHONE);self.hub.approve_send(self.actor,operation['id']);lease=self.hub.claim_send(self.actor,'next')
  self.hub.mark_sending(self.actor,lease['lease_token'])
  self.assertEqual(self.hub.cancel_send(self.actor,operation['id'])['status'],'delivery_unknown')
  self.assertIsNone(self.hub.claim_send(self.actor,'must-not-resend'))

 def test_restart_recovers_unstarted_lease_but_never_retries_uncertain_send(self):
  operation=self.hub.propose_send(self.actor,self.message()['id'],PHONE);self.hub.approve_send(self.actor,operation['id']);lease=self.hub.claim_send(self.actor,'worker')
  with self.hub._tx() as db:db.execute('UPDATE outbox SET lease_until=? WHERE id=?',(time.time()-1,operation['id']))
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]))
  self.assertEqual(self.hub.recover_expired(self.actor)[0]['status'],'approved')
  with self.assertRaises(LookupError):self.hub.mark_sending(self.actor,lease['lease_token'])
  retry=self.hub.claim_send(self.actor,'replacement');self.assertNotEqual(retry['lease_token'],lease['lease_token']);self.hub.mark_sending(self.actor,retry['lease_token'])
  with self.hub._tx() as db:db.execute('UPDATE outbox SET lease_until=? WHERE id=?',(time.time()-1,operation['id']))
  self.assertEqual(self.hub.recover_expired(self.actor)[0]['status'],'delivery_unknown')
  self.assertIsNone(self.hub.claim_send(self.actor,'must-not-replay'))
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]));self.assertEqual(self.hub.deliveries(self.actor)[0]['status'],'delivery_unknown')
  self.assertEqual(self.hub.settle_send(self.actor,retry['lease_token'],outcome='provider_accepted',provider_message_id='late-fixture-ack')['status'],'provider_accepted')

 def test_receipts_require_verified_matching_account_and_cannot_downgrade_delivery(self):
  operation=self.hub.propose_send(self.actor,self.message()['id'],PHONE);self.hub.approve_send(self.actor,operation['id']);lease=self.hub.claim_send(self.actor,'worker');self.hub.mark_sending(self.actor,lease['lease_token']);self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='fixture-receipt')
  with self.assertRaises(PermissionError):self.hub.record_receipt(self.actor,self.account['id'],'fixture-receipt','delivered')
  with self.assertRaises(LookupError):self.hub.record_receipt(self.other,self.account['id'],'fixture-receipt','delivered',verified=True)
  other_account=self.hub.create_account(self.actor,dict(label='Other fixture phone',channel='whatsapp',connection_mode='cloud'))
  with self.assertRaises(LookupError):self.hub.record_receipt(self.actor,other_account['id'],'fixture-receipt','delivered',verified=True)
  for status in ['sent','delivered','read','sent','failed']:
   row=self.hub.record_receipt(self.actor,self.account['id'],'fixture-receipt',status,verified=True)
  self.assertEqual(row['status'],'read')
  self.assertEqual(self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='fixture-receipt')['status'],'read')
  with self.assertRaises(ValueError):self.hub.record_receipt(self.actor,self.account['id'],'fixture-receipt','unrecognized',verified=True)

 def test_terminal_outbound_does_not_exhaust_pending_capacity(self):
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]),max_pending=1)
  operation=self.hub.propose_send(self.actor,self.message()['id'],PHONE);self.hub.approve_send(self.actor,operation['id']);lease=self.hub.claim_send(self.actor,'worker');self.hub.mark_sending(self.actor,lease['lease_token']);self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='fixture-capacity')
  self.assertEqual(self.hub.status(self.actor)['queue_count'],0)
  self.assertEqual(self.message('second')['status'],'queued_local')
  self.assertEqual(len(self.hub.messages(self.actor)),2)

 def test_configured_active_limits_bound_account_and_scope(self):
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]),max_active_per_scope=2,max_active_per_account=2)
  for n in range(3):
   op=self.hub.propose_send(self.actor,self.message(str(n),conversation='thread-'+str(n))['id'],PHONE);self.hub.approve_send(self.actor,op['id'])
  self.assertIsNotNone(self.hub.claim_send(self.actor,'one'));self.assertIsNotNone(self.hub.claim_send(self.actor,'two'))
  self.assertIsNone(self.hub.claim_send(self.actor,'three'))
  for invalid in (0,-1,True,1.5,65):
   with self.assertRaises(ValueError):HubStore(self.temp.name,lambda uid:dict(self.users[uid]),max_active_per_scope=invalid)

 def test_provider_identity_cannot_be_reused_for_another_operation(self):
  for n in range(2):
   op=self.hub.propose_send(self.actor,self.message(str(n))['id'],PHONE);self.hub.approve_send(self.actor,op['id']);lease=self.hub.claim_send(self.actor,'worker');assert lease is not None;self.hub.mark_sending(self.actor,lease['lease_token'])
   if n==0:self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='same-fixture-id')
   else:
    with self.assertRaises(ConflictError):self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='same-fixture-id')

 def test_legacy_metadata_migration_preserves_unproposed_local_queue(self):
  message=self.message()
  with self.hub._tx() as db:
   for table in ('outbox','dispatch_policy','dispatch_audit'):db.execute('DROP TABLE '+table)
  self.hub=HubStore(self.temp.name,lambda uid:dict(self.users[uid]))
  self.assertEqual(self.hub.messages(self.actor),[message]);self.assertEqual(self.hub.deliveries(self.actor),[])
  self.assertIsNone(self.hub.claim_send(self.actor,'no-autodrain'))

 def test_revocation_during_database_wait_is_rechecked_after_lock(self):
  import sqlite3,threading
  operation=self.hub.propose_send(self.actor,self.message()['id'],PHONE);self.hub.approve_send(self.actor,operation['id']);lease=self.hub.claim_send(self.actor,'worker');assert lease is not None
  first_read=threading.Event()
  def resolver(uid):
   snapshot=dict(self.users[uid]);first_read.set();return snapshot
  self.hub.resolve_user=resolver
  blocker=sqlite3.connect(self.hub.path);blocker.execute('BEGIN IMMEDIATE')
  with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
   future=pool.submit(self.hub.mark_sending,self.actor,lease['lease_token'])
   try:
    self.assertTrue(first_read.wait(3));self.users['a']['enabled']=False
   finally:blocker.commit();blocker.close()
   with self.assertRaises(PermissionError):future.result(timeout=5)
  self.users['a']['enabled']=True
  self.assertEqual(self.hub.deliveries(self.actor)[0]['status'],'leased')

 def test_uncertain_send_fences_later_messages_in_same_conversation(self):
  first=self.hub.propose_send(self.actor,self.message('first')['id'],PHONE);self.hub.approve_send(self.actor,first['id']);lease=self.hub.claim_send(self.actor,'first');assert lease is not None;self.hub.mark_sending(self.actor,lease['lease_token']);self.hub.settle_send(self.actor,lease['lease_token'],outcome='delivery_unknown')
  second=self.hub.propose_send(self.actor,self.message('second')['id'],PHONE);self.hub.approve_send(self.actor,second['id'])
  self.assertIsNone(self.hub.claim_send(self.actor,'must-not-overtake'))
  self.hub.settle_send(self.actor,lease['lease_token'],outcome='provider_accepted',provider_message_id='resolved-fixture-ack')
  next_lease=self.hub.claim_send(self.actor,'now-ordered');assert next_lease is not None;self.assertEqual(next_lease['id'],second['id'])

 def test_metadata_revocation_and_scope_change_during_database_wait_are_denied(self):
  import sqlite3,threading
  self.message('baseline')
  actions={
   'accounts':lambda:self.hub.accounts(self.actor),
   'bots':lambda:self.hub.bots(self.actor),
   'messages':lambda:self.hub.messages(self.actor),
   'status':lambda:self.hub.status(self.actor),
   'create_account':lambda:self.hub.create_account(self.actor,dict(label='Wait fixture',channel='gmail',connection_mode='oauth')),
   'create_bot':lambda:self.hub.create_bot(self.actor,dict(label='Wait bot',account_id=self.account['id'],playbook='Fixture')),
   'enqueue':lambda:self.message('after-wait'),
  }
  for mutation in ('disable','tenant'):
   for name,action in actions.items():
    with self.subTest(mutation=mutation,operation=name):
     self.users['a'].update(enabled=True,tenant_id='business-a');first_read=threading.Event()
     def resolver(uid):
      snapshot=dict(self.users[uid]);first_read.set();return snapshot
     self.hub.resolve_user=resolver
     blocker=sqlite3.connect(self.hub.path);blocker.execute('BEGIN IMMEDIATE')
     with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
      future=pool.submit(action)
      try:
       self.assertTrue(first_read.wait(3))
       if mutation=='disable':self.users['a']['enabled']=False
       else:self.users['a']['tenant_id']='business-b'
      finally:blocker.commit();blocker.close()
      with self.assertRaises(PermissionError):future.result(timeout=5)
  self.users['a'].update(enabled=True,tenant_id='business-a')

if __name__=='__main__':unittest.main()
