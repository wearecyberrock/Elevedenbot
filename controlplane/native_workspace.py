"""Root-only native WebUI worker launcher. Never accepts browser identity claims.

Call ensure_worker only with the canonical authenticated /me principal. No owner
profile, provider credentials, or network listener is inherited by the worker.
"""
import hashlib
import re
import contextlib
import fcntl
import http.client
import importlib
import ipaddress
import json
import os
from pathlib import Path
import shutil
import socket
import socketserver
import struct
import subprocess
import sys
import time
import threading
import sqlite3

PYTHON = '/opt/assimilis-wahgwan-hermes/bin/python'
ENGINE = '/opt/assimilis/runtime/hermes-release/hermes-agent'
WEBUI = '/opt/assimilis/webui'
MODULE = '/opt/assimilis/controlplane/native_workspace.py'
RUN = Path('/run/assimilis-native')
ROOTS = Path('/run/assimilis-native-rootfs')
PRIVATE = Path('/var/lib/private/assimilis-native')
REGISTRY = PRIVATE / '.registry'
ACCOUNTS = Path('/var/lib/assimilis-controlplane/accounts.sqlite')
DENY = ('0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 '
        '172.16.0.0/12 192.0.0.0/24 192.0.2.0/24 192.168.0.0/16 198.18.0.0/15 '
        '198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4 '
        '::/96 ::ffff:0:0/96 64:ff9b::/96 64:ff9b:1::/48 100::/64 2001::/23 '
        '2002::/16 fc00::/7 fe80::/10 ff00::/8')


def state_path(wid):
    if not re.fullmatch(r'nw-[0-9a-f]{64}', wid):
        raise ValueError('invalid hashed worker identifier')
    return PRIVATE / wid


def socket_directory(wid):
    state_path(wid)  # Validate hash before constructing a root-owned runtime path.
    return Path('/run/assimilis-native-' + wid)


def _root_only():
    if os.geteuid() != 0:
        raise PermissionError('native workspace launcher requires root')


def _directory(path, mode=0o700):
    path.mkdir(parents=True, exist_ok=True, mode=mode)
    st = path.lstat()
    if path.is_symlink() or st.st_uid != 0 or st.st_mode & 0o022:
        raise PermissionError('unsafe launcher directory: ' + str(path))


def credential_paths(roots):
    """Inventory secret-bearing filenames, including nested code/plugin directories.

    Only names are inspected, never secret contents. These are masked in the
    mount namespace rather than trusted because a shared tree is read-only.
    """
    names = {'.env', '.envrc', '.npmrc', '.netrc', '.pypirc', 'auth.json', 'credentials.json',
             'secrets.json', 'oauth_creds.json', 'token.json', 'tokens.json', 'google_token.json',
             'google_client_secret.json', 'id_rsa', 'id_ed25519'}
    result = set()
    for root in roots:
        root = Path(root)
        for path in root.rglob('*') if root.is_dir() else (root,):
            name = path.name.lower()
            if name in names or name.startswith('.env.') or name.endswith(('.key', '.p12', '.pfx', '_private.pem')):
                result.add(str(path))
    return sorted(result)


