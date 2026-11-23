import unittest,sys,tempfile,pathlib,subprocess,json
CLI=str(pathlib.Path(__file__).resolve().parents[1]/'carmic.py') # beside this test: the repo or /opt/assimilis alike
class Boundaries(unittest.TestCase):
 def test_seed_and_reject_unsafe(self):
  with tempfile.TemporaryDirectory() as d:
   cmd=[sys.executable,CLI,'seed','--workspace',d,'--project','integration-proof']
   r=subprocess.run(cmd,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr)
   p=pathlib.Path(d)/'carmic-projects/integration-proof/scene.yaml';self.assertEqual(json.loads(p.read_text())['duration'],2)
   self.assertNotEqual(subprocess.run(cmd,capture_output=True).returncode,0)
   self.assertNotEqual(subprocess.run(cmd[:-1]+['../escape'],capture_output=True).returncode,0)
   (pathlib.Path(d)/'carmic-projects/evil').symlink_to('/etc',target_is_directory=True)
   self.assertNotEqual(subprocess.run(cmd[:-1]+['evil'],capture_output=True).returncode,0)
 def test_import_rejects_outside_and_checksum_tampering(self):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);cmd=[sys.executable,CLI,'seed','--workspace',d,'--project','proof'];self.assertEqual(subprocess.run(cmd,capture_output=True).returncode,0)
   library=root/'.assimilis-library';(library/'assets').mkdir(parents=True)
   imp=[sys.executable,CLI,'import-image','--workspace',d,'--project','proof','--library-id','approved']
   for path,sha in [('../../etc/passwd','x'),('.assimilis-library/assets/p.png','wrong')]:
    (library/'index.json').write_text(json.dumps({'items':[{'id':'approved','mime':'image/png','path':path,'sha256':sha}]}));(library/'assets/p.png').write_bytes(b'not matching')
    self.assertNotEqual(subprocess.run(imp,capture_output=True).returncode,0)
   (library/'assets/p.png').unlink();(library/'assets/p.png').symlink_to('/etc/passwd')
   self.assertNotEqual(subprocess.run(imp,capture_output=True).returncode,0)
if __name__=='__main__':unittest.main()
