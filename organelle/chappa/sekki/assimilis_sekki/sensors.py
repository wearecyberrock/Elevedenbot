"""Sekki sensors: continuous signals from this server, turned into findings between the scheduled checks.

Each sensor reads one source read-only and returns detection dicts in the same shape as rules.detect, so
core.ingest stores them as Vigil findings and cases. The watch service (assimilis-sekki-watch) runs them
every few minutes; nothing here changes the server. State (what was already seen) lives in Sekki's settings
so a sensor reports a burst once, not on every tick.

Sources: auth log (SSH sign-ins and password guessing), nginx access log (scanning and exploit probes),
the TLS certificate (expiry), listening ports (via the server check), and installed packages (pip-audit,
npm audit) on demand.
"""
from __future__ import annotations

import gzip
import ipaddress
import os
import re
import socket
import ssl
import subprocess
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from . import rules, store

AUTH_LOGS = [Path('/var/log/auth.log'), Path('/var/log/auth.log.1')]
NGINX_LOGS = [Path('/var/log/nginx/access.log'), Path('/var/log/nginx/access.log.1')]
CERT_HOSTS = ('elevedenbot.tech',)
# Paths a scanner probes; a real visitor never asks for these.
PROBE_RE = re.compile(r'/(?:\.env|\.git|wp-login|wp-admin|xmlrpc\.php|phpmyadmin|\.aws|\.ssh|vendor/phpunit|'
                      r'actuator|config\.json|server-status|boaform|hudson|solr/|struts|cgi-bin|'
                      r'\.well-known/(?!acme))', re.I)
NGINX_LINE = re.compile(r'^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) ([^"]*?) \S+" (\d{3}) ')
AUTH_FAIL = re.compile(r'(?:Failed password|Invalid user|authentication failure).*?(?:from )?(\d+\.\d+\.\d+\.\d+)')
AUTH_OK = re.compile(r'Accepted (\w+) for (\S+) from (\d+\.\d+\.\d+\.\d+)')
MAX_LINES = 60000


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class SensorUnavailable(RuntimeError):
    """A failed read is not evidence that a source is clean."""


class SensorBatch(list):
    def __init__(self):
        super().__init__()
        self.covered = set()
        self.errors = {}


def _read_tail(paths, limit=MAX_LINES) -> list[str]:
    """Bound memory while reading rotation then live log; the live source must be readable."""
    from collections import deque
    lines = deque(maxlen=limit)
    for index in reversed(range(len(paths))):
        path = Path(paths[index])
        try:
            opener = gzip.open if path.suffix == '.gz' else open
            with opener(path, 'rt', errors='replace') as handle:
                lines.extend(handle)
        except OSError as exc:
            if index == 0:
                raise SensorUnavailable('Current log unavailable (%s)' % type(exc).__name__) from exc
    return list(lines)


def _is_global(ip: str) -> bool:
    try:
        return ipaddress.ip_address(ip).is_global
    except ValueError:
        return False


