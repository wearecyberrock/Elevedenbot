"""Offline Unix broker integration; all identity/configuration is disposable."""
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan'), str(ROOT)]
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault
from runtime import egress_broker as broker

CLOUD = dict(access_token='SYNTHETIC_ONLY', phone_number_id='12345', graph_version='v23.0')


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.root = root
        self.store = Store(root / 'store', 'fixture-owner')
        self.actor = self.store.create_user(self.store.developer(), dict(username='alice', role='client', tenant_id='alice', password='Fixture-password-only'))
        self.hub = HubStore(root / 'hub', self.store.user)
        self.account = self.hub.create_account(self.actor, dict(label='Phone', channel='whatsapp', connection_mode='cloud'))
        self.bot = self.hub.create_bot(self.actor, dict(label='Sales', account_id=self.account['id'], playbook='p'))
        def account(actor, aid):
            return next(a for a in self.hub.accounts(actor) if a['id'] == aid)
        self.vault = ConnectorVault(root / 'vault', self.store.user, account)
        self.vault.put(self.actor, self.account['id'], CLOUD)
        self.calls = []
        self.responses = []
        def provider(*args):
            self.calls.append(args)
            result = self.responses.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        self.module = importlib.import_module('wahgwan_broker_transport')
        self.boundary = self.module.TrustedBrokerBoundary(self.hub, self.vault, actor_id=self.actor['id'], socket_path=str(root / 'broker.sock'), sender=provider)
        self.server = broker.Server(str(root / 'broker.sock'), self.boundary.authority, peer_uids={os.getuid()})
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.close_server)

    def close_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def queue(self, event, conversation='chat'):
        message = self.hub.enqueue(self.actor, dict(account_id=self.account['id'], bot_id=self.bot['id'], conversation_id=conversation, event_id=event, text='Approved text'))
        operation = self.hub.propose_send(self.actor, message['id'], '+18765550101')
        return self.hub.approve_send(self.actor, operation['id'])

    def test_real_coordinator_acceptance_is_not_delivery(self):
        operation = self.queue('one')
        self.responses.append((200, 'application/json', b'{"messages":[{"id":"wamid.fixture"}]}'))
        self.assertEqual(self.boundary.send_once(), dict(id=operation['id'], outcome='provider_accepted'))
        self.assertIsNone(self.boundary.send_once())
        reopened = HubStore(self.root / 'hub', self.store.user)
        self.assertEqual(reopened.deliveries(self.actor)[0]['status'], 'provider_accepted')
        method, host, path, headers, body, stop = self.calls[0]
        self.assertEqual((method, host, path), ('POST', 'graph.facebook.com', '/v23.0/12345/messages'))
        self.assertEqual(json.loads(body)['text']['body'], 'Approved text')
        self.assertEqual(json.loads(body)['to'], '18765550101')
        self.assertEqual(len(self.calls), 1)

    def test_uncertainty_is_durable_no_retry_and_fifo_blocked(self):
        first = self.queue('one')
        second = self.queue('two')
        other = self.queue('three', 'other')
        self.responses += [broker.DeliveryUnknown('fixture'), (200, 'application/json', b'{"messages":[{"id":"wamid.other"}]}')]
        self.assertEqual(self.boundary.send_once()['outcome'], 'delivery_unknown')
        self.assertEqual(self.boundary.send_once()['id'], other['id'])
        self.assertIsNone(self.boundary.send_once())
        reopened = HubStore(self.root / 'hub', self.store.user)
        states = {r['id']: r['status'] for r in reopened.deliveries(self.actor)}
        self.assertEqual((states[first['id']], states[second['id']]), ('delivery_unknown', 'approved'))
        self.assertEqual(len(self.calls), 2)

    def test_rejection_is_failed_and_next_send_can_continue(self):
        self.queue('one')
        self.queue('two')
        self.responses += [(400, 'application/json', b'{"error":{"code":100,"message":"private"}}'), (200, 'application/json', b'{"messages":[{"id":"wamid.next"}]}')]
        self.assertEqual(self.boundary.send_once()['outcome'], 'failed')
        self.assertEqual(self.boundary.send_once()['outcome'], 'provider_accepted')

    def test_malformed_success_redirect_and_server_error_are_unknown(self):
        for index, response in enumerate([(200, 'application/json', b'{}'), (302, 'text/html', b'redirect'), (503, 'application/json', b'{}'), (200, 'application/json', b'{"messages":[{"id":"bad id"}]}')]):
            self.queue(str(index), str(index))
            self.responses.append(response)
            self.assertEqual(self.boundary.send_once()['outcome'], 'delivery_unknown')
        self.assertEqual(len(self.calls), 4)

    def test_missing_credentials_fail_in_real_ledger(self):
        self.queue('one')
        self.vault.delete(self.actor, self.account['id'])
        self.assertEqual(self.boundary.send_once()['outcome'], 'failed')
        self.assertEqual(self.calls, [])

    def test_unsupported_gmail_is_failed_without_refresh_or_provider_call(self):
        import time
        account = self.hub.create_account(self.actor, dict(label='Mail', channel='gmail', connection_mode='oauth'))
        bot = self.hub.create_bot(self.actor, dict(label='Mailbot', account_id=account['id'], playbook='p'))
        self.vault.put(self.actor, account['id'], dict(access_token='SYNTHETIC_GMAIL', refresh_token='SYNTHETIC_REFRESH', email='shop@example.com', expires_at=int(time.time()) + 3600))
        message = self.hub.enqueue(self.actor, dict(account_id=account['id'], bot_id=bot['id'], conversation_id='mail', event_id='mail', text='Approved'))
        op = self.hub.propose_send(self.actor, message['id'], 'customer@example.com')
        self.hub.approve_send(self.actor, op['id'])
        self.assertEqual(self.boundary.send_once()['outcome'], 'failed')
        self.assertEqual(self.calls, [])

    def test_default_adapter_has_no_issuance_authority(self):
        with self.assertRaises(ValueError):
            self.module.build_adapter()
        with self.assertRaises(ValueError):
            self.module.build_adapter(trusted_boundary=object())
        self.assertIs(self.module.build_adapter(trusted_boundary=self.boundary), self.boundary)

    def test_worker_cannot_change_route_payload_or_replay(self):
        self.queue('one')
        lease = self.hub.claim_send(self.actor, 'fixture', 60)
        http = self.module._ServerHTTP(self.boundary)
        http.bind(self.account['id'], lease=lease)
        self.hub.mark_sending(self.actor, lease['lease_token'])
        binding = http.binding
        self.boundary.bindings[binding['scope']['request_id']] = binding
        grant = self.boundary.authority.issue(binding['scope'], 'cloud_send', CLOUD, expected=dict(to='18765550101', text='Approved text'))
        payload = dict(method='POST', host='graph.facebook.com', path='/v23.0/12345/messages', body=dict(to='18765550101', text='Approved text'))
        with self.assertRaises(broker.DeliveryUnknown):
            broker.Client(self.boundary.socket_path, grant).exchange(dict(payload, body=dict(to='18765550102', text='Forged')))
        self.assertEqual(self.calls, [])
        with self.assertRaises(broker.DeliveryUnknown):
            broker.Client(self.boundary.socket_path, grant).exchange(payload)
        self.assertEqual(self.calls, [])
        with self.assertRaises(Exception):
            self.module.CapabilityHTTP(self.boundary.socket_path, grant, payload).request('POST', 'evil.example', payload['path'], {})

    def test_credential_revocation_at_exchange_sends_nothing(self):
        self.queue('one')
        original = self.boundary.authority.issue
        def revoke(*args, **kwargs):
            grant = original(*args, **kwargs)
            self.vault.delete(self.actor, self.account['id'])
            return grant
        self.boundary.authority.issue = revoke
        # Broker Client conservatively treats any denied send IPC as uncertain.
        self.assertEqual(self.boundary.send_once()['outcome'], 'delivery_unknown')
        self.assertEqual(self.calls, [])

    def test_actor_revocation_at_exchange_sends_nothing(self):
        self.queue('one')
        original = self.boundary.authority.issue
        def revoke(*args, **kwargs):
            grant = original(*args, **kwargs)
            self.store.set_enabled(self.store.developer(), self.actor['id'], False)
            return grant
        self.boundary.authority.issue = revoke
        with self.assertRaises(PermissionError):
            self.boundary.send_once()
        self.assertEqual(self.calls, [])
        # Settlement itself is correctly denied: sending remains fenced until
        # canonical authority is restored and expiry recovery records unknown.
        self.store.set_enabled(self.store.developer(), self.actor['id'], True)
        self.assertEqual(self.hub.deliveries(self.actor)[0]['status'], 'sending')
        with self.hub._tx() as db:
            db.execute("UPDATE outbox SET lease_until=0 WHERE status='sending'")
        self.hub.recover_expired(self.actor)
        self.assertEqual(self.hub.deliveries(self.actor)[0]['status'], 'delivery_unknown')
        self.assertIsNone(self.boundary.send_once())

    def test_changed_exact_lease_after_issuance_denies_dispatch(self):
        self.queue('one')
        original = self.boundary.authority.issue
        def tamper(*args, **kwargs):
            grant = original(*args, **kwargs)
            with self.hub._tx() as db:
                row = db.execute("SELECT id,data FROM outbox WHERE status='sending'").fetchone()
                data = json.loads(row[1])
                data['text'] = 'Different approved operation'
                db.execute('UPDATE outbox SET data=? WHERE id=?', (json.dumps(data), row[0]))
            return grant
        self.boundary.authority.issue = tamper
        self.assertEqual(self.boundary.send_once()['outcome'], 'delivery_unknown')
        self.assertEqual(self.calls, [])

    def media(self, **changes):
        import hashlib
        self.jpeg = b'\xff\xd8\xff\xe0' + b'fixture' * 20
        self.hub.ingest_whatsapp(self.account['id'], [dict(event_type='inbound_message', message_id='wamid.in', **{'from': '18765550101'}, type='image', text=None, media=dict(id='98765', mime_type='image/jpeg', sha256=hashlib.sha256(self.jpeg).hexdigest()))])
        meta = dict(id='98765', url='https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1&sig=exact', mime_type='image/jpeg', file_size=len(self.jpeg))
        meta.update(changes)
        self.responses.append((200, 'application/json', json.dumps(meta).encode()))
        return meta

    def test_selected_media_cannot_be_settled_by_another_consumer(self):
        from hub import ConflictError
        self.media()
        self.responses.append((200, 'image/jpeg', self.jpeg))
        self.hub.ingest_whatsapp(self.account['id'], [dict(event_type='inbound_message', message_id='wamid.second', **{'from': '18765550101'}, type='image', text=None, media=dict(id='98766', mime_type='image/jpeg', sha256=__import__('hashlib').sha256(self.jpeg).hexdigest()))])
        original = self.module._ServerHTTP.bind
        def interleave(http, account_id, **kwargs):
            item = kwargs['media']
            try:
                self.hub.fail_media(account_id, item[0], item[1], 'download_failed')
            except ConflictError:
                pass  # A claimed attachment rejects an unclaimed consumer.
            return original(http, account_id, **kwargs)
        from unittest.mock import patch
        with patch.object(self.module._ServerHTTP, 'bind', interleave):
            result = self.boundary.media_once(self.account['id'])
        messages = self.hub.messages(self.actor)
        second = next(m for m in messages if m['attachments'][0]['provider_media_id'] == '98766')
        self.assertEqual(second['attachments'][0]['status'], 'pending')
        self.assertEqual(result['outcome'], 'stored')
        self.assertEqual(len(self.calls), 2)

    def test_simultaneous_boundaries_have_one_durable_media_winner(self):
        self.media()
        self.responses.append((200, 'image/jpeg', self.jpeg))
        other = self.module.TrustedBrokerBoundary(HubStore(self.root / 'hub', self.store.user), self.vault,
            actor_id=self.actor['id'], socket_path=str(self.root / 'second.sock'), sender=self.boundary.authority.sender)
        server = broker.Server(other.socket_path, other.authority, peer_uids={os.getuid()})
        serving = threading.Thread(target=server.serve_forever, daemon=True)
        serving.start()
        gate = threading.Barrier(3)
        results, errors = [], []
        def consume(boundary):
            try:
                gate.wait(5)
                results.append(boundary.media_once(self.account['id']))
            except BaseException as error:
                errors.append(error)
        workers = [threading.Thread(target=consume, args=(boundary,)) for boundary in (self.boundary, other)]
        try:
            for worker in workers:
                worker.start()
            gate.wait(5)
            for worker in workers:
                worker.join(10)
            self.assertFalse(any(w.is_alive() for w in workers))
            self.assertEqual(errors, [])
            self.assertEqual(sum(r is None for r in results), 1)
            self.assertEqual([r['outcome'] for r in results if r], ['stored'])
            self.assertEqual(len(self.calls), 2)
            self.assertEqual(other.hub.messages(self.actor)[0]['attachments'][0]['status'], 'stored')
        finally:
            server.shutdown()
            server.server_close()
            serving.join(2)

    def test_two_boundaries_cannot_consume_the_same_media(self):
        self.media()
        self.responses.append((200, 'image/jpeg', self.jpeg))
        other = self.module.TrustedBrokerBoundary(HubStore(self.root / 'hub', self.store.user), self.vault,
            actor_id=self.actor['id'], socket_path=self.boundary.socket_path, sender=self.boundary.authority.sender)
        original = self.hub.store_media
        observed = []
        def store(*args, **kwargs):
            observed.append(other.media_once(self.account['id']))
            return original(*args, **kwargs)
        self.hub.store_media = store
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'stored')
        self.assertEqual(observed, [None])
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(other.hub.messages(self.actor)[0]['attachments'][0]['status'], 'stored')

    def assert_revoked_media_commit(self, change):
        self.media()
        self.responses.append((200, 'image/jpeg', self.jpeg))
        original = self.hub.store_media
        def store(*args, **kwargs):
            if change == 'actor':
                self.store.set_enabled(self.store.developer(), self.actor['id'], False)
            elif change == 'delete':
                self.vault.delete(self.actor, self.account['id'])
            else:
                self.vault.put(self.actor, self.account['id'], dict(CLOUD, access_token='ROTATED'))
            return original(*args, **kwargs)
        self.hub.store_media = store
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'credential_unavailable')
        self.assertEqual(len(self.calls), 2)
        self.store.set_enabled(self.store.developer(), self.actor['id'], True)
        self.assertEqual(self.hub.messages(self.actor)[0]['attachments'][0]['status'], 'failed')
        self.assertFalse((self.hub.root / 'media').exists())

    def test_actor_revocation_after_broker_response_is_fenced(self):
        self.assert_revoked_media_commit('actor')

    def test_credential_deletion_after_broker_response_is_fenced(self):
        self.assert_revoked_media_commit('delete')

    def test_credential_rotation_after_broker_response_is_fenced(self):
        self.assert_revoked_media_commit('rotate')

    def test_malformed_url_does_not_retry_or_block_the_queue(self):
        meta = self.media(url='https://lookaside.fbsbx.com:invalid/whatsapp_business/attachments/?mid=1')
        import hashlib
        self.hub.ingest_whatsapp(self.account['id'], [dict(event_type='inbound_message', message_id='wamid.next', **{'from': '18765550101'}, type='image', text=None, media=dict(id='98766', mime_type='image/jpeg', sha256=hashlib.sha256(self.jpeg).hexdigest()))])
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'download_failed')
        meta.update(id='98766', url='https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=2')
        self.responses += [(200, 'application/json', json.dumps(meta).encode()), (200, 'image/jpeg', self.jpeg)]
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'stored')
        self.assertIsNone(self.boundary.media_once(self.account['id']))
        self.assertEqual(len(self.calls), 3)
        self.assertEqual([c[2] for c in self.calls[:2]], ['/v23.0/98765', '/v23.0/98766'])
        states = {m['attachments'][0]['provider_media_id']: m['attachments'][0]['status'] for m in self.hub.messages(self.actor)}
        self.assertEqual(states, {'98765': 'failed', '98766': 'stored'})

    def test_actual_media_fetcher_stores_hash_verified_bytes(self):
        meta = self.media()
        self.responses.append((200, 'image/jpeg', self.jpeg))
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'stored')
        self.assertEqual([(c[1], c[2]) for c in self.calls], [('graph.facebook.com', '/v23.0/98765'), ('lookaside.fbsbx.com', '/whatsapp_business/attachments/?mid=1&sig=exact')])
        reopened = HubStore(self.root / 'hub', self.store.user)
        self.assertEqual(reopened.messages(self.actor)[0]['attachments'][0]['status'], 'stored')
        self.assertIsNone(self.boundary.media_once(self.account['id']))

    def test_media_foreign_url_is_not_fetched(self):
        self.media(url='https://evil.example/media')
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'download_failed')
        self.assertEqual(len(self.calls), 1)

    def test_media_rotation_between_metadata_and_download_denies_download(self):
        self.media()
        original = self.boundary.authority.sender
        def rotate(*args):
            result = original(*args)
            self.vault.put(self.actor, self.account['id'], dict(CLOUD, access_token='ROTATED_SYNTHETIC'))
            return result
        self.boundary.authority.sender = rotate
        self.assertEqual(self.boundary.media_once(self.account['id'])['outcome'], 'download_failed')
        self.assertEqual(len(self.calls), 1)

    def test_exact_metadata_url_not_worker_selected_allowlisted_url(self):
        meta = self.media()
        http = self.module._ServerHTTP(self.boundary)
        pending = self.hub.pending_media(self.account['id'], limit=1)[0]
        http.bind(self.account['id'], media=pending)
        headers = {'Authorization': 'Bearer ' + CLOUD['access_token']}
        http.request('GET', 'graph.facebook.com', '/v23.0/98765', headers)
        with self.assertRaises(Exception):
            http.request('GET', 'lookaside.fbsbx.com', '/whatsapp_business/attachments/?mid=2&sig=other', headers)
        self.assertEqual(len(self.calls), 1)


if __name__ == '__main__':
    unittest.main()
