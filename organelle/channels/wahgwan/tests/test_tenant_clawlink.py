"""tenant_clawlink: pairing a workspace's own ClawLink account, and tenant_turn adding it as an MCP server."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

LINK = Path(__file__).resolve().parents[1] / 'link'
sys.path.insert(0, str(LINK))
import tenant_clawlink as clawlink  # noqa: E402
import tenant_turn  # noqa: E402

NOW = 1793102400.0  # 2026-10-27 12:00 UTC
SESSION = dict(session_id='hbs_1', approval_url='https://claw-link.dev/hermes/approve/hbs_1',
               poll_url='https://claw-link.dev/api/hermes/bootstrap-sessions/hbs_1/install', expires_at='2026-10-27T12:15:00Z')
INSTALL = dict(url='https://claw-link.dev/api/mcp', headers={'x-clawlink-api-key': 'cl_secret_key_123'}, timeout=180, connect_timeout=60)


class Fake:
    def __init__(self, status='pending_approval'):
        self.calls, self.status = [], status

    def __call__(self, method, url, payload=None):
        self.calls.append((method, url, payload))
        if url.endswith('/bootstrap-sessions'):
            return dict(SESSION)
        if url.endswith('/consume'):
            return {}
        return dict(status=self.status, install=INSTALL if self.status == 'approved' else None)


class PairingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def run_(self, action, fake, now=NOW):
        return clawlink.main(self.root, dict(action=action), call=fake, now=now)

    def test_begin_gives_the_link_and_resumes_the_same_session(self):
        fake = Fake()
        self.assertEqual(self.run_('begin', fake), dict(ok=True, connected=False, url=SESSION['approval_url']))
        self.assertEqual(fake.calls[0][2]['client_label'], 'Assimilis')
        self.assertEqual(self.run_('begin', fake)['url'], SESSION['approval_url'])
        self.assertEqual(len(fake.calls), 1, 'a live session is reused, not a new one per click')
        self.assertEqual((self.root / clawlink.PENDING).stat().st_mode & 0o777, 0o600)

    def test_finish_waits_until_approved_then_saves_the_key_privately(self):
        fake = Fake()
        self.run_('begin', fake)
        waiting = self.run_('finish', fake)
        self.assertEqual((waiting['ok'], waiting['waiting']), (False, True))
        self.assertFalse((self.root / clawlink.SAVED).exists())
        fake.status = 'approved'
        self.assertEqual(self.run_('finish', fake), dict(ok=True, connected=True))
        saved = self.root / clawlink.SAVED
        self.assertEqual(json.loads(saved.read_text())['key'], 'cl_secret_key_123')
        self.assertEqual(saved.stat().st_mode & 0o777, 0o600)
        self.assertTrue(fake.calls[-1][1].endswith('/hbs_1/consume'))
        self.assertFalse((self.root / clawlink.PENDING).exists())
        server = tenant_turn.clawlink_server(self.root)
        self.assertEqual(server, dict(url='https://claw-link.dev/api/mcp', headers={'x-clawlink-api-key': 'cl_secret_key_123'},
                                      timeout=180, connect_timeout=60))
        self.assertEqual(self.run_('disconnect', fake), dict(ok=True, connected=False))
        self.assertIsNone(tenant_turn.clawlink_server(self.root))

    def test_an_expired_link_needs_a_new_begin(self):
        fake = Fake('approved')
        self.run_('begin', fake)
        self.assertFalse(self.run_('finish', fake, now=NOW + 3600)['ok'])
        self.assertFalse((self.root / clawlink.SAVED).exists())

    def test_only_claw_link_addresses_are_trusted(self):
        fake = Fake('approved')
        self.run_('begin', fake)
        bad = dict(INSTALL, url='https://evil.example/mcp')
        with self.assertRaises(RuntimeError):
            clawlink.main(self.root, dict(action='finish'), call=lambda m, u, p=None: dict(status='approved', install=bad), now=NOW)
        self.assertFalse((self.root / clawlink.SAVED).exists())
        with self.assertRaises(RuntimeError):
            clawlink.main(Path(tempfile.mkdtemp(dir=self.root)), dict(action='begin'),
                          call=lambda m, u, p=None: dict(SESSION, approval_url='https://evil.example/x'), now=NOW)

    def test_no_saved_key_means_no_server(self):
        self.assertIsNone(tenant_turn.clawlink_server(self.root))
        (self.root / clawlink.SAVED).write_text('not json')
        self.assertIsNone(tenant_turn.clawlink_server(self.root))


if __name__ == '__main__':
    unittest.main()
