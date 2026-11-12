"""Verified numbers, chat flags and the command audit trail behind the engine."""
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError

NUMBER = '+' + '1876' + '5550101'


class EngineStateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, role=role, tenant_id=tenant, enabled=True)
                      for name, role, tenant in [('owner','client','alpha'),('other','client','beta'),('staff','staff','alpha')]}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.account = self.store.create_account({'id':'owner'}, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))

    def verify(self, who='owner', number=NUMBER):
        code = self.store.start_number_verification({'id':who}, number)
        return self.store.confirm_number({'id':who}, number, code)

    def test_a_number_maps_only_after_the_logged_in_user_confirms_the_code(self):
        self.assertIsNone(self.store.identity_for_number(NUMBER))
        code = self.store.start_number_verification({'id':'owner'}, NUMBER)
        self.assertRegex(code, r'^[0-9]{6}$')
        self.assertIsNone(self.store.identity_for_number(NUMBER), 'a pending challenge grants nothing')
        with self.assertRaises(PermissionError):
            self.store.confirm_number({'id':'other'}, NUMBER, code)
        wrong = '000000' if code != '000000' else '111111'
        with self.assertRaises(PermissionError):
            self.store.confirm_number({'id':'owner'}, NUMBER, wrong)
        self.store.confirm_number({'id':'owner'}, NUMBER, code)
        self.assertEqual(self.store.identity_for_number(NUMBER)['id'], 'owner')
        self.assertEqual(self.store.my_numbers({'id':'owner'}), [NUMBER])
        with self.assertRaises(ConflictError):
            self.store.start_number_verification({'id':'other'}, NUMBER)

    def test_attempts_expiry_and_format_are_bounded(self):
        code = self.store.start_number_verification({'id':'owner'}, NUMBER)
        for _ in range(5):
            with self.assertRaises(PermissionError):
                self.store.confirm_number({'id':'owner'}, NUMBER, '999999' if code != '999999' else '888888')
        with self.assertRaises(PermissionError):
            self.store.confirm_number({'id':'owner'}, NUMBER, code)
        later = self.store.start_number_verification({'id':'owner'}, NUMBER)
        with mock.patch('hub.engine_state.time.time', return_value=10**10):
            with self.assertRaises(PermissionError):
                self.store.confirm_number({'id':'owner'}, NUMBER, later)
        for bad in ('18765550101', '+1', 'Shakir', NUMBER + '\n'):
            with self.assertRaises(ValueError):
                self.store.start_number_verification({'id':'owner'}, bad)

    def test_identity_is_reresolved_and_revoked_with_the_account(self):
        self.verify()
        self.users['owner']['enabled'] = False
        self.assertIsNone(self.store.identity_for_number(NUMBER))
        self.users['owner']['enabled'] = True
        self.users['owner']['role'] = 'staff'
        self.assertEqual(self.store.identity_for_number(NUMBER)['role'], 'staff', 'role comes from the account now')
        self.store.remove_number({'id':'owner'}, NUMBER)
        self.assertIsNone(self.store.identity_for_number(NUMBER))

    def test_chat_flags_are_scoped_to_the_workspace(self):
        self.store.set_chat_flags({'id':'owner'}, self.account['id'], 'wa:'+NUMBER, quiet=True)
        self.assertEqual(self.store.chat_flags(self.account['id'], 'wa:'+NUMBER), {'quiet':True,'ignored':False})
        with self.assertRaises((PermissionError, LookupError)):
            self.store.set_chat_flags({'id':'other'}, self.account['id'], 'wa:'+NUMBER, ignored=True)
        self.store.set_chat_flags({'id':'owner'}, self.account['id'], 'wa:'+NUMBER, quiet=False, ignored=True)
        self.assertEqual(self.store.chat_flags(self.account['id'], 'wa:'+NUMBER), {'quiet':False,'ignored':True})

    def test_every_command_is_audited_without_message_bodies(self):
        self.verify()
        self.store.audit_command(self.account['id'], user_id='owner', address=NUMBER, command='pause', result='ok')
        self.store.audit_command(self.account['id'], user_id=None, address=NUMBER, command='system', result='denied')
        rows = self.store.command_audit({'id':'owner'})
        self.assertEqual([(r['command'],r['result']) for r in rows], [('pause','ok'),('system','denied')])
        self.assertEqual(rows[0]['address'], NUMBER)
        self.assertEqual(self.store.command_audit({'id':'other'}), [])
        with self.assertRaises(ValueError):
            self.store.audit_command(self.account['id'], user_id='owner', address=NUMBER, command='x'*65, result='ok')


if __name__ == '__main__':
    unittest.main()
