import unittest
from hes.tests.helpers import StoreCase,actor,at

class CalendarXPTests(StoreCase):
    def test_calendar_matches_engine_daily_cap_instead_of_paying_every_log(self):
        self.onboard()
        for _ in range(7):
            self.store.quick_log(actor('dev'),'did 5 pushups','web')
        logs=[x for x in self.store.calendar(actor('dev'))['items'] if x['kind']=='log' and x.get('module')=='pushups']
        self.assertEqual(len(logs),7)
        self.assertEqual(sum(x['xp'] for x in logs),25)

    def test_midnight_range_keeps_the_hes_four_am_cap_from_the_previous_evening(self):
        self.onboard()
        self.clock.set(at(2026,10,27,23))
        for _ in range(5):
            self.store.quick_log(actor('dev'),'did 5 pushups','web')
        self.clock.set(at(2026,10,28,1))
        self.store.quick_log(actor('dev'),'did 5 pushups','web')
        logs=[x for x in self.store.calendar(actor('dev'),start='2026-10-28',days=1)['items'] if x['kind']=='log' and x.get('module')=='pushups']
        self.assertEqual(len(logs),1)
        self.assertEqual(logs[0]['xp'],0)

if __name__=='__main__':unittest.main()
