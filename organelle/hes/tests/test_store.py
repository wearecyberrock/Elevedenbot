"""HesStore: identity, isolation, file safety, export and delete, commands, context and pings."""
import json
import os
import stat
import unittest

from hes.store import HesStore
from hes.tests.helpers import DAY, HOUR, StoreCase, actor, answers, at, resolve_user


class IdentityTests(StoreCase):
    def test_staff_disabled_and_unknown_accounts_are_refused(self):
        for uid in ('staff', 'off', 'ghost'):
            with self.assertRaises(PermissionError, msg=uid):
                self.store.subject(actor(uid))
            with self.assertRaises(PermissionError, msg=uid):
                self.store.onboard(actor(uid), answers())
        for bad in (None, {}, dict(id=''), dict(id=7), 'dev'):
            with self.assertRaises(PermissionError):
                self.store.profile(bad)

    def test_every_allowed_role_can_enrol(self):
        for uid in ('dev', 'admin', 'client'):
            self.assertEqual(self.store.subject(actor(uid))['onboarded'], False)
            self.assertEqual(self.onboard(uid)['level'], 1)

    def test_users_are_isolated(self):
        self.onboard('dev')
        self.onboard('client', name='Kemar')
        self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        self.assertEqual(self.store.events(actor('client')), [])
        self.assertEqual(self.store.profile(actor('client'))['user']['name'], 'Kemar')
        dev_event = self.store.events(actor('dev'))[0]
        with self.assertRaises(LookupError):
            self.store.undo_event(actor('client'), dev_event['id'])
        self.assertEqual(self.store.backlog(actor('client')), [])

    def test_not_onboarded_is_a_conflict(self):
        with self.assertRaises(ValueError) as caught:
            self.store.profile(actor('client2'))
        self.assertEqual(caught.exception.status, 409)
        self.assertEqual(self.store.quick_log(actor('client2'), 'did 20 pushups', 'web'), dict(parsed=False, applied=[], ack=''))
        self.assertTrue(self.store.command(actor('client2'), 'hes status').startswith('[HES] HES is not set up yet'))
        self.assertEqual(self.store.prompt_context(actor('client2')), '')

    def test_a_user_disabled_after_enrolling_loses_access_and_sensing(self):
        self.onboard('client')
        resolve = lambda uid: dict(resolve_user(uid), enabled=False) if uid == 'client' else resolve_user(uid)
        store = HesStore(self.tmp / 'hes', resolve, secret='s' * 40, clock=self.clock)
        with self.assertRaises(PermissionError):
            store.profile(actor('client'))
        self.assertEqual(store.tick('client', self.clock()), [])
        store.observe('client', dict(kind='own_message', at=self.clock(), ref='x', text='hello there my friend'))
        with store._tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM activity WHERE user_id='client'").fetchone()[0], 0)


class FileSafetyTests(StoreCase):
    def test_private_modes(self):
        root = self.tmp / 'hes'
        self.assertEqual(stat.S_IMODE(root.stat().st_mode), 0o700)
        self.assertEqual(stat.S_IMODE((root / 'hes.sqlite3').stat().st_mode), 0o600)

    def test_secret_is_private_and_survives_a_restart(self):
        a = HesStore(self.tmp / 'other', resolve_user, clock=self.clock)
        self.assertEqual(stat.S_IMODE((self.tmp / 'other' / 'secret').stat().st_mode), 0o600)
        b = HesStore(self.tmp / 'other', resolve_user, clock=self.clock)
        self.assertEqual(a.secret, b.secret)
        self.assertEqual(a._ref('msg-1'), b._ref('msg-1'))

    def test_symlinks_and_hard_links_are_refused(self):
        real = self.tmp / 'real'
        real.mkdir()
        (self.tmp / 'link').symlink_to(real, target_is_directory=True)
        with self.assertRaises(ValueError):
            HesStore(self.tmp / 'link', resolve_user, secret='s' * 40)
        os.link(self.tmp / 'hes' / 'hes.sqlite3', self.tmp / 'stolen.sqlite3')
        with self.assertRaises(ValueError):
            self.open()

    def test_message_ids_are_hashed(self):
        self.onboard()
        self.store.observe('dev', dict(kind='own_message', at=self.clock(), ref='true_18763293677@c.us_ABC', conversation='18763293677@c.us'))
        with self.store._tx() as db:
            ref, conv = db.execute("SELECT ref, conversation FROM activity WHERE user_id='dev'").fetchone()
        self.assertEqual(len(ref), 32)
        self.assertNotIn('1876', ref + conv)
        self.assertNotIn(b'18763293677', (self.tmp / 'hes' / 'hes.sqlite3').read_bytes())

    def test_observe_never_raises(self):
        self.onboard()
        for signal in (None, {}, dict(kind='own_message'), dict(kind='own_message', at='soon'), dict(kind='wat', at=1.0),
                       dict(kind='own_message', at=float('nan')), dict(kind='agent_request', at=self.clock(), text=5)):
            self.store.observe('dev', signal)
        self.store.observe(None, dict(kind='own_message', at=self.clock()))
        self.store.observe('nobody', dict(kind='own_message', at=self.clock()))


