"""Staged broker-only Cloud bridge. No discovery, activation or HTTP fallback.

TrustedBrokerBoundary lives on the server side with the hub and vault. It is NOT
an API to expose to a worker. Only CapabilityHTTP and opaque one-shot grants may
cross that boundary. Existing coordinators require private vault snapshots, so
this slice runs them in the trusted process, not in an untrusted worker.
"""
import hashlib
import json
import threading
import time
import uuid
from urllib.parse import urlsplit

from runtime import egress_broker as broker
from wahgwan_connectors import transport
from wahgwan_sender import SendCoordinator
from wahgwan_media import MediaFetcher


def _deny():
    return transport.TransportError('Broker authority denied')


class CapabilityHTTP:
    """Worker-safe: spend an existing grant; cannot issue identity or routes."""
    broker_only = True
    deadline_seconds = 20

    def __init__(self, socket_path, grant, payload, request_body=None):
        self.client = broker.Client(socket_path, grant)
        self.payload = json.loads(broker.packed(payload))
        self.request_body = request_body
        self.spent = False

    def request(self, method, host, path, headers, body=None, timeout=None, max_bytes=5242880):
        if self.spent or (method, host, path) != tuple(self.payload[k] for k in ('method', 'host', 'path')) or body != self.request_body:
            raise _deny()
        self.spent = True
        try:
            status, content_type, data = self.client.exchange(self.payload)
        except broker.DeliveryUnknown:
            raise transport.TransportError('delivery_unknown', is_uncertain=True) from None
        except broker.Denied:
            raise _deny() from None
        if len(data) > max_bytes:
            raise transport.TransportError('Response size exceeded safe limit', is_uncertain=method == 'POST')
        # Match the durable ledger's stricter provider ID contract before settle.
        if method == 'POST' and 200 <= status < 300:
            try:
                identifier = json.loads(data)['messages'][0]['id']
                if not isinstance(identifier, str) or not 1 <= len(identifier) <= 512 or not identifier.isascii() or any(ord(c) <= 32 or ord(c) == 127 for c in identifier):
                    raise ValueError()
            except Exception:
                raise transport.TransportError('delivery_unknown', is_uncertain=True) from None
        return status, data


class _LeaseHub:
    def __init__(self, boundary, http):
        self.boundary, self.http = boundary, http

    def __getattr__(self, name):
        return getattr(self.boundary.hub, name)

    def claim_send(self, actor, worker_id, lease_seconds):
        lease = self.boundary.hub.claim_send(actor, worker_id, lease_seconds)
        if lease:
            try:
                self.http.bind(lease['account_id'], lease=lease)
            except (transport.TransportError, PermissionError, LookupError):
                # Let the actual coordinator record the failed pre-send probe;
                # an unbound adapter can never issue a capability.
                self.http.binding = None
        return lease


