"""Sekki detection rules: one server-check report becomes Vigil findings, grouped by case.

Every fix Sekki can apply is built here by code from checked values (port numbers, IP addresses), never
from AI text, and only `ufw` commands are ever produced. AI advice is shown to the owner, not executed.
"""
from __future__ import annotations

import ipaddress
import re

from . import ENGINE  # noqa: F401

# Vigil's ATT&CK name table, plus the techniques Sekki's checks map to.
try:
    from core.threat_intel.mitre_lookup import TECHNIQUE_NAME_FALLBACKS as _VIGIL_NAMES
except Exception:  # pragma: no cover - the engine is always present in the repo
    _VIGIL_NAMES = {}
TECHNIQUES = dict(_VIGIL_NAMES)
TECHNIQUES.update({
    'T1562.004': ('Disable or Modify System Firewall', 'Defense Evasion'),
    'T1133': ('External Remote Services', 'Initial Access'),
    'T1190': ('Exploit Public-Facing Application', 'Initial Access'),
    'T1110.001': ('Password Guessing', 'Credential Access'),
    'T1552.001': ('Credentials In Files', 'Credential Access'),
    'T1499': ('Endpoint Denial of Service', 'Impact'),
    'T1595': ('Active Scanning', 'Reconnaissance'),
    'T1587.003': ('Develop Capabilities: Digital Certificates', 'Resource Development'),
    'T1195.001': ('Compromise Software Dependencies and Development Tools', 'Initial Access'),
})

ALWAYS_EXPECTED = {22, 80, 443}   # SSH and the website: never raised, always allowed when the firewall goes on
IGNORED_PORTS = {5353}            # mDNS
RISKY_PORTS = {21: 'FTP', 23: 'Telnet', 445: 'SMB', 2375: 'Docker API', 3306: 'MySQL', 3389: 'RDP',
               5432: 'PostgreSQL', 5900: 'VNC', 6379: 'Redis', 9200: 'Elasticsearch', 11211: 'Memcached',
               27017: 'MongoDB'}
KNOWN_SERVICES = {'syncthing': 'Syncthing (keeps your notes in sync with your phone and laptop)',
                  'cupsd': 'CUPS printing (not needed on a server)', 'sshd': 'SSH', 'nginx': 'the website (nginx)'}

CASES = {
    'firewall': ('Firewall is off', 'high', ['T1562.004']),
    'exposure': ('Services open to the internet', 'medium', ['T1133', 'T1190']),
    'bruteforce': ('SSH password guessing', 'medium', ['T1110.001']),
    'secrets': ('Secrets tracked in git', 'critical', ['T1552.001']),
    'resources': ('Server running low on memory', 'low', ['T1499']),
    'check': ('Sekki check could not run', 'medium', []),
    'webattack': ('Suspicious web requests', 'medium', ['T1595', 'T1190']),
    'tls': ('Website certificate problem', 'medium', ['T1587.003']),
    'deps': ('Known-vulnerable software', 'high', ['T1195.001']),
    'login': ('Unexpected sign-in to the server', 'high', ['T1078']),
    'imported': ('Imported alerts', 'medium', []),
}
SEVERITY_ORDER = ['low', 'medium', 'high', 'critical']


def process_of(raw: str) -> str | None:
    match = re.search(r'users:\(\("([^"]+)"', raw or '')
    return match.group(1) if match else None


def describe_service(process: str | None) -> str:
    return KNOWN_SERVICES.get(process or '', process or 'an unknown program')


def ufw_allow_base(expected_ports) -> list[list[str]]:
    ports = sorted({int(p) for p in expected_ports if 1 <= int(p) <= 65535} | ALWAYS_EXPECTED)
    return [['ufw', 'allow', '%d' % p] for p in ports]


