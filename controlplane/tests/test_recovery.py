"""Recovery tests use disposable SQLite only; no sends or real accounts."""
import hashlib
import os
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage import Store

OLD = 'Fixture-old-password-123'
NEW = 'Fixture-new-password-456'

class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.store = Store(self.tmp.name, 'fixture-owner')
        self.owner = self.store.developer()
        self.user = self.store.create_user(self.owner, dict(username='alice', role='client', tenant_id='a', password=OLD))

    def recovery(self):
        import recovery
        return recovery.PasswordRecovery(self.store)

    def test_redeem_changes_only_at_redemption_revokes_sessions_and_is_single_use(self):
        r = self.recovery()
        sessions = [self.store.session(self.user['id']) for _ in range(2)]
        grant = r.issue(self.owner, self.user['id'], request_id='fixture-request')
        self.assertTrue(self.store.authenticate('alice', OLD))
        self.assertIsNone(self.store.authenticate('alice', NEW))
        with self.store.db() as db:
            row = dict(db.execute('SELECT * FROM password_recovery').fetchone())
            self.assertEqual(row['token_hash'], hashlib.sha256(grant['token'].encode()).hexdigest())
            self.assertNotIn(grant['token'], str(row))
        r.redeem(grant['token'], NEW)
        self.assertIsNone(self.store.authenticate('alice', OLD))
        self.assertTrue(self.store.authenticate('alice', NEW))
        for token in sessions: self.assertIsNone(self.store.resolve_session(token))
        with self.assertRaisesRegex(ValueError, '^Recovery unavailable$'):
            r.redeem(grant['token'], OLD)
        with self.store.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM audit WHERE event='password.recover'").fetchone()[0], 1)
            audits = str([tuple(x) for x in db.execute('SELECT * FROM audit')])
            for secret in (OLD, NEW, grant['token']): self.assertNotIn(secret, audits)

    def test_issue_authority_and_target_restrictions(self):
        r = self.recovery()
        for actor in ({}, self.user, dict(self.user, role='developer')):
            with self.assertRaises(PermissionError): r.issue(actor, self.user['id'], request_id='denied')
        for uid in (self.owner['id'], 'missing'):
            with self.assertRaises(PermissionError): r.issue(self.owner, uid, request_id='denied')
        self.store.set_enabled(self.owner, self.user['id'], False)
        with self.assertRaises(PermissionError): r.issue(self.owner, self.user['id'], request_id='denied')
        with self.store.db() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM password_recovery').fetchone()[0], 0)

    def test_dedupe_supersession_expiry_disabled_wrong_revoked(self):
        r = self.recovery()
        g = r.issue(self.owner, self.user['id'], request_id='one')
        dup = r.issue(self.owner, self.user['id'], request_id='one')
        self.assertEqual(dup['id'], g['id']); self.assertNotIn('token', dup)
        next_grant = r.issue(self.owner, self.user['id'], request_id='two')
        for token in (None, '', 'x'*43, g['token']):
            with self.assertRaisesRegex(ValueError, '^Recovery unavailable$'): r.redeem(token, NEW)
        r.revoke(self.owner, next_grant['id'])
        r.revoke(self.owner, next_grant['id'])
        with self.assertRaises(ValueError): r.redeem(next_grant['token'], NEW)
        g = r.issue(self.owner, self.user['id'], request_id='three')
        with self.store.db() as db: db.execute('UPDATE password_recovery SET expires_at=0 WHERE id=?', (g['id'],))
        with self.assertRaises(ValueError): r.redeem(g['token'], NEW)
        g = r.issue(self.owner, self.user['id'], request_id='four')
        self.store.set_enabled(self.owner, self.user['id'], False)
        with self.assertRaises(ValueError): r.redeem(g['token'], NEW)
        with self.store.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM audit WHERE event='password.recovery-revoke'").fetchone()[0], 1)

    def test_atomic_rollback_if_audit_fails(self):
        import sqlite3
        r = self.recovery(); g = r.issue(self.owner, self.user['id'], request_id='one')
        token = self.store.session(self.user['id'])
        with self.store.db() as db:
            db.execute("CREATE TRIGGER fail_recovery BEFORE INSERT ON audit WHEN NEW.event='password.recover' BEGIN SELECT RAISE(ABORT, 'fixture'); END")
        with self.assertRaises(sqlite3.IntegrityError): r.redeem(g['token'], NEW)
        self.assertTrue(self.store.authenticate('alice', OLD)); self.assertTrue(self.store.resolve_session(token))
        with self.store.db() as db: db.execute('DROP TRIGGER fail_recovery')
        r.redeem(g['token'], NEW)
        self.assertIsNone(self.store.resolve_session(token))

    def test_concurrent_redemption_exactly_once(self):
        from concurrent.futures import ThreadPoolExecutor
        r = self.recovery(); g = r.issue(self.owner, self.user['id'], request_id='one')
        def attempt(_):
            try: r.redeem(g['token'], NEW); return True
            except ValueError: return False
        with ThreadPoolExecutor(2) as pool: self.assertEqual(sorted(pool.map(attempt, range(2))), [False, True])

    def test_change_requires_current_password_and_revokes_grants_and_sessions(self):
        r = self.recovery(); g = r.issue(self.owner, self.user['id'], request_id='one')
        token = self.store.session(self.user['id'])
        with self.assertRaises(ValueError): r.change(self.user, 'Wrong-fixture-password', NEW)
        self.assertTrue(self.store.resolve_session(token))
        for bad in ('x'*11, 'x'*129, None):
            with self.assertRaises((ValueError, TypeError)): r.change(self.user, OLD, bad)
        r.change(self.user, OLD, NEW)
        self.assertIsNone(self.store.authenticate('alice', OLD)); self.assertTrue(self.store.authenticate('alice', NEW))
        self.assertIsNone(self.store.resolve_session(token))
        with self.assertRaises(ValueError): r.redeem(g['token'], OLD)

if __name__ == '__main__': unittest.main()
