import os
from pathlib import Path
import subprocess
import unittest

class LauncherAccountTests(unittest.TestCase):
    def test_accounts_help_routes_without_creating_live_state(self):
        launcher=Path(os.environ.get('ASSIMILIS_LAUNCHER','/root/.local/bin/assimilis'))
        if not launcher.exists():self.skipTest('operator launcher is not installed here')
        result=subprocess.run([str(launcher),'accounts','--help'],capture_output=True,text=True,timeout=10)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertIn('init-creator',result.stdout)
        self.assertIn('revoke-invite',result.stdout)

if __name__=='__main__':unittest.main()
