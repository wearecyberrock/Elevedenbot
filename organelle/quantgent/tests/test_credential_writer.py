import importlib.util
import os
from pathlib import Path
import stat
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1] / 'credential_writer.py'
spec = importlib.util.spec_from_file_location('credential_writer', SOURCE)
assert spec is not None and spec.loader is not None
writer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(writer)

class WriterTests(unittest.TestCase):
    def test_atomic_private_save_and_revision_without_secret_response(self):
        with tempfile.TemporaryDirectory(prefix='quant-writer-', dir=os.environ.get('TMPDIR')) as root:
            target = Path(root) / 'quantgent.env'
            result = writer.save_credentials(target, {'DERIV_PAT':'FIXTURE_PAT_NEVER_REAL','DERIV_APP_ID':'123','DERIV_ACCOUNT_ID':'demo-1'}, owner_uid=os.getuid())
            self.assertTrue(result['saved'])
            self.assertNotIn('FIXTURE_PAT', str(result))
            self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o600)
            self.assertEqual(target.stat().st_uid, os.getuid())
            self.assertIn('DERIV_REVISION='+result['revision'],target.read_text())
    def test_newline_and_extra_fields_are_rejected(self):
        for bad in [dict(DERIV_PAT='FIXTURE\nINJECT=1',DERIV_APP_ID='123',DERIV_ACCOUNT_ID='demo-1'),dict(DERIV_PAT='FIXTURE_PAT',DERIV_APP_ID='123',DERIV_ACCOUNT_ID='demo-1',path='/etc/passwd')]:
            with self.assertRaises(ValueError):writer.validate(bad)
    def test_symlink_is_not_overwritten(self):
        with tempfile.TemporaryDirectory(prefix='quant-writer-', dir=os.environ.get('TMPDIR')) as root:
            original=Path(root)/'original';original.write_text('preserve')
            target=Path(root)/'quantgent.env';target.symlink_to(original)
            with self.assertRaises(ValueError):writer.save_credentials(target,dict(DERIV_PAT='FIXTURE_PAT',DERIV_APP_ID='123',DERIV_ACCOUNT_ID='demo-1'),owner_uid=os.getuid())
            self.assertEqual(original.read_text(),'preserve')
    def test_socket_handler_persists_only_for_expected_peer(self):
        import socket
        import threading
        import json
        from unittest.mock import patch
        with tempfile.TemporaryDirectory(prefix='quant-writer-', dir=os.environ.get('TMPDIR')) as root:
            target=Path(root)/'quantgent.env'
            original_save=writer.save_credentials
            for expected, accepted in [(os.getuid()+1,False),(os.getuid(),True)]:
                server, client=socket.socketpair()
                def serve():
                    with server:
                        writer.handle(server,expected)
                with patch.object(writer,'TARGET',target), patch.object(writer,'save_credentials',lambda path,values:original_save(path,values,owner_uid=os.getuid())):
                    thread=threading.Thread(target=serve);thread.start()
                    with client:
                        if accepted:client.sendall(json.dumps(dict(DERIV_PAT='FIXTURE_PAT_NEVER_REAL',DERIV_APP_ID='123',DERIV_ACCOUNT_ID='demo-1')).encode()+b'\n')
                        result=json.loads(client.recv(8192).decode())
                    thread.join(5)
                self.assertFalse(thread.is_alive())
                self.assertEqual(result.get('saved',False),accepted)
                self.assertNotIn('FIXTURE_PAT',str(result))
                if accepted:self.assertEqual(stat.S_IMODE(target.stat().st_mode),0o600)
                else:self.assertFalse(target.exists())
    def test_explicit_environment_is_saved_and_invalid_environment_is_rejected(self):
        values=dict(DERIV_PAT='FIXTURE_PAT_NEVER_REAL',DERIV_APP_ID='123',DERIV_ACCOUNT_ID='real-fixture',DERIV_ACCOUNT_TYPE='real')
        with tempfile.TemporaryDirectory(prefix='quant-writer-', dir=os.environ.get('TMPDIR')) as root:
            target=Path(root)/'fixture.env'
            writer.save_credentials(target,values,owner_uid=os.getuid())
            self.assertIn('DERIV_ACCOUNT_TYPE=real\n',target.read_text())
        values['DERIV_ACCOUNT_TYPE']='real\nINJECT=1'
        with self.assertRaises(ValueError):writer.validate(values)
    def test_peer_identity_is_checked(self):
        self.assertTrue(writer.authorized_peer(123,123))
        self.assertFalse(writer.authorized_peer(456,123))

if __name__=='__main__':unittest.main()
