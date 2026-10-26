"""Questionnaire -> starting stats, class, modules, quests, targets and settings."""
import unittest

from hes import engine, onboarding
from hes.tests.helpers import StoreCase, actor, answers


class OnboardingTests(unittest.TestCase):
    def test_questionnaire_covers_six_groups(self):
        q = onboarding.questionnaire()
        self.assertEqual([g['id'] for g in q['groups']], ['identity', 'schedule', 'body', 'mind', 'spirit', 'system'])
        types = {x['type'] for g in q['groups'] for x in g['questions']}
        self.assertEqual(types, {'text', 'select', 'time', 'number', 'bool', 'schedule', 'scale', 'multi'})

    def test_starting_stats_stay_in_zero_to_twenty(self):
        for extra in ({}, dict(exercise_freq='5+/week', max_pushups=300, max_plank_sec=1800, max_run_km=100, sleep_quality=5,
                               study_hours=16, reading='daily', focus=5, doomscroll=1),
                      dict(exercise_freq='never', sleep_quality=1, study_hours=0, reading='never', focus=1, doomscroll=5,
                           student=False, classes=[])):
            out = onboarding.onboard(answers(**extra))
            for sid, v in out['baseline']['stats'].items():
                self.assertGreaterEqual(v, 0, sid)
                self.assertLessEqual(v, onboarding.START_MAX, sid)
            self.assertIn(engine.rank(max(out['baseline']['stats'].values())), ('E', 'D'), 'a fit beginner starts at D at most')

    def test_unassessed_stats_start_at_zero(self):
        out = onboarding.onboard(answers())
        for sid in ('flesh.combat', 'mind.memory', 'skills.coding', 'skills.combat_technique', 'materials.wealth'):
            self.assertEqual(out['baseline']['stats'][sid], 0.0)
            self.assertNotIn(sid, out['baseline']['assessed'])

    def test_declining_faith_gives_purpose_and_no_faith_quests(self):
        out = onboarding.onboard(answers(faith_matters=False))
        self.assertIn('purpose_reflection', out['modules'])
        self.assertNotIn('devotion', out['modules'])
        self.assertNotIn('devotion', out['settings']['daily'])
        self.assertFalse(out['settings']['faith'])
        out = onboarding.onboard(answers(faith_matters=True))
        self.assertIn('devotion', out['modules'])
        self.assertNotIn('purpose_reflection', out['modules'])
        self.assertIn('devotion', out['settings']['daily'])

    def test_injury_caps_physical_difficulty(self):
        well = onboarding.onboard(answers(max_pushups=30))
        hurt = onboarding.onboard(answers(max_pushups=30, injuries='Bad left knee'))
        self.assertEqual(well['overload']['pushups'], dict(target=18, max=100, step=1))
        self.assertEqual(hurt['overload']['pushups'], dict(target=10, max=50.0, step=1))
        self.assertEqual(hurt['settings']['physical_cap'], 0.5)
        self.assertEqual(well['settings']['physical_cap'], 1.0)
        for none in ('none', 'No', ' n/a '):
            self.assertEqual(onboarding.onboard(answers(max_pushups=30, injuries=none))['overload']['pushups']['target'], 18)

    def test_students_get_the_school_modules(self):
        student = onboarding.onboard(answers(student=True))
        other = onboarding.onboard(answers(student=False, classes=[]))
        for mid in ('study', 'assignment', 'class_attendance'):
            self.assertIn(mid, student['modules'])
            self.assertNotIn(mid, other['modules'])
        self.assertIn('skills.school', student['baseline']['assessed'])
        self.assertNotIn('skills.school', other['baseline']['assessed'])
        self.assertEqual(other['baseline']['stats']['skills.school'], 0.0)
        self.assertTrue(student['settings']['preclass_checkins'])

    def test_writing_sensors_follow_consent(self):
        yes = onboarding.onboard(answers(consent_writing=True))
        no = onboarding.onboard(answers(consent_writing=False))
        self.assertIn('writing', yes['modules'])
        self.assertIn('vocabulary', yes['modules'])
        self.assertNotIn('writing', no['modules'])
        self.assertNotIn('social', yes['modules'], 'contact metadata is off by default')

    def test_difficulty_picks_the_daily_set(self):
        self.assertEqual(onboarding.onboard(answers(difficulty='Casual'))['settings']['daily'][:1], ['wake'])
        casual = set(onboarding.onboard(answers(difficulty='Casual'))['settings']['daily'])
        hunter = set(onboarding.onboard(answers(difficulty='Hunter'))['settings']['daily'])
        monarch = set(onboarding.onboard(answers(difficulty='Monarch'))['settings']['daily'])
        self.assertNotIn('situps', casual)
        self.assertIn('situps', hunter)
        self.assertNotIn('run', hunter)
        self.assertIn('run', monarch)
        self.assertGreater(onboarding.onboard(answers(difficulty='Monarch'))['overload']['pushups']['target'],
                           onboarding.onboard(answers(difficulty='Hunter'))['overload']['pushups']['target'])

    def test_quit_habits_become_abstain_modules(self):
        out = onboarding.onboard(answers(habits_to_quit=['soda', 'doom-scrolling']))
        self.assertEqual(out['modules']['abstain-soda']['name'], 'No Soda')
        self.assertIn('bigga', out['modules']['abstain-soda']['aliases'])
        self.assertEqual(out['modules']['abstain-doom-scrolling']['name'], 'No Doom-Scrolling')
        self.assertIn('start-reading', [g['key'] for g in out['goals']])

    def test_targets_follow_the_timetable(self):
        t = onboarding.onboard(answers())['settings']['targets']
        # Monday's first class is 10:00: wake no later than the usual 05:30 + 2 h, bed 8 h 15 m before.
        self.assertEqual(t['mon'], dict(wake='07:30', bed='23:15'))
        self.assertEqual(t['wed'], dict(wake='07:30', bed='23:15'))
        self.assertEqual(t['sat'], dict(wake='05:30', bed='21:15'))
        self.assertEqual(t['default'], dict(wake='05:30', bed='21:15'))

    def test_bad_answers_are_refused(self):
        bad = [dict(name=''), dict(nonsense=1), dict(focus=6), dict(focus=True), dict(difficulty='Insane'),
               dict(wake_time='25:00'), dict(skills_to_grow='coding'), dict(student='yes'),
               dict(classes=[dict(title='X', day='mon', start='11:00', end='10:00')]),
               dict(classes=[dict(title='X', day='someday', start='10:00', end='11:00')]),
               dict(max_pushups=-1), dict(habits_to_quit=['x' * 41])]
        for over in bad:
            a = answers(**over)
            if over == dict(name=''):
                a['name'] = ''
            with self.assertRaises(ValueError, msg=over):
                onboarding.onboard(a)
        a = answers()
        del a['name']
        with self.assertRaises(ValueError):
            onboarding.onboard(a)


