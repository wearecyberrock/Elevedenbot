import unittest,tempfile,os,sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
class StorageTests(unittest.TestCase):
 def test_vault_key_must_be_exactly_32_bytes_and_is_never_repaired(self):
  from storage import Store
  for size in (0,16,24,31,33):
   with self.subTest(size=size):
    root=Path(self.tmp.name)/('key-'+str(size));store=Store(root,'owner')
    store.key_path.write_bytes(b'x'*size)
    with self.assertRaises(RuntimeError):Store(root,'owner')
    self.assertEqual(store.key_path.read_bytes(),b'x'*size)
 def test_windows_path_without_fcntl_makes_the_owner_and_logs_in(self):
  # Assimilis Desktop on Windows: no fcntl, O_NOFOLLOW, O_DIRECTORY or POSIX owner/mode bits. The store locks a
  # lock file with msvcrt instead, and the owner password set in the first-run window must log in afterwards.
  import storage,types
  calls=[]
  fake=types.SimpleNamespace(LK_LOCK=1,LK_UNLCK=0,locking=lambda fd,mode,n:calls.append(mode))
  saved=(storage.fcntl,storage.WINDOWS,sys.modules.get('msvcrt'))
  storage.fcntl=None;storage.WINDOWS=True;sys.modules['msvcrt']=fake
  try:
   root=Path(self.tmp.name)/'windows'
   store=storage.Store(root,'SHAKIRCREATOR')
   store.set_creator_password(store.developer(),'correct horse battery')
   self.assertEqual(calls,[1,0])
   os.chmod(root,0o755);os.chmod(store.key_path,0o644)  # Windows reports loose mode bits: not an error there
   again=storage.Store(root,'SHAKIRCREATOR')
   self.assertEqual(len(again.key_path.read_bytes()),32)
   self.assertTrue(again.authenticate('SHAKIRCREATOR','correct horse battery'))
   self.assertFalse(again.authenticate('SHAKIRCREATOR','wrong horse battery'))
  finally:
   storage.fcntl,storage.WINDOWS=saved[0],saved[1]
   if saved[2] is None:sys.modules.pop('msvcrt',None)
   else:sys.modules['msvcrt']=saved[2]
 def test_concurrent_initialization_has_one_creator_and_one_vault(self):
  from storage import Store
  from concurrent.futures import ThreadPoolExecutor
  from threading import Barrier
  root=Path(self.tmp.name)/'concurrent';barrier=Barrier(12)
  def open_store(_):
   barrier.wait(timeout=10)
   store=Store(root,'owner');return store.developer()['id'],store.key_path.read_bytes()
  with ThreadPoolExecutor(max_workers=12) as pool:results=list(pool.map(open_store,range(12)))
  self.assertEqual(len(set(results)),1)
  store=Store(root,'owner')
  with store.db() as d:self.assertEqual(d.execute("SELECT count(*) FROM users WHERE role='developer'").fetchone()[0],1)
  with self.assertRaises(RuntimeError):Store(root,'different-owner')
 def test_startup_rejects_symlinks_and_unsafe_permissions(self):
  from storage import Store
  base=Path(self.tmp.name)
  for component in ('root','vault.key','accounts.sqlite'):
   with self.subTest(symlink=component):
    target=base/('target-'+component.replace('.','-'));Store(target,'owner')
    link=base/('link-'+component.replace('.','-'))
    if component=='root':link.symlink_to(target,target_is_directory=True)
    else:
     Store(link,'owner');(link/component).unlink();(link/component).symlink_to(target/component)
    with self.assertRaises(RuntimeError):Store(link,'owner')
  for component in ('root','vault.key','accounts.sqlite'):
   with self.subTest(permissions=component):
    root=base/('mode-'+component.replace('.','-'));Store(root,'owner')
    path=root if component=='root' else root/component
    path.chmod(0o755 if component=='root' else 0o644)
    with self.assertRaises(RuntimeError):Store(root,'owner')
 def test_missing_vault_key_with_credentials_fails_closed(self):
  from storage import Store
  a=self.account();self.s.save_credential(a,'openai','fake-disposable-key')
  self.s.key_path.unlink()
  with self.assertRaises(RuntimeError):Store(self.tmp.name,'shakir-owner')
  self.assertFalse(self.s.key_path.exists())
 def test_credentials_return_only_selected_provider_and_never_fallback(self):
  a=self.account();b=self.account('bob')
  self.s.save_credential(a,'openai','fake-openai-key-user-a')
  self.s.save_credential(a,'anthropic','fake-anthropic-key-user-a')
  self.s.save_credential(self.dev,'gemini','fake-gemini-key-creator')
  before=dict(os.environ)
  self.assertEqual(self.s.credential_env(a['id'],'openai'),{'OPENAI_API_KEY':'fake-openai-key-user-a'})
  self.assertEqual(dict(os.environ),before)
  with self.assertRaises(ValueError):self.s.credential_env(a['id'])
  with self.assertRaises(PermissionError):self.s.credential_env(a['id'],'gemini')
  with self.assertRaises(PermissionError):self.s.credential_env(b['id'],'openai')
  with self.assertRaises(ValueError):self.s.credential_env(a['id'],'unsupported')
  self.s.delete_credential(a,'openai')
  with self.assertRaises(PermissionError):self.s.credential_env(a['id'],'openai')
  self.s.set_enabled(self.dev,a['id'],False)
  with self.assertRaises(PermissionError):self.s.credential_env(a['id'],'anthropic')
 def test_developer_inspection_is_separate_targeted_and_audited(self):
  a=self.account();admin=self.account('manager','admin');c=self.s.create_context(a,True)
  self.s.save_note(a,'memory','one','private');self.s.save_note(a,'skills','one','quarantined',context_id=c['id'])
  self.assertEqual(self.s.notes(self.dev,'memory'),[])
  for actor in (a,admin,dict(admin,role='developer')):
   with self.assertRaises(PermissionError):self.s.inspect_notes(actor,a['id'],'memory',reason='support request')
  with self.assertRaises(ValueError):self.s.inspect_notes(self.dev,a['id'],'memory')
  self.assertEqual(self.s.inspect_notes(self.dev,a['id'],'memory',reason='support request')[0]['content'],'private')
  result=self.s.inspect_notes(self.dev,a['id'],'skills',context_id=c['id'],reason='support request')
  self.assertEqual(result[0]['content'],'quarantined')
  with self.s.db() as d:events=[dict(r) for r in d.execute("SELECT * FROM audit WHERE event='notes.inspect'")]
  self.assertEqual(len(events),2)
  self.assertTrue(all(r['actor']==self.dev['id'] and a['id'] in r['target'] for r in events))
  self.assertNotIn('quarantined',json.dumps(events))
 def test_export_notes_is_explicitly_scoped(self):
  a=self.account();b=self.account('bob');c=self.s.create_context(a,True)
  self.s.save_note(a,'memory','one','personal');self.s.save_note(b,'memory','two','other')
  self.s.save_note(a,'memory','three','isolated',context_id=c['id'])
  self.assertEqual(self.s.export_notes(a,'memory'),self.s.notes(a,'memory'))
  self.assertEqual(self.s.export_notes(a,'memory',context_id=c['id']),self.s.notes(a,'memory',context_id=c['id']))
  self.assertEqual(self.s.export_notes(self.dev,'memory'),[])
  with self.assertRaises(PermissionError):self.s.export_notes(b,'memory',context_id=c['id'])
 def test_search_notes_does_not_search_other_users_or_personal_from_context(self):
  a=self.account();b=self.account('bob');c=self.s.create_context(a,True)
  self.s.save_note(a,'memory','one','needle personal');self.s.save_note(b,'memory','two','needle other')
  self.s.save_note(a,'memory','three','needle session',context_id=c['id'])
  self.assertEqual([n['name'] for n in self.s.search_notes(a,'memory','needle')],['one'])
  self.assertEqual([n['name'] for n in self.s.search_notes(a,'memory','needle',context_id=c['id'])],['three'])
  self.assertEqual(self.s.search_notes(self.dev,'memory','needle'),[])
  with self.assertRaises(PermissionError):self.s.search_notes(b,'memory','needle',context_id=c['id'])
 def test_read_note_requires_own_scope(self):
  a=self.account();b=self.account('bob');c=self.s.create_context(a,True)
  self.s.save_note(a,'memory','one','private')
  self.s.save_note(a,'memory','one','session',context_id=c['id'])
  self.assertEqual(self.s.read_note(a,'memory','one')['content'],'private')
  self.assertEqual(self.s.read_note(a,'memory','one',context_id=c['id'])['content'],'session')
  for actor in (b,self.dev):
   with self.assertRaises(KeyError):self.s.read_note(actor,'memory','one')
   with self.assertRaises(PermissionError):self.s.read_note(actor,'memory','one',context_id=c['id'])
 def test_session_notes_are_separate_from_personal_and_other_contexts(self):
  a=self.account();b=self.account('bob');c=self.s.create_context(a,True);other=self.s.create_context(a,True)
  self.s.save_note(a,'memory','same','personal')
  self.s.save_note(a,'memory','same','isolated',context_id=c['id'])
  self.assertEqual(self.s.notes(a,'memory')[0]['content'],'personal')
  self.assertEqual(self.s.notes(a,'memory',context_id=c['id'])[0]['content'],'isolated')
  self.assertEqual(self.s.notes(a,'memory',context_id=other['id']),[])
  for actor in (b,self.dev):
   with self.assertRaises(PermissionError):self.s.notes(actor,'memory',context_id=c['id'])
   with self.assertRaises(PermissionError):self.s.save_note(actor,'memory','same','overwrite',context_id=c['id'])
 def test_authority_follows_canonical_developer_role_not_browser_claims(self):
  a=self.account(role='admin');forged=dict(a,role='developer')
  with self.assertRaises(PermissionError):self.s.users(forged)
  self.s.set_role(self.dev,a['id'],'developer')
  self.assertTrue(self.s.users(forged))
  with self.assertRaises(PermissionError):self.s.require_creator(forged)
  self.assertEqual(self.s.developer()['id'],self.dev['id'])
 def test_creator_binding_cannot_be_recreated_after_role_tampering(self):
  from storage import Store
  with self.s.db() as d:d.execute("UPDATE users SET role='admin' WHERE id=?",(self.dev['id'],))
  with self.assertRaises(RuntimeError):Store(self.tmp.name,'replacement-owner')
 def account(self,name='alice',role='client'):
  return self.s.create_user(self.dev,{'username':name,'role':role,'tenant_id':'shared','password':'Disposable-password-123'})
 def test_disable_then_reenable_invalidates_old_sessions(self):
  a=self.account();token=self.s.session(a['id']);c=self.s.create_context(a)
  self.s.set_enabled(self.dev,a['id'],False)
  with self.assertRaises(PermissionError):self.s.context(a,c['id'])
  self.s.set_enabled(self.dev,a['id'],True)
  self.assertTrue(self.s.user(a['id'])['enabled'])
  self.assertIsNone(self.s.resolve_session(token))
  self.assertEqual(self.s.context(a,c['id'])['id'],c['id'])
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
  from storage import Store
  self.s=Store(Path(self.tmp.name),'shakir-owner')
  self.dev=self.s.developer()
 def tearDown(self):self.tmp.cleanup()
 def test_roles_sessions_and_no_developer_promotion(self):
  a=self.s.create_user(self.dev,{'username':'client_a','display_name':'Alice','role':'client','password':'Example-strong-pass-123','tenant_id':'client-x'})
  b=self.s.create_user(self.dev,{'username':'staff_b','display_name':'Bob','role':'staff','password':'Example-strong-pass-456','tenant_id':'client-x'})
  self.assertEqual(self.s.authenticate('client_a','Example-strong-pass-123')['id'],a['id'])
  self.assertIsNone(self.s.authenticate('client_a','incorrect'))
  with self.assertRaises(PermissionError):self.s.create_user(a,{'username':'bad','role':'admin','password':'Example-strong-pass-123'})
  with self.assertRaises(ValueError):self.s.create_user(self.dev,{'username':'bad','role':'developer','password':'Example-strong-pass-123'})
  token=self.s.session(a['id']);self.assertEqual(self.s.resolve_session(token)['id'],a['id']);self.s.logout(token);self.assertIsNone(self.s.resolve_session(token))
 def test_vault_is_encrypted_scoped_and_revocable(self):
  a=self.s.create_user(self.dev,{'username':'client_a','role':'client','password':'Example-strong-pass-123','tenant_id':'a'})
  b=self.s.create_user(self.dev,{'username':'client_b','role':'client','password':'Example-strong-pass-456','tenant_id':'b'})
  self.s.save_credential(a,'anthropic','test-secret-alpha-not-a-real-key')
  self.assertEqual(self.s.credential_env(a['id'])['ANTHROPIC_API_KEY'],'test-secret-alpha-not-a-real-key')
  self.assertEqual(self.s.credential_env(b['id']),{})
  self.assertNotIn('test-secret-alpha',json.dumps(self.s.credentials(a)))
  self.assertNotIn(b'test-secret-alpha',self.s.db_path.read_bytes())
  self.s.delete_credential(a,'anthropic');self.assertEqual(self.s.credential_env(a['id']),{})
 def test_context_isolation_and_user_disable_revokes(self):
  a=self.s.create_user(self.dev,{'username':'client_a','role':'client','password':'Example-strong-pass-123','tenant_id':'a'})
  b=self.s.create_user(self.dev,{'username':'client_b','role':'client','password':'Example-strong-pass-456','tenant_id':'b'})
  c=self.s.create_context(a,True);self.assertTrue(self.s.context(a,c['id'])['isolated'])
  with self.assertRaises(PermissionError):self.s.context(b,c['id'])
  token=self.s.session(a['id']);self.s.set_enabled(self.dev,a['id'],False);self.assertIsNone(self.s.resolve_session(token))
  with self.assertRaises(PermissionError):self.s.set_enabled(a,b['id'],False)
 def test_private_skills_and_memory(self):
  a=self.s.create_user(self.dev,{'username':'client_a','role':'client','password':'Example-strong-pass-123','tenant_id':'a'})
  b=self.s.create_user(self.dev,{'username':'client_b','role':'client','password':'Example-strong-pass-456','tenant_id':'b'})
  self.s.save_note(a,'memory','same-name','private A');self.s.save_note(b,'memory','same-name','private B')
  self.assertEqual(self.s.notes(a,'memory')[0]['content'],'private A');self.assertEqual(self.s.notes(b,'memory')[0]['content'],'private B')
  with self.assertRaises(ValueError):self.s.save_note(a,'skills','../escape','bad')
  self.assertIn('quarantine',self.s.save_note(a,'skills','private-skill','instructions')['state'])

if __name__=='__main__':unittest.main()
