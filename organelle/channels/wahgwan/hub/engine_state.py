"""Engine state: verified WhatsApp numbers, per-chat flags and the command audit.

A number maps to a canonical account only after that logged-in account types
the code that was sent to the number. The mapping grants nothing by itself:
role, tenant and enabled state are re-read from the account on every lookup.
"""
import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Any

E164 = re.compile(r'\+[1-9][0-9]{7,14}')
CHALLENGE_SECONDS = 600
MAX_ATTEMPTS = 5


class EngineStateMethods:
    _tx: Any
    _scope: Any
    _identity: Any
    _ingress_account: Any
    resolve_user: Any

    @staticmethod
    def _engine_init(db):
        db.execute('CREATE TABLE IF NOT EXISTS verified_numbers (address TEXT PRIMARY KEY, user_id TEXT NOT NULL, verified_at REAL NOT NULL)')
        db.execute('''CREATE TABLE IF NOT EXISTS number_challenges (user_id TEXT NOT NULL, address TEXT NOT NULL,
            code_hash TEXT NOT NULL, expires REAL NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(user_id,address))''')
        db.execute('''CREATE TABLE IF NOT EXISTS chat_flags (scope TEXT NOT NULL, account_id TEXT NOT NULL,
            conversation_id TEXT NOT NULL, quiet INTEGER NOT NULL, ignored INTEGER NOT NULL,
            PRIMARY KEY(scope,account_id,conversation_id))''')
        db.execute('''CREATE TABLE IF NOT EXISTS command_audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL,
            account_id TEXT NOT NULL, user_id TEXT, address TEXT NOT NULL, command TEXT NOT NULL, result TEXT NOT NULL, at REAL NOT NULL)''')

    @staticmethod
    def _number(address):
        if not isinstance(address, str) or not E164.fullmatch(address):
            raise ValueError('Number must be +E.164')
        return address

    @staticmethod
    def _code_hash(user_id, address, code):
        return hashlib.sha256('\n'.join((user_id, address, code)).encode()).hexdigest()

    def start_number_verification(self, actor, address):
        """Returns the code to send to that number; only its hash is stored."""
        from . import ConflictError
        user = self._identity(actor)
        address = self._number(address)
        with self._tx() as db:
            owner = db.execute('SELECT user_id FROM verified_numbers WHERE address=?', (address,)).fetchone()
            if owner and owner[0] != user['id']:
                raise ConflictError('Number belongs to another account')
            code = '%06d' % secrets.randbelow(1000000)
            db.execute('INSERT OR REPLACE INTO number_challenges VALUES (?,?,?,?,0)',
                       (user['id'], address, self._code_hash(user['id'], address, code), time.time() + CHALLENGE_SECONDS))
        return code

    def confirm_number(self, actor, address, code):
        user = self._identity(actor)
        address = self._number(address)
        with self._tx() as db:
            row = db.execute('SELECT code_hash,expires,attempts FROM number_challenges WHERE user_id=? AND address=?',
                             (user['id'], address)).fetchone()
            valid = (row is not None and isinstance(code, str) and row[2] < MAX_ATTEMPTS and row[1] > time.time()
                     and hmac.compare_digest(row[0], self._code_hash(user['id'], address, code)))
            if not valid:
                if row is not None:
                    db.execute('UPDATE number_challenges SET attempts=attempts+1 WHERE user_id=? AND address=?', (user['id'], address))
                # Commit the attempt count, then refuse.
                db.commit()
                raise PermissionError('Code not accepted')
            db.execute('DELETE FROM number_challenges WHERE user_id=? AND address=?', (user['id'], address))
            db.execute('INSERT OR REPLACE INTO verified_numbers VALUES (?,?,?)', (address, user['id'], time.time()))
        return dict(address=address, verified=True)

    def remove_number(self, actor, address):
        user = self._identity(actor)
        with self._tx() as db:
            db.execute('DELETE FROM verified_numbers WHERE address=? AND user_id=?', (self._number(address), user['id']))

    def my_numbers(self, actor):
        user = self._identity(actor)
        with self._tx() as db:
            return [row[0] for row in db.execute('SELECT address FROM verified_numbers WHERE user_id=? ORDER BY verified_at', (user['id'],))]

    def identity_for_number(self, address):
        """Canonical account behind a provider-verified sender, re-resolved now; None grants nothing."""
        if not isinstance(address, str) or not E164.fullmatch(address):
            return None
        with self._tx() as db:
            row = db.execute('SELECT user_id FROM verified_numbers WHERE address=?', (address,)).fetchone()
        user = self.resolve_user(row[0]) if row else None
        if not user or user.get('enabled') is not True:
            return None
        return dict(id=user['id'], role=user.get('role'), tenant_id=user.get('tenant_id'))

    def set_chat_flags(self, actor, account_id, conversation_id, *, quiet=None, ignored=None):
        scope = self._scope(actor)
        with self._tx() as db:
            if not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone():
                raise LookupError('Account unavailable')
            current = self._flags(db, scope, account_id, conversation_id)
            quiet = current['quiet'] if quiet is None else bool(quiet)
            ignored = current['ignored'] if ignored is None else bool(ignored)
            db.execute('INSERT OR REPLACE INTO chat_flags VALUES (?,?,?,?,?)',
                       (scope, account_id, str(conversation_id)[:256], int(quiet), int(ignored)))
        return dict(quiet=quiet, ignored=ignored)

    @staticmethod
    def _flags(db, scope, account_id, conversation_id):
        row = db.execute('SELECT quiet,ignored FROM chat_flags WHERE scope=? AND account_id=? AND conversation_id=?',
                         (scope, account_id, conversation_id)).fetchone()
        return dict(quiet=bool(row and row[0]), ignored=bool(row and row[1]))

    def chat_flags(self, account_id, conversation_id):
        """Engine read for a provider-verified inbound turn."""
        with self._tx() as db:
            row = db.execute('SELECT scope FROM accounts WHERE id=?', (account_id,)).fetchone()
            if not row:
                raise LookupError('Account unavailable')
            return self._flags(db, row[0], account_id, conversation_id)

    def audit_command(self, account_id, *, user_id, address, command, result):
        for value, limit in ((command, 64), (result, 64)):
            if not isinstance(value, str) or not 1 <= len(value) <= limit:
                raise ValueError('Audit fields must be short labels')
        with self._tx() as db:
            row = db.execute('SELECT scope FROM accounts WHERE id=?', (account_id,)).fetchone()
            if not row:
                raise LookupError('Account unavailable')
            db.execute('INSERT INTO command_audit(scope,account_id,user_id,address,command,result,at) VALUES (?,?,?,?,?,?,?)',
                       (row[0], account_id, user_id, str(address)[:320], command, result, time.time()))

    def command_audit(self, actor, limit=200):
        scope = self._scope(actor)
        with self._tx() as db:
            rows = db.execute('''SELECT account_id,user_id,address,command,result,at FROM command_audit WHERE scope=?
                ORDER BY seq DESC LIMIT ?''', (scope, max(1, min(int(limit), 1000)))).fetchall()
        return [dict(account_id=r[0], user_id=r[1], address=r[2], command=r[3], result=r[4], at=r[5]) for r in reversed(rows)]
