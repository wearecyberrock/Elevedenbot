"""Quests: daily set, progressive overload to 100, the wake check, confirmations, penalty zone and rewards."""
from datetime import date
import unittest

from hes import library, missions as M, onboarding
from hes.schema import check_event
from hes.tests.helpers import DAY, HOUR, JM, StoreCase, T0, actor, answers, at


class OverloadTests(unittest.TestCase):
    def test_pushups_ramp_from_twenty_to_one_hundred(self):
        state = dict(target=20, max=100, step=1)
        seen = [20]
        for week in range(60):
            new = M.overload_step(state, 7, 'Hunter', 'pushups')
            if new is None:
                break
            self.assertGreater(new, state['target'])
            self.assertLessEqual(new - state['target'], max(1, state['target'] * 0.1) + 0.5, 'grows 5-10% a week')
            state['target'] = new
            seen.append(new)
        self.assertEqual(seen[-1], 100)
        self.assertEqual(seen[:4], [20, 22, 24, 26])
        self.assertIsNone(M.overload_step(state, 7, 'Hunter', 'pushups'), 'stops at the Hunter target')

    def test_overload_needs_five_of_seven_days(self):
        state = dict(target=20, max=100, step=1)
        self.assertIsNone(M.overload_step(state, 4, 'Hunter', 'pushups'))
        self.assertEqual(M.overload_step(state, 5, 'Hunter', 'pushups'), 22)
        self.assertEqual(M.overload_step(state, 5, 'Casual', 'pushups'), 21)
        self.assertEqual(M.overload_step(state, 5, 'Monarch', 'pushups'), 22)

    def test_overload_respects_step_and_cap(self):
        self.assertEqual(M.overload_step(dict(target=9.5, max=10, step=0.5), 7, 'Monarch', 'run'), 10)
        self.assertEqual(M.overload_step(dict(target=2, max=10, step=0.5), 7, 'Hunter', 'run'), 2.5)


class DailyTests(unittest.TestCase):
    def setUp(self):
        self.onb = onboarding.onboard(answers())
        self.day = date(2026, 10, 27)

    def test_daily_set_has_wake_then_pushups(self):
        ds = M.daily(self.day, self.onb['settings'], self.onb['modules'], self.onb['overload'], JM)
        by_key = {d['key']: d for d in ds}
        self.assertEqual(ds[0]['key'], 'wake')
        # Tuesday: the first class is 13:00, so the wake target is the usual 05:30 + 2 h.
        self.assertEqual(by_key['wake']['title'], 'Wake up by 7:30am')
        self.assertEqual(by_key['pushups']['title'], 'Do 20 push-ups')
        self.assertEqual(by_key['pushups']['desc'], '→ 100 (Hunter)')
        self.assertEqual(by_key['pushups']['reward'], dict(xp=20, coins=10))
        self.assertEqual(by_key['pushups']['window'], [at(2026, 10, 27, 4), at(2026, 10, 28, 4)])

    def test_streak_bonus_on_coins(self):
        ds = M.daily(self.day, self.onb['settings'], self.onb['modules'], self.onb['overload'], JM, streak_days=7)
        self.assertEqual(ds[0]['reward'], dict(xp=20, coins=15))

    def test_wake_counts_only_by_the_target(self):
        mission = M.daily(self.day, self.onb['settings'], self.onb['modules'], self.onb['overload'], JM)[0]
        early = dict(module='wake', quantity=1, at=at(2026, 10, 27, 7, 10), status='applied')
        late = dict(early, at=at(2026, 10, 27, 8, 30))
        self.assertEqual(M.progress(mission, [early], JM), 1)
        self.assertEqual(M.progress(mission, [late], JM), 0)
        self.assertEqual(M.progress(mission, [dict(early, status='undone')], JM), 0)

    def test_implausible_values_need_confirmation(self):
        push = library.builtin()['pushups']
        self.assertEqual(check_event(push, 40, None, T0, T0), (40.0, 'applied'))
        self.assertEqual(check_event(push, 151, None, T0, T0), (151.0, 'pending_confirm'))
        self.assertEqual(check_event(push, 40, None, T0, T0, confidence=0.5), (40.0, 'pending_confirm'))
        for bad in (1001, -1, float('nan'), True):
            with self.assertRaises(ValueError):
                check_event(push, bad, None, T0, T0)
        with self.assertRaises(ValueError):
            check_event(push, 20, None, T0 - 8 * DAY, T0)

    def test_unit_conversion(self):
        run = library.builtin()['run']
        self.assertEqual(check_event(run, 2, 'mi', T0, T0), (3.2, 'applied'))
        with self.assertRaises(ValueError):
            check_event(run, 2, 'reps', T0, T0)


