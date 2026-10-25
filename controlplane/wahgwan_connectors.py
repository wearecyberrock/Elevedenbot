"""Optional STAGED connector setup authority; never enabled by deployment.

Trusted constructor supplies the private ConnectorVault (with canonical user and
HubStore ownership resolvers). No environment discovery, provider fallback or
browser-selected network destinations. Probe authority is setup-only, not a send
lease. No send/receipt/lease or raw-credential HTTP interface exists here.

STAGED HTTP contract under /v1/wahgwan/accounts/{id}:
  GET connection: safe metadata only; saved does not mean connected.
  POST credentials: strict {credential:{...}}, owned WhatsApp Cloud only.
  POST verify: empty object; explicit selected Cloud profile probe, no send.
  POST oauth/start: empty object; owned Gmail, fixed operator OAuth app.
  POST oauth/complete: strict {state,code}; single-use state, exchange/profile,
    encrypted save; does not provide a browser callback landing page.
  POST disconnect: empty object; local credentials/states only, not provider
    revocation and not deletion of accounts, messages or legacy sessions.

Application must receive this manager through trusted constructor injection;
production deployment does not enable it. All POST routes retain canonical
session, exact Host/Origin and bounded JSON checks. No browser-supplied actor,
provider URL or raw-credential read route is supported.

Setup network I/O is fenced by persisted vault revisions and atomic conditional
save after canonical authority recheck. Probe results linearize at the same
revision check; they do not persist a connected badge. Release blockers remain
independent connector review, callback/setup UI, verified webhook ingress,
controlled egress and real provider acceptance tests.
"""

import time
import importlib.util
from pathlib import Path

