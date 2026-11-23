"""Apply the note language in the vault: remember(...) becomes a kept fact, due(...) a HES calendar reminder.

    python3 -I controlplane/notes_directives.py apply [--dry-run]

Run every 5 minutes by assimilis-notes-directives.timer. Each call is applied once: its key (the call plus what it
covers) is recorded in the state file, so editing a note does not repeat old calls, and changing a call's text
applies the new one. Calls inside private() parts, code blocks and the Assimilis add-on pages are never read.
"""
from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import tempfile
import time
import uuid
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import note_language as nl  # noqa: E402

MEMORY_SOCKET = '/run/assimilis-wahgwan-link/memory.sock'
HES_SPOOL = Path('/var/lib/assimilis-owner-agent/outbox')
STATE = Path(os.environ.get('ASSIMILIS_NOTES_DIRECTIVES_STATE') or '/var/lib/assimilis-notes/directives-applied.json')
SKIP_DIRS = {'_assimilis'}
SKIP_FILES = {'CONFIG.md'}
MAX_BYTES = 1_000_000


def default_vault():
    return Path(os.environ.get('ASSIMILIS_NOTES_VAULT') or Path.home() / 'workspace' / 'assimilis-memory')


def note_files(vault):
    """The vault's notes: Markdown outside dot folders, the add-ons and SilverBullet's settings page."""
    vault = Path(vault)
    for dirpath, dirnames, filenames in os.walk(vault, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith('.') and not (Path(dirpath) == vault and d in SKIP_DIRS))
        for name in sorted(filenames):
            p = Path(dirpath) / name
            if name.startswith('.') or not name.lower().endswith('.md') or p.is_symlink():
                continue
            if Path(dirpath) == vault and name in SKIP_FILES:
                continue
            try:
                if p.stat().st_size <= MAX_BYTES:
                    yield p
            except OSError:
                continue


def ask_memory(message, path=MEMORY_SOCKET, timeout=10.0):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        sock.connect(path)
        sock.sendall(json.dumps(message).encode() + b'\n')
        buffer = b''
        while b'\n' not in buffer:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buffer += chunk
    answer = json.loads(buffer.split(b'\n', 1)[0] or b'{}')
    return answer if isinstance(answer, dict) else {}


def send_hes(ops, spool=HES_SPOOL, wait=0):
    """Hand HES ops to the owner agent bridge (the same spool `assimilis-hes ops` uses).
    wait=0 returns at once with None; otherwise waits up to `wait` seconds and returns HES's answer."""
    spool = Path(spool)
    spool.mkdir(mode=0o700, parents=True, exist_ok=True)
    name = uuid.uuid4().hex
    temp = spool / (name + '.tmp')
    temp.write_text(json.dumps(dict(kind='hes', action='ops', ops=list(ops)[:10])))
    os.chmod(temp, 0o600)
    temp.rename(spool / (name + '.json'))
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        result = spool / (name + '.result')
        if result.exists():
            try:
                return json.loads(result.read_text())
            except ValueError:
                return dict(ok=False, error='unreadable answer')
        time.sleep(0.5)
    return None if not wait else dict(ok=False, error='no answer from the owner agent bridge')


def reminder_op(item):
    """A due(...) item as a HES check-in on the calendar (09:00 when no time was given)."""
    return dict(op='checkin', text=('Due: ' + item['title'])[:140], date=item['date'], at=item['at'] or '09:00', module='study')


def pending(vault, applied, today=None):
    """[(path, directive, what)] not applied yet: what is a list of facts or a calendar item."""
    out = []
    for path in note_files(vault):
        try:
            text = path.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        if 'remember(' not in text and 'due(' not in text:
            continue
        for d in nl.outside_private(nl.parse(text)):
            if d.key in applied:
                continue
            if d.verb == 'remember':
                facts = nl.remembered_facts([d])
                if facts:
                    out.append((path, d, facts))
            elif d.verb == 'due':
                item = nl.due_item(d, today)
                if item:
                    out.append((path, d, item))
    return out


def load_state(path=STATE):
    try:
        data = json.loads(Path(path).read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state, path=STATE):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.directives-')
    with os.fdopen(fd, 'w') as f:
        json.dump(state, f, indent=1, sort_keys=True)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def apply(vault=None, state_path=STATE, dry_run=False, memory=ask_memory, hes=send_hes, today=None):
    """Apply every new remember(...)/due(...) once. Returns [{'verb', 'path', 'what', 'ok'}]."""
    vault = Path(vault or default_vault())
    state = load_state(state_path)
    report = []
    for path, d, what in pending(vault, state, today):
        rel = path.relative_to(vault).as_posix()
        ok, error = True, None
        if not dry_run:
            try:
                if d.verb == 'remember':
                    answer = memory(dict(op='learn', text=nl.remember_block(what)))
                else:
                    answer = hes([reminder_op(what)], wait=30)
                ok = bool(answer and answer.get('ok'))
                error = None if ok else (answer or {}).get('error')
            except (OSError, ValueError) as e:
                ok, error = False, type(e).__name__
            if ok:
                state[d.key] = dict(verb=d.verb, path=rel, at=datetime.now().isoformat(timespec='seconds'))
        report.append(dict(verb=d.verb, path=rel, what=what, ok=ok, error=error))
    if report and not dry_run:
        save_state(state, state_path)
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(prog='notes_directives', description=__doc__.splitlines()[0])
    parser.add_argument('action', choices=('apply',))
    parser.add_argument('--dry-run', action='store_true', help='list what would be applied, change nothing')
    args = parser.parse_args(argv)
    report = apply(dry_run=args.dry_run)
    for r in report:
        what = r['what'] if isinstance(r['what'], dict) else '; '.join(r['what'])
        print('%s %s %s: %s%s' % ('would apply' if args.dry_run else ('applied' if r['ok'] else 'FAILED'),
                                  r['verb'], r['path'], json.dumps(what, ensure_ascii=False), '' if r['ok'] else ' (%s)' % r['error']))
    return 0 if all(r['ok'] for r in report) else 1


if __name__ == '__main__':
    sys.exit(main())