class DataRightsTests(StoreCase):
    def test_export_holds_everything_and_delete_removes_it(self):
        self.onboard()
        self.onboard('client')
        self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        out = self.store.export(actor('dev'))
        self.assertEqual(out['subject']['settings']['name'], 'Shak')
        self.assertTrue(any(e['data']['summary'] == '20 Push-ups' for e in out['events']))
        self.assertTrue(out['modules'] and out['missions'])
        self.assertNotIn('user_id', json.dumps(out['events'][0]))
        self.assertEqual(self.store.delete_all(actor('dev')), dict(deleted=True))
        self.assertEqual(self.store.subject(actor('dev'))['onboarded'], False)
        self.assertEqual(self.store.export(actor('dev'))['events'], [])
        self.assertEqual(self.store.profile(actor('client'))['level'], 1, 'other users are untouched')
        self.assertEqual(self.onboard()['level'], 1, 'a deleted user can start over')

    def test_settings_whitelist(self):
        self.onboard()
        me = actor('dev')
        with self.assertRaises(ValueError):
            self.store.save_settings(me, dict(stats={'flesh.strength': 100}))
        with self.assertRaises(ValueError):
            self.store.save_settings(me, dict(pings='yes'))
        with self.assertRaises(ValueError):
            self.store.save_settings(me, dict(shop=[dict(item='x', cost=0)]))
        s = self.store.save_settings(me, dict(wake_time='06:00', dictionary=['Zouk', 'zouk', 'Kemar']))
        self.assertEqual(s['dictionary'], ['kemar', 'zouk'])
        self.assertEqual(s['targets']['sat']['wake'], '06:00', 'targets follow a new wake time')
        self.store.save_settings(me, dict(enabled=False))
        self.assertEqual(self.store.enabled_users(), [])


class CommandTests(StoreCase):
    def test_status_window(self):
        self.onboard()
        text = self.store.command(actor('dev'), 'hes status')
        lines = text.split('\n')
        self.assertEqual(lines[0], '[HES] STATUS WINDOW')
        self.assertTrue(lines[1].startswith('Shak · Novice · '))
        self.assertTrue(lines[2].startswith('Lv 1 · XP 0/100 · Rank '))
        self.assertTrue(any(l.startswith('FLESH [') for l in lines))
        self.assertFalse(any(l.startswith('MATERIALS') for l in lines), 'wealth is not assessed yet')

    def test_undo_and_help(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'did 20 pushups', 'whatsapp_self')
        self.assertEqual(self.store.command(actor('dev'), 'hes undo'), '[HES] Undone: 20 Push-ups')
        self.assertEqual(self.store.command(actor('dev'), 'hes undo'), '[HES] Nothing recent to undo.')
        self.assertIn('hes sleep 11:40pm-6:30am', self.store.command(actor('dev'), 'hes'))
        self.assertIsNone(self.store.command(actor('dev'), 'hello'))
        self.assertEqual(self.store.command(actor('dev'), 'hes redeem yacht'), '[HES] Not in your shop: yacht')

    def test_done_and_disable(self):
        self.onboard()
        self.assertEqual(self.store.command(actor('dev'), 'hes done push-ups'), '[HES] Quest complete: Do 20 push-ups')
        self.assertEqual(self.store.command(actor('dev'), 'hes disable squats'), '[HES] Squats disabled.')
        self.assertEqual(self.store.command(actor('dev'), 'hes disable unicorns'), '[HES] No tracker matches "unicorns".')

    def test_prompt_context_is_small(self):
        self.onboard(habits_to_quit=['soda', 'junk food', 'smoking', 'vaping', 'alcohol', 'gambling'])
        for i in range(12):
            self.store.apply_ops(actor('dev'), [dict(op='define_tracker', name='Hobby number %d' % i, kind='duration', unit='min')], 'web')
        text = self.store.prompt_context(actor('dev'))
        # Their local clock comes first (ops carry times and dates), then the HES summary.
        first, second = text.split('\n')[:2]
        self.assertEqual(first, 'Their local time now: Tuesday 2026-10-27 10:00 (America/Jamaica); write "at" and "date" values in this time.')
        self.assertTrue(second.startswith('HES: Shak · Lv 1 '))
        self.assertLessEqual(len(text.encode('utf-8')), 1500)


