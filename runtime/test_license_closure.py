"""Data-only license evidence checks; no quarantined imports."""
import hashlib
import os
from pathlib import Path
import tempfile
import unittest


class NoticeTests(unittest.TestCase):
    def test_required_notice_must_exist_and_match_pinned_bytes(self):
        try:
            from license_closure import require_notice
        except ImportError:
            self.fail('bound notice verification missing')
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            path = Path(directory)/'LICENSE'
            digest = hashlib.sha256(b'original notice').hexdigest()
            with self.assertRaises(RuntimeError):
                require_notice(path, digest)
            path.write_bytes(b'original notice')
            self.assertEqual(require_notice(path, digest), digest)
            path.write_bytes(b'relabelled notice')
            with self.assertRaises(RuntimeError):
                require_notice(path, digest)


if __name__ == '__main__':
    unittest.main()
