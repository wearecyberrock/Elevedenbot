"""Account email and "forgot password" by emailed code (owner decision 2026-11-14).

* Each account may have one email address. It is set when the account is created (from an invitation) and
  changed on the Account page with the current password. It is stored here, not in ``users``, so the users table
  and its positional inserts stay unchanged.
* "Forgot password": the person enters their username or email. If an enabled, non-creator account with an email
  matches, a 6-digit code is emailed to it. The answer is the same whether or not an account matched, and the
  email is sent in the background, so the page never reveals who has an account.
* A code lasts 15 minutes, allows 5 tries, and a new code replaces the last. At most one code a minute and
  five an hour per account. Only a salted hash of the code is kept.
* Redeeming a code sets the new password, signs every session out and revokes creator recovery links
  (``PasswordRecovery._update``).
* The creator account is never reset by email: its recovery stays with the server (``recovery.py``), so a
  mailbox compromise cannot take over the creator workspace.
* Acceptance of the privacy notice and terms is recorded with its version when an account is created.

Sending goes through ``send(to, subject, body) -> bool``. The accounts service cannot open network connections,
so the deployment passes ``LinkService.send_system_email`` (Gmail through the creator's Google Bridge, else the
creator's AgentMail inbox, performed by AssimilisParallel).
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
import threading
import time
import uuid

from storage import password_hash

log = logging.getLogger(__name__)

CODE_TTL = 15 * 60
CODE_TRIES = 5
PER_MINUTE = 1
PER_HOUR = 5
PRIVACY_VERSION = '2026-11-14'
EMAIL = re.compile(r'[^@\s,;<>"]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+')
GENERIC = 'Code invalid or expired'


def clean_email(value):
    if not isinstance(value, str):
        raise ValueError('Enter a valid email address')
    value = value.strip()
    if len(value) > 254 or not EMAIL.fullmatch(value):
        raise ValueError('Enter a valid email address')
    return value


def mask(email):
    """j***@gmail.com: enough for the person to recognise it."""
    if not email:
        return ''
    name, _, domain = email.partition('@')
    return (name[:1] + '***' if len(name) > 1 else '*') + '@' + domain


class EmailReset:
    def __init__(self, store, send=None, *, background=True, now=time.time):
        self.store = store
        self.send = send
        self.background = background
        self.now = now
        with store.db() as db:
            db.executescript('''
CREATE TABLE IF NOT EXISTS account_email (
 user_id TEXT PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL, email_key TEXT NOT NULL, updated_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS account_email_key ON account_email(email_key);
CREATE TABLE IF NOT EXISTS password_reset_code (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), salt BLOB NOT NULL, code_hash TEXT NOT NULL,
 created_at REAL NOT NULL, expires_at REAL NOT NULL, tries INTEGER NOT NULL DEFAULT 0, used_at REAL, revoked_at REAL);
CREATE INDEX IF NOT EXISTS password_reset_code_user ON password_reset_code(user_id);
CREATE TABLE IF NOT EXISTS privacy_acceptance (
 user_id TEXT NOT NULL REFERENCES users(id), version TEXT NOT NULL, accepted_at REAL NOT NULL, PRIMARY KEY(user_id, version));
''')

    # ── the account's email ─────────────────────────────────────────────────────────────────────────────
    def email(self, actor):
        with self.store.db() as db:
            row = db.execute('SELECT email FROM account_email WHERE user_id=?', (actor['id'],)).fetchone()
        return row['email'] if row else ''

    def _put(self, db, uid, email, now):
        db.execute('INSERT INTO account_email(user_id,email,email_key,updated_at) VALUES(?,?,?,?) '
                   'ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,email_key=excluded.email_key,updated_at=excluded.updated_at',
                   (uid, email, email.casefold(), now))

    def set_email(self, actor, email, current_password):
        """Own account only, and only with the current password (whoever controls the email controls resets)."""
        email = clean_email(email)
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            user = db.execute('SELECT * FROM users WHERE id=?', (actor.get('id'),)).fetchone()
            if not user or user['enabled'] != 1 or not self._password_ok(user, current_password):
                raise ValueError('Email change unavailable: check your current password')
            now = self.now()
            self._put(db, user['id'], email, now)
            db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)', (now, user['id'], 'email.change', user['id']))
        return email

    def on_register(self, user_id, email=None, accepted_privacy=False):
        """After an invitation is redeemed: keep the email (optional) and the privacy acceptance."""
        now = self.now()
        with self.store.db() as db:
            if email:
                self._put(db, user_id, clean_email(email), now)
            if accepted_privacy:
                db.execute('INSERT OR IGNORE INTO privacy_acceptance VALUES(?,?,?)', (user_id, PRIVACY_VERSION, now))

    @staticmethod
    def _password_ok(user, password):
        valid = isinstance(password, str) and 12 <= len(password) <= 128
        _, candidate = password_hash(password if valid else 'Invalid-input-placeholder', user['salt'] or b'\x00' * 16)
        return bool(valid and user['password_hash'] and hmac.compare_digest(candidate, user['password_hash']))

    # ── forgot password ─────────────────────────────────────────────────────────────────────────────────
    def _find(self, db, login):
        if not isinstance(login, str) or not 1 <= len(login.strip()) <= 254:
            return None
        login = login.strip()
        if '@' in login:
            row = db.execute('SELECT u.*, e.email AS email FROM users u JOIN account_email e ON e.user_id=u.id '
                             'WHERE e.email_key=?', (login.casefold(),)).fetchall()
            row = row[0] if len(row) == 1 else None
        else:
            row = db.execute('SELECT u.*, e.email AS email FROM users u JOIN account_email e ON e.user_id=u.id '
                             'WHERE u.username=?', (login,)).fetchone()
        if not row or row['enabled'] != 1 or row['role'] == 'developer' or row['id'] == self.store.creator_id:
            return None
        return row

    def request(self, login):
        """Always returns the same answer. Emails a code when an eligible account matches."""
        now = self.now()
        job = None
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            user = self._find(db, login)
            if user is not None:
                recent = db.execute('SELECT created_at FROM password_reset_code WHERE user_id=? AND created_at>?',
                                    (user['id'], now - 3600)).fetchall()
                if len(recent) < PER_HOUR and not any(r['created_at'] > now - 60 / PER_MINUTE for r in recent):
                    code = '%06d' % secrets.randbelow(1_000_000)
                    salt = secrets.token_bytes(16)
                    db.execute('UPDATE password_reset_code SET revoked_at=? WHERE user_id=? AND used_at IS NULL AND revoked_at IS NULL',
                               (now, user['id']))
                    db.execute('INSERT INTO password_reset_code(id,user_id,salt,code_hash,created_at,expires_at) VALUES(?,?,?,?,?,?)',
                               (uuid.uuid4().hex, user['id'], salt, self._hash(salt, code), now, now + CODE_TTL))
                    db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)', (now, user['id'], 'password.code-issue', user['id']))
                    job = (user['email'], user['display_name'] or user['username'], code)
        if job:
            if self.background:
                threading.Thread(target=self._deliver, args=job, daemon=True).start()
            else:
                self._deliver(*job)
        return {'sent': True}

    def _deliver(self, to, name, code):
        if self.send is None:
            log.warning('Password code not emailed: no email route on this server')
            return
        body = ('Hi %s,\n\nYour Assimilis code is %s\n\nEnter it on the sign-in page to choose a new password. It works for '
                '15 minutes, once.\n\nIf you did not ask for this, ignore this email: your password has not changed. Never '
                'share this code; Assimilis will never ask you for it.\n\nAssimilis by Agentsar' % (name, code))
        try:
            if not self.send(to, 'Your Assimilis code: %s' % code, body):
                log.warning('Password code email was not accepted')
        except Exception:
            log.exception('Password code email failed')

    @staticmethod
    def _hash(salt, code):
        return hashlib.pbkdf2_hmac('sha256', code.encode(), salt, 50_000).hex()

    def reset(self, login, code, password):
        if not isinstance(code, str) or not re.fullmatch(r'\d{6}', code.strip()):
            raise ValueError(GENERIC)
        code = code.strip()
        salt_pw = password_hash(password)                 # validates 12-128 characters before any lookup
        from recovery import PasswordRecovery
        with self.store.db() as db:
            db.execute('BEGIN IMMEDIATE')
            now = self.now()
            user = self._find(db, login)
            row = user and db.execute('SELECT * FROM password_reset_code WHERE user_id=? AND used_at IS NULL AND revoked_at IS NULL '
                                      'AND expires_at>? ORDER BY created_at DESC LIMIT 1', (user['id'], now)).fetchone()
            if not row or row['tries'] >= CODE_TRIES:
                raise ValueError(GENERIC)
            if not hmac.compare_digest(self._hash(row['salt'], code), row['code_hash']):
                db.execute('UPDATE password_reset_code SET tries=tries+1 WHERE id=?', (row['id'],))
                db.commit()
                raise ValueError(GENERIC)
            PasswordRecovery._update(db, user['id'], salt_pw[0], salt_pw[1], now)
            db.execute('UPDATE password_reset_code SET used_at=? WHERE id=?', (now, row['id']))
            db.execute('UPDATE password_reset_code SET revoked_at=? WHERE user_id=? AND used_at IS NULL AND revoked_at IS NULL', (now, user['id']))
            db.execute('INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)', (now, user['id'], 'password.code-reset', row['id']))
        return {'changed': True}
