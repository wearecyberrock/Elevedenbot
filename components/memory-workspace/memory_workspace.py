"""Owner-local Assimilis Memory. No HTTP server, global memory import or board clone."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import time

# The live Angel board file stayed in the old bot folder when Angel's code moved to components/angel.
LEGACY = Path('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/angel')
NOTE_ROOTS = ('.assimilis-system-map/notes', '.assimilis-memory/notes')
MAX_NOTE = 65536
MAX_FILES = 1000
MAX_TOTAL = 8 * 1024 * 1024
OPS = {
    'add': {'title', 'detail', 'priority'},
    'claim': {'task', 'text'}, 'note': {'task', 'text'},
    'review': {'task', 'text'}, 'done': {'task', 'text'},
    'block': {'task', 'text'}, 'release': {'task', 'text'},
    'handoff': {'task', 'to', 'text'},
    'approve': {'task', 'text'}, 'reject': {'task', 'text'},
}
FIELDS = {
    'map': set(), 'search': {'query'}, 'read_note': {'path'},
    'write_note': {'path', 'content', 'expected_hash', 'owner_intent'},
    'reindex': {'owner_intent'}, 'coordination': set(),
    'coordination_mutate': {'operation', 'arguments', 'owner_intent'},
    'snapshot': {'owner_intent'},
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


class Adapter:
    """Instantiate only from trusted owner dispatch. board/actor are NOT model params."""
    def __init__(self, workspace, *, board=None, actor='assimilis'):
        self.root = Path(workspace)
        if not self.root.is_absolute() or self.root.resolve() != self.root or not self.root.is_dir():
            raise ValueError('Workspace must be an approved absolute real directory')
        self.board = Path(board) if board is not None else LEGACY / 'board.json'
        self.actor = actor
        if not isinstance(actor, str) or not __import__('re').fullmatch('[a-z0-9][a-z0-9_-]{1,23}', actor):
            raise ValueError('Invalid trusted actor')

    def path(self, relative):
        if not isinstance(relative, str) or not relative or '\\' in relative:
            raise ValueError('Invalid relative path')
        parts = relative.split('/')
        if any(p in ('', '.', '..') for p in parts) or relative.startswith('/'):
            raise ValueError('Invalid relative path')
        p = self.root
        for part in parts:
            p = p / part
            if p.is_symlink():
                raise ValueError('Symlink not permitted')
        return p

    def read(self, relative, limit=MAX_NOTE):
        p = self.path(relative)
        fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as f:
            st = os.fstat(f.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_size > limit or st.st_nlink != 1:
                raise ValueError('Not a bounded private regular file')
            data = f.read(limit + 1)
        if len(data) > limit:
            raise ValueError('File too large')
        return data

    def notes(self):
        result = []
        total = 0
        for root in NOTE_ROOTS:
            base = self.path(root)
            if not base.exists():
                continue
            for directory, dirs, files in os.walk(base, followlinks=False):
                dirs[:] = sorted(d for d in dirs if not (Path(directory)/d).is_symlink())
                for name in sorted(files):
                    p = Path(directory)/name
                    if p.suffix.lower() != '.md' or p.is_symlink():
                        continue
                    rel = p.relative_to(self.root).as_posix()
                    data = self.read(rel)
                    total += len(data)
                    if len(result) >= MAX_FILES or total > MAX_TOTAL:
                        raise ValueError('Workspace note collection exceeds bounds')
                    result.append({'path': rel, 'hash': digest(data), 'content': data.decode('utf-8')})
        return result

    def atomic(self, relative, data):
        p = self.path(relative)
        p.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.path(relative)
        fd, name = tempfile.mkstemp(prefix='.memory-', dir=p.parent)
        try:
            with os.fdopen(fd, 'wb') as f:
                f.write(data); f.flush(); os.fsync(f.fileno())
            os.replace(name, p)
        finally:
            if os.path.exists(name):
                os.unlink(name)

    def board_call(self, operation=None, arguments=None):
        # Avoid lib.load's emptyBoard fallback: the canonical board must already exist.
        if not self.board.is_absolute() or self.board.resolve() != self.board or not self.board.is_file() or self.board.stat().st_size > MAX_TOTAL:
            raise ValueError('Canonical board unavailable; no board was created')
        bridge = Path(__file__).with_name('angel_bridge.cjs')
        env = {'PATH': '/usr/bin:/bin', 'ANGEL_BOARD': str(self.board), 'ANGEL_CLOUD_SYNC': '0'}
        request = {'operation': operation, 'arguments': arguments or {}, 'actor': self.actor}
        run = subprocess.run(['/usr/bin/node', str(bridge)], input=json.dumps(request), text=True,
                             capture_output=True, timeout=12, env=env, check=False)
        if run.returncode:
            raise ValueError(run.stderr.strip()[:500])
        if len(run.stdout) > MAX_TOTAL:
            raise ValueError('Board response too large')
        return json.loads(run.stdout)

    def operate(self, action, params=None):
        p = {} if params is None else params
        if action not in FIELDS or not isinstance(p, dict) or set(p) - FIELDS[action]:
            raise ValueError('Unknown action or parameters')
        if action in ('write_note', 'reindex', 'coordination_mutate', 'snapshot') and p.get('owner_intent') is not True:
            raise ValueError('Explicit owner intent required; this flag is not authentication')
        if action == 'map':
            return json.loads(self.read('.assimilis-system-map/graph.json', MAX_TOTAL))
        if action == 'read_note':
            rel = p.get('path', '')
            if not isinstance(rel, str) or not any(rel.startswith(r + '/') for r in NOTE_ROOTS) or not rel.endswith('.md'):
                raise ValueError('Not an approved Markdown note')
            data = self.read(rel)
            return {'path': rel, 'content': data.decode('utf-8'), 'hash': digest(data)}
        if action == 'search':
            q = p.get('query', '')
            if not isinstance(q, str) or len(q) > 256:
                raise ValueError('Query max 256 characters')
            results = [n for n in self.notes() if q.casefold() in (n['path']+'\n'+n['content']).casefold()]
            return {'results': results, 'count': len(results), 'source': 'current-workspace'}
        if action == 'write_note':
            rel = p.get('path', '')
            if not isinstance(rel, str) or not rel.startswith(NOTE_ROOTS[1] + '/') or not rel.endswith('.md'):
                raise ValueError('Writes only to explicit workspace private note path')
            content = p.get('content')
            if not isinstance(content, str) or len(content.encode('utf-8')) > MAX_NOTE:
                raise ValueError('Note content max 65536 bytes')
            target = self.path(rel)
            # Serialize compare-and-replace for adapter writers; external editors must coordinate.
            lock = self.path('.assimilis-memory/write.lock')
            lock.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            import fcntl
            fd = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
            with os.fdopen(fd, 'a') as f:
                st = os.fstat(f.fileno())
                if not stat.S_ISREG(st.st_mode) or st.st_nlink != 1:
                    raise ValueError('Unsafe note lock file')
                os.fchmod(f.fileno(), 0o600)
                deadline = time.monotonic() + 5
                while True:
                    try:
                        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                        break
                    except BlockingIOError:
                        if time.monotonic() >= deadline:
                            raise ValueError('Note editor is busy; no write was performed')
                        time.sleep(0.05)
                old = digest(self.read(rel)) if target.exists() else None
                if 'expected_hash' not in p or p['expected_hash'] != old:
                    raise ValueError('Version conflict: expected_hash must match current hash (null for create)')
                self.atomic(rel, content.encode('utf-8'))
                return self.operate('read_note', {'path': rel})
        if action == 'reindex':
            notes = [{k:v for k,v in n.items() if k != 'content'} for n in self.notes()]
            result = {'version': 1, 'producer': 'assimilis-memory', 'notes': notes, 'captured_at': time.time()}
            self.atomic('.assimilis-memory/index.json', json.dumps(result).encode())
            return result
        if action == 'coordination_mutate':
            op, args = p.get('operation'), p.get('arguments', {})
            if op not in OPS or not isinstance(args, dict) or set(args) - OPS[op]:
                raise ValueError('Coordination operation/arguments not allowed')
            if len(json.dumps(args)) > 8192 or any(not isinstance(v, str) for v in args.values()):
                raise ValueError('Bounded string arguments required')
            # Task approval here never executes deployment/proposal approval side effects.
            if op in ('approve', 'reject'):
                raise ValueError('Task approval is not proposal approval; use original owner review workflow')
            result = self.board_call(op, args)
            observed = self.board_call()
            task_id = result.get('id')
            actual = next((t for t in observed['tasks'] if t['id'] == task_id), None)
            if actual is None or actual['status'] != result['status']:
                raise ValueError('Mutation readback differs; inspect canonical board')
            return {'task': actual, 'verified': True}
        if action in ('coordination', 'snapshot'):
            board = self.board_call()
            if action == 'snapshot':
                self.atomic('.assimilis-memory/coordination.json', json.dumps(board).encode())
            return board
        raise ValueError('Unsupported action')


def operate(workspace, action, params=None):
    return Adapter(workspace).operate(action, params)


def api_schema():
    types = {'query': {'type': 'string', 'maxLength': 256}, 'path': {'type': 'string'},
             'content': {'type': 'string', 'maxLength': MAX_NOTE},
             'expected_hash': {'type': ['string', 'null']}, 'owner_intent': {'const': True},
             'operation': {'enum': sorted(set(OPS) - {'approve', 'reject'})},
             'arguments': {'type': 'object', 'additionalProperties': {'type': 'string'}}}
    required = {'read_note': ['path'], 'write_note': ['path', 'content', 'expected_hash', 'owner_intent'],
                'coordination_mutate': ['operation', 'arguments', 'owner_intent'],
                'snapshot': ['owner_intent'], 'reindex': ['owner_intent']}
    return {'type': 'object', 'additionalProperties': False,
            'properties': {'action': {'enum': list(FIELDS)}, 'params': {'type': 'object'}},
            'required': ['action', 'params'],
            'oneOf': [{'properties': {'action': {'const': action}, 'params': {
                'type': 'object', 'additionalProperties': False,
                'properties': {name: types[name] for name in names},
                'required': required.get(action, [])}}} for action, names in FIELDS.items()]}


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--workspace', required=True)
    cli.add_argument('action', choices=list(FIELDS) + ['schema'])
    cli.add_argument('--params', default='{}')
    a = cli.parse_args()
    try:
        print(json.dumps(api_schema() if a.action == 'schema' else operate(a.workspace, a.action, json.loads(a.params))))
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        print(json.dumps({'error': str(e)})); raise SystemExit(1)
