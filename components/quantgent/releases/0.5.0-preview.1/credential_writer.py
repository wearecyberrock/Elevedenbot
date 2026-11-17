"""Fixed-target credential writer. No network, shell commands or credential logging."""
import json
import os
from pathlib import Path
import pwd
import re
import socket
import stat
import struct
import time
import uuid

TARGET = Path('/etc/assimilis/quantgent.env')
SOCKET = '/run/assimilis-quantgent-credential-writer/writer.sock'
KEYS = ('DERIV_PAT', 'DERIV_APP_ID', 'DERIV_ACCOUNT_ID')

def validate(values):
    if not isinstance(values, dict) or set(values) not in (set(KEYS), set(KEYS) | {'DERIV_ACCOUNT_TYPE'}):
        raise ValueError('Exactly three credential fields are required')
    if values.get('DERIV_ACCOUNT_TYPE', 'demo') not in ('demo', 'real'):
        raise ValueError('Invalid account environment')
    pat = values['DERIV_PAT']
    if not isinstance(pat, str) or not 8 <= len(pat) <= 4096 or any(ord(c) < 33 or ord(c) > 126 for c in pat):
        raise ValueError('PAT must be a nonblank token without whitespace or control characters')
    for key in KEYS[1:]:
        if not isinstance(values[key], str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', values[key]):
            raise ValueError('Invalid App ID or account ID')
    return values

def authorized_peer(peer_uid, allowed_uid):
    return peer_uid == allowed_uid

def save_credentials(target, values, owner_uid=0):
    validate(values)
    target = Path(target)
    parent = target.parent.lstat()
    if not stat.S_ISDIR(parent.st_mode) or parent.st_uid != owner_uid or stat.S_IMODE(parent.st_mode) & 0o022:
        raise ValueError('Credential directory must be private and owned by the writer')
    try:
        old = target.lstat()
        if not stat.S_ISREG(old.st_mode) or old.st_uid != owner_uid or stat.S_IMODE(old.st_mode) != 0o600:
            raise ValueError('Credential file ownership or permissions are invalid')
    except FileNotFoundError:
        pass
    revision = str(uuid.uuid4())
    data = ''.join(key+'='+values[key]+'\n' for key in KEYS)+'DERIV_ACCOUNT_TYPE='+values.get('DERIV_ACCOUNT_TYPE', 'demo')+'\nDERIV_REVISION='+revision+'\n'
    temporary = target.with_name('.quantgent-'+revision+'.new')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, target)
        directory_fd = os.open(target.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
        saved = target.lstat()
        if saved.st_uid != owner_uid or stat.S_IMODE(saved.st_mode) != 0o600 or target.read_text() != data:
            raise OSError('Credential persistence verification failed')
    finally:
        temporary.unlink(missing_ok=True)
    return {'saved': True, 'revision': revision}

def handle(connection, allowed_uid):
    peer_uid = struct.unpack('3i', connection.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
    if not authorized_peer(peer_uid, allowed_uid):
        connection.sendall(b'{"error":"permission_denied"}\n')
        return
    deadline = time.monotonic()+4
    frame = b''
    while b'\n' not in frame:
        remaining = deadline-time.monotonic()
        if remaining <= 0:
            raise ValueError('Frame deadline exceeded')
        connection.settimeout(remaining)
        block = connection.recv(2048)
        if not block:
            raise ValueError('Incomplete frame')
        frame += block
        if len(frame) > 8192:
            raise ValueError('Frame too large')
    first, extra = frame.split(b'\n', 1)
    if extra:
        raise ValueError('Only one frame is allowed')
    values = json.loads(first)
    result = save_credentials(TARGET, values)
    connection.sendall(json.dumps(result).encode()+b'\n')

def main():
    if os.getuid() != 0:
        raise SystemExit('The fixed-target writer requires root')
    allowed_uid = pwd.getpwnam('assimilis-quantgent').pw_uid
    try:
        os.unlink(SOCKET)
    except FileNotFoundError:
        pass
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
        server.bind(SOCKET)
        os.chmod(SOCKET, 0o660)
        server.listen(8)
        while True:
            connection, _ = server.accept()
            with connection:
                try:
                    handle(connection, allowed_uid)
                except Exception:
                    # Never log frame contents, exceptions or credential values.
                    try:
                        connection.sendall(b'{"error":"credential_save_failed"}\n')
                    except OSError:
                        pass

if __name__ == '__main__':
    main()
