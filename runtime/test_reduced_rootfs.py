"""Data-only regression for independently bound reduced rootfs bytes."""
import io
import os
from pathlib import Path
import tarfile
import tempfile
import unittest


class RootfsTests(unittest.TestCase):
    def test_reduced_rootfs_refuses_changed_retained_file(self):
        try:
            from reduced_rootfs import verify_tar
        except ImportError:
            self.fail('independent reduced rootfs verification missing')
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            root = Path(directory)
            def archive(path, content):
                with tarfile.open(path, 'w') as out:
                    member = tarfile.TarInfo('python/bin/python3.14')
                    member.size = len(content)
                    out.addfile(member, io.BytesIO(content))
            archive(root/'original.tar', b'original')
            archive(root/'derived.tar', b'changed')
            with self.assertRaisesRegex(RuntimeError, 'rootfs drift'):
                verify_tar(root/'original.tar', root/'derived.tar', {})
            archive(root/'derived.tar', b'original')
            self.assertEqual(verify_tar(root/'original.tar', root/'derived.tar', {})['retained_files'], 1)


if __name__ == '__main__':
    unittest.main()
