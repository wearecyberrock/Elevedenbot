import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location('batch',Path(__file__).with_name('batch.py'))
if spec is None or spec.loader is None:raise RuntimeError('Missing batch module')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)

class BatchTests(unittest.TestCase):
    def test_target_substitution_is_literal_argv_not_shell(self):
        value='alpha; touch SHOULD_NOT_EXIST'
        self.assertEqual(mod.argv_for(['printf','%s','{target}'],value,1),['printf','%s',value])
    def test_parallel_limit_and_heavy_tool_caps(self):
        self.assertEqual(mod.parallel_for(10,'printf',[]),4)
        self.assertEqual(mod.parallel_for(4,'masscan',[{'executable':'masscan','defaultParallel':1}]),1)
    def test_missing_target_placeholder_is_rejected(self):
        with self.assertRaises(ValueError):mod.argv_for(['tool','--help'],'example.org',1)
    def test_inline_interpreter_code_is_not_a_target_template(self):
        for template in [['bash','-lc','echo {target}'],['python3','-Ic','print("{target}")']]:
            with self.assertRaises(ValueError):mod.argv_for(template,'literal',1)
    def test_targets_cannot_be_command_options(self):
        with self.assertRaises(ValueError):mod.argv_for(['tool','{target}'],'--dangerous-option',1)

if __name__=='__main__':unittest.main()
