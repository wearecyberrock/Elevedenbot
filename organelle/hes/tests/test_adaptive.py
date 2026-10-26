"""Deterministic adaptive detectors, their cooldown, and their effect through the store."""
from datetime import date
import unittest

from hes import adaptive, library
from hes.tests.helpers import DAY, StoreCase, T0, actor, at

MODS = library.builtin()


def ev(module, quantity, when, status='applied'):
    return dict(module=module, quantity=quantity, at=when, status=status)


def ctx(events=(), **over):
    c = dict(now=T0, today=date(2026, 10, 27), events=list(events), modules=MODS, settings=dict(student=True),
             writing_daily=[], misspellings=[], daily_history={}, bed='22:15')
    c.update(over)
    return c


class DetectorTests(unittest.TestCase):
    def test_skipping_classes(self):
        self.assertIsNone(adaptive.skipping_classes(ctx([ev('class_attendance', 0, T0 - DAY)])))
        r = adaptive.skipping_classes(ctx([ev('class_attendance', 0, T0 - DAY), ev('class_attendance', 0, T0 - 2 * DAY)]))
        self.assertEqual(r['metric'], dict(skipped=2))
        self.assertEqual([o['op'] for o in r['ops']], ['set_flag', 'propose_mission'])
        self.assertIsNone(adaptive.skipping_classes(ctx([ev('class_attendance', 0, T0 - DAY)] * 3, settings=dict(student=False))))

    def test_sleep_debt(self):
        short = [ev('sleep', 5, T0 - i * DAY) for i in range(4)]
        r = adaptive.sleep_debt(ctx(short))
        self.assertEqual(r['metric'], dict(avg_sleep=5.0))
        self.assertEqual(r['ops'][1], dict(op='checkin', at='22:15', text='Sleep Recovery: lights out by 22:15 tonight.'))
        self.assertIsNone(adaptive.sleep_debt(ctx(short[:3])), 'needs four nights')
        self.assertIsNone(adaptive.sleep_debt(ctx([ev('sleep', 7, T0 - i * DAY) for i in range(4)])))
        self.assertIsNone(adaptive.sleep_debt(ctx([dict(e, status='superseded') for e in short])))

    def test_comms_decline_builds_a_quiz_from_own_misspellings(self):
        today = date(2026, 10, 27)
        scores = [(date(2026, 10, 27 - i), 80) for i in range(3)] + [(date(2026, 10, 18 - i), 95) for i in range(5)]
        r = adaptive.comms_decline(ctx(writing_daily=scores, misspellings=['recieve', 'recieve', 'definately']))
        self.assertEqual(r['ops'][0]['title'], 'Spelling quiz: recieve, definately')
        self.assertEqual(r['ops'][0]['data'], dict(words=['recieve', 'definately']))
        steady = [(d, 95) for d, _ in scores]
        self.assertIsNone(adaptive.comms_decline(ctx(writing_daily=steady)))
        self.assertEqual(adaptive.comms_decline(ctx(writing_daily=scores))['ops'][0]['title'], 'Spelling quiz')
        self.assertEqual(today, ctx()['today'])

    def test_exercise_lapse(self):
        self.assertIsNone(adaptive.exercise_lapse(ctx()))
        r = adaptive.exercise_lapse(ctx([ev('pushups', 20, T0 - 9 * DAY)]))
        self.assertEqual(r['metric'], dict(days_since=9.0))
        self.assertIsNone(adaptive.exercise_lapse(ctx([ev('pushups', 20, T0 - 9 * DAY), ev('run', 2, T0 - DAY)])))

    def test_ai_dependency_high(self):
        many = [ev('ai_dependency', -1, T0 - i * 3600) for i in range(4)] + [ev('ai_dependency', 1, T0 - 5 * 3600)]
        r = adaptive.ai_dependency_high(ctx(many))
        self.assertEqual(r['ops'][0], dict(op='set_flag', flag='teach_mode', value=True))
        self.assertIsNone(adaptive.ai_dependency_high(ctx(many[:4])), 'needs five requests')
        self.assertIsNone(adaptive.ai_dependency_high(ctx(many[:3] + [ev('ai_dependency', 1, T0)] * 2)))

    def test_abstain_relapse(self):
        soda = library.abstain_module('soda')
        mods = dict(MODS, **{soda['id']: soda})
        r = adaptive.abstain_relapse(ctx([ev('abstain-soda', 0, T0 - DAY)], modules=mods))
        self.assertEqual(r['ops'][0]['module'], 'abstain-soda')
        self.assertIsNone(adaptive.abstain_relapse(ctx([ev('abstain-soda', 1, T0 - DAY)], modules=mods)))

    def test_quest_difficulty(self):
        failed = [dict(status='failed', progress=0, target=20)] * 7
        crushed = [dict(status='done', progress=40, target=20)] * 7
        out = dict(adaptive.quest_difficulty(ctx(daily_history=dict(pushups=failed, squats=crushed, situps=failed[:6]))))
        self.assertEqual(out['quest_too_hard:pushups']['ops'], [dict(op='adjust_target', key='pushups', factor=0.85)])
        self.assertEqual(out['quest_too_easy:squats']['ops'], [dict(op='adjust_target', key='squats', factor=1.15)])
        self.assertNotIn('quest_too_hard:situps', out, 'needs a full week')

    def test_cooldown(self):
        c = ctx([ev('class_attendance', 0, T0 - DAY)] * 2)
        self.assertEqual([n for n, _ in adaptive.run(c, {})], ['skipping_classes'])
        self.assertEqual(adaptive.run(c, dict(skipping_classes=T0 - 6 * DAY)), [])
        self.assertEqual([n for n, _ in adaptive.run(c, dict(skipping_classes=T0 - 7 * DAY))], ['skipping_classes'])


