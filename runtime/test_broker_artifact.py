"""Data-only artifact checks: no downloaded code is imported by these tests."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('verify_broker_turn', ROOT/'verify_broker_turn.py')
assert spec is not None and spec.loader is not None
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)


class ArtifactTests(unittest.TestCase):
    def test_derived_artifact_is_bound_to_frozen_original_not_its_own_manifest(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            root = Path(directory)
            original = root/'original'; derived = root/'derived'
            original.mkdir(); derived.mkdir()
            (original/'keep.py').write_text('original bytes')
            (original/'resvg_py-0.4.0.dist-info').mkdir()
            (original/'resvg_py-0.4.0.dist-info/RECORD').write_text(
                'resvg_py/native.so,,\nresvg_py-0.4.0.dist-info/RECORD,,\n')
            (original/'resvg_py').mkdir()
            (original/'resvg_py/native.so').write_bytes(b'not executable fixture')
            digest = verifier.hashlib.sha256
            baseline = {str(p.relative_to(original)):digest(p.read_bytes()).hexdigest()
                        for p in original.rglob('*') if p.is_file()}
            (original/'.assimilis-dependency-hashes.json').write_text(json.dumps({'sha256':baseline}))
            (derived/'keep.py').write_text('original bytes')
            result = verifier.verify_derived(original, derived)
            self.assertEqual(result['files'], 1)
            self.assertEqual(result['excluded_files'], 2)
            (derived/'keep.py').write_text('changed bytes')
            forged = {'keep.py':digest(b'changed bytes').hexdigest()}
            (derived/'.assimilis-dependency-hashes.json').write_text(json.dumps({'sha256':forged}))
            with self.assertRaisesRegex(RuntimeError, 'derived artifact drift'):
                verifier.verify_derived(original, derived)
            (derived/'keep.py').write_text('original bytes')
            (derived/'extra.py').write_text('unexpected')
            with self.assertRaisesRegex(RuntimeError, 'derived artifact file set'):
                verifier.verify_derived(original, derived)


if __name__ == '__main__':
    unittest.main()
