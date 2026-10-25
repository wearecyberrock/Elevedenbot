"""Stdlib validation tests; never import quarantined engine on host."""
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent

def load():
    path = ROOT / 'tenant_worker.py'
    if not path.exists():
        return None
    spec = importlib.util.spec_from_file_location('tenant_worker', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

class Validation(unittest.TestCase):
    def test_missing_policy_fails_closed(self):
        worker = load()
        self.assertIsNotNone(worker, 'bounded worker implementation missing')
        with self.assertRaisesRegex(worker.Rejected, '^POLICY_REQUIRED$'):
            worker.validate_job({}, None)

    def test_strict_job_and_separate_policy(self):
        worker = load()
        job = {'tenant_id':'a','context_id':'c','request_id':'r','model':'fixture-a',
               'provider':'custom','base_url':'http://127.0.0.1:8080/v1',
               'api_key':'fixture-only-key','context_text':'approved context',
               'history':[{'role':'user','content':'old'},{'role':'assistant','content':'previous'}],
               'prompt':'hello'}
        policy = {'version':1,'broker_base_url':job['base_url'],'models':['fixture-a']}
        self.assertEqual(worker.validate_job(job, policy), job)
        for change in ({'tools':[]}, {'base_url':'http://evil/v1'}, {'provider':'openai'},
                       {'api_key':''}, {'history':[{'role':'system','content':'bad'}]},
                       {'prompt':'x'*32769}, {'tenant_id':'../root'}):
            with self.subTest(change=list(change)):
                with self.assertRaises(worker.Rejected):
                    worker.validate_job(job | change, policy)

    def test_stdio_no_policy_is_sanitized(self):
        import subprocess, sys, json
        result = subprocess.run([sys.executable,'-B',str(ROOT/'tenant_worker.py')],
                                input='{"api_key":"DO-NOT-LEAK"}',text=True,capture_output=True)
        self.assertEqual(json.loads(result.stdout), {'status':'error','code':'POLICY_REQUIRED'})
        self.assertEqual(result.stderr, '')

if __name__ == '__main__':
    unittest.main()
