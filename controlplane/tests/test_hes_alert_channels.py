"""HES fan-out uses scoped channels and never equates a failed send with acceptance."""
import itertools
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
import test_hes_link as fixtures
from wahgwan_link import HES_PUSH_PAYLOAD, HES_PING_PAYLOAD


class ChannelTests(unittest.TestCase):
    setUp = fixtures.OwnerHesTests.setUp
    link = fixtures.OwnerHesTests.link

    def collect(self):
        pushes, mails = [], []
        self.service.hes_push = lambda uid, payload=None: pushes.append((uid, payload)) or 1
        self.service.send_email = lambda uid, to, subject, body: mails.append((uid, to, subject, body)) or True
        self.hes.alarm_email = lambda uid: 'own@example.test'
        return pushes, mails

    def test_ping_reminder_and_alarm_each_use_all_enabled_channels(self):
        fake = self.link(number='+18768090451')
        pushes, mails = self.collect()
        uid = self.owner_user['id']
        for n, kind in enumerate(('morning', 'reminder', 'checkin')):
            with self.subTest(kind=kind):
                alarm = kind == 'checkin'
                notice = dict(key=str(n), kind=kind, text='Personal task', alarm=alarm)
                self.assertEqual(self.service.notify(uid, notice, line=(self.account['id'], '+18768090451')), 3)
                self.assertEqual(pushes[-1], (uid, HES_PUSH_PAYLOAD if alarm else HES_PING_PAYLOAD))
                self.assertNotIn('Personal task', json.loads(pushes[-1][1])['body'])
                self.assertEqual(fake.sent[-1]['to'], '18768090451')
                self.assertEqual(fake.sent[-1]['text'], '[HES] Personal task')
                self.assertEqual(mails[-1][:2], (uid, 'own@example.test'))
                self.assertIn('HES ' + ('alarm' if alarm else 'reminder' if kind == 'reminder' else 'message'), mails[-1][2])

    def test_every_channel_combination_is_respected(self):
        self.link(number='+18768090451')
        pushes, mails = self.collect()
        for choices in itertools.product((False, True), repeat=3):
            chosen = dict(zip(('popup', 'whatsapp', 'email'), choices))
            self.hes.alert_channels = lambda uid, chosen=chosen: chosen
            with self.subTest(chosen=chosen):
                before = len(pushes), len(mails)
                self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'},
                                                     line=(self.account['id'], '+18768090451')), sum(choices))
                self.assertEqual((len(pushes) - before[0], len(mails) - before[1]), (int(choices[0]), int(choices[2])))

    def test_rejected_whatsapp_is_not_counted_and_email_still_runs(self):
        self.link(number='+18768090451')
        pushes, mails = self.collect()
        self.service.send_text = lambda *a, **k: dict(ok=False, error='definite fixture rejection')
        self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'},
                                             line=(self.account['id'], '+18768090451')), 2)
        self.assertEqual((len(pushes), len(mails)), (1, 1))

    def test_whatsapp_is_retried_once_before_falling_back(self):
        self.link(number='+18768090451')
        pushes, mails = self.collect()
        tries = []
        def flaky(*args, **kwargs):
            tries.append(1)
            if len(tries) == 1:
                raise RuntimeError('fixture transient failure')
            return dict(ok=True)
        self.service.send_text = flaky
        with patch('wahgwan_link.time.sleep'):
            self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'},
                                                 line=(self.account['id'], '+18768090451')), 3)
        self.assertEqual(len(tries), 2)

    def test_whatsapp_setup_failure_still_lets_email_run(self):
        self.link(number='+18768090451')
        _, mails = self.collect()
        def broken(*args):
            raise RuntimeError('fixture engine context failure')
        self.service.hub.engine_context = broken
        with patch('wahgwan_link.time.sleep'):
            self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'},
                                                 line=(self.account['id'], '+18768090451')), 2)
        self.assertEqual(len(mails), 1)

    def test_one_broken_channel_does_not_block_the_others(self):
        self.link(number='+18768090451')
        _, mails = self.collect()
        def broken(*args):
            raise RuntimeError('fixture push failure')
        self.service.hes_push = broken
        self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'},
                                             line=(self.account['id'], '+18768090451')), 2)
        self.assertEqual(len(mails), 1)

    def test_no_whatsapp_line_does_not_disable_popup_or_email(self):
        pushes, mails = self.collect()
        self.assertEqual(self.service.notify(self.owner_user['id'], {'text': 'Check in'}), 2)
        self.assertEqual((len(pushes), len(mails)), (1, 1))

    def test_real_store_daily_ping_and_due_reminder_reach_all_three_channels_once(self):
        sys.path.insert(0, str(ROOT / 'organelle'))
        from hes.store import HesStore
        from hes.tests.helpers import Clock, at, answers
        # The service's own background pass runs on the real clock; hold it off so only this fixed clock counts.
        self.service.hes_tick_lock.acquire()
        self.addCleanup(self.service.hes_tick_lock.release)
        clock = Clock(at(2026, 10, 27, 7, 5))
        real = HesStore(self.path.parent / 'real-hes', self.store.user, secret='fixture-secret' * 4, clock=clock)
        real.onboard(self.owner_user, answers())
        real.save_settings(self.owner_user, {'alarm_email': 'own@example.test'})
        self.service.hes = real
        fake = self.link(number='+18768090451')
        pushes, mails = [], []
        self.service.hes_push = lambda uid, payload=None: pushes.append((uid, payload)) or 1
        self.service.send_email = lambda uid, to, subject, body: mails.append((uid, to)) or True
        self.assertEqual(self.service.hes_pass(now=clock()), 3)
        self.assertEqual((len(pushes), len(fake.sent), len(mails)), (1, 1, 1))
        self.assertEqual(self.service.hes_pass(now=clock()), 0)
        real.apply_ops(self.owner_user, [dict(op='checkin', date='2026-10-27', at='15:00', text='Record a draft')], 'web')
        clock.set(at(2026, 10, 27, 15))
        self.assertEqual(self.service.hes_pass(now=clock()), 3)
        self.assertEqual((len(pushes), len(fake.sent), len(mails)), (2, 2, 2))
        self.assertEqual(self.service.hes_pass(now=clock()), 0)
        self.assertEqual(fake.sent[-1]['text'], '[HES] Record a draft')

    def test_creator_email_fallback_is_never_used_for_another_person(self):
        self.hes.alarm_email = lambda uid: ''
        with patch.dict(os.environ, {'ASSIMILIS_HES_ALERT_EMAIL': 'creator@example.test'}):
            self.assertEqual(self.service.alert_address(self.owner_user['id']), 'creator@example.test')
            self.assertEqual(self.service.alert_address('another-person'), '')

    def test_escalation_respects_email_switch_and_marks_only_after_acceptance(self):
        _, mails = self.collect()
        marked = []
        self.hes.mark_escalated = lambda *args: marked.append(args) or True
        self.hes.alert_channels = lambda uid: dict(popup=True, whatsapp=True, email=False)
        notice = dict(text='Unacknowledged alarm', key='alarm-key', alarm=True)
        self.assertEqual(self.service.notify(self.owner_user['id'], notice, channel='email', now=123), 0)
        self.assertEqual((mails, marked), ([], []))
        self.hes.alert_channels = lambda uid: dict(popup=False, whatsapp=False, email=True)
        self.assertEqual(self.service.notify(self.owner_user['id'], notice, channel='email', now=123), 1)
        self.assertEqual(marked, [(self.owner_user['id'], 'alarm-key', 123)])
        self.service.send_email = lambda *args: False
        self.assertEqual(self.service.notify(self.owner_user['id'], notice, channel='email', now=456), 0)
        self.assertEqual(len(marked), 1)
