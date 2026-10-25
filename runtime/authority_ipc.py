"""Private reverse authority IPC, staged only; no automatic listeners or keys.

Account UID listens/accepts (never connect); dedicated broker UID connects.
SO_PEERCRED authenticates both ends. Trusted deployment owns the private parent
and group. No browser interface. A dead connection revokes all its authority.
"""
import concurrent.futures
import os
import select
import socket
import stat
import struct
import threading
import time

import egress_broker as broker


def peer(sock, uid):
    actual = struct.unpack('3i', sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
    if actual != uid:
        raise broker.Denied('egress_denied')


class RPC:
    """Bounded duplex RPC: one reader, serialized writes, eight active handlers.

    Reverse checks run independently of issue calls to avoid reentrant deadlock.
    Frames inherit absolute receive and send deadlines; requests have a 2s lease.
    Unknown/late replies or malformed methods close the channel, not a retry.
    """
    def __init__(self, sock, dispatch, on_close=lambda: None):
        self.sock, self.dispatch, self.on_close = sock, dispatch, on_close
        self.closed = threading.Event()
        self.lock, self.send_lock = threading.Lock(), threading.Lock()
        self.pending = {}
        self.serial = 0
        self.slots = threading.BoundedSemaphore(8)
        self.pool = concurrent.futures.ThreadPoolExecutor(max_workers=8)
        self.reader = threading.Thread(target=self.read, daemon=True)
        self.reader.start()

    def send(self, value, *, deadline=None):
        deadline = time.monotonic()+2 if deadline is None else deadline
        if not self.send_lock.acquire(timeout=max(0, deadline-time.monotonic())):
            raise broker.Denied('egress_denied')
        try:
            if self.closed.is_set():
                raise broker.Denied('egress_denied')
            broker.transmit(self.sock, value, broker.MAX_REQUEST,
                            timeout=max(0.001, deadline-time.monotonic()))
        finally:
            self.send_lock.release()

    def call(self, method, args):
        deadline = time.monotonic()+2
        waiter = concurrent.futures.Future()
        with self.lock:
            if self.closed.is_set() or len(self.pending) >= 8:
                raise broker.Denied('egress_denied')
            self.serial += 1
            ident = self.serial
            self.pending[ident] = waiter
        try:
            self.send({'id':ident, 'method':method, 'args':args}, deadline=deadline)
            value = waiter.result(timeout=max(0, deadline-time.monotonic()))
            if set(value) != {'id','result'}:
                raise broker.Denied('egress_denied')
            return value['result']
        except Exception:
            self.close()
            raise broker.Denied('egress_denied') from None
        finally:
            with self.lock:
                self.pending.pop(ident, None)

    def handle(self, value):
        try:
            try:
                result = self.dispatch(value['method'], value['args'])
                response = {'id':value['id'], 'result':result}
            except Exception:
                response = {'id':value['id'], 'error':'egress_denied'}
            self.send(response)
        except Exception:
            self.close()
        finally:
            self.slots.release()

    def read(self):
        try:
            while not self.closed.is_set():
                if not select.select([self.sock], [], [], 0.1)[0]:
                    continue
                value = broker.receive(self.sock, broker.MAX_REQUEST, timeout=2)
                if (type(value) is not dict or type(value.get('id')) is not int
                        or not 1 <= value['id'] <= 2**53):
                    raise broker.Denied('egress_denied')
                if set(value) == {'id','method','args'}:
                    if (type(value['method']) is not str or type(value['args']) is not dict
                            or not self.slots.acquire(blocking=False)):
                        raise broker.Denied('egress_denied')
                    self.pool.submit(self.handle, value)
                elif set(value) in ({'id','result'}, {'id','error'}):
                    with self.lock:
                        waiter = self.pending.get(value['id'])
                    if waiter is None or waiter.done():
                        raise broker.Denied('egress_denied')
                    waiter.set_result(value)
                else:
                    raise broker.Denied('egress_denied')
        except Exception:
            self.close()

    def close(self):
        if self.closed.is_set():
            return
        self.closed.set()
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.sock.close()
        with self.lock:
            for waiter in self.pending.values():
                if not waiter.done():
                    waiter.set_exception(broker.Denied('egress_denied'))
        self.on_close()
        self.pool.shutdown(wait=False, cancel_futures=True)


class RemoteAuthority:
    def __init__(self, rpc):
        self.rpc = rpc

    def issue(self, scope, operation, credential, *, expected, ttl=30):
        return self.rpc.call('issue', dict(scope=scope, operation=operation,
                             credential=credential, expected=expected, ttl=ttl))

    def cancel(self, scope):
        return self.rpc.call('cancel', {'scope':scope})


class AccountListener:
    """One authenticated broker lifecycle. Construct only in trusted account code."""
    def __init__(self, path, *, broker_uid, check):
        self.path, self.broker_uid, self.check = path, broker_uid, check
        self.rpc = None
        self.listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.listener.bind(path)
        os.chmod(path, 0o660)
        self.listener.listen(1)
        self.listener.settimeout(5)

    def accept(self):
        if self.rpc is not None:
            raise broker.Denied('egress_denied')
        sock, _ = self.listener.accept()
        try:
            peer(sock, self.broker_uid)
            def dispatch(method, args):
                if method != 'check' or set(args) != {'scope'}:
                    raise broker.Denied('egress_denied')
                return self.check(args['scope']) is True
            self.rpc = RPC(sock, dispatch)
            return RemoteAuthority(self.rpc)
        except Exception:
            sock.close()
            raise

    def close(self):
        if self.rpc is not None:
            self.rpc.close()
        self.listener.close()
        try:
            os.unlink(self.path)
        except FileNotFoundError:
            pass


class BrokerConnection:
    def __init__(self, path, *, account_uid, sender=None, oauth_app=None):
        info = os.lstat(path)
        if (not stat.S_ISSOCK(info.st_mode) or info.st_uid != account_uid
                or stat.S_IMODE(info.st_mode) != 0o660):
            raise broker.Denied('egress_denied')
        self.rpc = None
        self.authority = broker.Authority(check=self.check, sender=sender, oauth_app=oauth_app)
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.settimeout(2)
            sock.connect(path)
            peer(sock, account_uid)
            self.rpc = RPC(sock, self.dispatch, self.revoke)
        except Exception:
            sock.close()
            raise broker.Denied('egress_denied') from None

    def check(self, scope):
        try:
            return self.rpc is not None and self.rpc.call('check', {'scope':scope}) is True
        except Exception:
            return False

    def dispatch(self, method, args):
        if method == 'issue' and set(args) == {'scope','operation','credential','expected','ttl'}:
            return self.authority.issue(**args)
        if method == 'cancel' and set(args) == {'scope'}:
            self.authority.cancel(args['scope'])
            return True
        raise broker.Denied('egress_denied')

    def revoke(self):
        with self.authority.lock:
            for entry in self.authority.grants.values():
                entry['stop'].set()
                entry['credential'] = None

    def close(self):
        if self.rpc is not None:
            self.rpc.close()
        self.revoke()
