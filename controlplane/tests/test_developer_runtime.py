from contextlib import closing
import unittest,importlib.util,sqlite3,tempfile
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('native',Path(__file__).resolve().parents[1] / 'native_workspace.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class DeveloperRuntime(unittest.TestCase):
 def test_developer_root_runtime_has_own_state(self):
  wid=m.worker_id('dev-fixture');cmd=m.developer_command(wid);s=' '.join(cmd)
  self.assertIn('User=root',s);self.assertIn('HERMES_HOME=/state/hermes',s);self.assertIn(str(m.state_path(wid))+':/state',s)
  self.assertNotIn('HERMES_HOME=/root/.hermes',s);self.assertNotIn('RootDirectory=',s)
 def test_only_enabled_canonical_developer_enters_privileged_runtime(self):
  with tempfile.TemporaryDirectory() as td:
   db=Path(td)/'a.db'
   with closing(sqlite3.connect(db)) as d, d:
    d.execute('CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER)');d.executemany('INSERT INTO users VALUES(?,?,?)',[('dev','developer',1),('admin','admin',1),('disabled','developer',0)])
   with patch.object(m,'ACCOUNTS',db):
    self.assertTrue(m.canonical_developer('dev'));self.assertFalse(m.canonical_developer('admin'));self.assertFalse(m.canonical_developer('disabled'));self.assertFalse(m.canonical_developer('missing'))
if __name__=='__main__':unittest.main()
