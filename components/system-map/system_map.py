#!/usr/bin/env python3
"""Seed reviewed markdown only. No dependencies, network, plugins or service writes."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys

COMMIT = '1eccc16953cd236d5c41ca9d1af83e4304f1b795'
BUNDLE_SHA256 = '300ac0970a2bda42acc2a4421ab9104168d53f6efe4e92967c6b2c981fe3b289'
# Only direct unit-to-note mappings. Embedded engines are NOT standalone services.
SERVICES = {'nginx': 'nginx.service', 'Account Service': 'assimilis-accounts.service',
            'Assimilis WebUI service': 'assimilis-webui.service',
            'Owner Gate': 'assimilis-webui-gate.service', 'ElevEden Legacy': 'eleveden.service'}


def note_path(value):
    p = PurePosixPath(value)
    if '\\' in value or p.is_absolute() or '..' in p.parts or not re.fullmatch(r'(?:system/[^/]+|Assimilis|PLAN)\.md', value):
        raise ValueError('Unsafe note path: ' + value)
    return '.assimilis-system-map/notes/' + value


def graph_from_bundle():
    raw = Path(__file__).with_name('seed.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != BUNDLE_SHA256:
        raise ValueError('Pinned seed checksum mismatch')
    bundle = json.loads(raw)
    if bundle['provenance']['commit'] != COMMIT:
        raise ValueError('Incorrect seed commit')
    nodes, edges, unresolved = [], [], []
    for path, text in bundle['notes'].items():
        dest = note_path(path)
        title = PurePosixPath(path).stem
        level = re.search(r'^level: ([0-4])$', text, re.M)
        kind = re.search(r'^kind: (.+)$', text, re.M)
        nodes.append({'id': title, 'title': title, 'level': int(level[1]) if level else 0,
                      'kind': kind[1] if kind else 'plan', 'path': dest,
                      'health': 'unknown', 'sha256': hashlib.sha256(text.encode()).hexdigest(),
                      'search': text})
    ids = {n['id'] for n in nodes}
    for path, text in bundle['notes'].items():
        source = PurePosixPath(path).stem
        typed = {}
        for kind in ('uses', 'parts', 'see'):
            line = re.search(r'^' + kind + r': (.*)$', text, re.M)
            for target in re.findall(r'\[\[([^\]]+)\]\]', line[1] if line else ''):
                typed[target] = kind
        for target in sorted(set(re.findall(r'\[\[([^\]]+)\]\]', text))):
            # Wiki aliases/headings are not paths. Only exact included note IDs resolve.
            target = target.split('|', 1)[0].split('#', 1)[0]
            if target in ids and target != source:
                edges.append({'source': source, 'target': target, 'kind': typed.get(target, 'see')})
            elif target not in ids:
                unresolved.append({'source': source, 'target': target})
    graph = {'version': 1, 'provenance': bundle['provenance'], 'nodes': nodes,
             'edges': edges, 'unresolved_links': unresolved}
    return bundle, graph


def root_for(workspace):
    workspace = Path(workspace).expanduser().resolve(strict=True)
    if not workspace.is_dir():
        raise ValueError('Workspace must be an existing directory')
    root = workspace / '.assimilis-system-map'
    if root.is_symlink() or (root.exists() and not root.is_dir()):
        raise ValueError('System-map root must be a real directory')
    return root


def write_new(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    # O_EXCL rejects symlinks and collisions; mode is private by default.
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(data)


def seed(workspace):
    root = root_for(workspace)
    bundle, graph = graph_from_bundle()
    # Never merge into an existing map: it could contain owner/private edits.
    if root.exists() and any(root.iterdir()):
        raise ValueError('Map directory is not empty; refusing to overwrite or read existing notes. Choose a fresh workspace or archive the map yourself.')
    root.mkdir(mode=0o700, exist_ok=True)
    for path, text in bundle['notes'].items():
        note_path(path)
        write_new(root / 'notes' / path, text)
    write_new(root / 'graph.json', json.dumps(graph, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'seeded': len(graph['nodes']), 'edges': len(graph['edges']),
                      'unresolved_links': graph['unresolved_links'], 'graph': str(root / 'graph.json')}))


def probe(workspace):
    root = root_for(workspace)
    graph_file = root / 'graph.json'
    if graph_file.is_symlink() or not graph_file.is_file():
        raise ValueError('Seed a map before probing')
    graph = json.loads(graph_file.read_text())
    if graph.get('version') != 1 or graph.get('provenance', {}).get('commit') != COMMIT:
        raise ValueError('Not a supported pinned map')
    records = {}
    for title, unit in SERVICES.items():
        try:
            result = subprocess.run(['systemctl', 'show', '--no-pager',
                                     '--property=LoadState,ActiveState,SubState', unit],
                                    capture_output=True, text=True, timeout=5, env={**os.environ, 'LC_ALL': 'C', 'SYSTEMD_PAGER': ''})
            fields = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
            state = fields.get('ActiveState', 'unknown')
            loaded = fields.get('LoadState') == 'loaded'
            # Unit state is evidence only of process state, never application health.
            health = 'unknown'
            if result.returncode == 0 and loaded:
                if state == 'failed':
                    health = 'failing'
                elif state in ('inactive', 'deactivating'):
                    health = 'degraded'
            records[title] = {'unit': unit, 'health': health,
                              'active_state': state if result.returncode == 0 else 'unknown',
                              'load_state': fields.get('LoadState', 'unknown'),
                              'sub_state': fields.get('SubState', 'unknown'),
                              'probe_ok': result.returncode == 0,
                              'scope': 'systemd unit state only; active does not prove application health'}
        except (OSError, subprocess.TimeoutExpired):
            records[title] = {'unit': unit, 'health': 'unknown', 'active_state': 'unknown', 'probe_ok': False}
    data = {'version': 1, 'producer': 'assimilis-system-map', 'captured_at': datetime.now(timezone.utc).isoformat(),
            'services': records}
    dest = root / 'health.json'
    if dest.exists() or dest.is_symlink():
        if dest.is_symlink() or not dest.is_file():
            raise ValueError('Refusing unsafe health snapshot target')
        prior = json.loads(dest.read_text())
        if prior.get('producer') != 'assimilis-system-map':
            raise ValueError('Refusing to replace an unowned health snapshot')
    temp = root / ('.health-' + str(os.getpid()) + '.json')
    try:
        write_new(temp, json.dumps(data, indent=2) + '\n')
        os.replace(temp, dest)
    finally:
        if temp.exists():
            temp.unlink()
    print(json.dumps(data))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['seed', 'probe'])
    parser.add_argument('--workspace', required=True, help='Existing native session workspace directory')
    args = parser.parse_args()
    try:
        (seed if args.action == 'seed' else probe)(args.workspace)
    except (OSError, ValueError, KeyError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
