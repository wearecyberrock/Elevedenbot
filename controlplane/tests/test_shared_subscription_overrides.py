"""Recipient-scoped request policy; no provider calls or production state."""
import concurrent.futures
from test_shared_ledger import SharedLedgerTests

class SubscriptionOverrideTests(SharedLedgerTests):
 def setup_subscriptions(self):
  self.setup_sharing()
  self.l.unlock('b','Fixture-share-password')
 def test_unlimited_is_recipient_scoped_and_metered(self):
  self.setup_subscriptions()
  self.assertTrue(callable(getattr(self.l,'set_subscription_limit',None)), 'Missing creator-authorized recipient override')
  self.l.set_subscription_limit('owner','a',None)
  self.assertIsNone(self.l.status('a')['subscription_daily_limit'])
  self.assertTrue(self.l.status('a')['subscription_unlimited'])
  self.assertEqual(self.l.status('b')['subscription_daily_limit'],20)
  with concurrent.futures.ThreadPoolExecutor(4) as ex:
   list(ex.map(lambda i:self.l.reserve_subscription('a','model-a','a-'+str(i)),range(24)))
  self.assertEqual(self.l.status('a')['subscription_requests_used'],24)
  for i in range(20):self.l.reserve_subscription('b','model-a','b-'+str(i))
  with self.assertRaises(PermissionError):self.l.reserve_subscription('b','model-a','blocked')
  self.l.set_subscription_limit('owner','a',20)
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','model-a','restored-cap')
 def test_override_is_creator_only_and_validated(self):
  self.setup_subscriptions()
  for actor in ('a','b','dev'):
   with self.assertRaises(PermissionError):self.l.set_subscription_limit(actor,'a',None)
  for value in (True,False,0,-1,1001,'unlimited',1.5):
   with self.assertRaises(ValueError):self.l.set_subscription_limit('owner','a',value)
  with self.assertRaises(PermissionError):self.l.set_subscription_limit('owner','missing',None)
 def test_unlimited_preserves_grant_allowlist_replay_and_api_caps(self):
  self.setup_subscriptions();self.l.set_subscription_limit('owner','a',None)
  self.l.reserve_subscription('a','model-a','once')
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','model-a','once')
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','not-allowed','foreign-model')
  self.l.reserve('a','model-a','api-cap',5_000_000)
  with self.assertRaises(PermissionError):self.l.reserve('a','model-a','api-over-cap',1)
  self.l.revoke('owner','a')
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','model-a','revoked')
 def test_unlimited_cannot_bypass_expiry_or_disabled_account(self):
  self.setup_subscriptions();self.l.set_subscription_limit('owner','a',None)
  now=self.l.clock();self.l.clock=lambda:now+28801
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','model-a','expired')
  self.l.clock=lambda:now
  with self.l.db() as d:d.execute('SELECT 1')
  import sqlite3
  with sqlite3.connect(self.accounts) as d:d.execute("UPDATE users SET enabled=0 WHERE id='a'")
  with self.assertRaises(PermissionError):self.l.reserve_subscription('a','model-a','disabled')