class StoreOnboardingTests(StoreCase):
    def test_profile_starts_at_level_one(self):
        p = self.onboard()
        self.assertTrue(p['onboarded'])
        self.assertEqual((p['level'], p['xp'], p['ap'], p['coins']), (1, 0, 0, 0))
        self.assertEqual(p['user']['name'], 'Shak')
        self.assertEqual(p['user']['title'], 'Novice')
        self.assertIn(p['rank'], ('E', 'D'))
        self.assertEqual([b['id'] for b in p['branches']], ['flesh', 'mind', 'spirit', 'skills', 'materials'])
        self.assertEqual(p['recent'][0]['text'], 'System awakened. Class: %s' % p['user']['class'])

    def test_purpose_replaces_faith_in_the_profile(self):
        p = self.onboard(faith_matters=False)
        spirit = [b for b in p['branches'] if b['id'] == 'spirit'][0]
        self.assertIn('Purpose', [s['name'] for s in spirit['stats']])
        self.assertNotIn('Faith', [s['name'] for s in spirit['stats']])
        self.assertIn('PUR', self.store.status_text(actor('dev')))

    def test_onboarding_twice_needs_reassess(self):
        self.onboard()
        with self.assertRaises(ValueError) as caught:
            self.onboard()
        self.assertEqual(getattr(caught.exception, 'status', None), 409)

    def test_reassess_keeps_shop_and_switches_modules(self):
        self.onboard(student=True)
        self.store.save_settings(actor('dev'), dict(shop=[dict(item='gaming', label='Gaming', cost=10)]))
        self.store.reassess(actor('dev'), answers(student=False, classes=[]))
        mods = {m['id']: m for m in self.store.modules(actor('dev'))}
        self.assertEqual(mods['study']['status'], 'disabled')
        self.assertEqual(self.store.settings(actor('dev'))['shop'], [dict(item='gaming', label='Gaming', cost=10)])


if __name__ == '__main__':
    unittest.main()
