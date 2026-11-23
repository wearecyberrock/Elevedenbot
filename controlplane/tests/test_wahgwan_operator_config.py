"""Private operator app provisioning uses synthetic values and no network."""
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


class OperatorConfigTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.path=self.root/'operator.json'
        self.origin='https://fixture.example.test'
        self.config=dict(client_id='SYNTHETIC_CLIENT',client_secret='SYNTHETIC_PRIVATE',redirect_uri=self.origin+'/wahgwan-oauth-callback')

    def test_private_prompt_file_load_and_no_overwrite_or_secret_output(self):
        from wahgwan_operator_config import main,load_oauth_app
        output=io.StringIO()
        with patch('getpass.getpass',side_effect=[self.config['client_id'],self.config['client_secret']]),contextlib.redirect_stdout(output):
            self.assertEqual(main(['--output',str(self.path),'--origin',self.origin]),0)
        self.assertNotIn('SYNTHETIC',output.getvalue())
        self.assertEqual(self.path.stat().st_mode&0o777,0o600)
        self.assertEqual(load_oauth_app(self.path,self.origin),self.config)
        before=self.path.read_bytes()
        with self.assertRaises(ValueError):
            main(['--output',str(self.path),'--origin',self.origin])
        self.assertEqual(self.path.read_bytes(),before)

    def test_loader_refuses_links_permissions_unexpected_fields_and_wrong_callback(self):
        from wahgwan_operator_config import load_oauth_app
        self.path.write_text(json.dumps(self.config));self.path.chmod(0o600)
        link=self.root/'linked.json';link.symlink_to(self.path)
        with self.assertRaises(ValueError):load_oauth_app(link,self.origin)
        self.path.chmod(0o644)
        with self.assertRaises(ValueError):load_oauth_app(self.path,self.origin)
        self.path.chmod(0o600)
        for config in (dict(self.config,unexpected=True),dict(self.config,redirect_uri='https://evil.invalid/callback'),dict(self.config,redirect_uri=self.origin+'/callback'),dict(self.config,client_secret='')):
            self.path.write_text(json.dumps(config))
            with self.assertRaises(ValueError):load_oauth_app(self.path,self.origin)
        self.path.write_text('{invalid SYNTHETIC_PRIVATE')
        with self.assertRaises(ValueError) as caught:load_oauth_app(self.path,self.origin)
        self.assertNotIn('SYNTHETIC',str(caught.exception))


if __name__=='__main__':unittest.main()
