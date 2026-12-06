"""Check the first-run owner password on the built Desktop runtime, on the machine's own OS (Windows included).

Does what the app does: sets the owner password through accounts_cli.py on stdin (as the first-run window does),
starts the accounts service (deployment_app.py) and logs in through it. Run it with the runtime's own Python:

    <runtime>/python/python.exe desktop/scripts/smoke-accounts.py <runtime>     (Windows)
    <runtime>/python/bin/python3 desktop/scripts/smoke-accounts.py <runtime>    (Mac, Linux)
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

runtime = os.path.abspath(sys.argv[1])
cp = os.path.join(runtime, 'controlplane')
# Not ASCII on purpose: the password must survive stdin on Windows and match at the (UTF-8) login.
password = 'Mañana-pässwörd-2026'
with tempfile.TemporaryDirectory() as tmp:
    # The store refuses symlinked paths on purpose; macOS's temp folder is behind one (/var -> /private/var).
    # The app's own data folder (Application Support, AppData) is not.
    data = os.path.realpath(tmp)
    state = os.path.join(data, 'accounts')
    port = 18793
    with socket.socket() as s:
        if s.connect_ex(('127.0.0.1', port)) == 0:
            sys.exit(f'port {port} is busy')
    env = dict(os.environ, ASSIMILIS_ACCOUNTS_STATE=state, ASSIMILIS_ACCOUNTS_PORT=str(port),
               ASSIMILIS_ORIGIN='http://127.0.0.1:18790', ASSIMILIS_HES='1', ASSIMILIS_WAHGWAN_HUB='1',
               ASSIMILIS_DESKTOP='1', HERMES_HOME=os.path.join(data, 'home'), HOME=data,
               PYTHONUNBUFFERED='1', PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1', PYTHONIOENCODING='utf-8')
    for k in ('PYTHONHOME', 'PYTHONPATH', 'VIRTUAL_ENV'):
        env.pop(k, None)
    r = subprocess.run([sys.executable, 'accounts_cli.py', '--state', state, 'init-creator', '--password-stdin'],
                       cwd=cp, env=env, input=(password + '\n').encode('utf-8'), capture_output=True, timeout=120)
    if r.returncode != 0:
        sys.exit('init-creator failed:\n' + r.stderr.decode('utf-8', 'replace'))
    print('owner password set:', r.stdout.decode().strip())
    if not os.path.isfile(os.path.join(state, 'accounts.sqlite')):
        sys.exit('accounts.sqlite missing: the app would ask for the password again')
    log = open(os.path.join(data, 'accounts.log'), 'wb')
    proc = subprocess.Popen([sys.executable, 'deployment_app.py'], cwd=cp, env=env, stdout=log, stderr=log)
    try:
        def login(pw):
            req = urllib.request.Request(f'http://127.0.0.1:{port}/v1/login', method='POST',
                                         data=json.dumps({'username': 'SHAKIRCREATOR', 'password': pw}).encode('utf-8'),
                                         headers={'Content-Type': 'application/json', 'Origin': env['ASSIMILIS_ORIGIN'],
                                                  # the World server forwards with its own Host, as here
                                                  'Host': env['ASSIMILIS_ORIGIN'].split('://', 1)[1]})
            try:
                with urllib.request.urlopen(req, timeout=30) as res:
                    return res.status, json.loads(res.read() or b'{}')
            except urllib.error.HTTPError as e:
                return e.code, json.loads(e.read() or b'{}')
        for _ in range(120):
            if proc.poll() is not None:
                break
            with socket.socket() as s:
                if s.connect_ex(('127.0.0.1', port)) == 0:
                    break
            time.sleep(0.5)
        if proc.poll() is not None:
            log.close()
            sys.exit('accounts service exited:\n' + open(os.path.join(data, 'accounts.log'), encoding='utf-8', errors='replace').read()[-4000:])
        status, body = login(password)
        if status != 200 or not body.get('authenticated'):
            sys.exit(f'login with the owner password failed: {status} {body}')
        status, _ = login(password[:-1] + 'X')
        if status != 401:
            sys.exit(f'a wrong password was not refused: {status}')
        print('login through the accounts service: ok (right password 200, wrong password 401)')
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            proc.kill()
        log.close()
