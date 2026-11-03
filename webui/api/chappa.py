"""Assimilis Chappa: read-only status for Chappa mode's Blue (defence) side.

Sekki, the SOC agent assimilated from Vigil SOC, is being built. Until it takes over, Sekki's server check
(defense_guard.py audit) runs three times a day and saves what it found to /var/lib/assimilis-sekki/last.json.
This module only reads that file and the timers' next run; it never runs a scan or changes the server. A worker without access (a client's sealed worker) gets
"unavailable", never an error page.
"""
from __future__ import annotations

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

LAST = Path('/var/lib/assimilis-sekki/last.json')
TIMERS = ('assimilis-sekki-morning.timer', 'assimilis-sekki-midday.timer', 'assimilis-sekki-night.timer')
MAX_FINDINGS = 20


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
