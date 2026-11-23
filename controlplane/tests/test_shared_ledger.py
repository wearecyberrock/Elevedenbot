from contextlib import closing
import sys,unittest,tempfile,sqlite3,concurrent.futures
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from shared_ledger import Ledger
class SharedLedgerTests(unittest.TestCase):
 def setUp(self):
  self.t=tempfile.TemporaryDirectory();self.accounts=Path(self.t.name)/'accounts.db'
  with closing(sqlite3.connect(self.accounts)) as d, d:
   d.executescript("CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER); CREATE TABLE creator_binding(singleton INTEGER,user_id TEXT);")
   d.executemany('INSERT INTO users VALUES(?,?,1)',[('owner','developer'),('a','client'),('b','staff'),('dev','developer')]);d.execute("INSERT INTO creator_binding VALUES(1,'owner')")
  self.l=Ledger(Path(self.t.name)/'ledger.db',self.accounts)
 def tearDown(self):self.t.cleanup()
 def setup_sharing(self):self.l.configure('owner','Fixture-share-password',['model-a']);self.l.unlock('a','Fixture-share-password')
 def test_owner_only_setup_and_no_plaintext(self):
  with self.assertRaises(PermissionError):self.l.configure('dev','Fixture-share-password',['model-a'])
  self.setup_sharing();self.assertNotIn(b'Fixture-share-password',self.l.path.read_bytes())
 def test_full_catalog_sharing_remains_bounded(self):
  models=['model-'+str(i) for i in range(1000)]
  self.l.configure('owner','Fixture-share-password',models)
  self.assertEqual(self.l.status('owner')['models'],models)
  with self.assertRaises(ValueError):self.l.configure('owner','Fixture-share-password',models+['extra'])
 def test_unlock_and_rotation(self):
  self.setup_sharing();self.assertTrue(self.l.status('a')['granted']);self.assertFalse(self.l.status('b')['granted'])
  self.l.configure('owner','Fixture-new-password',['model-a']);self.assertFalse(self.l.status('a')['granted'])
 def test_limit_is_atomic(self):
  self.setup_sharing()
  def reserve(i):
   try:self.l.reserve('a','model-a',str(i),3_000_000);return True
   except PermissionError:return False
  with concurrent.futures.ThreadPoolExecutor(2) as ex:self.assertEqual(sum(ex.map(reserve,[1,2])),1)
 def test_settlement_replay_and_actor_binding(self):
  self.setup_sharing();self.l.reserve('a','model-a','req',2_000_000)
  self.l.settle('a','req',100_000);self.l.settle('a','req',100_000)
  self.assertEqual(self.l.status('a')['used_micros'],100_000)
  with self.assertRaises(PermissionError):self.l.reserve('b','model-a','req',2_000_000)
  with self.assertRaises(PermissionError):self.l.reserve('a','model-a','req',2_000_000)
 def test_disabled_and_revoked(self):
  self.setup_sharing();self.l.revoke('owner','a')
  with self.assertRaises(PermissionError):self.l.reserve('a','model-a','req',1)
  with closing(sqlite3.connect(self.accounts)) as d, d:d.execute("UPDATE users SET enabled=0 WHERE id='a'")
  with self.assertRaises(PermissionError):self.l.unlock('a','Fixture-share-password')
 def test_expiry_blocks_further_inference(self):
  self.setup_sharing();now=self.l.clock();self.l.clock=lambda:now+28801
  self.assertFalse(self.l.status('a')['granted'])
  with self.assertRaises(PermissionError):self.l.reserve('a','model-a','expired',1)
 def test_utc_rollover_keeps_charge_on_reservation_day(self):
  now=[86400*10+86395];self.l.clock=lambda:now[0];self.setup_sharing();self.l.reserve('a','model-a','before-midnight',3_000_000)
  now[0]+=10;self.assertEqual(self.l.status('a')['used_micros'],0)
  self.l.settle('a','before-midnight',100_000);self.assertEqual(self.l.status('a')['used_micros'],0)
 def test_bad_password_limit(self):
  self.setup_sharing()
  for _ in range(5):
   with self.assertRaises(PermissionError):self.l.unlock('b','incorrect-password')
  with self.assertRaises(PermissionError):self.l.unlock('b','Fixture-share-password')
if __name__=='__main__':unittest.main()
