"""STAGED inbound media fetcher; never started by deployment.

One run_once() call downloads at most one pending WhatsApp attachment:
Graph media metadata (id must match, declared size bounded) -> the returned
URL only if it is HTTPS on Meta's media host -> bytes handed to the hub, which
verifies type signature, size and provider hash before keeping them.
Any failure is recorded explicitly and not retried.
"""
from urllib.parse import quote, urlsplit

from wahgwan_connectors import transport


class MediaFetcher:
    def __init__(self, hub, vault, *, http_client=None):
        self.hub = hub
        self.vault = vault
        self.http = http_client or transport.HTTPClient()

    def run_once(self, actor, account_id):
        pending = self.hub.pending_media(account_id, limit=1)
        if not pending:
            return None
        message_id, index, media_id = pending[0]
        fail = lambda reason: (self.hub.fail_media(account_id, message_id, index, reason), dict(message_id=message_id, outcome=reason))[1]
        try:
            config = self.vault.snapshot(actor, account_id)['config']
            token, version = config['access_token'], config['graph_version']
        except (LookupError, PermissionError, TypeError, KeyError):
            return fail('credential_unavailable')
        headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json'}
        limit = self.hub.max_media_bytes
        try:
            status, body = self.http.request('GET', transport.FACEBOOK_GRAPH_HOST, '/' + version + '/' + quote(media_id, safe=''), headers)
            meta = transport.parse_json_response(status, body)
            url = urlsplit(meta.get('url') or '')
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
        except transport.TransportError as error:
            return fail('too_large' if 'size' in error.message else 'download_failed')
        try:
            self.hub.store_media(account_id, message_id, index, data, meta.get('mime_type'))
        except ValueError as error:
            return fail('hash_mismatch' if 'hash' in str(error) else 'too_large' if 'size' in str(error) else 'type_mismatch')
        return dict(message_id=message_id, outcome='stored')