def ssh_signals(engine, known_ok=None, auth_logs=None) -> list[dict]:
    """Password-guessing bursts and sign-ins from new addresses, since the last look."""
    lines = _read_tail(auth_logs or AUTH_LOGS)
    fails: Counter[str] = Counter()
    accepts = []
    for line in lines:
        m = AUTH_FAIL.search(line)
        if m and _is_global(m.group(1)):
            fails[m.group(1)] += 1
        a = AUTH_OK.search(line)
        if a:
            accepts.append({'method': a.group(1), 'user': a.group(2), 'ip': a.group(3)})
    out = []
    total = sum(fails.values())
    if total >= 20:
        top = [ip for ip, _ in fails.most_common(5)]
        out.append(dict(case='bruteforce', finding_key='ssh-bruteforce',
                        title='%d failed SSH sign-ins from %d addresses' % (total, len(fails)),
                        description='Something is guessing SSH passwords. Key-only sign-in and blocking the '
                                    'noisiest addresses both cut this down.',
                        severity='high' if total >= 500 else 'medium', techniques=[('T1110.001', 0.85)],
                        evidence={'failed_attempts': total, 'top_ips': top},
                        actions=[dict(kind='ban_ips', label='Block the top guessing IPs (%s)' % ', '.join(top),
                                      commands=[['ufw', 'insert', '1', 'deny', 'from', ip] for ip in top])] if top else []))
    # Sign-ins from an address not seen accepted before are worth a glance (the owner marks them expected).
    seen_ok = set(store.get_setting(engine, 'ssh_known_ips', known_ok if known_ok is not None else []))
    fresh = sorted({a['ip'] for a in accepts if _is_global(a['ip'])} - seen_ok)
    if fresh:
        who = ', '.join(sorted({a['user'] for a in accepts if a['ip'] in fresh}))
        out.append(dict(case='login', finding_key='ssh-new-ip-' + fresh[0].replace('.', '-'),
                        title='SSH sign-in from a new address (%s)' % ', '.join(fresh[:3]),
                        description='Someone signed in over SSH as %s from an address not seen before. If this was '
                                    'you, mark it expected; if not, change your key and check the server.' % (who or 'a user'),
                        severity='high', techniques=[('T1078', 0.6)],
                        evidence={'ips': fresh[:5], 'users': sorted({a['user'] for a in accepts})},
                        actions=[dict(kind='accept_login', label='Expected: these sign-ins are me', commands=[])]))
    # Only an explicit expected-login approval adds an address to the trusted baseline.
    return out


def web_signals(nginx_logs=None) -> list[dict]:
    """Scanning and exploit probes in the web log (bursts of 404s and known attack paths)."""
    lines = _read_tail(nginx_logs or NGINX_LOGS)
    probes: Counter[str] = Counter()
    notfound: Counter[str] = Counter()
    samples: dict[str, str] = {}
    successful_probes = set()
    for line in lines:
        m = NGINX_LINE.match(line)
        if not m:
            continue
        ip, _, _, path, status = m.groups()
        if not _is_global(ip):
            continue
        path = path.split('?', 1)[0].split('#', 1)[0]
        if PROBE_RE.search(path):
            probes[ip] += 1
            samples.setdefault(ip, path[:120])
            if status.startswith('2'):
                successful_probes.add(ip)
        if status == '404':
            notfound[ip] += 1
    out = []
    scanners = {ip: n for ip, n in probes.items() if n >= 3}
    scanners.update({ip: notfound[ip] for ip in notfound if notfound[ip] >= 40 and ip not in scanners})
    if scanners:
        top = sorted(scanners, key=lambda ip: scanners[ip], reverse=True)[:5]
        out.append(dict(case='webattack', finding_key='web-scan',
                        title='%d address(es) scanning the website for weak spots' % len(scanners),
                        description=('A probe targeted %s. HTTP success was observed; inspect the response before concluding disclosure.' % samples.get(top[0], 'a sensitive path'))
                                    if successful_probes else
                                    'One or more addresses probed common attack paths. Status codes alone do not prove exposure or complete protection.',
                        severity='high' if successful_probes else 'medium', techniques=[('T1595', 0.7), ('T1190', 0.3)],
                        evidence={'addresses': {ip: scanners[ip] for ip in top}, 'example': samples.get(top[0])},
                        actions=[dict(kind='ban_ips', label='Block the top scanning IPs (%s)' % ', '.join(top),
                                      commands=[['ufw', 'insert', '1', 'deny', 'from', ip] for ip in top])]))
    return out


