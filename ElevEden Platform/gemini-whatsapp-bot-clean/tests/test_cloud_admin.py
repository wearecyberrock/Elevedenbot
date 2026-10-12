import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

APP = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('cloud_admin', APP / 'scripts/cloud-admin.py')
admin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(admin)


class CloudAdminTests(unittest.TestCase):
    def test_preserves_credentials_and_normalizes_duplicate_login_settings(self):
        text = '# private config\nBOT_OPENAI_API_KEY=fixture-only\nexport DASHBOARD_USER=old\nDASHBOARD_PASS=first\nDASHBOARD_PASS=last\nPORT=3000\n'
        result = admin.replace_settings(text, 'shakiradmin', 'TestPassword!2026')
        self.assertIn('BOT_OPENAI_API_KEY=fixture-only', result)
        self.assertIn('PORT=3000', result)
        self.assertEqual(result.count('DASHBOARD_PASS='), 1)
        self.assertIn("DASHBOARD_USER='shakiradmin'", result)
        self.assertIn("DASHBOARD_PASS='TestPassword!2026'", result)

    def test_rejects_invalid_values_without_changing_files(self):
        for username, password in [('bad user', 'LongEnoughPassword'), ('valid', 'short'), ('valid', 'REPLACE_WITH_LONG_VALUE'), ('valid', 'LongPassword\\value'), ('valid', 'LongPassword\nvalue'), ('valid', 'LongPassword\x00value')]:
            with self.subTest(username=username, password_type=type(password).__name__):
                with self.assertRaises(ValueError):
                    admin.replace_settings('UNCHANGED=yes\n', username, password)

    def test_env_encoding_matches_dotenv_for_symbols(self):
        values = ['LongPassword$#!2026', "LongPassword'2026", 'LongPassword"2026', 'Long Password #!2026']
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / '.env'
            for value in values:
                admin.write_private(file, admin.replace_settings('', 'admin-test', value))
                program = "const fs=require('fs');const d=require('dotenv').parse(fs.readFileSync(process.argv[1]));process.stdout.write(JSON.stringify(d));"
                result = subprocess.check_output(['node', '-e', program, str(file)], cwd=APP, text=True)
                self.assertEqual(json.loads(result)['DASHBOARD_PASS'], value)
                self.assertEqual(file.stat().st_mode & 0o777, 0o600)

    def test_real_login_and_reset_verification(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            file = root / '.env'
            file.write_text("DASHBOARD_USER=before\nDASHBOARD_PASS=BeforePassword123\nKEEP_API=fixture-only\n")
            # Use the real login routes and authentication, reloading this fixture as a restart would.
            module = str(APP / 'modules/access/accessService.js')
            dotenv = str(APP / 'node_modules/dotenv')
            express = str(APP / 'node_modules/express')
            program = f"const fs=require('fs'),express=require({json.dumps(express)}),dotenv=require({json.dumps(dotenv)}),{{AccessService}}=require({json.dumps(module)});const a=new AccessService({{file:process.argv[2],env:dotenv.parse(fs.readFileSync(process.argv[1]))}});const app=express();app.use((req,res,next)=>{{a.env=dotenv.parse(fs.readFileSync(process.argv[1]));next()}});a.install(app);const s=app.listen(0,'127.0.0.1',()=>console.log(s.address().port));"
            server = subprocess.Popen(['node', '-e', program, str(file), str(root / 'users.json')], cwd=APP, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                port = int(server.stdout.readline())
                file.write_text(file.read_text() + f'PORT={port}\n')
                self.assertTrue(admin.test_login(port, 'before', 'BeforePassword123'))
                real_run = subprocess.run
                def run(args, **kwargs):
                    if args[:2] == ['systemctl', 'restart']:
                        return subprocess.CompletedProcess(args, 0, '', '')
                    return real_run(args, **kwargs)
                # Symlink only dependencies; no live app data or production credentials enter the fixture.
                (root / 'node_modules').symlink_to(APP / 'node_modules', target_is_directory=True)
                output = io.StringIO()
                with patch('sys.argv', ['cloud-admin.py', '--app-dir', str(root), '--reset']), patch.object(admin, 'BACKUP_DIR', root / 'backups'), patch.object(admin.os, 'geteuid', return_value=0), patch.object(admin.os, 'isatty', return_value=True), patch.object(admin.getpass, 'getpass', side_effect=['RecoveryPassword!2026', 'RecoveryPassword!2026']), patch.object(admin.subprocess, 'run', side_effect=run), contextlib.redirect_stdout(output):
                    admin.main()
                self.assertIn('Verified admin login. Username: shakiradmin', output.getvalue())
                self.assertNotIn('RecoveryPassword!2026', output.getvalue())
                self.assertTrue(admin.test_login(port, 'shakiradmin', 'RecoveryPassword!2026'))
                self.assertIn('KEEP_API=fixture-only', file.read_text())
                backups = list((root / 'backups').iterdir())
                self.assertEqual(len(backups), 1)
                self.assertIn('BeforePassword123', backups[0].read_text())
                self.assertEqual(backups[0].stat().st_mode & 0o777, 0o600)
                metadata = admin.configured_metadata(root)
                self.assertEqual(metadata['username'], 'shakiradmin')
                self.assertNotIn('password', metadata)
            finally:
                server.terminate()
                server.communicate(timeout=10)


if __name__ == '__main__':
    unittest.main(verbosity=2)
