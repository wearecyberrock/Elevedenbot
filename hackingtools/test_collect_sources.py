import importlib.util
import io
from pathlib import Path
import tarfile
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('collector',Path(__file__).with_name('collect_sources.py'))
if spec is None or spec.loader is None:raise RuntimeError('Missing collector module')
collector=importlib.util.module_from_spec(spec);spec.loader.exec_module(collector)

class CollectionTests(unittest.TestCase):
    def test_license_is_required(self):
        self.assertEqual(collector.licence('Permission is hereby granted, free of charge, to any person obtaining a copy'),'MIT')
        self.assertIsNone(collector.licence('All rights reserved. No licence is granted.'))
        self.assertIsNone(collector.licence('Permission is hereby granted, free of charge for non-commercial use'))
    def test_lesser_gpl_is_not_mislabelled_as_gpl(self):
        text='GNU LESSER GENERAL PUBLIC LICENSE Version 3. It refers to the GNU General Public License version 3.'
        self.assertEqual(collector.licence(text),'LGPL-3.0')
    def test_unknown_license_blocks_publication(self):
        result=self.archive({'pkg/code.py':b'print(1)'})
        self.assertTrue(any('licence' in i for i in result['issues']))
    def test_sources_are_data_and_keys_or_payloads_are_quarantined(self):
        result=self.archive({'pkg/LICENSE':b'Permission is hereby granted, free of charge', 'pkg/code.py':b'raise RuntimeError("DO NOT EXECUTE")'})
        self.assertFalse(result['issues'])
        blocked=self.archive({'pkg/LICENSE':b'Permission is hereby granted, free of charge','pkg/test.pem':b'-----BEGIN PRIVATE KEY-----','pkg/bin.exe':b'MZ'})
        self.assertEqual(len(blocked['issues']),2)
    def test_traversal_is_not_extracted(self):
        result=self.archive({'../../escape.py':b'bad'})
        self.assertTrue(any('unsafe archive' in i for i in result['issues']))
    def archive(self,files):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'fixture.tar.gz'
            with tarfile.open(p,'w:gz') as t:
                for name,raw in files.items():
                    m=tarfile.TarInfo(name);m.size=len(raw);t.addfile(m,io.BytesIO(raw))
            return collector.inspect_archive(p)

if __name__=='__main__':unittest.main()
