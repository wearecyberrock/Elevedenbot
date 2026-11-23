"""A second app instance must not unlink sockets a live listener still owns.

Production symptom: socket files were replaced by dead ones while the accounts
process still held the old listeners, so the owner bridge could never connect
and every HES Gmail import failed with "no answer from the owner agent bridge".
The unit's seccomp filter forbids connect(), so the guard uses a pid file.
"""
import os
from pathlib import Path
import socket
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan')]
from wahgwan_link import LinkService


class LinkSocketGuardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / 'owner.sock'

    def tearDown(self):
        self.tmp.cleanup()

    def test_refuses_to_clobber_a_socket_whose_owner_is_alive(self):
        first = LinkService._listen(self.path)
        self.addCleanup(first.close)
        self.assertEqual(Path(str(self.path) + '.pid').read_text(), str(os.getpid()))
        with self.assertRaisesRegex(RuntimeError, 'already served'):
            LinkService._listen(self.path)
        probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        probe.settimeout(2)
        try:
            probe.connect(str(self.path))
            accepted, _ = first.accept()
            accepted.close()
        finally:
            probe.close()

    def test_replaces_a_stale_socket_left_by_a_dead_process(self):
        dead = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        dead.bind(str(self.path))
        dead.close()
        Path(str(self.path) + '.pid').write_text('999999999')
        listener = LinkService._listen(self.path)
        self.addCleanup(listener.close)
        self.assertEqual(os.stat(self.path).st_mode & 0o777, 0o666)
        probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        probe.settimeout(2)
        try:
            probe.connect(str(self.path))
            accepted, _ = listener.accept()
            accepted.close()
        finally:
            probe.close()


if __name__ == '__main__':
    unittest.main()
