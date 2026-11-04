"""Sekki's full Vigil abilities: continuous sensors, the ability switches, playbooks and alert import."""
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from assimilis_sekki import abilities, control, core, importer, notes, playbooks, sensors, store  # noqa: E402


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(store, 'STATE_DIR', tmp_path / 'state')
    monkeypatch.setattr(notes, 'ask_memory', lambda m, **k: {'ok': True, 'block': ''})
    engine = store.open_db(tmp_path / 'state' / 'sekki.sqlite')
    return dict(engine=engine, vault=tmp_path / 'vault', tmp=tmp_path)


def by_cat(engine):
    return {c['category']: c for c in core.cases(engine)}


AUTH = (
    ['Nov  3 10:00:01 h sshd[1]: Failed password for root from 45.155.205.233 port 1 ssh2'] * 30 +
    ['Nov  3 10:00:02 h sshd[2]: Failed password for admin from 80.82.77.139 port 2 ssh2'] * 25 +
    ['Nov  3 11:00:00 h sshd[3]: Accepted publickey for melbourne from 67.230.79.69 port 5 ssh2']
)
NGINX = (
    ['45.9.148.40 - - [03/Nov/2026:10:00:00 +0000] "GET /.env HTTP/1.1" 404 500 "-" "-"'] * 2 +
    ['45.9.148.40 - - [03/Nov/2026:10:00:01 +0000] "GET /wp-login.php HTTP/1.1" 404 500 "-" "-"'] * 2 +
    ['67.230.79.69 - - [03/Nov/2026:10:00:02 +0000] "GET /assimilis/ HTTP/2.0" 200 500 "-" "-"']
)


def write(tmp, name, lines):
    p = tmp / name
    p.write_text('\n'.join(lines) + '\n')
    return [p]


def test_ssh_sensor_catches_bruteforce_and_a_new_sign_in_once(env, tmp_path):
    logs = write(tmp_path, 'auth.log', AUTH)
    first = sensors.ssh_signals(env['engine'], auth_logs=logs)
    kinds = {d['case'] for d in first}
    assert 'bruteforce' in kinds and 'login' in kinds
    bf = next(d for d in first if d['case'] == 'bruteforce')
    assert bf['evidence']['failed_attempts'] == 55 and bf['severity'] == 'medium'
    assert bf['actions'][0]['commands'][0] == ['ufw', 'insert', '1', 'deny', 'from', '45.155.205.233']
    login = next(d for d in first if d['case'] == 'login')
    assert login['evidence']['ips'] == ['67.230.79.69'] and 'melbourne' in login['description']
    # A second look stays suspicious until approved; ingestion deduplicates the stable finding ID.
    assert any(d['case'] == 'login' for d in sensors.ssh_signals(env['engine'], auth_logs=logs))


def test_web_sensor_flags_scanners_not_normal_traffic(env, tmp_path):
    out = sensors.web_signals(nginx_logs=write(tmp_path, 'access.log', NGINX))
    assert len(out) == 1 and out[0]['case'] == 'webattack'
    assert '45.9.148.40' in out[0]['evidence']['addresses'] and '67.230.79.69' not in str(out[0]['evidence']['addresses'])


def test_tls_sensor_warns_near_expiry(env):
    assert sensors.tls_signals(hosts=('x',), fetch=lambda h: 90) == []
    soon = sensors.tls_signals(hosts=('x',), fetch=lambda h: 5)
    assert soon[0]['severity'] == 'high' and 'expires in 5 days' in soon[0]['title']
    assert soon[0]['actions'][0]['commands'] == [['certbot', 'renew']]


def test_only_loopback_and_private_ips_are_never_blocked(env, tmp_path):
    lines = ['Nov 3 10:00 h sshd[1]: Failed password for root from 127.0.0.1 port 1 ssh2'] * 40
    assert sensors.ssh_signals(env['engine'], auth_logs=write(tmp_path, 'a.log', lines)) == []


