"""Sekki controls: how much Sekki may do, when it checks, and requests from the owner ("use Sekki to ...").

Modes (the owner picks on Sekki's page; every request records the mode it ran in):
  limited  Sekki's AI reasons only over the case details (Hermes with its to-do tool only).
  full     Sekki's AI may use the owner's normal tools to look around, read-only by instruction; Hermes still
           asks before risky commands, so those are refused in this unattended run.
  control  Full control: every command may run, including changes (Hermes --yolo). Expiry is checked before new requests
           (1 hour, 24 hours, or until off). This does not terminate an already-running process.
The model is whatever Assimilis has selected as default (Hermes's model setting), shown on the page.
"""
from __future__ import annotations

import os
import re
import subprocess
from datetime import timedelta
from pathlib import Path

import sqlalchemy as sa

from . import store

MODES = ('limited', 'full', 'control')
CONTROL_HOURS = (1, 24, 0)  # 0 = until turned off
HERMES_CONFIG = Path(os.environ.get('ASSIMILIS_HERMES_CONFIG', '/root/.hermes/config.yaml'))
SYSTEMD_DIR = Path(os.environ.get('ASSIMILIS_SEKKI_SYSTEMD_DIR', '/etc/systemd/system'))
TIMER = 'assimilis-sekki.timer'
OLD_TIMERS = ('assimilis-sekki-morning.timer', 'assimilis-sekki-midday.timer', 'assimilis-sekki-night.timer')
DEFAULT_SCHEDULE = ['02:00', '12:00', '17:00']
TIME = re.compile(r'^([01][0-9]|2[0-3]):([0-5][0-9])$')
MAX_REQUEST = 2000

requests_table = sa.Table(
    'sekki_requests', store.sekki_meta,
    sa.Column('id', sa.Integer, primary_key=True, autoincrement=True),
    sa.Column('text', sa.Text, nullable=False),
    sa.Column('source', sa.String(20), nullable=False),        # page, whatsapp, cli
    sa.Column('mode', sa.String(20), nullable=False),
    sa.Column('model', sa.String(120), nullable=True),
    sa.Column('status', sa.String(20), nullable=False),        # queued, running, done, failed
    sa.Column('answer', sa.Text, nullable=True),
    sa.Column('created_at', sa.DateTime, nullable=False),
    sa.Column('finished_at', sa.DateTime, nullable=True),
)


def model() -> dict:
    """{'name', 'provider'} of the model Assimilis has selected (Hermes's default)."""
    try:
        import yaml
        cfg = yaml.safe_load(HERMES_CONFIG.read_text()) or {}
        m = cfg.get('model') or {}
        if isinstance(m, dict):
            return {'name': str(m.get('default') or 'default'), 'provider': str(m.get('provider') or '')}
        return {'name': str(m), 'provider': ''}
    except Exception:
        return {'name': 'Assimilis default', 'provider': ''}


def get_mode(engine) -> dict:
    """{'mode', 'until'}; full control past its time falls back to limited (and says so in the log)."""
    mode = store.get_setting(engine, 'tools_mode', 'limited')
    until = store.get_setting(engine, 'control_until', None)
    if mode not in MODES:
        mode = 'limited'
    if mode == 'control' and until and store.now().isoformat() >= until:
        store.set_setting(engine, 'tools_mode', 'limited')
        store.set_setting(engine, 'control_until', None)
        log(engine, 'Full control ended (time ran out); back to Limited.', 'system', 'limited', status='done')
        return {'mode': 'limited', 'until': None}
    return {'mode': mode, 'until': until if mode == 'control' else None}


def set_mode(engine, mode: str, hours: int | None = None) -> dict:
    if mode not in MODES:
        return {'ok': False, 'error': 'mode must be limited, full or control'}
    until = None
    if mode == 'control':
        if hours not in CONTROL_HOURS:
            return {'ok': False, 'error': 'full control needs hours: 1, 24 or 0 (until turned off)'}
        until = (store.now() + timedelta(hours=hours)).isoformat(timespec='seconds') if hours else None
    store.set_setting(engine, 'tools_mode', mode)
    store.set_setting(engine, 'control_until', until)
    label = {'limited': 'Limited', 'full': 'Full tools', 'control': 'Full control'}[mode]
    log(engine, 'Mode set to %s%s.' % (label, ' until %s UTC' % until[:16].replace('T', ' ') if until else ''), 'owner', mode, status='done')
    return {'ok': True, **get_mode(engine)}


def hermes_argv(prompt: str, mode: str, hermes: str | None = None) -> list[str]:
    """The Assimilis Engine call for a mode. Never --yolo unless the owner turned on full control."""
    argv = [hermes or os.environ.get('ASSIMILIS_SEKKI_HERMES', 'hermes'), '-z', prompt]
    if mode == 'limited':
        argv += ['-t', 'todo']
    elif mode == 'control':
        argv += ['--yolo']
    return argv


