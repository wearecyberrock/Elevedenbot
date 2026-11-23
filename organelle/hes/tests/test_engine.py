"""Deterministic replay: feeds, caps, diminishing gains, decay, XP, assessments, abilities and streaks."""
from datetime import date
import unittest

from hes import engine, library
from hes.tests.helpers import DAY, JM, at

START = at(2026, 10, 27, 9)


def baseline(**stats):
    values = {k: 0.0 for k in engine.stats_index()}
    values.update({k.replace('__', '.'): v for k, v in stats.items()})
    return dict(stats=values, assessed=engine.default_assessed(), caps={}, start=START)


def event(module, quantity, when, eid=None, status='applied', kind=None, data=None):
    return dict(id=eid or '%s-%s-%s' % (module, quantity, when), kind=kind or module, module=module, quantity=quantity,
                at=when, status=status, data=data or {})


def mod(mid, kind='count', feeds=(), **extra):
    return dict(id=mid, name=mid, kind=kind, unit='reps', feeds=list(feeds), status='active', **extra)


SETTINGS = dict(timezone='America/Jamaica')


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.mods = library.builtin()
        self.abilities = library.abilities()

    def replay(self, base, events, until=None, mods=None):
        return engine.replay(base, mods or self.mods, self.abilities, events, SETTINGS, until=until)

    def test_pushups_feed_strength_and_endurance(self):
        r = self.replay(baseline(flesh__strength=10, flesh__endurance=8), [event('pushups', 50, START + 3600)])
        self.assertAlmostEqual(r['stats']['flesh.strength'], 10.3)
        self.assertAlmostEqual(r['stats']['flesh.endurance'], 8.05)
        self.assertEqual(r['xp_total'], 5)

    def test_replay_is_deterministic_and_order_free(self):
        evs = [event('pushups', 20, START + 3600), event('run', 3, START + 7200), event('pushups', 30, START + DAY)]
        a = self.replay(baseline(flesh__strength=10), evs, until=START + 2 * DAY)
        b = self.replay(baseline(flesh__strength=10), list(reversed(evs)), until=START + 2 * DAY)
        self.assertEqual(a, b)

    def test_undone_events_do_not_count(self):
        evs = [event('pushups', 50, START + 3600, status='undone'), event('pushups', 50, START + 7200, status='pending_confirm')]
        r = self.replay(baseline(flesh__strength=10), evs)
        self.assertEqual(r['stats']['flesh.strength'], 10.0)
        self.assertEqual(r['xp_total'], 0)

    def test_module_daily_cap_scales_all_feeds(self):
        r = self.replay(baseline(flesh__strength=10, flesh__endurance=10), [event('pushups', 200, START + 3600)])
        # raw strength 1.2 + endurance 0.2 = 1.4 > 0.6, scaled down together
        self.assertAlmostEqual(r['stats']['flesh.strength'] - 10, 1.2 * 0.6 / 1.4, places=2)
        self.assertAlmostEqual(r['stats']['flesh.endurance'] - 10, 0.2 * 0.6 / 1.4, places=2)

    def test_stat_moves_at_most_daily_cap(self):
        mods = {'a': mod('a', feeds=[dict(stat='flesh.strength', per=1, gain=0.3)]),
                'b': mod('b', feeds=[dict(stat='flesh.strength', per=1, gain=0.3)])}
        r = self.replay(baseline(flesh__strength=10), [event('a', 10, START + 60), event('b', 10, START + 120)], mods=mods)
        self.assertAlmostEqual(r['stats']['flesh.strength'], 10 + engine.DAILY_STAT_CAP)

    def test_gains_shrink_near_the_cap(self):
        r = self.replay(baseline(flesh__strength=90), [event('pushups', 50, START + 3600)])
        self.assertAlmostEqual(r['stats']['flesh.strength'], 90 + 0.3 * 10 / 60, places=3)
        r = self.replay(baseline(flesh__strength=99.99), [event('pushups', 50, START + 3600)] * 1)
        self.assertLessEqual(r['stats']['flesh.strength'], 100)

    def test_unassessed_stats_never_move_from_feeds(self):
        r = self.replay(baseline(), [event('combat_training', 120, START + 3600)])
        self.assertEqual(r['stats']['flesh.combat'], 0.0)
        self.assertNotIn('flesh.combat', r['assessed'])

    def test_flesh_decays_after_seven_idle_days_but_not_below_floor(self):
        evs = [event('pushups', 50, START + 3600)]
        r = self.replay(baseline(flesh__strength=10), evs, until=START + 7 * DAY)
        self.assertAlmostEqual(r['stats']['flesh.strength'], 10.3)
        r = self.replay(baseline(flesh__strength=10), evs, until=START + 10 * DAY)
        self.assertAlmostEqual(r['stats']['flesh.strength'], 10.3 - 3 * engine.DECAY)
        r = self.replay(baseline(flesh__strength=10), evs, until=START + 40 * DAY)
        self.assertAlmostEqual(r['stats']['flesh.strength'], 10.0, msg='decay stops at the onboarding floor')

    def test_module_xp_is_capped_per_day(self):
        evs = [event('pushups', 10, START + 60 * i, eid='p%d' % i) for i in range(10)]
        self.assertEqual(self.replay(baseline(), evs)['xp_total'], engine.MODULE_XP_DAY)

    def test_mission_events_give_xp_coins_ap_and_bounded_gains(self):
        m = event(None, 1, START + 60, kind='mission', data=dict(xp=120, coins=10, ap=1, gains={'spirit.integrity': 5}))
        r = self.replay(baseline(spirit__integrity=10), [m])
        self.assertEqual((r['level'], r['xp'], r['coins']), (2, 20, 10))
        self.assertEqual(r['ap'], engine.ap_for_level(2) + 1)
        self.assertAlmostEqual(r['stats']['spirit.integrity'], 10.6, msg='mission gains are clamped to 0.6')
        self.assertEqual(r['level_ups'], [('2026-10-27', 2)])

    def test_assess_unlocks_a_stat_clamped_to_twenty(self):
        r = self.replay(baseline(), [event(None, 30, START + 60, kind='assess', data=dict(stat='flesh.combat', value=30))])
        self.assertIn('flesh.combat', r['assessed'])
        self.assertEqual(r['stats']['flesh.combat'], 20.0)

    def test_ability_spends_ap_and_grants_a_passive(self):
        evs = [event(None, 1, START + 60, kind='mission', data=dict(xp=100)),
               event(None, 1, START + 120, kind='ability', data=dict(ability='early-riser'))]
        r = self.replay(baseline(), evs)
        self.assertEqual(r['unlocked'], ['early-riser'])
        self.assertEqual(r['ap'], 0)
        self.assertEqual(r['passive'], {'spirit.willpower': 3})

    def test_redeem_spends_coins(self):
        evs = [event(None, 1, START + 60, kind='mission', data=dict(coins=50)),
               event(None, 30, START + 120, kind='redeem', data=dict(cost=30))]
        self.assertEqual(self.replay(baseline(), evs)['coins'], 20)

    def test_relapse_costs_willpower(self):
        soda = library.abstain_module('soda')
        mods = dict(self.mods, **{soda['id']: soda})
        r = self.replay(baseline(spirit__willpower=10), [event(soda['id'], 0, START + 60)], mods=mods)
        self.assertLess(r['stats']['spirit.willpower'], 10)

    def test_history_has_one_row_per_day(self):
        r = self.replay(baseline(), [event('pushups', 20, START + 2 * DAY)], until=START + 3 * DAY)
        self.assertEqual([h['date'] for h in r['history']], ['2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30'])


