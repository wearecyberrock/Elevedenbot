import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import state_backup


class StateBackupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.state = self.root / 'state'
        (self.state / 'wahgwan').mkdir(parents=True)

    def test_live_wal_database_and_plain_files_are_copied_consistently(self):
        db = sqlite3.connect(self.state / 'wahgwan' / 'hub.sqlite3')
        db.execute('pragma journal_mode=wal')
        db.execute('create table t(v)')
        db.executemany('insert into t values(?)', [(i,) for i in range(100)])
        db.commit()  # rows live only in the WAL until a checkpoint
        self.assertTrue((self.state / 'wahgwan' / 'hub.sqlite3-wal').exists())
        key = self.state / 'vault.key'
        key.write_bytes(b'k' * 32)
        key.chmod(0o600)
        copied = state_backup.backup(self.state, self.root / 'out')
        self.assertEqual(sorted(copied), ['vault.key', 'wahgwan/hub.sqlite3'])
        out = sqlite3.connect(self.root / 'out' / 'wahgwan' / 'hub.sqlite3')
        self.assertEqual(out.execute('select count(*) from t').fetchone()[0], 100)
        self.assertEqual((self.root / 'out' / 'vault.key').read_bytes(), b'k' * 32)
        self.assertEqual((self.root / 'out' / 'vault.key').stat().st_mode & 0o777, 0o600)
        self.assertEqual((self.root / 'out').stat().st_mode & 0o777, 0o700)
        db.close()

    def test_existing_destination_and_symlinks_are_refused(self):
        (self.root / 'out').mkdir()
        with self.assertRaises(FileExistsError):
            state_backup.backup(self.state, self.root / 'out')
        (self.state / 'link').symlink_to(self.root / 'elsewhere')
        with self.assertRaises(ValueError):
            state_backup.backup(self.state, self.root / 'out2')
        (self.root / 'statelink').symlink_to(self.state)
        with self.assertRaises(ValueError):
            state_backup.backup(self.root / 'statelink', self.root / 'out3')


if __name__ == '__main__':
    unittest.main()
