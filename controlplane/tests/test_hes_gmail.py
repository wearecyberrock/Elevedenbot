"""assimilis-hes-gmail: vault keys read only, Bridge fallback, refs, and the scan mark."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane')]
from storage import Store
import hes_gmail

URL = 'https://script.google.com/macros/s/test/exec'
T = 1793102400.0  # 2026-10-27 12:00 UTC
ALERT = dict(id='m1', thread='t1', **{'from': 'NCB <alerts@jncb.com>'}, subject='NCB Transaction Alert', date='2026-10-27T11:00:00Z',
             body='Your NCB card ending in 1234 was used for JMD 1,500.00 at KFC on 27-Oct-2026.')
NOISE = dict(id='m2', thread='t2', **{'from': 'NCB <alerts@jncb.com>'}, subject='Your one-time password', date='2026-10-27T11:05:00Z',
             body='Your OTP is 123456.')


class GmailImportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.mark = self.root / 'mark' / 'last.json'
        self.calls, self.sent = [], []

    def call(self, replies):
        def call(url, token, action, args):
            self.calls.append((action, args))
            return replies[action](args) if callable(replies[action]) else replies[action]
        return call

    def send(self, code=0):
        def send(argv):
            self.sent.append(json.loads(argv[1])['ops'])
            return code
        return send

    def test_keys_come_from_the_creators_vault_read_only(self):
        store = Store(self.root / 'state', 'SHAKIRCREATOR')
        creator = store.developer()
        self.assertIsNone(hes_gmail.bridge_keys(self.root / 'state'))
        store.save_tool_key(creator, 'GOOGLE_BRIDGE_URL', URL)
        store.save_tool_key(creator, 'GOOGLE_BRIDGE_TOKEN', 's' * 32)
        before = sorted(p.name for p in (self.root / 'state').iterdir())
        self.assertEqual(hes_gmail.bridge_keys(self.root / 'state'), (URL, 's' * 32))
        self.assertEqual(sorted(p.name for p in (self.root / 'state').iterdir()), before, 'no journal or side files')

    def test_a_non_google_url_is_refused(self):
        store = Store(self.root / 'state', 'SHAKIRCREATOR')
        creator = store.developer()
        store.save_tool_key(creator, 'GOOGLE_BRIDGE_URL', 'https://evil.example/exec')
        store.save_tool_key(creator, 'GOOGLE_BRIDGE_TOKEN', 's' * 32)
        self.assertIsNone(hes_gmail.bridge_keys(self.root / 'state'))

    def test_scan_sends_alert_ops_with_refs_and_moves_the_mark(self):
        result = hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call({'gmail.messages': dict(ok=True, result=[ALERT, NOISE])}),
                               send=self.send(), mark=self.mark, now=lambda: T)
        self.assertEqual(result, dict(ok=True, mail=2, ops=1))
        [[op]] = self.sent
        self.assertEqual((op['op'], op['amount'], op['via'], op['ref'], op['confidence']), ('money', 1500, 'gmail', 'gmail:m1', 0.97))
        self.assertEqual(self.calls[0][0], 'gmail.messages')
        self.assertIn('after:2026/09/26', self.calls[0][1]['query'], 'first scan looks back 30 days')
        self.assertEqual(json.loads(self.mark.read_text()), dict(at=T))
        self.assertEqual(oct(self.mark.stat().st_mode & 0o777), '0o600')
        hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call({'gmail.messages': dict(ok=True, result=[])}),
                      send=self.send(), mark=self.mark, now=lambda: T + 1800)
        self.assertEqual(self.calls[1][1]['after'], '2026-10-25T12:00:00+00:00', 'later scans overlap two days')

    def test_older_bridge_script_falls_back_to_search_and_get(self):
        replies = {'gmail.messages': dict(ok=False, error='unknown action'),
                   'gmail.search': dict(ok=True, result=[dict(ALERT, body=None, snippet='cut off')]),
                   'gmail.get': dict(ok=True, result=dict(body=ALERT['body']))}
        result = hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call(replies), send=self.send(), mark=self.mark, now=lambda: T)
        self.assertEqual((result['ops'], 'note' in result), (1, True))
        self.assertEqual([c[0] for c in self.calls], ['gmail.messages', 'gmail.search', 'gmail.get'])
        self.assertEqual(self.sent[0][0]['merchant'], 'KFC')

    def test_failures_keep_the_mark(self):
        with self.assertRaises(RuntimeError):
            hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call({'gmail.messages': dict(ok=False, error='not allowed')}),
                          send=self.send(), mark=self.mark, now=lambda: T)
        result = hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call({'gmail.messages': dict(ok=True, result=[ALERT])}),
                               send=self.send(code=1), mark=self.mark, now=lambda: T)
        self.assertFalse(result['ok'])
        self.assertFalse(self.mark.exists())

    def test_no_bridge_saved_is_a_quiet_skip(self):
        self.assertTrue(hes_gmail.run(keys=lambda: None, call=None, send=None, mark=self.mark)['skipped'])

    def test_a_receipt_for_a_card_alert_already_seen_is_not_logged_twice(self):
        card = dict(ALERT, id='m3', subject='TRANSACTION APPROVED', body='Card used.\nAmount\nUSD 0.08\nMerchant\nGOOGLE *TikTok\nStatus\nAPPROVED')
        receipt = dict(id='m4', thread='t4', **{'from': 'Google Play <googleplay-noreply@google.com>'}, subject='Your Google Play Order Receipt',
                       date='2026-10-27T11:00:40Z', body="You've made a purchase from TIKTOK PTE. LTD. on Google Play.\nTotal: US$0.08")
        other = dict(receipt, id='m5', date='2026-10-20T11:00:00Z')
        self.assertEqual([op['ref'] for op in hes_gmail.ops_for([receipt, card, other])], ['gmail:m3', 'gmail:m5'],
                         'the matching receipt goes; one from another day stays')

    def test_only_read_actions_are_used(self):
        hes_gmail.run(keys=lambda: (URL, 'tok'), call=self.call({'gmail.messages': dict(ok=True, result=[ALERT])}),
                      send=self.send(), mark=self.mark, now=lambda: T)
        self.assertTrue({c[0] for c in self.calls} <= {'gmail.messages', 'gmail.search', 'gmail.get'})


if __name__ == '__main__':
    unittest.main()
