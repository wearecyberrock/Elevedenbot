"""OFFLINE/STAGED Gmail refresh seam; no routes, environment discovery or retries.

Only trusted server construction may supply app credentials and an HTTP client.
Never expose refresh(), its credential snapshot or the injected client to HTTP.
Production broker integration/activation requires separate owner approval.
"""
import json
import time
from urllib.parse import urlencode

from wahgwan_connectors import transport

MAX_REFRESH_BYTES = 32768


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON field')
        result[key] = value
    return result


def _response(status, raw):
    if type(status) is not int or status != 200 or type(raw) is not bytes or len(raw) > MAX_REFRESH_BYTES:
        raise ValueError('Invalid refresh response')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=_object)


def _tokens(status, raw):
    data = _response(status, raw)
    required = {'access_token', 'token_type', 'expires_in'}
    if (type(data) is not dict or not required <= data.keys()
            or data.keys() - required - {'refresh_token', 'scope'}):
        raise ValueError('Invalid grant fields')
    transport.checked_text(data['access_token'])
    if 'refresh_token' in data:
        transport.checked_text(data['refresh_token'], 16384)
    if (data['token_type'] != 'Bearer' or type(data['expires_in']) is not int
            or not 1 <= data['expires_in'] <= 86400):
        raise ValueError('Invalid grant')
    # An omitted scope inherits the original consent; an explicit one must be
    # exactly the reviewed minimal set, never a silently broadened/reduced grant.
    if 'scope' in data:
        scope = data['scope']
        if (type(scope) is not str or len(scope) > 2048
                or sorted(scope.split(' ')) != sorted(transport.GMAIL_MINIMAL_SCOPES)):
            raise ValueError('Invalid grant scope')
    return data


class GmailRefresher:
    def __init__(self, vault, *, http_client, oauth_app):
        if (type(oauth_app) is not dict or set(oauth_app) != {'client_id', 'client_secret'}
                or not callable(getattr(http_client, 'request', None))):
            raise ValueError('Trusted OAuth app and transport required')
        transport.checked_text(oauth_app['client_id'], 1024)
        transport.checked_text(oauth_app['client_secret'], 8192)
        self.vault = vault
        self.http_client = http_client
        self.oauth_app = dict(oauth_app)

    def refresh(self, actor, account_id, snapshot):
        current = self.vault.snapshot(actor, account_id)
        if (current != snapshot or current['channel'] != 'gmail'
                or current['connection_mode'] != 'oauth' or current['config'] is None):
            raise PermissionError('Gmail refresh snapshot unavailable')
        config = current['config']
        started = int(time.time())
        try:
            status, raw = self.http_client.request('POST', transport.GOOGLE_OAUTH_TOKEN_HOST,
                '/token', {'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json'},
                body=urlencode(dict(self.oauth_app, grant_type='refresh_token',
                                    refresh_token=config['refresh_token'])).encode(),
                timeout=15, max_bytes=MAX_REFRESH_BYTES)
            tokens = _tokens(status, raw)
            client = transport.GmailTransport(dict(access_token=tokens['access_token'], email=config['email']),
                                             http_client=self.http_client)
            status, raw = self.http_client.request('GET', transport.GMAIL_API_HOST,
                '/gmail/v1/users/me/profile', {'Authorization': 'Bearer ' + client.access_token,
                                             'Accept': 'application/json'},
                timeout=15, max_bytes=MAX_REFRESH_BYTES)
            profile = _response(status, raw)
            if (type(profile) is not dict
                    or transport.checked_text(profile.get('emailAddress'), 254).lower() != client.email):
                raise ValueError('Gmail mailbox mismatch')
        except Exception:
            raise LookupError('Gmail refresh unavailable') from None
        updated = dict(config, access_token=tokens['access_token'], expires_at=started + tokens['expires_in'],
                       refresh_token=tokens.get('refresh_token', config['refresh_token']))
        return self.vault.refresh_if_current(actor, account_id, updated, snapshot)
