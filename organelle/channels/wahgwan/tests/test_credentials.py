"""Fixture-only ConnectorVault contract tests; no provider or live state access."""
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest

MODULE = Path(__file__).parents[1] / 'hub' / 'credentials.py'


class VaultTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'vault'
        self.users = {name: dict(id=name, role='client', tenant_id=tenant, enabled=True)
                      for name, tenant in [('alice', 'tenant-a'), ('bob', 'tenant-b')]}
        self.calls = []
        self.accounts = {('tenant-a', 'same'): dict(channel='whatsapp', connection_mode='cloud'),
                         ('tenant-b', 'same'): dict(channel='whatsapp', connection_mode='cloud')}
        spec = importlib.util.spec_from_file_location('fixture_credentials', MODULE)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.vault = self.reopen()
        self.actor = dict(id='alice', role='admin', tenant_id='tenant-b')
        self.config = dict(access_token='FIXTURE_ACCESS_SECRET', phone_number_id='123456',
                           graph_version='v23.0', app_secret='FIXTURE_APP_SECRET', verify_token='FIXTURE_VERIFY')

    def account(self, actor, account_id):
        self.calls.append((dict(actor), account_id))
        owner = actor['tenant_id'] if actor['role'] == 'client' else actor['id']
        try:
            return self.accounts[(owner, account_id)]
        except KeyError:
            raise LookupError('Account unavailable') from None

    def reopen(self):
        return self.module.ConnectorVault(self.root, self.users.get, self.account)

    def test_concurrent_oauth_redemption_has_exactly_one_winner(self):
        import concurrent.futures, threading
        self.gmail(); state = self.vault.begin_oauth(self.actor, 'mail')['state']
        barrier = threading.Barrier(8)
        def consume(_):
            barrier.wait(timeout=5)
            try:
                return self.vault.consume_oauth(self.actor, 'mail', state) == {'authorized': True}
            except PermissionError:
                return False
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            winners = list(pool.map(consume, range(8)))
        self.assertEqual(sum(winners), 1)

    def test_oauth_expiry_is_checked_after_database_lock_wait(self):
        import concurrent.futures, threading, types
        clock = [100.0]; self.module.time = types.SimpleNamespace(time=lambda: clock[0])
        self.gmail(); state = self.vault.begin_oauth(self.actor, 'mail', ttl_seconds=1)['state']
        first_read = threading.Event()
        def resolver(uid):
            snapshot = dict(self.users[uid]); first_read.set(); return snapshot
        self.vault.resolve_user = resolver
        blocker = sqlite3.connect(self.vault.path); blocker.execute('BEGIN IMMEDIATE')
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(self.vault.consume_oauth, self.actor, 'mail', state)
            try:
                self.assertTrue(first_read.wait(3)); clock[0] = 102.0
            finally:
                blocker.commit(); blocker.close()
            with self.assertRaises(PermissionError): future.result(timeout=5)

    def test_revocation_while_waiting_denies_credential_reads_and_writes(self):
        import concurrent.futures, threading
        self.vault.put(self.actor, 'same', self.config)
        for operation in ('read_for_transport', 'put', 'metadata'):
            with self.subTest(operation=operation):
                self.users['alice']['enabled'] = True
                first_read = threading.Event()
                def resolver(uid):
                    snapshot = dict(self.users[uid]); first_read.set(); return snapshot
                self.vault.resolve_user = resolver
                blocker = sqlite3.connect(self.vault.path); blocker.execute('BEGIN IMMEDIATE')
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    args = (self.actor, 'same', self.config) if operation == 'put' else (self.actor, 'same')
                    future = pool.submit(getattr(self.vault, operation), *args)
                    try:
                        self.assertTrue(first_read.wait(3)); self.users['alice']['enabled'] = False
                    finally:
                        blocker.commit(); blocker.close()
                    with self.assertRaises(PermissionError): future.result(timeout=5)
        self.users['alice']['enabled'] = True

    def test_tenant_change_during_lock_wait_cannot_redirect_lifecycle_operations(self):
        import concurrent.futures, threading
        self.gmail()
        self.accounts[('tenant-b', 'mail')] = dict(channel='gmail', connection_mode='oauth')
        for operation in ('delete', 'begin_oauth', 'consume_oauth_snapshot'):
            with self.subTest(operation=operation):
                self.users['alice']['tenant_id'] = 'tenant-a'
                state_a = self.vault.begin_oauth(self.actor, 'mail')['state']
                self.users['alice']['tenant_id'] = 'tenant-b'
                state_b = self.vault.begin_oauth(self.actor, 'mail')['state']
                self.users['alice']['tenant_id'] = 'tenant-a'
                first_read = threading.Event()
                def resolver(uid):
                    snapshot = dict(self.users[uid]); first_read.set(); return snapshot
                self.vault.resolve_user = resolver
                blocker = sqlite3.connect(self.vault.path); blocker.execute('BEGIN IMMEDIATE')
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    args = (self.actor, 'mail', state_b) if operation == 'consume_oauth_snapshot' else (self.actor, 'mail')
                    future = pool.submit(getattr(self.vault, operation), *args)
                    try:
                        self.assertTrue(first_read.wait(3))
                        self.users['alice']['tenant_id'] = 'tenant-b'
                    finally:
                        blocker.commit(); blocker.close()
                    with self.assertRaises(PermissionError): future.result(timeout=5)
                self.assertEqual(self.vault.consume_oauth(self.actor, 'mail', state_b), {'authorized': True})
                self.users['alice']['tenant_id'] = 'tenant-a'
                self.assertEqual(self.vault.consume_oauth(self.actor, 'mail', state_a), {'authorized': True})

    def test_revision_migration_restart_and_empty_disconnect_tombstones(self):
        config = self.gmail()
        self.vault.put(self.actor, 'mail', config)
        state = self.vault.begin_oauth(self.actor, 'mail')['state']
        before = self.vault.metadata(self.actor, 'mail')
        with sqlite3.connect(self.vault.path) as db:
            ciphertext = db.execute('SELECT ciphertext FROM credentials').fetchone()[0]
            # Recreate the exact pre-revision schema without changing encrypted data.
            db.execute('DROP TABLE configuration_revisions')
        reopened = self.reopen()
        snapshot = reopened.consume_oauth_snapshot(self.actor, 'mail', state)
        self.assertEqual(snapshot['revision'], 1)
        self.assertEqual(snapshot['config'], config)
        self.assertEqual(reopened.metadata(self.actor, 'mail'), before)
        with sqlite3.connect(reopened.path) as db:
            self.assertEqual(db.execute('SELECT ciphertext FROM credentials').fetchone()[0], ciphertext)
        reopened.delete(self.actor, 'mail')
        empty = self.reopen().snapshot(self.actor, 'mail')
        self.assertEqual(empty['revision'], 2)
        self.assertIsNone(empty['config'])
        self.reopen().delete(self.actor, 'mail')
        final = self.reopen()
        self.assertEqual(final.snapshot(self.actor, 'mail')['revision'], 3)
        import subprocess, sys
        script = '''import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('restart_vault', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
user = dict(id='alice', role='client', tenant_id='tenant-a', enabled=True)
account = dict(channel='gmail', connection_mode='oauth')
vault = module.ConnectorVault(Path(sys.argv[2]), lambda uid: user, lambda actor, aid: account)
snapshot = vault.snapshot(user, 'mail')
print(json.dumps(dict(revision=snapshot['revision'], configured=snapshot['config'] is not None)))
'''
        restarted = subprocess.run([sys.executable, '-c', script, str(MODULE), str(self.root)],
                                   capture_output=True, text=True, timeout=5, check=True)
        self.assertEqual(json.loads(restarted.stdout), {'revision': 3, 'configured': False})
        for stale in (snapshot, empty):
            with self.assertRaises(PermissionError):
                final.put_if_current(self.actor, 'mail', config, stale)
        self.assertFalse(final.metadata(self.actor, 'mail')['configured'])
        self.assertEqual(final.snapshot({'id': 'bob'}, 'same')['revision'], 0)

    def test_conditional_commit_requires_snapshot(self):
        with self.assertRaises(PermissionError):
            self.vault.put_if_current(self.actor, 'same', self.config, None)
        self.assertFalse(self.vault.metadata(self.actor, 'same')['configured'])

    def test_conditional_commit_rechecks_revision_and_authority_after_lock_wait(self):
        import concurrent.futures, threading
        for mutation in ('revision', 'disabled', 'tenant'):
            with self.subTest(mutation=mutation):
                self.users['alice'].update(enabled=True, tenant_id='tenant-a')
                self.vault.put(self.actor, 'same', self.config)
                snapshot = self.vault.snapshot(self.actor, 'same')
                first_read = threading.Event()
                def resolver(uid):
                    user = dict(self.users[uid]); first_read.set(); return user
                self.vault.resolve_user = resolver
                blocker = sqlite3.connect(self.vault.path); blocker.execute('BEGIN IMMEDIATE')
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                    future = pool.submit(self.vault.put_if_current, self.actor, 'same',
                                         dict(self.config, access_token='STALE_FIXTURE'), snapshot)
                    try:
                        self.assertTrue(first_read.wait(3))
                        if mutation == 'revision':
                            blocker.execute('UPDATE configuration_revisions SET revision=revision+1')
                        elif mutation == 'disabled':
                            self.users['alice']['enabled'] = False
                        else:
                            self.users['alice']['tenant_id'] = 'tenant-b'
                    finally:
                        blocker.commit(); blocker.close()
                    with self.assertRaises(PermissionError): future.result(timeout=5)
                self.users['alice'].update(enabled=True, tenant_id='tenant-a')
                self.assertEqual(self.vault.read_for_transport(self.actor, 'same'), self.config)

    def test_delete_removes_only_scoped_credentials_and_all_account_states(self):
        config = self.gmail()
        self.accounts[('tenant-b', 'mail')] = dict(channel='gmail', connection_mode='oauth')
        self.users['colleague'] = dict(id='colleague', role='client', tenant_id='tenant-a', enabled=True)
        self.vault.put(self.actor, 'mail', config)
        self.vault.put({'id': 'bob'}, 'mail', config)
        first = self.vault.begin_oauth(self.actor, 'mail')['state']
        second = self.vault.begin_oauth({'id': 'colleague'}, 'mail')['state']
        with self.assertRaises(LookupError):
            self.vault.delete(self.actor, 'foreign')
        self.vault.delete(self.actor, 'mail')
        self.assertFalse(self.reopen().metadata(self.actor, 'mail')['configured'])
        self.assertTrue(self.vault.metadata({'id': 'bob'}, 'mail')['configured'])
        with self.assertRaises(LookupError):
            self.vault.read_for_transport(self.actor, 'mail')
        for actor, state in [(self.actor, first), ({'id': 'colleague'}, second)]:
            with self.assertRaises(PermissionError):
                self.vault.consume_oauth(actor, 'mail', state)
        self.vault.delete(self.actor, 'mail')
        self.users['alice']['enabled'] = False
        for operation in [lambda: self.vault.delete(self.actor, 'mail'),
                          lambda: self.vault.begin_oauth(self.actor, 'mail')]:
            with self.assertRaises(PermissionError):
                operation()

    def test_oauth_consume_single_use_restart_and_binding(self):
        self.gmail()
        self.accounts[('tenant-b', 'mail')] = dict(channel='gmail', connection_mode='oauth')
        self.accounts[('tenant-a', 'othermail')] = dict(channel='gmail', connection_mode='oauth')
        self.users['colleague'] = dict(id='colleague', role='client', tenant_id='tenant-a', enabled=True)
        old = self.vault.begin_oauth(self.actor, 'mail')['state']
        state = self.vault.begin_oauth(self.actor, 'mail')['state']
        for actor, account, candidate in [({'id': 'bob'}, 'mail', state),
                                          ({'id': 'colleague'}, 'mail', state),
                                          (self.actor, 'othermail', state), (self.actor, 'mail', old),
                                          (self.actor, 'mail', 'wrong'), (self.actor, 'mail', True)]:
            with self.subTest(actor=actor, account=account), self.assertRaises(PermissionError):
                self.vault.consume_oauth(actor, account, candidate)
        self.users['alice']['enabled'] = False
        with self.assertRaises(PermissionError):
            self.vault.consume_oauth(self.actor, 'mail', state)
        self.users['alice']['enabled'] = True
        self.assertEqual(self.reopen().consume_oauth(self.actor, 'mail', state), {'authorized': True})
        with self.assertRaises(PermissionError):
            self.vault.consume_oauth(self.actor, 'mail', state)
        with self.assertRaises(ValueError):
            self.vault.consume_oauth(self.actor, 'same', state)

    def test_oauth_begin_hash_only_binding_invalidation_and_ttl(self):
        import hashlib
        self.gmail()
        first = self.vault.begin_oauth(self.actor, 'mail')
        second = self.vault.begin_oauth(self.actor, 'mail', ttl_seconds=900)
        self.assertNotEqual(first['state'], second['state'])
        self.assertEqual(len(second['state']), 43)
        self.assertEqual(set(second), {'state', 'expires_at'})
        with sqlite3.connect(self.vault.path) as db:
            rows = db.execute('SELECT scope,account,user_id,state_hash,expires FROM oauth_states').fetchall()
            dump = '\n'.join(db.iterdump())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][:3], (json.dumps(['business', 'tenant-a']), 'mail', 'alice'))
        self.assertEqual(rows[0][3], hashlib.sha256(second['state'].encode()).hexdigest())
        for state in [first['state'], second['state']]:
            self.assertNotIn(state, dump)
            self.assertNotIn(state.encode(), self.vault.path.read_bytes())
        for ttl in [True, False, 0, -1, 901, 1.0, '600', None]:
            with self.subTest(ttl=ttl), self.assertRaises(ValueError):
                self.vault.begin_oauth(self.actor, 'mail', ttl_seconds=ttl)
        with self.assertRaises(ValueError):
            self.vault.begin_oauth(self.actor, 'same')
        with self.assertRaises(LookupError):
            self.vault.begin_oauth(self.actor, 'missing')

    def test_private_modes_and_link_owner_guards(self):
        self.assertEqual(self.root.stat().st_mode & 0o777, 0o700)
        for path in [self.vault.path, self.vault.key_path]:
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        for path, mode in [(self.root, 0o755), (self.vault.path, 0o640),
                           (self.vault.key_path, 0o644)]:
            original = path.stat().st_mode & 0o777
            path.chmod(mode)
            with self.subTest(path=path.name), self.assertRaises(ValueError):
                self.reopen()
            path.chmod(original)
        for path in [self.vault.path, self.vault.key_path]:
            link = self.root / 'fixture-link'
            os.link(path, link)
            with self.subTest(hardlink=path.name), self.assertRaises(ValueError):
                self.reopen()
            link.unlink()
            moved = path.with_suffix('.fixture')
            path.rename(moved)
            path.symlink_to(moved)
            with self.subTest(symlink=path.name), self.assertRaises(ValueError):
                self.reopen()
            path.unlink()
            moved.rename(path)
        alias = Path(self.temp.name) / 'alias'
        alias.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(ValueError):
            self.module.ConnectorVault(alias, self.users.get, self.account)
        if os.geteuid() == 0:
            for path in [self.root, self.vault.path, self.vault.key_path]:
                os.chown(path, 997, -1)
                try:
                    with self.subTest(wrong_owner=path.name), self.assertRaises(ValueError):
                        self.reopen()
                finally:
                    os.chown(path, 0, -1)

    def test_missing_malformed_and_changed_key_fail_closed(self):
        self.vault.put(self.actor, 'same', self.config)
        key = self.vault.key_path.read_bytes()
        for replacement in [None, b'', b'x' * 31, b'x' * 32]:
            if replacement is None:
                self.vault.key_path.unlink()
            else:
                self.vault.key_path.write_bytes(replacement)
                self.vault.key_path.chmod(0o600)
            with self.subTest(replacement_size=None if replacement is None else len(replacement)):
                with self.assertRaises(ValueError):
                    self.vault.read_for_transport(self.actor, 'same')
                with self.assertRaises(ValueError):
                    self.reopen()
            self.vault.key_path.write_bytes(key)
            self.vault.key_path.chmod(0o600)
        self.assertEqual(self.reopen().read_for_transport(self.actor, 'same'), self.config)

    def test_ciphertext_aad_prevents_account_scope_and_channel_swaps(self):
        self.vault.put(self.actor, 'same', self.config)
        self.accounts[('tenant-a', 'other')] = dict(channel='whatsapp', connection_mode='cloud')
        self.vault.put(self.actor, 'other', dict(self.config, access_token='FIXTURE_OTHER'))
        with sqlite3.connect(self.vault.path) as db:
            blob = db.execute("SELECT ciphertext FROM credentials WHERE account='same'").fetchone()[0]
            db.execute("UPDATE credentials SET ciphertext=? WHERE account='other'", (blob,))
        with self.assertRaises(ValueError):
            self.vault.read_for_transport(self.actor, 'other')
        with sqlite3.connect(self.vault.path) as db:
            db.execute("UPDATE credentials SET scope=? WHERE account='same'", (json.dumps(['business', 'tenant-b']),))
        with self.assertRaises(ValueError):
            self.vault.read_for_transport({'id': 'bob'}, 'same')

    def gmail(self):
        self.accounts[('tenant-a', 'mail')] = dict(channel='gmail', connection_mode='oauth')
        return dict(access_token='FIXTURE_GMAIL_ACCESS', refresh_token='FIXTURE_REFRESH',
                    email='fixture@example.invalid', expires_at=1900000000)

    def test_strict_whatsapp_fields(self):
        invalid = [dict(self.config, tenant_id='tenant-a'), dict(self.config, owner_id='alice'),
                   dict(self.config, password='fixture'), dict(self.config, access_token=True),
                   dict(self.config, access_token='x' * 16385), dict(self.config, graph_version='latest'),
                   dict(self.config, graph_version=''), dict(self.config, phone_number_id='not-digits')]
        invalid += [{k: v for k, v in self.config.items() if k != field}
                    for field in ['access_token', 'phone_number_id', 'graph_version']]
        for config in invalid:
            with self.subTest(config_keys=list(config)), self.assertRaises(ValueError):
                self.vault.put(self.actor, 'same', config)
        self.assertFalse(self.vault.metadata(self.actor, 'same')['configured'])
        minimal = {k: self.config[k] for k in ['access_token', 'phone_number_id', 'graph_version']}
        self.vault.put(self.actor, 'same', minimal)
        self.assertEqual(self.vault.read_for_transport(self.actor, 'same'), minimal)

    def test_strict_gmail_types_and_limits(self):
        config = self.gmail()
        self.vault.put(self.actor, 'mail', config)
        self.assertEqual(self.vault.read_for_transport(self.actor, 'mail'), config)
        for field, bad in [('expires_at', True), ('expires_at', 1.5), ('expires_at', -1),
                           ('expires_at', 253402300800), ('email', 'invalid'), ('email', 'x' * 255),
                           ('refresh_token', ''), ('access_token', 12), ('access_token', 'x' * 16385)]:
            with self.subTest(field=field, bad_type=type(bad)), self.assertRaises(ValueError):
                self.vault.put(self.actor, 'mail', dict(config, **{field: bad}))
        for field in config:
            with self.subTest(missing=field), self.assertRaises(ValueError):
                self.vault.put(self.actor, 'mail', {k: v for k, v in config.items() if k != field})
        with self.assertRaises(ValueError):
            self.vault.put(self.actor, 'mail', dict(config, client_secret='fixture'))

    def test_unsupported_channel_mode_fails_closed(self):
        for channel, mode in [('whatsapp', 'qr'), ('gmail', 'native'), ('telegram', 'api')]:
            self.accounts[('tenant-a', 'same')] = dict(channel=channel, connection_mode=mode)
            for operation in [lambda: self.vault.put(self.actor, 'same', self.config),
                              lambda: self.vault.metadata(self.actor, 'same'),
                              lambda: self.vault.read_for_transport(self.actor, 'same')]:
                with self.subTest(channel=channel, mode=mode), self.assertRaises(ValueError):
                    operation()

    def test_authority_rechecked_for_every_operation(self):
        self.vault.put(self.actor, 'same', self.config)
        for bad in [None, {}, {'id': ''}, {'id': 'missing'}]:
            with self.subTest(actor=bad), self.assertRaises(PermissionError):
                self.vault.metadata(bad, 'same')
        for enabled, role in [(False, 'client'), (1, 'client'), ('true', 'client'), (True, 'staff')]:
            self.users['alice'].update(enabled=enabled, role=role)
            for operation in [lambda: self.vault.put(self.actor, 'same', self.config),
                              lambda: self.vault.metadata(self.actor, 'same'),
                              lambda: self.vault.read_for_transport(self.actor, 'same')]:
                with self.subTest(enabled=enabled, role=role), self.assertRaises(PermissionError):
                    operation()
        self.users['alice'].update(enabled=True, role='client')
        for method in [self.vault.metadata, self.vault.read_for_transport]:
            with self.assertRaises(LookupError):
                method(self.actor, 'foreign')
        del self.accounts[('tenant-a', 'same')]
        with self.assertRaises(LookupError):
            self.vault.read_for_transport(self.actor, 'same')

    def test_personal_scope_ignores_tenant_and_forged_roles(self):
        for name, role in [('dev', 'developer'), ('owner', 'admin')]:
            self.users[name] = dict(id=name, role=role, tenant_id='tenant-a', enabled=True)
            self.accounts[(name, 'same')] = dict(channel='whatsapp', connection_mode='cloud')
        self.vault.put({'id': 'dev', 'role': 'client'}, 'same', self.config)
        self.assertFalse(self.vault.metadata({'id': 'owner'}, 'same')['configured'])
        self.assertFalse(self.vault.metadata(self.actor, 'same')['configured'])
        with sqlite3.connect(self.vault.path) as db:
            self.assertEqual(json.loads(db.execute('SELECT scope FROM credentials').fetchone()[0]),
                             ['personal', 'dev'])

    def test_encrypted_restart_metadata_and_scoped_labels(self):
        result = self.vault.put(self.actor, 'same', self.config)
        self.assertEqual(set(result), {'configured', 'channel', 'validation', 'updated_at'})
        self.assertEqual(result['validation'], 'not_verified')
        self.assertTrue(result['configured'])
        self.assertEqual(self.reopen().read_for_transport(self.actor, 'same'), self.config)
        self.assertFalse(self.vault.metadata({'id': 'bob'}, 'same')['configured'])
        self.assertEqual(self.calls[0][0], self.users['alice'])
        for path in self.root.iterdir():
            if path.is_file():
                for secret in self.config.values():
                    self.assertNotIn(secret.encode(), path.read_bytes())
        with sqlite3.connect(self.vault.path) as db:
            dump = '\n'.join(db.iterdump())
        self.assertNotIn(self.config['access_token'], dump)


if __name__ == '__main__':
    unittest.main()
