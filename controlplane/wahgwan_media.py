"""STAGED inbound media fetcher; never started by deployment.

One run_once() call downloads at most one pending WhatsApp attachment:
Graph media metadata (id must match, declared size bounded) -> the returned
URL only if it is HTTPS on Meta's media host -> bytes handed to the hub, which
verifies type signature, size and provider hash before keeping them.
Any failure is recorded explicitly and not retried.
"""
from contextlib import contextmanager
from urllib.parse import quote, urlsplit

from storage import Store

from wahgwan_connectors import transport


class MediaFetcher:
    def __init__(self, hub, vault, *, http_client=None):
        self.hub = hub
        self.vault = vault
        self.http = http_client or transport.HTTPClient()

    @contextmanager
    def _commit_authority(self, actor, account_id, snapshot):
        # Supported canonical Store resolver only. A callback-only identity
        # source cannot give a SQLite revocation fence; fail closed, not precheck.
        store = getattr(self.vault.resolve_user, '__self__', None)
        if (not isinstance(store, Store) or self.vault.resolve_user != store.user
                or self.hub.resolve_user != store.user):
            raise PermissionError('Atomic media authority unavailable')
        # Global order: identity -> vault -> hub. Never use vault._authorize
        # under the hub lock: its account resolver starts another hub tx.
        with store.db() as identity:
            identity.execute('BEGIN IMMEDIATE')
            with self.vault._tx() as credentials:
                def check(db):
                    user = store.user(actor['id'])
                    scope, account = self.hub._ingress_account(db, account_id, 'whatsapp')
                    if self.hub._user_scope(user) != scope:
                        raise PermissionError('Media authority changed')
                    current = self.vault._snapshot(credentials, user, scope, account_id, account)
                    if not snapshot.get('config') or current != snapshot:
                        raise PermissionError('Media credential changed')
                yield check

    def run_once(self, actor, account_id):
        try:
            snapshot = self.vault.snapshot(actor, account_id)
            claim = self.hub.claim_media(account_id, actor=actor, scope=snapshot['scope'])
        except (PermissionError, LookupError, StopIteration):
            return dict(outcome='credential_unavailable')
        if not claim:
            return None
        message_id, index, media_id = claim['item']
        fail = lambda reason: (self.hub.fail_media(account_id, message_id, index, reason, claim_token=claim['token']), dict(message_id=message_id, outcome=reason))[1]
        try:
            if getattr(self.http, 'broker_only', False):
                snapshot = self.http.media_snapshot(actor, account_id, claim)
            config = snapshot['config']
            token, version = config['access_token'], config['graph_version']
        except (LookupError, PermissionError, TypeError, KeyError, transport.TransportError):
            return fail('credential_unavailable')
        headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json'}
        limit = self.hub.max_media_bytes
        try:
            status, body = self.http.request('GET', transport.FACEBOOK_GRAPH_HOST, '/' + version + '/' + quote(media_id, safe=''), headers)
            meta = transport.parse_json_response(status, body)
            if not isinstance(meta.get('url'), str):
                return fail('download_failed')
            url = urlsplit(meta['url'])
            size = meta.get('file_size')
            if meta.get('id') != media_id:
                return fail('download_failed')
            if type(size) is int and size > limit:
                return fail('too_large')
            if url.scheme != 'https' or url.hostname != transport.WHATSAPP_MEDIA_HOST or url.port or url.username:
                return fail('download_failed')
            status, data = self.http.request('GET', transport.WHATSAPP_MEDIA_HOST, url.path + ('?' + url.query if url.query else ''),
                                             {'Authorization': 'Bearer ' + token}, max_bytes=limit)
            if status != 200:
                return fail('download_failed')
        except (ValueError, TypeError):
            return fail('download_failed')
        except transport.TransportError as error:
            return fail('too_large' if 'size' in error.message else 'download_failed')
        try:
            self.hub.store_media(account_id, message_id, index, data, meta.get('mime_type'),
                                 authority=lambda: self._commit_authority(actor, account_id, snapshot), claim_token=claim['token'])
        except (PermissionError, LookupError):
            return fail('credential_unavailable')
        except ValueError as error:
            return fail('hash_mismatch' if 'hash' in str(error) else 'too_large' if 'size' in str(error) else 'type_mismatch')
        return dict(message_id=message_id, outcome='stored')
