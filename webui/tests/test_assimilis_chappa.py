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
