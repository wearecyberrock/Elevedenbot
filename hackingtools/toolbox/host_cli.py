#!/usr/bin/python3
"""Owner-only CLI for the dedicated toolbox, never a generic Docker proxy."""
import json
import os
from pathlib import Path
import subprocess
import sys

NAME='assimilis-hackingtools'
LABEL='tech.assimilis.owner-toolbox'
CONFIG=Path('/opt/assimilis/integration/hackingtool/toolbox-config.json')

def command(argv,tty):
    prefix=['/usr/bin/docker','exec','-i']
    if tty:prefix.append('-t')
    prefix+=['--workdir','/workspace','--env','TERM='+os.environ.get('TERM','xterm-256color'),'--env','PS1=[toolbox] \\w # ',NAME]
    def session(name,program):return prefix+['/usr/bin/tmux','-u','new-session','-A','-s',name,*program] if tty else prefix+program
    if not argv:return session('manual-shell',['/bin/bash','--noprofile','--norc','-i'])
    if argv[0]=='--tui':return session('hackingtool-main',['/opt/toolbox/venv/bin/hackingtool',*argv[1:]])
    if len(argv)==2 and argv[0]=='--tool':
        rows=json.loads((CONFIG.parent/'toolbox-catalog.json').read_text())
        if argv[1] not in {r['key'] for r in rows}:raise ValueError('Unknown tool identifier')
        return session('tool-'+argv[1].replace('.','-'),['/usr/local/bin/toolbox-ui',argv[1]])
    raise ValueError('Use hackingtools for a shell; hackingtools --tui; or hackingtools --tool TOOL_ID')

def main():
    if os.geteuid()!=0:
        print('This command is restricted to the owner runtime.',file=sys.stderr);return 77
    config=json.loads(CONFIG.read_text())
    info=json.loads(subprocess.check_output(['/usr/bin/docker','container','inspect',NAME],text=True))[0]
    if info['Config'].get('Labels',{}).get(LABEL)!='1' or info['Image']!=config['image'] or not info['State']['Running']:
        print('Dedicated toolbox unavailable or changed. No host-shell fallback was used.',file=sys.stderr);return 78
    host=info['HostConfig'];volumes={(m['Destination'],m.get('Name')) for m in info['Mounts']}
    valid_volumes={('/root','assimilis-hackingtools-home'),('/workspace','assimilis-hackingtools-workspace')}
    allowed_caps={'CAP_CHOWN','CAP_DAC_OVERRIDE','CAP_FOWNER','CAP_FSETID','CAP_SETGID','CAP_SETUID'}
    if host['Privileged'] or host['NetworkMode']!=NAME or host.get('PidMode') or host.get('Devices') or host.get('DeviceRequests') or set(host.get('CapAdd') or [])-allowed_caps or volumes!=valid_volumes or any(m['Type']!='volume' for m in info['Mounts']):
        print('Unexpected toolbox mount or privilege configuration. Launch blocked.',file=sys.stderr);return 78
    argv=['--tui',*sys.argv[1:]] if Path(sys.argv[0]).name=='hackingtool' else sys.argv[1:]
    args=command(argv,sys.stdin.isatty() and sys.stdout.isatty())
    print('Assimilis toolbox — isolated from owner-host files. Installations persist; authorized targets only.',flush=True)
    os.execv(args[0],args)

if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,OSError,subprocess.CalledProcessError) as exc:
        print('Toolbox launch failed: '+str(exc),file=sys.stderr);sys.exit(78)
