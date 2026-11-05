#!/usr/bin/python3
"""Owner-only, credential-free sandbox launcher for the pinned intake TUI.
This is not promotion of upstream installers/tools into the owner runtime.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import signal
import uuid

BASE = Path('/opt/assimilis/integration/hackingtool')
SOURCE = Path('/opt/assimilis-intake/chappa-20261104/sources/hackingtool_v2')
PYTHON = '/opt/assimilis/staging/hackingtool-runtime/bin/python'
MOUNT = '/opt/assimilis/staging/hackingtool-source-mount'
HOME_MOUNT = '/opt/assimilis/staging/hackingtool-check-mount'
CHECK = '''import json,os,socket,pathlib
s=socket.socket();s.settimeout(.5)
try:s.connect(('1.1.1.1',443));network=True
except OSError:network=False
finally:s.close()
caps=next(l.split()[1] for l in pathlib.Path('/proc/self/status').read_text().splitlines() if l.startswith('CapEff:'))
print(json.dumps(dict(uid=os.getuid(),owner_readable=os.access('/root/.hermes/config.yaml',os.R_OK),network=network,system_writable=os.access('/etc',os.W_OK),capabilities=caps)))
'''

def main():
    if os.geteuid() != 0:
        print('This launcher is restricted to the authenticated owner runtime.', file=sys.stderr)
        return 77
    if sys.argv[1:] not in ([], ['--classic'], ['--help'], ['--sandbox-check']):
        print('Supported: hackingtool [--classic | --help | --sandbox-check]. Headless pipelines are not enabled.', file=sys.stderr)
        return 64
    manifest = json.loads((BASE/'source-manifest.json').read_text())
    for name, digest in manifest['sha256'].items():
        p = SOURCE/name
        if p.is_symlink() or not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest() != digest:
            print('HackingTool source integrity check failed: '+name, file=sys.stderr)
            return 78
    actual = {str(p.relative_to(SOURCE)) for p in SOURCE.rglob('*') if p.is_file() or p.is_symlink()}
    if actual != set(manifest['sha256']):
        print('HackingTool source inventory changed; re-review required.', file=sys.stderr)
        return 78
    check = sys.argv[1:] == ['--sandbox-check']
    scratch = Path(tempfile.mkdtemp(prefix='hackingtool-',dir='/root/.hermes/cache/scratch'))
    os.chown(scratch,65534,65534)
    unit = 'assimilis-hackingtool-' + uuid.uuid4().hex
    args=['/usr/bin/systemd-run','--unit='+unit,'--quiet','--wait','--collect','--pipe' if check or not sys.stdin.isatty() else '--pty']
    props={
        'User':'nobody','Group':'nogroup','PrivateNetwork':'yes','ProtectSystem':'strict',
        'ProtectHome':'yes','NoNewPrivileges':'yes','CapabilityBoundingSet':'',
        'RestrictSUIDSGID':'yes','ProtectKernelTunables':'yes','ProtectKernelModules':'yes',
        'ProtectControlGroups':'yes','PrivateIPC':'yes','LockPersonality':'yes',
        'RuntimeMaxSec':'3600','MemoryMax':'512M','TasksMax':'64',
        'BindPaths':str(scratch)+':'+HOME_MOUNT,
        'BindReadOnlyPaths':str(SOURCE)+':'+MOUNT,
        'ReadWritePaths':HOME_MOUNT,
        'InaccessiblePaths':'-/run/dbus -/run/systemd/private /run/user /var/lib /var/log /opt/Elevedenbot /opt/assimilis/runtime /opt/assimilis/webui',
        'WorkingDirectory':HOME_MOUNT,
    }
    for key,value in props.items():args+=['-p',key+'='+value]
    for key,value in {'HOME':HOME_MOUNT,'TMPDIR':HOME_MOUNT,'PYTHONPATH':MOUNT+'/src',
                      'PYTHONDONTWRITEBYTECODE':'1','TERM':os.environ.get('TERM','xterm-256color'),
                      'LANG':'C.UTF-8','PATH':'/usr/bin:/bin'}.items():
        args+=['-E',key+'='+value]
    args += [PYTHON,'-c',CHECK] if check else [PYTHON,'-m','hackingtool',*sys.argv[1:]]
    if not check:
        print('HackingTool sandbox: no network or owner files. Catalog presence does not mean tools are installed.',flush=True)
    def interrupted(signum, frame):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupted)
    try:
        return subprocess.run(args,env={'PATH':'/usr/bin:/bin','TERM':os.environ.get('TERM','xterm-256color'),'LANG':'C.UTF-8'}).returncode
    except KeyboardInterrupt:
        return 130
    finally:
        subprocess.run(['/usr/bin/systemctl','stop',unit+'.service'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15)
        shutil.rmtree(scratch)

if __name__=='__main__':sys.exit(main())
