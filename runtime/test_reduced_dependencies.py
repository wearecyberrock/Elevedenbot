"""Data-only checks for a reduced, separately pinned fixture dependency tree."""
import json
import os
from pathlib import Path
import tempfile
import unittest


class ReducedArtifactTests(unittest.TestCase):
    def test_reduced_tree_refuses_extra_or_changed_bytes(self):
        try:
            from reduced_dependencies import verify_tree
        except ImportError:
            self.fail('reduced dependency artifact verifier missing')
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            root = Path(directory)
            original, derived = root/'original', root/'derived'
            original.mkdir(); derived.mkdir()
            import hashlib
            (original/'keep.py').write_text('original')
            baseline = {'keep.py':hashlib.sha256(b'original').hexdigest()}
            (original/'.assimilis-dependency-hashes.json').write_text(json.dumps({'sha256':baseline}))
            (derived/'keep.py').write_text('original')
            self.assertEqual(verify_tree(original, derived, {})['files'], 1)
            (derived/'keep.py').write_text('changed')
            with self.assertRaisesRegex(RuntimeError, 'drift'):
                verify_tree(original, derived, {})
            (derived/'keep.py').write_text('original')
            (derived/'extra.py').write_text('untrusted')
            with self.assertRaisesRegex(RuntimeError, 'file set'):
                verify_tree(original, derived, {})


if __name__ == '__main__':
    unittest.main()
