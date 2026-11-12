"""Real accepted-connection IPC fixtures; no external providers or secrets."""
import os
from pathlib import Path
import socket
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import egress_broker as broker


class AuthorityIPCTests(unittest.TestCase):
    def test_writer_backpressure_is_inside_the_rpc_deadline(self):
        from authority_ipc import AccountListener, BrokerConnection
        import concurrent.futures
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                       check=lambda scope: True)
            connection = BrokerConnection(listener.path, account_uid=os.getuid())
            remote = listener.accept()
            pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
            remote.rpc.send_lock.acquire()
            try:
                pending = pool.submit(remote.rpc.call, 'cancel', {'scope':{}})
                try:
                    with self.assertRaises(broker.Denied):
                        pending.result(timeout=2.6)
                except concurrent.futures.TimeoutError:
                    self.fail('writer lock escaped the RPC deadline')
                self.assertTrue(remote.rpc.closed.is_set())
            finally:
                remote.rpc.send_lock.release()
                connection.close()
                listener.close()
                pool.shutdown(wait=True)

    def test_incomplete_authority_frame_has_absolute_two_second_deadline(self):
        from authority_ipc import AccountListener
        import struct
        import time
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                       check=lambda scope: True)
            stop = threading.Event()
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as raw:
                raw.connect(listener.path)
                remote = listener.accept()
                raw.sendall(struct.pack('!I', 10000))
                def trickle():
                    try:
                        while not stop.wait(0.05):
                            raw.sendall(b' ')
                    except OSError:
                        pass
                writer = threading.Thread(target=trickle)
                writer.start()
                start = time.monotonic()
                try:
                    self.assertTrue(remote.rpc.closed.wait(2.6), 'slow frame exceeded authority lease')
                    self.assertLess(time.monotonic()-start, 2.6)
                finally:
                    stop.set()
                    writer.join(1)
                    listener.close()

    def test_check_deadline_closes_channel_and_pending_requests_are_bounded(self):
        from authority_ipc import AccountListener, BrokerConnection
        import concurrent.futures
        import time
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            release = threading.Event()
            entered = threading.Event()
            def check(scope):
                entered.set()
                release.wait(4)
                return True
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(), check=check)
            connection = BrokerConnection(listener.path, account_uid=os.getuid())
            listener.accept()
            start = time.monotonic()
            try:
                with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
                    calls = [pool.submit(connection.check, {'revision':str(i)}) for i in range(8)]
                    self.assertTrue(entered.wait(1))
                    deadline = time.monotonic()+1
                    while len(connection.rpc.pending) < 8 and time.monotonic() < deadline:
                        time.sleep(0.005)
                    self.assertEqual(len(connection.rpc.pending), 8)
                    self.assertFalse(connection.check({'revision':'overflow'}))
                    self.assertTrue(all(call.result(timeout=3) is False for call in calls))
                self.assertTrue(connection.rpc.closed.is_set())
                self.assertLess(time.monotonic()-start, 3)
                self.assertEqual(connection.rpc.pending, {})
            finally:
                release.set()
                connection.close()
                listener.close()

    def test_ambiguous_json_frames_close_the_authority_channel(self):
        from authority_ipc import AccountListener
        import struct
        for raw in (b'{"id":1,"id":2,"method":"check","args":{"scope":{}}}',
                    b'{"id":1,"method":"check","args":{"scope":{"revision":NaN}}}'):
            with self.subTest(raw=raw), tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
                listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                           check=lambda scope: True)
                try:
                    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
                        conn.connect(listener.path)
                        remote = listener.accept()
                        conn.sendall(struct.pack('!I',len(raw))+raw)
                        self.assertTrue(remote.rpc.closed.wait(1))
                finally:
                    listener.close()

    def test_wrong_peer_and_oversized_frame_are_denied(self):
        from authority_ipc import AccountListener, BrokerConnection
        import struct
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid()+1,
                                       check=lambda scope: True)
            try:
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as raw:
                    raw.connect(listener.path)
                    with self.assertRaises(broker.Denied):
                        listener.accept()
            finally:
                listener.close()
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                       check=lambda scope: True)
            try:
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as raw:
                    raw.connect(listener.path)
                    remote = listener.accept()
                    raw.sendall(struct.pack('!I', broker.MAX_REQUEST+1))
                    self.assertTrue(remote.rpc.closed.wait(1))
            finally:
                listener.close()

    def test_unknown_method_is_denied_without_dispatching_a_destination(self):
        from authority_ipc import AccountListener, BrokerConnection
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                       check=lambda scope: True)
            connection = BrokerConnection(listener.path, account_uid=os.getuid())
            remote = listener.accept()
            try:
                with self.assertRaises(broker.Denied):
                    remote.rpc.call('fetch', {'host':'127.0.0.1','path':'/owner'})
                self.assertTrue(remote.rpc.closed.is_set())
                self.assertEqual(connection.authority.grants, {})
            finally:
                connection.close()
                listener.close()

    def test_disconnect_and_cancel_interrupt_inflight_requests(self):
        from authority_ipc import AccountListener, BrokerConnection
        for action in ('cancel', 'disconnect'):
            with self.subTest(action=action), tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
                listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                           check=lambda scope: True)
                accepted = []
                accepting = threading.Thread(target=lambda: accepted.append(listener.accept()))
                accepting.start()
                started = threading.Event()
                def sender(method, host, path, headers, body, stop):
                    started.set()
                    self.assertTrue(stop.wait(2))
                    return 200, 'application/json', b'{}'
                connection = BrokerConnection(listener.path, account_uid=os.getuid(), sender=sender)
                accepting.join(2)
                remote = accepted[0]
                scope = dict(tenant_id='a', user_id='same', account_id='same', context_id='same',
                             request_id='same', revision='1')
                grant = remote.issue(scope, 'inference', dict(provider='openai', model='fixture', key='fixture'),
                                     expected=dict(history=[], prompt='hello'))
                payload = dict(model='fixture', messages=[dict(role='system', content='worker'),
                               dict(role='user', content='hello')], max_tokens=512, stream=False)
                denied = []
                def turn():
                    try:
                        connection.authority.exchange(grant, payload)
                    except broker.Denied:
                        denied.append(True)
                running = threading.Thread(target=turn)
                running.start()
                self.assertTrue(started.wait(2))
                if action == 'cancel':
                    remote.cancel(scope)
                else:
                    listener.close()
                running.join(3)
                self.assertEqual(denied, [True])
                connection.close()
                listener.close()

    def test_reverse_connection_issues_and_rechecks_canonical_authority(self):
        try:
            from authority_ipc import AccountListener, BrokerConnection
        except ImportError:
            self.fail('accepted-connection authority IPC missing')
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            valid = [True]
            listener = AccountListener(str(Path(directory)/'authority.sock'), broker_uid=os.getuid(),
                                       check=lambda scope: valid[0])
            self.addCleanup(listener.close)
            accepted = []
            thread = threading.Thread(target=lambda: accepted.append(listener.accept()))
            thread.start()
            calls = []
            def sender(*args):
                calls.append(args)
                return 200, 'application/json', b'{}'
            connection = BrokerConnection(listener.path, account_uid=os.getuid(), sender=sender)
            self.addCleanup(connection.close)
            thread.join(2)
            self.assertFalse(thread.is_alive())
            remote = accepted[0]
            scope = dict(tenant_id='a', user_id='same', account_id='same', context_id='same',
                         request_id='same', revision='1')
            credential = dict(provider='openai', model='fixture', key='fixture-selected')
            expected = dict(history=[], prompt='hello', context_text='approved')
            grant = remote.issue(scope, 'inference', credential, expected=expected)
            payload = dict(model='fixture', messages=[dict(role='system', content='worker'),
                          dict(role='user', content='hello')], max_tokens=512, stream=False)
            self.assertEqual(connection.authority.exchange(grant, payload)[0], 200)
            self.assertEqual(calls[0][3]['Authorization'], 'Bearer fixture-selected')
            grant = remote.issue(scope, 'inference', credential, expected=expected)
            valid[0] = False
            with self.assertRaises(broker.Denied):
                connection.authority.exchange(grant, payload)
            self.assertEqual(len(calls), 1)


if __name__ == '__main__':
    unittest.main()