# ---- schedule -------------------------------------------------------------------------------------

def get_schedule(engine) -> list[str]:
    times = store.get_setting(engine, 'schedule', None)
    return times if isinstance(times, list) and times else list(DEFAULT_SCHEDULE)


def timer_text(times: list[str]) -> str:
    lines = ['[Unit]', 'Description=Assimilis Sekki server checks (%s UTC)' % ', '.join(times), '', '[Timer]']
    lines += ['OnCalendar=*-*-* %s:00 UTC' % t for t in times]
    lines += ['Persistent=true', 'Unit=assimilis-sekki@scheduled.service', '', '[Install]', 'WantedBy=timers.target', '']
    return '\n'.join(lines)


def set_schedule(engine, times, runner=subprocess.run) -> dict:
    """Owner-chosen check times (UTC, HH:MM, 1 to 8). Replaces the three fixed timers with one timer."""
    if not isinstance(times, list) or not 1 <= len(times) <= 8 or not all(isinstance(t, str) and TIME.match(t) for t in times):
        return {'ok': False, 'error': 'times must be 1 to 8 values like 06:30 (24-hour, UTC)'}
    times = sorted(set(times))
    path = SYSTEMD_DIR / TIMER
    tmp = path.with_name('.' + path.name + '.tmp')
    previous = path.read_bytes() if path.exists() else None
    try:
        tmp.write_text(timer_text(times))
        os.replace(tmp, path)
        for argv in (['systemctl', 'daemon-reload'], ['systemctl', 'enable', '--now', TIMER],
                     ['systemctl', 'restart', TIMER], ['systemctl', 'is-active', '--quiet', TIMER]):
            done = runner(argv, capture_output=True, text=True, timeout=30)
            if done.returncode != 0:
                raise RuntimeError('timer activation failed')
    except (OSError, subprocess.SubprocessError, RuntimeError):
        restored = True
        try:
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                tmp.write_bytes(previous)
                os.replace(tmp, path)
            for argv in (['systemctl', 'daemon-reload'], ['systemctl', 'restart', TIMER]):
                if runner(argv, capture_output=True, text=True, timeout=30).returncode != 0:
                    restored = False
        except (OSError, subprocess.SubprocessError):
            restored = False
        return {'ok': False, 'error': 'Check times were not saved. Timer activation failed; file/runtime restoration ' + ('confirmed.' if restored else 'unconfirmed; inspect systemd before retrying.')}
    # Only retire obsolete timers after the replacement is active; nonexistent old units are harmless.
    runner(['systemctl', 'disable', '--now', *OLD_TIMERS], capture_output=True, text=True, timeout=30)
    store.set_setting(engine, 'schedule', times)
    log(engine, 'Check times set to %s UTC.' % ', '.join(times), 'owner', get_mode(engine)['mode'], status='done')
    return {'ok': True, 'schedule': times}


# ---- requests ("use Sekki to ...") ----------------------------------------------------------------

def log(engine, text, source, mode, status='done', answer=None) -> int:
    with engine.begin() as conn:
        result = conn.execute(requests_table.insert().values(
            text=text[:MAX_REQUEST], source=source, mode=mode, model=None, status=status, answer=answer,
            created_at=store.now(), finished_at=store.now() if status in ('done', 'failed') else None))
        return int(result.inserted_primary_key[0])


def recent(engine, limit=20) -> list[dict]:
    with engine.connect() as conn:
        rows = conn.execute(sa.select(requests_table).order_by(requests_table.c.id.desc()).limit(limit)).mappings().all()
    return [dict(id=r['id'], text=r['text'], source=r['source'], mode=r['mode'], model=r['model'], status=r['status'],
                 answer=r['answer'], created_at=r['created_at'].isoformat(timespec='seconds'),
                 finished_at=r['finished_at'].isoformat(timespec='seconds') if r['finished_at'] else None) for r in rows]


def queue(engine, text: str, source: str) -> dict:
    text = (text or '').strip()
    if not text:
        return {'ok': False, 'error': 'Tell Sekki what to do.'}
    if source not in ('page', 'whatsapp', 'cli'):
        source = 'cli'
    mode = get_mode(engine)['mode']
    rid = log(engine, text, source, mode, status='queued')
    return {'ok': True, 'id': rid, 'mode': mode}


