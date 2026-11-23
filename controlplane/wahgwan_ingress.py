"""STAGED WhatsApp Cloud webhook ingress; never enabled by deployment.

GET  /v1/wahgwan/webhooks/whatsapp/{account}: Meta subscription challenge,
     answered only when hub.verify_token matches that account's saved token.
POST /v1/wahgwan/webhooks/whatsapp/{account}: X-Hub-Signature-256 over the raw
     body with that account's saved app secret; events for any other phone
     number id are ignored. No session cookie, Origin or browser input applies.
An account without a saved app secret or verify token fails closed.
"""
import hmac
import json
import re
from urllib.parse import parse_qs

from wahgwan_connectors import transport

MAX_BODY = 1024 * 1024


class WhatsAppIngress:
    def __init__(self, hub, vault):
        self.hub = hub
        self.vault = vault

    def _config(self, account_id):
        scope, _ = self.hub.ingress_scope(account_id, 'whatsapp')
        return self.vault.read_for_ingress(scope, account_id, 'whatsapp')

    def response(self, env, account_id):
        """Returns (status, content_type, body bytes)."""
        try:
            config = self._config(account_id)
        except (LookupError, ValueError):
            return 404, 'application/json', b'{"error":"not_found"}'
        if env.get('REQUEST_METHOD') == 'GET':
            query = parse_qs(env.get('QUERY_STRING', ''), max_num_fields=8)
            mode, token, challenge = (query.get(key, [''])[0] for key in ('hub.mode', 'hub.verify_token', 'hub.challenge'))
            expected = config.get('verify_token')
            if (mode != 'subscribe' or not expected or not re.fullmatch(r'[0-9]{1,64}', challenge)
                    or not hmac.compare_digest(token.encode(), expected.encode())):
                return 403, 'application/json', b'{"error":"forbidden"}'
            return 200, 'text/plain', challenge.encode()
        if env.get('REQUEST_METHOD') != 'POST':
            return 405, 'application/json', b'{"error":"method_not_allowed"}'
        try:
            length = int(env.get('CONTENT_LENGTH', '0'))
        except ValueError:
            return 400, 'application/json', b'{"error":"invalid_request"}'
        if not 0 < length <= MAX_BODY:
            return 413, 'application/json', b'{"error":"body_too_large"}'
        raw = env['wsgi.input'].read(length)
        if not transport.verify_whatsapp_webhook(raw, env.get('HTTP_X_HUB_SIGNATURE_256', ''), config.get('app_secret') or ''):
            return 403, 'application/json', b'{"error":"forbidden"}'
        try:
            payload = json.loads(raw)
            events = transport.parse_whatsapp_events(payload, config['phone_number_id'])
        except (ValueError, UnicodeError, AttributeError):
            return 400, 'application/json', b'{"error":"invalid_request"}'
        try:
            result = self.hub.ingest_whatsapp(account_id, events)
        except ValueError as exc:
            if getattr(exc, 'status', None) == 429:
                return 429, 'application/json', b'{"error":"capacity_exceeded"}'
            raise
        return 200, 'application/json', json.dumps({'received': result}).encode()
