"""Explicit live tests for the owner's dedicated toolbox only."""
import json
import os
import pty
import select
import subprocess
import time
import unittest

NAME='assimilis-hackingtools'

def interact(args,ready,keys):
    master,slave=pty.openpty();out=b''
    p=subprocess.Popen(args,stdin=slave,stdout=slave,stderr=slave,env={**os.environ,'TERM':'xterm-256color'})
    os.close(slave)
    try:
        deadline=time.monotonic()+25
        while time.monotonic()<deadline and ready not in out:
            if select.select([master],[],[],.1)[0]:
                try:out+=os.read(master,65536)
                except OSError:break
            if p.poll() is not None:break
        if ready not in out:raise AssertionError(out[-5000:])
        for chunk in keys:
            os.write(master,chunk);time.sleep(.3)
        deadline=time.monotonic()+15
        while p.poll() is None and time.monotonic()<deadline:
            if select.select([master],[],[],.1)[0]:
                try:out+=os.read(master,65536)
                except OSError:break
        p.wait(timeout=2)
        while select.select([master],[],[],.1)[0]:
            try:out+=os.read(master,65536)
            except OSError:break
        if p.returncode:raise AssertionError(out[-5000:])
        return out
    finally:
        if p.poll() is None:p.terminate();p.wait(timeout=5)
        os.close(master)

@unittest.skipUnless(os.environ.get('ASSIMILIS_TOOLBOX_LIVE_TEST')=='1','explicit owner live-test opt-in required')
class LiveTests(unittest.TestCase):
    def test_actual_shell_accepts_typing(self):
        out=interact(['/usr/local/bin/hackingtools'],b'/workspace', [b"printf 'MANUAL_%s\\n' VERIFIED\r",b'exit\r'])
        self.assertIn(b'MANUAL_VERIFIED',out)
    def test_shell_survives_client_detachment(self):
        interact(['/usr/local/bin/hackingtools'],b'[toolbox]',[b'export AS_TOOLBOX_PERSIST=retained\r',b'\x02d'])
        out=interact(['/usr/local/bin/hackingtools'],b'[toolbox]',[b"printf 'PERSIST_%s\\n' \"$AS_TOOLBOX_PERSIST\"\r",b'exit\r'])
        self.assertIn(b'PERSIST_retained',out)
    def test_native_tui_accepts_keyboard_quit(self):
        interact(['/usr/local/bin/hackingtools','--tui'],b'Information',[b'/quit',b'\r'])
    def test_actual_per_tool_install_run_menu(self):
        out=interact(['/usr/local/bin/hackingtools','--tool','information_gathering.Subfinder'],b'Options',[b'99\r'])
        self.assertIn(b'Install',out);self.assertIn(b'Run',out)
    def test_internet_and_containment(self):
        info=json.loads(subprocess.check_output(['docker','container','inspect',NAME]))[0]
        self.assertFalse(info['HostConfig']['Privileged'])
        self.assertEqual(len(info['Mounts']),2);self.assertTrue(all(m['Type']=='volume' for m in info['Mounts']))
        self.assertFalse(info['HostConfig']['PortBindings'])
        text=subprocess.check_output(['docker','exec',NAME,'curl','-sS','--max-time','15','https://example.com/'],text=True)
        self.assertIn('Example Domain',text)
        check="import os,json,socket;s=socket.socket();s.settimeout(2);print(json.dumps(dict(owner=os.path.exists('/root/.hermes'),socket=os.path.exists('/var/run/docker.sock'),metadata=s.connect_ex(('169.254.169.254',80)))))"
        status=json.loads(subprocess.check_output(['docker','exec',NAME,'python3','-c',check]))
        self.assertFalse(status['owner']);self.assertFalse(status['socket']);self.assertNotEqual(status['metadata'],0)

if __name__=='__main__':unittest.main()