def detect(report: dict, baseline: dict) -> list[dict]:
    """[{case, finding_key, title, description, severity, techniques, evidence, actions}] for this report."""
    out = []
    expected_ports = set(baseline.get('ports', ())) | ALWAYS_EXPECTED
    expected_services = set(baseline.get('services', ()))
    if not report:
        return [dict(case='check', finding_key='check-failed', title='Sekki check could not run',
                     description='The server check did not produce a report this time.', severity='medium',
                     techniques=[], evidence={}, actions=[])]

    # Ports that expected services (e.g. Syncthing) listen on publicly stay open when the firewall goes on.
    service_ports = {int(i.get('port', 0)) for i in report.get('network_listeners') or []
                     if i.get('public') and process_of(i.get('raw', '')) in expected_services}
    firewall = (report.get('firewall') or {}).get('status')
    if firewall == 'inactive':
        commands = ufw_allow_base(expected_ports | service_ports) + [['ufw', '--force', 'enable']]
        out.append(dict(case='firewall', finding_key='firewall-off', title='The firewall (UFW) is off',
                        description='With the firewall off, every program that listens on a public address can be reached '
                                    'from the internet. Turning it on with SSH, the website and your expected services allowed '
                                    'closes everything else.',
                        severity='high', techniques=[('T1562.004', 0.9)], evidence={'ufw_status': firewall},
                        actions=[dict(kind='enable_firewall', label='Turn the firewall on (allow SSH, web and expected ports)',
                                      commands=commands)]))

    by_port = {}
    for item in report.get('network_listeners') or []:
        if not item.get('public'):
            continue
        port = int(item.get('port', 0))
        if port in expected_ports or port in IGNORED_PORTS:
            continue
        process = process_of(item.get('raw', ''))
        if process and process in expected_services:
            continue
        by_port.setdefault(port, {'process': process, 'raw': []})['raw'].append(item.get('raw', '')[:300])
    for port, info in sorted(by_port.items()):
        process = info['process']
        risky = RISKY_PORTS.get(port)
        severity = 'high' if risky else ('low' if process in ('syncthing',) else 'medium')
        actions = [dict(kind='accept_port', label='Expected: mark port %d as normal' % port, commands=[])]
        if process:
            actions.append(dict(kind='accept_service', label='Expected: mark %s as a normal service' % process, commands=[]))
        actions.append(dict(kind='block_port', label='Block port %d in the firewall' % port, commands=[['ufw', 'deny', '%d' % port]]))
        out.append(dict(case='exposure', finding_key='port-%d' % port,
                        title='Port %d open to the internet (%s)' % (port, describe_service(process)),
                        description=('%s listens on port %d on a public address.' % (describe_service(process).capitalize(), port))
                                    + (' %s should almost never face the internet.' % risky if risky else ''),
                        severity=severity, techniques=[('T1133', 0.6), ('T1190', 0.4)],
                        evidence={'port': port, 'process': process, 'listeners': info['raw'][:4]}, actions=actions))

    brute = report.get('brute_force_attacks') or {}
    attempts = brute.get('failed_attempts') or 0
    if attempts >= 20:
        ips = []
        for entry in (brute.get('top_attacker_ips') or [])[:5]:
            ip = str(entry.get('ip', entry) if isinstance(entry, dict) else entry)
            try:
                ipaddress.ip_address(ip)
            except ValueError:
                continue
            ips.append(ip)
        actions = [dict(kind='ban_ips', label='Block the top guessing IPs (%s)' % ', '.join(ips),
                        commands=[['ufw', 'insert', '1', 'deny', 'from', ip] for ip in ips])] if ips else []
        out.append(dict(case='bruteforce', finding_key='ssh-bruteforce', title='%d failed SSH logins' % attempts,
                        description='Something is guessing SSH passwords. Key-only sign-in and blocking the noisiest '
                                    'addresses both cut this down.',
                        severity='high' if attempts >= 500 else 'medium', techniques=[('T1110.001', 0.8)],
                        evidence={'failed_attempts': attempts, 'top_ips': ips}, actions=actions))

    for issue in (report.get('integrity') or {}).get('issues') or []:
        key = 'secret-' + re.sub(r'[^a-z0-9]+', '-', issue.lower())[:40].strip('-')
        out.append(dict(case='secrets', finding_key=key, title='A secret file is tracked by git',
                        description=issue + ' Remove it from git (git rm --cached) and rotate any keys it held.',
                        severity='critical', techniques=[('T1552.001', 0.9)], evidence={'issue': issue}, actions=[]))

    memory = (report.get('resources') or {}).get('memory_mb') or {}
    if memory.get('total') and memory.get('available', 0) < memory['total'] * 0.1:
        out.append(dict(case='resources', finding_key='memory-low',
                        title='Memory is low: %s MB free of %s MB' % (memory['available'], memory['total']),
                        description='Services may slow down or be stopped by the system when memory runs out.',
                        severity='low', techniques=[('T1499', 0.2)], evidence={'memory_mb': memory}, actions=[]))
    return out


def worst(severities) -> str:
    ranked = [s for s in severities if s in SEVERITY_ORDER]
    return max(ranked, key=SEVERITY_ORDER.index) if ranked else 'low'
