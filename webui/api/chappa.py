"""Assimilis Chappa: Chappa mode's Blue (defence) side, Sekki.

Reads Sekki's last server check (/var/lib/assimilis-sekki/last.json) and the timers' next run, and talks to
the Sekki engine (organelle/chappa/sekki, Vigil SOC on SQLite) through its command line in the Sekki venv:
cases, owner-approved fixes, dismissals and the triage tools switch. Only fixed values are passed on (a fix
number, a case id, a mode name); every fix is re-checked by Sekki against its ufw allow-list. A worker
without access (a client's sealed worker) gets "unavailable", never an error page.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

LAST = Path('/var/lib/assimilis-sekki/last.json')
TIMERS = ('assimilis-sekki.timer', 'assimilis-sekki-morning.timer', 'assimilis-sekki-midday.timer', 'assimilis-sekki-night.timer')
MAX_FINDINGS = 20
SEKKI_PY = os.environ.get('ASSIMILIS_SEKKI_PYTHON', '/opt/assimilis-sekki/venv/bin/python')
SEKKI_DIR = os.environ.get('ASSIMILIS_SEKKI_DIR', str(Path(__file__).resolve().parents[2] / 'organelle' / 'chappa' / 'sekki'))
CASE_ID = re.compile(r'^SK-[0-9]{4}$')
TIME = re.compile(r'^([01][0-9]|2[0-3]):[0-5][0-9]$')


def _iso(systemd_time: str) -> str | None:
    """'Wed 2026-11-04 02:00:00 UTC' -> '2026-11-04T02:00:00+00:00' (only UTC, as this server runs)."""
    try:
        return datetime.strptime(systemd_time, '%a %Y-%m-%d %H:%M:%S UTC').replace(tzinfo=timezone.utc).isoformat()
    except ValueError:
        return None


def _next_check() -> str | None:
    """The soonest of Sekki's three timers' next runs (ISO 8601, UTC), or None."""
    try:
        out = subprocess.run(
            ['systemctl', 'show', '-p', 'NextElapseUSecRealtime', '--value', *TIMERS],
            capture_output=True, text=True, timeout=5, check=False,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    times = sorted(filter(None, (_iso(t.strip()) for t in out.splitlines())))
    return times[0] if times else None


def sekki_status(last: Path = LAST) -> dict:
    """{available, at, found[], next} from Sekki's server check's last saved run. Nothing else leaves here."""
    try:
        data = json.loads(last.read_text())
    except (OSError, ValueError):
        return {'available': False, 'at': None, 'found': [], 'next': None}
    found = data.get('found') if isinstance(data, dict) else None
    found = [str(x)[:300] for x in found[:MAX_FINDINGS]] if isinstance(found, list) else []
    at = data.get('at') if isinstance(data, dict) and isinstance(data.get('at'), str) else None
    return {'available': True, 'at': at, 'found': found, 'next': _next_check()}


def _sekki(*args: str, timeout: int = 60) -> dict | None:
    """Run the Sekki command line; None when Sekki is not installed or did not answer."""
    if not Path(SEKKI_PY).exists():
        return None
    env = dict(os.environ, HOME=os.environ.get('HOME') or '/root',
               PATH='/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin')
    try:
        done = subprocess.run([SEKKI_PY, '-m', 'assimilis_sekki', *args], cwd=SEKKI_DIR, capture_output=True,
                              text=True, timeout=timeout, stdin=subprocess.DEVNULL, env=env)
        data = json.loads(done.stdout.strip().splitlines()[-1]) if done.stdout.strip() else None
        return data if isinstance(data, dict) and (done.returncode == 0 or data.get('ok') is False) else None
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        return None


def _watcher_status() -> dict:
    try:
        done = subprocess.run(['systemctl', 'show', '--no-pager', '-p', 'LoadState,ActiveState', 'assimilis-sekki-watch.timer'],
                              capture_output=True, text=True, timeout=5, check=False)
        fields = dict(line.split('=', 1) for line in done.stdout.splitlines() if '=' in line)
        state = 'not installed' if fields.get('LoadState') == 'not-found' else fields.get('ActiveState', 'unknown')
        return {'state': state}
    except (OSError, subprocess.SubprocessError):
        return {'state': 'unknown'}


def sekki_overview() -> dict:
    """The last check plus Sekki's cases and tools switch, for the Blue page."""
    status = sekki_status()
    data = _sekki('cases')
    status['engine'] = data is not None
    status['cases'] = (data or {}).get('cases') or []
    status['tools_mode'] = (data or {}).get('tools_mode') or 'limited'
    for key in ('control_until', 'model', 'schedule', 'requests', 'abilities', 'playbooks', 'last_watch', 'last_check'):
        status[key] = (data or {}).get(key)
    status['requests'] = status['requests'] or []
    status['watcher'] = _watcher_status()
    return status