class PingTests(StoreCase):
    def setUp(self):
        super().setUp()
        self.clock.set(at(2026, 10, 26, 12))
        self.onboard()

    def pings(self, when, store=None):
        self.clock.set(when)
        return (store or self.store).tick('dev', when)

    def test_morning_quest_once_with_the_mark(self):
        out = self.pings(at(2026, 10, 27, 7, 5))
        self.assertEqual([p['kind'] for p in out], ['morning'])
        self.assertTrue(out[0]['text'].startswith('[HES] Daily Quest: Preparation to Become Strong'))
        self.assertIn('Do 20 push-ups', out[0]['text'])
        self.assertEqual(self.pings(at(2026, 10, 27, 8)), [])
        self.assertEqual(self.pings(at(2026, 10, 27, 9), store=self.open()), [], 'no duplicate after a restart')

    def test_quiet_hours_and_opt_out(self):
        self.assertEqual(self.pings(at(2026, 10, 27, 23, 45)), [])
        self.store.save_settings(actor('dev'), dict(pings=False))
        self.assertEqual(self.pings(at(2026, 10, 28, 7, 5)), [])

    def test_class_check_in_ten_minutes_before(self):
        out = self.pings(at(2026, 10, 27, 12, 52))
        self.assertIn(('class', '[HES] COMP2140 starts at 13:00. Reply "in class" when you are there.'),
                      [(p['kind'], p['text']) for p in out])

    def test_nightly_report_and_late_warning(self):
        self.pings(at(2026, 10, 27, 7, 5))
        # Wednesday's first class is 09:00, so Tuesday's bedtime is 23:15.
        out = self.pings(at(2026, 10, 27, 23))
        nightly = [p for p in out if p['kind'] == 'nightly']
        self.assertEqual(len(nightly), 1)
        self.assertIn('Lights out by 23:15.', nightly[0]['text'])
        self.store.observe('dev', dict(kind='own_message', at=at(2026, 10, 28, 0, 0), ref='late-1'))
        self.store.save_settings(actor('dev'), dict(quiet_start='02:00', quiet_end='05:00'))
        out = self.pings(at(2026, 10, 28, 0, 2))
        self.assertEqual([p['kind'] for p in out], ['late'])

    def test_at_most_four_a_day(self):
        sent = []
        for h in range(5, 24):
            for m in (0, 20, 40):
                for i in range(3):
                    self.store.apply_ops(actor('dev'), [dict(op='checkin', at='%02d:%02d' % (h, m), text='Check-in %d %d %d' % (h, m, i),
                                                             date='2026-10-27')], 'system')
        for h in range(5, 24):
            for m in range(0, 60, 10):
                sent.extend(self.pings(at(2026, 10, 27, h, m)))
        kinds = [p['kind'] for p in sent]
        self.assertEqual(len(sent), 4)
        self.assertEqual(sorted(kinds), ['checkin', 'checkin', 'morning', 'nightly'], 'slots stay reserved for the morning quest and nightly report')

    def test_level_up_ping_once(self):
        goal = self.store.missions(actor('dev'))['goals'][0]
        self.store.complete_mission(actor('dev'), goal['id'])
        out = self.pings(at(2026, 10, 27, 10))
        levelups = [p for p in out if p['kind'] == 'levelup']
        self.assertEqual([p['text'] for p in levelups], ['[HES] Level up! You are now Lv 2. AP to spend: 1.'])
        self.assertEqual([p for p in self.pings(at(2026, 10, 27, 12)) if p['kind'] == 'levelup'], [])

    def test_a_level_up_undone_before_its_ping_is_not_sent(self):
        out = self.store.apply_ops(actor('dev'), [dict(op='log_event', module='pushups', quantity=20)] * 1, 'web')
        self.assertTrue(out['applied'])
        goal = self.store.missions(actor('dev'))['goals'][0]
        self.store.complete_mission(actor('dev'), goal['id'])
        self.pings(at(2026, 10, 26, 23, 50))  # quiet hours: the level-up waits
        with self.store._tx() as db:
            row = db.execute("SELECT id FROM events WHERE user_id='dev' AND kind='mission' AND json_extract(data,'$.data.type')='goal'").fetchone()
            self.store._set_status(db, 'dev', row[0], 'undone')
        out = self.pings(at(2026, 10, 27, 10))
        self.assertEqual([p for p in out if p['kind'] == 'levelup'], [])


if __name__ == '__main__':
    unittest.main()
