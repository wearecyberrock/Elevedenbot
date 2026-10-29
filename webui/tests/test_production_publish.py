import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'production.py'
class ProductionTests(unittest.TestCase):
    def test_publish_is_private_deduplicated_and_serves_workspace_relative_files(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            root = Path(temp)
            source = root / 'panel.png'
            source.write_bytes(b'fixture-image-bytes')
            cmd = [sys.executable, str(SCRIPT), 'publish', '--workspace', str(root), '--title', 'NO TRANSPORT', str(source)]
            first = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(first.returncode, 0, first.stderr)
            second = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(second.returncode, 0, second.stderr)
            index_path = root / '.assimilis-library/index.json'
            data = json.loads(index_path.read_text())
            self.assertEqual(len(data['items']), 1)
            item = data['items'][0]
            self.assertEqual(item['title'], 'NO TRANSPORT')
            self.assertEqual((root / item['path']).read_bytes(), source.read_bytes())
            self.assertEqual(item['mime'], 'image/png')
            self.assertEqual(index_path.stat().st_mode & 0o777, 0o600)
            self.assertEqual((root / item['path']).stat().st_mode & 0o777, 0o600)
    def test_outside_workspace_files_and_symlinks_are_refused(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            root = Path(temp); workspace = root / 'workspace'; workspace.mkdir()
            source = root / 'foreign.png'; source.write_bytes(b'private')
            link = workspace / 'escape.png'; link.symlink_to(source)
            for file in [source, link]:
                p = subprocess.run([sys.executable,str(SCRIPT),'publish','--workspace',str(workspace),str(file)],capture_output=True,text=True)
                self.assertNotEqual(p.returncode,0)
            self.assertFalse((workspace / '.assimilis-library/index.json').exists())
    def test_secret_and_executable_file_types_are_refused(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            root=Path(temp); source=root/'.env'; source.write_text('fixture only')
            p=subprocess.run([sys.executable,str(SCRIPT),'publish','--workspace',str(root),str(source)],capture_output=True,text=True)
            self.assertNotEqual(p.returncode,0)
if __name__ == '__main__': unittest.main()
