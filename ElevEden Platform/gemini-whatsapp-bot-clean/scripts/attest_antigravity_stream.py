#!/usr/bin/python3
"""Renew non-secret stream evidence for the current native Hermes gateway run."""
import json,os,re,subprocess,time
from pathlib import Path
proof=Path('/etc/eden-antigravity/stream-evidence.json')
# Always revoke old evidence first; an unavailable gateway remains fail-closed.
proof.unlink(missing_ok=True)
env={**os.environ,'HERMES_HOME':'/root/.hermes'}
try:
    flag=subprocess.run(['/root/.local/bin/hermes','config','get','platforms.api_server.tool_progress_events'],env=env,capture_output=True,text=True,timeout=15)
    if flag.returncode or flag.stdout.strip().lower()!='true': raise RuntimeError('tool event configuration is not enabled')
    for attempt in range(40):
        listeners=subprocess.run(['/usr/bin/ss','-ltnpH','sport = :8642'],capture_output=True,text=True,timeout=3).stdout
        match=re.search(r'pid=(\d+)',listeners)
        if match:
            pid=int(match[1]);raw=Path('/proc',str(pid),'stat').read_text();ticks=raw[raw.rfind(')')+2:].split()[19]
            command=Path('/proc',str(pid),'cmdline').read_bytes()
            if b'gateway' not in command: raise RuntimeError('unexpected process on the gateway port')
            payload={'toolProgressEvents':True,'gatewayPid':pid,'gatewayStartTicks':ticks}
            proof.parent.mkdir(mode=0o755,parents=True,exist_ok=True)
            temporary=proof.with_suffix('.new')
            fd=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o644)
            with os.fdopen(fd,'w') as handle:json.dump(payload,handle)
            os.replace(temporary,proof)
            print('Antigravity stream evidence renewed for gateway PID',pid)
            break
        time.sleep(1)
    else:raise RuntimeError('gateway listener not ready')
except Exception as exc:
    print('Antigravity stream evidence unavailable:',type(exc).__name__)
    # Do not take down the primary gateway because optional backup proof is missing.
