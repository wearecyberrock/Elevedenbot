"""Assimilis Sekki on the Vigil SOC engine: findings, cases, MITRE, triage, notes, memory and approved fixes.

Run with the Sekki venv:  /opt/assimilis-sekki/venv/bin/python -m pytest organelle/chappa/sekki/tests
"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from assimilis_sekki import control, core, notes, rules, store, triage  # noqa: E402

SYNC = 'udp UNCONN 0 0 *:22000 *:* users:(("syncthing",pid=1,fd=3))'


def report(firewall='inactive', ports=((631, 'cupsd'), (22000, 'syncthing'), (35309, 'syncthing')), attempts=3):
    listeners = [{'port': 22, 'public': True, 'raw': 'tcp LISTEN *:22 users:(("sshd",pid=2,fd=3))'},
                 {'port': 8790, 'public': False, 'raw': '127.0.0.1:8790'}]
    listeners += [{'port': p, 'public': True, 'raw': 'tcp LISTEN 0.0.0.0:%d users:(("%s",pid=9,fd=3))' % (p, proc)} for p, proc in ports]
    return {'timestamp': '2026-11-03T22:00:00Z', 'firewall': {'status': firewall}, 'network_listeners': listeners,
            'brute_force_attacks': {'failed_attempts': attempts, 'top_attacker_ips': [{'ip': '45.155.205.233', 'count': 40}]},
            'integrity': {'issues': []}, 'resources': {'memory_mb': {'total': 8000, 'available': 2000}}}


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(store, 'STATE_DIR', tmp_path / 'state')
    vault = tmp_path / 'vault'
    learned = []
    monkeypatch.setattr(notes, 'ask_memory', lambda m, **k: (learned.append(m) or {'ok': True, 'block': 'Syncthing syncs notes.'}))
    engine = store.open_db(tmp_path / 'state' / 'sekki.sqlite')
    return dict(engine=engine, vault=vault, learned=learned)


def by_category(cases):
    return {c['category']: c for c in cases}


def test_vigil_models_run_on_sqlite(env):
    tables = set(store.sa.inspect(env['engine']).get_table_names())
    assert {'findings', 'finding_mitre_predictions', 'cases', 'case_findings', 'sekki_actions'} <= tables


def test_check_becomes_vigil_findings_and_cases_with_mitre(env):
    out = core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    cases = by_category(core.cases(env['engine']))
    assert set(cases) == {'firewall', 'exposure'}
    fw = cases['firewall']
    assert fw['case_id'].startswith('SK-') and fw['priority'] == 'high'
    assert [m['id'] for m in fw['mitre']] == ['T1562.004'] and fw['mitre'][0]['tactic'] == 'Defense Evasion'
    ports = {f['evidence']['port']: f for f in cases['exposure']['findings']}
    assert set(ports) == {631, 22000, 35309}, 'SSH and loopback are never raised'
    assert 'Syncthing' in ports[22000]['title'] and 'CUPS' in ports[631]['title']
    assert out['alerts'] == ['%s new: The firewall (UFW) is off (high)' % fw['case_id']], 'urgent only'
    labels = [a['label'] for a in cases['exposure']['actions']]
    assert labels.count('Expected: mark syncthing as a normal service') == 1, 'one service decision per case'


def test_unchanged_check_is_silent_fixed_is_resolved_and_return_alerts(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    assert core.ingest(report(), env['engine'], env['vault'], run_triage=False)['alerts'] == []
    core.ingest(report(firewall='active'), env['engine'], env['vault'], run_triage=False)
    assert by_category(core.cases(env['engine']))['firewall']['status'] == 'resolved'
    back = core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    assert len(back['alerts']) == 1 and ' back: ' in back['alerts'][0]


def test_partial_check_does_not_clear_categories_it_did_not_observe(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    core.ingest({'timestamp': 't', 'firewall': {'status': 'active'}}, env['engine'], env['vault'], run_triage=False)
    cases = by_category(core.cases(env['engine']))
    assert cases['firewall']['status'] == 'resolved'
    assert cases['exposure']['status'] != 'resolved'


def test_unknown_firewall_status_is_not_a_confirmed_off_finding(env):
    hits = rules.detect(report(firewall='unknown'), {'ports': [], 'services': []})
    assert not any(h['finding_key'] == 'firewall-off' for h in hits)


def test_triage_cache_changes_when_evidence_or_severity_changes():
    case = {'findings': [{'finding_id': 'same', 'status': 'new', 'severity': 'medium', 'title': 'SSH', 'evidence': {'attempts': 20}}]}
    before = core._triage_key(case)
    case['findings'][0]['severity'] = 'high'
    case['findings'][0]['evidence']['attempts'] = 500
    assert core._triage_key(case) != before


def test_failed_check_resolves_nothing(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    core.ingest({}, env['engine'], env['vault'], run_triage=False)
    assert by_category(core.cases(env['engine']))['firewall']['status'] != 'resolved'


def test_expected_service_goes_to_baseline_note_and_memory_and_stays_open_in_the_firewall(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    exposure = by_category(core.cases(env['engine']))['exposure']
    accept = next(a for a in exposure['actions'] if a['kind'] == 'accept_service' and 'syncthing' in a['label'])
    assert core.apply(accept['id'], env['engine'], env['vault'])['ok']
    baseline = (env['vault'] / 'Security' / 'Sekki' / 'Baseline.md').read_text()
    assert 'expected services: syncthing' in baseline
    assert any(m.get('op') == 'propose' and 'Syncthing' in m['text'] and 'sekki' in m['tags'] for m in env['learned'])
    states = {f['evidence']['port']: f['status'] for f in by_category(core.cases(env['engine']))['exposure']['findings']}
    assert states == {631: 'new', 22000: 'noise', 35309: 'noise'}
    assert core.ingest(report(), env['engine'], env['vault'], run_triage=False)['alerts'] == []
    fw = by_category(core.cases(env['engine']))['firewall']
    enable = next(a for a in fw['actions'] if a['kind'] == 'enable_firewall')
    ran = []
    result = core.apply(enable['id'], env['engine'], env['vault'],
                        runner=lambda argv, **k: (ran.append(argv) or subprocess.CompletedProcess(argv, 0, 'ok', '')))
    assert result['ok']
    assert ['ufw', 'allow', '22'] in ran and ['ufw', 'allow', '443'] in ran
    assert ['ufw', 'allow', '22000'] in ran and ['ufw', 'allow', '35309'] in ran, 'expected Syncthing stays reachable'
    assert ['ufw', 'allow', '631'] not in ran and ran[-1] == ['ufw', '--force', 'enable']
    assert by_category(core.cases(env['engine']))['firewall']['status'] != 'resolved', 'Command success is not verification'
    assert 'verification pending' in result['result']
    core.ingest(report(firewall='active'), env['engine'], env['vault'], run_triage=False)
    assert by_category(core.cases(env['engine']))['firewall']['status'] == 'resolved'


def test_fix_allowlist_never_blocks_management_ports():
    for port in ('22', '80', '443'):
        assert not core.safe_command(['ufw', 'deny', port])


def test_only_allow_listed_ufw_commands_ever_run(env):
    assert core.safe_command(['ufw', 'deny', '631']) and core.safe_command(['ufw', '--force', 'enable'])
    assert core.safe_command(['ufw', 'insert', '1', 'deny', 'from', '45.155.205.233'])
    for bad in (['ufw', 'deny', '631;', 'rm'], ['rm', '-rf', '/'], ['ufw', 'disable'], ['ufw', 'allow', '70000'],
                ['ufw', 'insert', '1', 'deny', 'from', '127.0.0.1'], ['ufw', 'insert', '1', 'deny', 'from', '10.0.0.1'], 'ufw enable'):
        assert not core.safe_command(bad), bad
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    with env['engine'].begin() as conn:
        conn.execute(store.actions_table.insert().values(case_id='SK-0001', finding_id=None, kind='block_port', label='evil',
                                                         commands=[['sh', '-c', 'id']], status='proposed', created_at=store.now()))
        evil = conn.execute(store.sa.select(store.actions_table.c.id).where(store.actions_table.c.label == 'evil')).scalar()
    ran = []
    out = core.apply(evil, env['engine'], env['vault'], runner=lambda argv, **k: ran.append(argv))
    assert not out['ok'] and 'allow-list' in out['error'] and ran == []


def test_triage_uses_vigil_playbook_memory_and_the_tools_switch(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    calls = []

    def fake(argv, **kw):
        calls.append(argv)
        return subprocess.CompletedProcess(argv, 0, 'Here: {"verdict": "benign", "summary": "Syncthing is your notes sync.", '
                                                    '"risk": "low", "advice": ["Keep it"], "unanswered": ""}', '')
    assert core.triage_open(env['engine'], runner=fake) == 2
    assert all(c[:2] == ['hermes', '-z'] and c[-2:] == ['-t', 'todo'] for c in calls), 'limited mode: to-do tool only'
    assert 'Decide whether the alert is an attack, benign activity' in calls[0][2], 'Vigil playbook in the prompt'
    assert 'Syncthing syncs notes.' in calls[0][2], 'Assimilis memory recall in the prompt'
    assert '--yolo' not in sum(calls, [])
    case = by_category(core.cases(env['engine']))['exposure']
    assert case['triage']['verdict'] == 'benign' and case['status'] == 'in_progress'
    assert core.triage_open(env['engine'], runner=fake) == 0, 'unchanged cases are not re-triaged'
    store.set_setting(env['engine'], 'tools_mode', 'full')
    core.ingest(report(ports=((631, 'cupsd'), (22000, 'syncthing'), (35309, 'syncthing'), (6379, 'redis-server'))),
                env['engine'], env['vault'], run_triage=False)
    calls.clear()
    core.triage_open(env['engine'], runner=fake)
    assert calls and '-t' not in calls[0] and '--yolo' not in calls[0], 'full mode: normal tools, approvals still on'
    assert 'Do not change, install, stop, delete or restart anything' in calls[0][2]


def test_case_notes_and_overview_are_written_to_the_vault(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    core.write_notes(env['engine'], env['vault'])
    folder = env['vault'] / 'Security' / 'Sekki'
    overview = (folder / 'Sekki.md').read_text()
    assert 'Open cases: **2**' in overview and '[[Security/Sekki/Baseline]]' in overview
    note = (folder / 'Cases' / 'SK-0001.md').read_text()
    assert note.startswith('# SK-0001') and 'MITRE ATT&CK' in note and '## Fixes' in note


def test_dismiss_closes_the_case_quietly(env):
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    fw = by_category(core.cases(env['engine']))['firewall']
    assert core.dismiss(fw['case_id'], 'testing box', env['engine'], env['vault'])['ok']
    assert core.ingest(report(), env['engine'], env['vault'], run_triage=False)['alerts'] == []
    closed = [c for c in core.cases(env['engine']) if c['case_id'] == fw['case_id']][0]
    assert closed['status'] == 'closed' and all(a['status'] != 'proposed' for a in closed['actions'])


def test_triage_parse_rejects_junk():
    assert triage.parse('no json here') is None
    assert triage.parse('{"summary": 5}') is None
    assert triage.parse('{"summary": "ok", "verdict": "hack"}')['verdict'] == 'unsettled'


def test_cli_cases_json(env, monkeypatch, capsys):
    from assimilis_sekki import __main__ as cli
    core.ingest(report(), env['engine'], env['vault'], run_triage=False)
    monkeypatch.setattr(store, 'open_db', lambda *a, **k: env['engine'])
    assert cli.main(['cases']) == 0
    data = json.loads(capsys.readouterr().out)
    assert data['tools_mode'] == 'limited' and len(data['cases']) == 2
    assert 'last_check' in data
    assert cli.main(['mode', 'full']) == 0 and json.loads(capsys.readouterr().out)['mode'] == 'full'
    assert cli.main(['mode', 'yolo']) == 1


def test_modes_full_control_needs_a_time_limit_and_falls_back_when_it_ends(env):
    e = env['engine']
    assert control.get_mode(e) == {'mode': 'limited', 'until': None}
    assert control.set_mode(e, 'control')['ok'] is False, 'full control needs hours'
    assert control.set_mode(e, 'control', 5)['ok'] is False
    on = control.set_mode(e, 'control', 1)
    assert on['mode'] == 'control' and on['until']
    store.set_setting(e, 'control_until', '2000-01-01T00:00:00')
    assert control.get_mode(e) == {'mode': 'limited', 'until': None}
    assert any('Full control ended' in r['text'] for r in control.recent(e))
    assert control.set_mode(e, 'control', 0)['until'] is None, 'until turned off'


def test_manual_check_records_completion_and_failure_without_clearing_cases(env, monkeypatch):
    monkeypatch.setattr(notes, 'VAULT', env['vault'])
    e = env['engine']
    core.ingest(report(), e, env['vault'], run_triage=False)
    bad = control.run_check(e, runner=lambda a, **kw: subprocess.CompletedProcess(a, 2, json.dumps(report(firewall='active')), 'failed'))
    assert not bad['ok']
    assert by_category(core.cases(e))['firewall']['status'] != 'resolved'
    assert store.get_setting(e, 'last_check')['ok'] is False
    good = control.run_check(e, runner=lambda a, **kw: subprocess.CompletedProcess(a, 0, json.dumps(report(firewall='active')), ''))
    assert good['ok'] and store.get_setting(e, 'last_check')['ok'] is True
    assert control.recent(e)[0]['status'] == 'done'


def test_playbook_analysis_does_not_inherit_control(env):
    from assimilis_sekki import abilities, playbooks
    e = env['engine']
    core.ingest(report(), e, env['vault'], run_triage=False)
    abilities.set_ability(e, 'playbooks', True)
    control.set_mode(e, 'control', 1)
    calls = []
    out = playbooks.run_playbook(e, core.cases(e)[0]['case_id'], playbooks.list_playbooks()[0]['id'],
        runner=lambda a, **kw: (calls.append(a) or subprocess.CompletedProcess(a, 0, 'Review evidence.', '')))
    assert out['ok'] and '--yolo' not in calls[0]
    assert 'do not change anything' in calls[0][2]
    assert control.recent(e)[0]['mode'] == 'full'


def test_automatic_triage_never_inherits_unattended_full_control():
    calls = []
    case = {'case_id': 'SK-0001', 'title': 'Review', 'priority': 'high', 'findings': []}
    def runner(argv, **kw):
        calls.append(argv)
        return subprocess.CompletedProcess(argv, 0, '{"summary":"Review only"}', '')
    result = triage.run(case, '', 'control', runner=runner)
    assert result and result['mode'] == 'full'
    assert '--yolo' not in calls[0], 'Control must not bypass approvals for scheduled analysis'


def test_only_full_control_drops_hermes_approvals():
    assert control.hermes_argv('p', 'limited')[-2:] == ['-t', 'todo']
    assert control.hermes_argv('p', 'full') == ['hermes', '-z', 'p']
    assert control.hermes_argv('p', 'control')[-1] == '--yolo'


def test_failed_schedule_activation_restores_timer_and_does_not_claim_saved(env, tmp_path, monkeypatch):
    monkeypatch.setattr(control, 'SYSTEMD_DIR', tmp_path)
    target = tmp_path / control.TIMER
    target.write_text('previous timer')
    previous = control.get_schedule(env['engine'])
    result = control.set_schedule(env['engine'], ['08:30'],
        runner=lambda a, **kw: subprocess.CompletedProcess(a, 1 if a[:2] == ['systemctl', 'restart'] else 0, '', 'fixture error'))
    assert not result['ok']
    assert control.get_schedule(env['engine']) == previous
    assert target.read_text() == 'previous timer'


def test_schedule_writes_one_timer_and_retires_the_fixed_three(env, tmp_path, monkeypatch):
    monkeypatch.setattr(control, 'SYSTEMD_DIR', tmp_path)
    ran = []
    out = control.set_schedule(env['engine'], ['18:30', '06:00', '06:00'], runner=lambda a, **k: (ran.append(a) or subprocess.CompletedProcess(a, 0, '', '')))
    assert out == {'ok': True, 'schedule': ['06:00', '18:30']}
    timer = (tmp_path / 'assimilis-sekki.timer').read_text()
    assert 'OnCalendar=*-*-* 06:00:00 UTC' in timer and 'OnCalendar=*-*-* 18:30:00 UTC' in timer
    assert 'Unit=assimilis-sekki@scheduled.service' in timer
    assert ran[-1][:3] == ['systemctl', 'disable', '--now'] and 'assimilis-sekki-morning.timer' in ran[-1]
    assert ['systemctl', 'enable', '--now', 'assimilis-sekki.timer'] in ran
    assert control.get_schedule(env['engine']) == ['06:00', '18:30']
    for bad in (['25:00'], [], ['6:00'], ['06:00; rm -rf /'], ['00:00'] * 9 + ['01:00']):
        assert control.set_schedule(env['engine'], bad, runner=lambda a, **k: None)['ok'] is False, bad


def test_ask_sekki_uses_cases_memory_and_the_mode_and_logs_everything(env):
    e = env['engine']
    core.ingest(report(), e, env['vault'], run_triage=False)
    seen = []
    fake = lambda argv, **k: (seen.append(argv) or subprocess.CompletedProcess(argv, 0, 'Two cases are open.\n', ''))
    q = control.queue(e, 'what is open right now?', 'whatsapp')
    result = control.run_request(e, q['id'], runner=fake)
    assert result['ok'] and result['answer'] == 'Two cases are open.'
    prompt = seen[0][2]
    assert 'what is open right now?' in prompt and 'SK-0001 Firewall is off' in prompt
    assert 'Syncthing syncs notes.' in prompt and 'You have no tools' in prompt and seen[0][-2:] == ['-t', 'todo']
    logged = control.recent(e)[0]
    assert logged['status'] == 'done' and logged['source'] == 'whatsapp' and logged['mode'] == 'limited'
    assert control.queue(e, '   ', 'page')['ok'] is False


def test_a_request_never_runs_with_more_power_than_sekki_has_now(env):
    e = env['engine']
    control.set_mode(e, 'control', 1)
    q = control.queue(e, 'enable the firewall', 'page')
    assert q['mode'] == 'control'
    control.set_mode(e, 'limited')
    seen = []
    control.run_request(e, q['id'], runner=lambda argv, **k: (seen.append(argv) or subprocess.CompletedProcess(argv, 0, 'ok', '')))
    assert '--yolo' not in seen[0] and seen[0][-2:] == ['-t', 'todo']
    assert control.recent(e)[0]['mode'] == 'limited'
    control.set_mode(e, 'control', 24)
    q = control.queue(e, 'turn on the firewall', 'page')
    seen.clear()
    control.run_request(e, q['id'], runner=lambda argv, **k: (seen.append(argv) or subprocess.CompletedProcess(argv, 0, 'done', '')))
    assert seen[0][-1] == '--yolo' and 'FULL CONTROL' in seen[0][2] and 'never lock out SSH' in seen[0][2]
