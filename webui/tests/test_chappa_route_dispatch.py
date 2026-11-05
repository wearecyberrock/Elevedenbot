"""Exercise the real Chappa POST branch without booting the owner runtime.

Browser worker fixtures bypass api/routes.py, so they cannot catch a missing
WebUI route. Compile its actual branch and stub only the worker transport.
"""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from api import chappa_osint


class ChappaRouteDispatchTests(unittest.TestCase):
    @staticmethod
    def dispatch(path, body):
        source = Path(__file__).resolve().parents[1] / 'api' / 'routes.py'
        tree = ast.parse(source.read_text())
        branch = next(
            node for node in ast.walk(tree)
            if isinstance(node, ast.If)
            and '/api/assimilis/chappa/nose/' in ast.unparse(node.test)
        )
        wrapper = ast.FunctionDef(
            name='dispatch', args=ast.arguments(posonlyargs=[], args=[],
                kwonlyargs=[], kw_defaults=[], defaults=[]),
            body=[branch, ast.Return(value=ast.Constant(None))],
            decorator_list=[],
        )
        module = ast.fix_missing_locations(ast.Module(body=[wrapper], type_ignores=[]))
        namespace = {'parsed': SimpleNamespace(path=path), 'body': body,
                     'handler': object(), 'j': lambda handler, result: result}
        exec(compile(module, str(source), 'exec'), namespace)
        return namespace['dispatch']()

    def test_all_supported_investigation_actions_reach_the_fixed_worker(self):
        for action in sorted(chappa_osint.ACTIONS):
            with self.subTest(action=action):
                payload = {'caseId': 'isolated-route-fixture'}
                with patch.object(chappa_osint, '_request', return_value={'ok': True}) as request:
                    result = self.dispatch('/api/assimilis/chappa/nose/' + action, payload)
                self.assertEqual(result, {'ok': True}, action + ' missing from WebUI dispatch')
                request.assert_called_once_with('POST', '/' + action, payload)

    def test_unknown_actions_are_not_forwarded(self):
        for action in ('execute', 'shell', 'investigateMany/extra', '../scan'):
            with self.subTest(action=action):
                with patch.object(chappa_osint, '_request') as request:
                    self.assertIsNone(self.dispatch('/api/assimilis/chappa/nose/' + action, {}))
                request.assert_not_called()


if __name__ == '__main__':
    unittest.main()
