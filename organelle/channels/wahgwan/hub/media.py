"""Inbound media as tenant-scoped, content-addressed blobs.

A blob path is derived only from the scope and the verified SHA-256 of the
bytes, never from provider ids, filenames or URLs. Bytes must match the
declared type's signature, a size bound and the provider-supplied hash before
they are kept. Caption and media stay one message (one customer turn).
"""
from contextlib import contextmanager, nullcontext
import base64
import hashlib
import json
import os
import uuid
from typing import Any

# Windows (Assimilis Desktop) has no O_NOFOLLOW; O_BINARY keeps bytes untranslated there. Both are 0 elsewhere.
_NOFOLLOW = getattr(os, 'O_NOFOLLOW', 0)
_BINARY = getattr(os, 'O_BINARY', 0)

# Supported inbound types and their leading signatures.
SIGNATURES = {
    'image/jpeg': (b'\xff\xd8\xff',),
    'image/png': (b'\x89PNG\r\n\x1a\n',),
    'image/webp': (b'RIFF',),
    'application/pdf': (b'%PDF-',),
    'audio/ogg': (b'OggS',),
}
KINDS = ('image', 'document', 'audio')
FAILURES = ('download_failed', 'too_large', 'type_mismatch', 'hash_mismatch', 'credential_unavailable')


def normalize_type(value):
    return str(value or '').split(';')[0].strip().lower()


