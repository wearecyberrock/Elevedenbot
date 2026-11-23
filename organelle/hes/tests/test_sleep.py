"""Sleep inference from own-message gaps, coverage holes, and sensor versus logged sleep in the store."""
from datetime import date
import unittest

from hes.sensors import sleep
from hes.sensors.wa_activity import bucket
from hes.tests.helpers import DAY, HOUR, JM, StoreCase, actor, at

NIGHT = [at(2026, 10, 26, 21), at(2026, 10, 26, 22, 15), at(2026, 10, 26, 23), at(2026, 10, 27, 6, 45), at(2026, 10, 27, 7, 30)]
WAKE_DATE = date(2026, 10, 27)


class InferTests(unittest.TestCase):
    def test_longest_overnight_gap(self):
        r = sleep.infer(NIGHT, WAKE_DATE, JM, now=at(2026, 10, 27, 16))
        self.assertEqual((r['bed'], r['wake']), (at(2026, 10, 26, 23, 10), at(2026, 10, 27, 6, 30)))
        self.assertEqual((r['hours'], r['confidence'], r['status'], r['provisional']), (7.33, 0.9, 'applied', False))

    def test_provisional_before_three_pm(self):
        self.assertTrue(sleep.infer(NIGHT, WAKE_DATE, JM, now=at(2026, 10, 27, 9))['provisional'])

    def test_quiet_evening_lowers_confidence(self):
        r = sleep.infer(NIGHT[2:], WAKE_DATE, JM, now=at(2026, 10, 27, 16))
        self.assertEqual(r['confidence'], 0.75)

    def test_link_outage_does_not_look_like_sleep(self):
        coverage = {bucket(t) for t in range(int(at(2026, 10, 26, 18)), int(at(2026, 10, 27, 1)), 600)}
        r = sleep.infer(NIGHT, WAKE_DATE, JM, coverage=coverage, now=at(2026, 10, 27, 16))
        self.assertGreater(r['coverage_hole'], 0.25)
        self.assertEqual((r['confidence'], r['status']), (0.5, 'pending_confirm'))
        full = {bucket(t) for t in range(int(at(2026, 10, 26, 18)), int(at(2026, 10, 27, 9)), 600)}
        self.assertEqual(sleep.infer(NIGHT, WAKE_DATE, JM, coverage=full, now=at(2026, 10, 27, 16))['confidence'], 0.9)

    def test_no_gap_means_nothing_to_say(self):
        self.assertIsNone(sleep.infer([at(2026, 10, 27, 9)], WAKE_DATE, JM, now=at(2026, 10, 27, 16)))
        self.assertIsNone(sleep.infer([], WAKE_DATE, JM))

    def test_all_nighter(self):
        times = [at(2026, 10, 26, 22) + i * 1800 for i in range(18)]
        r = sleep.infer(times, WAKE_DATE, JM, now=at(2026, 10, 27, 9))
        self.assertTrue(r['all_nighter'])
        self.assertEqual(r['status'], 'pending_confirm')

    def test_daytime_gaps_are_not_sleep(self):
        times = [at(2026, 10, 27, 9), at(2026, 10, 27, 14, 30)]
        self.assertIsNone(sleep.infer(times, WAKE_DATE, JM, now=at(2026, 10, 27, 16)))


class StoreSleepTests(StoreCase):
    def message(self, when, text=None, ref=None):
        self.store.observe('dev', dict(kind='own_message', at=when, ref=ref or 'm%d' % when, text=text))

    def setUp(self):
        super().setUp()
        self.clock.set(at(2026, 10, 25, 12))
        self.onboard()
        for t in NIGHT:
            self.message(t)

    def sleep_events(self):
        return sorted((e['source'], e['quantity'], e['status']) for e in self.event_rows() if e['module'] == 'sleep')

    def test_sensor_logs_last_night_after_three_pm(self):
        self.clock.set(at(2026, 10, 27, 15, 5))
        self.store.tick('dev', self.clock())
        self.assertEqual(self.sleep_events(), [('sensor', 7.33, 'applied')])
        self.store.tick('dev', self.clock() + HOUR)
        self.assertEqual(len(self.sleep_events()), 1, 'one inferred night per date')

    def test_an_explicit_log_supersedes_the_inferred_night(self):
        self.clock.set(at(2026, 10, 27, 15, 5))
        self.store.tick('dev', self.clock())
        self.store.command(actor('dev'), 'hes sleep 11:30pm-6:15am')
        self.assertEqual(self.sleep_events(), [('sensor', 7.33, 'superseded'), ('whatsapp_self', 6.75, 'applied')])

    def test_the_sensor_stays_out_when_the_night_is_already_logged(self):
        self.clock.set(at(2026, 10, 27, 8))
        self.store.quick_log(actor('dev'), 'slept 11pm-6am', 'whatsapp_self')
        self.clock.set(at(2026, 10, 27, 15, 5))
        self.store.tick('dev', self.clock())
        self.assertEqual(self.sleep_events(), [('whatsapp_self', 7.0, 'applied')])

    def test_a_second_explicit_log_for_the_same_night_replaces_the_first(self):
        self.clock.set(at(2026, 10, 27, 8))
        self.store.quick_log(actor('dev'), 'slept 11pm-6am', 'whatsapp_self')
        self.store.command(actor('dev'), 'hes sleep 11:40pm-6:30am')
        self.assertEqual(self.sleep_events(), [('whatsapp_self', 6.83, 'applied'), ('whatsapp_self', 7.0, 'superseded')])

    def test_a_nap_does_not_replace_the_night(self):
        self.clock.set(at(2026, 10, 27, 8))
        self.store.quick_log(actor('dev'), 'slept 11pm-6am', 'whatsapp_self')
        self.clock.set(at(2026, 10, 27, 16))
        self.store.quick_log(actor('dev'), 'slept 1 hour', 'whatsapp_self')
        self.assertEqual([s for _, _, s in self.sleep_events()], ['applied', 'applied'])

    def test_wake_sensor_and_logged_wake_count_once(self):
        self.clock.set(at(2026, 10, 27, 7, 35))
        self.store.tick('dev', self.clock())
        wakes = [e for e in self.event_rows() if e['module'] == 'wake']
        self.assertEqual([(e['source'], e['at'], e['status']) for e in wakes], [('sensor', at(2026, 10, 27, 6, 30), 'applied')])
        self.assertEqual({m['key']: m['status'] for m in self.store.missions(actor('dev'))['daily']}['wake'], 'confirm',
                         'an inferred wake only asks "Did you?"; it pays nothing until the person says so')
        self.store.quick_log(actor('dev'), 'woke up at 6:20', 'whatsapp_self')
        wakes = sorted((e['source'], e['status']) for e in self.event_rows() if e['module'] == 'wake')
        self.assertEqual(wakes, [('sensor', 'superseded'), ('whatsapp_self', 'applied')])
        self.assertEqual({m['key']: m['status'] for m in self.store.missions(actor('dev'))['daily']}['wake'], 'done')

    def test_link_outage_needs_confirmation(self):
        for t in range(int(at(2026, 10, 26, 18)), int(at(2026, 10, 26, 23)), 600):
            self.store.observe('dev', dict(kind='coverage', at=t))
        self.clock.set(at(2026, 10, 27, 15, 5))
        self.store.tick('dev', self.clock())
        self.assertEqual([s for _, _, s in self.sleep_events()], ['pending_confirm'])


if __name__ == '__main__':
    unittest.main()
