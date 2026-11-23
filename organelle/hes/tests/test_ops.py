"""Agent ops through apply_ops, and the reply-block splitter that always strips."""
import unittest

from hes import agent, schema
from hes.tests.helpers import StoreCase, actor

SODA = dict(op='define_tracker', name='No Soda', kind='abstain_streak', habit='soda', reason="You said you're stopping soda",
            mission=dict(title='7 days without soda', target=7))


class SplitReplyTests(unittest.TestCase):
    def test_valid_block_is_stripped_and_parsed(self):
        text = 'Proud of you.\n\n```hes\n{"ops":[{"op":"log_event","module":"pushups","quantity":20}]}\n```\n'
        self.assertEqual(agent.split_reply(text), ('Proud of you.', [dict(op='log_event', module='pushups', quantity=20)], None))

    def test_no_block(self):
        self.assertEqual(agent.split_reply('Just chatting.'), ('Just chatting.', None, None))

    def test_invalid_json_is_still_stripped(self):
        clean, ops, err = agent.split_reply('Okay!\n```hes\n{"ops": [oops\n```')
        self.assertEqual((clean, ops), ('Okay!', None))
        self.assertIn('Invalid JSON', err)

    def test_unterminated_block_is_stripped(self):
        for text in ('Got it.\n```hes\n{"ops":[{"op":"query_stats"}]}', 'Got it.\n```hes', 'Got it. ```HES {"ops":[]'):
            clean, ops, err = agent.split_reply(text)
            self.assertEqual(clean, 'Got it.', text)
            self.assertIsNone(ops)
            self.assertEqual(err, 'Unterminated hes block')

    def test_closed_then_unterminated(self):
        clean, ops, err = agent.split_reply('A\n```hes\n{"ops":[]}\n```\nB\n```hes\n{"ops":')
        self.assertEqual((clean, ops, err), ('A\n\nB', None, 'Unterminated hes block'))

    def test_every_block_is_stripped_and_merged(self):
        text = 'One\n```hes\n{"ops":[{"op":"query_stats"}]}\n```\nTwo\n``` HES\n[{"op":"query_stats"}]\n```\nThree ```hes {"op":"query_stats"}```'
        clean, ops, err = agent.split_reply(text)
        self.assertEqual(clean, 'One\n\nTwo\n\nThree')
        self.assertEqual(len(ops), 3)
        self.assertIsNone(err)

    def test_wrong_shape_is_an_error_but_still_stripped(self):
        self.assertEqual(agent.split_reply('Hi\n```hes\n"text"\n```'), ('Hi', None, 'hes block must hold {"ops":[...]}'))

    def test_other_code_blocks_are_left_alone(self):
        text = 'Use this:\n```python\nprint(1)\n```'
        self.assertEqual(agent.split_reply(text), (text, None, None))

    def test_non_text(self):
        self.assertEqual(agent.split_reply(None), ('', None, 'Reply is not text'))

    def test_strip_mark(self):
        self.assertEqual(agent.strip_mark('[HES] Logged'), 'Logged')
        self.assertEqual(agent.strip_mark('Logged'), 'Logged')


class ValidateOpTests(unittest.TestCase):
    def test_ops_can_never_set_stats(self):
        for key in ('xp', 'level', 'stats', 'baseline', 'coins', 'rank'):
            with self.assertRaises(ValueError, msg=key):
                schema.validate_op({'op': 'log_event', 'module': 'pushups', key: 1}, 'agent')

    def test_system_ops_are_system_only(self):
        for op in (dict(op='assess', stat='flesh.combat', value=10), dict(op='set_flag', flag='teach_mode', value=False),
                   dict(op='adjust_target', key='pushups', factor=1.5)):
            with self.assertRaises(PermissionError):
                schema.validate_op(op, 'agent')
            schema.validate_op(op, 'system')

    def test_agents_cannot_propose_dailies(self):
        with self.assertRaises(ValueError):
            schema.validate_op(dict(op='propose_mission', type='daily', title='Do 500 push-ups'), 'agent')

    def test_unknown_and_malformed(self):
        for op in (dict(op='rm_rf'), dict(nope=1), 'log_event', dict(op='plan', title='x', date='tomorrow', start='10:00', end='11:00'),
                   dict(op='ai.request', **{'class': 'maybe'}), dict(op='quiz_result', topic='spelling', score=101)):
            with self.assertRaises((ValueError, PermissionError), msg=op):
                schema.validate_op(op, 'agent')

    def test_at_most_ten_ops(self):
        with self.assertRaises(ValueError):
            schema.ops_list([dict(op='query_stats')] * 11)
        self.assertEqual(len(schema.ops_list(dict(ops=[dict(op='query_stats')] * 10))), 10)


