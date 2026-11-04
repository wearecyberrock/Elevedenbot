"""Assimilis Sekki server check (formerly the Vigil check): runs from the Assimilis tree, read-only."""
import importlib.machinery
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
CHECK = ROOT / 'controlplane' / 'assimilis-sekki-check'
GUARD = ROOT / 'organelle' / 'chappa' / 'sekki' / 'defense_guard.py'


def load_check(env):
    with mock.patch.dict(os.environ, env):
        loader = importlib.machinery.SourceFileLoader('assimilis_sekki_check', str(CHECK))
        spec = importlib.util.spec_from_loader(loader.name, loader)
        module = importlib.util.module_from_spec(spec)
        loader.exec_module(module)
    return module


REPORT = {
    'timestamp': '2026-11-03T17:00:07Z',
    'firewall': {'status': 'inactive'},
    'network_listeners': [{'port': 22, 'public': True}, {'port': 443, 'public': True}, {'port': 631, 'public': True},
                          {'port': 8790, 'public': False}],
    'brute_force_attacks': {'failed_attempts': 3, 'top_attacker_ips': []},
    'integrity': {'issues': []},
    'resources': {'memory_mb': {'total': 7800, 'available': 2200}},
}


class SekkiCheckTest(unittest.TestCase):
    def test_guard_lives_in_the_assimilis_tree_not_the_old_eden_app(self):
        self.assertTrue(GUARD.is_file())
        module = load_check({})
        self.assertEqual(module.GUARD, Path('/opt/assimilis/organelle/chappa/sekki/defense_guard.py'))
        self.assertEqual(module.STATE, Path('/var/lib/assimilis-sekki/last.json'))
        self.assertNotIn('Elevedenbot', CHECK.read_text())

    def test_units_are_named_sekki_and_run_the_sekki_check(self):
        service = (ROOT / 'controlplane' / 'assimilis-sekki@.service').read_text()
        self.assertIn('/usr/local/sbin/assimilis-sekki-check', service)
        timer = (ROOT / 'controlplane' / 'assimilis-sekki.timer').read_text()
        self.assertIn('Unit=assimilis-sekki@scheduled.service', timer)
        for hour in ('02:00', '12:00', '17:00'):
            self.assertIn('OnCalendar=*-*-* %s:00 UTC' % hour, timer)
        self.assertFalse(list((ROOT / 'controlplane').glob('assimilis-vigil*')))
        schedule_timers = [p for p in (ROOT / 'controlplane').glob('assimilis-sekki-*.timer') if p.name != 'assimilis-sekki-watch.timer']
        self.assertFalse(schedule_timers, 'one timer holds the owner\'s scheduled times; the read-only watch sweep is separate')
        wrapper = (ROOT / 'controlplane' / 'assimilis-sekki').read_text()
        self.assertIn('-m assimilis_sekki', wrapper)
        skill = (ROOT / 'controlplane' / 'hermes_skills' / 'sekki' / 'SKILL.md').read_text()
        self.assertIn('assimilis-sekki ask', skill)
        self.assertIn('Never raise the mode on your own', skill)

    def test_findings_in_plain_words(self):
        module = load_check({})
        self.assertEqual(module.findings(REPORT), [
            'The firewall (UFW) is off.',
            'Open to the internet beyond web and SSH: port 631.',
        ])

    def test_reports_as_sekki_and_unchanged_midday_sends_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / 'state' / 'last.json'
            module = load_check({'ASSIMILIS_SEKKI_STATE': str(state)})
            sends = []

            def fake_run(cmd, **kw):
                sends.append(cmd)
                return subprocess.CompletedProcess(cmd, 0)

            with mock.patch.object(module, 'audit', return_value=REPORT), \
                    mock.patch.object(module, 'sekki_ingest', return_value=None), \
                    mock.patch.object(module.subprocess, 'run', side_effect=fake_run):
                with mock.patch.object(sys, 'argv', ['assimilis-sekki-check', '--to', '+10000000000', '--always']):
                    self.assertEqual(module.main(), 0)
                with mock.patch.object(sys, 'argv', ['assimilis-sekki-check', '--to', '+10000000000']):
                    self.assertEqual(module.main(), 0)
            self.assertEqual(len(sends), 1, 'the midday/night run is silent when nothing changed')
            text = sends[0][sends[0].index('--text') + 1]
            self.assertTrue(text.startswith('🛡️ *Sekki server check*'))
            self.assertIn('Sekki changed nothing', text)
            self.assertNotIn('Vigil', text)
            self.assertEqual(json.loads(state.read_text())['found'][0], 'The firewall (UFW) is off.')

    def test_with_the_sekki_engine_only_urgent_alerts_reach_whatsapp(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = load_check({'ASSIMILIS_SEKKI_STATE': str(Path(tmp) / 'last.json')})
            sends = []

            def fake_run(cmd, **kw):
                sends.append(cmd)
                return subprocess.CompletedProcess(cmd, 0)

            for alerts, expected in (([], 0), (['SK-0001 new: The firewall (UFW) is off (high)'], 1)):
                sends.clear()
                with mock.patch.object(module, 'audit', return_value=REPORT), \
                        mock.patch.object(module, 'sekki_ingest', return_value={'alerts': alerts, 'open': 2}), \
                        mock.patch.object(module.subprocess, 'run', side_effect=fake_run), \
                        mock.patch.object(sys, 'argv', ['assimilis-sekki-check', '--to', '+10000000000', '--always']):
                    self.assertEqual(module.main(), 0)
                self.assertEqual(len(sends), expected, 'even the morning run is silent without an urgent finding')
            text = sends[0][sends[0].index('--text') + 1]
            self.assertIn('Sekki: urgent', text)
            self.assertIn('SK-0001 new: The firewall (UFW) is off (high)', text)
            self.assertIn('Chappa', text)

    def test_sekki_ingest_is_none_when_the_engine_is_missing(self):
        module = load_check({'ASSIMILIS_SEKKI_PYTHON': '/nonexistent/python'})
        self.assertIsNone(module.sekki_ingest(REPORT))

    def test_guard_flags_a_tracked_env_file_anywhere_in_the_repo(self):
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(['git', 'init', '-q', tmp], check=True)
            (Path(tmp) / 'deploy').mkdir()
            (Path(tmp) / 'deploy' / 'prod.env').write_text('X=1\n')
            subprocess.run(['git', '-C', tmp, 'add', 'deploy/prod.env'], check=True)
            out = subprocess.run([sys.executable, '-W', 'ignore', str(GUARD), '--mode', 'audit', '--json'], cwd=tmp,
                                 capture_output=True, text=True, timeout=180).stdout
            report = json.loads(out[out.index('{'):])
            self.assertTrue(report['integrity']['env_git_tracked'])
            self.assertIn('deploy/prod.env', ' '.join(report['integrity']['issues']))


if __name__ == '__main__':
    unittest.main()