class _ServerHTTP:
    """Trusted-only adapter: derive requests from lease/snapshot, never caller claims."""
    broker_only = True

    def media_snapshot(self, actor, account_id, claim):
        if actor != self.boundary.actor:
            raise _deny()
        self.bind(account_id, media=claim['item'], media_claim=claim['token'])
        return self.binding['snapshot']

    def __init__(self, boundary):
        self.boundary = boundary
        self.binding = None
        self.url = None

    def bind(self, account_id, *, lease=None, media=None, media_claim=None):
        b = self.boundary
        snapshot = b.vault.snapshot(b.actor, account_id)
        if snapshot['channel'] != 'whatsapp' or snapshot['connection_mode'] != 'cloud' or not snapshot['config']:
            raise _deny()
        scope = dict(tenant_id=hashlib.sha256(snapshot['scope'].encode()).hexdigest(), user_id=snapshot['user_id'], account_id=account_id,
                     context_id=lease['id'] if lease else hashlib.sha256(broker.packed(media)).hexdigest(), request_id=uuid.uuid4().hex, revision=str(snapshot['revision']))
        self.binding = dict(scope=scope, snapshot=snapshot, lease=lease, media=media, media_claim=media_claim)

    def request(self, method, host, path, headers, body=None, timeout=None, max_bytes=5242880):
        b, binding = self.boundary, self.binding
        if binding is None or not b._valid(binding):
            raise _deny()
        config = binding['snapshot']['config']
        if headers.get('Authorization') != 'Bearer ' + config['access_token']:
            raise _deny()
        credential = {k: config[k] for k in ('access_token', 'phone_number_id', 'graph_version')}
        lease = binding['lease']
        if lease:
            operation = 'cloud_send'
            expected = dict(to=lease['recipient'][1:], text=lease['text'])
            wanted = ('POST', 'graph.facebook.com', '/' + config['graph_version'] + '/' + config['phone_number_id'] + '/messages')
            request_body = json.dumps(dict(messaging_product='whatsapp', to=expected['to'], type='text', text=dict(body=expected['text']))).encode('utf-8')
        elif self.url is None:
            operation = 'cloud_media_meta'
            expected = dict(media_id=binding['media'][2])
            wanted = ('GET', 'graph.facebook.com', '/' + config['graph_version'] + '/' + expected['media_id'])
            request_body = None
        else:
            operation = 'cloud_media_download'
            expected = dict(url=self.url)
            url = urlsplit(self.url)
            wanted = ('GET', url.netloc, url.path + '?' + url.query)
            credential = dict(access_token=config['access_token'])
            request_body = None
        if (method, host, path) != wanted or body != request_body:
            raise _deny()
        payload = dict(method=wanted[0], host=wanted[1], path=wanted[2], body=expected)
        key = binding['scope']['request_id']
        b.bindings[key] = binding
        try:
            grant = b.authority.issue(binding['scope'], operation, credential, expected=expected)
            result = CapabilityHTTP(b.socket_path, grant, payload, request_body).request(method, host, path, {}, body, max_bytes=max_bytes)
        except broker.Denied:
            raise _deny() from None
        finally:
            b.bindings.pop(key, None)
        if operation == 'cloud_media_meta':
            meta = transport.parse_json_response(*result)
            if meta.get('id') != binding['media'][2] or not isinstance(meta.get('url'), str):
                raise _deny()
            # Keep exact broker-returned URL. Download issuance never accepts a
            # worker URL, even a different allowlisted lookaside URL.
            self.url = meta['url']
        return result


class TrustedBrokerBoundary:
    """Explicit trusted server construction only; never loaded by deployment.

    sender must be explicitly supplied by trusted bootstrap (offline tests use a
    fake). actor_id is configured there, never accepted from request payloads.
    Serial calls only; each scope check re-resolves through the real vault/hub.
    """
    def __init__(self, hub, vault, *, actor_id, socket_path, sender):
        if not callable(sender):
            raise ValueError('Explicit trusted broker sender required')
        self.hub, self.vault = hub, vault
        self.actor = {'id': actor_id}
        self.socket_path = socket_path
        self.bindings = {}
        self.lock = threading.Lock()
        self.authority = broker.Authority(check=self._check, sender=sender)

    def _valid(self, binding):
        try:
            snapshot = binding['snapshot']
            if self.vault.snapshot(self.actor, snapshot['account_id']) != snapshot:
                return False
            lease = binding['lease']
            if lease:
                with self.hub._tx() as db:
                    self.hub._dispatch_scope(self.actor, snapshot['scope'])
                    row = self.hub._lease(db, snapshot['scope'], lease['lease_token'])
                    data = self.hub._delivery(row)
                    return (row['status'] == 'sending' and row['lease_until'] > time.time() and
                            all(data[k] == lease[k] for k in ('id', 'message_id', 'bot_id', 'account_id', 'channel', 'connection_mode', 'recipient', 'text', 'conversation_id')))
            if binding.get('media_claim'):
                return self.hub.media_claim_current(snapshot['account_id'], binding['media'], binding['media_claim'])
            return binding['media'] in self.hub.pending_media(snapshot['account_id'], limit=1)
        except (PermissionError, LookupError, ValueError, StopIteration):
            return False

    def _check(self, scope):
        binding = self.bindings.get(scope['request_id'])
        return bool(binding and binding['scope'] == scope and self._valid(binding))

    def send_once(self):
        with self.lock:
            http = _ServerHTTP(self)
            return SendCoordinator(_LeaseHub(self, http), self.vault, worker_id='broker-bridge', http_client=http).run_once(self.actor)

    def media_once(self, account_id):
        with self.lock:
            http = _ServerHTTP(self)
            return MediaFetcher(self.hub, self.vault, http_client=http).run_once(self.actor, account_id)


def build_adapter(*, trusted_boundary=None):
    """No default issuer, owner credentials, plugin discovery or direct HTTP."""
    if not isinstance(trusted_boundary, TrustedBrokerBoundary):
        raise ValueError('Explicit trusted server-owned issuance boundary required')
    return trusted_boundary
