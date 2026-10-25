"""Offline contract checks for the quarantine wheel planner."""
import unittest

class WheelPlanTests(unittest.TestCase):
    def test_parser_requires_exact_hash_pins_and_applies_target_markers(self):
        from wheel_plan import parse_locked
        text="fixture-core==1.0 ; python_full_version >= '3.14' \\\n --hash=sha256:"+'a'*64+"\nwindows-only==1.0 ; sys_platform == 'win32' \\\n --hash=sha256:"+'b'*64
        text += "\npsutil @ git+https://github.com/example/fixture.git@deadbeef ; sys_platform == 'android'"
        rows=parse_locked(text)
        self.assertEqual([r['name'] for r in rows],['fixture-core'])
        self.assertEqual(rows[0]['hashes'],['a'*64])
        for invalid in ['fixture-core>=1.0','fixture-core==1.0','https://example.invalid/p.whl']:
            with self.assertRaises(ValueError):parse_locked(invalid)

    def test_selector_rejects_source_or_unpinned_wheel_and_accepts_compatible_hash(self):
        from wheel_plan import select_wheel
        row={'name':'fixture-core','version':'1.0','hashes':['a'*64]}
        base=dict(packagetype='bdist_wheel',filename='fixture_core-1.0-py3-none-any.whl',url='https://files.pythonhosted.org/packages/fixture.whl',digests={'sha256':'a'*64},size=100)
        chosen=select_wheel(row,{'urls':[base]})
        self.assertEqual(chosen['filename'],base['filename'])
        for changes in [dict(packagetype='sdist'),dict(digests={'sha256':'b'*64}),dict(url='http://127.0.0.1/private.whl')]:
            with self.assertRaises(ValueError):select_wheel(row,{'urls':[base|changes]})

    def test_download_verifies_hash_before_persisting_and_refuses_overwrite(self):
        from wheel_plan import download_wheels
        import tempfile,hashlib,os
        from pathlib import Path
        data=b'fixture wheel bytes, not executable code'
        record={'filename':'fixture_core-1.0-py3-none-any.whl','url':'https://files.pythonhosted.org/fixture.whl','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            dest=Path(root)/'wheels'
            with self.assertRaises(ValueError):download_wheels([record],dest,fetcher=lambda url,limit:b'changed')
            self.assertFalse((dest/record['filename']).exists())
            self.assertEqual(len(download_wheels([record],dest,fetcher=lambda url,limit:data)),1)
            self.assertEqual((dest/record['filename']).read_bytes(),data)
            (dest/record['filename']).write_bytes(b'tampered')
            with self.assertRaises(ValueError):download_wheels([record],dest,fetcher=lambda url,limit:data)

if __name__=='__main__':unittest.main()
