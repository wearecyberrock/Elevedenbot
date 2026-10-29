"""Native workspace contracts; opt-in real systemd test uses disposable identities only."""
import importlib.util
from pathlib import Path
import unittest
import os
import json
import socket
import http.client
import subprocess
import uuid


def request(path, target, principal=None, *, method='GET', body=None):
    connection = http.client.HTTPConnection('localhost', timeout=10)
    connection.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    connection.sock.settimeout(10)
    connection.sock.connect(path)
    headers = {'Host': 'elevedenbot.tech', 'X-Forwarded-Proto': 'https'}
    if principal:
        headers['X-Assimilis-Client'] = principal
    if body is not None:
        headers['Content-Type'] = 'application/json'
        # Direct root-broker API probe, not a browser CSRF proof. Browser writes
        # need a broker-owned native cookie jar (incoming cookies stay stripped).
    connection.request(method, target, body=json.dumps(body) if body is not None else None, headers=headers)
    response = connection.getresponse()
    status, body = response.status, response.read()
    connection.close()
    return status, body

MODULE = Path('/opt/assimilis/controlplane/native_workspace.py')


def load():
    spec = importlib.util.spec_from_file_location('native_workspace', MODULE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class IdentityTests(unittest.TestCase):
    def test_identifiers_are_stable_opaque_and_path_safe(self):
        self.assertTrue(MODULE.exists(), 'native worker launcher must exist')
        m = load()
        a = m.worker_id('canonical-user-123')
        self.assertRegex(a, r'^nw-[0-9a-f]{64}$')
        self.assertEqual(a, m.worker_id('canonical-user-123'))
        self.assertNotEqual(a, m.worker_id('canonical-user-124'))
        self.assertNotIn('canonical', a)
        for invalid in ('', ' ', '../root', '/root', 'a\x00b', 'x\ny', None, 12, 'a'*257):
            with self.subTest(invalid=repr(invalid)), self.assertRaises(ValueError):
                m.worker_id(invalid)


class NativeWorkerTests(unittest.TestCase):
    @unittest.skipUnless(os.getenv('ASSIMILIS_NATIVE_SYSTEMD_PROBE') == '1', 'explicit disposable systemd opt-in required')
    def test_native_health_html_and_os_containment(self):
        m = load()
        self.assertTrue(callable(getattr(m, 'ensure_worker', None)), 'real native worker launcher is required')
        principal = 'disposable-native-' + uuid.uuid4().hex
        wid = m.worker_id(principal)
        try:
            path = m.ensure_worker(principal)
            self.assertEqual(path, '/run/assimilis-native-' + wid + '/http.sock')
            status, body = request(path, '/health', principal)
            self.assertEqual(status, 200, body[:500])
            print('NATIVE_HEALTH', status, body[:500].decode(errors='replace'))
            status, body = request(path, '/', principal)
            self.assertEqual(status, 200, body[:500])
            self.assertIn(b'<html', body.lower())
            self.assertIn(b'ui.js', body)
            print('NATIVE_HTML', status, 'bytes', len(body))
            status, script = request(path, '/static/ui.js', principal)
            self.assertEqual(status, 200)
            self.assertEqual(script, Path('/opt/assimilis/webui/static/ui.js').read_bytes())
            print('NATIVE_SCRIPT', status, 'same ui.js bytes', len(script))
            status, body = request(path, '/api/sessions', principal)
            self.assertEqual(status, 200, body[:500])
            print('NATIVE_SESSIONS', status, body[:300].decode(errors='replace'))
            status, body = request(path, '/api/sessions')
            self.assertIn(status, (401, 403))
            evidence = json.loads((m.state_path(wid) / 'containment.json').read_text())
            self.assertTrue(evidence.get('shared_credentials_unavailable'), 'shared .envrc/.npmrc must be OS-inaccessible')
            self.assertNotEqual(evidence['uid'], 0)
            for key in ('source_write_denied', 'engine_write_denied', 'owner_unavailable',
                        'other_tenants_unavailable', 'loopback_denied', 'private_denied', 'dns_ok', 'public_ok'):
                self.assertTrue(evidence[key], (key, evidence))
            self.assertIn(evidence.get('loopback_denial'), ('PermissionError:1', 'PermissionError:13', 'TimeoutError:None'))
            self.assertTrue(evidence.get('engine_imported'), evidence.get('engine_import_error', 'engine import gate missing'))
            self.assertIn(evidence.get('source_write_errno'), (13, 30))
            self.assertIn(evidence.get('engine_write_errno'), (13, 30))
            print('CONTAINMENT', json.dumps(evidence, sort_keys=True))
            uid = evidence['uid']
            def drop_to_worker_uid():
                os.setgroups([])
                os.setgid(uid)
                os.setuid(uid)
            reject_probe = (
                "import socket,sys; s=socket.socket(socket.AF_UNIX); s.settimeout(2); "
                "s.connect(sys.argv[1]); "
                "s.sendall(b'GET /health HTTP/1.0\\r\\nHost: elevedenbot.tech\\r\\n\\r\\n'); "
                "data=s.recv(1024); sys.exit(0 if not data else 5)"
            )
            rejected = subprocess.run(['/usr/bin/python3', '-I', '-c', reject_probe, path],
                                      preexec_fn=drop_to_worker_uid, cwd='/', env={'HOME': '/nonexistent'},
                                      capture_output=True, text=True)
            self.assertNotEqual(rejected.returncode, 5, 'worker UID must not receive HTTP over its own trusted socket')
            self.assertTrue(rejected.returncode == 0 or any(e in rejected.stderr for e in ('ConnectionResetError', 'BrokenPipeError')), rejected.stderr)
            print('UNIX_PEERCRED', 'same worker UID rejected; root broker served')
            cli = subprocess.run(['python3', str(MODULE), 'ensure', principal], capture_output=True, text=True, check=True)
            self.assertEqual(json.loads(cli.stdout), {'socket': path})
            self.assertEqual(len(cli.stdout.splitlines()), 1)
            self.assertEqual(m.ensure_worker(principal), path)
        finally:
            m.stop_worker(principal, purge=True)


    @unittest.skipUnless(os.getenv('ASSIMILIS_NATIVE_SYSTEMD_PROBE') == '1', 'explicit disposable systemd opt-in required')
    def test_native_session_persistence_and_cross_worker_denial(self):
        m = load()
        first = 'disposable-native-first-' + uuid.uuid4().hex
        second = 'disposable-native-second-' + uuid.uuid4().hex
        try:
            a, b = m.ensure_worker(first), m.ensure_worker(second)
            status, body = request(a, '/api/session/new', first, method='POST', body={'worktree': False})
            self.assertEqual(status, 200, body[:500])
            created = json.loads(body)
            print('NATIVE_CREATE', body[:500].decode(errors='replace'))
            sid = created.get('session_id') or created.get('session', {}).get('id') or created.get('session', {}).get('session_id')
            self.assertTrue(sid, created)
            status, body = request(a, '/api/session/rename', first, method='POST',
                                   body={'session_id': sid, 'title': 'Disposable persistence proof'})
            self.assertEqual(status, 200, body[:500])
            status, body = request(b, '/api/session?session_id=' + sid, second)
            self.assertIn(status, (400, 403, 404), body[:500])
            m.stop_worker(first)
            a = m.ensure_worker(first)
            status, body = request(a, '/api/session?session_id=' + sid, first)
            self.assertEqual(status, 200, body[:500])
            self.assertIn(sid.encode(), body)
            print('NATIVE_PERSISTENCE', sid, 'restarted and reloaded; foreign worker denied')
        finally:
            m.stop_worker(first, purge=True)
            m.stop_worker(second, purge=True)


if __name__ == '__main__':
    unittest.main()
