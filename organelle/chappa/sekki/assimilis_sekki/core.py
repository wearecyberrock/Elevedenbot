"""Sekki's case work on Vigil's models: ingest a server check, triage, notes, and owner-approved fixes.

- ingest(report): each rule hit is a Vigil Finding (stable id per issue) with MITRE predictions, linked to
  one open Vigil Case per category. Findings that disappear are resolved; ones that come back reopen.
  Findings the owner marked expected or dismissed stay quiet ("noise", Vigil's own term).
- Alerts are urgent only: a new or returning finding of high or critical severity.
- apply(action): runs only fixes built by rules.py, checked again here against an allow-list of ufw
  commands; "expected" decisions go to the Baseline note and Assimilis memory instead.
"""
from __future__ import annotations

import fcntl
import ipaddress
import re
import subprocess
from contextlib import contextmanager
from pathlib import Path

import sqlalchemy as sa

from . import notes, rules, store, triage

URGENT = ('high', 'critical')
MAX_TRIAGE_PER_RUN = 3


@contextmanager
def locked(state_dir: Path | None = None):
    state_dir = Path(state_dir or store.STATE_DIR)
    state_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(state_dir / 'sekki.lock', 'w') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def _event(case, text):
    case.timeline = list(case.timeline or []) + [{'at': store.now().isoformat(timespec='seconds'), 'event': text}]
    case.updated_at = store.now()


def _category(case) -> str:
    for tag in case.tags or []:
        if str(tag).startswith('category:'):
            return str(tag).split(':', 1)[1]
    return ''


def _next_case_id(s, Case) -> str:
    ids = [r[0] for r in s.execute(sa.select(Case.case_id).where(Case.case_id.like('SK-%')))]
    n = max([int(i[3:]) for i in ids if i[3:].isdigit()] or [0]) + 1
    return 'SK-%04d' % n


def _open_case(s, Case, category):
    for case in s.scalars(sa.select(Case).where(Case.status.not_in(('resolved', 'closed')))):
        if _category(case) == category:
            return case
    return None