class StoreAdaptiveTests(StoreCase):
    def test_delegating_turns_on_teach_mode_and_tells_the_agent(self):
        self.clock.set(at(2026, 10, 26, 9))
        self.onboard()
        me = actor('dev')
        for i in range(5):
            self.store.apply_ops(me, [{'op': 'ai.request', 'class': 'delegate'}], 'owner_agent')
        self.clock.set(at(2026, 10, 27, 9))
        self.store.tick('dev', self.clock())
        self.assertTrue(self.store.settings(me)['teach_mode'])
        self.assertIn('Teach mode ON', self.store.prompt_context(me))
        titles = [m['title'] for m in self.store.missions(me)['side']]
        self.assertIn('Try first: 3 tasks attempted for 20 min before asking AI', titles)
        with self.store._tx() as db:
            rows = db.execute("SELECT detector FROM adaptations WHERE user_id='dev'").fetchall()
        self.assertEqual(rows, [('ai_dependency_high',)])
        self.store.tick('dev', self.clock() + 3 * 3600)
        with self.store._tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM adaptations WHERE user_id='dev'").fetchone()[0], 1, 'once a day, then a 7-day cooldown')

    def test_a_failing_week_eases_the_quest(self):
        self.clock.set(at(2026, 10, 19, 9))
        self.onboard()
        for d in range(8):
            self.clock.set(at(2026, 10, 19 + d, 9))
            self.store.missions(actor('dev'))
        self.clock.set(at(2026, 10, 27, 9))
        self.store.tick('dev', self.clock())
        with self.store._tx() as db:
            subj = self.store._subject(db, 'dev')
        self.assertEqual(subj['overload']['pushups']['target'], 17)

    def test_only_the_last_week_of_quests_counts(self):
        self.clock.set(at(2026, 10, 1, 9))
        self.onboard()
        for d in range(9):
            self.clock.set(at(2026, 10, 1 + d, 9))
            self.store.missions(actor('dev'))
        self.store.set_module_status(actor('dev'), 'pushups', 'disabled')
        self.clock.set(at(2026, 10, 27, 9))
        self.store.tick('dev', self.clock())
        with self.store._tx() as db:
            subj = self.store._subject(db, 'dev')
            fired = db.execute("SELECT detector FROM adaptations WHERE user_id='dev'").fetchall()
        self.assertEqual(subj['overload']['pushups']['target'], 20, 'a failing week in early October says nothing about now')
        self.assertNotIn(('quest_too_hard:pushups',), fired)


if __name__ == '__main__':
    unittest.main()
