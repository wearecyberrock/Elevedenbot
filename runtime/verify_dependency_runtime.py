"""Offline two-worker import gate. No provider credentials, egress or customer state."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import uuid

ROOT=Path(__file__).resolve().parent

def main():
    provenance=json.loads((ROOT/'probe-provenance.json').read_text())
    engine=ROOT/'hermes-release/hermes-agent';deps=ROOT/'sealed-deps-quarantine'
    dependency_inventory=json.loads((deps/'.assimilis-dependency-hashes.json').read_text())['sha256']
    engine_inventory=json.loads((ROOT/'engine-files.sha256.json').read_text())
    for base,inventory in [(engine,engine_inventory),(deps,dependency_inventory)]:
        for name,want in inventory.items():
            target=base/name
            if target.is_symlink() or hashlib.sha256(target.read_bytes()).hexdigest()!=want:raise RuntimeError('Artifact drift: '+name)
    actual={str(f.relative_to(deps)) for f in deps.rglob('*') if f.is_file()}
    if actual!=set(dependency_inventory)|{'.assimilis-dependency-hashes.json'}:raise RuntimeError('Unexpected dependency files')
    def worker(tenant):
        name='assimilis-import-'+uuid.uuid4().hex[:10]
        command=['docker','create','-i','--name',name,'--pull=never','--network=none','--read-only','--user=65532:65532','--init','--cap-drop=ALL','--security-opt=no-new-privileges=true','--pids-limit=64','--memory=512m','--memory-swap=512m','--cpus=0.5','--ulimit=nofile=256:256','--tmpfs=/state:rw,noexec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700','--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700','--mount',f'type=bind,src={engine},dst=/engine,readonly','--mount',f'type=bind,src={deps},dst=/deps,readonly','--env=HOME=/state','--env=HERMES_HOME=/state/hermes','--env=XDG_CACHE_HOME=/state/cache','--env=XDG_CONFIG_HOME=/state/config','--env=TMPDIR=/tmp','--env=PYTHONDONTWRITEBYTECODE=1','--env=PYTHONPATH=/deps',provenance['docker_image_id'],'/python/bin/python3.14','-B','/probe.py']
        subprocess.run(command,check=True,capture_output=True,text=True)
        try:
            config=json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]
            host=config['HostConfig']
            assert host['NetworkMode']=='none' and host['ReadonlyRootfs'] and not host['Privileged'] and not host.get('PortBindings')
            assert config['Config']['User']=='65532:65532' and host['CapDrop']==['ALL']
            assert len(config['Mounts'])==2 and all(not m['RW'] for m in config['Mounts'])
            request={'tenant':tenant,'fixture_key':'noncredential-isolation-fixture','entrypoint_sha256':provenance['engine_entrypoint_sha256']}
            completed=subprocess.run(['docker','start','-ai',name],input=json.dumps(request),capture_output=True,text=True,timeout=60)
            state=json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]['State']
            lines=completed.stdout.splitlines()
            result=json.loads(lines[-1]) if lines else {'error':completed.stderr[-3000:]}
            return result | {'tenant':tenant,'exit_code':state['ExitCode'],'oom_killed':state['OOMKilled'],'read_only_dependencies_verified':True}
        finally:subprocess.run(['docker','rm','-f',name],check=True,capture_output=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(worker,['tenant-a','tenant-b']))
    report={'purpose':'Concurrent offline dependency import and containment; no inference','workers':results,'passed':all(r.get('engine_import')=='ok' and r.get('containment_passed') and r['exit_code']==0 for r in results)}
    (ROOT/'dependency-import-results.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
    return 0 if report['passed'] else 1

if __name__=='__main__':raise SystemExit(main())