def ingest(report: dict, engine=None, vault: Path | None = None, run_triage=True, triage_runner=None,
           extra=None, resolve_scope=None) -> dict:
    """Record a check and/or sensor findings. Returns {'alerts': [lines], 'open': n, 'triaged': n}.

    extra: extra detection dicts (from sensors). resolve_scope: which case categories the caller covered, so
    findings in those categories that were not seen this time are resolved. A server check covers the check
    categories; a sensor run covers its own. This stops a sensor run from resolving a check finding it never
    looked at, and the other way round.
    """
    engine = engine or store.open_db()
    vault = Path(vault or notes.VAULT)
    Finding, Prediction, Case, case_findings = store.models()
    baseline = notes.read_baseline(vault)
    detections = (rules.detect(report, baseline) if report else []) + list(extra or [])
    if resolve_scope is None:
        resolve_scope = set()
        if (report.get('firewall') or {}).get('status') in ('active', 'inactive'):
            resolve_scope.add('firewall')
        if isinstance(report.get('network_listeners'), list):
            resolve_scope.add('exposure')
        if isinstance((report.get('brute_force_attacks') or {}).get('failed_attempts'), int):
            resolve_scope.add('bruteforce')
        if isinstance((report.get('integrity') or {}).get('issues'), list):
            resolve_scope.add('secrets')
        memory = (report.get('resources') or {}).get('memory_mb') or {}
        if isinstance(memory.get('available'), (int, float)) and memory.get('total', 0) > 0:
            resolve_scope.add('resources')
        resolve_scope |= {d['case'] for d in (extra or [])}
    alerts, seen = [], set()
    with store.session(engine) as s:
        if report:
            store.set_setting(engine, 'last_report', report)
        for d in detections:
            fid = ('sk-' + d['finding_key'])[:50]
            seen.add(fid)
            finding = s.get(Finding, fid)
            fresh = finding is None
            if finding is not None and finding.status == 'noise':
                continue
            if fresh:
                finding = Finding(finding_id=fid, data_source='sekki', status='new', created_at=store.now())
                s.add(finding)
            returning = not fresh and finding.status == 'resolved'
            finding.title, finding.description, finding.severity = d['title'], d['description'], d['severity']
            finding.entity_context = {'host': 'this server', 'evidence': d['evidence']}
            finding.timestamp, finding.updated_at, finding.status = store.now(), store.now(), 'new'
            finding.cluster_id = d['case']
            s.flush()
            s.execute(sa.delete(Prediction).where(Prediction.finding_id == fid))
            for tid, confidence in d['techniques']:
                s.add(Prediction(finding_id=fid, technique_id=tid, confidence=confidence))
            case = _open_case(s, Case, d['case'])
            if case is None:
                title, severity, techniques = rules.CASES[d['case']]
                case = Case(case_id=_next_case_id(s, Case), title=title, status='new', priority=severity,
                            description='Opened by Sekki from its server check.', tags=['sekki', 'category:' + d['case']],
                            mitre_techniques=techniques, notes=[], timeline=[], activities=[], resolution_steps=[],
                            created_at=store.now(), updated_at=store.now())
                s.add(case)
                s.flush()
                _event(case, 'Case opened')
            linked = s.execute(sa.select(case_findings).where(case_findings.c.case_id == case.case_id,
                                                              case_findings.c.finding_id == fid)).first()
            if not linked:
                s.execute(case_findings.insert().values(case_id=case.case_id, finding_id=fid))
            if fresh or returning:
                _event(case, ('Returned: ' if returning else 'New finding: ') + d['title'])
                if d['severity'] in URGENT:
                    alerts.append('%s %s: %s (%s)' % (case.case_id, 'back' if returning else 'new', d['title'], d['severity']))
            for action in d['actions']:
                t = store.actions_table.c
                if action['kind'] == 'accept_service':  # one "this service is expected" per case, not per port
                    same = sa.and_(t.case_id == case.case_id, t.kind == action['kind'], t.label == action['label'])
                else:
                    same = sa.and_(t.finding_id == fid, t.kind == action['kind'])
                exists = s.execute(sa.select(t.id).where(same, t.status == 'proposed')).first()
                if not exists:
                    s.execute(store.actions_table.insert().values(
                        case_id=case.case_id, finding_id=fid, kind=action['kind'], label=action['label'],
                        commands=action['commands'], status='proposed', created_at=store.now()))
        # Only resolve findings in a category the caller actually looked at (a failed check proves nothing).
        if resolve_scope:
            for finding in s.scalars(sa.select(Finding).where(Finding.data_source == 'sekki', Finding.status == 'new')):
                if finding.finding_id not in seen and (finding.cluster_id or '') in resolve_scope:
                    finding.status, finding.updated_at = 'resolved', store.now()
                    for case in _cases_of(s, Case, case_findings, finding.finding_id):
                        _event(case, 'Cleared (no longer seen): ' + (finding.title or finding.finding_id))
                    _close_actions(s, finding.finding_id, 'no longer needed')
        _settle_cases(s, Finding, Case, case_findings)
        s.commit()
    triaged = 0
    if run_triage:
        triaged = triage_open(engine, runner=triage_runner)
    all_cases = cases(engine)
    try:
        notes.write_case_notes(all_cases, vault)
    except OSError:
        pass
    return {'alerts': alerts, 'open': sum(c['status'] not in ('resolved', 'closed') for c in all_cases), 'triaged': triaged}


def write_notes(engine, vault: Path | None = None) -> None:
    try:
        notes.write_case_notes(cases(engine), Path(vault or notes.VAULT))
    except OSError:
        pass


def _cases_of(s, Case, case_findings, fid):
    ids = [r[0] for r in s.execute(sa.select(case_findings.c.case_id).where(case_findings.c.finding_id == fid))]
    return list(s.scalars(sa.select(Case).where(Case.case_id.in_(ids)))) if ids else []


def _close_actions(s, fid, why):
    s.execute(store.actions_table.update().where(store.actions_table.c.finding_id == fid,
                                                 store.actions_table.c.status == 'proposed')
              .values(status='dismissed', decided_at=store.now(), result=why))


