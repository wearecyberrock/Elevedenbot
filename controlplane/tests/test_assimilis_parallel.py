"""AssimilisParallel: fair scheduling, safe workspace files, and the jail's settings."""
import base64
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assimilis_parallel as parallel


class SchedulerTests(unittest.TestCase):
    def test_limit_and_round_robin_across_workspaces(self):
        order, running, peak, lock = [], [0], [0], threading.Lock()
        release = threading.Event()

        def run(tenant, item):
            with lock:
                running[0] += 1
                peak[0] = max(peak[0], running[0])
                order.append((tenant, item))
            release.wait(2)
            with lock:
                running[0] -= 1
        scheduler = parallel.Scheduler(2, run)
        for item in range(4):
            scheduler.submit('busy', item)
        scheduler.submit('quiet', 0)
        threading.Thread(target=scheduler.loop, daemon=True).start()
        time.sleep(0.3)
        self.assertEqual(peak[0], 2, 'never more than the limit at once')
        self.assertIn(('quiet', 0), order, 'a quiet workspace is not stuck behind a busy one')
        release.set()
        deadline = time.time() + 5
        while len(order) < 5 and time.time() < deadline:
            time.sleep(0.02)
        self.assertEqual(len(order), 5)


class FileTests(unittest.TestCase):
    def test_only_plain_files_in_the_workspace_are_returned(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            workspace = Path(root, 'acme', 'workspace')
            workspace.mkdir(parents=True)
            (workspace / 'Spending 2026.xlsx').write_bytes(b'PK sheet')
            (workspace / 'link').symlink_to('/etc/passwd')
            result = parallel.read_file('acme', 'Spending 2026.xlsx', Path(root))
            self.assertEqual((result['ok'], base64.b64decode(result['data'])), (True, b'PK sheet'))
            for tenant, name in (('acme', '../acme/workspace/x'), ('acme', 'link'), ('../etc', 'passwd'), ('acme', '.'), ('Acme', 'x')):
                self.assertFalse(parallel.read_file(tenant, name, Path(root))['ok'], (tenant, name))


class GoogleTests(unittest.TestCase):
    def test_exchange_writes_the_token_only_into_the_workspace_home(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            calls = []
            post = lambda url, form: calls.append((url, form)) or (200, dict(access_token='at', refresh_token='rt', expires_in=3600,
                                                                               scope='openid https://www.googleapis.com/auth/drive.file'))
            message = dict(code='c0de', verifier='v' * 50, client_id='cid', client_secret='csecret', redirect_uri='https://x/cb')
            result = parallel.google_exchange('acme', message, Path(root), post)
            self.assertEqual(result['ok'], True)
            self.assertEqual((calls[0][1]['code_verifier'], calls[0][1]['grant_type']), ('v' * 50, 'authorization_code'))
            token = json.loads(Path(root, 'acme', 'hermes', 'google_token.json').read_text())
            self.assertEqual((token['refresh_token'], token['client_id'], token['token_uri']), ('rt', 'cid', parallel.GOOGLE_TOKEN_URL))
            self.assertEqual(Path(root, 'acme', 'hermes', 'google_token.json').stat().st_mode & 0o777, 0o600)
            self.assertEqual(parallel.google_status('acme', Path(root))['connected'], True)
            self.assertEqual(parallel.google_status('other', Path(root))['connected'], False)
            parallel.google_disconnect('acme', Path(root))
            self.assertEqual(parallel.google_status('acme', Path(root))['connected'], False)
            denied = parallel.google_exchange('acme', message, Path(root), lambda url, form: (400, {}))
            self.assertEqual(denied['ok'], False)
            self.assertFalse(parallel.google_exchange('../x', message, Path(root), post)['ok'])

    def test_clawlink_status_reads_the_saved_key_and_steps_run_in_the_workspace_jail(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            self.assertEqual(parallel.clawlink('acme', dict(action='status'), state=Path(root)), dict(ok=True, connected=False))
            Path(root, 'acme').mkdir()
            Path(root, 'acme', 'clawlink.json').write_text('{}')
            self.assertEqual(parallel.clawlink('acme', dict(action='status'), state=Path(root))['connected'], True)
            self.assertEqual(parallel.clawlink('other', dict(action='status'), state=Path(root))['connected'], False)
        seen = []
        def command(tenant, memory, seconds, script):
            seen.append((tenant, script))
            return ['/bin/sh', '-c', 'cat >/dev/null; echo \'{"ok": true, "url": "https://claw-link.dev/hermes/approve/x"}\'']
        self.assertEqual(parallel.clawlink('acme', dict(action='begin', extra='ignored'), command=command)['url'], 'https://claw-link.dev/hermes/approve/x')
        self.assertEqual(seen, [('acme', parallel.CLAWLINK)])
        self.assertFalse(parallel.clawlink('../x', dict(action='begin'), command=command)['ok'])
        self.assertFalse(parallel.clawlink('acme', dict(action='rm'), command=command)['ok'])
        self.assertEqual(len(seen), 1)


class JailTests(unittest.TestCase):
    def test_jail_hides_owner_state_and_blocks_local_services(self):
        command = parallel.jail('burmonte')
        joined = ' '.join(command)
        for needle in ('DynamicUser=yes', 'StateDirectory=assimilis-tenants/burmonte', 'ProtectSystem=strict', 'ProtectHome=yes',
                       'NoNewPrivileges=yes', '-/var/lib/assimilis-controlplane', '-/run/assimilis-wahgwan-link', '-/root',
                       'IPAddressAllow=127.0.0.53/32', 'MemoryMax=', 'RuntimeMaxSec='):
            self.assertIn(needle, joined)
        self.assertIn('127.0.0.0/8', command[command.index('-p', command.index('IPAddressDeny=' + parallel.PRIVATE_NETS) - 1) + 1])


class ServeTests(unittest.TestCase):
    def test_turns_and_files_over_the_socket(self):
        import socket
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            path = str(Path(root, 'agents.sock'))
            listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            listener.bind(path)
            listener.listen(1)
            seen = []
            runner = lambda tenant, job: seen.append((tenant, job['text'])) or dict(ok=True, text='done', files=['a.pdf'])
            threading.Thread(target=parallel.serve, args=(path, 2, runner), daemon=True).start()
            connection, _ = listener.accept()
            connection.settimeout(10)
            self.assertEqual(json.loads(connection.recv(4096))['role'], 'assimilis_parallel')
            connection.sendall(json.dumps(dict(type='agent_turn', req='r1', tenant='acme', job=dict(text='make a pdf'))).encode() + b'\n')
            connection.sendall(json.dumps(dict(type='agent_turn', req='bad', tenant='../x', job=dict(text='x'))).encode() + b'\n')
            reply = json.loads(connection.recv(65536))
            self.assertEqual((reply['type'], reply['req'], reply['result']['files']), ('agent_done', 'r1', ['a.pdf']))
            self.assertEqual(seen, [('acme', 'make a pdf')], 'an invalid workspace id is never run')
            connection.close()
            listener.close()


if __name__ == '__main__':
    unittest.main()
