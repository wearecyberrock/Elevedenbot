"""OFFLINE fixtures only: real Store/Hub/Vault; no network transport."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
sys.path.insert(0, str(ROOT / 'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault

CLOUD = dict(access_token='SYNTHETIC_OFFLINE_ONLY', phone_number_id='12345', graph_version='v23.0')
CUSTOMER = '+' + '1876' + '5550101'


class LocalTransportFixture:
    """In-process recording transport. Never opens a socket."""
    def __init__(self):
        self.calls = []

    def request(self, method, host, path, headers, body=None, **kwargs):
        self.calls.append((method, host, path, body))
        return 200, json.dumps({'messages': [{'id': 'fixture-' + str(len(self.calls))}]}).encode()


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = Store(self.root / 'store', 'fixture-owner')
        self.owner = self.user('alice')
        self.hub = HubStore(self.root / 'hub', self.store.user)
        self.account, self.bot = self.account_for(self.owner)
        self.vault = ConnectorVault(self.root / 'vault', self.store.user, self.account_lookup)
        self.vault.put(self.owner, self.account['id'], CLOUD)
        self.http = LocalTransportFixture()

    def user(self, name):
        return self.store.create_user(self.store.developer(), dict(username=name, role='client',
            tenant_id=name, password='Offline-fixture-password'))

    def account_for(self, actor):
        account = self.hub.create_account(actor, dict(label='Offline phone', channel='whatsapp', connection_mode='cloud'))
        bot = self.hub.create_bot(actor, dict(label='Offline bot', account_id=account['id'], playbook='fixture'))
        return account, bot

    def account_lookup(self, actor, aid):
        for account in self.hub.accounts(actor):
            if account['id'] == aid:
                return account
        raise LookupError('Account unavailable')

    def queue(self, event, *, actor=None, account=None, bot=None, approve=True):
        actor, account, bot = actor or self.owner, account or self.account, bot or self.bot
        message = self.hub.enqueue(actor, dict(account_id=account['id'], bot_id=bot['id'],
            conversation_id=event, event_id=event, text='Offline approved text'))
        if not approve:
            return message
        operation = self.hub.propose_send(actor, message['id'], CUSTOMER)
        return self.hub.approve_send(actor, operation['id'])

    def worker(self, **kwargs):
        from wahgwan_worker import Scheduler, ScopeBinding
        bindings = kwargs.pop('bindings', [ScopeBinding(self.owner['id'], self.hub._scope(self.owner))])
        return Scheduler(self.hub, self.vault, bindings, http_client=self.http,
                         offline_fixture=True, **kwargs)

    def test_bounded_pass_sends_only_one_explicit_approval_not_local_preview(self):
        preview = self.queue('old-local-preview', approve=False)
        first, second = self.queue('approved-1'), self.queue('approved-2')
        worker = self.worker()
        result = worker.pass_once()
        self.assertEqual(result['send'], dict(id=first['id'], outcome='provider_accepted'))
        self.assertEqual(len(self.http.calls), 1)
        states = {row['id']: row['status'] for row in self.hub.deliveries(self.owner)}
        self.assertEqual(states[second['id']], 'approved')
        self.assertNotIn(preview['id'], {row['message_id'] for row in self.hub.deliveries(self.owner)})

    def test_round_robin_scopes_and_accounts_cannot_be_starved_by_hot_backlog(self):
        from wahgwan_worker import ScopeBinding
        second_account, second_bot = self.account_for(self.owner)
        self.vault.put(self.owner, second_account['id'], CLOUD)
        other = self.user('bob')
        other_account, other_bot = self.account_for(other)
        self.vault.put(other, other_account['id'], CLOUD)
        hot = [self.queue('hot-' + str(i)) for i in range(6)]
        cool = self.queue('cool', account=second_account, bot=second_bot)
        foreign = self.queue('other', actor=other, account=other_account, bot=other_bot)
        worker = self.worker(bindings=[ScopeBinding(self.owner['id'], self.hub._scope(self.owner)),
                                       ScopeBinding(other['id'], self.hub._scope(other))])
        results = [worker.pass_once()['send'] for _ in range(3)]
        self.assertEqual([r['id'] for r in results], [hot[0]['id'], foreign['id'], cool['id']])
        self.assertEqual(len(self.http.calls), 3)
        self.assertEqual(sum(r['status'] == 'approved' for r in self.hub.deliveries(self.owner)), 5)
        self.assertFalse(self.hub._paused(next_db := self._db_for_pause(), self.hub._scope(self.owner), self.account['id']))
        next_db.close()

    def _db_for_pause(self):
        import sqlite3
        return sqlite3.connect(self.hub.path)

    def test_disable_and_scope_revoke_are_denied_each_pass_without_network(self):
        now = [0.0]
        worker = self.worker(clock=lambda: now[0])
        self.queue('revoked')
        self.store.set_enabled(self.store.developer(), self.owner['id'], False)
        self.assertEqual(worker.pass_once()['status'], 'denied')
        self.assertEqual(self.http.calls, [])
        self.store.set_enabled(self.store.developer(), self.owner['id'], True)
        with self.store.db() as db:
            db.execute('UPDATE users SET tenant_id=? WHERE id=?', ('new-scope', self.owner['id']))
        now[0] = 2
        self.assertEqual(worker.pass_once()['status'], 'denied')
        self.assertEqual(self.http.calls, [])

    def image(self, event='image-1'):
        import hashlib
        data = b'\xff\xd8\xff\xe0' + b'offline-fixture' * 20
        self.hub.ingest_whatsapp(self.account['id'], [dict(event_type='inbound_message', message_id=event,
            **{'from': CUSTOMER[1:]}, type='image', text=None,
            media=dict(id='media-1', mime_type='image/jpeg', sha256=hashlib.sha256(data).hexdigest()))])
        return data

    def test_media_revocation_after_metadata_prevents_bytes_request_and_mutation(self):
        data = self.image()
        calls = []
        def request(method, host, path, headers, **kwargs):
            calls.append(path)
            self.store.set_enabled(self.store.developer(), self.owner['id'], False)
            return 200, json.dumps(dict(id='media-1', url='https://lookaside.fbsbx.com/offline',
                file_size=len(data), mime_type='image/jpeg')).encode()
        self.http.request = request
        result = self.worker().pass_once()
        self.assertEqual(result['status'], 'denied')
        self.assertEqual(calls, ['/v23.0/media-1'])
        self.store.set_enabled(self.store.developer(), self.owner['id'], True)
        self.assertEqual(self.hub.messages(self.owner)[0]['attachments'][0]['status'], 'pending')
    def test_expired_sending_recovers_unknown_across_restart_without_resend(self):
        operation = self.queue('interrupted')
        lease = self.hub.claim_send(self.owner, 'crashed-worker', 120)
        self.hub.mark_sending(self.owner, lease['lease_token'])
        with self.hub._tx() as db:
            db.execute('UPDATE outbox SET lease_until=0 WHERE id=?', (operation['id'],))
        self.hub = HubStore(self.root / 'hub', self.store.user)
        result = self.worker().pass_once()
        self.assertEqual(result['recovered'][0]['status'], 'delivery_unknown')
        self.assertIsNone(result['send'])
        for _ in range(3):
            self.assertIsNone(self.worker().pass_once()['send'])
        self.assertEqual(self.http.calls, [])
        self.assertEqual(self.hub.deliveries(self.owner)[0]['status'], 'delivery_unknown')

    def test_scheduled_retention_keeps_unknown_lane_and_purges_only_when_due(self):
        self.hub.set_policy(self.owner, dict(retention_days=30))
        unknown = self.queue('held-old')
        lease = self.hub.claim_send(self.owner, 'old-worker', 120)
        self.hub.mark_sending(self.owner, lease['lease_token'])
        self.hub.settle_send(self.owner, lease['lease_token'], outcome='delivery_unknown')
        self.queue('purge-old', approve=False)
        with self.hub._tx() as db:
            db.execute("UPDATE messages SET data=json_set(data,'$.created_at',1)")
            db.execute('UPDATE outbox SET updated_at=1')
        now = [100.0]
        worker = self.worker(clock=lambda: now[0], retention_interval=10)
        self.assertEqual(worker.pass_once()['retention'], dict(purged=1, held=1, undated=0))
        self.assertEqual(self.hub.deliveries(self.owner)[0]['id'], unknown['id'])
        self.assertIsNone(worker.pass_once()['retention'])
        now[0] += 10
        self.assertEqual(worker.pass_once()['retention'], dict(purged=0, held=1, undated=0))
        self.assertEqual(self.http.calls, [])

    def test_stop_while_send_pending_finishes_once_and_admits_no_more_work(self):
        import threading
        entered, release = threading.Event(), threading.Event()
        first = self.queue('pending-send')
        self.queue('not-started')
        self.image()
        original = self.http.request
        def pending(*args, **kwargs):
            entered.set()
            if not release.wait(10):
                raise AssertionError('Fixture supervisor failed to release operation')
            return original(*args, **kwargs)
        self.http.request = pending
        worker = self.worker()
        results = []
        thread = threading.Thread(target=lambda: results.append(worker.run(max_passes=10)))
        thread.start()
        self.addCleanup(release.set)
        self.assertTrue(entered.wait(10))
        worker.stop()
        self.assertTrue(thread.is_alive(), 'Graceful stop must not pretend a pending send was cancelled')
        release.set()
        thread.join(10)
        self.assertFalse(thread.is_alive())
        self.assertEqual(results, [1])
        self.assertEqual(len(self.http.calls), 1)
        self.assertEqual(self.hub.deliveries(self.owner)[0]['id'], first['id'])
        self.assertEqual(self.hub.deliveries(self.owner)[0]['status'], 'provider_accepted')
        self.assertEqual(self.hub.messages(self.owner)[-1]['attachments'][0]['status'], 'pending')
        self.assertEqual(worker.pass_once()['status'], 'stopped')

    def test_scope_error_backoff_is_bounded_and_does_not_block_other_scope(self):
        from wahgwan_worker import ScopeBinding
        other = self.user('bob')
        account, bot = self.account_for(other)
        self.vault.put(other, account['id'], CLOUD)
        operation = self.queue('other-progress', actor=other, account=account, bot=bot)
        recover = self.hub.recover_expired
        attempts = []
        def failing(actor):
            if actor['id'] == self.owner['id']:
                attempts.append(actor['id'])
                raise RuntimeError('synthetic private detail must not leak')
            return recover(actor)
        self.hub.recover_expired = failing
        now = [0.0]
        worker = self.worker(bindings=[ScopeBinding(self.owner['id'], self.hub._scope(self.owner)),
            ScopeBinding(other['id'], self.hub._scope(other))], clock=lambda: now[0],
            backoff_initial=2, backoff_max=4)
        self.assertEqual(worker.pass_once()['status'], 'error')
        self.assertEqual(worker.pass_once()['send']['id'], operation['id'])
        self.assertEqual(worker.pass_once()['status'], 'backoff')
        self.assertEqual(len(attempts), 1)
        worker.pass_once()
        now[0] = 2
        self.assertEqual(worker.pass_once()['status'], 'error')
        self.assertEqual(worker.retry_at[self.hub._scope(self.owner)], 6)
        worker.pass_once()
        now[0] = 6
        self.assertEqual(worker.pass_once()['status'], 'error')
        self.assertEqual(worker.retry_at[self.hub._scope(self.owner)], 10)
        self.assertEqual(len(self.http.calls), 1)

    def test_production_rejects_implicit_or_direct_transport_and_invalid_bounds(self):
        from wahgwan_worker import Scheduler, ScopeBinding
        bindings = [ScopeBinding(self.owner['id'], self.hub._scope(self.owner))]
        for http in (None, self.http):
            with self.subTest(http=http), self.assertRaises(ValueError):
                Scheduler(self.hub, self.vault, bindings, http_client=http)
        for overrides in (dict(bindings=[]), dict(bindings=bindings * 2),
                          dict(retention_interval=0), dict(backoff_initial=0),
                          dict(backoff_max=float('inf'))):
            with self.subTest(overrides=overrides), self.assertRaises(ValueError):
                self.worker(**overrides)
        worker = self.worker()
        for value in (0, -1, True):
            with self.assertRaises(ValueError):
                worker.run(max_passes=value)

    def test_idle_loop_backs_off_and_stop_during_maintenance_prevents_admission(self):
        import threading
        class RecordingEvent(threading.Event):
            def __init__(self):
                super().__init__()
                self.waits = []
            def wait(self, timeout=None):
                self.waits.append(timeout)
                return self.is_set()
        worker = self.worker()
        event = RecordingEvent()
        worker.stop_event = event
        self.assertEqual(worker.run(max_passes=4), 4)
        self.assertEqual(event.waits, [0.1, 0.2, 0.4])
        self.queue('stop-before-claim')
        recover = self.hub.recover_expired
        def stop_after_recovery(actor):
            result = recover(actor)
            worker.stop()
            return result
        self.hub.recover_expired = stop_after_recovery
        worker.pass_once()
        self.assertEqual(self.http.calls, [])
        self.assertEqual(self.hub.deliveries(self.owner)[0]['status'], 'approved')

    @unittest.skipUnless(os.geteuid() == 0, 'Root-owned configuration boundary fixture')
    def test_server_owned_configuration_is_disabled_by_default_and_has_no_adapter_fallback(self):
        from wahgwan_worker import load_config, build_from_config
        # TMPDIR sits under world-writable /tmp, which the boundary rightly
        # refuses; the fixture needs a root-owned chain with no writable ancestor.
        def server_owned(path):
            return all(p.lstat().st_uid == 0 and not p.lstat().st_mode & 0o022
                       for p in (path, *path.parents))
        base = next((Path(c) for c in ('/run', '/root') if Path(c).is_dir() and server_owned(Path(c))), None)
        if base is None:
            self.skipTest('No server-owned directory for the configuration fixture')
        owned = tempfile.TemporaryDirectory(dir=base)
        self.addCleanup(owned.cleanup)
        root = Path(owned.name)
        root.chmod(0o700)
        config = root / 'worker.json'
        config.write_text(json.dumps(dict(enabled=False, adapter=None, scopes=[])))
        config.chmod(0o600)
        with self.assertRaisesRegex(ValueError, 'disabled'):
            load_config(config)
        config.write_text(json.dumps(dict(enabled=True, adapter='broker-ipc-v1', scopes=[
            dict(actor_id=self.owner['id'], scope=self.hub._scope(self.owner))])))
        parsed = load_config(config)
        with self.assertRaisesRegex(ValueError, 'adapter.*not supplied'):
            build_from_config(parsed)
        config.chmod(0o666)
        with self.assertRaisesRegex(ValueError, 'server-owned'):
            load_config(config)
        config.chmod(0o600)
        link = root / 'linked.json'
        link.symlink_to(config)
        with self.assertRaises(ValueError):
            load_config(link)
        config.write_text(json.dumps(dict(enabled=True, adapter='direct-http', scopes=[])))
        with self.assertRaises(ValueError):
            load_config(config)

    def test_scope_change_between_pass_authorization_and_recovery_cannot_touch_new_scope(self):
        other = self.user('bob')
        account, bot = self.account_for(other)
        self.queue('foreign-expired', actor=other, account=account, bot=bot)
        lease = self.hub.claim_send(other, 'foreign-worker', 120)
        self.hub.mark_sending(other, lease['lease_token'])
        with self.hub._tx() as db:
            db.execute('UPDATE outbox SET lease_until=0')
        worker = self.worker()
        calls = [0]
        def revoke(uid):
            calls[0] += 1
            if calls[0] == 2:
                with self.store.db() as db:
                    db.execute('UPDATE users SET tenant_id=? WHERE id=?', ('bob', self.owner['id']))
            return self.store.user(uid)
        self.hub.resolve_user = revoke
        result = worker.pass_once()
        self.assertEqual(result['status'], 'denied')
        self.assertEqual(self.hub.deliveries(other)[0]['status'], 'sending')
        self.assertEqual(self.http.calls, [])

    @unittest.skipUnless(os.geteuid() == 0, 'Non-root mount/network namespace fixture requires root')
    def test_finite_supervised_nonroot_subprocess_stops_during_local_send(self):
        import subprocess
        state = self.root / 'nonroot'
        state.mkdir(mode=0o700)
        os.chown(state, 65534, 65534)
        script = Path(__file__).absolute()
        command = ['unshare', '--mount', '--net', '--fork', '/bin/sh', '-eu', '-c',
            'mount --make-rprivate /; mount --bind "$1" /mnt; '
            'exec setpriv --reuid=65534 --regid=65534 --clear-groups '
            'env TMPDIR=/mnt PYTHONDONTWRITEBYTECODE=1 /usr/bin/python3 "$2" --offline-lifecycle --state /mnt',
            'offline-worker-fixture', str(state), str(script)]
        result = subprocess.run(command, text=True, capture_output=True, timeout=60, cwd=ROOT)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads((state / 'receipt.json').read_text())
        self.assertEqual(receipt['uid'], 65534)
        self.assertEqual(receipt['passes'], 1)
        self.assertEqual(receipt['provider_requests'], 0)
        self.assertEqual(receipt['local_fixture_calls'], 1)
        self.assertEqual(receipt['status'], 'provider_accepted')
        self.assertTrue(receipt['stopped'])

    def test_cli_without_approved_configuration_fails_closed(self):
        import subprocess
        result = subprocess.run(['/usr/bin/python3', str(ROOT / 'controlplane/wahgwan_worker.py')],
                                capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 78, result.stdout + result.stderr)
        self.assertIn('disabled/unconfigured', result.stderr)


    def test_stop_between_media_metadata_and_bytes_keeps_pending_without_more_requests(self):
        data = self.image()
        worker = self.worker()
        def request(method, host, path, headers, **kwargs):
            self.http.calls.append((method, host, path))
            worker.stop()
            return 200, json.dumps(dict(id='media-1', url='https://lookaside.fbsbx.com/offline',
                file_size=len(data), mime_type='image/jpeg')).encode()
        self.http.request = request
        result = worker.pass_once()
        self.assertEqual(result['status'], 'stopped')
        self.assertEqual(len(self.http.calls), 1)
        self.assertEqual(self.hub.messages(self.owner)[0]['attachments'][0]['status'], 'pending')


    def test_deployment_templates_are_unconfigured_nonroot_and_deny_connect(self):
        deployment = ROOT / 'controlplane/worker-deployment'
        config = json.loads((deployment / 'worker.example.json').read_text())
        self.assertEqual(config, dict(enabled=False, adapter=None, scopes=[]))
        unit = (deployment / 'wahgwan-worker.service.example').read_text()
        for required in ('User=assimilis-wahgwan-worker', 'RestrictAddressFamilies=AF_UNIX',
                         'SystemCallFilter=~connect', 'PrivateNetwork=yes',
                         'ConditionPathExists=/etc/assimilis/wahgwan-worker.enabled',
                         'RestartPreventExitStatus=78', 'TimeoutStopSec=90', 'NoNewPrivileges=yes'):
            self.assertIn(required, unit)
        self.assertNotIn('[Install]', unit)
        self.assertNotIn('/opt/assimilis/', unit)


def offline_lifecycle(argv):
    """Finite non-root deployment verification; synthetic state, no sockets.

    Kept in this test module so production never imports a fixture adapter.
    SIGTERM arrives during the local send, which then settles before exit.
    """
    import argparse
    import signal
    import time
    from wahgwan_worker import Scheduler, ScopeBinding, run_supervised
    parser = argparse.ArgumentParser(description=offline_lifecycle.__doc__)
    parser.add_argument('--state', required=True, type=Path)
    state = parser.parse_args(argv).state.absolute()
    if os.geteuid() == 0 or not state.is_dir() or any(state.iterdir()):
        raise SystemExit('Non-root identity and fresh empty disposable fixture directory required')
    store = Store(state / 'store', 'offline-owner')
    actor = store.create_user(store.developer(), dict(username='offline-client', role='client',
        tenant_id='offline-tenant', password='Offline-fixture-password'))
    hub = HubStore(state / 'hub', store.user)
    account = hub.create_account(actor, dict(label='OFFLINE FIXTURE', channel='whatsapp', connection_mode='cloud'))
    bot = hub.create_bot(actor, dict(label='OFFLINE FIXTURE', account_id=account['id'], playbook='fixture'))
    def lookup(user, account_id):
        for item in hub.accounts(user):
            if item['id'] == account_id:
                return item
        raise LookupError('Account unavailable')
    vault = ConnectorVault(state / 'vault', store.user, lookup)
    vault.put(actor, account['id'], CLOUD)
    message = hub.enqueue(actor, dict(account_id=account['id'], bot_id=bot['id'],
        conversation_id='offline', event_id='offline-1', text='Synthetic offline payload'))
    operation = hub.propose_send(actor, message['id'], CUSTOMER)
    hub.approve_send(actor, operation['id'])
    class StoppingLocalFixture(LocalTransportFixture):
        def request(self, *args, **kwargs):
            os.kill(os.getpid(), signal.SIGTERM)
            time.sleep(0.05)
            return super().request(*args, **kwargs)
    http = StoppingLocalFixture()
    worker = Scheduler(hub, vault, [ScopeBinding(actor['id'], hub._scope(actor))],
        http_client=http, offline_fixture=True)
    previous = signal.getsignal(signal.SIGTERM)
    passes = run_supervised(worker, max_passes=3)
    assert signal.getsignal(signal.SIGTERM) == previous
    status = hub.deliveries(actor)[0]['status']
    assert passes == 1 and status == 'provider_accepted' and len(http.calls) == 1
    receipt = dict(fixture='OFFLINE LOCAL TRANSPORT ONLY', uid=os.geteuid(), passes=passes,
        provider_requests=0, local_fixture_calls=len(http.calls), status=status,
        stopped=worker.stop_event.is_set())
    (state / 'receipt.json').write_text(json.dumps(receipt, sort_keys=True) + '\n')
    print(json.dumps(receipt, sort_keys=True), flush=True)
    return 0



if __name__ == '__main__':
    if sys.argv[1:2] == ['--offline-lifecycle']:
        raise SystemExit(offline_lifecycle(sys.argv[2:]))
    unittest.main()