def _command(wid, root):
    """Empty root + explicit code/runtime mounts, never host /etc, /root, /run."""
    runtime_python = str(Path(PYTHON).resolve().parents[1])
    readonly = [runtime_python, PYTHON, '/opt/assimilis-wahgwan-hermes/pyvenv.cfg',
                '/opt/assimilis-wahgwan-hermes/lib/python3.14/site-packages', ENGINE,
                WEBUI + '/api', WEBUI + '/static', WEBUI + '/server.py',
                WEBUI + '/managed_agent_startup.py', MODULE, str(Path(MODULE).with_name('shared_transport.py')),
                '/usr/lib/x86_64-linux-gnu', '/usr/lib64',
                '/etc/ssl/certs/ca-certificates.crt', '/usr/bin/bash', '/usr/bin/env']
    # Deny this host's public interfaces too: public egress must not reach local services.
    interfaces = json.loads(subprocess.check_output(['ip', '-j', 'address', 'show'], text=True))
    host_ips = [a['local'] for interface in interfaces for a in interface.get('addr_info', [])]
    deny = DENY + ' ' + ' '.join(str(ipaddress.ip_network(a, strict=False)) for a in host_ips)
    masks = credential_paths(readonly[:10])
    (root / 'etc/masked-credentials.json').write_text(json.dumps(masks))
    opaque = root / 'etc/credential-denied'
    opaque.touch(mode=0o000, exist_ok=True)
    opaque.chmod(0o000)
    readonly += [str(opaque) + ':' + p for p in masks]
    props = [
        'DynamicUser=yes', 'UMask=0077', 'RootDirectory=' + str(root), 'MountAPIVFS=yes',
        'StateDirectory=assimilis-native/' + wid, 'StateDirectoryMode=0700',
        'RuntimeDirectory=assimilis-native-' + wid, 'RuntimeDirectoryMode=0700',
        'BindPaths=/var/lib/assimilis-native/' + wid + ':/state ' + str(socket_directory(wid)) + ':/ipc',
        'BindReadOnlyPaths=' + ' '.join(readonly),
        'InaccessiblePaths=' + ' '.join('-' + p for p in masks),
        'ProtectSystem=strict', 'ReadWritePaths=/state /ipc',
        'TemporaryFileSystem=/tmp:rw,nosuid,nodev,noexec,size=128M /var/tmp:rw,nosuid,nodev,noexec,size=16M',
        'ProtectHome=yes', 'PrivateDevices=yes', 'NoNewPrivileges=yes',
        'CapabilityBoundingSet=', 'AmbientCapabilities=', 'ProtectKernelTunables=yes',
        'ProtectKernelModules=yes', 'ProtectKernelLogs=yes', 'ProtectControlGroups=yes',
        'ProtectClock=yes', 'ProtectHostname=yes', 'ProtectProc=invisible', 'ProcSubset=pid',
        'RestrictSUIDSGID=yes', 'LockPersonality=yes', 'RestrictNamespaces=yes',
        'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX', 'RestrictRealtime=yes',
        'SystemCallArchitectures=native', 'SystemCallFilter=~@mount @reboot @swap @raw-io @module @debug @obsolete @privileged',
        'SystemCallErrorNumber=EPERM',
        'IPAddressDeny=' + deny, 'SocketBindDeny=any',
        'MemoryMax=900M', 'MemorySwapMax=0', 'TasksMax=128', 'CPUQuota=100%',
        'RuntimeMaxSec=infinity', 'Restart=on-failure', 'RestartSec=3', 'TimeoutStopSec=20', 'LimitNOFILE=1024', 'LimitCORE=0', 'LimitFSIZE=268435456',
        'WorkingDirectory=/state/workspace', 'StandardOutput=journal', 'StandardError=journal',
        'Environment=HOME=/state/home HERMES_HOME=/state/hermes '
        'HERMES_WEBUI_STATE_DIR=/state/webui HERMES_WEBUI_DEFAULT_WORKSPACE=/state/workspace '
        'HERMES_WEBUI_AGENT_DIR=' + ENGINE + ' HERMES_WEBUI_PYTHON=' + PYTHON + ' '
        'HERMES_WEBUI_TRUSTED_AUTH_HEADER=X-Assimilis-Client '
        'HERMES_WEBUI_TRUSTED_PROXY_CIDRS=127.0.0.1/32 '
        'PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/usr/bin:/bin '
        'SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt TMPDIR=/tmp',
    ]
    result = ['systemd-run', '--quiet', '--collect', '--unit=assimilis-native-' + wid]
    for prop in props:
        result += ['--property=' + prop]
    return result + [PYTHON, '-I', '-B', MODULE, '_serve', wid]


def canonical_developer(principal_id):
    try:
        with contextlib.closing(sqlite3.connect('file:' + str(ACCOUNTS) + '?mode=ro', uri=True, timeout=2)) as db:
            row = db.execute('SELECT role,enabled FROM users WHERE id=?', (principal_id,)).fetchone()
        return bool(row and row[0] == 'developer' and row[1] == 1)
    except (sqlite3.Error, OSError):
        return False


