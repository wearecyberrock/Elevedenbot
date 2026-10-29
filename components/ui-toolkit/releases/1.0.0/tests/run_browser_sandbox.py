"""Operator-only constrained browser verification; never a model-facing command runner."""
from pathlib import Path
import json,os,subprocess,shutil
ROOT=Path('/opt/assimilis/staging/ui-toolkit-release')
source=Path('/run/assimilis-ui-deps-source')
if not source.exists():source.symlink_to('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules',target_is_directory=True)
assert source.resolve()==Path('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules')
props=['DynamicUser=yes','PrivateNetwork=yes','ProtectSystem=strict','ProtectHome=yes','PrivateTmp=yes','NoNewPrivileges=yes','MemoryMax=768M','TasksMax=128','CPUQuota=100%','RuntimeMaxSec=60','RuntimeDirectory=assimilis-ui-sandbox','RuntimeDirectoryMode=0700','RuntimeDirectoryPreserve=yes','TemporaryFileSystem=/opt:ro','BindReadOnlyPaths=/opt/assimilis/staging/ui-toolkit-release:/opt/ui-release /run/assimilis-ui-deps-source:/opt/ui-deps/node_modules /opt/google/chrome:/opt/google/chrome','InaccessiblePaths=-/var/lib/assimilis-controlplane -/var/lib/private/assimilis-native -/run/assimilis-wahgwan-link']
cmd=['systemd-run','--wait','--pipe','--collect','--unit=assimilis-ui-sandbox']
for prop in props:cmd+=['--property='+prop]
cmd+=['/usr/bin/env','-i','PATH=/usr/bin:/bin','HOME=/run/assimilis-ui-sandbox','TMPDIR=/run/assimilis-ui-sandbox','UI_ROOT=/opt/ui-release','/usr/bin/node','/opt/ui-release/tests/browser_job.cjs']
p=subprocess.run(cmd,text=True,capture_output=True,timeout=80)
print(p.stdout);print(p.stderr);print('Sandbox exit:',p.returncode)
if p.returncode:raise SystemExit(p.returncode)
source_dir=Path('/run/assimilis-ui-sandbox');out=ROOT/'evidence';out.mkdir(exist_ok=True)
for name in ['browser-result.json','native-mobile.png','motion-mobile.png','anime-mobile.png']:
 path=source_dir/name
 if path.is_file():shutil.copy2(path,out/name)
record=json.loads((out/'browser-result.json').read_text());assert record['uid']!=0 and not record['unexpected_requests']
print('Nonroot render evidence copied to',out)