def _background(*args: str) -> bool:
    """Start a Sekki command detached (a check or a request), so the page returns at once and polls."""
    if not Path(SEKKI_PY).exists():
        return False
    env = dict(os.environ, HOME=os.environ.get('HOME') or '/root',
               PATH='/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin')
    try:
        subprocess.Popen([SEKKI_PY, '-m', 'assimilis_sekki', *args], cwd=SEKKI_DIR, stdin=subprocess.DEVNULL,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True, env=env)
        return True
    except OSError:
        return False


def sekki_post(op: str, body: dict) -> dict:
    """Owner decisions from the Blue page: apply a fix, dismiss a case, or set the triage tools switch."""
    body = body if isinstance(body, dict) else {}
    if op == 'apply':
        action = body.get('action_id')
        if not isinstance(action, int) or isinstance(action, bool) or not 0 < action < 10**9:
            return {'ok': False, 'error': 'action_id must be a fix number'}
        result = _sekki('apply', str(action), timeout=120)
    elif op == 'dismiss':
        case, reason = body.get('case_id'), body.get('reason', '')
        if not isinstance(case, str) or not CASE_ID.match(case) or not isinstance(reason, str):
            return {'ok': False, 'error': 'case_id must look like SK-0001'}
        result = _sekki('dismiss', case, *([reason[:200]] if reason.strip() else []))
    elif op == 'mode':
        mode, hours = body.get('mode'), body.get('hours')
        if mode not in ('limited', 'full', 'control'):
            return {'ok': False, 'error': 'mode must be limited, full or control'}
        if mode == 'control' and (type(hours) is not int or hours not in (1, 24, 0)):
            return {'ok': False, 'error': 'full control needs hours: 1, 24 or 0'}
        result = _sekki('mode', mode, *([str(hours)] if mode == 'control' else []))
    elif op == 'schedule':
        times = body.get('times')
        if not isinstance(times, list) or not 1 <= len(times) <= 8 or not all(isinstance(t, str) and TIME.match(t) for t in times):
            return {'ok': False, 'error': 'times must be 1 to 8 values like 06:30 (UTC)'}
        result = _sekki('schedule', *times)
    elif op == 'ask':
        text = body.get('text')
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            return {'ok': False, 'error': 'Tell Sekki what to do (up to 2000 characters).'}
        result = _sekki('ask-bg', text.strip())
    elif op == 'ability':
        ident, on = body.get('id'), body.get('on')
        if not isinstance(ident, str) or not re.fullmatch(r'[a-z_]{1,40}', ident) or type(on) is not bool:
            return {'ok': False, 'error': 'ability needs a valid id and boolean on'}
        result = _sekki('ability', ident, 'on' if on else 'off')
    elif op == 'playbook':
        case, playbook = body.get('case_id'), body.get('playbook')
        if not isinstance(case, str) or not CASE_ID.fullmatch(case) or not isinstance(playbook, str) or not re.fullmatch(r'[a-z0-9-]{1,80}', playbook):
            return {'ok': False, 'error': 'Choose a valid case and playbook.'}
        current = _sekki('cases') or {}
        if not any(a.get('id') == 'playbooks' and a.get('on') is True for a in current.get('abilities', [])):
            return {'ok': False, 'error': 'Enable Playbooks in Schedule & access first.'}
        if case not in {c.get('case_id') for c in current.get('cases', [])} or playbook not in {p.get('id') for p in current.get('playbooks', [])}:
            return {'ok': False, 'error': 'That case or playbook is unavailable.'}
        started = _background('playbook', case, playbook)
        result = {'ok': started, 'started': started}
    elif op == 'check':
        result = {'ok': _background('check')}
    else:
        return {'ok': False, 'error': 'unknown action'}
    return result if isinstance(result, dict) else {'ok': False, 'error': 'Sekki did not answer'}