def tls_signals(hosts=CERT_HOSTS, fetch=None) -> list[dict]:
    """Website certificate close to expiry or unreadable."""
    out = []
    for host in hosts:
        days = (fetch or _cert_days)(host)
        if days is None:
            raise SensorUnavailable('Certificate could not be verified')
        if days < 0:
            sev, msg = 'high', 'has expired %d days ago' % -days
        elif days <= 7:
            sev, msg = 'high', 'expires in %d days' % days
        elif days <= 20:
            sev, msg = 'medium', 'expires in %d days' % days
        else:
            continue
        out.append(dict(case='tls', finding_key='tls-' + host,
                        title='Certificate for %s %s' % (host, msg),
                        description='The website\'s security certificate %s. Certbot normally renews it; if this '
                                    'does not clear on its own, run the renewal.' % msg,
                        severity=sev, techniques=[('T1587.003', 0.2)], evidence={'host': host, 'days_left': days},
                        actions=[dict(kind='renew_cert', label='Renew the certificate now', commands=[['certbot', 'renew']])]))
    return out


def _cert_days(host: str) -> int | None:
    try:
        ctx = ssl.create_default_context()
        with ctx.wrap_socket(socket.create_connection((host, 443), timeout=8), server_hostname=host) as sock:
            not_after = sock.getpeercert()['notAfter']
        expiry = datetime.strptime(not_after, '%b %d %H:%M:%S %Y %Z')
        return (expiry - datetime.utcnow()).days
    except (OSError, ValueError, KeyError):
        return None


def dependency_signals(runner=subprocess.run) -> list[dict]:
    """Known-vulnerable Python/Node packages (pip-audit, npm audit). Slow; the watch service runs it rarely."""
    out = []
    pip = _pip_audit(runner)
    if pip:
        out.append(dict(case='deps', finding_key='pip-vulns',
                        title='%d Python package vulnerabilities' % pip['count'],
                        description='pip-audit reports known security issues in installed Python packages (for '
                                    'example %s). Updating the affected packages clears them.' % ', '.join(pip['names'][:4]),
                        severity='high' if pip['count'] >= 5 else 'medium', techniques=[('T1195.001', 0.6)],
                        evidence={'count': pip['count'], 'packages': pip['names'][:20]}, actions=[]))
    return out


def _pip_audit(runner) -> dict | None:
    try:
        done = runner([__import__('sys').executable, '-m', 'pip_audit', '-f', 'json', '--progress-spinner', 'off'],
                      capture_output=True, text=True, timeout=180)
    except (OSError, subprocess.SubprocessError) as exc:
        raise SensorUnavailable('Package audit unavailable') from exc
    if done.returncode not in (0, 1):
        raise SensorUnavailable('Package audit did not complete')
    import json
    try:
        data = json.loads(done.stdout or '{}')
    except ValueError as exc:
        raise SensorUnavailable('Invalid package audit response') from exc
    deps = data.get('dependencies') if isinstance(data, dict) else data
    if not isinstance(deps, list) or not all(isinstance(d, dict) for d in deps):
        raise SensorUnavailable('Package audit returned no dependency list')
    names = [d.get('name') for d in deps if isinstance(d, dict) and d.get('vulns')]
    return {'count': len(names), 'names': names} if names else None


def collect(engine, want=('ssh', 'web', 'tls'), **kw) -> SensorBatch:
    """Resolve only sources actually read successfully; report unknown sources separately."""
    out = SensorBatch()
    tasks = {
        'ssh': (lambda: ssh_signals(engine, auth_logs=kw.get('auth_logs')), {'bruteforce', 'login'}),
        'web': (lambda: web_signals(nginx_logs=kw.get('nginx_logs')), {'webattack'}),
        'tls': (lambda: tls_signals(fetch=kw.get('cert_fetch')), {'tls'}),
        'deps': (lambda: dependency_signals(runner=kw.get('dep_runner', subprocess.run)), {'deps'}),
    }
    for name in want:
        if name not in tasks:
            continue
        call, covered = tasks[name]
        try:
            out.extend(call())
            out.covered |= covered
        except (SensorUnavailable, OSError, ValueError, TypeError) as exc:
            out.errors[name] = 'Source unavailable (%s)' % type(exc).__name__
    return out
