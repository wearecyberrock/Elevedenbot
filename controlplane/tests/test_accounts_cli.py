import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

class AccountCliTests(unittest.TestCase):
    def test_masked_creator_setup_and_private_invitation_file(self):
        from accounts_cli import main
        from storage import Store
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            state=Path(temp)/'state';output=Path(temp)/'client-key.json';stdout=io.StringIO()
            with contextlib.redirect_stdout(stdout),patch('accounts_cli.getpass.getpass',side_effect=['Disposable-cli-pass-123','Disposable-cli-pass-123']):
                self.assertEqual(main(['--state',str(state),'init-creator']),0)
                self.assertEqual(main(['--state',str(state),'invite','--role','client','--business','business-a','--output',str(output)]),0)
            secret=json.loads(output.read_text())['token']
            self.assertEqual(output.stat().st_mode & 0o777,0o600)
            self.assertNotIn(secret,stdout.getvalue())
            self.assertNotIn('Disposable-cli-pass-123',stdout.getvalue())
            store=Store(state,'SHAKIRCREATOR')
            self.assertEqual(store.authenticate('SHAKIRCREATOR','Disposable-cli-pass-123')['role'],'developer')
            user=store.redeem_invite(secret,'customer','Disposable-user-pass-123')
            self.assertEqual(user['tenant_id'],'business-a')
            before=len(store.list_invites(store.developer()))
            with contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(main(['--state',str(state),'invite','--role','admin','--output',str(output)]),1)
            self.assertEqual(len(store.list_invites(store.developer())),before)
            self.assertEqual(json.loads(output.read_text())['token'],secret)

if __name__=='__main__':unittest.main()