class ApplyOpsTests(StoreCase):
    def setUp(self):
        super().setUp()
        self.onboard()
        self.me = actor('dev')

    def test_stop_drinking_soda_creates_a_module_and_an_announcement(self):
        out = self.store.apply_ops(self.me, [SODA], 'owner_agent')
        self.assertFalse(out['rejected'])
        self.assertIn('New module unlocked: No Soda', out['announcements'])
        self.assertIn('New quest: 7 days without soda', [f['text'] for f in self.store.profile(self.me)['recent']] +
                      ['New quest: ' + out['applied'][0]['mission']['title']])
        m = out['applied'][0]['module']
        self.assertEqual((m['id'], m['kind'], m['created_by'], m['widget']), ('abstain-soda', 'abstain_streak', 'agent', 'streak'))
        self.assertIn('coke', m['aliases'])
        side = {x['id']: x for x in self.store.missions(self.me)['side']}
        self.assertEqual(side['m-abstain-soda-2026-10-27']['target'], 7)
        # The same statement again updates instead of duplicating.
        again = self.store.apply_ops(self.me, [SODA], 'owner_agent')
        self.assertIn('Tracker updated: No Soda', again['announcements'])
        self.assertEqual(sum(1 for x in self.store.modules(self.me) if x['id'] == 'abstain-soda'), 1)

    def test_agent_logs_apply_at_default_confidence(self):
        out = self.store.apply_ops(self.me, [dict(op='log_event', module='run', quantity=3, unit='km', at='06:15')], 'owner_agent')
        e = out['applied'][0]['event']
        self.assertEqual((e['status'], e['confidence'], e['quantity'], e['source']), ('applied', 0.85, 3.0, 'owner_agent'))

    def test_unsure_agent_logs_wait_for_confirmation(self):
        out = self.store.apply_ops(self.me, [dict(op='log_event', module='study', quantity=90, unit='min', confidence=0.4)], 'owner_agent')
        self.assertEqual(out['applied'][0]['event']['status'], 'pending_confirm')
        self.assertIn('Needs your confirmation: Study 90 min', out['announcements'])

    def test_bad_ops_are_rejected_one_by_one(self):
        out = self.store.apply_ops(self.me, [dict(op='log_event', module='pushups', quantity=10),
                                             dict(op='log_event', module='pushups', quantity=10, xp=500),
                                             dict(op='assess', stat='flesh.combat', value=20),
                                             dict(op='log_event', module='unicycle', quantity=1),
                                             dict(op='log_event', module='writing', quantity=90)], 'owner_agent')
        self.assertEqual(len(out['applied']), 1)
        errors = [r['error'] for r in out['rejected']]
        self.assertEqual(len(errors), 4)
        self.assertIn('Ops can never set baselines or stats directly', errors)
        self.assertIn('System-only op', errors)
        self.assertIn('No tracker called unicycle', errors)
        self.assertIn('Writing Quality is measured by a sensor', errors)

    def test_too_many_ops_is_refused_whole(self):
        with self.assertRaises(ValueError):
            self.store.apply_ops(self.me, [dict(op='query_stats')] * 11, 'owner_agent')

    def test_backlog_is_deduplicated_and_approvable(self):
        op = dict(op='add_backlog', title='Track laptop time (ActivityWatch)', kind='sensor', rationale='Doom-scroll on PC')
        first = self.store.apply_ops(self.me, [op], 'owner_agent')
        self.assertIn('Added to the Evolution backlog: Track laptop time (ActivityWatch)', first['announcements'])
        self.store.apply_ops(self.me, [dict(op, title='track laptop time (activitywatch)')], 'owner_agent')
        items = self.store.backlog(self.me)
        self.assertEqual(len(items), 1)
        self.assertEqual(self.store.approve_backlog(self.me, items[0]['id'])['status'], 'approved')
        with self.assertRaises(ValueError):
            self.store.approve_backlog(self.me, items[0]['id'])

    def test_query_stats_uses_display_names(self):
        out = self.store.apply_ops(self.me, [dict(op='query_stats', stats=['flesh.strength'])], 'owner_agent')
        self.assertEqual(list(out['applied'][0]['stats']), ['Strength'])
        self.assertEqual(out['applied'][0]['level'], 1)

    def test_ai_request_logs_to_the_dependency_tracker(self):
        out = self.store.apply_ops(self.me, [{'op': 'ai.request', 'class': 'delegate', 'topic': 'COMP2140 report'}], 'owner_agent')
        e = out['applied'][0]['event']
        self.assertEqual((e['module'], e['quantity'], e['summary']), ('ai_dependency', -1.0, 'AI Reliance: delegate'))

    def test_plan_and_checkin(self):
        out = self.store.apply_ops(self.me, [dict(op='plan', title='Study COMP2140', date='2026-10-27', start='19:00', end='20:30', module='study'),
                                             dict(op='checkin', at='21:00', text='Did you study?')], 'owner_agent')
        self.assertFalse(out['rejected'])
        plan = out['applied'][0]['mission']
        self.assertEqual((plan['type'], plan['target'], plan['unit']), ('plan', 90.0, 'min'))
        self.assertIn(plan['id'], {m['id'] for m in self.store.missions(self.me)['plans']})

    def test_integrity_incident_opens_a_redemption_quest(self):
        out = self.store.apply_ops(self.me, [dict(op='log_event', module='integrity', quantity=1, option='lie')], 'web')
        side = [m for m in self.store.missions(self.me)['side'] if m['type'] == 'redemption']
        self.assertEqual(len(side), 1)
        done = self.store.complete_mission(self.me, side[0]['id'])
        self.assertEqual(done['status'], 'done')
        self.assertIn('Honest One', self.store.profile(self.me)['titles'])
        self.assertTrue(out['applied'])


if __name__ == '__main__':
    unittest.main()
