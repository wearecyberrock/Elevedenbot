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


class AlertTest(unittest.TestCase):
    def alert(self, sender, subject, body):
        return MO.parse_alert(sender, subject, body, T0)

    def test_ncb_card_purchase(self):
        op = self.alert('NCB Alerts <alerts@jncb.com>', 'NCB Transaction Alert',
                        'Your NCB card ending in 1234 was used for JMD 1,500.00 at KFC NEW KINGSTON on 27-Oct-2026 13:02.')
        self.assertEqual((op['direction'], op['amount'], op['currency'], op['merchant'], op['method']), ('out', 1500, 'JMD', 'KFC New Kingston', 'card'))
        self.assertEqual((op['via'], op['confidence']), ('gmail', 0.97))

    def test_lynk_sent_and_received(self):
        out = self.alert('Lynk <noreply@lynk.us>', 'Payment sent', 'You sent J$2,000.00 to Marcia Brown.')
        self.assertEqual((out['direction'], out['amount'], out['merchant'], out['method']), ('out', 2000, 'Marcia Brown', 'lynk'))
        got = self.alert('Lynk <noreply@lynk.us>', 'Money received', 'You received J$5,000 from Andre Smith.')
        self.assertEqual((got['direction'], got['amount'], got['merchant']), ('in', 5000, 'Andre Smith'))

    def test_receipts_wait_for_confirmation(self):
        op = self.alert('"Amazon.com" <auto-confirm@amazon.com>', 'Your order confirmation',
                        'Item: USB-C charger $12.99\nShipping $4.00\nOrder Total: $16.99')
        self.assertEqual((op['amount'], op['currency'], op['merchant'], op['confidence']), (16.99, 'USD', 'Amazon.com', 0.8))

    NCB_CARD = ('[image: logo]\n*Transaction*\n*%s* \nHello Cardholder,\nThank you for choosing your NCB card as your payment method of choice.\n'
                'Reference Number\n800000001\nCard Number Ending\n1234\nCard Type\nVISA DEBIT CLASSIC\nDate\n25/OCT/2026\nTime\n12:52 AM\n'
                'Amount\n%s\nMerchant\n%s\nStatus\n%s\n*Don’t recognize this charge? *\nContact us immediately via our 24/7 Customer Care Centre at:\n'
                'Email ncbinfo@jncb.com \n* Continue to use your NCB card and enjoy the convenience, flexibility, \nsecurity and reward it provides! * ')

    def test_ncb_card_alert_reads_its_labelled_fields(self):
        op = self.alert('no-reply-ncbcardalerts@jncb.com', 'TRANSACTION APPROVED',
                        self.NCB_CARD % ('Approved', 'USD 0.08', 'GOOGLE *TikTok Videos', 'APPROVED'))
        self.assertEqual((op['direction'], op['amount'], op['currency'], op['merchant'], op['method'], op['confidence']),
                         ('out', 0.08, 'USD', 'GOOGLE *TikTok Videos', 'card', 0.97))
        op = self.alert('no-reply-ncbcardalerts@jncb.com', 'TRANSACTION APPROVED', self.NCB_CARD % ('Approved', 'JMD 500.00', 'JUTC KINGSTON', 'APPROVED'))
        self.assertEqual((op['amount'], op['currency'], op['merchant']), (500, 'JMD', 'JUTC Kingston'))

    def test_ncb_reversal_is_money_back_to_confirm(self):
        op = self.alert('no-reply-ncbcardalerts@jncb.com', 'TRANSACTION REVERSED',
                        self.NCB_CARD.replace('Thank you for choosing your NCB card as your payment method of choice.',
                                              'Your transaction was successfully reversed.') % ('Reversed', 'USD1.00', 'ORACLE AMERICA INC', 'REVERSED'))
        self.assertEqual((op['direction'], op['amount'], op['currency'], op['merchant'], op['category'], op['confidence']),
                         ('in', 1, 'USD', 'Oracle America Inc', 'refund', 0.8))

    def test_store_receipt_names_the_seller_not_the_footer(self):
        op = self.alert('Google Play <googleplay-noreply@google.com>', 'Your Google Play Order Receipt from Oct 6, 2026',
                        "Google Play\n\nThank you\n\nYou've made a purchase from TIKTOK PTE. LTD. on Google Play.\n\nOrder number: GPA.1\n\n"
                        'Item Price\n\nMulti Quantity 5 Coins (TikTok) US$0.08\n\nTax: US$0.00\n\nTotal: US$0.08\n\nPayment method:\n\nVisa-1234\n\n'
                        'Questions? Visit TIKTOK PTE. LTD..\n\nPlease do not reply to this message.')
        self.assertEqual((op['amount'], op['currency'], op['merchant'], op['confidence']), (0.08, 'USD', 'Tiktok Pte. Ltd', 0.8))

    def test_noise_is_ignored(self):
        self.assertIsNone(self.alert('NCB <alerts@jncb.com>', 'Your one-time password', 'Your OTP is 123456 for J$500.'))
        self.assertIsNone(self.alert('NCB <alerts@jncb.com>', 'Transaction declined', 'A purchase of JMD 900 at X was declined.'))
        self.assertIsNone(self.alert('NCB <news@jncb.com>', 'Special offer', 'Get 10% off loans. Unsubscribe.'))
        self.assertIsNone(self.alert('Friend <a@b.com>', 'lunch?', 'owe you $500'))
        self.assertIsNone(self.alert('NCB <alerts@jncb.com>', 'Login notice', 'A new device signed in.'))

    def test_alert_ops_pass_validation_and_import_once(self):
        from hes import schema
        op = dict(self.alert('NCB <alerts@jncb.com>', 'NCB Transaction Alert', 'Your card was used for JMD 900.00 at JUTC on 27-Oct.'), ref='gmail:abc')
        self.assertEqual(schema.validate_op(op, 'agent')['via'], 'gmail')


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

    def test_imported_income_shows_on_wealth_but_earns_no_xp(self):
        self.store.command(A, 'hes budget food 15000')
        self.store.apply_ops(A, [dict(op='money', direction='in', amount=60000, merchant='Employer', via='gmail',
                                      ref='pay-1', confidence=0.99)], 'agent')
        with self.store._tx() as db:
            uid = A['id']
            subj = self.store._subject(db, uid)
            m = dict(key='materials.wealth')
            shown = self.store._money_progress(db, uid, subj, m, self.clock())
            mine = self.store._money_progress(db, uid, subj, dict(key='materials.wealth'), self.clock(), person_only=True)
        self.assertEqual((shown, mine), (2, 1))
        self.log('got paid 60000')
        with self.store._tx() as db:
            mine = self.store._money_progress(db, uid, subj, dict(key='materials.wealth'), self.clock(), person_only=True)
        self.assertEqual(mine, 2)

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
