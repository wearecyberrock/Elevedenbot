"""Sekki triage: Vigil's investigation playbook, run by Assimilis Engine (Hermes) on the owner's model.

Tools mode (a switch on Sekki's page, stored in the Sekki database):
  limited (default): Hermes gets only its to-do tool, so triage reasons over the case text it is given.
  full: Hermes gets the owner's normal tools (terminal, files, web) to investigate. It still runs without
        --yolo, so Hermes's own approval check blocks dangerous commands, and the prompt forbids changes.
Either way triage only advises: Sekki never executes AI text. Fixes come from rules.py and need approval.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

from . import ENGINE

PLAYBOOK = ENGINE / 'services' / 'agent' / 'eval' / 'investigate.playbook.yaml'
HERMES = os.environ.get('ASSIMILIS_SEKKI_HERMES', 'hermes')
TIMEOUT = 170
MODES = ('limited', 'full')


def playbook() -> str:
    """Vigil's investigate playbook (objectives and directives), as plain text."""
    try:
        text = PLAYBOOK.read_text()
    except OSError:
        return 'Decide whether the alert is an attack, benign activity, or something the telemetry cannot settle.'
    return re.sub(r'^---\s*$', '', text, flags=re.M).strip()


def prompt(case: dict, recalled: str, mode: str) -> str:
    findings = '\n'.join('- %s (%s): %s Evidence: %s' % (f['title'], f['severity'], f['description'],
                                                        json.dumps(f.get('evidence') or {})[:600]) for f in case['findings'])
    tools = ('You may use your tools to look at this server (read-only: logs, status, configuration). '
             'Do not change, install, stop, delete or restart anything.' if mode == 'full'
             else 'You have no tools: reason only from the details below.')
    return '\n'.join([
        'You are Sekki, the security (SOC) analyst inside Assimilis, the owner\'s own agent. Never call yourself '
        'Hermes, Vigil or a model name.',
        'Playbook (from Vigil SOC):', playbook(), '',
        'Case %s: %s (severity %s).' % (case['case_id'], case['title'], case['priority']),
        'MITRE ATT&CK: ' + (', '.join('%s %s' % (t['id'], t['name']) for t in case.get('mitre') or []) or 'none'),
        'Findings:', findings, '',
        'What the owner\'s Assimilis memory and notes say about related things (may be empty):',
        recalled or '(nothing recalled)', '',
        tools,
        'Answer with ONLY a JSON object, no other text: {"verdict": "attack" | "benign" | "unsettled", '
        '"summary": "2-4 plain sentences for a non-expert owner", "risk": "one sentence: what could go wrong", '
        '"advice": ["up to 4 short, concrete steps"], "unanswered": "what you could not settle, or empty"}',
    ])


def parse(text: str) -> dict | None:
    match = re.search(r'\{.*\}', text or '', re.S)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except ValueError:
        return None
    if not isinstance(data, dict) or not isinstance(data.get('summary'), str):
        return None
    verdict = data.get('verdict') if data.get('verdict') in ('attack', 'benign', 'unsettled') else 'unsettled'
    advice = [str(a)[:300] for a in (data.get('advice') or []) if isinstance(a, (str, int, float))][:4]
    return dict(verdict=verdict, summary=data['summary'][:1200], risk=str(data.get('risk') or '')[:400],
                advice=advice, unanswered=str(data.get('unanswered') or '')[:400])


def run(case: dict, recalled: str, mode: str = 'limited', runner=subprocess.run) -> dict | None:
    """Triage one case; None when the engine did not answer usefully."""
    mode = mode if mode in MODES else 'limited'
    argv = [HERMES, '-z', prompt(case, recalled, mode)]
    if mode == 'limited':
        argv += ['-t', 'todo']
    with tempfile.TemporaryDirectory(prefix='sekki-triage-') as workdir:  # no AGENTS.md or rules from a repo
        try:
            done = runner(argv, capture_output=True, text=True, timeout=TIMEOUT, cwd=workdir, stdin=subprocess.DEVNULL)
        except (OSError, subprocess.SubprocessError):
            return None
    result = parse(getattr(done, 'stdout', ''))
    if result:
        result['mode'] = mode
        result['engine'] = 'Assimilis Engine'
    return result
