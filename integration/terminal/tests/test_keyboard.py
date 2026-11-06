"""Exercise real terminal bytes against an isolated tmux client."""
import os
from pathlib import Path
import pty
import select
import signal
import subprocess
import tempfile
import time
import unittest

KEYMAP = Path(__file__).resolve().parents[1] / 'keyboard.tmux.conf'


class KeyboardTests(unittest.TestCase):
    def test_function_keys_and_prefix_fallbacks(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            socket = str(Path(temp) / 'tmux.sock')
            def tmux(*args):
                return subprocess.check_output(['tmux', '-S', socket, *args], text=True).strip()
            for name in ('eden', 'eden-agents', 'assimilis', 'assimilis-root'):
                tmux('new-session', '-d', '-s', name, '/bin/bash --noprofile --norc -i')
            tmux('source-file', str(KEYMAP))
            child, master = pty.fork()
            if child == 0:
                env = dict(os.environ, TERM='xterm-256color')
                env.pop('TMUX', None)
                os.execve('/usr/bin/tmux', ['tmux', '-S', socket, 'attach-session', '-t', 'assimilis-root'], env)
            def drain():
                end = time.monotonic() + 0.25
                while time.monotonic() < end:
                    if select.select([master], [], [], 0.03)[0]:
                        try:
                            os.read(master, 65536)
                        except OSError as error:
                            if error.errno == 5:  # tmux detached and closed the PTY
                                return
                            raise
            try:
                drain()
                for label, sequence in [('SS3', b'\x1bOS'), ('CSI', b'\x1b[14~'), ('Kitty', b'\x1b[57367u'), ('prefix', b'\x02' + b'4')]:
                    with self.subTest(encoding=label):
                        tmux('switch-client', '-t', 'assimilis-root')
                        drain()
                        if label == 'prefix':
                            os.write(master, b'\x02')
                            drain()
                            self.assertEqual(tmux('list-clients', '-F', '#{client_key_table}'), 'prefix')
                            sequence = b'4'
                        os.write(master, sequence)
                        drain()
                        self.assertEqual(tmux('list-clients', '-F', '#{session_name}'), 'assimilis')
                os.write(master, b'\x1bOQ')
                drain()
                os.write(master, b'w')
                drain()
                self.assertEqual(tmux('list-clients', '-F', '#{session_name}'), 'eden-agents')
                os.write(master, b'\x1b[17~')
                drain()
                self.assertEqual(tmux('display-message', '-p', '-t', 'eden-agents:0.0', '#{pane_in_mode}'), '1')
                os.write(master, b'q')
                drain()
                os.write(master, b'\x1b[21~')
                drain()
                self.assertEqual(tmux('list-clients', '-F', '#{session_name}'), '')
                self.assertEqual(tmux('display-message', '-p', '-t', 'assimilis:0.0', '#{pane_dead}'), '0')
            finally:
                subprocess.run(['tmux', '-S', socket, 'kill-server'], capture_output=True)
                os.close(master)
                try:
                    os.kill(child, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                os.waitpid(child, 0)
