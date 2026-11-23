"""Private connector storage. Saved configuration is NOT a verified connection.

read_for_transport is internal-only: never expose it via HTTP. Its coordinator
must hold a validated scoped lease; this vault still rechecks identity/ownership.
No provider exchange, process environment credentials, or audit payloads here.
"""
from contextlib import contextmanager
import hashlib
import json
import secrets
import os
import re
from pathlib import Path
import sqlite3
import stat
import time

from cryptography.exceptions import InvalidTag

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class ConnectorVault:
    def __init__(self, root, resolve_user, resolve_account):
        self.root = Path(os.path.abspath(root))
        self.resolve_user = resolve_user
        self.resolve_account = resolve_account
        self.path = self.root / 'credentials.sqlite3'
        self.key_path = self.root / 'credentials.key'
        self._safe_paths()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._safe_paths()
        if not self.key_path.exists():
            if self.path.exists():
                raise ValueError('Existing vault requires its original key')
            fd = os.open(self.key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(fd, 'wb') as stream:
                stream.write(os.urandom(32))
                stream.flush()
                os.fsync(stream.fileno())
        self._key = self._read_key()
        self._cipher = AESGCM(self._key)
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        os.close(fd)
        with self._tx() as db:
            db.execute('''CREATE TABLE IF NOT EXISTS credentials (
                scope TEXT NOT NULL, account TEXT NOT NULL, channel TEXT NOT NULL,
                ciphertext BLOB NOT NULL, updated REAL NOT NULL,
                PRIMARY KEY(scope,account))''')
            db.execute('''CREATE TABLE IF NOT EXISTS oauth_states (
                scope TEXT NOT NULL, account TEXT NOT NULL, user_id TEXT NOT NULL,
                state_hash TEXT NOT NULL UNIQUE, expires REAL NOT NULL,
                PRIMARY KEY(scope,account,user_id))''')
            db.execute('''CREATE TABLE IF NOT EXISTS configuration_revisions (
                scope TEXT NOT NULL, account TEXT NOT NULL, revision INTEGER NOT NULL,
                PRIMARY KEY(scope,account))''')
            db.execute('''INSERT OR IGNORE INTO configuration_revisions
                SELECT scope,account,1 FROM credentials''')
            for scope, account, channel, blob in db.execute(
                    'SELECT scope,account,channel,ciphertext FROM credentials'):
                self._decrypt(blob, self._aad(scope, account, channel))

    def _safe_paths(self):
        for path in (*reversed(self.root.parents), self.root):
            try:
                info = path.lstat()
            except FileNotFoundError:
                continue
            if not stat.S_ISDIR(info.st_mode):
                raise ValueError('Storage ancestors must be real directories')
            if path == self.root and (info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700):
                raise ValueError('Vault directory must be owner-private 0700')
        for name in ('credentials.key', 'credentials.sqlite3', 'credentials.sqlite3-journal',
                     'credentials.sqlite3-wal', 'credentials.sqlite3-shm'):
            try:
                info = (self.root / name).lstat()
            except FileNotFoundError:
                continue
            if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                    or info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o600):
                raise ValueError('Vault files must be private owner-only regular files without links')

    def _read_key(self):
        try:
            fd = os.open(self.key_path, os.O_RDONLY | os.O_NOFOLLOW)
            with os.fdopen(fd, 'rb') as stream:
                key = stream.read(33)
        except OSError:
            raise ValueError('Vault key unavailable') from None
        if len(key) != 32:
            raise ValueError('Vault requires a 32-byte key')
        return key

    def _decrypt(self, blob, aad):
        try:
            return json.loads(self._cipher.decrypt(blob[:12], blob[12:], aad))
        except (InvalidTag, ValueError, TypeError):
            raise ValueError('Vault authentication failed') from None

    @contextmanager
    def _tx(self):
        self._safe_paths()
        if self._read_key() != self._key:
            raise ValueError('Vault key changed')
        if not self.path.exists():
            raise ValueError('Vault database unavailable')
        directory = os.open(self.root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        db = None
        try:
            db = sqlite3.connect('/proc/self/fd/%d/credentials.sqlite3' % directory, timeout=30)
            db.execute('PRAGMA journal_mode=DELETE')
            db.execute('PRAGMA secure_delete=ON')
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except BaseException:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()
            os.close(directory)

    def _authorize(self, actor, account_id):
        if not isinstance(actor, dict) or type(actor.get('id')) is not str or not actor['id']:
            raise PermissionError('Authenticated identity required')
        try:
            user = self.resolve_user(actor['id'])
        except LookupError:
            raise PermissionError('Identity unavailable') from None
        if (not isinstance(user, dict) or user.get('enabled') is not True
                or user.get('id') != actor['id']
                or user.get('role') not in ('client', 'developer', 'admin')):
            raise PermissionError('Identity unavailable')
        owner = user.get('tenant_id') if user['role'] == 'client' else user['id']
        if type(owner) is not str or not owner:
            raise PermissionError('No authorized scope')
        if type(account_id) is not str or not 1 <= len(account_id) <= 256:
            raise LookupError('Account unavailable')
        scope = json.dumps(['business' if user['role'] == 'client' else 'personal', owner])
        account = self.resolve_account(dict(user), account_id)
        if not isinstance(account, dict) or (account.get('channel'), account.get('connection_mode')) not in (
                ('whatsapp', 'cloud'), ('gmail', 'oauth')):
            raise ValueError('Unsupported connector channel/mode')
        return dict(user), scope, dict(account)

    @contextmanager
    def _authorized_tx(self, actor, account_id):
        _, scope, account = self._authorize(actor, account_id)
        with self._tx() as db:
            user, current_scope, current_account = self._authorize(actor, account_id)
            if (current_scope != scope or current_account['channel'] != account['channel']
                    or current_account['connection_mode'] != account['connection_mode']):
                raise PermissionError('Connector authority changed')
            yield db, user, scope, current_account

    @staticmethod
    def _config(account, config):
        if account['channel'] == 'whatsapp':
            required = {'access_token', 'phone_number_id', 'graph_version'}
            optional = {'app_secret', 'verify_token'}
        else:
            required = {'access_token', 'refresh_token', 'email', 'expires_at'}
            optional = set()
        if type(config) is not dict or not required <= config.keys() or config.keys() - required - optional:
            raise ValueError('Unknown or missing connector fields')
        for field, value in config.items():
            if field == 'expires_at':
                if type(value) is not int or not 0 <= value <= 253402300799:
                    raise ValueError('Invalid expiry timestamp')
                continue
            limit = {'phone_number_id': 32, 'graph_version': 16, 'email': 254,
                     'verify_token': 256, 'app_secret': 1024}.get(field, 16384)
            if type(value) is not str or not value.strip() or len(value) > limit or any(ord(c) < 32 for c in value):
                raise ValueError('Invalid connector text')
        if account['channel'] == 'whatsapp':
            if (not re.fullmatch(r'[0-9]{1,32}', config['phone_number_id'])
                    or not re.fullmatch(r'v[1-9][0-9]{0,2}\.[0-9]{1,2}', config['graph_version'])):
                raise ValueError('Explicit Graph version and numeric phone ID required')
        elif not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', config['email']):
            raise ValueError('Invalid email')
        return dict(config)

    @staticmethod
    def _aad(scope, account_id, channel):
        return json.dumps([scope, account_id, channel], separators=(',', ':')).encode()

    def begin_oauth(self, actor, account_id, ttl_seconds=600):
        if type(ttl_seconds) is not int or not 1 <= ttl_seconds <= 900:
            raise ValueError('OAuth TTL must be an integer from 1 to 900 seconds')
        with self._authorized_tx(actor, account_id) as (db, user, scope, account):
            if account['channel'] != 'gmail':
                raise ValueError('OAuth state is Gmail-only')
            state = secrets.token_urlsafe(32)
            expires = time.time() + ttl_seconds
            digest = hashlib.sha256(state.encode()).hexdigest()
            db.execute('INSERT OR REPLACE INTO oauth_states VALUES (?,?,?,?,?)',
                       (scope, account_id, user['id'], digest, expires))
        return dict(state=state, expires_at=expires)

    def delete(self, actor, account_id):
        with self._authorized_tx(actor, account_id) as (db, _, scope, _):
            db.execute('DELETE FROM credentials WHERE scope=? AND account=?', (scope, account_id))
            db.execute('DELETE FROM oauth_states WHERE scope=? AND account=?', (scope, account_id))
            self._advance(db, scope, account_id)

    def consume_oauth(self, actor, account_id, state):
        self.consume_oauth_snapshot(actor, account_id, state)
        return {'authorized': True}

    def consume_oauth_snapshot(self, actor, account_id, state):
        """Consume state and capture prior config/revision in the same transaction.

        Internal only: snapshot includes credentials and must never reach HTTP.
        """
        with self._authorized_tx(actor, account_id) as (db, user, scope, account):
            if account['channel'] != 'gmail':
                raise ValueError('OAuth state is Gmail-only')
            if type(state) is not str or not re.fullmatch(r'[A-Za-z0-9_-]{43}', state):
                raise PermissionError('OAuth state unavailable')
            digest = hashlib.sha256(state.encode()).hexdigest()
            binding = (scope, account_id, user['id'], digest)
            row = db.execute('''SELECT expires FROM oauth_states
                WHERE scope=? AND account=? AND user_id=? AND state_hash=?''', binding).fetchone()
            if not row or row[0] <= time.time():
                raise PermissionError('OAuth state unavailable')
            db.execute('''DELETE FROM oauth_states
                WHERE scope=? AND account=? AND user_id=? AND state_hash=?''', binding)
            return self._snapshot(db, user, scope, account_id, account)

    @staticmethod
    def _revision(db, scope, account_id):
        row = db.execute('SELECT revision FROM configuration_revisions WHERE scope=? AND account=?',
                         (scope, account_id)).fetchone()
        return row[0] if row else 0

    def _advance(self, db, scope, account_id):
        revision = self._revision(db, scope, account_id) + 1
        db.execute('INSERT OR REPLACE INTO configuration_revisions VALUES (?,?,?)',
                   (scope, account_id, revision))

    def _snapshot(self, db, user, scope, account_id, account):
        row = db.execute('SELECT ciphertext FROM credentials WHERE scope=? AND account=? AND channel=?',
                         (scope, account_id, account['channel'])).fetchone()
        return dict(user_id=user['id'], scope=scope, account_id=account_id,
                    channel=account['channel'], connection_mode=account['connection_mode'],
                    revision=self._revision(db, scope, account_id),
                    config=self._decrypt(row[0], self._aad(scope, account_id, account['channel'])) if row else None)

    def _check_snapshot(self, db, actor, account_id, snapshot):
        user, scope, account = self._authorize(actor, account_id)
        if (snapshot['user_id'] != user['id'] or snapshot['scope'] != scope
                or snapshot['account_id'] != account_id or snapshot['channel'] != account['channel']
                or snapshot['connection_mode'] != account['connection_mode']
                or snapshot['revision'] != self._revision(db, scope, account_id)):
            raise PermissionError('Connector changed during setup')
        return user, scope, account

    def put_if_current(self, actor, account_id, config, snapshot):
        """Internal conditional commit: authority, revision and save share one lock."""
        if type(snapshot) is not dict:
            raise PermissionError('Connector snapshot required')
        return self._put(actor, account_id, config, snapshot)

    def snapshot(self, actor, account_id):
        """Internal authorized atomic config/revision read, never an HTTP result."""
        _, scope, account = self._authorize(actor, account_id)
        with self._tx() as db:
            user, current_scope, current_account = self._authorize(actor, account_id)
            if current_scope != scope or current_account['channel'] != account['channel']:
                raise PermissionError('Connector authority changed')
            return self._snapshot(db, user, scope, account_id, current_account)

    def check_snapshot(self, actor, account_id, snapshot):
        """Linearize a setup-only probe result against current canonical config."""
        with self._tx() as db:
            self._check_snapshot(db, actor, account_id, snapshot)

    def put(self, actor, account_id, config):
        return self._put(actor, account_id, config)

    def refresh_if_current(self, actor, account_id, config, snapshot):
        """Internal refresh CAS; return the exact saved private snapshot under lock."""
        if type(snapshot) is not dict:
            raise PermissionError('Connector snapshot required')
        return self._put(actor, account_id, config, snapshot, refreshing=True)

    def _put(self, actor, account_id, config, snapshot=None, *, refreshing=False):
        _, scope, account = self._authorize(actor, account_id)
        config = self._config(account, config)
        channel = account['channel']
        nonce = os.urandom(12)
        encrypted = nonce + self._cipher.encrypt(nonce, json.dumps(config).encode(),
                                                  self._aad(scope, account_id, channel))
        updated = time.time()
        with self._tx() as db:
            user, current_scope, current_account = self._authorize(actor, account_id)
            if current_scope != scope or current_account['channel'] != account['channel']:
                raise PermissionError('Connector authority changed')
            if snapshot is not None:
                self._check_snapshot(db, actor, account_id, snapshot)
            if refreshing:
                if (channel != 'gmail' or self._snapshot(db, user, scope, account_id, current_account) != snapshot
                        or snapshot['config'] is None or config['email'] != snapshot['config']['email']):
                    raise PermissionError('Gmail refresh binding changed')
                if config['expires_at'] <= time.time():
                    raise LookupError('Gmail refresh expired')
            db.execute('INSERT OR REPLACE INTO credentials VALUES (?,?,?,?,?)',
                       (scope, account_id, channel, encrypted, updated))
            self._advance(db, scope, account_id)
            if refreshing:
                return self._snapshot(db, user, scope, account_id, current_account)
        return dict(configured=True, channel=channel, validation='not_verified', updated_at=updated)

    def metadata(self, actor, account_id):
        _, scope, account = self._authorize(actor, account_id)
        with self._tx() as db:
            _, current_scope, current_account = self._authorize(actor, account_id)
            if current_scope != scope or current_account['channel'] != account['channel']:
                raise PermissionError('Connector authority changed')
            row = db.execute('SELECT updated FROM credentials WHERE scope=? AND account=? AND channel=?',
                             (scope, account_id, account['channel'])).fetchone()
        result = dict(configured=bool(row), channel=account['channel'], validation='not_verified')
        if row:
            result['updated_at'] = row[0]
        return result

    def read_for_ingress(self, scope, account_id, channel):
        """Internal: provider-request verification material for one account.
        The ciphertext AAD binds scope/account/channel, so a mismatched scope
        cannot decrypt another tenant's record. Never exposed over HTTP."""
        with self._tx() as db:
            row = db.execute('SELECT ciphertext FROM credentials WHERE scope=? AND account=? AND channel=?',
                             (scope, account_id, channel)).fetchone()
        if not row:
            raise LookupError('Credential unavailable')
        return self._decrypt(row[0], self._aad(scope, account_id, channel))

    def read_for_transport(self, actor, account_id):
        """Internal raw config; HTTP exposure forbidden; coordinator lease required."""
        _, scope, account = self._authorize(actor, account_id)
        with self._tx() as db:
            _, current_scope, current_account = self._authorize(actor, account_id)
            if current_scope != scope or current_account['channel'] != account['channel']:
                raise PermissionError('Connector authority changed')
            row = db.execute('SELECT ciphertext FROM credentials WHERE scope=? AND account=? AND channel=?',
                             (scope, account_id, account['channel'])).fetchone()
        if not row:
            raise LookupError('Credential unavailable')
        blob = row[0]
        return self._decrypt(blob, self._aad(scope, account_id, account['channel']))