def _settle_cases(s, Finding, Case, case_findings):
    for case in s.scalars(sa.select(Case).where(Case.case_id.like('SK-%'), Case.status != 'closed')):
        fids = [r[0] for r in s.execute(sa.select(case_findings.c.finding_id).where(case_findings.c.case_id == case.case_id))]
        found = list(s.scalars(sa.select(Finding).where(Finding.finding_id.in_(fids)))) if fids else []
        open_ = [f for f in found if f.status == 'new']
        if not open_ and case.status != 'resolved':
            case.status = 'resolved'
            _event(case, 'Resolved: nothing open in this case')
        elif open_:
            if case.status == 'resolved':
                case.status = 'new'
                _event(case, 'Reopened')
            case.priority = rules.worst(f.severity for f in open_)


def _triage_key(case: dict) -> str:
    import hashlib, json
    observed = [{k: f.get(k) for k in ('finding_id', 'severity', 'title', 'description', 'evidence')}
                for f in case['findings'] if f['status'] == 'new']
    observed.sort(key=lambda f: f['finding_id'])
    return hashlib.sha256(json.dumps(observed, sort_keys=True, default=str).encode()).hexdigest()


def triage_open(engine, runner=None) -> int:
    """Triage open cases whose open findings changed since their last triage (at most a few per run)."""
    from .control import get_mode
    from . import abilities
    if not abilities.is_on(engine, 'triage'):
        return 0
    mode = get_mode(engine)['mode']
    done = 0
    for case in cases(engine):
        if case['status'] in ('resolved', 'closed') or done >= MAX_TRIAGE_PER_RUN:
            continue
        key = _triage_key(case)
        if (case.get('triage') or {}).get('key') == key:
            continue
        recalled = notes.recall(case['title'] + '. ' + ' '.join(f['title'] for f in case['findings']))
        result = triage.run(case, recalled, mode, **({'runner': runner} if runner else {}))
        if not result:
            continue
        result.update(key=key, at=store.now().isoformat(timespec='seconds'), recalled=bool(recalled))
        _, _, Case, _ = store.models()
        with store.session(engine) as s:
            row = s.get(Case, case['case_id'])
            row.notes = [n for n in (row.notes or []) if not (isinstance(n, dict) and n.get('kind') == 'triage')] + [
                dict(kind='triage', **result)]
            row.resolution_steps = result['advice']
            if row.status == 'new':
                row.status = 'in_progress'
            _event(row, 'Triaged by Assimilis (%s): %s' % (result['verdict'], result['summary'][:120]))
            s.commit()
        done += 1
    return done


def cases(engine=None) -> list[dict]:
    engine = engine or store.open_db()
    Finding, Prediction, Case, case_findings = store.models()
    out = []
    with store.session(engine) as s:
        for case in s.scalars(sa.select(Case).where(Case.case_id.like('SK-%')).order_by(Case.updated_at.desc())):
            fids = [r[0] for r in s.execute(sa.select(case_findings.c.finding_id).where(case_findings.c.case_id == case.case_id))]
            found = list(s.scalars(sa.select(Finding).where(Finding.finding_id.in_(fids)))) if fids else []
            techniques = sorted({p.technique_id for p in s.scalars(sa.select(Prediction).where(Prediction.finding_id.in_(fids)))}
                                | set(case.mitre_techniques or []))
            actions = s.execute(sa.select(store.actions_table).where(store.actions_table.c.case_id == case.case_id)
                                .order_by(store.actions_table.c.id)).mappings().all()
            tri = next((n for n in reversed(case.notes or []) if isinstance(n, dict) and n.get('kind') == 'triage'), None)
            out.append(dict(
                case_id=case.case_id, title=case.title, status=case.status, priority=case.priority, category=_category(case),
                created_at=case.created_at.isoformat(timespec='seconds'), updated_at=case.updated_at.isoformat(timespec='seconds'),
                mitre=[dict(id=t, name=rules.TECHNIQUES.get(t, (t, ''))[0], tactic=rules.TECHNIQUES.get(t, ('', ''))[1]) for t in techniques],
                findings=[dict(finding_id=f.finding_id, title=f.title, description=f.description, severity=f.severity,
                               status=f.status, evidence=(f.entity_context or {}).get('evidence', {})) for f in found],
                triage=tri, timeline=list(case.timeline or []),
                actions=[dict(id=a['id'], kind=a['kind'], label=a['label'], commands=a['commands'], status=a['status'],
                              finding_id=a['finding_id'], result=a['result']) for a in actions]))
    return out