class MediaMethods:
    root: Any
    _tx: Any
    _desk_scope: Any
    _team_bot: Any
    _scope: Any
    _ingress_account: Any
    max_media_bytes = 16 * 1024 * 1024

    @staticmethod
    def _attachment(kind, media):
        media_type = normalize_type(media.get('mime_type'))
        supported = kind in KINDS and media_type in SIGNATURES and isinstance(media.get('id'), str) and 1 <= len(media['id']) <= 256
        return dict(kind=kind, media_type=media_type[:128],
                    provider_media_id=media.get('id') if supported else None,
                    provider_sha256=media.get('sha256') if isinstance(media.get('sha256'), str) else None,
                    status='pending' if supported else 'unsupported', size=None, sha256=None)

    def _blob_path(self, scope, digest):
        directory = self.root / 'media' / hashlib.sha256(scope.encode()).hexdigest()[:32]
        return directory, directory / digest

    @staticmethod
    def _message(db, scope, account_id, message_id):
        row = db.execute('SELECT data FROM messages WHERE scope=? AND account_id=? AND id=?', (scope, account_id, message_id)).fetchone()
        if not row:
            raise LookupError('Message unavailable')
        return json.loads(row[0])

    @staticmethod
    def _claim_token(db, message_id, index):
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='media_claims'").fetchone():
            return None
        row = db.execute('SELECT token FROM media_claims WHERE message_id=? AND attachment_index=?', (message_id, index)).fetchone()
        return row[0] if row else None

    def claim_media(self, account_id, *, actor=None, scope=None):
        """Durable one-shot ownership. No automatic expiry/retry after crashes."""
        with self._tx() as db:
            current_scope, _ = self._ingress_account(db, account_id, 'whatsapp')
            if actor is not None:
                self._dispatch_scope(actor, scope)
                if scope != current_scope:
                    raise PermissionError('Media account authority changed')
            scope = current_scope
            db.execute('''CREATE TABLE IF NOT EXISTS media_claims (
                message_id TEXT NOT NULL, attachment_index INTEGER NOT NULL,
                token TEXT NOT NULL UNIQUE, PRIMARY KEY(message_id,attachment_index))''')
            for row in db.execute('SELECT data FROM messages WHERE scope=? AND account_id=? ORDER BY seq', (scope, account_id)):
                message = json.loads(row[0])
                for index, attachment in enumerate(message.get('attachments', [])):
                    if attachment.get('status') == 'pending' and not self._claim_token(db, message['id'], index):
                        token = uuid.uuid4().hex
                        db.execute('INSERT INTO media_claims VALUES (?,?,?)', (message['id'], index, token))
                        return dict(item=(message['id'], index, attachment['provider_media_id']), token=token)
        return None

    def media_claim_current(self, account_id, item, token):
        from . import ConflictError
        try:
            with self._tx() as db:
                _, _, attachment = self._pending(db, account_id, item[0], item[1], claim_token=token)
                return attachment['provider_media_id'] == item[2]
        except (ConflictError, LookupError):
            return False

    def pending_media(self, account_id, limit=10):
        """Internal: (message id, index, provider media id) awaiting download."""
        with self._tx() as db:
            scope, _ = self._ingress_account(db, account_id, 'whatsapp')
            rows = db.execute('SELECT data FROM messages WHERE scope=? AND account_id=? ORDER BY seq', (scope, account_id))
            found = []
            for data in (json.loads(row[0]) for row in rows):
                for index, attachment in enumerate(data.get('attachments', [])):
                    if attachment.get('status') == 'pending' and not self._claim_token(db, data['id'], index):
                        found.append((data['id'], index, attachment['provider_media_id']))
            return found[:limit]

    def _pending(self, db, account_id, message_id, index, *, claim_token=None):
        from . import ConflictError
        scope, _ = self._ingress_account(db, account_id, 'whatsapp')
        message = self._message(db, scope, account_id, message_id)
        attachments = message.get('attachments', [])
        if type(index) is not int or not 0 <= index < len(attachments):
            raise LookupError('Attachment unavailable')
        if attachments[index].get('status') != 'pending':
            raise ConflictError('Attachment already settled')
        if self._claim_token(db, message_id, index) != claim_token:
            raise ConflictError('Attachment claim unavailable')
        return scope, message, attachments[index]

    def _save_message(self, db, scope, message):
        db.execute('UPDATE messages SET data=? WHERE scope=? AND id=?', (json.dumps(message), scope, message['id']))

    @contextmanager
    def _media_commit_tx(self, authority):
        # The authority context holds canonical identity and credential write
        # locks until AFTER the hub transaction commits. Check after lock wait.
        with authority() if authority else nullcontext(None) as check:
            with self._tx() as db:
                if check:
                    check(db)
                yield db

    def store_media(self, account_id, message_id, index, data, media_type, *, authority=None, claim_token=None):
        """Internal offline API; transports must supply a commit authority fence."""
        if claim_token is not None and authority is None:
            raise PermissionError('Claimed media requires commit authority')
        if not isinstance(data, bytes) or not 0 < len(data) <= self.max_media_bytes:
            raise ValueError('Media size outside the allowed bound')
        media_type = normalize_type(media_type)
        digest = hashlib.sha256(data).digest()
        with self._media_commit_tx(authority) as db:
            scope, message, attachment = self._pending(db, account_id, message_id, index, claim_token=claim_token)
            if media_type != attachment['media_type'] or not data.startswith(SIGNATURES[media_type]):
                raise ValueError('Media bytes do not match the declared type')
            if attachment['provider_sha256'] not in (digest.hex(), base64.b64encode(digest).decode()):
                raise ValueError('Media bytes do not match the provider hash')
            directory, path = self._blob_path(scope, digest.hex())
            directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            if directory.is_symlink() or not directory.is_dir():
                raise ValueError('Media storage must be a real directory')
            if not path.exists():
                temporary = directory / ('.' + digest.hex() + '.tmp')
                fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | _NOFOLLOW | _BINARY, 0o600)
                with os.fdopen(fd, 'wb') as stream:
                    stream.write(data)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(temporary, path)
            attachment.update(status='stored', size=len(data), sha256=digest.hex())
            self._save_message(db, scope, message)
            return dict(attachment)

    def fail_media(self, account_id, message_id, index, reason, *, claim_token=None):
        """Internal: record an explicit, non-retried media failure."""
        if reason not in FAILURES:
            raise ValueError('Unknown media failure')
        with self._tx() as db:
            scope, message, attachment = self._pending(db, account_id, message_id, index, claim_token=claim_token)
            attachment.update(status='failed', failure=reason)
            self._save_message(db, scope, message)

    def _readable_message(self, db, actor, message_id):
        scope = self._desk_scope(actor)
        row = db.execute('SELECT data FROM messages WHERE scope=? AND id=?', (scope, message_id)).fetchone()
        if not row:
            raise LookupError('Message unavailable')
        message = json.loads(row[0])
        # Staff need a current grant for the routed bot; owners pass through.
        if not message.get('bot_id'):
            self._scope(actor)
        else:
            self._team_bot(db, actor, scope, message['bot_id'])
        return scope, message

    def media_blob(self, actor, message_id, index):
        from . import ConflictError
        with self._tx() as db:
            scope, message = self._readable_message(db, actor, message_id)
        attachments = message.get('attachments', [])
        if type(index) is not int or not 0 <= index < len(attachments):
            raise LookupError('Attachment unavailable')
        attachment = attachments[index]
        if attachment.get('status') != 'stored':
            raise ConflictError('Attachment not available')
        _, path = self._blob_path(scope, attachment['sha256'])
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != attachment['sha256']:
            raise ValueError('Stored media failed integrity check')
        return attachment['media_type'], data

    def turn_input(self, actor, message_id):
        """One customer turn: text plus verified media references, or not ready."""
        from . import ConflictError
        with self._tx() as db:
            _, message = self._readable_message(db, actor, message_id)
        attachments = message.get('attachments', [])
        if any(a.get('status') == 'pending' for a in attachments):
            raise ConflictError('Media not ready')
        return dict(message_id=message['id'], text=message.get('text', ''),
                    attachments=[{key: a[key] for key in ('kind', 'media_type', 'sha256', 'size')} for a in attachments if a.get('status') == 'stored'],
                    unavailable=[dict(kind=a.get('kind'), status=a.get('status')) for a in attachments if a.get('status') != 'stored'])
