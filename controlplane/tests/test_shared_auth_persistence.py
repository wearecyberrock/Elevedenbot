"""Offline native credential persistence through a root-only fixed-target adapter."""
import importlib.util
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

class PersistenceTests(unittest.TestCase):
    def test_fixed_target_rpc_roundtrip_and_error_propagation(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            target = root / 'auth.json'
            writes = []
            def save(store):
                writes.append(store)
                target.write_text(json.dumps(store))
                return target
            server = adapter.make_server(root / 'auth.sock', save, expected_uid=os.getuid())
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                result = adapter.persist({'providers': {'fixture': {'access_token': 'synthetic-only'}}}, root / 'auth.sock')
                self.assertTrue(result)
                self.assertEqual(json.loads(target.read_text())['providers']['fixture']['access_token'], 'synthetic-only')
                with self.assertRaises(ValueError):
                    adapter.persist([], root / 'auth.sock')
                self.assertEqual(len(writes), 1)
                self.assertEqual((root / 'auth.sock').stat().st_mode & 0o777, 0o600)
            finally:
                server.shutdown(); server.server_close(); thread.join()

    def test_hook_preserves_canonical_path_and_rejects_foreign_target(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / 'auth.json'
            calls = []
            from types import SimpleNamespace
            native = SimpleNamespace(_auth_file_path=lambda: target, _save_auth_store=lambda *a, **k: self.fail('local write'))
            with patch.object(adapter, 'persist', side_effect=lambda store, endpoint: calls.append(store) or True):
                adapter.install(native, Path(td) / 'auth.sock')
                self.assertEqual(native._save_auth_store({'providers': {}}), target)
                with self.assertRaises(PermissionError):
                    native._save_auth_store({'providers': {}}, target_path=Path(td) / 'other.json')
                self.assertEqual(len(calls), 1)

    def test_atomic_file_replace_permissions_and_failed_save(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            target=Path(td)/'auth.json'
            target.write_text('{"providers":{}}')
            adapter.atomic_save({'providers':{'fixture':{}}},target)
            self.assertEqual(target.stat().st_mode & 0o777,0o600)
            self.assertEqual(json.loads(target.read_text()),{'providers':{'fixture':{}}})
            self.assertEqual([p.name for p in Path(td).iterdir()],['auth.json'])
            target.unlink();target.symlink_to(Path(td)/'other.json')
            with self.assertRaises(PermissionError):adapter.atomic_save({'providers':{}},target)
            self.assertFalse((Path(td)/'other.json').exists())

    def test_unavailable_writer_fails_closed(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            endpoint=Path(td)/'auth.sock'
            def fail(store):raise OSError('synthetic write failure')
            server=adapter.make_server(endpoint,fail,expected_uid=os.getuid())
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                with self.assertRaises(RuntimeError):adapter.persist({'providers':{}},endpoint)
            finally:server.shutdown();server.server_close();thread.join()

    def test_unknown_rpc_fields_cannot_select_a_target(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            calls=[];endpoint=Path(td)/'auth.sock'
            server=adapter.make_server(endpoint,lambda store:calls.append(store),expected_uid=os.getuid())
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as stream:
                    stream.settimeout(2);stream.connect(str(endpoint));adapter._send(stream,{'store':{'providers':{}},'path':'/foreign/file'})
                    self.assertEqual(adapter._receive(stream),{'saved':False})
                self.assertEqual(calls,[])
            finally:server.shutdown();server.server_close();thread.join()

    def test_foreign_peer_rejected_without_write(self):
        import shared_auth_persistence as adapter
        with tempfile.TemporaryDirectory() as td:
            calls=[]; endpoint=Path(td)/'auth.sock'
            server=adapter.make_server(endpoint,lambda store:calls.append(store),expected_uid=os.getuid()+1)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                with self.assertRaises((OSError,RuntimeError)):
                    adapter.persist({'providers':{}},endpoint)
                self.assertEqual(calls,[])
            finally:
                server.shutdown();server.server_close();thread.join()

if __name__ == '__main__':
    unittest.main()
