import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage import Store

PASSWORD = 'Disposable-invite-password-123'


class InviteTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.s = Store(Path(self.tmp.name), 'SHAKIRCREATOR')
        self.creator = self.s.developer()

    def test_issue_returns_token_once_and_listing_only_safe_metadata(self):
        issued = self.s.issue_invite(self.creator, 'client', 'tenant-a')
        self.assertEqual(set(issued), {'id', 'role', 'tenant_id', 'expires_at', 'status', 'token'})
        self.assertEqual(issued['status'], 'pending')
        self.assertEqual(len(issued['token']), 43)
        other = self.s.issue_invite(self.creator, 'admin')
        self.assertNotEqual(issued['token'], other['token'])
        listed = self.s.list_invites(self.creator)
        self.assertEqual(listed, [{k: v for k, v in i.items() if k != 'token'} for i in (issued, other)])
        with self.s.db() as d:
            row = d.execute('SELECT * FROM invites WHERE id=?', (issued['id'],)).fetchone()
            self.assertEqual(row['token_hash'], hashlib.sha256(issued['token'].encode()).hexdigest())
            dump = '\n'.join(d.iterdump())
        self.assertNotIn(issued['token'], dump)
        self.assertNotIn(issued['token'].encode(), self.s.db_path.read_bytes())


    def test_redemption_uses_server_role_and_business_and_is_single_use(self):
        invite=self.s.issue_invite(self.creator,'client','business-a')
        with self.assertRaises(ValueError):self.s.redeem_invite(invite['token'],'SHAKIRCREATOR',PASSWORD)
        user=self.s.redeem_invite(invite['token'],'alice',PASSWORD,display_name='Alice')
        self.assertEqual(user['role'],'client')
        self.assertEqual(user['tenant_id'],'business-a')
        self.assertEqual(self.s.authenticate('alice',PASSWORD)['id'],user['id'])
        self.assertEqual(self.s.list_invites(self.creator)[0]['status'],'redeemed')
        with self.assertRaises(PermissionError):self.s.redeem_invite(invite['token'],'bob',PASSWORD)
        with self.s.db() as db:
            self.assertEqual(db.execute('SELECT owner_user_id FROM businesses WHERE id=?',('business-a',)).fetchone()[0],user['id'])
            audit='\n'.join(db.iterdump())
        self.assertNotIn(invite['token'],audit)
        self.assertNotIn(PASSWORD,audit)

    def test_staff_key_requires_real_business_and_does_not_outlive_owner_disable(self):
        with self.assertRaises(PermissionError):self.s.issue_invite(self.creator,'staff','missing-business')
        client=self.s.redeem_invite(self.s.issue_invite(self.creator,'client','business-a')['token'],'alice',PASSWORD)
        admin=self.s.create_user(self.creator,dict(username='manager',role='admin',password=PASSWORD))
        for actor in (client,admin,dict(admin,role='developer')):
            with self.assertRaises(PermissionError):self.s.issue_invite(actor,'admin')
        for role,tenant,ttl in [('developer',None,3600),('staff',None,3600),('client','../bad',3600),('admin',None,True),('admin',None,604801)]:
            with self.assertRaises(ValueError):self.s.issue_invite(self.creator,role,tenant,ttl)
        invite=self.s.issue_invite(self.creator,'staff','business-a')
        user=self.s.redeem_invite(invite['token'],'staff_a',PASSWORD)
        self.assertEqual((user['role'],user['tenant_id']),('staff','business-a'))
        pending=self.s.issue_invite(self.creator,'staff','business-a')
        self.s.set_enabled(self.creator,client['id'],False)
        with self.assertRaises(PermissionError):self.s.redeem_invite(pending['token'],'staff_b',PASSWORD)
        with self.assertRaises(PermissionError):self.s.issue_invite(self.creator,'staff','business-a')

    def test_business_owner_invites_only_staff_for_their_own_business(self):
        alice=self.s.redeem_invite(self.s.issue_invite(self.creator,'client','business-a')['token'],'alice',PASSWORD)
        bob=self.s.redeem_invite(self.s.issue_invite(self.creator,'client','business-b')['token'],'bob',PASSWORD)
        for role,tenant in (('client','business-a'),('admin',None),('staff','business-b')):
            with self.assertRaises(PermissionError):self.s.issue_invite(alice,role,tenant)
        mine=self.s.issue_invite(alice,'staff','business-a')
        theirs=self.s.issue_invite(bob,'staff','business-b')
        self.assertEqual([i['id'] for i in self.s.list_invites(alice)],[mine['id']])
        self.assertEqual(len(self.s.list_invites(self.creator)),4)
        with self.assertRaises(PermissionError):self.s.revoke_invite(alice,theirs['id'])
        user=self.s.redeem_invite(mine['token'],'alice_staff',PASSWORD)
        self.assertEqual((user['role'],user['tenant_id']),('staff','business-a'))
        with self.assertRaises(PermissionError):self.s.issue_invite(user,'staff','business-a')  # staff cannot invite
        pending=self.s.issue_invite(alice,'staff','business-a')
        self.s.set_enabled(self.creator,alice['id'],False)
        with self.assertRaises(PermissionError):self.s.redeem_invite(pending['token'],'late_staff',PASSWORD)
        with self.assertRaises(PermissionError):self.s.list_invites(alice)

    def test_revoked_or_expired_invites_cannot_create_accounts(self):
        invite=self.s.issue_invite(self.creator,'admin')
        admin=self.s.create_user(self.creator,dict(username='manager',role='admin',password=PASSWORD))
        with self.assertRaises(PermissionError):self.s.revoke_invite(admin,invite['id'])
        self.s.revoke_invite(self.creator,invite['id'])
        with self.assertRaises(PermissionError):self.s.redeem_invite(invite['token'],'blocked',PASSWORD)
        expired=self.s.issue_invite(self.creator,'admin')
        with self.s.db() as db:db.execute('UPDATE invites SET expires_at=0 WHERE id=?',(expired['id'],))
        with self.assertRaises(PermissionError):self.s.redeem_invite(expired['token'],'expired',PASSWORD)
        self.assertEqual([r['status'] for r in self.s.list_invites(self.creator)],['revoked','expired'])

    def test_expiry_is_checked_after_database_admission_not_before_wait(self):
        from concurrent.futures import ThreadPoolExecutor
        import time
        invite=self.s.issue_invite(self.creator,'admin')
        with self.s.db() as lock:
            lock.execute('BEGIN IMMEDIATE')
            with ThreadPoolExecutor(max_workers=1) as pool:
                future=pool.submit(self.s.redeem_invite,invite['token'],'late_user',PASSWORD)
                time.sleep(0.2)
                lock.execute('UPDATE invites SET expires_at=? WHERE id=?',(time.time(),invite['id']))
                lock.commit()
                with self.assertRaises(PermissionError):future.result(timeout=10)

    def test_concurrent_redemption_creates_exactly_one_account(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        invite=self.s.issue_invite(self.creator,'admin');barrier=Barrier(6)
        def redeem(index):
            barrier.wait(timeout=10)
            try:return self.s.redeem_invite(invite['token'],'candidate_'+str(index),PASSWORD)['id']
            except PermissionError:return None
        with ThreadPoolExecutor(max_workers=6) as pool:results=list(pool.map(redeem,range(6)))
        self.assertEqual(sum(value is not None for value in results),1)
        self.assertEqual(len(self.s.users(self.creator)),2)

    def test_invalid_registration_rolls_back_without_consuming_key(self):
        invite=self.s.issue_invite(self.creator,'admin')
        self.s.create_user(self.creator,dict(username='existing',role='admin',password=PASSWORD))
        for username,password in [('existing',PASSWORD),('shakircreator',PASSWORD),('valid','short')]:
            with self.assertRaises(ValueError):self.s.redeem_invite(invite['token'],username,password)
        self.assertEqual(self.s.list_invites(self.creator)[0]['status'],'pending')
        self.assertEqual(self.s.redeem_invite(invite['token'],'valid',PASSWORD)['role'],'admin')
        self.assertEqual(len(self.s.users(self.creator)),3)

    def test_creator_password_provisioning_is_local_authority_only_and_revokes_sessions(self):
        self.assertIsNone(self.s.authenticate('SHAKIRCREATOR',PASSWORD))
        admin=self.s.create_user(self.creator,dict(username='manager',role='admin',password=PASSWORD))
        with self.assertRaises(PermissionError):self.s.set_creator_password(admin,PASSWORD)
        token=self.s.session(self.creator['id'])
        self.s.set_creator_password(self.creator,PASSWORD)
        self.assertIsNone(self.s.resolve_session(token))
        self.assertEqual(self.s.authenticate('SHAKIRCREATOR',PASSWORD)['id'],self.creator['id'])
        with self.s.db() as db:self.assertEqual(db.execute("SELECT count(*) FROM users WHERE role='developer'").fetchone()[0],1)
        with self.assertRaises(ValueError):self.s.set_creator_password(self.creator,'short')

if __name__ == '__main__':
    unittest.main()
