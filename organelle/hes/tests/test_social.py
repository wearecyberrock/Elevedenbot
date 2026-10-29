"""Conversation-scoped reply detection using metadata, never contact bodies."""
import unittest
from hes.sensors.social import daily


class ReplyTrackingTests(unittest.TestCase):
    def test_incoming_and_outgoing_are_counted_separately(self):
        result = daily([(100, 'contact', 'a'), (160, 'own', 'a')])
        self.assertEqual(result['incoming_messages'], 1)
        self.assertEqual(result['outgoing_messages'], 1)
        self.assertEqual(result['replied_conversations'], 1)
        self.assertEqual(result['awaiting_reply_conversations'], 0)
        self.assertEqual(result['reply_median_min'], 1.0)

    def test_reply_to_another_number_does_not_clear_pending(self):
        result = daily([(100, 'contact', 'a'), (160, 'own', 'b')])
        self.assertEqual(result['replied_conversations'], 0)
        self.assertEqual(result['awaiting_reply_conversations'], 1)
        self.assertIsNone(result['reply_median_min'])

    def test_contact_burst_uses_first_message_and_counts_one_reply(self):
        result = daily([(100, 'contact', 'a'), (120, 'contact', 'a'),
                        (160, 'own', 'a'), (180, 'own', 'a'), (200, 'contact', 'a')])
        self.assertEqual(result['replied_conversations'], 1)
        self.assertEqual(result['awaiting_reply_conversations'], 1)
        self.assertEqual(result['reply_median_min'], 1.0)

    def test_zero_timestamp_is_not_lost(self):
        self.assertEqual(daily([(0, 'contact', 'a'), (60, 'contact', 'a'),
                                (120, 'own', 'a')])['reply_median_min'], 2.0)

    def test_long_reply_clears_pending_without_speed_score(self):
        result = daily([(100, 'contact', 'a'), (30000, 'own', 'a')])
        self.assertEqual(result['replied_conversations'], 1)
        self.assertEqual(result['awaiting_reply_conversations'], 0)
        self.assertIsNone(result['reply_median_min'])

    def test_empty_input(self):
        result = daily([])
        for key in ('incoming_messages', 'outgoing_messages', 'replied_conversations',
                    'awaiting_reply_conversations'):
            self.assertEqual(result[key], 0)


if __name__ == '__main__':
    unittest.main()
