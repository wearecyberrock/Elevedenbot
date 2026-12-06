"""New Wah Gwan local hub core; no legacy state or upstream code imported.
Conceptual credits: Nous Research Hermes native messaging, Wah Gwan Bot
multi-session UX, and channel/bot separation (design studied clean-room, docs/langbot-study).
"""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import sqlite3
import stat
import time
import uuid


class ConflictError(ValueError):
    status = 409


class CapacityError(ValueError):
    status = 429


from .dispatch import DispatchMethods
from .webchat import WebchatMethods
from .team import TeamMethods
from .config import ConfigMethods
from .ingress import IngressMethods
from .holding import HoldingMethods
from .media import MediaMethods
from .customers import CustomerMethods
from .policy import PolicyMethods
from .system import SystemMethods
from .engine_state import EngineStateMethods
from .legacy import LegacyImportMethods
from .linked import LinkedMethods
from .helpdesk import HelpdeskMethods

# Windows (Assimilis Desktop) has no O_NOFOLLOW; O_BINARY keeps bytes untranslated there. Both are 0 elsewhere.
_NOFOLLOW = getattr(os, 'O_NOFOLLOW', 0)
_BINARY = getattr(os, 'O_BINARY', 0)

class HubStore(WebchatMethods, DispatchMethods, TeamMethods, ConfigMethods, IngressMethods, HoldingMethods, MediaMethods, CustomerMethods, PolicyMethods, SystemMethods, EngineStateMethods, LegacyImportMethods, LinkedMethods, HelpdeskMethods):
    def __init__(self, root, resolve_user, *, has_credential=None, max_accounts=64, max_bots=256,
                 max_pending=256, max_payload_bytes=65536, max_inbound_per_hour=3600,
                 max_active_per_scope=4, max_active_per_account=1):
        if type(max_active_per_scope) is not int or not 1 <= max_active_per_scope <= 64 or type(max_active_per_account) is not int or not 1 <= max_active_per_account <= max_active_per_scope:
            raise ValueError('Invalid active dispatch bounds')
        self.dispatch_capacity = dict(scope=max_active_per_scope, account=max_active_per_account)
        self.capacity = dict(max_accounts=max_accounts, max_bots=max_bots,
                             max_pending=max_pending, max_payload_bytes=max_payload_bytes,
                             max_inbound_per_hour=max_inbound_per_hour)
        if any(type(value) is not int or value < 1 for value in self.capacity.values()):
            raise ValueError('Capacity limits must be positive integers')
        self.root = Path(os.path.abspath(root))
        self.resolve_user = resolve_user
        self.has_credential = has_credential
        self._safe_paths()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._safe_paths()
        self.root.chmod(0o700, follow_symlinks=False)
        self.path = self.root / 'hub.sqlite3'
        fd = os.open(self.path, os.O_CREAT | os.O_RDWR | _NOFOLLOW, 0o600)
        try:
            os.fchmod(fd, 0o600)
        finally:
            os.close(fd)
        with self._tx() as db:
            db.execute('CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, scope TEXT NOT NULL, data TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS bots (id TEXT PRIMARY KEY, scope TEXT NOT NULL, account_id TEXT NOT NULL, data TEXT NOT NULL)')
            db.execute('''CREATE TABLE IF NOT EXISTS messages (
                seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
                scope TEXT NOT NULL, account_id TEXT NOT NULL,
                conversation_id TEXT NOT NULL, event_id TEXT NOT NULL,
                payload TEXT NOT NULL, data TEXT NOT NULL,
                UNIQUE(scope, account_id, conversation_id, event_id))''')
            self._dispatch_init(db)
            self._team_init(db)
            self._config_init(db)
            self._ingress_init(db)
            self._customers_init(db)
            self._policy_init(db)
            self._engine_init(db)
            self._linked_init(db)
            self._helpdesk_init(db)

    def _safe_paths(self):
        for path in (*reversed(self.root.parents), self.root):
            try:
                info = path.lstat()
            except FileNotFoundError:
                continue
            if not stat.S_ISDIR(info.st_mode):
                raise ValueError('Storage path must be a real directory without symlinks')
        for suffix in ('', '-journal', '-wal', '-shm'):
            path = self.root / ('hub.sqlite3' + suffix)
            try:
                info = path.lstat()
            except FileNotFoundError:
                continue
            # A journal SQLite is deleting right now has no links; only extra links are a risk.
            if not stat.S_ISREG(info.st_mode) or info.st_nlink > 1:
                raise ValueError('Database files must be regular private files without links')

    @contextmanager
    def _tx(self):
        self._safe_paths()
        db = sqlite3.connect(self.path, timeout=30)
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def _identity(self, actor):
        if not isinstance(actor, dict) or not isinstance(actor.get('id'), str) or not actor['id']:
            raise PermissionError('Authenticated identity required')
        user = self.resolve_user(actor['id'])
        if not user or user.get('enabled') is not True:
            raise PermissionError('Account unavailable')
        return user

    def _scope(self, actor):
        return self._user_scope(self._identity(actor))

    @staticmethod
    def _user_scope(user):
        role = user.get('role')
        if role in ('developer', 'admin'):
            return json.dumps(['personal', user['id']])
        if role == 'client' and user.get('tenant_id'):
            return json.dumps(['business', user['tenant_id']])
        raise PermissionError('No authorized scope')

    @staticmethod
    def _fields(data, required, optional=()):
        if not isinstance(data, dict) or not set(required) <= data.keys() or data.keys() - set(required) - set(optional):
            raise ValueError('Unknown or missing metadata fields; credentials prohibited')

    @staticmethod
    def _text(value, maximum=256, empty=False):
        if not isinstance(value, str) or len(value) > maximum or (not empty and not value.strip()):
            raise ValueError('Invalid metadata text')
        return value

    @staticmethod
    def _pending_count(db, scope):
        # Retain original metadata/idempotency rows, but release admission slots
        # after a terminal explicit operation. Unproposed preview rows still count;
        # verified inbound is bounded by its own hourly rate and retention instead.
        return db.execute('''SELECT COUNT(*) FROM messages m WHERE m.scope=?
            AND COALESCE(json_extract(m.data,'$.origin'),'') != 'inbound'
            AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.scope=m.scope
            AND o.message_id=m.id AND o.status IN
            ('provider_accepted','sent','delivered','read','failed','cancelled','delivery_unknown',
             'confirmed_delivered','confirmed_not_delivered'))''', (scope,)).fetchone()[0]

    @staticmethod
    def _handoff(db, scope, bot_id, conversation_id):
        row = db.execute('SELECT data FROM handoffs WHERE scope=? AND bot_id=? AND conversation_id=?',
                         (scope, bot_id, conversation_id)).fetchone()
        return json.loads(row[0]) if row else None

    def _outbound_full(self, db, scope):
        return db.execute("SELECT COUNT(*) FROM outbox WHERE scope=? AND status IN ('pending_approval','approved','leased','sending')",
                          (scope,)).fetchone()[0] >= self.capacity['max_pending']

    def _budget(self, db, scope, table, limit):
        # Table names are internal constants, never user input.
        count = self._pending_count(db, scope) if table == 'messages' else db.execute(f'SELECT COUNT(*) FROM {table} WHERE scope=?', (scope,)).fetchone()[0]
        if count >= self.capacity[limit]:
            raise CapacityError('Scope capacity reached: ' + limit)

    def _payload(self, data):
        payload = json.dumps(data, sort_keys=True, separators=(',', ':'), ensure_ascii=True)
        if len(payload.encode('utf-8')) > self.capacity['max_payload_bytes']:
            raise CapacityError('Metadata payload capacity reached')
        return payload

    def create_account(self, actor, data):
        scope = self._scope(actor)
        self._fields(data, ('label', 'channel', 'connection_mode'))
        self._text(data['label'])
        channels = ('whatsapp', 'telegram', 'discord', 'slack', 'email', 'gmail', 'signal', 'matrix', 'teams', 'webchat')
        if data['channel'] not in channels or data['connection_mode'] not in (('cloud', 'qr') if data['channel'] == 'whatsapp' else (('oauth',) if data['channel'] == 'gmail' else ('native', 'api'))):
            raise ValueError('Unsupported channel or connection mode')
        result = dict(data, id=uuid.uuid4().hex, connection_status='not_connected')
        self._payload(data)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            self._budget(db, scope, 'accounts', 'max_accounts')
            db.execute('INSERT INTO accounts VALUES (?,?,?)', (result['id'], scope, json.dumps(result)))
        return result

    @staticmethod
    def _account(db, scope, account_id):
        if not isinstance(account_id, str) or not db.execute('SELECT 1 FROM accounts WHERE scope=? AND id=?', (scope, account_id)).fetchone():
            raise LookupError('Account unavailable')

    def create_bot(self, actor, data):
        scope = self._scope(actor)
        self._fields(data, ('label', 'account_id', 'playbook'))
        self._text(data['label'])
        self._text(data['playbook'], 65536, empty=True)
        result = dict(data, id=uuid.uuid4().hex)
        self._payload(data)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            self._account(db, scope, data['account_id'])
            self._budget(db, scope, 'bots', 'max_bots')
            db.execute('INSERT INTO bots VALUES (?,?,?,?)', (result['id'], scope, data['account_id'], json.dumps(result)))
        return result

    def bots(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            return [json.loads(row[0]) for row in db.execute('SELECT data FROM bots WHERE scope=? ORDER BY rowid', (scope,))]

    def enqueue(self, actor, data):
        scope = self._scope(actor)
        self._fields(data, ('account_id', 'bot_id', 'conversation_id', 'event_id', 'text'), ('attachments',))
        for field in ('account_id', 'bot_id', 'conversation_id', 'event_id'):
            self._text(data[field])
        if data['event_id'].startswith('human:'):
            raise ValueError('Reserved event namespace')
        self._text(data['text'], 65536, empty=True)
        attachments = data.get('attachments', [])
        if not isinstance(attachments, list) or len(attachments) > 16:
            raise ValueError('At most 16 attachment metadata records required')
        for attachment in attachments:
            self._fields(attachment, ('name', 'media_type', 'size'))
            self._text(attachment['name'])
            self._text(attachment['media_type'], 128)
            if type(attachment['size']) is not int or not 0 <= attachment['size'] <= 1073741824:
                raise ValueError('Invalid attachment size')
        normalized = dict(data, attachments=attachments)
        payload = self._payload(normalized)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            self._account(db, scope, data['account_id'])
            if not db.execute('SELECT 1 FROM bots WHERE scope=? AND id=? AND account_id=?', (scope, data['bot_id'], data['account_id'])).fetchone():
                raise LookupError('Bot unavailable')
            key = (scope, data['account_id'], data['conversation_id'], data['event_id'])
            existing = db.execute('SELECT payload,data FROM messages WHERE scope=? AND account_id=? AND conversation_id=? AND event_id=?', key).fetchone()
            if existing:
                if existing[0] != payload:
                    raise ConflictError('Idempotency key has different payload')
                return json.loads(existing[1])
            self._budget(db, scope, 'messages', 'max_pending')
            result = dict(normalized, id=uuid.uuid4().hex, status='queued_local', created_at=time.time())
            db.execute('INSERT INTO messages (id,scope,account_id,conversation_id,event_id,payload,data) VALUES (?,?,?,?,?,?,?)', (result['id'], *key, payload, json.dumps(result)))
            return result

    def messages(self, actor, account_id=None):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            if account_id is not None:
                self._account(db, scope, account_id)
                rows = db.execute('SELECT data FROM messages WHERE scope=? AND account_id=? ORDER BY seq', (scope, account_id))
            else:
                rows = db.execute('SELECT data FROM messages WHERE scope=? ORDER BY seq', (scope,))
            return [json.loads(row[0]) for row in rows]

    def status(self, actor):
        user = self._identity(actor)
        scope = None if user.get('role') == 'staff' else self._user_scope(user)
        count = linked = 0
        if scope is not None:
            with self._tx() as db:
                self._dispatch_scope(actor, scope)
                count = self._pending_count(db, scope)
                # Only a linked phone the link service reported as connected counts.
                linked = db.execute("SELECT COUNT(*) FROM link_state WHERE scope=? AND state='connected'", (scope,)).fetchone()[0]
        return dict(transports_active=linked, customer_runtime_available=linked > 0,
                    queue_count=count, scope_access=scope is not None,
                    capacity=dict(self.capacity), capacity_basis='configured_not_benchmarked')

    def accounts(self, actor):
        scope = self._scope(actor)
        with self._tx() as db:
            self._dispatch_scope(actor, scope)
            return [json.loads(row[0]) for row in db.execute('SELECT data FROM accounts WHERE scope=? ORDER BY rowid', (scope,))]