def test_watch_sweep_ingests_sensor_findings_only_for_enabled_sensors(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    monkeypatch.setattr(sensors, 'AUTH_LOGS', write(tmp_path, 'auth.log', AUTH))
    monkeypatch.setattr(sensors, 'NGINX_LOGS', write(tmp_path, 'access.log', NGINX))
    monkeypatch.setattr(sensors, '_cert_days', lambda h: 90)
    abilities.set_ability(env['engine'], 'watch_web', False)
    out = abilities.run_watch(env['engine'], env['vault'], run_triage=False)
    cats = set(by_cat(env['engine']))
    assert 'bruteforce' in cats and 'login' in cats
    assert 'webattack' not in cats, 'web watch is off'
    assert out['alerts'] and all('login' in a or 'high' in a for a in out['alerts'])


def test_watch_resolves_only_its_own_categories(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    # A server check opens a firewall case.
    report = {'timestamp': 't', 'firewall': {'status': 'inactive'}, 'network_listeners': [], 'brute_force_attacks': {}, 'resources': {}}
    with core.locked():
        core.ingest(report, env['engine'], env['vault'], run_triage=False)
    assert by_cat(env['engine'])['firewall']['status'] == 'new'
    # A watch sweep (ssh only, no bruteforce present) must not resolve the firewall case.
    monkeypatch.setattr(sensors, 'AUTH_LOGS', write(tmp_path, 'auth.log', ['nothing here']))
    abilities.set_ability(env['engine'], 'watch_web', False)
    abilities.set_ability(env['engine'], 'watch_tls', False)
    abilities.run_watch(env['engine'], env['vault'], run_triage=False)
    assert by_cat(env['engine'])['firewall']['status'] == 'new', 'the firewall case survives a watch sweep'


def test_abilities_catalog_and_switches(env):
    cat = abilities.catalog(env['engine'])
    ids = {a['id'] for a in cat}
    assert {'watch_ssh', 'watch_web', 'watch_tls', 'threat_intel', 'playbooks', 'ingestion', 'detections'} <= ids
    on = {a['id'] for a in cat if a['on']}
    assert 'watch_ssh' in on and 'playbooks' not in on
    assert abilities.set_ability(env['engine'], 'playbooks', True)['ok']
    assert abilities.is_on(env['engine'], 'playbooks')
    # An ability that is not live on this server cannot be switched on.
    assert abilities.set_ability(env['engine'], 'detections', True)['ok'] is False
    assert abilities.set_ability(env['engine'], 'nope', True)['ok'] is False


def test_playbooks_are_vigils_workflows(env):
    pbs = {p['id'] for p in playbooks.list_playbooks()}
    assert 'incident-response' in pbs and 'threat-hunt' in pbs


def test_run_playbook_uses_vigil_workflow_and_the_mode(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    report = {'timestamp': 't', 'firewall': {'status': 'inactive'}, 'network_listeners': [], 'brute_force_attacks': {}, 'resources': {}}
    with core.locked():
        core.ingest(report, env['engine'], env['vault'], run_triage=False)
    cid = by_cat(env['engine'])['firewall']['case_id']
    seen = []
    fake = lambda a, **k: (seen.append(a) or subprocess.CompletedProcess(a, 0, 'Contained. Root cause: UFW left off.', ''))
    abilities.set_ability(env['engine'], 'playbooks', True)
    out = playbooks.run_playbook(env['engine'], cid, 'incident-response', runner=fake)
    assert out['ok'] and 'Contained' in out['answer']
    assert seen[0][-2:] == ['-t', 'todo'], 'limited mode'
    assert 'Respond to an active security incident' in seen[0][2], 'the Vigil workflow body is in the prompt'
    assert playbooks.run_playbook(env['engine'], cid, 'nonsuch', runner=fake)['ok'] is False
    assert any('Playbook' in e['event'] for e in next(c for c in core.cases(env['engine']) if c['case_id'] == cid)['timeline'])


def test_import_alerts_become_findings_via_vigils_mapper(env, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    abilities.set_ability(env['engine'], 'ingestion', True)
    csv_text = 'title,severity,technique,description\nBeaconing to known C2,high,T1071.001,Host 10.0.0.5 beaconed\nOld TLS,low,,Weak cipher'
    out = importer.import_text(env['engine'], csv_text, run_triage=False)
    assert out['ok'] and out['imported'] == 2
    imp = by_cat(env['engine'])['imported']
    titles = {f['title'] for f in imp['findings']}
    assert 'Beaconing to known C2' in titles
    high = next(f for f in imp['findings'] if f['title'].startswith('Beaconing'))
    assert high['severity'] == 'high'
    assert importer.import_text(env['engine'], '', run_triage=False)['ok'] is False
    assert importer.import_text(env['engine'], '[{"title":"J","severity":"medium"}]', run_triage=False)['imported'] == 1


def test_accept_login_marks_expected_and_remembers_the_address(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    monkeypatch.setattr(sensors, 'AUTH_LOGS', write(tmp_path, 'auth.log', AUTH))
    abilities.set_ability(env['engine'], 'watch_web', False)
    abilities.set_ability(env['engine'], 'watch_tls', False)
    abilities.run_watch(env['engine'], env['vault'], run_triage=False)
    login = by_cat(env['engine'])['login']
    accept = next(a for a in login['actions'] if a['kind'] == 'accept_login')
    assert core.apply(accept['id'], env['engine'], env['vault'])['ok']
    states = {f['status'] for f in by_cat(env['engine'])['login']['findings']}
    assert states == {'noise'}
    assert '67.230.79.69' in store.get_setting(env['engine'], 'ssh_known_ips', [])


def test_certbot_is_the_only_new_allowed_command(env):
    assert core.safe_command(['certbot', 'renew'])
    assert not core.safe_command(['certbot', 'delete'])
    assert not core.safe_command(['certbot', 'renew', '--force'])


def test_observing_an_unknown_login_does_not_mark_it_trusted(env, tmp_path):
    logs = write(tmp_path, 'auth.log', AUTH)
    sensors.ssh_signals(env['engine'], auth_logs=logs)
    assert store.get_setting(env['engine'], 'ssh_known_ips', []) == []
    assert any(d['case'] == 'login' for d in sensors.ssh_signals(env['engine'], auth_logs=logs))


def test_unavailable_sensor_does_not_resolve_its_existing_findings(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    logs = write(tmp_path, 'auth.log', AUTH)
    for ident in ['watch_web', 'watch_tls']:
        abilities.set_ability(env['engine'], ident, False)
    abilities.run_watch(env['engine'], env['vault'], run_triage=False, auth_logs=logs)
    out = abilities.run_watch(env['engine'], env['vault'], run_triage=False, auth_logs=[tmp_path/'missing.log'])
    assert out['ok'] is False
    assert out['sensor_errors']['ssh']
    assert by_cat(env['engine'])['bruteforce']['status'] != 'resolved'
    assert by_cat(env['engine'])['login']['status'] != 'resolved'


def test_disabled_sensors_do_not_claim_existing_cases_disappeared(env, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    core.ingest({'firewall': {'status': 'inactive'}}, env['engine'], env['vault'], run_triage=False)
    for name in abilities.SENSOR_WANT:
        abilities.set_ability(env['engine'], name, False)
    assert abilities.run_watch(env['engine'], env['vault'], run_triage=False)['open'] == 1


def test_missing_audit_dependency_cannot_be_enabled(env, monkeypatch):
    import importlib.util
    monkeypatch.setattr(importlib.util, 'find_spec', lambda name: None)
    assert abilities.set_ability(env['engine'], 'watch_deps', True)['ok'] is False
    assert next(a for a in abilities.catalog(env['engine']) if a['id'] == 'watch_deps')['live'] is False


def test_distinct_imports_do_not_overwrite_an_unrelated_alert(env, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    abilities.set_ability(env['engine'], 'ingestion', True)
    importer.import_text(env['engine'], '[{"title":"first independent alert"}]', run_triage=False)
    importer.import_text(env['engine'], '[{"title":"second independent alert"}]', run_triage=False)
    titles = {f['title'] for c in core.cases(env['engine']) for f in c['findings']}
    assert {'first independent alert', 'second independent alert'} <= titles


def test_successful_probe_response_is_not_reported_as_refused(env, tmp_path):
    rows = ['45.9.148.40 - - [03/Nov/2026:10:00:00 +0000] "GET /.env?token=fixture-private HTTP/1.1" 200 500 "-" "-"'] * 3
    finding = sensors.web_signals(nginx_logs=write(tmp_path, 'web.log', rows))[0]
    assert finding['severity'] == 'high'
    assert 'did not serve' not in finding['description']
    assert 'fixture-private' not in str(finding)


def test_read_only_watch_command_does_not_start_ai_triage(env, monkeypatch):
    from assimilis_sekki import __main__ as cli
    monkeypatch.setattr(store, 'open_db', lambda: env['engine'])
    calls = []
    monkeypatch.setattr(abilities, 'run_watch', lambda e, **kw: (calls.append(kw) or {'ok': True}))
    assert cli.main(['watch', '--no-triage']) == 0
    assert calls == [{'run_triage': False}]


def test_failed_package_audit_is_unknown_not_clean(env):
    data = sensors.collect(env['engine'], want=('deps',), dep_runner=lambda *a, **k: subprocess.CompletedProcess(a, 127, '', 'missing'))
    assert data.errors.get('deps')
    assert 'deps' not in data.covered


def test_disabled_abilities_cannot_execute_their_operations(env, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    core.ingest({'firewall': {'status': 'inactive'}}, env['engine'], env['vault'], run_triage=False)
    case = by_cat(env['engine'])['firewall']
    abilities.set_ability(env['engine'], 'response', False)
    ran = []
    assert core.apply(case['actions'][0]['id'], env['engine'], env['vault'], runner=lambda *a, **k: (ran.append(a) or subprocess.CompletedProcess(a, 0, 'fixture', '')))['ok'] is False
    assert not ran
    assert playbooks.run_playbook(env['engine'], case['case_id'], 'incident-response', runner=lambda *a, **k: (ran.append(a) or subprocess.CompletedProcess(a, 0, 'fixture', '')))['ok'] is False
    assert importer.import_text(env['engine'], '[{"title":"blocked"}]', run_triage=False)['ok'] is False
    abilities.set_ability(env['engine'], 'triage', False)
    assert core.triage_open(env['engine'], runner=lambda *a, **k: ran.append(a)) == 0
    assert not ran


def test_watch_reports_the_actual_triaged_count(env, tmp_path, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    for ident in ['watch_web', 'watch_tls']:
        abilities.set_ability(env['engine'], ident, False)
    monkeypatch.setattr(core, 'triage_open', lambda e: 2)
    out = abilities.run_watch(env['engine'], env['vault'], auth_logs=write(tmp_path, 'empty.log', []))
    assert out['triaged'] == 2
