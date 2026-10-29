import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]

class BackendTests(unittest.TestCase):
 def setUp(self):
  spec=importlib.util.spec_from_file_location('ui_backend',ROOT/'backend.py')
  assert spec and spec.loader
  self.backend=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.backend)
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.workspace=Path(self.tmp.name)/'workspace';self.workspace.mkdir()
  self.toolkit=self.backend.Toolkit(ROOT)
 def test_build_native_is_reusable_and_escaped(self):
  r=self.toolkit.operate(self.workspace,{'action':'build','engine':'native','name':'sample','title':'<img src=x onerror=alert(1)>'})
  self.assertTrue(r['ok']);p=self.workspace/r['html'];self.assertTrue(p.is_file())
  self.assertIn('&lt;img',p.read_text());self.assertNotIn('<img src=x',p.read_text())
  self.assertTrue(r['files']);self.assertIn('prefers-reduced-motion',p.read_text())
 def test_traversal_and_absolute_names_rejected(self):
  for name in ('../escape','/root/escape','safe/child','UPPER'):
   with self.assertRaises(ValueError):self.toolkit.operate(self.workspace,{'action':'build','name':name,'engine':'native'})
 def test_existing_project_refused(self):
  args={'action':'build','name':'same','engine':'native'};self.toolkit.operate(self.workspace,args)
  with self.assertRaises(FileExistsError):self.toolkit.operate(self.workspace,args)
 def test_symlink_workspace_output_refused(self):
  (self.workspace/'.assimilis-ui').symlink_to(self.workspace,target_is_directory=True)
  with self.assertRaises((OSError,ValueError)):self.toolkit.operate(self.workspace,{'action':'build','name':'escaped','engine':'native'})
 def test_no_model_supplied_code_paths_or_identity(self):
  for key in ('code','output_dir','workspace','user_id','command'):
   with self.assertRaises(ValueError):self.toolkit.operate(self.workspace,{'action':'build','name':'bad','engine':'native',key:'untrusted'})
 def test_unconfirmed_library_not_available(self):
  with self.assertRaises(ValueError):self.toolkit.operate(self.workspace,{'action':'build','name':'bad','engine':'bklit'})
 def test_unknown_action_denied(self):
  with self.assertRaises(ValueError):self.toolkit.operate(self.workspace,{'action':'execute'})
 def test_search_has_bounded_output(self):
  r=self.toolkit.operate(self.workspace,{'action':'search','query':'motion'})
  self.assertTrue(r['ok']);self.assertLess(len(json.dumps(r)),12000)

if __name__=='__main__':unittest.main()
