"""Opt-in negative HES scoring, with prospective and idempotent quest debits."""
import unittest
from hes import engine, library
from hes.tests.helpers import StoreCase, actor, at, DAY
from hes.tests.test_engine import baseline, event, START, SETTINGS


class NegativeEngineTests(unittest.TestCase):
    def test_negative_stats_xp_and_coins(self):
        e = event(None, 1, START, kind='mission', data=dict(xp=-20, coins=-10, gains={'spirit.willpower': -0.2}))
        r = engine.replay(baseline(), library.builtin(), [], [e], dict(SETTINGS, negative_scoring=True))
        self.assertEqual(r['xp'], -20)
        self.assertEqual(r['coins'], -10)
        self.assertLess(r['stats']['spirit.willpower'], 0)
        self.assertEqual(r['level'], 1)

    def test_relapse_loses_xp_instead_of_earning_it(self):
        m = library.abstain_module('soda')
        e = event(m['id'], 0, START)
        r = engine.replay(baseline(), {m['id']: m}, [], [e], dict(SETTINGS, negative_scoring=True))
        self.assertLess(r['xp_total'], 0)
        self.assertLess(r['stats']['spirit.willpower'], 0)


class NegativeStoreTests(StoreCase):
    def enable(self):
        self.clock.set(at(2026, 10, 27, 4, 30))
        self.onboard()
        self.store.save_settings(actor('dev'), {'negative_scoring': True})

    def failures(self):
        return [e for e in self.event_rows() if e['summary'].startswith('Quest failed:') and e['status'] == 'applied']

    def test_failure_deducts_once_and_repeated_days_keep_decreasing(self):
        self.enable()
        initial = self.store.profile(actor('dev'))
        self.clock.set(at(2026, 10, 28, 4, 1))
        first = self.store.profile(actor('dev'))
        self.assertLess(first['xp'], initial['xp'])
        self.assertLess(first['coins'], 0)
        count = len(self.failures())
        self.store.profile(actor('dev'))
        self.assertEqual(len(self.failures()), count)
        self.clock.advance(DAY)
        second = self.store.profile(actor('dev'))
        self.assertLess(second['coins'], first['coins'])
        self.assertLess(second['xp'], first['xp'])

    def test_corrected_wake_undoes_failure(self):
        self.enable()
        self.clock.set(at(2026, 10, 27, 8))
        self.store.missions(actor('dev'))
        self.assertEqual(len(self.failures()), 1)
        self.store.quick_log(actor('dev'), 'woke up at 7:00', 'whatsapp_self')
        self.assertEqual(len(self.failures()), 0)
        self.store.missions(actor('dev'))
        self.assertEqual(len(self.failures()), 0)

    def test_other_users_unchanged(self):
        self.enable()
        self.onboard('client')
        self.clock.advance(DAY)
        p = self.store.profile(actor('client'))
        self.assertEqual(p['coins'], 0)
        self.assertEqual(p['xp'], 0)

    def test_no_historical_failure_debits(self):
        self.onboard()
        self.clock.advance(DAY)
        self.store.save_settings(actor('dev'), {'negative_scoring': True})
        self.store.profile(actor('dev'))
        self.assertEqual(self.failures(), [])


if __name__ == '__main__':
    unittest.main()
