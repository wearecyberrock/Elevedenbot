"""HES Calendar and Sheet: everything in a date range with its time and honest status."""
import unittest

from hes.tests.helpers import HOUR, StoreCase, actor, at


class CalendarTests(StoreCase):
    def items(self, **kw):
        return self.store.calendar(actor('dev'), **kw)['items']

    def by_kind(self, kind, **kw):
        return [i for i in self.items(**kw) if i['kind'] == kind]

    def test_logs_quests_classes_money_and_reminders_land_at_their_time(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        self.store.quick_log(actor('dev'), 'spent 1500 on lunch at KFC', 'web')
        self.store.apply_ops(actor('dev'), [{'op': 'checkin', 'text': 'Stretch break', 'at': '16:00'}], 'web')
        cal = self.store.calendar(actor('dev'))
        self.assertEqual((cal['start'], cal['days'], cal['timezone']), ('2026-10-27', 7, 'America/Jamaica'))
        kinds = {i['kind'] for i in cal['items']}
        self.assertTrue({'log', 'quest', 'class', 'money', 'reminder'} <= kinds, kinds)
        log = [i for i in cal['items'] if i['kind'] == 'log' and i['module'] == 'pushups'][0]
        self.assertEqual((log['start'], log['status'], log['passive'], log['xp']), (self.clock(), 'done', False, 5))
        quest = [i for i in cal['items'] if i['kind'] == 'quest' and i['title'] == 'Do 20 push-ups'][0]
        self.assertEqual((quest['status'], quest['xp']), ('done', 20))
        money = self.by_kind('money')[0]
        self.assertEqual((money['title'], money['passive']), ('Spent J$1,500 · Food & eating out · KFC', False))
        lecture = [i for i in cal['items'] if i['kind'] == 'class' and i['start'] == at(2026, 10, 27, 13)][0]
        self.assertEqual((lecture['title'], lecture['end'], lecture['status']), ('COMP2140', at(2026, 10, 27, 15), 'planned'))
        self.assertEqual(self.by_kind('reminder')[0]['start'], at(2026, 10, 27, 16))
        self.assertEqual(cal['items'], sorted(cal['items'], key=lambda i: (i['start'], i['kind'], i['id'])))

    def test_guesses_are_marked_and_pay_no_xp(self):
        self.onboard()
        with self.store._tx() as db:
            subj = self.store._onboarded(db, 'dev')
            self.store._log(db, 'dev', subj, 'wake', 1, None, at(2026, 10, 27, 5, 20), 'sensor', now=self.clock())
            self.store._put_subject(db, 'dev', subj)
        wake = [i for i in self.by_kind('log') if i['module'] == 'wake'][0]
        self.assertEqual((wake['passive'], wake['xp'], wake['source']), (True, 0, 'sensor'))

    def test_tapping_a_past_slot_logs_at_that_time(self):
        self.onboard()
        slot = at(2026, 10, 27, 7)
        out = self.store.quick_log(actor('dev'), 'did 15 pushups', 'web', at=slot)
        self.assertEqual(out['applied'][0]['at'], slot)
        self.assertIn(slot, [i['start'] for i in self.by_kind('log')])
        for bad in (self.clock() + 2 * HOUR, self.clock() - 40 * 86400, True, float('nan')):
            with self.assertRaises(ValueError):
                self.store.quick_log(actor('dev'), 'did 5 pushups', 'web', at=bad)

    def test_a_future_slot_becomes_a_plan(self):
        self.onboard()
        self.store.apply_ops(actor('dev'), [{'op': 'plan', 'title': 'Gym', 'date': '2026-10-29', 'start': '18:00', 'end': '19:00'}], 'web')
        plan = self.by_kind('plan')[0]
        self.assertEqual((plan['title'], plan['start'], plan['end'], plan['status']), ('Gym', at(2026, 10, 29, 18), at(2026, 10, 29, 19), 'open'))

    def test_ranges_and_failed_quests(self):
        self.onboard()
        self.clock.set(at(2026, 10, 29, 12))
        past = self.store.calendar(actor('dev'), start='2026-10-27', days=1)
        failed = [i for i in past['items'] if i['kind'] == 'quest' and i['status'] == 'failed']
        self.assertTrue(failed, 'yesterday\'s missed dailies show as failed')
        self.assertTrue(all(at(2026, 10, 27, 0) <= i['start'] < at(2026, 10, 28, 0) for i in past['items']))
        for kw in (dict(days=0), dict(days=43), dict(days='7'), dict(start='27/10/2026'), dict(start='9999-12-31', days=1),
                   dict(start='9999-12-30', days=7)):
            with self.assertRaises(ValueError):
                self.store.calendar(actor('dev'), **kw)


if __name__ == '__main__':
    unittest.main()
