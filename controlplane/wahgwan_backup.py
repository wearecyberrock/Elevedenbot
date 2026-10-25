"""Operator-only hub database/media snapshots; never a customer HTTP route.

This preserves hub state only. Canonical identity/vault/key and service backups
remain separate operator obligations. Hashes detect corruption, not authenticity.
"""
from contextlib import closing
import hashlib
import json
import os
import re
from pathlib import Path
import shutil
import sqlite3
import stat
import tempfile

FORMAT = 'assimilis-hub-backup-v1'
BLOB = re.compile(r'media/[0-9a-f]{32}/[0-9a-f]{64}')
DEFAULT_MAX_BYTES = 512 * 1024 * 1024


class _Budget:
    def __init__(self, maximum):
        if type(maximum) is not int or maximum < 1:
            raise ValueError('Invalid snapshot byte budget')
        self.maximum = maximum
        self.used = 0

    def take(self, amount):
        if type(amount) is not int or amount < 0 or amount > self.maximum - self.used:
            raise ValueError('Snapshot exceeds its byte budget')
        self.used += amount


def _relative(value):
    if not isinstance(value, str) or (value != 'hub.sqlite3' and BLOB.fullmatch(value) is None):
        raise ValueError('Invalid snapshot member path')
    return value


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _real(path):
    path = Path(path).absolute()
    if '..' in path.parts or any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError('Snapshot paths must not contain symlinks')
    return path


def _read(path, max_bytes=DEFAULT_MAX_BYTES):
    path = _real(path)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise ValueError('Snapshot members must be regular files')
        if os.fstat(stream.fileno()).st_size > max_bytes:
            raise ValueError('Snapshot exceeds its byte budget')
        data = stream.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise ValueError('Snapshot exceeds its byte budget')
        return data


def _write(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def _stage(destination):
    destination = _real(destination)
    if destination.exists() or destination.is_symlink():
        raise FileExistsError('Destination must be new')
    return destination, Path(tempfile.mkdtemp(prefix='.' + destination.name + '-', dir=destination.parent))


def _publish(stage, destination):
    # Linux RENAME_NOREPLACE makes the final check atomic, including a competing
    # empty directory. Never fall back to rename(), which can replace that path.
    import ctypes
    import errno
    library = ctypes.CDLL(None, use_errno=True)
    rename = getattr(library, 'renameat2', None)
    if rename is None:
        raise OSError(errno.ENOSYS, 'Atomic no-replace publication is unavailable')
    rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    if rename(-100, os.fsencode(stage), -100, os.fsencode(destination), 1) != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def _blob_references(db):
    blobs = {}
    for scope, raw in db.execute('SELECT scope,data FROM messages'):
        for item in json.loads(raw).get('attachments', []):
            if item.get('status') == 'stored':
                digest = item['sha256']
                relative = _relative('media/' + _digest(scope.encode())[:32] + '/' + digest)
                blobs[relative] = digest
    return blobs


def snapshot_hub(source, destination, *, max_bytes=DEFAULT_MAX_BYTES):
    budget = _Budget(max_bytes)
    source = _real(source)
    _real(source/'hub.sqlite3')
    destination, stage = _stage(destination)
    try:
        # All current hub media mutations hold BEGIN IMMEDIATE too. A separate
        # read connection backs up while this connection fences their writers.
        with closing(sqlite3.connect(source/'hub.sqlite3', timeout=5)) as fence:
            fence.execute('BEGIN IMMEDIATE')
            _write(stage/'hub.sqlite3', b'')
            with closing(sqlite3.connect(source/'hub.sqlite3')) as reader, closing(sqlite3.connect(stage/'hub.sqlite3')) as output:
                budget.take(reader.execute('PRAGMA page_count').fetchone()[0] * reader.execute('PRAGMA page_size').fetchone()[0])
                reader.backup(output)
                blobs = _blob_references(output)
                for relative, digest in blobs.items():
                    data = _read(source/relative, min(16 * 1024 * 1024, budget.maximum - budget.used))
                    budget.take(len(data))
                    if _digest(data) != digest:
                        raise ValueError('Stored media failed integrity verification')
                    _write(stage/relative, data)
            fence.rollback()
        files = []
        for path in sorted(p for p in stage.rglob('*') if p.is_file()):
            data = path.read_bytes()
            files.append(dict(path=str(path.relative_to(stage)), size=len(data), sha256=_digest(data)))
        manifest = dict(format=FORMAT, files=files)
        _write(stage/'manifest.json', (json.dumps(manifest, sort_keys=True) + '\n').encode())
        _publish(stage, destination)
        return manifest
    except BaseException:
        shutil.rmtree(stage)
        raise


def restore_hub(source, destination, *, max_bytes=DEFAULT_MAX_BYTES):
    budget = _Budget(max_bytes)
    source = _real(source)
    destination, stage = _stage(destination)
    try:
        manifest = json.loads(_read(source/'manifest.json', min(max_bytes, 8 * 1024 * 1024)))
        if manifest.get('format') != FORMAT:
            raise ValueError('Unsupported snapshot format')
        for record in manifest['files']:
            _relative(record['path'])
            budget.take(record['size'])
        for record in manifest['files']:
            data = _read(source/record['path'], record['size'])
            if len(data) != record['size'] or _digest(data) != record['sha256']:
                raise ValueError('Snapshot integrity verification failed')
            _write(stage/record['path'], data)
        with closing(sqlite3.connect(stage/'hub.sqlite3')) as db:
            if db.execute('PRAGMA integrity_check').fetchone() != ('ok',):
                raise ValueError('Database integrity verification failed')
            expected = set(_blob_references(db)) | {'hub.sqlite3'}
            if expected != {r['path'] for r in manifest['files']}:
                raise ValueError('Snapshot does not match database media references')
        _publish(stage, destination)
        return dict(restored=True, format=FORMAT)
    except BaseException:
        shutil.rmtree(stage)
        raise


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description='Private operator hub/media backup and restore; never overwrites a destination')
    parser.add_argument('operation', choices=('backup', 'restore'))
    parser.add_argument('--source', required=True)
    parser.add_argument('--destination', required=True)
    parser.add_argument('--max-bytes', type=int, default=DEFAULT_MAX_BYTES)
    args = parser.parse_args(argv)
    try:
        if args.operation == 'backup':
            result = snapshot_hub(args.source, args.destination, max_bytes=args.max_bytes)
            result = dict(status='snapshot_created', format=FORMAT, files=len(result['files']))
        else:
            result = restore_hub(args.source, args.destination, max_bytes=args.max_bytes)
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error):
        # No customer text, secrets or attacker-controlled paths in CLI output.
        print(json.dumps(dict(status='error', error='Snapshot operation failed; no destination was published')))
        return 1
    print(json.dumps(result))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
