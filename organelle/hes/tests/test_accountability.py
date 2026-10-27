"""Prompt-contract regressions, not claims of live model behaviour.

All store fixtures are temporary; the personality must not migrate or rescore data.
"""
import importlib
import unittest

from hes import agent
from hes.tests.helpers import StoreCase, actor


class AccountabilityContractTests(unittest.TestCase):
    def test_shared_instructions_include_personality_and_ops_contract(self):
        self.assertTrue(agent.HES_INSTRUCTIONS.startswith(agent.HES_ACCOUNTABILITY))
        self.assertIn('firm, supportive accountability', agent.HES_INSTRUCTIONS)
        self.assertIn('Ops (at most 10)', agent.HES_INSTRUCTIONS)
        self.assertIn('You can never set stats, XP, levels or baselines', agent.HES_INSTRUCTIONS)

    def test_judgement_is_supportive_and_commitments_are_not_invented(self):
        for rule in ('Judge choices directly', 'no shame', 'practical support',
                     'A suggested commitment is not an accepted commitment',
                     'never a measure of personal worth'):
            self.assertIn(rule, agent.HES_ACCOUNTABILITY)

    def test_passport_and_sleep_guidance_is_grounded(self):
        for rule in ('staying up before passport errands', 'challenge that choice clearly',
                     'preparing required documents and transport',
                     'Ask what time they must leave', 'Never invent sleep',
                     'Being online late is not proof of no sleep',
                     'do not log a plan as a completed event'):
            self.assertIn(rule, agent.HES_ACCOUNTABILITY)

    def test_consequences_require_evidence_and_existing_reversal(self):
        for rule in ('Only evidence-based, reversible consequences',
                     'existing correction/undo path', 'ask for confirmation if uncertain',
                     'Never invent punishments, deduct points yourself',
                     'Preserve all stats and history', 'not silent history edits',
                     'does not change scoring rules'):
            self.assertIn(rule, agent.HES_ACCOUNTABILITY)


class PersonalityPreservationTests(StoreCase):
    def test_loading_contract_and_reading_context_preserves_records(self):
        self.onboard()
        me = actor('dev')
        out = self.store.apply_ops(me, [dict(op='log_event', module='pushups', quantity=20)], 'owner_agent')
        self.assertFalse(out['rejected'])
        before = self.store.export(me)
        importlib.reload(agent)
        self.assertTrue(self.store.prompt_context(me))
        self.assertEqual(self.store.export(me), before)
        # Existing records also survive reopening with the updated contract loaded.
        self.assertEqual(self.open().export(me), before)
