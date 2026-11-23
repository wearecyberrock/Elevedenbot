"""Operator-only consistent copy of the control-plane state directory for deploys.

SQLite files are copied with the online backup API, so a running service can
keep writing; every other regular file is copied byte for byte with its mode.
The copy is checked before it is reported. Restoring is a manual operator step:
stop the services, then copy the files back.
  python3 -I controlplane/state_backup.py STATE DESTINATION
"""
from contextlib import closing
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import sys

SQLITE_HEADER = b'SQLite format 3\x00'


def _is_sqlite(path):
    with path.open('rb') as f:
        return f.read(16) == SQLITE_HEADER


def _copy_sqlite(source, target):
    with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True, timeout=30)) as src, \
         closing(sqlite3.connect(target)) as dst:
        src.backup(dst)
        if dst.execute('pragma integrity_check').fetchone()[0] != 'ok':
            raise ValueError('backup of %s failed its integrity check' % source.name)


def backup(state, destination):
    state, destination = Path(state), Path(destination)
    if state.is_symlink() or not state.is_dir():
        raise ValueError('state must be a real directory')
    destination.mkdir(mode=0o700)
    copied = []
    for root, dirs, files in os.walk(state):
        here = Path(root)
        rel = here.relative_to(state)
        (destination / rel).mkdir(mode=0o700, exist_ok=True)
        for name in sorted(files):
            source = here / name
            info = source.lstat()
            # WAL and journal files are folded in by the backup API.
            if name.endswith(('-wal', '-shm', '-journal')):
                continue
            if not stat.S_ISREG(info.st_mode):
                raise ValueError('refusing non-regular state file %s' % (rel / name))
            target = destination / rel / name
            if _is_sqlite(source):
                _copy_sqlite(source, target)
            else:
                shutil.copyfile(source, target)
            os.chmod(target, stat.S_IMODE(info.st_mode))
            if os.geteuid() == 0:
                os.chown(target, info.st_uid, info.st_gid)
            copied.append(str(rel / name))
    return copied


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print('usage: state_backup.py STATE DESTINATION', file=sys.stderr)
        return 2
    os.umask(0o077)
    files = backup(*args)
    print('%d files backed up to %s' % (len(files), args[1]))
    return 0


if __name__ == '__main__':
    sys.exit(main())
