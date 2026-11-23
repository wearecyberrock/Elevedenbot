import contextlib
import io
import logging
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from keygen import main
from storage import Store

class Terminal(io.StringIO):
    def isatty(self):return True

class KeygenTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'));self.addCleanup(temp.cleanup)
        self.state=Path(temp.name)/'state'
        self.store=Store(self.state,'SHAKIRCREATOR')
        self.store.set_creator_password(self.store.developer(),'Disposable-cli-pass-123')

    def run_keygen(self,*args,out=None):
        out=out or Terminal();err=io.StringIO()
        with contextlib.redirect_stderr(err),contextlib.redirect_stdout(io.StringIO()) as stdout:
            try:code=main([*args,'--state',str(self.state)],out=out)
            except SystemExit as exit:code=exit.code
        return code,out.getvalue(),err.getvalue()+stdout.getvalue()

    def test_client_link_is_single_use_and_scoped_to_its_business(self):
        with self.assertNoLogs(level=logging.DEBUG):
            code,out,_=self.run_keygen('client','burmonte')
        self.assertEqual(code,0)
        token=re.fullmatch(r'https://elevedenbot\.tech/assimilis-login#invite=([A-Za-z0-9_-]+)  \(client burmonte, single use, expires .+ UTC\)\n',out).group(1)
        user=self.store.redeem_invite(token,'burmonte-owner','Disposable-user-pass-123')
        self.assertEqual((user['role'],user['tenant_id']),('client','burmonte'))
        with self.assertRaises(Exception):self.store.redeem_invite(token,'second-user','Disposable-user-pass-123')
        with self.store.db() as db:
            stored=[tuple(row) for row in db.execute('SELECT * FROM invites')]+[tuple(row) for row in db.execute('SELECT * FROM audit')]
        self.assertNotIn(token,repr(stored))

    def test_lifetime_defaults_to_24_hours_and_is_bounded(self):
        before=time.time();self.assertEqual(self.run_keygen('admin')[0],0)
        [invite]=self.store.list_invites(self.store.developer())
        self.assertAlmostEqual(invite['expires_at']-before,86400,delta=5)
        self.assertEqual(self.run_keygen('admin','--hours','2')[0],0)
        self.assertNotEqual(self.run_keygen('admin','--hours','169')[0],0)

    def test_business_rules_and_non_terminal_output_issue_nothing(self):
        for args in (('client',),('staff',),('admin','burmonte'),('owner','x')):
            with self.subTest(args=args):self.assertNotEqual(self.run_keygen(*args)[0],0)
        code,out,err=self.run_keygen('client','burmonte',out=io.StringIO())
        self.assertEqual((code,out),(1,''));self.assertIn('terminal',err)
        self.assertEqual(self.store.list_invites(self.store.developer()),[])

    def test_missing_state_fails_without_creating_it(self):
        missing=self.state.parent/'missing'
        out=Terminal()
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(main(['client','burmonte','--state',str(missing)],out=out),1)
        self.assertFalse(missing.exists());self.assertEqual(out.getvalue(),'')

if __name__=='__main__':unittest.main()