UFW_PATTERNS = (
    re.compile(r'^ufw (allow|deny) ([0-9]{1,5})$'),
    re.compile(r'^ufw --force enable$'),
    re.compile(r'^ufw insert 1 deny from (\S+)$'),
    re.compile(r'^certbot renew$'),
)


def safe_command(argv) -> bool:
    """True only for the exact fix commands Sekki's rules build, with valid ports and IP addresses."""
    if not isinstance(argv, list) or not all(isinstance(a, str) for a in argv):
        return False
    line = ' '.join(argv)
    for pattern in UFW_PATTERNS:
        m = pattern.match(line)
        if not m:
            continue
        if pattern is UFW_PATTERNS[0]:
            port = int(m.group(2))
            return 1 <= port <= 65535 and not (m.group(1) == 'deny' and port in (22, 80, 443))
        if pattern is UFW_PATTERNS[2]:
            try:
                ip = ipaddress.ip_address(m.group(1))
            except ValueError:
                return False
            return ip.is_global  # only real internet addresses; never this server, a LAN or a reserved range
        return True
    return False


def _firewall_commands(engine, vault) -> list[list[str]]:
    """Rebuild the enable-firewall fix from the current Baseline and the last check, at the moment of approval."""
    report = store.get_setting(engine, 'last_report', {}) or {}
    for d in rules.detect(report, notes.read_baseline(vault)):
        if d['finding_key'] == 'firewall-off':
            return next(a['commands'] for a in d['actions'] if a['kind'] == 'enable_firewall')
    return rules.ufw_allow_base(notes.read_baseline(vault)['ports']) + [['ufw', '--force', 'enable']]


