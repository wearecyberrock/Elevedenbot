"""Pinned patch application: offline fixture only, no service writes."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location('od_patch', ROOT / 'webui/deployment/assimilis-opendesign/patch-acp-resources.py')
assert SPEC is not None and SPEC.loader is not None
patch = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(patch)

class PatchTests(unittest.TestCase):
    def fixture(self):
        tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        target = root / patch.RELATIVE
        target.parent.mkdir(parents=True)
        return root, target

    def test_unknown_build_is_not_written(self):
        root, target = self.fixture()
        target.write_bytes(b'unknown')
        with self.assertRaisesRegex(ValueError, 'unsupported'):
            patch.apply(root)
        self.assertEqual(target.read_bytes(), b'unknown')

    def test_symlink_is_not_followed(self):
        root, target = self.fixture()
        original = root / 'other'
        original.write_bytes(b'unknown')
        target.symlink_to(original)
        with self.assertRaisesRegex(ValueError, 'symlink'):
            patch.apply(root)
        self.assertEqual(original.read_bytes(), b'unknown')

    def test_pinned_installed_source_patch_is_idempotent_and_preserves_mode(self):
        # Set OD_ORIGINAL_SESSION_PARAMS to a preserved original for repeatable tests.
        source = Path(os.environ.get('OD_ORIGINAL_SESSION_PARAMS', '/opt/assimilis-opendesign/apps/daemon/dist/agent-protocol/acp/session-params.js'))
        data = source.read_bytes()
        if patch.hashlib.sha256(data).hexdigest() == patch.PATCHED:
            data = data.replace(patch.NEW, patch.OLD)
        self.assertEqual(patch.hashlib.sha256(data).hexdigest(), patch.ORIGINAL)
        root, target = self.fixture()
        target.write_bytes(data)
        target.chmod(0o640)
        self.assertEqual(patch.apply(root), 'patched ACP resource names')
        self.assertEqual(patch.hashlib.sha256(target.read_bytes()).hexdigest(), patch.PATCHED)
        self.assertEqual(target.stat().st_mode & 0o777, 0o640)
        self.assertEqual(patch.apply(root), 'already patched')
