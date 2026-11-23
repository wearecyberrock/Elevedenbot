"""Owner agent bridge with stand-in hermes, agy and claude programs."""
import json
import os
from pathlib import Path
import socket
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import owner_agent

FAKE = '''#!/usr/bin/env python3
import json, os, sys
name = os.path.basename(sys.argv[0])
with open(os.environ['AGENT_LOG'], 'a') as log: log.write(json.dumps([name] + sys.argv[1:]) + '\\n')
with open(os.environ['AGENT_LOG'] + '.env', 'a') as log:
    log.write(json.dumps(dict(engine=name, env={k: os.environ.get(k) for k in ('GOOGLE_BRIDGE_URL', 'GOOGLE_BRIDGE_TOKEN', 'HERMES_HOME', 'NOTION_API_KEY')})) + '\\n')
behaviour = json.loads(os.environ['AGENT_BEHAVIOUR']).get(name, 'ok')
if behaviour == 'billing': print('Billing or credits exhausted: add credits'); sys.exit(0)
if behaviour == 'crash': sys.exit(3)
print(name + ' answer')
'''


class OwnerAgentTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        bin_dir = self.root / 'bin'
        bin_dir.mkdir()
        for name in ('hermes', 'agy', 'claude'):
            (bin_dir / name).write_text(FAKE)
            (bin_dir / name).chmod(0o755)
        self.log = self.root / 'calls'
        self.env = {'PATH': str(bin_dir) + os.pathsep + os.environ['PATH'], 'AGENT_LOG': str(self.log)}

    def calls(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def turn(self, behaviour, **request):
        with mock.patch.dict(os.environ, dict(self.env, AGENT_BEHAVIOUR=json.dumps(behaviour))):
            return owner_agent.owner_turn(dict(dict(text='status?', who='SHAKIRCREATOR', history=[]), **request), str(self.root))

    def test_bridge_env_is_per_hermes_subprocess_with_existing_skill_command(self):
        bridge = dict(GOOGLE_BRIDGE_URL='https://script.google.com/fixture', GOOGLE_BRIDGE_TOKEN='fixture-secret')
        with mock.patch.dict(os.environ, HERMES_HOME='/existing/root-home'):
            before = dict(os.environ)
            self.assertTrue(self.turn({}, tool_env=dict(bridge, HERMES_HOME='/wrong', NOTION_API_KEY='do-not-inject'))['ok'])
            self.assertEqual(dict(os.environ), before)
        [record] = [json.loads(line) for line in Path(str(self.log) + '.env').read_text().splitlines()]
        self.assertEqual(record['env']['GOOGLE_BRIDGE_TOKEN'], bridge['GOOGLE_BRIDGE_TOKEN'])
        self.assertEqual(record['env']['GOOGLE_BRIDGE_URL'], bridge['GOOGLE_BRIDGE_URL'])
        self.assertEqual(record['env']['HERMES_HOME'], '/existing/root-home')
        self.assertNotEqual(record['env']['NOTION_API_KEY'], 'do-not-inject')
        prompt = self.calls()[0][2]
        skill = Path(owner_agent.__file__).resolve().parents[1] / 'organelle/channels/wahgwan/link/skills/assimilis/google-bridge'
        self.assertIn(str(skill / 'SKILL.md'), prompt)
        self.assertIn('python3 "' + str(skill / 'scripts/gbridge.py') + '" ACTION', prompt)
        self.assertTrue((skill / 'scripts/gbridge.py').is_file())
        self.assertNotIn(bridge['GOOGLE_BRIDGE_TOKEN'], prompt)
        self.assertNotIn(bridge['GOOGLE_BRIDGE_URL'], prompt)
        self.assertIn('never print', prompt)
        self.assertIn('changes need approval', prompt)

    def test_fallbacks_and_customers_never_receive_bridge_keys_even_if_inherited(self):
        bridge = dict(GOOGLE_BRIDGE_URL='https://script.google.com/fixture', GOOGLE_BRIDGE_TOKEN='fixture-secret')
        with mock.patch.dict(os.environ, dict(bridge, **self.env, AGENT_BEHAVIOUR='{}')):
            before = dict(os.environ)
            self.turn({'hermes': 'crash', 'agy': 'crash'}, tool_env=bridge, act=True)
            self.turn({})  # Admin/legacy owner request has no creator-authorized payload.
            owner_agent.customer_turn(dict(system='Be friendly.', messages=[dict(role='user', text='Hi')], tool_env=bridge),
                                      str(self.root), str(self.root / 'no-mcp.json'))
            self.assertEqual(dict(os.environ), before)
        records = [json.loads(line) for line in Path(str(self.log) + '.env').read_text().splitlines()]
        self.assertEqual([r['engine'] for r in records], ['hermes', 'agy', 'claude', 'hermes', 'claude'])
        self.assertEqual(records[0]['env']['GOOGLE_BRIDGE_TOKEN'], bridge['GOOGLE_BRIDGE_TOKEN'])
        for record in records[1:]:
            for key in bridge:
                self.assertIsNone(record['env'][key])
        for call in self.calls()[1:]:
            self.assertNotIn(str(owner_agent.BRIDGE_SKILL), call[2])

    def test_partial_bridge_does_not_inject_or_advertise_a_connection(self):
        for value in (None, [], dict(GOOGLE_BRIDGE_TOKEN='partial'), dict(GOOGLE_BRIDGE_URL=123, GOOGLE_BRIDGE_TOKEN='token')):
            self.turn({}, tool_env=value)
        for record in [json.loads(line) for line in Path(str(self.log) + '.env').read_text().splitlines()]:
            self.assertIsNone(record['env']['GOOGLE_BRIDGE_TOKEN'])
            self.assertIsNone(record['env']['GOOGLE_BRIDGE_URL'])
        for call in self.calls():
            self.assertNotIn(str(owner_agent.BRIDGE_SKILL), call[2])

    def test_order_is_hermes_then_agy_then_claude(self):
        self.assertEqual(self.turn({}), dict(ok=True, text='hermes answer', engine='hermes', failed=[]))
        result = self.turn({'hermes': 'billing', 'agy': 'crash'})
        self.assertEqual((result['engine'], result['text']), ('claude', 'claude answer'))
        self.assertEqual([f.split(':')[0] for f in result['failed']], ['hermes', 'agy'], 'a Hermes billing message with exit 0 is a failure')
        self.assertFalse(self.turn({'hermes': 'crash', 'agy': 'crash', 'claude': 'crash'})['ok'])

    def test_tools_with_permission_only_after_approval(self):
        self.turn({'hermes': 'crash', 'agy': 'crash'})
        self.turn({'hermes': 'crash', 'agy': 'crash'}, act=True)
        claude = [c for c in self.calls() if c[0] == 'claude']
        self.assertNotIn('--dangerously-skip-permissions', claude[0])
        self.assertIn('--dangerously-skip-permissions', claude[1])
        self.assertIn('approved this request', claude[1][2])

    def test_customer_turns_run_claude_with_no_tools_or_mcp(self):
        with mock.patch.dict(os.environ, dict(self.env, AGENT_BEHAVIOUR='{}')):
            result = owner_agent.customer_turn(dict(system='Be friendly.', messages=[dict(role='user', text='Hi')]), str(self.root),
                                               str(self.root / 'no-mcp.json'))
        self.assertEqual(result, dict(ok=True, text='claude answer', engine='claude'))
        [call] = self.calls()
        self.assertEqual(call[0], 'claude')
        self.assertEqual(call[call.index('--tools') + 1], '')
        self.assertIn('--strict-mcp-config', call)
        self.assertNotIn('--dangerously-skip-permissions', call)

    def test_owner_turn_includes_remembered_and_memory_prompt(self):
        res = self.turn({}, remembered='What you remember:\nShakir likes red #always', memory_prompt='Use ```remember')
        self.assertTrue(res['ok'])
        prompt = self.calls()[0][2]
        self.assertIn('What you remember:\nShakir likes red #always', prompt)
        self.assertIn('Use ```remember', prompt)

    def test_bridge_answers_requests_over_the_socket(self):
        path = str(self.root / 'owner.sock')
        listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        listener.bind(path)
        listener.listen(1)
        with mock.patch.dict(os.environ, dict(self.env, AGENT_BEHAVIOUR='{}')):
            threading.Thread(target=owner_agent.serve, args=(path,), daemon=True).start()
            connection, _ = listener.accept()
            connection.settimeout(20)
            hello = connection.recv(4096)
            self.assertEqual(json.loads(hello), dict(type='hello', role='owner_agent'))
            connection.sendall(json.dumps(dict(type='owner_turn', req='r1', text='hi', who='me', history=[])).encode() + b'\n')
            reply = json.loads(connection.recv(65536))
        self.assertEqual((reply['type'], reply['req'], reply['ok'], reply['engine']), ('owner_done', 'r1', True, 'hermes'))
        connection.close()
        listener.close()


if __name__ == '__main__':
    unittest.main()