def apply(action_id: int, engine=None, vault: Path | None = None, runner=subprocess.run) -> dict:
    """Carry out one proposed fix the owner approved."""
    engine = engine or store.open_db()
    from . import abilities
    if not abilities.is_on(engine, 'response'):
        return dict(ok=False, error='Approved fixes are disabled. Enable them before approving a fix.')
    vault = Path(vault or notes.VAULT)
    Finding, _, Case, case_findings = store.models()
    with store.session(engine) as s:
        action = s.execute(sa.select(store.actions_table).where(store.actions_table.c.id == int(action_id))).mappings().first()
        if not action or action['status'] != 'proposed':
            return dict(ok=False, error='That fix is not waiting for approval.')
        finding = s.get(Finding, action['finding_id']) if action['finding_id'] else None
        case = s.get(Case, action['case_id'])
        evidence = ((finding.entity_context or {}).get('evidence') or {}) if finding else {}
        result, ok = '', True
        if action['kind'] == 'accept_login':
            ips = (evidence.get('ips') or [])
            known = set(store.get_setting(engine, 'ssh_known_ips', []))
            store.set_setting(engine, 'ssh_known_ips', sorted(known | set(ips)))
            for f in [finding] if finding else []:
                f.status, f.noise_reason, f.noise_marked_at = 'noise', 'Expected sign-in (owner)', store.now()
                f.noise_marked_by, f.noise_marked_by_kind = 'owner', 'user'
                _close_actions(s, f.finding_id, 'marked expected')
            notes.learn('On the Assimilis server, SSH sign-ins from %s are the owner, as they told Sekki.' % ', '.join(ips[:3]))
            result = 'Marked these sign-ins as expected.'
        elif action['kind'] in ('accept_port', 'accept_service'):
            if action['kind'] == 'accept_port':
                notes.add_to_baseline('port', int(evidence['port']), vault)
                learned = notes.learn('On the Assimilis server, port %s being open to the internet is expected (%s), '
                                      'as the owner told Sekki.' % (evidence['port'], rules.describe_service(evidence.get('process'))))
                targets = [finding]
            else:
                process = evidence.get('process') or ''
                notes.add_to_baseline('service', process, vault)
                learned = notes.learn('On the Assimilis server, %s listening on the internet is expected, as the owner '
                                      'told Sekki.' % rules.describe_service(process))
                targets = [f for f in s.scalars(sa.select(Finding).where(Finding.data_source == 'sekki', Finding.status == 'new'))
                           if ((f.entity_context or {}).get('evidence') or {}).get('process') == process]
            for f in targets:
                f.status, f.noise_reason, f.noise_marked_at = 'noise', 'Expected (owner)', store.now()
                f.noise_marked_by, f.noise_marked_by_kind = 'owner', 'user'
                _close_actions(s, f.finding_id, 'marked expected')
            result = 'Added to the Baseline note' + ('; Assimilis memory learned it.' if learned else '.')
        else:
            commands = _firewall_commands(engine, vault) if action['kind'] == 'enable_firewall' else action['commands']
            if not commands or not all(safe_command(c) for c in commands):
                return dict(ok=False, error='Refused: the fix contains a command outside Sekki\'s allow-list.')
            outputs = []
            for argv in commands:
                try:
                    done = runner(argv, capture_output=True, text=True, timeout=30)
                except (OSError, subprocess.SubprocessError) as error:
                    ok, outputs = False, outputs + ['%s: %s' % (' '.join(argv), type(error).__name__)]
                    break
                outputs.append('%s: %s' % (' '.join(argv), (done.stdout or done.stderr or '').strip()[:200]))
                if done.returncode != 0:
                    ok = False
                    break
            result = '\n'.join(outputs)[:2000]
            if ok:
                # A zero exit status proves command completion, not the resulting security posture.
                # The next covered observation must confirm the finding has actually cleared.
                result += '\nCommand completed; verification pending a fresh covered observation.'
                _close_actions(s, action['finding_id'], 'approved action completed; verification pending')
        s.execute(store.actions_table.update().where(store.actions_table.c.id == action['id']).values(
            status='applied' if ok else 'failed', decided_at=store.now(), result=result))
        if case is not None:
            _event(case, '%s approved by owner: %s%s' % (action['label'], 'done' if ok else 'FAILED', '' if ok else ' (' + result[-160:] + ')'))
        _settle_cases(s, Finding, Case, case_findings)
        s.commit()
    try:
        notes.write_case_notes(cases(engine), vault)
    except OSError:
        pass
    return dict(ok=ok, result=result)


def dismiss(case_id: str, reason: str = '', engine=None, vault: Path | None = None) -> dict:
    """Close a case without fixing it (accepted risk); its findings stay quiet until they change."""
    engine = engine or store.open_db()
    Finding, _, Case, case_findings = store.models()
    with store.session(engine) as s:
        case = s.get(Case, case_id)
        if case is None or case.status == 'closed':
            return dict(ok=False, error='No open case %s.' % case_id)
        fids = [r[0] for r in s.execute(sa.select(case_findings.c.finding_id).where(case_findings.c.case_id == case_id))]
        for f in s.scalars(sa.select(Finding).where(Finding.finding_id.in_(fids))) if fids else []:
            if f.status == 'new':
                f.status, f.noise_reason, f.noise_marked_at = 'noise', (reason or 'Dismissed by owner')[:300], store.now()
                f.noise_marked_by, f.noise_marked_by_kind = 'owner', 'user'
            _close_actions(s, f.finding_id, 'case dismissed')
        case.status = 'closed'
        _event(case, 'Dismissed by owner' + (': ' + reason[:200] if reason else ''))
        s.commit()
    try:
        notes.write_case_notes(cases(engine), Path(vault or notes.VAULT))
    except OSError:
        pass
    return dict(ok=True)
