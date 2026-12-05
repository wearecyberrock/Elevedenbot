"""Tests for Canvas AI Brains & PPU Router comms bridge."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import canvas_router


class CanvasRouterTests(unittest.TestCase):
    def test_classify_urgent_sla_escalation(self):
        cases = [
            'This is urgent, system is down!',
            'Need help ASAP, client waiting',
            'SLA breached >15m with no response',
            'Emergency outage on server'
        ]
        for text in cases:
            res = canvas_router.classify_inbound_turn(text, '+18763293677')
            self.assertEqual(res['intent'], 'Escalation', f'Failed on: {text}')
            self.assertEqual(res['sentiment'], 'Urgent')
            self.assertEqual(res['target_key'], 'urgent')
            self.assertEqual(res['brain_id'], 'obj-ai-q5lnna0n3')
            self.assertIn('Urgent Follow-Up Drafter', res['title'])

    def test_classify_support_troubleshooting(self):
        cases = [
            'I cannot log in, error 500',
            'Need support troubleshooting the bot',
            'How do I reset my account password?',
            'The webhook is broken and failing'
        ]
        for text in cases:
            res = canvas_router.classify_inbound_turn(text, '+18763293677')
            self.assertEqual(res['intent'], 'Support', f'Failed on: {text}')
            self.assertEqual(res['target_key'], 'support')
            self.assertEqual(res['brain_id'], 'obj-ai-6lxk6ajw1')
            self.assertIn('Support Resolver', res['title'])

    def test_classify_client_partnerships(self):
        cases = [
            'Inquiry regarding Burmonte client deliverables',
            'Jahtaria partnership meeting on Saturday',
            'Can you send the contract proposal for outreach?',
            'What is the pricing rate for brand partnership?'
        ]
        for text in cases:
            res = canvas_router.classify_inbound_turn(text, '+18763293677')
            self.assertEqual(res['intent'], 'Partnership', f'Failed on: {text}')
            self.assertEqual(res['target_key'], 'partnership')
            self.assertEqual(res['brain_id'], 'obj-ai-j8f3lqjw1')
            self.assertIn('Client Partnerships', res['title'])

    def test_classify_default_inquiry(self):
        cases = [
            'Hey',
            'Good afternoon Assimilis',
            'Checking status'
        ]
        for text in cases:
            res = canvas_router.classify_inbound_turn(text, 'SHAKIRCREATOR')
            self.assertEqual(res['intent'], 'Inquiry', f'Failed on: {text}')
            self.assertEqual(res['target_key'], 'triage')
            self.assertEqual(res['brain_id'], 'obj-ai-faqlrvjw1')

    def test_token_gate_history_bounds_length(self):
        huge_history = [
            {'role': 'user' if i % 2 == 0 else 'assistant', 'text': f'Turn {i}: ' + ('x' * 2000)}
            for i in range(30)
        ]
        bounded = canvas_router.token_gate_history(huge_history)
        self.assertLessEqual(len(bounded), canvas_router.MAX_CONTEXT_CHARS)
        # Verify turn count is capped
        lines = bounded.splitlines()
        self.assertLessEqual(len(lines), canvas_router.MAX_HISTORY_TURNS)

    def test_dispatch_bypasses_act_and_auto_turns(self):
        # Owner direct execution turns should bypass canvas router to execute full CLI tools
        msg_act = {'type': 'owner_turn', 'text': 'deploy updates', 'act': True}
        self.assertIsNone(canvas_router.dispatch_canvas_turn(msg_act, '/tmp', '/tmp/no-mcp.json'))

        msg_auto = {'type': 'owner_turn', 'text': 'git status', 'auto': True}
        self.assertIsNone(canvas_router.dispatch_canvas_turn(msg_auto, '/tmp', '/tmp/no-mcp.json'))

    def test_dispatch_routes_and_syncs_to_canvas(self):
        temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(temp_dir.cleanup)
        mock_canvas = Path(temp_dir.name) / 'default.json'
        sample_canvas = {
            'data': json.dumps({
                'objects': [
                    {'id': 'obj-ai-6lxk6ajw1', 'type': 'ai', 'title': '🧠 Support Resolver & SLA Agent', 'messages': []},
                    {'id': 'obj-ai-faqlrvjw1', 'type': 'ai', 'title': '🧠 Inbound Comms Triage & Intent Classifier', 'recLog': []}
                ],
                'wires': []
            })
        }
        mock_canvas.write_text(json.dumps(sample_canvas), encoding='utf-8')

        with mock.patch('canvas_router.CANVAS_PATH', mock_canvas), \
             mock.patch('canvas_router.execute_brain_inference', return_value=('Support response generated', None)):
            msg = {
                'type': 'customer_turn',
                'messages': [
                    {'sender': '+18763293677', 'role': 'user', 'text': 'Help with login issue please'}
                ]
            }
            res = canvas_router.dispatch_canvas_turn(msg, temp_dir.name, str(Path(temp_dir.name) / 'no-mcp.json'))
            self.assertIsNotNone(res)
            self.assertTrue(res['ok'])
            self.assertEqual(res['intent'], 'Support')
            self.assertIn('Support Resolver', res['engine'])
            self.assertEqual(res['text'], 'Support response generated')

            # Verify canvas state was updated
            updated_data = json.loads(mock_canvas.read_text(encoding='utf-8'))
            raw = json.loads(updated_data['data'])
            objs = {o['id']: o for o in raw['objects']}
            support_obj = objs['obj-ai-6lxk6ajw1']
            self.assertEqual(len(support_obj['messages']), 2)
            self.assertIn('Help with login issue please', support_obj['messages'][0]['content'])
            self.assertEqual(support_obj['messages'][1]['content'], 'Support response generated')

            triage_obj = objs['obj-ai-faqlrvjw1']
            self.assertEqual(len(triage_obj['recLog']), 1)
            self.assertIn('Routed to Support Resolver', triage_obj['recLog'][0]['detail'])


if __name__ == '__main__':
    unittest.main()
