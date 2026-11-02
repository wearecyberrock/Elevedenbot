"""XP rules v2: XP is for effort the person reports. Guesses and absences ask "Did you?" and pay nothing until confirmed."""
import json
import unittest
import uuid

from hes import engine
from hes.tests.helpers import StoreCase, actor, at


def event(module, source, when, quantity=20):
    return dict(id=uuid.uuid4().hex, kind=module, module=module, quantity=quantity, unit='reps', at=when, source=source,
                status='applied', confidence=1.0, summary=module)


class ReplayXpTests(unittest.TestCase):
    MODULES = {
        'pushups': dict(id='pushups', name='Push-ups', kind='count', unit='reps', domain='fitness.strength',
                        feeds=[dict(stat='flesh.strength', gain=0.1, per=10)]),
        'wealth': dict(id='wealth', name='Wealth', kind='score', domain='materials.wealth', sensor=True, xp=0, feeds=[]),
        'ai_dependency': dict(id='ai_dependency', name='AI dependency', kind='ratio', domain='mind.learning', feeds=[]),
    }

    def replay(self, events):
        base = dict(start=at(2026, 10, 27, 5), stats={}, assessed=engine.default_assessed())
        return engine.replay(base, self.MODULES, [], events, dict(timezone='America/Jamaica'), until=at(2026, 10, 28, 23))

    def test_only_reported_effort_pays_module_xp(self):
        r = self.replay([event('pushups', 'whatsapp_self', at(2026, 10, 27, 9)), event('pushups', 'sensor', at(2026, 10, 27, 10)),
                         event('pushups', 'gmail', at(2026, 10, 27, 11)), event('wealth', 'agent', at(2026, 10, 27, 12)),
                         event('wealth', 'manual', at(2026, 10, 27, 13))])
        self.assertEqual(r['xp_total'], 5, 'one reported set of push-ups; sensors, imports and money never pay')
        self.assertEqual(r['xp_log'], [dict(day='2026-10-27', at=None, xp=5, why='Push-ups: 1 log')])

    def test_quest_rewards_are_listed_with_their_reason(self):
        quest = dict(id='q1', kind='mission', module=None, quantity=1, unit='quest', at=at(2026, 10, 28, 8), source='system',
                     status='applied', confidence=1.0, summary='Quest complete: Do 20 push-ups', data=dict(xp=20, coins=10))
        r = self.replay([quest])
        self.assertEqual((r['xp_total'], r['xp_log'][0]['why'], r['xp_log'][0]['xp']), (20, 'Quest complete: Do 20 push-ups', 20))


class ConfirmTests(StoreCase):
    def daily(self):
        return {m['key']: m for m in self.store.missions(actor('dev'))['daily']}

    def sensor_wake(self, when):
        with self.store._tx() as db:
            subj = self.store._onboarded(db, 'dev')
            self.store._log(db, 'dev', subj, 'wake', 1, None, when, 'sensor', now=when)
            self.store._put_subject(db, 'dev', subj)

    def test_a_guessed_wake_asks_first_and_pays_only_when_confirmed(self):
        self.onboard()
        xp0 = self.store.profile(actor('dev'))['xp']
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        wake = self.daily()['wake']
        self.assertEqual(wake['status'], 'confirm')
        self.assertIn('guessed from when you first messaged', wake['confirm_reason'])
        self.assertEqual(self.store.profile(actor('dev'))['xp'], xp0, 'a guess pays nothing')
        done = self.store.confirm_mission(actor('dev'), wake['id'], True)
        self.assertEqual(done['status'], 'done')
        self.assertEqual(self.store.profile(actor('dev'))['xp'], xp0 + 20)
        self.assertIn('Quest complete', ' '.join(r['text'] for r in self.store.profile(actor('dev'))['recent']))
        with self.assertRaises(LookupError):
            self.store.confirm_mission(actor('dev'), wake['id'], True)

    def test_saying_no_fails_the_quest_with_a_reason(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        wake = self.daily()['wake']
        out = self.store.confirm_mission(actor('dev'), wake['id'], False)
        self.assertEqual((out['status'], out['fail_reason']), ('failed', 'You said you did not'))

    def test_reporting_it_yourself_proves_a_waiting_quest(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        self.assertEqual(self.daily()['wake']['status'], 'confirm')
        self.store.quick_log(actor('dev'), 'woke up at 5:15', 'whatsapp_self')
        self.assertEqual(self.daily()['wake']['status'], 'done')

    def test_unconfirmed_quests_fail_after_a_week(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        wake_id = self.daily()['wake']['id']
        self.clock.set(at(2026, 11, 4, 12))
        self.store.missions(actor('dev'))
        m = self.mission('dev', wake_id)
        self.assertEqual((m['status'], m['fail_reason']), ('failed', 'Not confirmed within 7 days'))

    def test_the_recount_takes_back_rewards_that_guesses_earned(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        wake = self.daily()['wake']
        # Simulate the old rules: the guessed quest was completed and paid, before XP rules v2.
        m = self.mission('dev', wake['id'])
        with self.store._tx() as db:
            subj = self.store._onboarded(db, 'dev')
            m.pop('confirm_reason', None)
            m['auto'] = True
            self.store._complete(db, 'dev', m, self.clock(), [], [])
            subj['state'].pop('xp_rules', None)
            self.store._put_subject(db, 'dev', subj)
        self.clock.set(at(2026, 10, 27, 9))
        self.store.missions(actor('dev'))
        self.assertEqual(self.mission('dev', wake['id'])['status'], 'confirm')
        mission_events = [e for e in self.event_rows() if e['kind'] == 'mission' and (e.get('data') or {}).get('mission') == wake['id']]
        self.assertEqual([e['status'] for e in mission_events], ['undone'], 'the reward the guess earned is taken back')

    def test_quest_history_lists_failures_with_reasons(self):
        self.onboard()
        self.clock.set(at(2026, 10, 27, 5, 40))
        self.sensor_wake(at(2026, 10, 27, 5, 20))
        groups = self.store.missions(actor('dev'))
        self.assertEqual(sorted(m['key'] for m in groups['confirm']), ['dawn', 'wake'],
                         'the hidden dawn quest shows itself once a guess triggers it')
        wake = [m for m in groups['confirm'] if m['key'] == 'wake'][0]
        self.store.confirm_mission(actor('dev'), wake['id'], False)
        self.clock.set(at(2026, 10, 28, 12))
        groups = self.store.missions(actor('dev'))
        failed = [m for m in groups['history'] if m['status'] == 'failed']
        self.assertIn(('wake', 'You said you did not', '2026-10-27'), [(m['key'], m['fail_reason'], m['day']) for m in failed])


class TripleTests(unittest.TestCase):
    def test_sensor_trackers_do_not_count_toward_log_three_trackers(self):
        from hes import missions as M
        mods = {'pushups': {}, 'mood': {}, 'ai_dependency': dict(sensor=True), 'writing': dict(sensor=True)}
        quest = dict(type='hidden', key='triple', window=[at(2026, 10, 27, 4), at(2026, 11, 3, 4)])
        day = at(2026, 10, 27, 9)
        evs = [event(m, 'agent_owner', day + i) for i, m in enumerate(('pushups', 'mood', 'ai_dependency', 'writing'))]
        self.assertEqual(M.progress(quest, evs, None, mods), 0, 'two of your own trackers and two of the system\'s')
        evs.append(event('reading' if 'reading' in mods else 'run', 'web', day + 9))
        mods['run'] = {}
        self.assertEqual(M.progress(quest, evs, None, mods), 1)


if __name__ == '__main__':
    unittest.main()
