import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest

HELPER='/root/.local/bin/assimilis-root'
class RootShellTests(unittest.TestCase):
    def test_prepare_starts_plain_root_shell_once_without_switching_clients(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            socket=str(Path(temp)/'tmux.sock')
            env=dict(os.environ,OPENAI_API_KEY='disposable-do-not-inherit')
            command=[HELPER,'--socket',socket,'--prepare']
            try:
                first=subprocess.run(command,capture_output=True,text=True,env=env,timeout=10)
                self.assertEqual(first.returncode,0,first.stderr)
                pane=subprocess.check_output(['tmux','-S',socket,'display-message','-p','-t','assimilis-root:0.0','#{pane_id}'],text=True).strip()
                second=subprocess.run(command,capture_output=True,text=True,env=env,timeout=10)
                self.assertEqual(second.returncode,0,second.stderr)
                self.assertEqual(subprocess.check_output(['tmux','-S',socket,'display-message','-p','-t','assimilis-root:0.0','#{pane_id}'],text=True).strip(),pane)
                time.sleep(0.15)
                subprocess.run(['tmux','-S',socket,'send-keys','-t',pane,"printf 'ROOT_SHELL_CHECK uid=%s inherited_key=%s\\n' \"$(id -u)\" \"${OPENAI_API_KEY-unset}\"",'Enter'],check=True)
                time.sleep(0.15)
                output=subprocess.check_output(['tmux','-S',socket,'capture-pane','-p','-t',pane],text=True)
                self.assertIn('uid=0 inherited_key=unset',output)
                self.assertIn('root@',output)
                # Attach a disposable real terminal and exercise the actual switch,
                # never moving the owner's live client.
                import pty
                import signal
                subprocess.run(['tmux','-S',socket,'new-session','-d','-s','fixture-assistant','/bin/bash --noprofile --norc -i'],check=True)
                source=subprocess.check_output(['tmux','-S',socket,'display-message','-p','-t','fixture-assistant:0.0','#{pane_id}'],text=True).strip()
                child,master=pty.fork()
                if child==0:
                    clean=dict(env,TERM='xterm-256color')
                    clean.pop('TMUX',None);clean.pop('TMUX_PANE',None)
                    os.execve('/usr/bin/tmux',['tmux','-S',socket,'attach-session','-t','fixture-assistant'],clean)
                try:
                    deadline=time.monotonic()+3
                    clients=''
                    while time.monotonic()<deadline:
                        clients=subprocess.check_output(['tmux','-S',socket,'list-clients','-F','#{session_name}'],text=True).strip()
                        if clients=='fixture-assistant':break
                        time.sleep(0.05)
                    self.assertEqual(clients,'fixture-assistant')
                    switched=subprocess.run(['/root/.local/bin/root','--socket',socket],env=dict(env,TMUX_PANE=source),capture_output=True,text=True,timeout=5)
                    self.assertEqual(switched.returncode,0,switched.stderr)
                    self.assertEqual(subprocess.check_output(['tmux','-S',socket,'list-clients','-F','#{session_name}'],text=True).strip(),'assimilis-root')
                    subprocess.run(['tmux','-S',socket,'switch-client','-t','fixture-assistant'],check=True)
                    self.assertEqual(subprocess.check_output(['tmux','-S',socket,'list-clients','-F','#{session_name}'],text=True).strip(),'fixture-assistant')
                finally:
                    subprocess.run(['tmux','-S',socket,'kill-server'],capture_output=True)
                    os.close(master)
                    try:os.kill(child,signal.SIGTERM)
                    except ProcessLookupError:pass
                    os.waitpid(child,0)
            finally:subprocess.run(['tmux','-S',socket,'kill-server'],capture_output=True)

if __name__=='__main__':unittest.main()
