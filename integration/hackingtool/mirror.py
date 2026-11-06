#!/usr/bin/python3
"""Mirror only fixed, non-secret toolbox inventory for the unprivileged worker."""
import datetime
import json
import os
from pathlib import Path
import resource
import subprocess
import tempfile

DIRECTORY=Path('/var/lib/assimilis-toolbox')

def bounded_output():
    def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(1_000_000,1_000_000))
    with tempfile.TemporaryFile(dir='/root/.hermes/cache/scratch') as output:
        p=subprocess.Popen(['/usr/bin/docker','exec','assimilis-hackingtools','/opt/toolbox/venv/bin/python','/opt/toolbox/inventory.py'],stdout=output,stderr=subprocess.DEVNULL,preexec_fn=limit)
        try:code=p.wait(timeout=8)
        except subprocess.TimeoutExpired:p.kill();p.wait();raise RuntimeError('Inventory timed out')
        output.seek(0);raw=output.read(1_000_001)
        if code or len(raw)>1_000_000:raise RuntimeError('Inventory unavailable or oversized')
        data=json.loads(raw)
        if not isinstance(data,dict) or len(data.get('catalog',[]))!=219:raise RuntimeError('Invalid inventory envelope')
        allowed={'key','installed','executablePath','sourcePresent','manualMenuAvailable','risk','requirements','hardwareRequired','defaultParallel','reason'}
        rows=[]
        for r in data['catalog']:
            if not isinstance(r,dict) or not isinstance(r.get('key'),str):raise RuntimeError('Invalid inventory row')
            rows.append({k:v for k,v in r.items() if k in allowed})
        return {'available':True,'catalog':rows,'smokeExecutables':data.get('smokeExecutables',{})}

def main():
    DIRECTORY.mkdir(mode=0o755,parents=True,exist_ok=True)
    try:data=bounded_output()
    except (OSError,ValueError,RuntimeError):data={'available':False,'catalog':[],'error':'Toolbox inventory is unavailable; no host fallback.'}
    data['checkedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    target=DIRECTORY/'status.json';temp=target.with_suffix('.tmp')
    temp.write_text(json.dumps(data)+'\n');temp.chmod(0o644);os.replace(temp,target)
    print(json.dumps({'available':data['available'],'entries':len(data['catalog']),'checkedAt':data['checkedAt']}))

if __name__=='__main__':main()
