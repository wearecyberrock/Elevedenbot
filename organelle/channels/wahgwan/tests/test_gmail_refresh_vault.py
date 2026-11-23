"""OFFLINE refresh commits against real temporary canonical Store/Hub/Vault."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / 'controlplane'))
sys.path.insert(0, str(ROOT / 'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault

OLD = dict(access_token='OFFLINE_VAULT_OLD', refresh_token='OFFLINE_VAULT_REFRESH',
           email='fixture@example.invalid', expires_at=1)


class RefreshVaultTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root / 'store', 'offline-fixture-owner')
        self.owner = self.store.create_user(self.store.developer(), dict(username='alice',
            role='client', tenant_id='alice', password='Offline-fixture-password'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.owner,
            dict(label='Offline mailbox', channel='gmail', connection_mode='oauth'))
        self.aid = self.account['id']
        def account(actor, aid):
            for item in self.hub.accounts(actor):
                if item['id'] == aid:
                    return item
            raise LookupError('Account unavailable')
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.vault.put(self.owner, self.aid, OLD)

    def test_refresh_cas_rechecks_canonical_authority_after_lock_wait(self):
        for mutation in ('disabled', 'tenant', 'revision'):
            with self.subTest(mutation=mutation):
                snapshot = self.vault.snapshot(self.owner, self.aid)
                updated = dict(OLD, access_token='OFFLINE_NEW', expires_at=int(time.time()) + 600)
                first = threading.Event()
                resolve = self.store.user
                def resolver(uid):
                    user = resolve(uid)
                    first.set()
                    return user
                self.vault.resolve_user = resolver
                blocker = sqlite3.connect(self.vault.path)
                blocker.execute('BEGIN IMMEDIATE')
                with ThreadPoolExecutor(max_workers=1) as pool:
                    future = pool.submit(self.vault.refresh_if_current,
                                         self.owner, self.aid, updated, snapshot)
                    try:
                        self.assertTrue(first.wait(3))
                        if mutation == 'disabled':
                            self.store.set_enabled(self.store.developer(), self.owner['id'], False)
                        elif mutation == 'tenant':
                            with self.store.db() as db:
                                db.execute('UPDATE users SET tenant_id=? WHERE id=?',
                                           ('offline-other-tenant', self.owner['id']))
                        else:
                            blocker.execute('UPDATE configuration_revisions SET revision=revision+1')
                    finally:
                        blocker.commit()
                        blocker.close()
                    with self.assertRaises((PermissionError, LookupError)):
                        future.result(timeout=5)
                with self.store.db() as db:
                    db.execute('UPDATE users SET tenant_id=?,enabled=1 WHERE id=?',
                               ('alice', self.owner['id']))
                self.assertEqual(self.vault.snapshot(self.owner, self.aid)['config'], OLD)

    def test_exact_committed_snapshot_is_returned_without_a_second_read(self):
        snapshot = self.vault.snapshot(self.owner, self.aid)
        updated = dict(OLD, access_token='OFFLINE_NEW', expires_at=int(time.time()) + 600)
        def forbidden(*args):
            self.fail('Refresh CAS must not return a later independently read snapshot')
        self.vault.snapshot = forbidden
        result = self.vault.refresh_if_current(self.owner, self.aid, updated, snapshot)
        self.assertEqual(result['revision'], snapshot['revision'] + 1)
        self.assertEqual(result['config'], updated)

    def test_refresh_commit_cannot_change_mailbox_or_accept_forged_config(self):
        from copy import deepcopy
        snapshot = self.vault.snapshot(self.owner, self.aid)
        updated = dict(OLD, access_token='OFFLINE_NEW', expires_at=int(time.time()) + 60)
        with self.assertRaises(PermissionError):
            self.vault.refresh_if_current(self.owner, self.aid,
                dict(updated, email='other@example.invalid'), snapshot)
        forged = deepcopy(snapshot)
        forged['config']['refresh_token'] = 'OFFLINE_OTHER_REFRESH'
        with self.assertRaises(PermissionError):
            self.vault.refresh_if_current(self.owner, self.aid, updated, forged)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), snapshot)

    def test_refresh_commit_rechecks_expiry_after_real_database_lock_wait(self):
        commit = getattr(self.vault, 'refresh_if_current', None)
        self.assertTrue(callable(commit), 'Atomic expiring refresh commit missing')
        snapshot = self.vault.snapshot(self.owner, self.aid)
        clock = [100.0]
        changed = dict(OLD, access_token='OFFLINE_NEW', expires_at=101)
        read = threading.Event()
        resolve = self.vault.resolve_user
        def resolver(uid):
            user = resolve(uid)
            read.set()
            return user
        self.vault.resolve_user = resolver
        blocker = sqlite3.connect(self.vault.path)
        blocker.execute('BEGIN IMMEDIATE')
        with patch('hub.credentials.time.time', side_effect=lambda: clock[0]):
            with ThreadPoolExecutor(max_workers=1) as pool:
                future = pool.submit(commit, self.owner, self.aid, changed, snapshot)
                try:
                    self.assertTrue(read.wait(3))
                    clock[0] = 102.0
                finally:
                    blocker.commit()
                    blocker.close()
                with self.assertRaisesRegex(LookupError, 'expired'):
                    future.result(timeout=5)
        self.assertEqual(self.vault.snapshot(self.owner, self.aid), snapshot)


if __name__ == '__main__':
    unittest.main()