class DayTests(unittest.TestCase):
    def test_hes_day_starts_at_four(self):
        self.assertEqual(engine.day_of(at(2026, 10, 28, 3, 59), JM), date(2026, 10, 27))
        self.assertEqual(engine.day_of(at(2026, 10, 28, 4, 0), JM), date(2026, 10, 28))

    def test_stamp_puts_small_hours_on_the_next_date(self):
        self.assertEqual(engine.stamp(date(2026, 10, 27), '01:00', JM), at(2026, 10, 28, 1))
        self.assertEqual(engine.stamp(date(2026, 10, 27), '23:00', JM), at(2026, 10, 27, 23))

    def test_bad_times_are_rejected(self):
        for bad in ('24:00', '7', '07:60', None, 730):
            with self.assertRaises(ValueError):
                engine.hhmm(bad)


class StreakTests(unittest.TestCase):
    def totals(self, days):
        return {date(2026, 10, d): v for d, v in days.items()}

    def test_runs_and_best(self):
        t = self.totals({20: (1, False), 21: (1, False), 22: (1, False), 24: (1, False), 25: (1, False)})
        self.assertEqual(engine.streak(t, date(2026, 10, 25)), (2, 3))

    def test_unlogged_today_keeps_yesterdays_run(self):
        t = self.totals({24: (1, False), 25: (1, False)})
        self.assertEqual(engine.streak(t, date(2026, 10, 26)), (2, 2))
        self.assertEqual(engine.streak(t, date(2026, 10, 27)), (0, 2))

    def test_relapse_breaks_an_abstain_streak(self):
        t = self.totals({24: (1, False), 25: (1, True), 26: (1, False)})
        self.assertEqual(engine.streak(t, date(2026, 10, 26), 'abstain_streak'), (1, 1))
        self.assertEqual(engine.streak(t, date(2026, 10, 26), 'count'), (3, 3))

    def test_relapse_logged_today_ends_the_run_now(self):
        t = self.totals({24: (1, False), 25: (1, False), 26: (0, True)})
        self.assertEqual(engine.streak(t, date(2026, 10, 26), 'abstain_streak'), (0, 2))
        t = self.totals({24: (1, False), 25: (1, False), 26: (1, True)})
        self.assertEqual(engine.streak(t, date(2026, 10, 26), 'abstain_streak'), (0, 2), 'clean then relapse the same day')

    def test_day_totals_sum_and_flag_relapses(self):
        evs = [event('x', 20, at(2026, 10, 27, 9)), event('x', 10, at(2026, 10, 27, 18), eid='b'),
               event('x', 0, at(2026, 10, 28, 9)), event('y', 5, at(2026, 10, 27, 9)),
               event('x', 99, at(2026, 10, 27, 10), eid='u', status='undone')]
        self.assertEqual(engine.day_totals(evs, 'x', JM), {date(2026, 10, 27): (30.0, False), date(2026, 10, 28): (0.0, True)})


if __name__ == '__main__':
    unittest.main()
