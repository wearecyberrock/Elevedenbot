"""Owner-only isolated HackingTool launcher integration checks."""
import json
import os
from pathlib import Path
import pty
import select
import subprocess
import time
import unittest

LAUNCHER = Path(os.environ.get('HACKINGTOOL_SANDBOX_LAUNCHER','/usr/local/bin/hackingtool-sandbox'))

@unittest.skipUnless(LAUNCHER.is_file(), 'optional host hackingtool-sandbox launcher is not installed')
class LauncherTests(unittest.TestCase):
    def test_command_exists(self):
        self.assertTrue(LAUNCHER.is_file(), 'the UI command must exist')
        self.assertTrue(os.access(LAUNCHER, os.X_OK))

    def test_isolation(self):
        self.assertTrue(LAUNCHER.is_file(), 'launcher missing')
        r = subprocess.run([str(LAUNCHER), '--sandbox-check'], capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertNotEqual(d['uid'], 0)
        self.assertFalse(d['owner_readable'])
        self.assertFalse(d['network'])
        self.assertFalse(d['system_writable'])
        self.assertEqual(d['capabilities'], '0000000000000000')

    def test_real_tui_launch_and_quit(self):
        self.assertTrue(LAUNCHER.is_file(), 'launcher missing')
        master, slave = pty.openpty()
        p = subprocess.Popen([str(LAUNCHER)], stdin=slave, stdout=slave, stderr=slave, env={**os.environ, 'TERM':'xterm-256color'})
        os.close(slave)
        output = b''
        try:
            deadline = time.monotonic()+30
            while time.monotonic()<deadline:
                if select.select([master],[],[],.2)[0]:
                    try: output += os.read(master,65536)
                    except OSError: break
                if b'Information' in output: break
                if p.poll() is not None: break
            self.assertIn(b'Information',output,output[-4000:])
            os.write(master,b'/quit')
            deadline = time.monotonic()+15
            sent_enter = False
            while p.poll() is None and time.monotonic()<deadline:
                if select.select([master],[],[],.2)[0]:
                    try: output += os.read(master,65536)
                    except OSError: break
                if not sent_enter:
                    time.sleep(.3)
                    os.write(master,b'\r')
                    sent_enter = True
            p.wait(timeout=3)
            self.assertEqual(p.returncode,0,output[-4000:])
        finally:
            if p.poll() is None: p.terminate();p.wait(timeout=10)
            os.close(master)

if __name__ == '__main__': unittest.main()
