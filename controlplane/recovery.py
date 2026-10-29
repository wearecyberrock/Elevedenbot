"""Creator-assisted recovery. No delivery, HTTP issuance, or raw-secret logging.

Only token digests are durable. Instantiate with the authoritative Store.
"""
import hashlib
import re
import secrets
import time
import uuid
from storage import password_hash


class PasswordRecovery:
    def __init__(self, store):
        self.store = store
        with store.db() as db:
            db.executescript('''
CREATE TABLE IF NOT EXISTS password_recovery (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 token_hash TEXT UNIQUE NOT NULL, request_id TEXT UNIQUE NOT NULL,
 issued_by TEXT NOT NULL REFERENCES users(id), issued_at REAL NOT NULL,
 expires_at REAL NOT NULL, revoked_at REAL, redeemed_at REAL);
CREATE INDEX IF NOT EXISTS password_recovery_user ON password_recovery(user_id);
''')

    def issue(self, actor, user_id, *, request_id, ttl_seconds=1800):
        """Trusted private operator call; token returned ONCE, never on dedupe.

        A new request invalidates earlier grants. Retrying a request_id returns
        metadata only: losing its token requires a fresh request_id.
        """
        if not isinstance(request_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', request_id):
            raise ValueError('Invalid request identifier')
        if type(ttl_seconds) is not int or not 1 <= ttl_seconds <= 3600:
            raise ValueError('Invalid recovery expiry')
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            creator = self.store._invite_authority(db, actor)
            user = db.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
            if not user or user['enabled'] != 1 or user['role'] == 'developer':
                raise PermissionError('Recovery unavailable')
            previous = db.execute('SELECT * FROM password_recovery WHERE request_id=?', (request_id,)).fetchone()
            if previous:
                if previous['user_id'] != user_id or previous['issued_by'] != creator['id']:
                    raise ValueError('Request identifier already used')
                return {'id': previous['id'], 'expires_at': previous['expires_at'], 'duplicate': True}
            now = time.time()
            token = secrets.token_urlsafe(32)
            gid = uuid.uuid4().hex
            db.execute('UPDATE password_recovery SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND redeemed_at IS NULL', (now, user_id))
            db.execute('INSERT INTO password_recovery(id,user_id,token_hash,request_id,issued_by,issued_at,expires_at) VALUES(?,?,?,?,?,?,?)',
                       (gid, user_id, hashlib.sha256(token.encode()).hexdigest(), request_id, creator['id'], now, now + ttl_seconds))
            self._audit(db, now, creator['id'], 'password.recovery-issue', gid)
        return {'id': gid, 'expires_at': now + ttl_seconds, 'token': token, 'duplicate': False}

    @staticmethod
    def _audit(db, now, actor, event, target):
        db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)', (now, actor, event, target))

    def redeem(self, token, password):
        if not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            raise ValueError('Recovery unavailable')
        salt, pw = password_hash(password)
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            now = time.time()
            row = db.execute('SELECT * FROM password_recovery WHERE token_hash=?', (hashlib.sha256(token.encode()).hexdigest(),)).fetchone()
            if not row or row['revoked_at'] is not None or row['redeemed_at'] is not None or row['expires_at'] <= now:
                raise ValueError('Recovery unavailable')
            user = db.execute('SELECT * FROM users WHERE id=?', (row['user_id'],)).fetchone()
            if not user or user['enabled'] != 1 or user['role'] == 'developer':
                raise ValueError('Recovery unavailable')
            try:
                self.store._invite_authority(db, {'id': row['issued_by']})
            except PermissionError:
                raise ValueError('Recovery unavailable') from None
            self._update(db, user['id'], salt, pw, now)
            db.execute('UPDATE password_recovery SET redeemed_at=? WHERE id=?', (now, row['id']))
            self._audit(db, now, user['id'], 'password.recover', row['id'])

    def revoke(self, actor, grant_id):
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            creator = self.store._invite_authority(db, actor)
            row = db.execute('SELECT * FROM password_recovery WHERE id=?', (grant_id,)).fetchone()
            if not row:
                raise ValueError('Recovery unavailable')
            if row['revoked_at'] is None and row['redeemed_at'] is None:
                now = time.time()
                db.execute('UPDATE password_recovery SET revoked_at=? WHERE id=?', (now, grant_id))
                self._audit(db, now, creator['id'], 'password.recovery-revoke', grant_id)

    def change(self, actor, current_password, password):
        """Authenticated own-account change; recheck current hash under write lock."""
        import hmac
        salt, pw = password_hash(password)
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            uid = actor.get('id') if isinstance(actor, dict) else None
            user = db.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone()
            if not user or user['enabled'] != 1:
                raise ValueError('Password change unavailable')
            if user['role'] == 'developer':
                self.store._invite_authority(db, actor)
            valid = isinstance(current_password, str) and 12 <= len(current_password) <= 128
            _, candidate = password_hash(current_password if valid else 'Invalid-input-placeholder', user['salt'] or b'\x00'*16)
            if not valid or not user['password_hash'] or not hmac.compare_digest(candidate, user['password_hash']):
                raise ValueError('Password change unavailable')
            now = time.time()
            self._update(db, uid, salt, pw, now)
            self._audit(db, now, uid, 'password.change', uid)

    @staticmethod
    def _update(db, uid, salt, pw, now):
        db.execute('UPDATE users SET salt=?,password_hash=? WHERE id=?', (salt, pw, uid))
        db.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
        db.execute('UPDATE password_recovery SET revoked_at=? WHERE user_id=? AND redeemed_at IS NULL AND revoked_at IS NULL', (now, uid))
