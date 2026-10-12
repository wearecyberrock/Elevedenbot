#!/usr/bin/env python3
"""Private, on-server dashboard account recovery. Never accepts passwords as arguments."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request


BACKUP_DIR = Path('/root/.local/share/eleveden-admin-recovery')

def encode_value(value):
    if any(c in value for c in ('\\', '\n', '\r', '\0')):
        raise ValueError('Avoid backslashes, line breaks and NUL characters.')
    if "'" not in value:
        return "'" + value + "'"
    if '"' not in value:
        return '"' + value + '"'
    raise ValueError('Use single or double quotes in your password, not both.')


def replace_settings(content, username, password):
    if not re.fullmatch(r'[A-Za-z0-9_-]{2,48}', username):
        raise ValueError('Username must have 2–48 letters, numbers, hyphens or underscores.')
    if not 12 <= len(password) <= 128 or 'REPLACE' in password:
        raise ValueError('Choose a real password of 12–128 characters.')
    changes = {'DASHBOARD_USER': username, 'DASHBOARD_PASS': password}
    lines = []
    for line in content.splitlines():
        match = re.match(r'^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=', line)
        if not match or match.group(1) not in changes:
            lines.append(line)
    lines.extend(key + '=' + encode_value(value) for key, value in changes.items())
    return '\n'.join(lines) + '\n'


def write_private(file, content):
    existing = file.stat() if file.exists() else None
    fd, temporary = tempfile.mkstemp(prefix='.admin-recovery-', dir=file.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as out:
            out.write(content)
            out.flush()
            os.fsync(out.fileno())
        os.chmod(temporary, 0o600)
        if existing and os.geteuid() == 0:
            os.chown(temporary, existing.st_uid, existing.st_gid)
        os.replace(temporary, file)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def configured_metadata(app):
    program = "const fs=require('fs'),d=require('dotenv').parse(fs.readFileSync('.env'));console.log(JSON.stringify({username:d.DASHBOARD_USER||d.ADMIN_USER||'admin',passwordConfigured:!!(d.DASHBOARD_PASS||d.ADMIN_PASSWORD),port:Number(d.PORT||3000)}));"
    result = subprocess.run(['node', '-e', program], cwd=app, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError('Could not read configuration metadata. Check the app folder and npm installation.')
    return json.loads(result.stdout)


def test_login(port, username, password):
    if not isinstance(port, int) or not 1 <= port <= 65535:
        raise ValueError('Configured PORT must be 1–65535.')
    request = urllib.request.Request(
        f'http://127.0.0.1:{port}/api/auth/login',
        data=json.dumps({'username': username, 'password': password}).encode(),
        headers={'Content-Type': 'application/json'}, method='POST')
    # This local credential check never uses an inherited Internet proxy.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=5) as response:
        result = json.load(response)
    return result.get('actor', {}).get('role') == 'admin'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-dir', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--service', default='eleveden')
    parser.add_argument('--username', default='shakiradmin')
    parser.add_argument('--reset', action='store_true')
    parser.add_argument('--check', action='store_true', help='Check entered credentials against the running service')
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.@-]{0,80}', args.service):
        parser.error('Invalid service name.')
    app = args.app_dir.resolve()
    file = app / '.env'
    metadata = configured_metadata(app)
    print('Configured dashboard username:', metadata['username'])
    print('Password configured:', 'yes' if metadata['passwordConfigured'] else 'no')
    print('Dashboard port:', metadata['port'])
    print('Service restart is required after editing .env. This command does not reset SSH or VPS passwords.')
    if args.reset:
        if os.geteuid() != 0:
            raise RuntimeError('Run recovery through the VPS root terminal or sudo.')
        if not os.isatty(0):
            raise RuntimeError('Use an interactive terminal (ssh -t) for hidden password prompts.')
        password = getpass.getpass('New dashboard password (12+ characters): ')
        confirmation = getpass.getpass('Enter it again: ')
        if password != confirmation:
            raise ValueError('Passwords did not match. No changes made.')
        content = replace_settings(file.read_text(), args.username, password)
        # Preserve a private recovery copy, outside Git.
        backup_dir = BACKUP_DIR
        backup_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(backup_dir, 0o700)
        backup = backup_dir / ('env-' + str(time.time_ns()))
        shutil.copyfile(file, backup)
        backup.chmod(0o600)
        write_private(file, content)
        restarted = subprocess.run(['systemctl', 'restart', args.service], capture_output=True, text=True)
        if restarted.returncode:
            raise RuntimeError('Password saved, but service restart failed. Check systemctl status; no credentials are printed here.')
        verified = False
        for _ in range(8):
            try:
                verified = test_login(metadata['port'], args.username, password)
                break  # a returned role mismatch is not a transient startup failure
            except urllib.error.HTTPError:
                break  # do not repeatedly retry rejected logins or trigger a lockout
            except (urllib.error.URLError, TimeoutError, ConnectionError):
                time.sleep(1)
        if not verified:
            raise RuntimeError('Password saved but live admin login was not verified. Check service environment overrides or its listening port.')
        print('Verified admin login. Username:', args.username)
        print('Open a private/incognito browser window and use the new dashboard password.')
    elif args.check:
        if not os.isatty(0):
            raise RuntimeError('Use an interactive terminal for the password prompt.')
        password = getpass.getpass('Current dashboard password: ')
        try:
            valid = test_login(metadata['port'], metadata['username'], password)
        except urllib.error.HTTPError:
            valid = False
        if not valid:
            raise RuntimeError('Admin login rejected. Use --reset to set both username and password.')
        print('Verified admin login.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RuntimeError, OSError, json.JSONDecodeError) as error:
        print('Recovery stopped:', str(error))
        raise SystemExit(1)