def ask_prompt(text: str, mode: str, context: str, recalled: str) -> str:
    rules = {
        'limited': 'You have no tools. Answer from the context below. If the request needs a look at the server, say '
                   'so plainly and suggest switching Sekki to Full tools on its page.',
        'full': 'You may use your tools to look at this server (logs, status, configuration) to answer. Do not change, '
                'install, stop, delete or restart anything; if a change is needed, say exactly what and why.',
        'control': 'The owner turned on FULL CONTROL: you may run any command needed, including changes, to do what '
                   'they asked. Prefer the smallest safe change, never lock out SSH (port 22) or the website (80/443), '
                   'and finish with an exact list of every command you ran and what changed.',
    }[mode]
    return '\n'.join([
        'You are Sekki, the security (SOC) analyst inside Assimilis, the owner\'s own agent, on the owner\'s server. '
        'Never call yourself Hermes, Vigil or a model name.', rules, '',
        'What Sekki currently knows:', context, '',
        'Related things from the owner\'s Assimilis memory and notes (may be empty):', recalled or '(nothing recalled)', '',
        'The owner asks: ' + text, '',
        'Reply in plain words for a non-expert, in at most 12 short lines.',
    ])


def run_request(engine, rid: int, runner=subprocess.run) -> dict:
    """Carry out one queued request with the mode it was queued in."""
    from . import core, notes
    with engine.begin() as conn:
        row = conn.execute(sa.select(requests_table).where(requests_table.c.id == rid)).mappings().first()
        if not row or row['status'] != 'queued':
            return {'ok': False, 'error': 'No queued request %s.' % rid}
        current = get_mode(engine)['mode']
        # A request never runs with more power than Sekki has now (e.g. full control ended while it waited).
        mode = row['mode'] if MODES.index(row['mode']) <= MODES.index(current) else current
        conn.execute(requests_table.update().where(requests_table.c.id == rid).values(
            status='running', mode=mode, model=model()['name']))
    open_cases = [c for c in core.cases(engine) if c['status'] not in ('resolved', 'closed')]
    context = '\n'.join(['Open cases: %d.' % len(open_cases)] + [
        '- %s %s (%s): %s' % (c['case_id'], c['title'], c['priority'], '; '.join(f['title'] for f in c['findings'] if f['status'] == 'new'))
        for c in open_cases]) or 'No open cases.'
    report = store.get_setting(engine, 'last_report', {}) or {}
    if report.get('timestamp'):
        context += '\nLast server check: %s, firewall %s.' % (report['timestamp'], (report.get('firewall') or {}).get('status'))
    recalled = notes.recall(row['text'])
    timeout = 600 if mode == 'control' else 300
    with __import__('tempfile').TemporaryDirectory(prefix='sekki-ask-') as workdir:
        try:
            done = runner(hermes_argv(ask_prompt(row['text'], mode, context, recalled), mode), capture_output=True, text=True,
                          timeout=timeout, cwd=workdir, stdin=subprocess.DEVNULL)
            answer, ok = (done.stdout or '').strip()[-4000:], done.returncode == 0 and bool((done.stdout or '').strip())
            if not ok:
                answer = answer or ('Assimilis Engine did not answer: ' + (done.stderr or '').strip()[-300:])
        except (OSError, subprocess.SubprocessError) as error:
            answer, ok = 'Assimilis Engine did not answer (%s).' % type(error).__name__, False
    with engine.begin() as conn:
        conn.execute(requests_table.update().where(requests_table.c.id == rid).values(
            status='done' if ok else 'failed', answer=answer, finished_at=store.now()))
    return {'ok': ok, 'id': rid, 'mode': mode, 'answer': answer}


def run_check(engine, guard=None, runner=subprocess.run) -> dict:
    """Run Sekki's server check now (read-only) and record it; urgent alerts are returned, not sent."""
    from . import core
    guard = Path(guard or Path(__file__).resolve().parents[1] / 'defense_guard.py')
    import json
    try:
        done = runner(['python3', '-W', 'ignore', str(guard), '--mode', 'audit', '--json'], capture_output=True, text=True,
                      timeout=180, cwd=str(guard.parents[3]))
        report = json.loads(done.stdout[done.stdout.index('{'):])
        if done.returncode != 0 or not isinstance(report, dict):
            report = {}
    except (OSError, subprocess.SubprocessError, ValueError):
        report = {}
    with core.locked():
        result = core.ingest(report, engine, run_triage=False)
    ok = bool(report)
    store.set_setting(engine, 'last_check', {'at': store.now().isoformat(timespec='microseconds'), 'ok': ok})
    log(engine, 'Check run now from the page: %d open, %d urgent.%s' % (result['open'], len(result['alerts']), '' if ok else ' Audit input unavailable; findings retained.'), 'page',
        get_mode(engine)['mode'], status='done' if ok else 'failed')
    return {'ok': ok, **result}
