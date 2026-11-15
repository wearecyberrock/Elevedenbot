"""Disposable hub tests; no live account records or transport connections."""
import concurrent.futures
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class HubTests(unittest.TestCase):
    def setUp(self):
        from hub import HubStore
        self.HubStore = HubStore
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.root = Path(self.tmp.name) / 'hub'
        self.users = {
            'owner': dict(id='owner', role='developer', enabled=True, tenant_id=None),
            'admin': dict(id='admin', role='admin', enabled=True, tenant_id='one'),
            'a': dict(id='a', role='client', enabled=True, tenant_id='one'),
            'peer': dict(id='peer', role='client', enabled=True, tenant_id='one'),
            'b': dict(id='b', role='client', enabled=True, tenant_id='two'),
            'staff': dict(id='staff', role='staff', enabled=True, tenant_id='one'),
        }
        self.store = self.HubStore(self.root, self.users.get)

    def tearDown(self):
        self.tmp.cleanup()

    def account(self, who='a', **fields):
        return self.store.create_account({'id': who}, dict(label='Phone', channel='whatsapp', connection_mode='qr', **fields))

    def test_account_identity_scope_and_durability(self):
        a = self.account()
        self.assertEqual(a['connection_status'], 'not_connected')
        self.assertEqual(self.store.accounts({'id': 'peer'}), [a])
        for who in ('b', 'owner', 'admin'):
            self.assertEqual(self.store.accounts({'id': who}), [])
        forged = {'id': 'b', 'role': 'developer', 'tenant_id': 'one'}
        self.assertEqual(self.store.accounts(forged), [])
        self.assertEqual(self.HubStore(self.root, self.users.get).accounts({'id': 'a'}), [a])
        self.assertEqual(stat.S_IMODE(self.root.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE((self.root / 'hub.sqlite3').stat().st_mode), 0o600)

    def test_account_validation_and_revocation(self):
        for extra in ({'token': 'secret'}, {'tenant_id': 'two'}, {'password': 'x'}, {'id': 'chosen'}):
            with self.assertRaises(ValueError):
                self.account(**extra)
        for channel in ('whatsapp', 'telegram', 'discord', 'slack', 'email', 'gmail', 'signal', 'matrix', 'teams', 'webchat'):
            modes = ('cloud', 'qr') if channel == 'whatsapp' else (('oauth',) if channel == 'gmail' else ('native', 'api'))
            for mode in modes:
                self.store.create_account({'id': 'a'}, dict(label='ok', channel=channel, connection_mode=mode))
        for data in (dict(label='x', channel='unknown', connection_mode='api'), dict(label='x', channel='whatsapp', connection_mode='native'), dict(label='', channel='gmail', connection_mode='api')):
            with self.assertRaises(ValueError):
                self.store.create_account({'id': 'a'}, data)
        for actor in ({'id': 'staff', 'role': 'developer'}, {'id': 'missing'}, {}, {'id': []}):
            with self.assertRaises(PermissionError):
                self.store.accounts(actor)
        self.users['a']['enabled'] = False
        with self.assertRaises(PermissionError):
            self.store.accounts({'id': 'a', 'enabled': True})
        self.users['b']['tenant_id'] = None
        with self.assertRaises(PermissionError):
            self.store.accounts({'id': 'b'})

    def test_private_bots_require_scoped_account(self):
        account = self.account()
        data = dict(label='Sales', account_id=account['id'], playbook='Private instructions')
        bot = self.store.create_bot({'id': 'a'}, data)
        self.assertEqual(self.store.bots({'id': 'peer'}), [bot])
        for who in ('b', 'owner', 'admin'):
            self.assertEqual(self.store.bots({'id': who}), [])
            with self.assertRaises(LookupError):
                self.store.create_bot({'id': who}, data)
        self.assertEqual(self.HubStore(self.root, self.users.get).bots({'id': 'a'}), [bot])
        for changes in ({'api_key': 'secret'}, {'label': ''}, {'playbook': {}}, {'account_id': 'missing'}):
            with self.assertRaises((ValueError, LookupError)):
                self.store.create_bot({'id': 'a'}, dict(data, **changes))

    def message_data(self, who='a'):
        account = self.account(who)
        bot = self.store.create_bot({'id': who}, dict(label='Bot', account_id=account['id'], playbook='Private'))
        return dict(account_id=account['id'], bot_id=bot['id'], conversation_id='same-conversation', event_id='same-event', text='Hello')

    def test_queue_is_durable_fifo_scoped_and_idempotent(self):
        from hub import ConflictError
        a, b = self.message_data(), self.message_data('b')
        first = self.store.enqueue({'id': 'a'}, a)
        self.assertEqual(first['status'], 'queued_local')
        self.assertEqual(self.store.enqueue({'id': 'peer'}, a), first)
        with self.assertRaises(ConflictError) as conflict:
            self.store.enqueue({'id': 'a'}, dict(a, text='Changed'))
        self.assertEqual(conflict.exception.status, 409)
        second = self.store.enqueue({'id': 'a'}, dict(a, event_id='second'))
        other = self.store.enqueue({'id': 'b'}, b)
        self.assertEqual(self.store.messages({'id': 'a'}), [first, second])
        self.assertEqual(self.store.messages({'id': 'b'}), [other])
        self.assertEqual(self.HubStore(self.root, self.users.get).messages({'id': 'a'}, a['account_id']), [first, second])
        with self.assertRaises(LookupError):
            self.store.messages({'id': 'b'}, a['account_id'])
        with self.assertRaises(LookupError):
            self.store.enqueue({'id': 'b'}, a)
        another = self.message_data()
        with self.assertRaises(LookupError):
            self.store.enqueue({'id': 'a'}, dict(a, event_id='wrongbot', bot_id=another['bot_id']))
        same_conversation_other_account = self.store.enqueue({'id': 'a'}, another)
        self.assertNotEqual(first['id'], same_conversation_other_account['id'])

    def test_configured_caps_and_payload_backpressure(self):
        from hub import CapacityError
        self.store = self.HubStore(self.root, self.users.get, max_accounts=2, max_bots=1, max_pending=1, max_payload_bytes=1024)
        data = self.message_data()
        second = self.account()
        for action in (
            lambda: self.account(),
            lambda: self.store.create_bot({'id': 'a'}, dict(label='excess', account_id=second['id'], playbook='')),
            lambda: self.store.enqueue({'id': 'a'}, dict(data, text='é' * 1024)),
        ):
            with self.assertRaises(CapacityError) as error:
                action()
            self.assertEqual(error.exception.status, 429)
        first = self.store.enqueue({'id': 'a'}, data)
        self.assertEqual(self.store.enqueue({'id': 'a'}, data), first)
        with self.assertRaises(CapacityError):
            self.store.enqueue({'id': 'a'}, dict(data, event_id='next'))
        self.store.enqueue({'id': 'b'}, self.message_data('b'))
        for invalid in (0, -1, True, 1.2, None):
            with self.assertRaises(ValueError):
                self.HubStore(self.root, self.users.get, max_pending=invalid)

    def test_attachment_metadata_rejects_credentials_and_is_bounded(self):
        data = self.message_data()
        for bad in (None, {}, ['url'], [{'token': 'bearer secret'}], [{'name': 'x', 'media_type': 'image/png', 'size': -1}], [{'name': 'x', 'media_type': 'image/png', 'size': True}], [{'name': 'x', 'media_type': 'image/png', 'size': 2, 'url': 'https://secret'}], [dict(name='x', media_type='x', size=1)] * 17):
            with self.assertRaises(ValueError):
                self.store.enqueue({'id': 'a'}, dict(data, attachments=bad))
        with self.assertRaises(ValueError):
            self.store.enqueue({'id': 'a'}, dict(data, access_token='bearer secret'))
        with self.assertRaises(ValueError):
            self.store.enqueue({'id': 'a'}, dict(data, text='x' * 65537))
        good = [dict(name='invoice.pdf', media_type='application/pdf', size=100)]
        result = self.store.enqueue({'id': 'a'}, dict(data, attachments=good))
        self.assertEqual(result['attachments'], good)
        self.assertNotIn(b'bearer secret', (self.root / 'hub.sqlite3').read_bytes())

    def test_status_truthful_and_staff_readiness_only(self):
        self.store.enqueue({'id': 'a'}, self.message_data())
        status = self.store.status({'id': 'a'})
        self.assertEqual(status['transports_active'], 0)
        self.assertIs(status['customer_runtime_available'], False)
        self.assertEqual(status['queue_count'], 1)
        self.assertEqual(status['capacity']['max_accounts'], 64)
        self.assertEqual(status['capacity']['max_bots'], 256)
        self.assertEqual(status['capacity_basis'], 'configured_not_benchmarked')
        self.assertEqual(self.store.status({'id': 'b'})['queue_count'], 0)
        staff = self.store.status({'id': 'staff', 'tenant_id': 'one'})
        self.assertEqual(staff['queue_count'], 0)
        self.assertIs(staff['scope_access'], False)
        for call in (lambda: self.store.accounts({'id': 'staff'}), lambda: self.store.bots({'id': 'staff'}), lambda: self.store.messages({'id': 'staff'}), lambda: self.account('staff')):
            with self.assertRaises(PermissionError):
                call()
        self.users['staff']['enabled'] = False
        with self.assertRaises(PermissionError):
            self.store.status({'id': 'staff'})

    def test_symlink_paths_are_denied_without_chmod_target(self):
        victim = Path(self.tmp.name) / 'victim'
        victim.mkdir(mode=0o755)
        victim.chmod(0o755)  # ensure deterministic starting mode even under restrictive process umask (e.g. 0077)
        link = Path(self.tmp.name) / 'link'
        link.symlink_to(victim, target_is_directory=True)
        for root in (link, link / 'child'):
            with self.assertRaises(ValueError):
                self.HubStore(root, self.users.get)
        self.assertEqual(stat.S_IMODE(victim.stat().st_mode), 0o755)
        dbroot = Path(self.tmp.name) / 'dbroot'
        dbroot.mkdir()
        target = Path(self.tmp.name) / 'target'
        target.write_text('not a database')
        (dbroot / 'hub.sqlite3').symlink_to(target)
        with self.assertRaises(ValueError):
            self.HubStore(dbroot, self.users.get)
        for suffix in ('-journal', '-wal', '-shm'):
            sidecar = self.root / ('hub.sqlite3' + suffix)
            sidecar.symlink_to(target)
            with self.assertRaises(ValueError):
                self.store.accounts({'id': 'a'})
            sidecar.unlink()
        self.assertEqual(target.read_text(), 'not a database')

    def test_real_threads_deduplicate_and_enforce_tenant_queue_caps(self):
        from hub import CapacityError
        import threading
        self.store = self.HubStore(self.root, self.users.get, max_pending=5)
        data = {who: self.message_data(who) for who in ('a', 'b')}
        barrier = threading.Barrier(12)

        def duplicate(index):
            who = 'a' if index % 2 == 0 else 'b'
            barrier.wait(timeout=10)
            return who, self.store.enqueue({'id': who}, data[who])['id']

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            result = list(pool.map(duplicate, range(12)))
        for who in ('a', 'b'):
            self.assertEqual(len({id_ for user, id_ in result if user == who}), 1)
        barrier = threading.Barrier(12)

        def unique(index):
            who = 'a' if index % 2 == 0 else 'b'
            barrier.wait(timeout=10)
            try:
                self.store.enqueue({'id': who}, dict(data[who], event_id=str(index)))
                return who, True
            except CapacityError:
                return who, False

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            result = list(pool.map(unique, range(12)))
        reopened = self.HubStore(self.root, self.users.get, max_pending=5)
        for who in ('a', 'b'):
            self.assertEqual(sum(ok for user, ok in result if user == who), 4)
            self.assertEqual(len(reopened.messages({'id': who})), 5)
            self.assertEqual(reopened.status({'id': who})['queue_count'], 5)
            self.assertTrue(all(m['account_id'] == data[who]['account_id'] for m in reopened.messages({'id': who})))

    def test_personal_resources_never_become_business_resources(self):
        owner = self.message_data('owner')
        admin = self.message_data('admin')
        self.store.enqueue({'id': 'owner'}, owner)
        self.store.enqueue({'id': 'admin'}, admin)
        self.users['b']['tenant_id'] = 'owner'
        self.assertEqual(self.store.accounts({'id': 'b'}), [])
        self.assertEqual(self.store.messages({'id': 'a'}), [])
        self.assertEqual(self.store.messages({'id': 'admin'})[0]['account_id'], admin['account_id'])
        self.users['a']['tenant_id'] = 'two'
        with self.assertRaises(LookupError):
            self.store.enqueue({'id': 'a', 'tenant_id': 'one'}, admin)
        self.assertEqual(self.store.messages({'id': 'a'}), [])

    def test_threads_bound_account_and_bot_creation(self):
        from hub import CapacityError
        self.store = self.HubStore(self.root, self.users.get, max_accounts=3, max_bots=2)

        def account_attempt(index):
            who = 'a' if index % 2 else 'b'
            try:
                self.account(who)
            except CapacityError:
                pass

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            list(pool.map(account_attempt, range(24)))
        selected = {}
        for who in ('a', 'b'):
            accounts = self.store.accounts({'id': who})
            self.assertEqual(len(accounts), 3)
            selected[who] = accounts[0]['id']

        def bot_attempt(index):
            who = 'a' if index % 2 else 'b'
            try:
                self.store.create_bot({'id': who}, dict(label='Bot', account_id=selected[who], playbook='Private'))
            except CapacityError:
                pass

        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
            list(pool.map(bot_attempt, range(24)))
        for who in ('a', 'b'):
            self.assertEqual(len(self.store.bots({'id': who})), 2)

    def test_queue_namespaces_and_explicit_empty_attachments(self):
        from hub import ConflictError
        data = self.message_data()
        first = self.store.enqueue({'id': 'a'}, data)
        self.assertEqual(first, self.store.enqueue({'id': 'a'}, dict(data, attachments=[])))
        second = self.store.enqueue({'id': 'a'}, dict(data, conversation_id='different'))
        self.assertNotEqual(first['id'], second['id'])
        with self.assertRaises(ConflictError):
            self.store.enqueue({'id': 'a'}, dict(data, attachments=[dict(name='x', media_type='text/plain', size=1)]))
        for mode in ('native', 'api', 'qr'):
            with self.assertRaises(ValueError):
                self.store.create_account({'id': 'a'}, dict(label='Gmail', channel='gmail', connection_mode=mode))

    def test_all_operations_work_with_socket_creation_forbidden(self):
        from unittest.mock import patch
        with patch('socket.socket', side_effect=AssertionError('Network forbidden')):
            data = self.message_data()
            self.store.enqueue({'id': 'a'}, data)
            self.assertEqual(len(self.store.accounts({'id': 'a'})), 1)
            self.assertEqual(len(self.store.bots({'id': 'a'})), 1)
            self.assertEqual(len(self.store.messages({'id': 'a'})), 1)
            self.assertEqual(self.store.status({'id': 'a'})['transports_active'], 0)

    def test_fresh_process_reopens_committed_queue(self):
        import json
        import subprocess
        data = self.message_data()
        expected = self.store.enqueue({'id': 'a'}, data)
        code = (
            "import json,sys;sys.path.insert(0,sys.argv[1]);from hub import HubStore;"
            "users=json.loads(sys.argv[3]);store=HubStore(sys.argv[2],users.get);"
            "print(json.dumps(store.messages({'id':'a'})))"
        )
        result = subprocess.run([sys.executable, '-B', '-c', code,
                                 str(Path(__file__).resolve().parents[1]), str(self.root), json.dumps(self.users)],
                                capture_output=True, text=True, timeout=30, check=True)
        self.assertEqual(json.loads(result.stdout), [expected])
        self.assertEqual(result.stderr, '')


if __name__ == '__main__':
    unittest.main()