def developer_command(wid):
    """Explicitly trusted system administrator; private profile, NOT an OS sandbox."""
    state = state_path(wid)
    env = {'HOME': '/state/home', 'HERMES_HOME': '/state/hermes',
           'HERMES_WEBUI_STATE_DIR': '/state/webui', 'HERMES_WEBUI_DEFAULT_WORKSPACE': '/state/workspace',
           'HERMES_WEBUI_AGENT_DIR': ENGINE, 'HERMES_WEBUI_PYTHON': PYTHON,
           'HERMES_WEBUI_TRUSTED_AUTH_HEADER': 'X-Assimilis-Client', 'HERMES_WEBUI_TRUSTED_PROXY_CIDRS': '127.0.0.1/32',
           'ASSIMILIS_DEVELOPER_MODE': '1', 'ASSIMILIS_NATIVE_STATE': '/state',
           'ASSIMILIS_NATIVE_SOCKET_DIR': '/ipc',
           'ASSIMILIS_SHARED_MODELS_SOCKET': '/ipc/m.sock',
           'PATH': '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
           'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONUNBUFFERED': '1'}
    props = ['User=root', 'UMask=0077', 'RuntimeDirectory=assimilis-native-' + wid,
             'RuntimeDirectoryMode=0700', 'WorkingDirectory=/state/workspace', 'PrivateMounts=yes',
             'BindPaths=' + str(state) + ':/state ' + str(socket_directory(wid)) + ':/ipc',
             'MemoryMax=2G', 'TasksMax=256', 'CPUQuota=100%', 'Restart=on-failure', 'RestartSec=3',
             'RuntimeMaxSec=infinity', 'Environment=' + ' '.join(k + '=' + v for k,v in env.items())]
    return ['systemd-run', '--quiet', '--collect', '--unit=assimilis-native-' + wid] + ['--property=' + x for x in props] + [PYTHON, '-I', '-B', MODULE, '_serve', wid]


def _prepare(wid):
    _directory(RUN)
    _directory(ROOTS)
    root = ROOTS / wid
    _directory(root, 0o755)
    root.chmod(0o755)
    for name in ('etc', 'state', 'ipc', 'tmp', 'var/tmp', 'usr/bin', 'usr/lib', 'opt'):
        (root / name).mkdir(parents=True, exist_ok=True, mode=0o755)
    # Use public DNS; there is deliberately NO private/loopback IP allow exception.
    (root / 'etc/resolv.conf').write_text('nameserver 1.1.1.1\nnameserver 8.8.8.8\noptions timeout:2 attempts:2\n')
    (root / 'etc/nsswitch.conf').write_text('hosts: files dns\npasswd: files\ngroup: files\n')
    for link, target in (('lib', 'usr/lib'), ('lib64', 'usr/lib64'), ('bin', 'usr/bin'), ('usr/bin/sh', 'bash')):
        if not (root / link).is_symlink():
            (root / link).symlink_to(target)
    # StateDirectory is created/chowned by systemd before ExecStart; prepare only new state.
    _directory(PRIVATE)
    state = state_path(wid)
    if not state.exists():
        state.mkdir(mode=0o700)
        for name in ('home', 'hermes', 'webui', 'workspace'):
            (state / name).mkdir(mode=0o700)
    return root


def _health(path):
    conn = http.client.HTTPConnection('localhost', timeout=1)
    try:
        conn.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        conn.sock.settimeout(1)
        conn.sock.connect(str(path))
        conn.request('GET', '/health', headers={'Host': 'elevedenbot.tech'})
        response = conn.getresponse()
        response.read()
        return response.status == 200
    except (OSError, http.client.HTTPException):
        return False
    finally:
        conn.close()


