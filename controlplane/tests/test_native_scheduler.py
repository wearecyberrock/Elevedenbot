"""Tenant scheduler must preserve original OS containment and independent liveness."""
import importlib.util,json,tempfile,sqlite3,unittest
from pathlib import Path
from unittest.mock import patch

CANDIDATE=Path(__file__).resolve().parents[1] / 'native_workspace.py'
def load():
 s=importlib.util.spec_from_file_location('scheduler_candidate',CANDIDATE);assert s and s.loader
 m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

class SchedulerContracts(unittest.TestCase):
 def test_persistent_client_worker_keeps_sandbox(self):
  m=load()
  with tempfile.TemporaryDirectory() as d,patch.object(m.subprocess,'check_output',return_value='[]'):
   r=Path(d);(r/'etc').mkdir();wid=m.worker_id('fixture');cmd=m._command(wid,r);s=' '.join(cmd)
   self.assertIn('RuntimeMaxSec=infinity',s);self.assertIn('Restart=on-failure',s)
   for requirement in ['DynamicUser=yes','ProtectHome=yes','NoNewPrivileges=yes','IPAddressDeny=','SocketBindDeny=any','RootDirectory=','MemoryMax=900M']:self.assertIn(requirement,s)
   self.assertNotIn('/root/.hermes',next(x for x in cmd if x.startswith('--property=Environment=')))
 def test_gateway_entry_is_exact_own_worker(self):
  m=load();wid=m.worker_id('fixture');cmd=m.gateway_command(wid)
  self.assertEqual(cmd,[m.PYTHON,'-I','-B',m.MODULE,'_gateway',wid])
  with self.assertRaises(ValueError):m.gateway_command('../owner')
 def test_account_restore_authority_comes_from_canonical_database(self):
  m=load()
  with tempfile.TemporaryDirectory() as d:
   db=Path(d)/'accounts.sqlite'
   with sqlite3.connect(db) as c:
    c.execute('CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER)')
    c.executemany('INSERT INTO users VALUES(?,?,?)',[('client','client',1),('admin','admin',1),('staff','staff',1),('owner','developer',1),('disabled','client',0)])
   with patch.object(m,'ACCOUNTS',db):
    for uid in ('client','admin','staff','owner'):self.assertTrue(m.account_allowed(uid))
    for uid in ('disabled','unknown'):self.assertFalse(m.account_allowed(uid))
 def test_registry_is_root_owned_and_identity_bound(self):
  m=load()
  with tempfile.TemporaryDirectory() as d:
   with patch.object(m,'REGISTRY',Path(d)/'registry'):
    wid=m.worker_id('client');m.remember_principal('client');rows=m.registered_principals();self.assertEqual(rows,['client'])
    (m.REGISTRY/(wid+'.json')).write_text(json.dumps({'principal_id':'other'}))
    self.assertEqual(m.registered_principals(),[])

if __name__=='__main__':unittest.main()
