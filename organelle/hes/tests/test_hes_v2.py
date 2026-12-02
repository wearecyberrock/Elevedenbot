"""Comprehensive tests for HES V2: dynamic classes, Living Journal, Auto-Evolution,
Phone+PC telemetry (scrubbing, bank alerts, 60-day pruner), HMAC live-coded popups, and Self-Mirror."""
from pathlib import Path
import tempfile
import unittest

from organelle.hes import HesStore, evolution as EV, popups as POP, telemetry as TEL
from organelle.hes.tests.helpers import answers


class HesV2Test(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / 'hes'
        self.skills = Path(self.tmp.name) / 'hermes-skills'
        self.now = 1780000000.0
        self.actor = {'id': 'u-shakir', 'username': 'SHAKIRCREATOR', 'role': 'developer', 'enabled': True}
        self.store = HesStore(
            self.root,
            lambda uid: self.actor if uid == self.actor['id'] else None,
            clock=lambda: self.now,
            skills_root=self.skills,
        )
        self.store.onboard(self.actor, answers(name='Shakir', timezone='UTC'))

    def tearDown(self):
        self.tmp.cleanup()

    def test_dynamic_agent_owned_class_starts_unproven_and_evolves(self):
        p0 = self.store.profile(self.actor)
        self.assertEqual(p0['user']['class'], 'Unproven')

        res = self.store.apply_ops(self.actor, [{
            'op': 'set_class',
            'name': 'Bum',
            'reason': 'Scrolled 3 hours past midnight and skipped training',
        }], 'agent')
        self.assertEqual(len(res['applied']), 1)
        self.assertEqual(self.store.profile(self.actor)['user']['class'], 'Bum')

        self.store.set_class(self.actor, 'Righteous Man', 'Kept every promise, trained 5x, zero relapses', by='agent')
        p2 = self.store.profile(self.actor)
        self.assertEqual(p2['user']['class'], 'Righteous Man')
        self.assertIn('Kept every promise', p2['user']['class_reason'])
        self.assertEqual(len(p2['user']['class_history']), 2)
        self.assertEqual(p2['user']['class_history'][0]['previous'], 'Bum')

    def test_living_journal_extracts_signals_blocks_secrets_and_auto_evolves_gym(self):
        with self.assertRaises(ValueError):
            self.store.add_journal(self.actor, 'My openai key is sk-proj-1234567890abcdefghijklmnop')

        out = self.store.add_journal(
            self.actor,
            'Hit the gym today for Push day, did incline bench press and barbell rows. '
            'Avoided late night tiktok scrolling and felt strong and focused.',
            source='web',
        )
        entry = out['entry']
        self.assertIn('gym', entry['domains'])
        self.assertIn('late_night', entry['triggers'])
        self.assertGreaterEqual(entry['mood'], 3)
        # Auto-evolution should have immediately created the Gym skill, tracker, and calendar slots!
        self.assertTrue(any(e['domain'] == 'gym' for e in out['evolved']))
        skill_file = self.skills / 'gym' / 'SKILL.md'
        self.assertTrue(skill_file.is_file())
        md = skill_file.read_text(encoding='utf-8')
        self.assertIn('name: hes-gym', md)
        self.assertIn('Push', md)
        mod_ids = {m['id'] for m in self.store.modules(self.actor)}
        self.assertIn('gym_session', mod_ids)

    def test_gym_progressive_overload_and_custom_domain_evolution(self):
        # Log a Push workout with Incline Dumbbell Press 30kg x 10 -> next recommendation rotates to Pull,
        # and logging Pull + Legs rotates back to Push with +2.5kg progressive overload!
        r1 = self.store.add_domain_record(self.actor, 'gym', 'workout', {
            'split': 'Push',
            'duration_min': 60,
            'exercises': [{'name': 'Incline Dumbbell Press', 'sets': 3, 'reps': 10, 'weight': 30}],
        })
        self.assertEqual(r1['evolution']['next_recommendation']['split'], 'Pull')

        self.store.add_domain_record(self.actor, 'gym', 'workout', {'split': 'Pull', 'duration_min': 55})
        r3 = self.store.add_domain_record(self.actor, 'gym', 'workout', {'split': 'Legs', 'duration_min': 65})
        next_push = r3['evolution']['next_recommendation']
        self.assertEqual(next_push['split'], 'Push')
        incline = next(e for e in next_push['exercises'] if e['name'] == 'Incline Dumbbell Press')
        self.assertEqual(incline['target_weight_kg'], 32.5)

        # Arbitrary custom domain (boxing) synthesizes its own Hermes skill, tracker, schedule, and layout!
        box = self.store.evolve_domain(
            self.actor, 'boxing',
            title='Boxing & Footwork',
            goal='3 sparring/bag sessions per week',
            recommendations=['3 rounds shadowboxing + 5 rounds heavy bag'],
        )
        self.assertTrue((self.skills / 'boxing' / 'SKILL.md').is_file())
        self.assertIn('auto_boxing', {m['id'] for m in self.store.modules(self.actor)})
        self.assertEqual(box['next_recommendation']['headline'], '3 rounds shadowboxing + 5 rounds heavy bag')

        layout = self.store.save_layout(self.actor, {'pinned_domains': ['gym']})
        self.assertEqual(layout['domain_order'][0], 'gym')

    def test_telemetry_scrubs_sensitive_parses_bank_alerts_and_prunes_after_60_days(self):
        old_ts = self.now - 65 * 86400
        # Insert an old raw row >60 days ago directly, then ingest a fresh batch to verify pruning
        with self.store._tx() as db:
            db.execute(
                'INSERT INTO hes_telemetry VALUES (?,?,?,?,?,?,?,?)',
                ('old-1', self.actor['id'], 'dev-1', 'android', 'app_usage', old_ts, '2026-01-01', '{}'),
            )

        res = self.store.ingest_telemetry(self.actor, [
            {'kind': 'app_usage', 'package': 'com.x8bit.bitwarden', 'title': 'Master Password', 'minutes': 2},
            {'kind': 'window_focus', 'app': 'chrome', 'title': 'Bank Login - Enter PIN', 'minutes': 1},
            {'kind': 'window_focus', 'app': 'vscode', 'title': 'Elevedenbot - Visual Studio Code', 'minutes': 90},
            {'kind': 'browser_url', 'domain': 'tiktok.com', 'minutes': 45, 'at': self.now},
            {'kind': 'health', 'steps': 8400, 'sleep_hours': 6.0, 'workout_minutes': 50},
            {'kind': 'place', 'place': 'Gym', 'minutes': 55},
            {
                'kind': 'notification',
                'app': 'NCB Alert',
                'title': 'NCB Card Alert',
                'text': 'You spent JMD 2,450.00 at KFC New Kingston on your debit card.',
                'is_bank': True,
            },
        ], device_id='dev-android', platform='android')

        self.assertEqual(res['scrubbed'], 2)
        self.assertEqual(res['accepted'], 5)
        self.assertEqual(res['bank_logged'], 1)
        self.assertGreaterEqual(res['pruned'], 1)
        self.assertIn('gym', res['evolved'])

        tel = self.store.get_telemetry(self.actor, days=7)
        self.assertEqual(tel['totals']['productive_min'], 90.0)
        self.assertEqual(tel['totals']['distraction_min'], 45.0)
        self.assertEqual(tel['totals']['steps'], 8400)
        self.assertEqual(tel['totals']['workout_minutes'], 50)

        # Verify money entry was auto-captured from the phone bank notification
        mon = self.store.money(self.actor)
        self.assertTrue(any(e['amount'] == 2450.0 and 'KFC' in (e.get('merchant') or '') for e in mon['entries']))

    def test_device_pairing_reflex_rules_hmac_popups_and_mirror(self):
        paired = self.store.pair_device(self.actor, 'Shakir Pixel', platform='android')
        tok = paired['token']
        secret = paired['hmac_secret']
        dev_id = paired['device']['id']

        actor, dev = self.store.authenticate_device_token(tok)
        self.assertEqual(actor['id'], self.actor['id'])
        self.assertEqual(dev['id'], dev_id)

        rules = self.store.list_rules(self.actor)
        self.assertGreaterEqual(len(rules), 3)

        trig = self.store.handle_trigger(self.actor, {
            'rule_id': 'rule-adult-guard',
            'matched': 'pornhub.com',
            'platform': 'android',
        }, device_id=dev_id)
        popup = trig['popup']
        self.assertEqual(popup['mode'], 'hard')
        self.assertTrue(popup['force_exit_app'])
        self.assertTrue(POP.verify_popup(popup, popup['hmac_sig'], secret))
        self.assertFalse(POP.verify_popup(popup, 'bad-sig', secret))

        act = self.store.popup_action(self.actor, popup['id'], 'accept_quest', {'title': 'Emergency 20 push-ups'})
        self.assertEqual(act['status'], 'resolved')
        self.assertIsNotNone(act.get('mission'))

        # Self-Mirror synthesizes reality + blindspots + nightly debrief
        self.store.add_journal(self.actor, 'Stayed up late night scrolling tiktok, felt tired and distracted')
        mir = self.store.mirror(self.actor, days=14)
        self.assertTrue(any(c['id'] == 'chain-late-sleep' for c in mir['trigger_chains']))
        self.assertIn('prompts', mir['nightly_debrief'])

        # Export & revoke & delete_all cover all V2 tables cleanly
        exp = self.store.export(self.actor)
        self.assertIn('hes_journal', exp)
        self.assertIn('hes_evolutions', exp)
        self.assertIn('hes_devices', exp)

        self.store.revoke_device(self.actor, dev_id)
        self.assertEqual(self.store.authenticate_device_token(tok), (None, None))

        self.store.delete_all(self.actor)
        self.assertEqual(self.store.list_journal(self.actor), [])

    def test_jarvis_voice_fish_first_and_popup_talkback(self):
        from unittest import mock
        from organelle.hes import voice as VOI

        # Verify Fish Audio JARVIS voice ID is used first when a Fish key is present
        with mock.patch.object(VOI, 'resolve_fish_key', return_value='fish-test-key'), \
             mock.patch.object(VOI, '_fish_tts_bytes', return_value=(b'ID3' + b'\x00' * 400, 's2.1-pro-free')) as m_fish:
            sp = self.store.voice_speak(self.actor, 'Time to lock in, sir.')
            self.assertEqual(sp['engine'], 'fish')
            self.assertEqual(sp['voice'], VOI.JARVIS_VOICE_ID)
            self.assertTrue(len(sp['audio_b64']) > 20)
            m_fish.assert_called_once()

        # Verify popup talk-back snoozes active popup, logs journal, and replies in JARVIS persona
        pop = self.store.push_popup(self.actor, {'title': 'Scroll Cap', 'mode': 'soft', 'message': 'Stop scrolling'})
        with mock.patch.object(VOI, '_resolve_llm_provider', return_value=None), \
             mock.patch.object(VOI, 'resolve_fish_key', return_value=''), \
             mock.patch.object(VOI, '_edge_tts_bytes', return_value=None):
            rep = self.store.voice_reply(
                self.actor,
                'Give me 10 minutes to finish this assignment then I am done',
                popup_id=pop['id'],
                popup_title='Scroll Cap',
                mode='soft',
            )
            self.assertTrue(rep['ok'])
            self.assertIn('ten minutes', rep['reply'].lower())
            self.assertTrue(rep['journal_saved'])
            self.assertEqual(rep['popup_action']['status'], 'snoozed')
            self.assertEqual(rep['voice']['engine'], 'device_tts')
            # Popup HTML includes JARVIS talk-back UI and auto-speak hook
            self.assertIn('Talk to JARVIS', pop['html'])
            self.assertIn('window.HES.speak', pop['html'])


if __name__ == '__main__':
    unittest.main()