def ensure_worker(principal_id):
    """Return a ready AF_UNIX path. Input MUST come from canonical authenticated /me.

    Persistent state survives the one-hour resource lease. Startup never falls
    back to owner state. No production activation is performed by importing this.
    """
    wid = worker_id(principal_id)
    _root_only()
    _directory(RUN)
    lock = RUN / (wid + '.lock')
    fd = os.open(lock, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        if account_allowed(principal_id):
            remember_principal(principal_id)
        path = socket_directory(wid) / 'http.sock'
        desired = 'developer' if canonical_developer(principal_id) else 'client'
        authority = RUN / (wid + '.authority')
        previous = authority.read_text() if authority.exists() else 'client'
        if desired != previous:
            stop_worker(principal_id)
            # Force systemd's StateDirectory ownership migration after a root
            # developer wrote 0600 files into a formerly DynamicUser-owned tree.
            if previous == 'developer' and desired == 'client' and state_path(wid).exists():
                os.chown(state_path(wid), 0, 0, follow_symlinks=False)
        if _health(path):
            return str(path)
        unit = 'assimilis-native-' + wid + '.service'
        active = subprocess.run(['systemctl', 'is-active', '--quiet', unit]).returncode == 0
        if not active:
            root = _prepare(wid)
            subprocess.run(developer_command(wid) if desired == 'developer' else _command(wid, root), check=True, stdout=subprocess.DEVNULL)
            authority.write_text(desired)
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            if _health(path):
                return str(path)
            if subprocess.run(['systemctl', 'is-active', '--quiet', unit]).returncode != 0:
                break
            time.sleep(.25)
        logs = subprocess.run(['journalctl', '-u', unit, '-n', '35', '--no-pager', '-o', 'cat'], capture_output=True, text=True).stdout
        raise RuntimeError('native worker startup failed: ' + logs[-12000:])
    finally:
        os.close(fd)


def stop_worker(principal_id, *, purge=False):
    """Administrative disposable-test cleanup, not exposed to the browser."""
    _root_only()
    wid = worker_id(principal_id)
    subprocess.run(['systemctl', 'stop', 'assimilis-native-' + wid + '.service'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if purge:
        shutil.rmtree(state_path(wid), ignore_errors=True)
        alias = Path('/var/lib/assimilis-native') / wid
        if alias.is_symlink():
            alias.unlink()
        shutil.rmtree(ROOTS / wid, ignore_errors=True)
        lock = RUN / (wid + '.lock')
        lock.unlink(missing_ok=True)


def _containment():
    """Fail closed on filesystem containment regressions before loading native code."""
    errors = {}
    def denied(path):
        try:
            fd = os.open(path, os.O_WRONLY)
        except OSError as error:
            errors[path] = error.errno
            return error.errno in (13, 30) and Path(path).is_file() and os.access(path, os.R_OK)
        os.close(fd)
        return False

    network_errors = {}
    def blocked(host):
        try:
            with socket.create_connection((host, 22), timeout=.5):
                return False
        except OSError as error:
            network_errors[host] = type(error).__name__ + ':' + str(error.errno)
            return isinstance(error, TimeoutError) or error.errno in (1, 13)

    def unavailable(path):
        try:
            return not any(Path(path).iterdir())
        except OSError:
            return True

    evidence = dict(uid=os.getuid(), source_write_denied=denied(WEBUI + '/server.py'),
                    engine_write_denied=denied(ENGINE + '/run_agent.py'),
                    owner_unavailable=all(unavailable(p) for p in ('/root', '/home', '/etc/eleveden', '/opt/Elevedenbot', '/var/lib/assimilis-controlplane')),
                    other_tenants_unavailable=not Path('/var/lib/private').exists(),
                    loopback_denied=blocked('127.0.0.1'), private_denied=blocked('10.0.0.1'))
    try:
        socket.getaddrinfo('example.com', 443)
        evidence['dns_ok'] = True
    except OSError:
        evidence['dns_ok'] = False
    try:
        with socket.create_connection(('1.1.1.1', 443), timeout=3):
            evidence['public_ok'] = True
    except OSError:
        evidence['public_ok'] = False
    def unreadable(path):
        try:
            with open(path, 'rb'):
                return False
        except OSError:
            return True

    masks = json.loads(Path('/etc/masked-credentials.json').read_text())
    evidence['credential_path_denials'] = {p: unreadable(p) for p in masks}
    evidence['shared_credentials_unavailable'] = all(evidence['credential_path_denials'].values())
    evidence['masked_credential_paths'] = masks
    evidence['loopback_denial'] = network_errors.get('127.0.0.1')
    evidence['private_denial'] = network_errors.get('10.0.0.1')
    evidence['source_write_errno'] = errors.get(WEBUI + '/server.py')
    evidence['engine_write_errno'] = errors.get(ENGINE + '/run_agent.py')
    Path('/state/containment.json').write_text(json.dumps(evidence))
    if evidence['uid'] == 0 or not all(evidence[k] for k in ('source_write_denied', 'engine_write_denied', 'owner_unavailable', 'other_tenants_unavailable', 'shared_credentials_unavailable', 'loopback_denied', 'private_denied')):
        raise RuntimeError('filesystem containment failed: ' + json.dumps(evidence))


def account_allowed(principal_id):
    """Read canonical role/enabled metadata only; never keys or customer content."""
    try:
        connection = sqlite3.connect('file:' + str(ACCOUNTS) + '?mode=ro', uri=True, timeout=2)
        try:
            row = connection.execute('SELECT role,enabled FROM users WHERE id=?', (principal_id,)).fetchone()
        finally:
            connection.close()
        return bool(row and row[0] in ('client', 'admin', 'staff', 'developer') and row[1] == 1)
    except (sqlite3.Error, OSError):
        return False


def remember_principal(principal_id):
    _root_only()
    wid = worker_id(principal_id)
    _directory(REGISTRY)
    target = REGISTRY / (wid + '.json')
    temporary = REGISTRY / (wid + '.tmp')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'w') as stream:
        json.dump({'principal_id': principal_id}, stream)
    temporary.replace(target)


def registered_principals():
    _root_only()
    if not REGISTRY.exists():
        return []
    _directory(REGISTRY)
    result = []
    for path in sorted(REGISTRY.glob('nw-*.json')):
        try:
            st = path.lstat()
            if path.is_symlink() or st.st_uid != 0 or st.st_mode & 0o022 or st.st_size > 2048:
                continue
            principal = json.loads(path.read_text())['principal_id']
            if path.stem == worker_id(principal):
                result.append(principal)
        except (ValueError, KeyError, OSError, TypeError):
            continue
    return result


def watch_workers():
    """Boot recovery and bounded disabled-account shutdown, owned by the broker."""
    _root_only()
    _directory(RUN)
    fd = os.open(RUN / 'scheduler-watch.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        while True:
            for principal in registered_principals():
                try:
                    if account_allowed(principal):
                        ensure_worker(principal)
                    else:
                        stop_worker(principal)
                except Exception as error:
                    print('tenant supervisor check failed: ' + type(error).__name__, file=sys.stderr, flush=True)
            time.sleep(10)
    finally:
        os.close(fd)


def gateway_command(wid):
    state_path(wid)
    return [PYTHON, '-I', '-B', MODULE, '_gateway', wid]


def supervise_gateway(wid, stop_event):
    """Same sandbox, same client UID/home. No owner runtime or inherited root env."""
    delay = 3
    while not stop_event.is_set():
        child = None
        try:
            child = subprocess.Popen(gateway_command(wid), stdin=subprocess.DEVNULL)
            started = time.monotonic()
            while not stop_event.wait(1):
                if child.poll() is not None:
                    break
            if time.monotonic() - started > 60:
                delay = 3
        except OSError as error:
            print('tenant gateway launch failed: ' + type(error).__name__, file=sys.stderr, flush=True)
        finally:
            if child is not None and child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait(timeout=5)
        if stop_event.wait(delay):
            return
        delay = min(60, delay * 2)


def _serve(wid):
    developer = os.geteuid() == 0 and os.environ.get('ASSIMILIS_DEVELOPER_MODE') == '1'
    if os.geteuid() == 0 and not developer:
        raise PermissionError('refusing unapproved root native worker')
    os.umask(0o077)
    base = Path(os.environ.get('ASSIMILIS_NATIVE_STATE', '/state'))
    if not developer:
        _containment()
    else:
        (base / 'containment.json').write_text(json.dumps({'trusted_system_administrator': True, 'uid': 0}))
    sys.path.insert(0, str(Path(MODULE).parent))
    from shared_transport import install, register_provider
    install()
    sys.path.insert(0, ENGINE)
    register_provider()
    sys.path.insert(0, WEBUI)
    with contextlib.redirect_stdout(sys.stderr):
        native = importlib.import_module('server')
        # Preserve native main()'s required directories without invoking its TCP
        # listener, dependency installer, gateway daemon, or owner discovery.
        for directory in (native.STATE_DIR, native.SESSION_DIR, native.DEFAULT_WORKSPACE):
            directory.mkdir(parents=True, exist_ok=True)
        evidence_path = base / 'containment.json'
        evidence = json.loads(evidence_path.read_text())
        try:
            importlib.import_module('run_agent')
            evidence['engine_imported'] = True
        except Exception as error:
            evidence['engine_imported'] = False
            evidence['engine_import_error'] = type(error).__name__ + ': ' + str(error)
            raise RuntimeError('native engine import failed: ' + evidence['engine_import_error']) from error
        finally:
            evidence_path.write_text(json.dumps(evidence))

    class UnixNativeServer(native.QuietHTTPServer):
        address_family = socket.AF_UNIX

        def server_bind(self):
            socketserver.TCPServer.server_bind(self)
            self.server_name, self.server_port = 'elevedenbot.tech', 443

        def get_request(self):
            client, _ = self.socket.accept()
            _, uid, _ = struct.unpack('3i', client.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i')))
            if uid != 0:
                client.close()
                raise PermissionError('only the root authenticated broker may connect')
            return client, ('127.0.0.1', 0)

    gateway_stop = threading.Event()
    threading.Thread(target=supervise_gateway, args=(wid, gateway_stop), daemon=True, name='tenant-gateway-supervisor').start()
    path = str(Path(os.environ.get('ASSIMILIS_NATIVE_SOCKET_DIR', '/ipc')) / 'http.sock')
    Path(path).unlink(missing_ok=True)
    native._ignore_sigpipe()
    try:
        with UnixNativeServer(path, native.Handler) as server:
            server.serve_forever(poll_interval=.25)
    finally:
        gateway_stop.set()


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ('ensure', '_serve', '_gateway', 'watch'):
        print('usage: native_workspace.py ensure <canonical-principal-id>', file=sys.stderr)
        return 2
    try:
        if sys.argv[1] == 'watch':
            watch_workers()
        elif sys.argv[1] == '_gateway':
            state_path(sys.argv[2])
            if os.geteuid() == 0 and os.environ.get('ASSIMILIS_DEVELOPER_MODE') != '1': raise PermissionError('refusing root tenant gateway')
            sys.path.insert(0, str(Path(MODULE).parent))
            from shared_transport import install
            install()
            sys.path.insert(0, ENGINE)
            from gateway.run import main as gateway_main
            sys.argv = [MODULE]
            gateway_main()
        elif sys.argv[1] == '_serve':
            _serve(sys.argv[2])
        else:
            with contextlib.redirect_stdout(sys.stderr):
                path = ensure_worker(sys.argv[2])
            print(json.dumps({'socket': path}), flush=True)
        return 0
    except Exception as error:
        print(str(error), file=sys.stderr)
        return 1


def worker_id(principal_id):
    """Hash the exact authoritative identifier; never use it as a host path."""
    if not isinstance(principal_id, str) or not re.fullmatch(r'[A-Za-z0-9_@.:-]{1,256}', principal_id) or '/' in principal_id:
        raise ValueError('invalid canonical principal identifier')
    return 'nw-' + hashlib.sha256(b'assimilis-native-v1\0' + principal_id.encode()).hexdigest()


if __name__ == '__main__':
    sys.exit(main())
