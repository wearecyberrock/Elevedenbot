"""Playbooks: Vigil SOC's investigation workflows, run on a Sekki case through Assimilis Engine.

Vigil ships workflow definitions (incident-response, threat-hunt, root-cause-analysis and more) as WORKFLOW.md
files. A playbook run gives Assimilis Engine the workflow's objectives and the case, in Sekki's current mode,
and stores the write-up on the case. Analysis is capped to Full tools with approvals; selecting a workflow
is not authorization for its remediation steps. In Limited it reasons over the case. Every run is in Activity.
"""
from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

from . import ENGINE, control, store

DEFS = ENGINE / 'core' / 'workflows' / 'definitions'


def _front(text: str) -> dict:
    m = re.search(r'^---\s*(.*?)\s*---', text, re.S)
    if not m:
        return {}
    out = {}
    for line in m.group(1).splitlines():
        if ':' in line and not line.startswith(' ') and not line.startswith('-'):
            k, _, v = line.partition(':')
            out[k.strip()] = v.strip().strip('"')
    return out


def list_playbooks() -> list[dict]:
    out = []
    if not DEFS.is_dir():
        return out
    for folder in sorted(DEFS.iterdir()):
        wf = folder / 'WORKFLOW.md'
        if wf.is_file():
            front = _front(wf.read_text(errors='replace'))
            out.append(dict(id=folder.name, name=front.get('name', folder.name).replace('-', ' ').title(),
                            description=front.get('description', '')[:300]))
    return out


def _body(playbook: str) -> str:
    wf = DEFS / playbook / 'WORKFLOW.md'
    text = wf.read_text(errors='replace') if wf.is_file() else ''
    return re.sub(r'^---.*?---', '', text, count=1, flags=re.S).strip()[:4000]


def prompt(case: dict, body: str, mode: str, recalled: str) -> str:
    findings = '\n'.join('- %s (%s): %s' % (f['title'], f['severity'], f['description']) for f in case['findings'])
    look = {'limited': 'You have no tools; reason from the case below.',
            'full': 'You may use your tools to look at this server read-only; do not change anything.',
            'control': 'You may run any command needed on this server, smallest safe change first; never lock out SSH or the website.'}[mode]
    return '\n'.join([
        'You are Sekki, the SOC analyst inside Assimilis, running a security playbook on the owner\'s server. '
        'Never call yourself Hermes, Vigil or a model name.',
        'Playbook (from Vigil SOC):', body, '', look, '',
        'Case %s: %s (severity %s).' % (case['case_id'], case['title'], case['priority']),
        'MITRE ATT&CK: ' + (', '.join('%s %s' % (t['id'], t['name']) for t in case.get('mitre') or []) or 'none'),
        'Findings:', findings, '',
        'Related memory and notes (may be empty):', recalled or '(nothing recalled)', '',
        'Work the playbook to a conclusion the owner can act on, in at most 16 plain lines. Name the evidence and '
        'anything you could not settle.',
    ])


def run_playbook(engine, case_id: str, playbook: str, runner=subprocess.run) -> dict:
    from . import core, notes, abilities
    if not abilities.is_on(engine, 'playbooks'):
        return {'ok': False, 'error': 'Playbook analysis is disabled.'}
    if playbook not in {p['id'] for p in list_playbooks()}:
        return {'ok': False, 'error': 'unknown playbook'}
    case = next((c for c in core.cases(engine) if c['case_id'] == case_id), None)
    if not case:
        return {'ok': False, 'error': 'no case %s' % case_id}
    # Workflow definitions guide analysis; launching one is not consent to its remediation steps.
    selected_mode = control.get_mode(engine)['mode']
    mode = 'full' if selected_mode == 'control' else selected_mode
    rid = control.log(engine, 'Playbook "%s" on %s.' % (playbook, case_id), 'page', mode, status='running')
    recalled = notes.recall(case['title'] + '. ' + ' '.join(f['title'] for f in case['findings']))
    argv = control.hermes_argv(prompt(case, _body(playbook), mode, recalled), mode)
    with tempfile.TemporaryDirectory(prefix='sekki-playbook-') as workdir:
        try:
            done = runner(argv, capture_output=True, text=True, timeout=600 if mode == 'control' else 300,
                          cwd=workdir, stdin=subprocess.DEVNULL)
            answer, ok = (done.stdout or '').strip()[-4000:], done.returncode == 0 and bool((done.stdout or '').strip())
        except (OSError, subprocess.SubprocessError) as error:
            answer, ok = 'Assimilis Engine did not answer (%s).' % type(error).__name__, False
    import sqlalchemy as sa
    with engine.begin() as conn:
        conn.execute(control.requests_table.update().where(control.requests_table.c.id == rid).values(
            status='done' if ok else 'failed', answer=answer, finished_at=store.now()))
    # Keep the write-up on the case as a note.
    _, _, Case, _ = store.models()
    with store.session(engine) as s:
        row = s.get(Case, case_id)
        if row is not None:
            row.notes = list(row.notes or []) + [dict(kind='playbook', playbook=playbook, answer=answer, mode=mode,
                                                      at=store.now().isoformat(timespec='seconds'))]
            row.timeline = list(row.timeline or []) + [{'at': store.now().isoformat(timespec='seconds'),
                                                        'event': 'Playbook "%s" run (%s)' % (playbook, mode)}]
            s.commit()
    core.write_notes(engine)
    return {'ok': ok, 'answer': answer, 'playbook': playbook}
