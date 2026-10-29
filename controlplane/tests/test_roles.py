import sys,unittest,tempfile,importlib.util
from pathlib import Path
sys.path.insert(0,'/opt/assimilis/controlplane')
spec=importlib.util.spec_from_file_location('candidate',Path(__file__).resolve().parents[1] / 'storage.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Roles(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.s=m.Store(self.tmp.name,'fixture-owner');self.owner=self.s.developer()
  self.staff=self.s.create_user(self.owner,dict(username='fixture-dev',role='staff',tenant_id='fixture',password='Fixture-password-123'))
 def tearDown(self):self.tmp.cleanup()
 def test_promoted_developer_has_authority_and_survives_reload(self):
  self.s.set_role(self.owner,self.staff['id'],'developer')
  self.assertEqual(self.s.require_developer(self.staff)['role'],'developer')
  self.assertIsNotNone(self.s.authenticate('fixture-dev','Fixture-password-123'))
  again=m.Store(self.tmp.name,'fixture-owner');self.assertEqual(again.developer()['id'],self.owner['id'])
  with self.assertRaises(PermissionError):again.require_creator(self.staff)
 def test_only_creator_can_promote_and_creator_is_immutable(self):
  with self.assertRaises(PermissionError):self.s.set_role(self.staff,self.staff['id'],'developer')
  with self.assertRaises(PermissionError):self.s.set_role(self.owner,self.owner['id'],'admin')
  with self.assertRaises(PermissionError):self.s.set_enabled(self.owner,self.owner['id'],False)
 def test_revocation_and_role_claims(self):
  self.s.set_role(self.owner,self.staff['id'],'developer');token=self.s.session(self.staff['id'])
  self.s.set_enabled(self.owner,self.staff['id'],False);self.assertIsNone(self.s.resolve_session(token))
  with self.assertRaises(PermissionError):self.s.require_developer(dict(id=self.staff['id'],role='developer'))
if __name__=='__main__':unittest.main()
