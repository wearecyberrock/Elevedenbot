"""Offline validation of the real-probe verdict (never invokes a provider)."""
import ast
import sys
import unittest
from pathlib import Path

PROBE = Path(__file__).with_name('probe_subscription_agent.py')

class ProbeResultTests(unittest.TestCase):
    def checker(self):
        tree = ast.parse(PROBE.read_text())
        # Load only pure verdict functions; never import the operational probe.
        functions: list[ast.stmt] = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('assistant_reply_ok', 'require_assistant_reply')]
        self.assertEqual(len(functions), 2, 'Probe needs a pure, testable, fail-closed verdict')
        scope = {}
        exec(compile(ast.Module(body=functions, type_ignores=[]), str(PROBE), 'exec'), scope)
        return scope['require_assistant_reply']

    def test_prompt_tool_and_background_markers_cannot_pass(self):
        check = self.checker()
        for messages in ([], [{'role':'user','content':'SUBSCRIPTION_AGENT_OK'}], [{'role':'tool','content':'SUBSCRIPTION_AGENT_OK'}], [{'role':'assistant','content':'Provider failed'}], [{'role':'assistant','content':'SUBSCRIPTION_AGENT_OK','tool_calls':[{'id':'pending'}]}]):
            with self.assertRaises(SystemExit) as raised:
                check(messages)
            self.assertNotEqual(raised.exception.code, 0)

    def test_only_final_assistant_exact_text_passes(self):
        check = self.checker()
        self.assertTrue(check([{'role':'user','content':'Reply only SUBSCRIPTION_AGENT_OK'}, {'role':'assistant','content':' SUBSCRIPTION_AGENT_OK\n'}]))
        with self.assertRaises(SystemExit):
            check([{'role':'assistant','content':'SUBSCRIPTION_AGENT_OK'}, {'role':'assistant','content':'Subsequent failure'}])

if __name__ == '__main__':
    unittest.main()
