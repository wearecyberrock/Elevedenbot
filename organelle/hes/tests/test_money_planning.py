import unittest
from hes.tests.helpers import StoreCase,actor
from hes import money

class MoneyPlanningTests(StoreCase):
    def test_report_keeps_currencies_exact_and_pending_entries_out(self):
        self.onboard()
        for v in ('0.10','0.20'):
            self.store.money_add(actor('dev'),dict(amount=float(v),currency='USD',direction='out',category='food'))
        self.store.money_add(actor('dev'),dict(amount=100,currency='JMD',direction='in',category='salary'))
        report=self.store.money(actor('dev'))['report']
        self.assertEqual(report['currencies']['USD']['spent'],'0.30')
        self.assertEqual(report['currencies']['JMD']['income'],'100.00')
        self.assertEqual(report['currencies']['USD']['savings_rate'],None)

    def test_goal_plan_is_exact_scoped_persistent_and_deletable(self):
        self.onboard();self.onboard('client')
        goal=self.store.money_goal_add(actor('dev'),dict(title='Laptop',target='150000.00',saved='30000.00',currency='JMD',due='2027-03-31'))
        self.assertEqual(goal['monthly'],'20000.00')
        self.assertEqual(goal['payments'],6)
        self.assertEqual(self.open().money(actor('dev'))['goals'][0]['id'],goal['id'])
        self.assertEqual(self.store.money(actor('client'))['goals'],[])
        with self.assertRaises(LookupError):self.store.money_goal_delete(actor('client'),goal['id'])
        self.store.money_goal_delete(actor('dev'),goal['id'])
        self.assertEqual(self.store.money(actor('dev'))['goals'],[])

    def test_http_goal_routes_use_actor_and_survive_later_activity(self):
        import sys
        from pathlib import Path
        root = str(Path(__file__).resolve().parents[3])  # repo root, so `controlplane` imports
        if root not in sys.path: sys.path.insert(0, root)
        from controlplane.hes_api import HesRoutes
        self.onboard(); self.onboard('client')
        routes = HesRoutes(self.store)
        status, result = routes.response(actor('dev'), 'POST', 'money-goals', {}, dict(title='Laptop',target='100',saved='0',currency='JMD',due='2027-03-31'))
        self.assertEqual(status,201)
        self.store.quick_log(actor('dev'),'did 5 pushups','web')
        _, data = routes.response(actor('dev'),'GET','money',{},None)
        self.assertEqual(data['money']['goals'][0]['id'],result['goal']['id'])
        with self.assertRaises(LookupError): routes.response(actor('client'),'DELETE','money-goals/'+result['goal']['id'],{},None)
        self.assertEqual(routes.response(actor('dev'),'DELETE','money-goals/'+result['goal']['id'],{},None),(200,{'deleted':True}))

    def test_goals_reject_invalid_money_dates_and_unknown_fields(self):
        self.onboard()
        good=dict(title='Laptop',target='100.00',saved='0.00',currency='JMD',due='2027-03-31')
        for patch in [dict(target=True),dict(target='NaN'),dict(target='1.001'),dict(saved='101'),dict(currency='GBP'),dict(due='2020-01-01'),dict(owner='client')]:
            with self.subTest(patch=patch),self.assertRaises(ValueError):self.store.money_goal_add(actor('dev'),dict(good,**patch))

if __name__=='__main__':unittest.main()


from hes.tests.helpers import at as _at


class AccountantAdviserTests(StoreCase):
    def spend(self, amount, merchant, category, when):
        self.clock.set(when)
        self.store.money_add(actor('dev'), dict(amount=amount, currency='JMD', direction='out', category=category, merchant=merchant))

    def test_recurring_unusual_and_trend_findings(self):
        self.onboard()
        self.spend(1200, 'Netflix', 'subscriptions', _at(2026, 9, 3))
        self.spend(1200, 'Netflix', 'subscriptions', _at(2026, 10, 3))
        for day in (5, 8, 11, 14):
            self.spend(1000, 'KFC', 'food', _at(2026, 9, day))
        self.spend(1000, 'Juici', 'food', _at(2026, 10, 2))
        self.spend(5000, 'Island Grill', 'food', _at(2026, 10, 20))
        self.clock.set(_at(2026, 10, 27, 10))
        found = self.store.money(actor('dev'))['insights']
        texts = ' | '.join(f['text'] for f in found)
        self.assertIn('Recurring: Netflix about J$1,200 a month', texts)
        self.assertIn('Unusual: J$5,000 at Island Grill is 5x your usual Food', texts)
        self.assertIn('Food & eating out: J$6,000 this month vs J$4,000 last month (+50%)', texts)

    def test_goals_can_be_texted_and_the_adviser_gets_a_brief(self):
        self.onboard()
        out = self.store.apply_ops(actor('dev'), [{'op': 'money_goal', 'title': 'Laptop', 'target': 150000, 'saved': 30000, 'currency': 'JMD', 'due': '2027-03-31'}], 'agent_owner')
        self.assertEqual(out['rejected'], [])
        self.assertIn('Savings goal: Laptop, JMD 20000.00 a month until 2027-03-31', out['announcements'])
        self.spend(1500, 'KFC', 'food', _at(2026, 10, 27, 9))
        brief = self.store.money_advice_prompt(actor('dev'), 'Is a J$150,000 laptop smart, or is there a cheaper option?')
        self.assertIn('Act as my accountant and financial adviser', brief)
        self.assertIn('Goal "Laptop": JMD 150000.00, saved 30000.00, due 2027-03-31, needs 20000.00 a month.', brief)
        self.assertIn('My question: Is a J$150,000 laptop smart', brief)
        self.assertIn('cheaper options with real prices', brief)
        self.assertNotIn('KFC', brief, 'the brief carries totals, not individual purchases')
        with self.assertRaises(ValueError):
            self.store.money_advice_prompt(actor('dev'), 'x' * 501)
        for i in range(7):
            self.store.money_advice_save('dev', 'q%d' % i, 'Advice %d' % i)
        advice = self.store.money(actor('dev'))['advice']
        self.assertEqual([a['reply'] for a in advice], ['Advice 6', 'Advice 5', 'Advice 4', 'Advice 3', 'Advice 2'])
        self.store.money_advice_save('stranger', 'q', 'never stored')

    def test_monday_money_report_goes_out_once(self):
        self.onboard()
        self.spend(2000, 'Hi-Lo', 'groceries', _at(2026, 10, 27, 12))
        self.spend(800, 'KFC', 'food', _at(2026, 10, 29, 12))
        with self.store._tx() as db:
            subj = self.store._onboarded(db, 'dev')
            self.assertEqual(self.store._money_week_ping(db, 'dev', subj, _at(2026, 11, 2, 7)), [], 'not before 08:00')
            [(kind, key, text)] = self.store._money_week_ping(db, 'dev', subj, _at(2026, 11, 2, 9))
        self.assertEqual((kind, key), ('money_week', 'money-week:2026-11-02'))
        self.assertEqual(text, 'Money last week: spent J$2,800, most on Groceries (J$2,000). Ask the adviser on the HES Money page for advice.')
