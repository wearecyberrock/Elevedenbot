"""Modules are data: validation caps, locked fields, disable versus delete, and abstain streaks."""
import unittest

from hes import engine, library, schema
from hes.tests.helpers import DAY, StoreCase, actor, at

ASSESSED = engine.default_assessed()


def module(**over):
    m = dict(name='Guitar', kind='duration', unit='min', feeds=[dict(stat='skills.art', per=30, gain=0.1)])
    m.update(over)
    return m


class ValidateTests(unittest.TestCase):
    def check(self, source='agent', **over):
        return schema.validate_module(module(**over), source=source, assessed=ASSESSED)

    def test_a_good_module_is_normalised(self):
        m = self.check()
        self.assertEqual((m['id'], m['domain'], m['status'], m['created_by']), ('guitar', 'custom', 'active', 'agent'))
        self.assertEqual(m['ui'], dict(widget='bar'))

    def test_every_built_in_module_validates(self):
        for mid, m in library.builtin().items():
            with self.subTest(mid):
                schema.validate_module(m, source='system', assessed=ASSESSED)

    def test_feed_caps(self):
        five = [dict(stat=s, per=1, gain=0.1) for s in ('skills.art', 'skills.math', 'mind.focus', 'mind.intellect', 'spirit.growth')]
        bad = [dict(feeds=five), dict(feeds=[dict(stat='skills.art', per=1, gain=0.31)]),
               dict(feeds=[dict(stat='skills.art', per=10, gain=0.7)]), dict(feeds=[dict(stat='nope', gain=0.1)]),
               dict(feeds=[dict(stat='skills.art')]), dict(feeds=[dict(stat='skills.art', gain=0.1, boost=1)]),
               dict(feeds=[dict(stat='skills.art', gain=float('inf'))])]
        for over in bad:
            with self.assertRaises(ValueError, msg=over):
                self.check(**over)

    def test_agents_cannot_feed_wealth_or_unassessed_stats(self):
        for stat in ('materials.wealth', 'flesh.combat', 'skills.coding'):
            with self.assertRaises(ValueError, msg=stat):
                self.check(feeds=[dict(stat=stat, per=1, gain=0.1)])
            schema.validate_module(module(feeds=[dict(stat=stat, per=1, gain=0.1)]), source='system', assessed=ASSESSED)

    def test_agents_cannot_create_wealth_or_sensor_modules(self):
        with self.assertRaises(ValueError):
            self.check(domain='materials.cash')
        with self.assertRaises(ValueError):
            self.check(sensor=True)
        with self.assertRaises(ValueError):
            self.check(template=True)

    def test_relapse_feeds_must_be_losses(self):
        with self.assertRaises(ValueError):
            self.check(kind='abstain_streak', relapse=[dict(stat='spirit.willpower', gain=0.1)])
        m = self.check(kind='abstain_streak', feeds=[dict(stat='spirit.willpower', gain=0.1)], relapse=[dict(stat='spirit.willpower', gain=-0.2)])
        self.assertEqual(m['ui']['widget'], 'streak')

    def test_unknown_fields_and_bad_values(self):
        for over in (dict(stats={'x': 1}), dict(kind='magic'), dict(id='Bad Id'), dict(name=''), dict(name='x' * 41),
                     dict(status='paused'), dict(missions=[dict(title='x', type='penalty')]),
                     dict(checkins=[dict(at='25:00', text='hi')]), dict(range=[5, 1]), dict(xp=11), dict(daily_cap=0.7)):
            with self.assertRaises(ValueError, msg=over):
                self.check(**over)

    def test_user_edits_lock_fields_against_the_agent(self):
        existing = self.check(source='user')
        edited = schema.validate_module(dict(name='Guitar Practice'), source='user', assessed=ASSESSED, existing=existing)
        self.assertEqual(edited['locked_fields'], ['name'])
        after = schema.validate_module(dict(name='Strumming', goal=30), source='agent', assessed=ASSESSED, existing=edited)
        self.assertEqual(after['name'], 'Guitar Practice', 'the agent cannot rename what the user named')
        self.assertEqual(after['goal'], 30)
        self.assertEqual(after['created_by'], 'user')

    def test_widget_follows_kind(self):
        for kind, widget in schema.WIDGETS.items():
            over = dict(kind=kind, feeds=[])
            if kind in ('score', 'quiz', 'checkin'):
                over['range'] = [0, 100]
            self.assertEqual(self.check(**over)['ui']['widget'], widget)


