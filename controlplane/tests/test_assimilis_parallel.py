"""AssimilisParallel: fair scheduling, safe workspace files, and the jail's settings."""
import base64
import json
import multiprocessing
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assimilis_parallel as parallel


def synthetic_google_message(label='fixture'):
    return dict(code='synthetic', verifier='v' * 50, client_id=label,
                client_secret='synthetic', redirect_uri='https://example.invalid/cb')


def exchange_process(root, label, pipe):
    def post(url, form):
        pipe.send('http-started')
        if not pipe.poll(10) or pipe.recv() != 'finish':
            raise RuntimeError('fixture coordination timed out')
        return 200, dict(access_token='synthetic', refresh_token='synthetic')
    try:
        result = parallel.google_exchange('acme', synthetic_google_message(label), Path(root), post)
        pipe.send(bool(result['ok']))
    finally:
        pipe.close()


def disconnect_process(root, pipe):
    pipe.send('started')
    pipe.send(bool(parallel.google_disconnect('acme', Path(root))['ok']))
    pipe.close()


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
    def test_failed_second_publication_keeps_credentials_absent(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            replace = parallel.os.replace
            publications = []

            def fail_second(source, destination):
                if Path(destination).name in ('google_token.json', 'google_client_secret.json'):
                    publications.append(destination)
                    if len(publications) == 2:
                        raise OSError('synthetic write failure')
                return replace(source, destination)

            with patch.object(parallel.os, 'replace', fail_second):
                with self.assertRaises(OSError):
                    parallel.google_exchange('acme', synthetic_google_message(), state,
                        lambda url, form: (200, dict(access_token='synthetic', refresh_token='synthetic')))
            self.assertTrue(all(not path.exists() for path in parallel.google_files('acme', state)[1:]),
                            'a failed pair publication must not retain credentials')
            self.assertEqual(list(parallel.google_files('acme', state)[0].iterdir()), [])

    def start_exchange_process(self, root, label='fixture'):
        context = multiprocessing.get_context('spawn')
        parent, child = context.Pipe()
        process = context.Process(target=exchange_process, args=(root, label, child))
        process.start()
        child.close()
        self.addCleanup(parent.close)
        self.addCleanup(self.stop_process, process)
        self.assertTrue(parent.poll(10), 'exchange must reach synthetic HTTP')
        self.assertEqual(parent.recv(), 'http-started')
        return process, parent

    @staticmethod
    def stop_process(process):
        process.join(2)
        if process.is_alive():
            process.terminate()
            process.join(2)

    def test_separate_process_inflight_exchange_is_fenced_and_new_exchange_works(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            process, pipe = self.start_exchange_process(root)
            self.assertTrue(parallel.google_disconnect('acme', state)['ok'])
            pipe.send('finish')
            self.assertTrue(pipe.poll(10))
            self.assertFalse(pipe.recv(), 'a separate worker must observe persisted revocation')
            process.join(10)
            self.assertEqual(process.exitcode, 0)
            self.assertTrue(all(not path.exists() for path in parallel.google_files('acme', state)[1:]))
            process, pipe = self.start_exchange_process(root)
            pipe.send('finish')
            self.assertTrue(pipe.poll(10))
            self.assertTrue(pipe.recv(), 'a newly started exchange may connect after disconnect')
            process.join(10)
            self.assertEqual(process.exitcode, 0)
            self.assertTrue(parallel.google_status('acme', state)['connected'])

    def test_cross_process_disconnect_waits_for_workspace_commit_lock(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            context = multiprocessing.get_context('spawn')
            parent, child = context.Pipe()
            process = context.Process(target=disconnect_process, args=(root, child))
            self.addCleanup(parent.close)
            self.addCleanup(self.stop_process, process)
            with parallel.google_lock('acme', state):
                process.start()
                child.close()
                self.assertTrue(parent.poll(10))
                self.assertEqual(parent.recv(), 'started')
                self.assertFalse(parent.poll(0.2), 'disconnect must wait while another process holds the lock')
            self.assertTrue(parent.poll(10))
            self.assertTrue(parent.recv())
            process.join(10)
            self.assertEqual(process.exitcode, 0)

    def test_simultaneous_process_exchanges_publish_matching_private_files(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            workers = [self.start_exchange_process(root, label) for label in ('first', 'second')]
            for process, pipe in workers:
                pipe.send('finish')
            for process, pipe in workers:
                self.assertTrue(pipe.poll(10))
                self.assertTrue(pipe.recv())
                process.join(10)
                self.assertEqual(process.exitcode, 0)
            home, token_path, secret_path = parallel.google_files('acme', Path(root))
            token = json.loads(token_path.read_text())
            secret = json.loads(secret_path.read_text())['web']
            self.assertTrue(token['client_id'] == secret['client_id'], 'published pair must belong to one exchange')
            self.assertEqual(sorted(path.name for path in home.iterdir()),
                             ['google_client_secret.json', 'google_token.json'])
            for path in (token_path, secret_path):
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_threaded_inflight_exchanges_are_fenced_without_blocking_other_tenant(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            barrier = threading.Barrier(3)
            release = threading.Event()
            results = []
            errors = []

            def post(url, form):
                barrier.wait(5)
                if not release.wait(5):
                    raise RuntimeError('fixture coordination timed out')
                return 200, dict(access_token='synthetic', refresh_token='synthetic')

            def exchange():
                try:
                    results.append(parallel.google_exchange('acme', synthetic_google_message(), state, post)['ok'])
                except Exception as error:
                    errors.append(type(error).__name__)

            threads = [threading.Thread(target=exchange) for _ in range(2)]
            for thread in threads:
                thread.start()
            try:
                barrier.wait(5)
                other = parallel.google_exchange('other', synthetic_google_message(), state,
                    lambda url, form: (200, dict(access_token='synthetic', refresh_token='synthetic')))
                self.assertTrue(other['ok'])
                self.assertTrue(parallel.google_disconnect('acme', state)['ok'])
            finally:
                release.set()
                for thread in threads:
                    thread.join(10)
            self.assertEqual(errors, [])
            self.assertEqual(results, [False, False])
            self.assertFalse(parallel.google_status('acme', state)['connected'])
            self.assertTrue(parallel.google_status('other', state)['connected'])
            self.assertTrue(all(not path.exists() for path in parallel.google_files('acme', state)[1:]))

    def test_private_files_are_private_before_publication_even_with_open_umask(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            replace = parallel.os.replace
            observed = []

            def inspect(source, destination):
                observed.append(Path(source).stat().st_mode & 0o777)
                return replace(source, destination)

            previous = os.umask(0)
            try:
                with patch.object(parallel.os, 'replace', inspect):
                    parallel.google_exchange('acme', synthetic_google_message(), Path(root),
                        lambda url, form: (200, dict(access_token='synthetic', refresh_token='synthetic')))
                    parallel.google_disconnect('acme', Path(root))
            finally:
                os.umask(previous)
            self.assertEqual(observed, [0o600, 0o600, 0o600])

    def test_stale_exchange_cannot_overwrite_or_delete_a_new_connection(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)

            def post(url, form):
                parallel.google_disconnect('acme', state)
                fresh = parallel.google_exchange('acme', synthetic_google_message('fresh'), state,
                    lambda url, form: (200, dict(access_token='synthetic', refresh_token='synthetic')))
                self.assertTrue(fresh['ok'])
                return 200, dict(access_token='synthetic', refresh_token='synthetic')

            stale = parallel.google_exchange('acme', synthetic_google_message('stale'), state, post)
            self.assertFalse(stale['ok'])
            self.assertTrue(parallel.google_status('acme', state)['connected'])
            for path in parallel.google_files('acme', state)[1:]:
                content = json.loads(path.read_text())
                self.assertTrue(content.get('web', content)['client_id'] == 'fresh')

    def test_disconnect_inside_post_rejects_inflight_exchange(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            message = dict(code='synthetic', verifier='v' * 50, client_id='fixture',
                           client_secret='fixture', redirect_uri='https://example.invalid/cb')

            def post(url, form):
                self.assertTrue(parallel.google_disconnect('acme', state)['ok'])
                return 200, dict(access_token='synthetic', refresh_token='synthetic')

            result = parallel.google_exchange('acme', message, state, post)
            self.assertFalse(result['ok'], 'disconnect must fence the in-flight exchange')
            self.assertFalse(parallel.google_status('acme', state)['connected'])
            self.assertTrue(all(not path.exists() for path in parallel.google_files('acme', state)[1:]))

    def test_exchange_never_follows_predictable_temporary_symlinks(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            state = Path(root)
            home, token_path, secret_path = parallel.google_files('acme', state)
            home.mkdir(parents=True)
            victim = state / 'untouched'
            victim.write_text('unchanged')
            for path in (token_path, secret_path):
                path.with_suffix('.tmp').symlink_to(victim)
            message = dict(code='synthetic', verifier='v', client_id='fixture',
                           client_secret='fixture', redirect_uri='https://example.invalid/cb')
            result = parallel.google_exchange('acme', message, state,
                lambda url, form: (200, dict(access_token='synthetic', refresh_token='synthetic')))
            self.assertTrue(result['ok'])
            self.assertTrue(victim.read_text() == 'unchanged', 'predictable temp symlinks must not be followed')
            for path in (token_path, secret_path):
                self.assertFalse(path.is_symlink())
                self.assertEqual(path.stat().st_mode & 0o777, 0o600)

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


class OutboundTests(unittest.TestCase):
    """Sends the accounts service hands over because its sandbox cannot open connections."""

    def test_bridge_email_posts_gmail_send_and_reports_refusals(self):
        seen = []

        class Reply:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return self.body

        def post(request, timeout):
            seen.append((request.full_url, json.loads(request.data)))
            return Reply(b'{"ok": true, "result": {"sent": true}}')
        message = dict(transport='bridge', url='https://script.google.com/macros/s/x/exec', token='t', to='a@example.test', subject='S', body='B')
        self.assertEqual(parallel.send_email(message, post), dict(ok=True, error=None))
        self.assertEqual(seen[0][1], dict(token='t', action='gmail.send', args=dict(to='a@example.test', subject='S', body='B')))
        self.assertFalse(parallel.send_email(dict(message, url='https://evil.example/x'), post)['ok'])
        self.assertFalse(parallel.send_email(dict(message, to='a@example.test, b@example.test'), post)['ok'])
        self.assertEqual(parallel.send_email(message, lambda r, timeout: Reply(b'{"ok": false, "error": "quota"}')), dict(ok=False, error='quota'))
        def broken(request, timeout):
            raise OSError('network down')
        self.assertEqual(parallel.send_email(message, broken), dict(ok=False, error='network down'))

    def test_bridge_email_carries_a_pdf_and_catches_an_old_script(self):
        """World reports: the PDF goes to the Bridge; an old script that drops files is reported, not claimed sent."""
        seen = []

        class Reply:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return self.body

        pdf = dict(mimetype='application/pdf', data='JVBERi0=', filename='Report.pdf')
        message = dict(transport='bridge', url='https://script.google.com/macros/s/x/exec', token='t', to='a@example.test',
                       subject='S', body='B', attachments=[pdf])
        def new_script(request, timeout):
            seen.append(json.loads(request.data))
            return Reply(b'{"ok": true, "result": {"sent": true, "attached": 1}}')
        self.assertEqual(parallel.send_email(message, new_script), dict(ok=True, error=None))
        self.assertEqual(seen[0]['args']['attachments'], [pdf])
        old = parallel.send_email(message, lambda r, timeout: Reply(b'{"ok": true, "result": {"sent": true}}'))
        self.assertFalse(old['ok'])
        self.assertIn('Google Bridge script', old['error'])
        self.assertFalse(parallel.send_email(dict(message, attachments='x'), new_script)['ok'])

    def test_web_push_goes_only_to_public_push_services(self):
        posted = []
        message = dict(endpoint='https://fcm.googleapis.com/fcm/send/x', headers={'TTL': '3600', 'Authorization': 'vapid t=a, k=b'},
                       body=base64.b64encode(b'cipher').decode())
        ok = parallel.web_push(message, post=lambda e, h, b: posted.append((e, b)) or 201, check=lambda url: True)
        self.assertEqual((ok, posted), (dict(status=201), [('https://fcm.googleapis.com/fcm/send/x', b'cipher')]))
        self.assertEqual(parallel.web_push(message, post=lambda *a: 201, check=lambda url: False)['status'], 0)
        self.assertEqual(parallel.web_push(dict(message, headers={'Host': 'x'}), post=lambda *a: 201, check=lambda url: True)['status'], 0)
        self.assertFalse(parallel.public_https('https://127.0.0.1/x'))
        self.assertFalse(parallel.public_https('http://example.com/x'))
