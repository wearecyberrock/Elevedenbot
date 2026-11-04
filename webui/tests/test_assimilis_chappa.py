"""Assimilis Chappa mode: the Blue side's read-only status of the Vigil check."""
from __future__ import annotations

import json

from api import chappa


def test_missing_or_unreadable_file_is_unavailable_not_an_error(tmp_path):
    assert chappa.sekki_status(tmp_path / 'absent.json') == {'available': False, 'at': None, 'found': [], 'next': None}
    bad = tmp_path / 'bad.json'
    bad.write_text('{not json')
    assert chappa.sekki_status(bad)['available'] is False


def test_returns_only_found_lines_and_time_bounded(tmp_path, monkeypatch):
    monkeypatch.setattr(chappa, '_next_check', lambda: '2026-11-04T02:00:00+00:00')
    f = tmp_path / 'last.json'
    f.write_text(json.dumps({'found': ['The firewall (UFW) is off.'] + ['x' * 900] * 40, 'at': '2026-11-03T17:00:07Z', 'secret': 'never'}))
    out = chappa.sekki_status(f)
    assert set(out) == {'available', 'at', 'found', 'next'}
    assert out['available'] is True and out['at'] == '2026-11-03T17:00:07Z'
    assert out['found'][0] == 'The firewall (UFW) is off.'
    assert len(out['found']) == chappa.MAX_FINDINGS and all(len(x) <= 300 for x in out['found'])
    assert out['next'] == '2026-11-04T02:00:00+00:00'


def test_wrong_shapes_are_ignored(tmp_path):
    f = tmp_path / 'last.json'
    f.write_text(json.dumps({'found': 'not a list', 'at': 5}))
    out = chappa.sekki_status(f)
    assert out['found'] == [] and out['at'] is None


def test_systemd_times_become_iso_utc():
    assert chappa._iso('Wed 2026-11-04 02:00:00 UTC') == '2026-11-04T02:00:00+00:00'
    assert chappa._iso('n/a') is None


def test_owner_decisions_pass_only_fixed_values_to_sekki(monkeypatch):
    seen = []
    monkeypatch.setattr(chappa, '_sekki', lambda *args, **kw: (seen.append(args) or {'ok': True}))
    assert chappa.sekki_post('apply', {'action_id': 7}) == {'ok': True}
    assert chappa.sekki_post('dismiss', {'case_id': 'SK-0001', 'reason': 'test box'}) == {'ok': True}
    assert chappa.sekki_post('mode', {'mode': 'full'}) == {'ok': True}
    assert chappa.sekki_post('mode', {'mode': 'control', 'hours': 24}) == {'ok': True}
    assert chappa.sekki_post('schedule', {'times': ['06:00', '18:30']}) == {'ok': True}
    assert chappa.sekki_post('ask', {'text': '  who signed in today?  '}) == {'ok': True}
    assert seen == [('apply', '7'), ('dismiss', 'SK-0001', 'test box'), ('mode', 'full'), ('mode', 'control', '24'),
                    ('schedule', '06:00', '18:30'), ('ask-bg', 'who signed in today?')]
    for op, body in (('apply', {'action_id': '7; rm -rf /'}), ('apply', {'action_id': True}), ('apply', {}),
                     ('dismiss', {'case_id': 'SK-1; id'}), ('dismiss', {'case_id': '--help'}), ('mode', {'mode': 'yolo'}),
                     ('mode', {'mode': 'control'}), ('mode', {'mode': 'control', 'hours': 5}), ('schedule', {'times': ['6pm']}),
                     ('schedule', {'times': []}), ('ask', {'text': ''}), ('ask', {'text': 'x' * 2001}),
                     ('run', {'cmd': 'id'})):
        assert chappa.sekki_post(op, body)['ok'] is False, (op, body)
    assert len(seen) == 6, 'nothing invalid reaches Sekki'


def test_overview_adds_cases_and_switch_and_survives_a_missing_engine(tmp_path, monkeypatch):
    monkeypatch.setattr(chappa, '_next_check', lambda: None)
    monkeypatch.setattr(chappa, '_watcher_status', lambda: {'state': 'inactive'}, raising=False)
    monkeypatch.setattr(chappa, '_sekki', lambda *a, **k: {'cases': [{'case_id': 'SK-0001'}], 'tools_mode': 'full', 'abilities': [{'id': 'watch_tls'}], 'last_watch': {'errors': {'ssh': 'unavailable'}}})
    monkeypatch.setattr(chappa, 'LAST', tmp_path / 'absent.json')
    out = chappa.sekki_overview()
    assert out['abilities'] == [{'id': 'watch_tls'}]
    assert out['watcher']['state'] == 'inactive'
    assert out['last_watch']['errors']['ssh'] == 'unavailable'
    assert out['engine'] is True and out['cases'][0]['case_id'] == 'SK-0001' and out['tools_mode'] == 'full'
    monkeypatch.setattr(chappa, '_sekki', lambda *a, **k: None)
    out = chappa.sekki_overview()
    assert out['engine'] is False and out['cases'] == [] and out['tools_mode'] == 'limited'


def test_ability_controls_are_typed_and_pass_fixed_arguments(monkeypatch):
    calls = []
    monkeypatch.setattr(chappa, '_sekki', lambda *a, **k: (calls.append(a) or {'ok': True}))
    assert chappa.sekki_post('ability', {'id': 'watch_tls', 'on': False})['ok'] is True
    assert calls == [('ability', 'watch_tls', 'off')]
    for data in [{'id':'watch_tls','on':'false'}, {'id':'watch_tls; id','on':True}, {'id':'watch_tls','on':1}]:
        assert chappa.sekki_post('ability', data)['ok'] is False
    assert chappa.sekki_post('mode', {'mode':'control','hours':True})['ok'] is False
    assert len(calls) == 1


def test_overview_exposes_manual_check_completion(monkeypatch):
    check = {'at': '2026-11-04T03:00:00', 'ok': False}
    monkeypatch.setattr(chappa, '_watcher_status', lambda: {'state': 'active'})
    monkeypatch.setattr(chappa, '_sekki', lambda *a, **kw: {'last_check': check})
    assert chappa.sekki_overview()['last_check'] == check


def test_playbook_launch_validates_case_catalog_and_enabled_preference(monkeypatch):
    jobs = []
    data = {'cases': [{'case_id': 'SK-0001'}], 'playbooks': [{'id': 'incident-response'}],
            'abilities': [{'id': 'playbooks', 'on': True}]}
    monkeypatch.setattr(chappa, '_sekki', lambda *a, **k: data)
    monkeypatch.setattr(chappa, '_background', lambda *a: (jobs.append(a) or True))
    result = chappa.sekki_post('playbook', {'case_id': 'SK-0001', 'playbook': 'incident-response'})
    assert result == {'ok': True, 'started': True}
    assert jobs == [('playbook', 'SK-0001', 'incident-response')]
    for bad in [{'case_id': 'SK-0002', 'playbook': 'incident-response'},
                {'case_id': 'SK-0001', 'playbook': '../escape'},
                {'case_id': 'SK-0001', 'playbook': 'absent'}]:
        assert not chappa.sekki_post('playbook', bad)['ok']
    data['abilities'][0]['on'] = False
    assert not chappa.sekki_post('playbook', {'case_id': 'SK-0001', 'playbook': 'incident-response'})['ok']
    assert len(jobs) == 1


def test_missing_sekki_python_is_none(monkeypatch):
    monkeypatch.setattr(chappa, 'SEKKI_PY', '/nonexistent/python')
    assert chappa._sekki('cases') is None
