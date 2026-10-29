"""Isolated CLI acceptance tests. Never seed a real owner workspace."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

CLI = Path(__file__).with_name('system_map.py')

class SeedTests(unittest.TestCase):
    def run_cli(self, *args):
        return subprocess.run([sys.executable, str(CLI), *map(str, args)], capture_output=True, text=True)

    def test_seed_pinned_graph_and_no_overwrite(self):
        with tempfile.TemporaryDirectory(prefix='system-map-', dir='/root/.hermes/cache/scratch') as tmp:
            workspace = Path(tmp)
            private = workspace / 'private.txt'; private.write_text('keep')
            result = self.run_cli('seed', '--workspace', workspace)
            self.assertEqual(result.returncode, 0, result.stderr)
            root = workspace / '.assimilis-system-map'
            graph = json.loads((root / 'graph.json').read_text())
            self.assertEqual(graph['provenance']['commit'], '1eccc16953cd236d5c41ca9d1af83e4304f1b795')
            self.assertEqual(len(graph['nodes']), 36)
            ids = {n['id'] for n in graph['nodes']}
            self.assertTrue(graph['edges'])
            for e in graph['edges']:
                self.assertIn(e['source'], ids); self.assertIn(e['target'], ids)
            for node in graph['nodes']:
                self.assertEqual(node['health'], 'unknown')
                self.assertTrue(node['path'].startswith('.assimilis-system-map/notes/'))
                data = (workspace / node['path']).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(), node['sha256'])
            self.assertFalse(any('school' in str(p.relative_to(root)) or '.obsidian' in str(p) for p in root.rglob('*')))
            (root / 'notes/system/ANANSI.md').write_text('owner edit')
            before = (root / 'graph.json').read_bytes()
            result = self.run_cli('seed', '--workspace', workspace)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual((root / 'notes/system/ANANSI.md').read_text(), 'owner edit')
            self.assertEqual((root / 'graph.json').read_bytes(), before)
            self.assertEqual(private.read_text(), 'keep')

    def test_actual_probe_is_explicit_and_preserves_notes(self):
        with tempfile.TemporaryDirectory(prefix='system-map-', dir='/root/.hermes/cache/scratch') as tmp:
            workspace = Path(tmp)
            self.assertNotEqual(self.run_cli('probe', '--workspace', workspace).returncode, 0)
            self.assertEqual(self.run_cli('seed', '--workspace', workspace).returncode, 0)
            root = workspace / '.assimilis-system-map'
            self.assertFalse((root / 'health.json').exists())
            before = {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
            result = self.run_cli('probe', '--workspace', workspace)
            self.assertEqual(result.returncode, 0, result.stderr)
            snapshot = json.loads((root / 'health.json').read_text())
            self.assertEqual(snapshot['producer'], 'assimilis-system-map')
            self.assertEqual(len(snapshot['services']), 5)
            self.assertTrue(snapshot['captured_at'])
            for record in snapshot['services'].values():
                self.assertIn(record['health'], ('unknown', 'degraded', 'failing'))
                self.assertTrue(record['unit'].endswith('.service'))
                if record.get('active_state') == 'active':
                    self.assertEqual(record['health'], 'unknown')
            self.assertEqual(before, {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in before})
            self.assertEqual(self.run_cli('probe', '--workspace', workspace).returncode, 0)
            (root / 'health.json').write_text('{"private": "do not overwrite"}')
            self.assertNotEqual(self.run_cli('probe', '--workspace', workspace).returncode, 0)
            self.assertEqual((root / 'health.json').read_text(), '{"private": "do not overwrite"}')

    def test_symlink_and_existing_directory_refusal(self):
        with tempfile.TemporaryDirectory(prefix='system-map-', dir='/root/.hermes/cache/scratch') as tmp:
            workspace = Path(tmp)
            private = workspace / 'private'; private.mkdir(); (private / 'secret').write_text('untouched')
            root = workspace / '.assimilis-system-map'; root.symlink_to(private, target_is_directory=True)
            self.assertNotEqual(self.run_cli('seed', '--workspace', workspace).returncode, 0)
            self.assertEqual(list(private.iterdir()), [private / 'secret'])
            root.unlink(); root.mkdir(); (root / 'private').write_text('untouched')
            self.assertNotEqual(self.run_cli('seed', '--workspace', workspace).returncode, 0)
            self.assertEqual((root / 'private').read_text(), 'untouched')

    def test_path_and_link_allowlist(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('system_map', CLI)
        assert spec is not None and spec.loader is not None
        module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
        for path in ('../../etc/passwd', 'school/private.md', '.obsidian/plugins/x.md', '/etc/passwd', 'system/a/b.md', 'system/../PLAN.md', 'system/a\\b.md'):
            with self.assertRaises(ValueError, msg=path): module.note_path(path)
        _, graph = module.graph_from_bundle()
        self.assertEqual({x['target'] for x in graph['unresolved_links']}, {'Computer Science', 'System Status'})

if __name__ == '__main__':
    unittest.main()
