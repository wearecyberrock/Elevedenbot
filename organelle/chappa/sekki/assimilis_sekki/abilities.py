"""Sekki's abilities: the Vigil SOC capabilities, each one switchable on or off.

This adapter exposes the subset exercised on this server; copied upstream code is not proof of full Vigil
parity. Capability switches never raise the owner's selected execution mode. The catalog below is the single source of truth for the Chappa page and the
command line. Each ability says what it does, whether it runs here now, and what (if anything) it still needs.

Enabled abilities live in Sekki's settings (abilities_on). Sensors feed continuous findings; playbooks run
Vigil's investigation workflows through Assimilis Engine; threat-intel attaches MITRE ATT&CK; ingestion turns
an alert export into findings. The heavier connectors (external SIEM, threat feeds, Sigma rule sync) are
listed and switch on the parts that run without outside infrastructure.
"""
from __future__ import annotations

from pathlib import Path

from . import store

# id, name, group, one-line, live now?, default on, what it needs if not fully live
CATALOG = [
    ('watch_ssh', 'SSH watch', 'sensors', 'Catches password-guessing bursts and sign-ins from new addresses between checks.', True, True, ''),
    ('watch_web', 'Web watch', 'sensors', 'Catches scanning and exploit probes in the website log.', True, True, ''),
    ('watch_tls', 'Certificate watch', 'sensors', 'Warns before the website\'s security certificate expires.', True, True, ''),
    ('watch_deps', 'Vulnerable software', 'sensors', 'Checks Python packages with pip-audit in the Sekki environment; Node auditing is not wired.', True, False, 'Runs a slow audit; off by default so checks stay fast.'),
    ('threat_intel', 'Threat intel (MITRE)', 'intel', 'Tags every finding with its MITRE ATT&CK technique and tactic.', True, True, ''),
    ('triage', 'AI triage', 'analyse', 'Assimilis works each case to a verdict with your memory and notes.', True, True, ''),
    ('playbooks', 'Playbooks', 'analyse', 'Workflow-guided analysis using Vigil definitions; not the full upstream workflow executor.', True, False, ''),
    ('ingestion', 'Import alerts', 'intake', 'Turns an exported alert file (CSV/JSON from another tool) into Sekki findings.', True, False, ''),
    ('response', 'Approved fixes', 'act', 'Proposes fixes (firewall, bans, renewals) that run only when you approve.', True, True, ''),
    ('detections', 'Detection rules (Sigma)', 'intake', 'Matches activity against community Sigma detection rules.', False, False, 'Needs the Sigma rule set synced and a log pipeline; not wired on this server yet.'),
    ('feeds', 'External threat feeds', 'intel', 'Checks addresses against public bad-IP/domain feeds (STIX/TAXII).', False, False, 'Needs a feed URL and key; add when you want it.'),
    ('connectors', 'Outside tools', 'intake', 'Cloud-provider alerts and antivirus/EDR.', False, False, 'Needs each tool\'s API; add per tool when wanted.'),
]
BY_ID = {a[0]: a for a in CATALOG}
DEFAULT_ON = [a[0] for a in CATALOG if a[5]]
SENSOR_WANT = {'watch_ssh': 'ssh', 'watch_web': 'web', 'watch_tls': 'tls', 'watch_deps': 'deps'}


def enabled(engine) -> set[str]:
    saved = store.get_setting(engine, 'abilities_on', None)
    return set(saved) if isinstance(saved, list) else set(DEFAULT_ON)


def is_on(engine, ability_id: str) -> bool:
    return ability_id in enabled(engine)


def _available(ability_id: str) -> bool:
    import importlib.util
    if ability_id == 'watch_deps':
        return importlib.util.find_spec('pip_audit') is not None
    return BY_ID[ability_id][4]


def set_ability(engine, ability_id: str, on: bool) -> dict:
    if ability_id == 'threat_intel':
        return {'ok': False, 'error': 'MITRE tagging is built in, not a separate runtime switch.'}
    if type(on) is not bool:
        return {'ok': False, 'error': 'on must be boolean'}
    if ability_id not in BY_ID:
        return {'ok': False, 'error': 'unknown ability'}
    if ability_id == 'watch_deps' and on and not _available(ability_id):
        return {'ok': False, 'error': 'pip-audit is not installed in the Sekki environment; installation needs approval.'}
    if not BY_ID[ability_id][4] and on:
        return {'ok': False, 'error': BY_ID[ability_id][6] or 'Not available on this server yet.'}
    now = enabled(engine)
    now = (now | {ability_id}) if on else (now - {ability_id})
    store.set_setting(engine, 'abilities_on', sorted(now))
    from . import control
    control.log(engine, '%s %s.' % (BY_ID[ability_id][1], 'turned on' if on else 'turned off'), 'owner',
                control.get_mode(engine)['mode'], status='done')
    return {'ok': True, 'abilities': catalog(engine)}


def catalog(engine) -> list[dict]:
    on = enabled(engine)
    return [dict(id=a[0], name=a[1], group=a[2], desc=a[3], live=_available(a[0]), on=(a[0] == 'threat_intel' or a[0] in on) and _available(a[0]), needs=('Needs approved pip-audit installation.' if a[0] == 'watch_deps' and not _available(a[0]) else a[6]), configurable=a[0] != 'threat_intel') for a in CATALOG]


def active_sensors(engine) -> tuple[str, ...]:
    on = enabled(engine)
    return tuple(want for ability, want in SENSOR_WANT.items() if ability in on)


def run_watch(engine, vault: Path | None = None, run_triage=True, **kw) -> dict:
    """One sensor sweep: collect enabled sensors and ingest their findings. Used by the watch timer."""
    from . import core, sensors
    want = active_sensors(engine)
    if not want:
        return {'ok': True, 'alerts': [], 'open': sum(c['status'] not in ('resolved', 'closed') for c in core.cases(engine)), 'triaged': 0, 'skipped': 'no sensors on'}
    found = sensors.collect(engine, want=want, **kw)
    with core.locked():
        result = core.ingest({}, engine, vault, run_triage=False, extra=found,
                             resolve_scope=found.covered)
    triaged = core.triage_open(engine) if run_triage and is_on(engine, 'triage') else 0
    core.write_notes(engine, vault)
    from . import control
    control.log(engine, 'Watch sweep (%s): %d open, %d urgent.' % (', '.join(want), result['open'], len(result['alerts'])),
                'system', control.get_mode(engine)['mode'], status='done')
    health = {'at': store.now().isoformat(), 'errors': found.errors, 'covered': sorted(found.covered)}
    store.set_setting(engine, 'last_watch', health)
    return {**result, 'ok': not bool(found.errors), 'triaged': triaged, 'sensor_errors': found.errors}


def _scope(want) -> set[str]:
    m = {'ssh': {'bruteforce', 'login'}, 'web': {'webattack'}, 'tls': {'tls'}, 'deps': {'deps'}}
    out: set[str] = set()
    for w in want:
        out |= m.get(w, set())
    return out