class StoreMissionTests(StoreCase):
    def daily(self, uid='dev'):
        return {m['key']: m for m in self.store.missions(actor(uid))['daily']}

    def test_logging_completes_the_daily_and_pays_out(self):
        self.onboard()
        out = self.store.quick_log(actor('dev'), 'did 20 pushups', 'whatsapp_self')
        self.assertTrue(out['parsed'])
        self.assertIn('Logged: 20 Push-ups', out['ack'])
        self.assertIn('Quest complete: Do 20 push-ups (+20 XP, +10 coins)', out['ack'])
        self.assertEqual(self.daily()['pushups']['status'], 'done')
        p = self.store.profile(actor('dev'))
        self.assertEqual(p['coins'], 10)
        self.assertEqual(p['today']['done'], 1)

    def test_undo_reopens_an_auto_completed_quest(self):
        self.onboard()
        out = self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        self.store.undo_event(actor('dev'), out['applied'][0]['id'])
        self.assertEqual(self.daily()['pushups']['status'], 'open')
        self.assertEqual(self.store.profile(actor('dev'))['coins'], 0)

    def test_big_numbers_wait_for_confirmation(self):
        self.onboard()
        out = self.store.quick_log(actor('dev'), 'did 200 pushups', 'whatsapp_self')
        self.assertIn('Needs confirming', out['ack'])
        self.assertEqual(self.daily()['pushups']['status'], 'open')
        reply = self.store.command(actor('dev'), 'hes confirm')
        self.assertTrue(reply.startswith('[HES] Confirmed: 200 Push-ups'))
        self.assertEqual(self.daily()['pushups']['status'], 'done')

    def test_wake_check_in_by_target_completes_wake(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 7, 0))
        self.store.quick_log(actor('dev'), 'woke up at 6:45', 'whatsapp_self')
        self.assertEqual(self.daily()['wake']['status'], 'done')

    def test_late_wake_check_in_does_not_count(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'woke up at 9', 'whatsapp_self')
        self.assertEqual(self.daily()['wake']['status'], 'failed')
        self.clock.set(at(2026, 10, 28, 5))
        self.store.missions(actor('dev'))
        self.assertEqual(self.mission('dev', 'd-2026-10-27-wake')['status'], 'failed')

    def test_wake_closes_at_its_own_exact_deadline(self):
        self.clock.set(at(2026, 10, 27, 4, 30))
        self.onboard()
        due = self.daily()['wake']['due']
        self.clock.set(due - 1)
        self.assertEqual(self.daily()['wake']['status'], 'open')
        self.clock.set(due)
        self.assertEqual(self.daily()['wake']['status'], 'failed')
        self.assertEqual(self.daily()['pushups']['status'], 'open')
        with self.assertRaises(Exception):
            self.store.complete_mission(actor('dev'), 'd-2026-10-27-wake')
        self.assertEqual(self.daily()['wake']['status'], 'failed')

    def test_deadline_rejects_manual_completion_without_a_prior_read(self):
        self.clock.set(at(2026, 10, 27, 4, 30))
        self.onboard()
        due = self.daily()['wake']['due']
        self.clock.set(due + 1)
        from hes.store import ConflictError
        with self.assertRaises(ConflictError):
            self.store.complete_mission(actor('dev'), 'd-2026-10-27-wake')
        self.assertEqual(self.daily()['wake']['status'], 'failed')

    def test_late_report_of_ontime_wake_corrects_failure_only_once(self):
        self.clock.set(at(2026, 10, 27, 4, 30))
        self.onboard()
        due = self.daily()['wake']['due']
        self.clock.set(due + 120)
        self.assertEqual(self.daily()['wake']['status'], 'failed')
        self.store.quick_log(actor('dev'), 'woke up at 7:00', 'whatsapp_self')
        self.assertEqual(self.daily()['wake']['status'], 'done')
        self.daily()
        rewards = [e for e in self.event_rows() if e.get('kind') == 'mission' and (e.get('data') or {}).get('mission') == 'd-2026-10-27-wake']
        self.assertEqual(len(rewards), 1)
        self.assertFalse([m for m in self.daily().values() if m['type'] == 'penalty'])

    def test_wake_one_second_past_deadline_cannot_correct_failure(self):
        self.clock.set(at(2026, 10, 27, 4, 30))
        self.onboard()
        due = self.daily()['wake']['due']
        self.clock.set(due + 120)
        self.assertEqual(self.daily()['wake']['status'], 'failed')
        self.store.apply_ops(actor('dev'), [dict(op='log_event', module='wake', quantity=1, at=due + 1)], 'owner_agent')
        self.assertEqual(self.daily()['wake']['status'], 'failed')

    def test_unfinished_dailies_fail_at_four_and_penalty_zone_doubles(self):
        self.onboard(penalty_zone=True)
        self.daily()
        self.clock.set(at(2026, 10, 28, 6))
        groups = self.store.missions(actor('dev'))
        self.assertEqual(self.mission('dev', 'd-2026-10-27-pushups')['status'], 'failed')
        penalty = [m for m in groups['daily'] if m['type'] == 'penalty']
        # Every countable daily doubles; yes/no dailies (devotion) cannot be doubled and get no penalty.
        self.assertEqual([(m['key'], m['target']) for m in penalty], [('pushups', 40), ('situps', 40), ('squats', 40)])
        self.assertTrue(penalty[0]['title'].startswith('Penalty Zone: Do 40 push-ups'))
        self.store.quick_log(actor('dev'), 'did 40 pushups', 'web')
        self.assertEqual(self.mission('dev', 'x-2026-10-28-pushups')['status'], 'done')

    def test_no_penalty_without_opt_in(self):
        self.onboard()
        self.daily()
        self.clock.set(at(2026, 10, 28, 6))
        self.assertFalse([m for m in self.store.missions(actor('dev'))['daily'] if m['type'] == 'penalty'])

    def test_a_good_week_upgrades_the_pushup_quest(self):
        self.onboard()
        for d in range(5):  # Tuesday to Saturday
            self.clock.set(T0 + d * DAY)
            self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        self.clock.set(at(2026, 11, 2, 9))  # the next Monday
        groups = self.store.missions(actor('dev'))
        push = [m for m in groups['daily'] if m['key'] == 'pushups'][0]
        self.assertEqual(push['title'], 'Do 22 push-ups')
        self.assertIn('Quest upgraded: pushups 20 → 22', self._feed())

    def _feed(self):
        with self.store._tx() as db:
            return [f['text'] for f in self.store._subject(db, 'dev')['feed']]

    def test_weekly_side_hidden_and_goal_groups(self):
        self.onboard()
        g = self.store.missions(actor('dev'))
        self.assertEqual({m['key'] for m in g['weekly']}, {'workouts', 'sleep', 'attendance', 'study'})
        attendance = [m for m in g['weekly'] if m['key'] == 'attendance'][0]
        self.assertEqual(attendance['target'], 6)
        self.assertGreaterEqual(len(g['side']), 2)
        self.assertTrue(all(m['title'] == '???' and m['key'] is None for m in g['hidden']))
        self.assertEqual({m['title'] for m in g['goals']}, {'Become an all-round human', 'Make reading a habit (21 days)'})
        titles = [m['title'] for m in g['side']]
        self.assertIn('Assessment: Combat', titles)

    def test_hidden_quest_reveals_when_cleared(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'did 100 pushups', 'web')
        hidden = {m['id']: m for m in self.store.missions(actor('dev'))['hidden']}
        self.assertEqual(hidden['h-2026-10-26-centurion']['title'], '100 push-ups in a single day')
        self.assertEqual(hidden['h-2026-10-26-centurion']['status'], 'done')

    def test_manual_check_off_logs_the_rest(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'did 5 pushups', 'web')
        done = self.store.complete_mission(actor('dev'), 'd-2026-10-27-pushups')
        self.assertEqual(done['status'], 'done')
        rows = [e for e in self.event_rows() if e['module'] == 'pushups']
        self.assertEqual(sorted(e['quantity'] for e in rows), [5.0, 15.0])

    def test_weekly_quests_cannot_be_checked_off_by_hand(self):
        self.onboard()
        g = self.store.missions(actor('dev'))
        with self.assertRaises(ValueError):
            self.store.complete_mission(actor('dev'), g['weekly'][0]['id'])
        with self.assertRaises(LookupError):
            self.store.complete_mission(actor('dev'), 'nope')

    def test_goal_completion_pays_the_goal_reward(self):
        self.onboard()
        goal = self.store.missions(actor('dev'))['goals'][0]
        self.store.complete_mission(actor('dev'), goal['id'])
        p = self.store.profile(actor('dev'))
        self.assertEqual((p['level'], p['xp'], p['coins']), (2, 50, 50))

    def test_combat_assessment_unlocks_the_stat(self):
        self.onboard()
        me = actor('dev')
        self.store.apply_ops(me, [dict(op='log_event', module='combat_training', quantity=6, unit='min', option='shadowbox'),
                                  dict(op='log_event', module='pushups', quantity=30),
                                  dict(op='log_event', module='plank', quantity=90, unit='s'),
                                  dict(op='quiz_result', topic='self-defence', score=80)], 'web')
        p = self.store.profile(me)
        flesh = {s['id']: s for b in p['branches'] for s in b['stats']}
        self.assertTrue(flesh['flesh.combat']['assessed'])
        # 30/6 + 90/40 + 2 = 9.25 from the tests, plus that day's training once the stat is unlocked
        self.assertGreaterEqual(flesh['flesh.combat']['value'], 9.2)
        self.assertLess(flesh['flesh.combat']['value'], 10)
        self.assertTrue(flesh['skills.combat_technique']['assessed'])
        self.assertIn('Stat unlocked: Combat', self._feed())

    def test_redeem_uses_the_shop(self):
        self.onboard()
        with self.assertRaises(ValueError):
            self.store.redeem(actor('dev'), 'gaming')
        goal = self.store.missions(actor('dev'))['goals'][0]
        self.store.complete_mission(actor('dev'), goal['id'])
        out = self.store.redeem(actor('dev'), 'gaming')
        self.assertEqual(out, dict(item='gaming', cost=50, coins=0))
        with self.assertRaises(LookupError):
            self.store.redeem(actor('dev'), 'yacht')

    def test_quests_text(self):
        self.onboard()
        text = self.store.command(actor('dev'), 'hes quests')
        self.assertTrue(text.startswith('[HES] Quests\nDaily: Preparation to Become Strong'))
        self.assertIn('· Do 20 push-ups 0/20 → 100 (Hunter)', text)


if __name__ == '__main__':
    unittest.main()
