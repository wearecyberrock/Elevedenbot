"""AI dependency: 'do it for me' versus 'teach me' requests, as a sensor and a tracker."""
import unittest

from hes.sensors import ai_dependency
from hes.tests.helpers import StoreCase, actor


class ClassifyTests(unittest.TestCase):
    def test_delegate(self):
        for text in ('can you just write my COMP2140 report', 'Do my assignment for me', 'just give me the answers',
                     'write me an essay on slavery'):
            self.assertEqual(ai_dependency.classify(text)[0], 'delegate', text)

    def test_learn(self):
        for text in ('explain recursion to me', 'How do I reverse a linked list?', "I tried this but it fails, what's wrong with my loop",
                     'quiz me on COMP2130', 'give me a hint'):
            self.assertEqual(ai_dependency.classify(text)[0], 'learn', text)

    def test_neutral_and_mixed(self):
        self.assertEqual(ai_dependency.classify('what time is it in London'), ('neutral', 0.6))
        self.assertEqual(ai_dependency.classify(''), ('neutral', 0.5))
        self.assertEqual(ai_dependency.classify(None), ('neutral', 0.5))
        self.assertEqual(ai_dependency.classify('explain and write my essay'), ('learn', 0.6), 'a tie leans to learn')

    def test_share(self):
        self.assertEqual(ai_dependency.share([]), 0.0)
        self.assertEqual(ai_dependency.share(['delegate', 'learn', 'neutral', 'delegate']), 2 / 3)


class StoreAiTests(StoreCase):
    def ask(self, text, when, ref):
        self.store.observe('dev', dict(kind='agent_request', at=when, ref=ref, text=text))

    def test_requests_move_the_delegate_share(self):
        self.onboard()
        self.ask('can you just write my COMP2140 report', self.clock(), 'r1')
        self.ask('explain recursion to me', self.clock() + 60, 'r2')
        self.ask('explain recursion to me', self.clock() + 60, 'r2')  # the same message twice
        self.ask('[HES] Logged', self.clock() + 120, 'r3')
        events = [e for e in self.event_rows() if e['module'] == 'ai_dependency']
        self.assertEqual(sorted(e['data']['option'] for e in events), ['delegate', 'learn'])
        self.assertTrue(all(e['source'] == 'sensor' for e in events))
        mod = {m['id']: m for m in self.store.modules(actor('dev'))}['ai_dependency']
        self.assertEqual((mod['widget'], mod['summary']['delegate_share'], mod['summary']['requests']), ('split', 0.5, 2))

    def test_users_can_log_their_own_requests(self):
        self.onboard()
        out = self.store.apply_ops(actor('dev'), [dict(op='log_event', module='ai_dependency', option='learn')], 'web')
        self.assertEqual(out['applied'][0]['event']['quantity'], 1.0)


if __name__ == '__main__':
    unittest.main()
