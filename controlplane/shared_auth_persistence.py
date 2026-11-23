"""Fixed-target auth persistence for the read-only shared-model broker.

No TCP listener, provider requests, caller-selected paths, or secret logging.
The broker retains Hermes' native auth.lock across read/refresh/save. This writer
must not acquire that lock again: it completes the caller's locked transaction.
"""
import json
import os
from pathlib import Path
import secrets
import socket
import socketserver
import struct
import time

ENDPOINT = Path('/run/assimilis-shared-auth/persist.sock')
AUTH_FILE = Path('/root/.hermes/auth.json')
MAX_BYTES = 2_000_000


def _read_exact(stream, count, deadline):
    chunks = bytearray()
    while len(chunks) < count:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError('Persistence deadline exceeded')
        stream.settimeout(remaining)
        part = stream.recv(count - len(chunks))
        if not part:
            raise ConnectionError('Incomplete persistence frame')
        chunks.extend(part)
    return bytes(chunks)


def _receive(stream):
    deadline = time.monotonic() + 5
    count = struct.unpack('!I', _read_exact(stream, 4, deadline))[0]
    if not 0 < count <= MAX_BYTES:
        raise ValueError('Invalid persistence frame size')
    return json.loads(_read_exact(stream, count, deadline))


def _send(stream, value):
    raw = json.dumps(value, ensure_ascii=True).encode()
    if len(raw) > MAX_BYTES:
        raise ValueError('Persistence frame exceeds limit')
    stream.sendall(struct.pack('!I', len(raw)) + raw)


def _validate(store):
    if not isinstance(store, dict) or not isinstance(store.get('providers'), dict):
        raise ValueError('Auth store object required')


def persist(store, endpoint: str | Path=ENDPOINT):
    _validate(store)
    # Never retry after dispatch: a lost acknowledgement has an uncertain outcome.
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as stream:
        stream.settimeout(5)
        stream.connect(str(endpoint))
        _send(stream, {'store': store})
        result = _receive(stream)
    if result != {'saved': True}:
        raise RuntimeError('Auth persistence unavailable')
    return True


def install(native, endpoint: str | Path=ENDPOINT):
    if getattr(native, '_assimilis_persistence_installed', False):
        return
    canonical = native._auth_file_path()

    def save(store, target_path=None):
        if target_path is not None and Path(target_path) != canonical:
            raise PermissionError('Foreign auth target rejected')
        # Keep native metadata semantics without copying the caller's store.
        from datetime import datetime, timezone
        store['version'] = getattr(native, 'AUTH_STORE_VERSION', 1)
        store['updated_at'] = datetime.now(timezone.utc).isoformat()
        persist(store, endpoint)
        return canonical

    native._save_auth_store = save
    native._assimilis_persistence_installed = True


def atomic_save(store, target=AUTH_FILE):
    """Only the service startup selects target; the IPC request cannot change it."""
    _validate(store)
    raw = json.dumps(store, ensure_ascii=True, indent=2).encode()
    if len(raw) > MAX_BYTES:
        raise ValueError('Auth store too large')
    # Open a trusted directory once; never follow a caller-controlled file link.
    directory = os.open(target.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    temporary = '.auth_' + secrets.token_hex(16)
    try:
        try:
            current = os.stat(target.name, dir_fd=directory, follow_symlinks=False)
            import stat
            if not stat.S_ISREG(current.st_mode) or current.st_uid != os.getuid():
                raise PermissionError('Unsafe canonical auth store')
        except FileNotFoundError:
            pass
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=directory)
        with os.fdopen(fd, 'wb') as output:
            output.write(raw)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, target.name, src_dir_fd=directory, dst_dir_fd=directory)
        os.fsync(directory)
    finally:
        try:
            os.unlink(temporary, dir_fd=directory)
        except FileNotFoundError:
            pass
        os.close(directory)
    return target


def make_server(endpoint, saver, expected_uid=0):
    class Handler(socketserver.BaseRequestHandler):
        def handle(self):
            self.request.settimeout(5)
            try:
                _, uid, _ = struct.unpack('3i', self.request.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
                if uid != expected_uid:
                    return
                data = _receive(self.request)
                if not isinstance(data, dict) or set(data) != {'store'}:
                    raise ValueError('Unsupported persistence request')
                _validate(data['store'])
                saver(data['store'])
                _send(self.request, {'saved': True})
            except Exception:
                # Errors intentionally contain no store contents or token strings.
                try:
                    _send(self.request, {'saved': False})
                except OSError:
                    pass

    class Server(socketserver.UnixStreamServer):
        def handle_error(self, request, client_address):
            pass

    server = Server(str(endpoint), Handler)
    os.chmod(endpoint, 0o600)
    return server


if __name__ == '__main__':
    # RuntimeDirectory is root-owned 0700 and cleaned by systemd on stop.
    with make_server(ENDPOINT, atomic_save) as server:
        server.serve_forever()
