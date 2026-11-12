import importlib.util
from pathlib import Path
import unittest

# provision.py lives with the other host-side scripts in integration/hackingtool/.
PROVISION=Path(__file__).resolve().parents[2]/'integration'/'hackingtool'/'provision.py'
spec=importlib.util.spec_from_file_location('provision',PROVISION)
if spec is None or spec.loader is None:raise RuntimeError('Missing provision module')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)

class ToolboxPolicyTests(unittest.TestCase):
    def test_container_has_no_host_socket_devices_or_privileged_mode(self):
        args=mod.container_args('sha256:'+'1'*64)
        self.assertNotIn('--privileged',args);self.assertNotIn('--device',args)
        self.assertNotIn('--publish',args);self.assertNotIn('--network=host',args)
        mounts=[args[i+1] for i,v in enumerate(args) if v=='--mount']
        self.assertEqual(len(mounts),2)
        self.assertTrue(all(m.startswith('type=volume,') for m in mounts))
        self.assertIn('--cap-drop=ALL',args);self.assertIn('--security-opt=no-new-privileges:true',args)
        self.assertIn('--memory=1536m',args);self.assertIn('--pids-limit=256',args)
    def test_network_policy_is_scoped_to_our_bridge(self):
        rules=mod.forward_rules()
        self.assertTrue(all(r[:2]==['-i',mod.BRIDGE] for r in rules))
        self.assertTrue(any('169.254.0.0/16' in r for r in rules))
        self.assertTrue(any('10.0.0.0/8' in r for r in rules))
    def test_never_replaces_an_unowned_container(self):
        self.assertFalse(mod.owned({'Config':{'Labels':{}}}))
        self.assertTrue(mod.owned({'Config':{'Labels':{mod.LABEL:'1'}}}))

if __name__=='__main__':unittest.main()
