"""STAGED outbound send coordinator; never started by deployment.

One run_once() call moves at most one approved operation through:
lease -> credential snapshot -> hub last-mile admission (mark_sending) ->
credential revision recheck -> exactly one provider call -> settle.
Nothing is retried. Any failure that might have reached the provider settles
as delivery_unknown, which keeps blocking that conversation until a person
confirms it. The approved recipient/text are sent exactly as leased.
"""
import time

from wahgwan_connectors import transport


class SendCoordinator:
    def __init__(self, hub, vault, *, worker_id, http_client=None, lease_seconds=60):
        self.hub = hub
        self.vault = vault
        self.worker_id = worker_id
        self.http_client = http_client
        self.lease_seconds = lease_seconds

    def _transport(self, channel, config):
        if config is None:
            raise LookupError('Credential unavailable')
        if channel == 'whatsapp':
            return transport.WhatsAppCloudTransport(
                {key: config[key] for key in ('access_token', 'phone_number_id', 'graph_version')},
                http_client=self.http_client)
        if config['expires_at'] <= time.time():
            # Token refresh is a separate reviewed gate; never send on a stale grant.
            raise LookupError('Gmail access expired')
        return transport.GmailTransport({key: config[key] for key in ('access_token', 'email')},
                                        http_client=self.http_client)

    def _settle(self, actor, lease, outcome, provider_id=None):
        self.hub.settle_send(actor, lease['lease_token'], outcome=outcome, provider_message_id=provider_id)
        return dict(id=lease['id'], outcome=outcome)

    def run_once(self, actor):
        from hub import ConflictError
        lease = self.hub.claim_send(actor, self.worker_id, self.lease_seconds)
        if lease is None:
            return None
        try:
            snapshot = self.vault.snapshot(actor, lease['account_id'])
            client = self._transport(lease['channel'], snapshot['config'])
            if lease['channel'] == 'gmail':
                # Read-only identity probe before admission; a mismatch sends nothing.
                client.verify_connection()
        except (LookupError, ValueError, PermissionError, transport.TransportError):
            return self._settle(actor, lease, 'failed')
        try:
            admitted = self.hub.mark_sending(actor, lease['lease_token'])
        except (ConflictError, LookupError, PermissionError):
            return dict(id=lease['id'], outcome='not_admitted')
        if any(admitted[key] != lease[key] for key in ('recipient', 'text', 'account_id', 'channel')):
            return self._settle(actor, lease, 'failed')
        try:
            self.vault.check_snapshot(actor, lease['account_id'], snapshot)
        except (PermissionError, LookupError):
            return self._settle(actor, lease, 'failed')
        try:
            result = client.send(dict(recipient=admitted['recipient'], text=admitted['text']))
        except transport.TransportError as error:
            return self._settle(actor, lease, 'delivery_unknown' if error.is_uncertain else 'failed')
        except ValueError:
            # Local validation before any request was written.
            return self._settle(actor, lease, 'failed')
        except Exception:
            return self._settle(actor, lease, 'delivery_unknown')
        return self._settle(actor, lease, 'provider_accepted', result['message_id'])
