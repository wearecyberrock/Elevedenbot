"""Sekki in Assimilis Notes and Assimilis memory.

Notes (the owner's vault, synced to phone and laptop):
  Security/Sekki/Baseline.md   what is expected on this server; the owner edits it, Sekki reads it.
  Security/Sekki/Sekki.md      open cases at a glance, rewritten after every run.
  Security/Sekki/Cases/<id>.md one note per case: findings, MITRE, triage, proposed fixes, history.
Memory (the creator's Assimilis memory over the root-only memory socket):
  recall(text)  facts and note passages related to a case, given to triage.
  propose(fact) when the owner accepts something as expected, Assimilis learns it (undo on the Memory page).
"""
from __future__ import annotations

import json
import os
import re
import socket
from pathlib import Path

VAULT = Path(os.environ.get('ASSIMILIS_NOTES_VAULT') or '/root/workspace/assimilis-memory')
MEMORY_SOCKET = os.environ.get('ASSIMILIS_MEMORY_SOCKET', '/run/assimilis-wahgwan-link/memory.sock')
FOLDER = Path('Security') / 'Sekki'

BASELINE_TEMPLATE = """# Sekki baseline

What is expected on this server. Sekki does not raise these as findings, and keeps them open when it
turns the firewall on. Edit the two lines below; separate items with commas. Sekki also adds to them when
you press "Expected" on a finding in Chappa mode.

expected ports: 22, 80, 443
expected services:
"""


def _items(line: str) -> list[str]:
    return [x.strip() for x in line.split(':', 1)[1].split(',') if x.strip()]


def read_baseline(vault: Path = VAULT) -> dict:
    """{'ports': {int}, 'services': {str}} from Baseline.md; created with the defaults if missing."""
    path = vault / FOLDER / 'Baseline.md'
    if not path.exists():
        write_atomic(path, BASELINE_TEMPLATE)
    ports, services = set(), set()
    for line in path.read_text(errors='replace').splitlines():
        low = line.strip().lower()
        if low.startswith('expected ports:'):
            ports |= {int(p) for p in _items(line) if p.isdigit() and 1 <= int(p) <= 65535}
        elif low.startswith('expected services:'):
            services |= {s.lower() for s in _items(line) if re.fullmatch(r'[A-Za-z0-9._-]{1,40}', s)}
    return {'ports': ports, 'services': services}


def add_to_baseline(kind: str, value, vault: Path = VAULT) -> None:
    read_baseline(vault)
    path = vault / FOLDER / 'Baseline.md'
    label = 'expected ports:' if kind == 'port' else 'expected services:'
    lines = path.read_text(errors='replace').splitlines()
    for i, line in enumerate(lines):
        if line.strip().lower().startswith(label):
            items = _items(line)
            if str(value) not in items:
                items.append(str(value))
            lines[i] = '%s %s' % (label, ', '.join(items))
            break
    else:
        lines.append('%s %s' % (label, value))
    write_atomic(path, '\n'.join(lines) + '\n')


def write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name('.' + path.name + '.tmp')
    tmp.write_text(text)
    os.replace(tmp, path)


def case_note(case: dict) -> str:
    lines = ['# %s %s' % (case['case_id'], case['title']), '',
             'Status: **%s** · Severity: **%s** · Opened %s · Updated %s' % (
                 case['status'], case['priority'], case['created_at'][:16], case['updated_at'][:16]), '']
    if case.get('mitre'):
        lines += ['MITRE ATT&CK: ' + ', '.join('%s %s (%s)' % (t['id'], t['name'], t['tactic']) for t in case['mitre']), '']
    lines += ['## Findings', '']
    for f in case['findings']:
        lines.append('- **%s** (%s, %s): %s' % (f['title'], f['severity'], f['status'], f['description']))
    triage = case.get('triage') or {}
    if triage.get('summary'):
        lines += ['', '## Triage (Assimilis)', '', triage['summary']]
        if triage.get('risk'):
            lines += ['', 'Risk: ' + triage['risk']]
        for step in triage.get('advice') or []:
            lines.append('- ' + step)
    if case.get('actions'):
        lines += ['', '## Fixes', '']
        for a in case['actions']:
            cmd = '; '.join(' '.join(c) for c in a['commands']) or 'no command (records your decision)'
            lines.append('- %s: **%s** (`%s`)' % (a['label'], a['status'], cmd))
    if case.get('timeline'):
        lines += ['', '## History', '']
        for e in case['timeline'][-20:]:
            lines.append('- %s %s' % (str(e.get('at', ''))[:16], e.get('event', '')))
    lines += ['', 'Managed by Sekki in Chappa mode. Edits here are not read back; use Baseline for expectations.', '']
    return '\n'.join(lines)


def write_case_notes(cases: list[dict], vault: Path = VAULT) -> None:
    folder = vault / FOLDER
    for case in cases:
        write_atomic(folder / 'Cases' / ('%s.md' % case['case_id']), case_note(case))
    open_cases = [c for c in cases if c['status'] not in ('resolved', 'closed')]
    lines = ['# Sekki', '', 'Chappa\'s defence side. Open cases: **%d**.' % len(open_cases), '']
    for c in open_cases:
        lines.append('- [[Security/Sekki/Cases/%s|%s %s]] (%s)' % (c['case_id'], c['case_id'], c['title'], c['priority']))
    if not open_cases:
        lines.append('All clear.')
    lines += ['', 'What Sekki treats as normal: [[Security/Sekki/Baseline]].', '']
    write_atomic(folder / 'Sekki.md', '\n'.join(lines))


def ask_memory(message: dict, path: str = MEMORY_SOCKET, timeout: float = 10.0) -> dict:
    try:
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
    except (OSError, ValueError):
        return {}


def recall(text: str) -> str:
    """Related kept facts and note passages from Assimilis memory ('' when unavailable)."""
    answer = ask_memory({'op': 'recall', 'text': text[:4000]})
    return str(answer.get('block') or '')[:4000] if answer.get('ok') else ''


def learn(fact: str) -> bool:
    answer = ask_memory({'op': 'propose', 'text': fact[:500], 'tags': ['sekki', 'security']})
    return bool(answer.get('ok'))
