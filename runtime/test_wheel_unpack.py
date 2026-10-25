import hashlib
import io
import os
from pathlib import Path
import tempfile
import unittest
import zipfile

class WheelUnpackTests(unittest.TestCase):
    def test_no_archive_traversal_or_unreviewed_bytes_are_written(self):
        from wheel_unpack import unpack_verified
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
            root=Path(temp);wheel=root/'fixture.whl'
            def archive(name):
                with zipfile.ZipFile(wheel,'w') as output:output.writestr(name,'fixture content')
                return {'filename':wheel.name,'sha256':hashlib.sha256(wheel.read_bytes()).hexdigest()}
            record=archive('../escape.txt')
            with self.assertRaises(ValueError):unpack_verified(root,[record],root/'site')
            self.assertFalse((root/'escape.txt').exists())
            record=archive('fixture/__init__.py');record['sha256']='0'*64
            with self.assertRaises(ValueError):unpack_verified(root,[record],root/'site')
            record=archive('fixture/__init__.py')
            result=unpack_verified(root,[record],root/'site')
            self.assertEqual(result['files'],1)
            self.assertEqual((root/'site/fixture/__init__.py').read_text(),'fixture content')

if __name__=='__main__':unittest.main()
