"""Money (phase 2): the quick parser, the ledger, budgets, money quests and the Wealth assessment."""
import unittest

from hes import money as MO
from hes.tests.helpers import DAY, HOUR, JM, T0, StoreCase, actor, at

A = actor('dev')


class ParseTest(unittest.TestCase):
    def parse(self, text, now=T0):
        return MO.parse(text, now, JM)

    def test_spending(self):
        e = self.parse('spent 1500 on lunch at KFC')
        self.assertEqual((e['direction'], e['amount'], e['currency'], e['category'], e['merchant']),
                         ('out', 1500, 'JMD', 'food', 'KFC'))
        self.assertEqual(e['items'], [dict(name='lunch', amount=None)])

    def test_income(self):
        e = self.parse('got paid 60000')
        self.assertEqual((e['direction'], e['amount'], e['category']), ('in', 60000, 'salary'))

    def test_paid_amount_then_thing(self):
        e = self.parse('paid 2,500 jps bill yesterday')
        self.assertEqual((e['amount'], e['category']), (2500, 'bills'))
        self.assertEqual(e['at'], T0 - DAY)

    def test_k_and_usd(self):
        self.assertEqual(self.parse('bought groceries at hi-lo 8k')['amount'], 8000)
        self.assertEqual(self.parse('bought groceries at hi-lo 8k')['merchant'], 'Hi-Lo')
        self.assertEqual(self.parse('paid US$12 for netflix')['currency'], 'USD')

    def test_time_and_questions_are_not_money(self):
        for text in ('spent 2 hours on homework', 'paid 3 hours of attention', 'did 20 pushups', 'how much did i spend on food?'):
            self.assertIsNone(self.parse(text), text)


class LedgerTest(StoreCase):
    def setUp(self):
        super().setUp()
        self.onboard()

    def log(self, text):
        return self.store.quick_log(A, text, 'whatsapp_self')

    def test_quick_log_records_and_acks(self):
        r = self.log('spent 1500 on lunch at KFC')
        self.assertTrue(r['parsed'])
        self.assertIn('Spent J$1,500', r['ack'])
        self.assertEqual(self.store.money(A)['summary']['spent'], 1500)

    def test_budget_command_and_ack(self):
        self.assertIn('Budget set', self.store.command(A, 'hes budget food 3000'))
        self.log('spent 3500 on dinner')
        r = self.log('spent 100 on patty')
        self.assertIn('J$3,600 of J$3,000', r['ack'])
        self.assertIn('over budget: food 120%', self.store.prompt_context(A))
        self.assertIn('Food & eating out J$3,000', self.store.command(A, 'hes budget'))

    def test_money_command(self):
        self.log('got paid 60000')
        self.log('spent 1500 on lunch')
        text = self.store.command(A, 'hes money')
        self.assertIn('Spent J$1,500 · Income J$60,000', text)
        self.assertIn('Nothing logged yet', self.store.command(A, 'hes money last'))

    def test_agent_op_and_validation(self):
        r = self.store.apply_ops(A, [dict(op='money', direction='out', amount=900, category='transport', merchant='Knutsford', at='09:00'),
                                     dict(op='money', direction='out', category='food'),
                                     dict(op='money', amount=5, via='fax')], 'agent')
        self.assertEqual(len(r['applied']), 1)
        self.assertEqual(len(r['rejected']), 2)
        self.assertEqual(r['applied'][0]['entry']['at'], at(2026, 10, 27, 9))

    def test_imported_refs_are_never_imported_twice(self):
        op = dict(op='money', direction='out', amount=4200, merchant='Amazon', via='gmail', ref='msg-1', confidence=0.97)
        first = self.store.apply_ops(A, [op], 'agent')['applied'][0]['entry']
        self.assertTrue(self.store.apply_ops(A, [op], 'agent')['applied'][0]['duplicate'])
        self.store.money_delete(A, first['id'])
        self.assertTrue(self.store.apply_ops(A, [op], 'agent')['applied'][0]['duplicate'])

    def test_unsure_imports_wait_for_confirmation(self):
        op = dict(op='money', direction='out', amount=4200, merchant='Amazon', via='gmail', ref='msg-2', confidence=0.8)
        e = self.store.apply_ops(A, [op], 'agent')['applied'][0]['entry']
        self.assertEqual(e['status'], 'pending_confirm')
        self.assertEqual(self.store.money(A)['summary']['pending'], 1)
        self.assertEqual(self.store.money_update(A, e['id'], dict(status='applied'))['status'], 'applied')
        self.assertEqual(self.store.money(A)['summary']['spent'], 4200)

    def test_update_delete_and_search(self):
        e = self.log('spent 1500 on lunch at KFC')['applied'][0]
        self.log('bought shoes at payless for 9000')
        self.assertEqual(self.store.money_update(A, e['id'], dict(amount=1200))['amount'], 1200)
        self.assertEqual([x['merchant'] for x in self.store.money(A, q='kfc')['entries']], ['KFC'])
        self.assertEqual(len(self.store.money(A, category='clothes')['entries']), 1)
        self.store.money_delete(A, e['id'])
        self.assertEqual(self.store.money(A)['summary']['spent'], 9000)
        with self.assertRaises(LookupError):
            self.store.money_delete(A, e['id'])
        with self.assertRaises(ValueError):
            self.store.money_update(A, 'x' * 16, dict(rate=2))
        with self.assertRaises(ValueError):
            self.store.money(A, month='2026-13')

    def test_users_are_isolated(self):
        self.onboard('client')
        self.log('spent 1500 on lunch')
        self.assertEqual(self.store.money(actor('client'))['summary']['count'], 0)
        e = self.store.money(A)['entries'][0]
        with self.assertRaises(LookupError):
            self.store.money_delete(actor('client'), e['id'])

    def test_money_quests_start_mid_week_and_count_days(self):
        def weekly():
            return {m['key']: m for m in self.store.missions(A)['weekly']}
        self.assertNotIn('money-days', weekly())
        self.log('spent 1500 on lunch')
        self.clock.advance(DAY)
        self.log('spent 500 on bus')
        self.clock.advance(DAY)
        w = weekly()
        self.assertEqual(w['money-days']['progress'], 2)
        self.assertIn('no-spend', w)

    def test_wealth_assessment(self):
        self.log('spent 1500 on lunch')
        groups = self.store.missions(A)
        a = next(m for g in groups.values() if isinstance(g, list) for m in g if m.get('key') == 'materials.wealth')
        self.assertEqual(a['progress'], 0)
        self.log('got paid 60000')
        self.store.command(A, 'hes budget food 15000')
        groups = self.store.missions(A)
        a = next(m for g in groups.values() if isinstance(g, list) for m in g if m.get('key') == 'materials.wealth')
        self.assertEqual(a['progress'], 2)

    def test_budget_ping_once_a_month(self):
        self.store.command(A, 'hes budget food 2000')
        self.log('spent 1800 on lunch')
        self.clock.set(at(2026, 10, 27, 15))
        texts = [p['text'] for p in self.store.tick('dev', self.clock())]
        self.assertTrue(any('budget: J$1,800 of J$2,000 (90%)' in t for t in texts), texts)
        self.clock.advance(HOUR)
        self.assertFalse(any('budget' in p['text'] for p in self.store.tick('dev', self.clock())))


if __name__ == '__main__':
    unittest.main()
