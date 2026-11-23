import importlib.util,json,os,tempfile,unittest
from pathlib import Path
P=Path(__file__).resolve().parents[1]/'tool_backend.py' # beside this test: the repo or /opt/assimilis alike
class BackendTests(unittest.TestCase):
 def setUp(self):
  scratch=os.environ.get('TMPDIR','/root/.hermes/cache/scratch');self.tmp=tempfile.TemporaryDirectory(dir=os.path.realpath(scratch) if os.path.isdir(scratch) else None);self.w=Path(self.tmp.name)
  spec=importlib.util.spec_from_file_location('carmic_backend',P);self.m=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.m)
 def tearDown(self):self.tmp.cleanup()
 def test_project_edit_version_conflict_and_locked_layer(self):
  a=self.m.operate(self.w,'create',{'project':'test'});self.assertTrue(a['ok']);r=self.m.operate(self.w,'read',{'project':'test'});s=r['scene'];s['layers'][0]['text']='Edited title'
  self.m.operate(self.w,'edit',{'project':'test','scene':s,'expected_sha256':r['sha256']})
  self.assertEqual(self.m.operate(self.w,'read',{'project':'test'})['scene']['layers'][0]['text'],'Edited title')
  with self.assertRaises(ValueError):self.m.operate(self.w,'edit',{'project':'test','scene':s,'expected_sha256':r['sha256']})
  r=self.m.operate(self.w,'read',{'project':'test'});s=r['scene'];s['layers'][0]['lock']=True
  self.m.operate(self.w,'edit',{'project':'test','scene':s,'expected_sha256':r['sha256']});r=self.m.operate(self.w,'read',{'project':'test'});s=r['scene'];s['layers'][0]['text']='Tamper'
  with self.assertRaises(ValueError):self.m.operate(self.w,'edit',{'project':'test','scene':s,'expected_sha256':r['sha256']})
 def test_paths_and_invalid_scene_fail_closed(self):
  for p in ['../secret','a/b','/etc','x%2fy']:
   with self.assertRaises(ValueError):self.m.operate(self.w,'create',{'project':p})
  self.m.operate(self.w,'create',{'project':'x'});r=self.m.operate(self.w,'read',{'project':'x'});s=r['scene'];s['layers'][0]['src']='https://evil.test/file.png'
  with self.assertRaises(ValueError):self.m.operate(self.w,'edit',{'project':'x','scene':s,'expected_sha256':r['sha256']})
  (self.w/'carmic-projects'/'link').symlink_to(self.w/'carmic-projects'/'x',target_is_directory=True)
  with self.assertRaises((ValueError,OSError)):self.m.operate(self.w,'read',{'project':'link'})
if __name__=='__main__':unittest.main()