class StoreModuleTests(StoreCase):
    def define(self, name, source='agent', **extra):
        op = dict(op='define_tracker', name=name, kind='duration', unit='min', feeds=[dict(stat='skills.art', per=30, gain=0.1)])
        op.update(extra)
        return self.store.apply_ops(actor('dev'), [op], source)

    def test_agent_may_add_three_trackers_a_day(self):
        self.onboard()
        for name in ('Guitar', 'Piano', 'Drums'):
            self.assertFalse(self.define(name)['rejected'])
        out = self.define('Bass')
        self.assertIn('At most 3 new trackers a day', out['rejected'][0]['error'])
        self.assertFalse(self.define('Bass', source='web')['rejected'], 'the user is not capped')
        self.clock.advance(DAY)
        self.assertFalse(self.define('Violin')['rejected'])

    def test_at_most_forty_active(self):
        self.onboard()
        active = sum(1 for m in self.store.modules(actor('dev')) if m['status'] == 'active')
        for i in range(40 - active):
            self.assertFalse(self.define('Hobby %d' % i, source='web')['rejected'])
        self.assertIn('At most 40 active trackers', self.define('One More', source='web')['rejected'][0]['error'])

    def test_module_changes_are_audited(self):
        self.onboard()
        self.define('Guitar')
        self.store.set_module_status(actor('dev'), 'guitar', 'disabled')
        with self.store._tx() as db:
            rows = db.execute("SELECT source, action FROM module_history WHERE user_id='dev' AND module_id='guitar' ORDER BY seq").fetchall()
        self.assertEqual(rows, [('agent', 'create'), ('user', 'status')])

    def test_disable_keeps_history_and_refuses_new_logs(self):
        self.onboard()
        logged = self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')['applied'][0]
        self.store.set_module_status(actor('dev'), 'pushups', 'disabled')
        self.assertEqual({m['id']: m['status'] for m in self.store.modules(actor('dev'))}['pushups'], 'disabled')
        self.assertEqual([e['status'] for e in self.event_rows() if e['id'] == logged['id']], ['applied'])
        self.assertFalse(self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')['parsed'])
        out = self.store.apply_ops(actor('dev'), [dict(op='log_event', module='pushups', quantity=5)], 'agent')
        self.assertIn('disabled', out['rejected'][0]['error'])
        self.assertTrue(self.store.command(actor('dev'), 'hes enable push-ups').endswith('Push-ups enabled.'))

    def test_agent_cannot_re_enable_what_the_user_disabled(self):
        self.onboard()
        self.store.set_module_status(actor('dev'), 'pushups', 'disabled')
        self.store.apply_ops(actor('dev'), [dict(op='define_tracker', module=dict(id='pushups', name='Push-ups', kind='count', status='active'))], 'agent')
        self.assertEqual({m['id']: m['status'] for m in self.store.modules(actor('dev'))}['pushups'], 'disabled')

    def test_delete_removes_the_module_its_events_and_open_quests(self):
        self.onboard()
        logged = self.store.quick_log(actor('dev'), 'did 5 pushups', 'web')['applied'][0]
        before = self.store.profile(actor('dev'))
        self.store.delete_module(actor('dev'), 'pushups')
        self.assertNotIn('pushups', {m['id'] for m in self.store.modules(actor('dev'))})
        self.assertEqual([e['status'] for e in self.event_rows() if e['id'] == logged['id']], ['deleted'])
        self.assertNotIn('pushups', {m['key'] for m in self.store.missions(actor('dev'))['daily']})
        self.assertLessEqual(self.store.profile(actor('dev'))['power'], before['power'])
        with self.assertRaises(LookupError):
            self.store.delete_module(actor('dev'), 'pushups')

    def test_abstain_streak_grows_and_relapse_resets(self):
        self.onboard(habits_to_quit=['soda'])
        me = actor('dev')
        for d in range(3):
            out = self.store.quick_log(me, 'no soda today', 'whatsapp_self')
            self.assertEqual(out['applied'][0]['summary'], 'No Soda')
            if d < 2:
                self.clock.advance(DAY)
        soda = {m['id']: m for m in self.store.modules(me)}['abstain-soda']
        self.assertEqual((soda['summary']['streak'], soda['summary']['best'], soda['widget']), (3, 3, 'streak'))
        self.assertIn(dict(id='abstain-soda', name='No Soda', days=3), self.store.profile(me)['streaks'])
        self.clock.advance(DAY)
        out = self.store.quick_log(me, 'had a coke', 'whatsapp_self')
        self.assertEqual(out['applied'][0]['summary'], 'No Soda (relapse)')
        soda = {m['id']: m for m in self.store.modules(me)}['abstain-soda']
        self.assertEqual((soda['summary']['streak'], soda['summary']['best']), (0, 3))

    def test_same_day_duplicate_abstain_log_is_refused(self):
        self.onboard(habits_to_quit=['soda'])
        self.store.quick_log(actor('dev'), 'no soda today', 'whatsapp_self')
        out = self.store.quick_log(actor('dev'), 'no soda today', 'whatsapp_self')
        self.assertEqual(out['ack'], '[HES] No Soda is already logged today')
        self.assertEqual(sum(1 for e in self.event_rows() if e['module'] == 'abstain-soda'), 1)


if __name__ == '__main__':
    unittest.main()


class ModuleWeekTests(StoreCase):
    def test_modules_say_when_they_are_due_and_what_happened_each_day(self):
        self.onboard()
        self.store.quick_log(actor('dev'), 'did 20 pushups', 'web')
        self.clock.set(at(2026, 10, 28, 12))
        self.store.modules(actor('dev'))
        self.clock.set(at(2026, 10, 29, 12))
        self.store.quick_log(actor('dev'), 'did 8 pushups', 'web')
        mods = {m['id']: m for m in self.store.modules(actor('dev'))}
        push = mods['pushups']
        self.assertEqual(push['schedule'], 'Every day, by 4am (when your HES day ends)')
        self.assertEqual([w['state'] for w in push['week']][-3:], ['done', 'missed', 'open'])
        self.assertEqual(push['today_text'], 'Today: due by 4:00am tomorrow · 8 of 20 reps so far')
        self.assertEqual(mods['wake']['today_text'], 'Today: missed (it was due by 5:30am)')
        self.assertIn('wake-up target', mods['wake']['schedule'])
        self.assertEqual(mods['class_attendance']['schedule'], 'Class days: Mon, Tue, Wed')
        self.assertEqual((mods['reading']['schedule'], mods['reading']['today_text']), ('Whenever you do it (no daily quest)', 'Today: nothing logged yet'))
        self.assertEqual(len(push['week']), 7)