# Fixed reviewed local source, not caller-selected code or installed plugins.
_spec = importlib.util.spec_from_file_location('wahgwan_connector_transports',
    Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan/transports/__init__.py')
transport = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(transport)

class ConnectorManager:
    def __init__(self, vault, *, origin, http_client=None, oauth_app=None):
        transport.validate_redirect_uri(origin + '/connector-origin-check')
        from urllib.parse import urlsplit
        parsed = urlsplit(origin)
        if parsed.path or parsed.query or parsed.fragment:
            raise ValueError('Exact server origin required')
        self.origin = origin
        self.vault = vault
        self.http_client = http_client
        self.oauth_app = None
        if oauth_app is not None:
            if type(oauth_app) is not dict or set(oauth_app) != {'client_id','client_secret','redirect_uri'}:
                raise ValueError('Exact operator OAuth application required')
            transport.checked_text(oauth_app['client_id'], 1024)
            transport.checked_text(oauth_app['client_secret'], 8192)
            transport.validate_redirect_uri(oauth_app['redirect_uri'])
            callback = urlsplit(oauth_app['redirect_uri'])
            if (callback.scheme, callback.netloc) != (parsed.scheme, parsed.netloc):
                raise ValueError('OAuth callback must belong to server origin')
            self.oauth_app = dict(oauth_app)

    def response(self, actor, method, account_id, action, body):
        if method == 'POST' and action == 'oauth/complete':
            if set(body) != {'state','code'}:
                raise ValueError('Explicit OAuth state and code required')
            transport.checked_text(body['code'], 8192)
            metadata = self.vault.metadata(actor, account_id)
            if metadata['channel'] != 'gmail':
                raise ValueError('OAuth is Gmail-only')
            if self.oauth_app is None or self.http_client is None:
                return 503, {'error': 'connector_unavailable'}
            snapshot = self.vault.consume_oauth_snapshot(actor, account_id, body['state'])
            # Existing mailbox cannot silently change on reauthorization. Disconnect
            # first to intentionally select another mailbox. No label/email guessing.
            previous = snapshot['config']
            started = int(time.time())
            try:
                tokens = transport.google_oauth_exchange_code(self.oauth_app['client_id'],
                    self.oauth_app['client_secret'], self.oauth_app['redirect_uri'], body['code'],
                    http_client=self.http_client)
                status, raw = self.http_client.request('GET', transport.GMAIL_API_HOST,
                    '/gmail/v1/users/me/profile', {'Authorization': 'Bearer ' + tokens['access_token'],
                                                'Accept': 'application/json'})
                profile = transport.parse_json_response(status, raw)
                # Constructor validates strict email/token fields, with no send or
                # additional I/O. A future send transport must verify its own profile.
                mailbox = transport.GmailTransport({'access_token': tokens['access_token'],
                    'email': profile.get('emailAddress')}, http_client=self.http_client).email
                if previous is not None and mailbox != previous['email']:
                    raise transport.TransportError('Gmail identity mismatch')
                expires_at = started + tokens['expires_in']
                if expires_at <= time.time():
                    raise transport.TransportError('OAuth grant expired during setup')
            except (transport.TransportError, ValueError):
                return 503, {'error': 'connector_unavailable'}
            saved = self.vault.put_if_current(actor, account_id, {'access_token': tokens['access_token'],
                'refresh_token': tokens['refresh_token'], 'email': mailbox, 'expires_at': expires_at}, snapshot)
            result = {'connection': dict(saved, status='configured')}
            result['verification'] = {'status': 'verified', 'email': mailbox}
            return 200, result
        if method == 'POST' and action == 'oauth/start':
            if body:
                raise ValueError('OAuth start takes no fields')
            metadata = self.vault.metadata(actor, account_id)
            if metadata['channel'] != 'gmail':
                raise ValueError('OAuth is Gmail-only')
            if self.oauth_app is None:
                return 503, {'error': 'connector_unavailable'}
            pending = self.vault.begin_oauth(actor, account_id)
            url = transport.google_oauth_authorization_url(self.oauth_app['client_id'],
                self.oauth_app['redirect_uri'], pending['state'])
            return 200, {'oauth': {'authorization_url': url, 'expires_at': pending['expires_at']}}
        if method == 'POST' and action == 'verify':
            if body:
                raise ValueError('Verify takes no fields')
            snapshot = self.vault.snapshot(actor, account_id)
            if snapshot['channel'] != 'whatsapp':
                raise ValueError('Explicit verification is Cloud-only')
            if self.http_client is None:
                return 503, {'error': 'connector_unavailable'}
            config = snapshot['config']
            if config is None:
                raise LookupError('Credential unavailable')
            client = transport.WhatsAppCloudTransport({key: config[key] for key in
                ('access_token','phone_number_id','graph_version')}, http_client=self.http_client)
            try:
                result = client.verify_connection()
            except transport.TransportError:
                return 503, {'error': 'connector_unavailable'}
            self.vault.check_snapshot(actor, account_id, snapshot)
            return 200, {'verification': result}
        if method == 'POST' and action == 'credentials':
            if set(body) != {'credential'}:
                raise ValueError('Explicit credential object required')
            metadata = self.vault.metadata(actor, account_id)
            if metadata['channel'] != 'whatsapp':
                raise ValueError('Gmail requires reviewed OAuth completion')
            # Validate exactly the transport subset; vault validates optional secrets.
            config = body['credential']
            if type(config) is not dict:
                raise ValueError('Credential must be an object')
            transport.WhatsAppCloudTransport({key: config[key] for key in
                                    ('access_token','phone_number_id','graph_version')})
            self.vault.put(actor, account_id, config)
            return self.response(actor, 'GET', account_id, 'connection', {})
        if method == 'POST' and action == 'disconnect':
            if body:
                raise ValueError('Disconnect takes no fields')
            self.vault.delete(actor, account_id)
            return self.response(actor, 'GET', account_id, 'connection', {})
        if method == 'GET' and action == 'connection':
            result = self.vault.metadata(actor, account_id)
            result['status'] = 'configured' if result['configured'] else 'disconnected'
            return 200, {'connection': result}
        return 404, {'error': 'not_found'}
