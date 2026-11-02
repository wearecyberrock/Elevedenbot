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
