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
