"""Several labelled keys per provider, one in use; disposable stores only."""
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class CredentialKeyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        from storage import Store
        self.Store = Store
        self.store = Store(self.tmp.name, 'fixture-owner')
        owner = self.store.developer()
        self.a = self.store.create_user(owner, dict(username='alice', role='client', tenant_id='a', password='Fixture-password-123'))
        self.b = self.store.create_user(owner, dict(username='bob', role='client', tenant_id='b', password='Fixture-password-456'))

    def tearDown(self):
        self.tmp.cleanup()

    def active(self, user):
        return self.store.credential_env(user['id'], 'openai')['OPENAI_API_KEY']

    def test_first_key_is_used_and_later_keys_wait(self):
        first = self.store.add_credential_key(self.a, 'openai', 'sk-first-123456', 'Work')
        second = self.store.add_credential_key(self.a, 'openai', 'sk-second-123456', 'Personal')
        self.assertEqual(self.active(self.a), 'sk-first-123456')
        keys = self.store.credential_keys(self.a)
        self.assertEqual([(k['label'], k['active']) for k in keys], [('Work', True), ('Personal', False)])
        self.store.use_credential_key(self.a, 'openai', second)
        self.assertEqual(self.active(self.a), 'sk-second-123456')
        self.assertEqual(self.store.credentials(self.a)[0]['label'], 'Personal')
        self.assertNotIn(first, [k['slot'] for k in self.store.credential_keys(self.b)])

    def test_deleting_the_key_in_use_hands_over_or_clears(self):
        one = self.store.add_credential_key(self.a, 'openai', 'sk-one-1234567')
        two = self.store.add_credential_key(self.a, 'openai', 'sk-two-1234567', active=True)
        self.store.delete_credential_key(self.a, 'openai', two)
        self.assertEqual(self.active(self.a), 'sk-one-1234567')
        self.store.delete_credential_key(self.a, 'openai', one)
        self.assertEqual(self.store.credentials(self.a), [])
        with self.assertRaises(LookupError):
            self.store.delete_credential_key(self.a, 'openai', one)

    def test_keys_are_private_to_their_owner(self):
        slot = self.store.add_credential_key(self.a, 'openai', 'sk-alice-123456')
        with self.assertRaises(LookupError):
            self.store.use_credential_key(self.b, 'openai', slot)
        with self.assertRaises(LookupError):
            self.store.delete_credential_key(self.b, 'openai', slot)
        self.assertEqual(self.store.credential_keys(self.b), [])

    def test_limit_and_validation(self):
        for i in range(10):
            self.store.add_credential_key(self.a, 'anthropic', 'sk-ant-%08d' % i)
        with self.assertRaises(ValueError):
            self.store.add_credential_key(self.a, 'anthropic', 'sk-ant-overflow')
        with self.assertRaises(ValueError):
            self.store.add_credential_key(self.a, 'unknown', 'sk-whatever-123')
        with self.assertRaises(ValueError):
            self.store.add_credential_key(self.a, 'openai', 'short')

    def test_legacy_single_key_rows_are_migrated(self):
        # A vault written before credential_keys existed: one row per provider, no slot column.
        self.store.save_credential(self.a, 'gemini', 'gm-legacy-123456', 'Old')
        db = sqlite3.connect(self.store.db_path)
        db.execute('DELETE FROM credential_keys')
        db.execute('UPDATE credentials SET slot=NULL')
        db.commit(); db.close()
        store = self.Store(self.tmp.name, 'fixture-owner')
        keys = store.credential_keys(self.a)
        self.assertEqual([(k['provider'], k['label'], k['active']) for k in keys], [('gemini', 'Old', True)])
        self.assertEqual(store.credential_env(self.a['id'], 'gemini')['GEMINI_API_KEY'], 'gm-legacy-123456')


if __name__ == '__main__':
    unittest.main()
