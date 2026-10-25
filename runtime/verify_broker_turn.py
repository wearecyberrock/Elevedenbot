"""Offline-only acceptance: real AIAgent -> loopback relay -> Unix -> HTTP fixture.
No external provider, account auth or production deployment. Host imports stdlib
and our broker only. Downloaded engine/dependencies execute ONLY non-root Docker.
"""
import concurrent.futures
import hashlib
import http.client
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid

ROOT = Path(__file__).resolve().parent
STATE = Path('/root/.local/state/assimilis-build/wahgwan')


def verify_derived(original, derived):
    """Bind the exact derived bytes to the independently checked frozen source.

    A derived artifact's own manifest cannot authorize changed or extra files.
    Only the pinned resvg-py RECORD subtraction is permitted; no code imports.
    """
    import csv
    baseline = json.loads((original/'.assimilis-dependency-hashes.json').read_text())['sha256']
    record = original/'resvg_py-0.4.0.dist-info/RECORD'
    removed = set()
    for row in csv.reader(record.read_text().splitlines()):
        name = row[0]
        relative = Path(name)
        if (relative.is_absolute() or '..' in relative.parts or name not in baseline
                or relative.parts[0] not in ('resvg_py','resvg_py-0.4.0.dist-info')):
            raise RuntimeError('unsafe exclusion RECORD')
        removed.add(name)
    expected = {k:v for k,v in baseline.items() if k not in removed}
    actual = {str(p.relative_to(derived)) for p in derived.rglob('*') if p.is_file()}
    if (any(p.is_symlink() for p in derived.rglob('*'))
            or actual-{'.assimilis-dependency-hashes.json'} != set(expected)):
        raise RuntimeError('derived artifact file set')
    for name,want in expected.items():
        if hashlib.sha256((derived/name).read_bytes()).hexdigest() != want:
            raise RuntimeError('derived artifact drift')
    return {'files':len(expected),'excluded_files':len(removed)}


def inside():
    import egress_broker as broker
    inputs = json.load(sys.stdin)
    grant = inputs.pop('grant')
    denial_probe = inputs.pop('_denial_probe', None)
    if denial_probe is not None:
        import socket
        import struct
        # Same contained UID/data socket as the real turn. Duplicate keys must
        # refuse before spending the valid turn capability.
        raw = ('{"grant":"'+grant+'","grant":"'+grant+'","payload":{}}').encode()
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
            conn.connect('/broker/egress.sock')
            conn.sendall(struct.pack('!I',len(raw))+raw)
            assert broker.receive(conn, broker.MAX_REQUEST) == {'error':'egress_denied'}
        for token in (denial_probe, 'x'*43):
            try:
                broker.Client('/broker/egress.sock',token).exchange({})
            except broker.Denied:
                pass
            else:
                raise AssertionError('revoked/unknown capability admitted')
    server = broker.relay(broker.Client('/broker/egress.sock',grant))
    thread = threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    endpoint = 'http://127.0.0.1:'+str(server.server_port)+'/v1'
    job = inputs | {'provider':'custom','base_url':endpoint,'api_key':grant}
    policy = {'version':1,'broker_base_url':endpoint,'models':[job['model']]}
    readfd,writefd = os.pipe()
    try:
        os.write(writefd,json.dumps(policy).encode());os.close(writefd);writefd=-1
        start = time.time()
        turn = subprocess.run(['/python/bin/python3.14','-B','/tenant_worker.py','--policy-fd',str(readfd)],
            input=json.dumps(job),text=True,capture_output=True,timeout=40,pass_fds=(readfd,),
            env={'HOME':'/state','HERMES_HOME':'/state/private','PATH':'/python/bin',
                 'PYTHONPATH':'/deps:/engine','PYTHONDONTWRITEBYTECODE':'1','TMPDIR':'/tmp'})
        result = json.loads(turn.stdout)
        assert turn.stderr == '' and grant not in turn.stdout
        assert turn.returncode == (0 if result['status']=='ok' else 1)
        print(json.dumps({'uid':os.getuid(),'started':start,'finished':time.time(),'result':result,
                          **({'malformed_revoked_unknown_denied':True} if denial_probe is not None else {})}))
    finally:
        os.close(readfd)
        if writefd >= 0:os.close(writefd)
        server.shutdown();server.server_close();thread.join(3)


def host():
    from verify_tenant_turn import preflight, digest
    import egress_broker as broker
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    provenance, counts = preflight()
    quarantine = STATE/'03-quarantine'
    quarantine.mkdir(mode=0o700,exist_ok=True)
    # NEW isolated artifact; frozen originals are never edited.
    for name in ('tenant_worker.py','egress_broker.py','verify_broker_turn.py'):
        shutil.copyfile(ROOT/name,quarantine/name)
    deps = quarantine/'deps-without-resvg'
    if not deps.exists():
        shutil.copytree(ROOT/'sealed-deps-quarantine',deps)
        import csv
        record = next(deps.glob('resvg_py-*.dist-info/RECORD'))
        entries = list(csv.reader(record.read_text().splitlines()))
        for row in entries:
            relative = Path(row[0])
            if relative.is_absolute() or '..' in relative.parts:
                raise RuntimeError('unsafe dependency RECORD')
            path = deps/relative
            if path.is_file():path.unlink()
        # This inventory is replaced ONLY in the new derived copy.
        inventory = deps/'.assimilis-dependency-hashes.json'
        inventory.unlink()
        mapping = {str(p.relative_to(deps)):digest(p) for p in deps.rglob('*') if p.is_file()}
        inventory.write_text(json.dumps({'files':len(mapping),'sha256':mapping},indent=2)+'\n')
    manifest = json.loads((deps/'.assimilis-dependency-hashes.json').read_text())
    for name,want in manifest['sha256'].items():
        assert digest(deps/name) == want
    derived_check = verify_derived(ROOT/'sealed-deps-quarantine',deps)
    code_hashes = {name:digest(quarantine/name) for name in ('tenant_worker.py','egress_broker.py','verify_broker_turn.py')}
    report = {'passed':False,'purpose':'offline fixture only; admission closed',
        'image_id':provenance['docker_image_id'],'original_hash_counts':counts,
        'code_sha256':code_hashes,'derived_dependency_inventory_sha256':digest(deps/'.assimilis-dependency-hashes.json'),
        'derived_dependency_files':manifest['files'],'excluded_unknown_license_package':'resvg-py==0.4.0',
        'derived_independent_binding':derived_check,
        'quarantine':str(quarantine),'requests':[]}
    calls = []; calls_lock = threading.Lock(); overlap = threading.Barrier(2)
    class Fixture(BaseHTTPRequestHandler):
        def log_message(self, format, *args):pass
        def do_POST(self):
            payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            with calls_lock:
                calls.append({'path':self.path,'authorization':self.headers.get('Authorization'),
                              'body':payload,'started':time.time()})
            overlap.wait(8)
            time.sleep(0.2)
            tenant = payload['model'].removeprefix('fixture-')
            chunk = {'id':'fixture','object':'chat.completion.chunk','created':1,'model':payload['model'],
                'choices':[{'index':0,'delta':{'content':'fixture-response-'+tenant},'finish_reason':None}]}
            final = dict(chunk,choices=[{'index':0,'delta':{},'finish_reason':'stop'}])
            raw = ('data: '+json.dumps(chunk)+'\n\ndata: '+json.dumps(final)+'\n\ndata: [DONE]\n\n').encode()
            self.send_response(200);self.send_header('Content-Type','text/event-stream')
            self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
    fixture = ThreadingHTTPServer(('127.0.0.1',0),Fixture)
    ft = threading.Thread(target=fixture.serve_forever,daemon=True);ft.start()
    class Local(broker.HTTPS):
        def connection(self,host):
            assert host == 'api.openai.com'
            return http.client.HTTPConnection('127.0.0.1',fixture.server_port,timeout=2)
    valid = {}; authority = broker.Authority(check=lambda s: valid.get(s['tenant_id']) == s,sender=Local())
    names = []
    with tempfile.TemporaryDirectory(prefix='broker-',dir=quarantine) as directory:
        # Parent remains root-private on host. The mounted directory itself must
        # permit traversal by 65532; the single socket remains mode 0600/65532.
        os.chmod(directory,0o711)
        server = broker.Server(str(Path(directory)/'egress.sock'),authority,peer_uids={65532})
        os.chown(server.server_address,65532,65532)
        bt = threading.Thread(target=server.serve_forever,daemon=True);bt.start()
        def worker(tenant):
            scope = dict(tenant_id=tenant,user_id='same-user',account_id='same-account',
                         context_id='same-context',request_id='same-request',revision='1')
            valid[tenant] = scope
            job = dict(tenant_id=tenant,context_id='same-context',request_id='same-request',
                model='fixture-'+tenant,context_text='APPROVED-'+tenant,
                history=[{'role':'user','content':'HISTORY-'+tenant},{'role':'assistant','content':'PREVIOUS-'+tenant}],
                prompt='SENTINEL-'+tenant)
            grant = authority.issue(scope,'inference',{'provider':'openai','model':job['model'],
                'key':'fixture-selected-'+tenant},expected={'history':job['history'],'prompt':job['prompt'],
                    'context_text':job['context_text']})
            name = 'assimilis-broker-'+uuid.uuid4().hex[:12];names.append(name)
            args = ['docker','create','-i','--name',name,'--pull=never','--network=none','--read-only',
                '--user=65532:65532','--init','--cap-drop=ALL','--security-opt=no-new-privileges=true',
                '--pids-limit=64','--memory=512m','--memory-swap=512m','--cpus=0.5','--ulimit=nofile=256:256',
                '--tmpfs=/state:rw,noexec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700',
                '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700']
            mounts = [(ROOT/'hermes-release/hermes-agent','/engine'),(deps,'/deps'),
                (quarantine/'tenant_worker.py','/tenant_worker.py'),(quarantine/'egress_broker.py','/egress_broker.py'),
                (quarantine/'verify_broker_turn.py','/verify_broker_turn.py'),(Path(directory),'/broker'),
                (ROOT/'native-libs-quarantine/libgcc_s.so.1','/lib/x86_64-linux-gnu/libgcc_s.so.1')]
            for src,dst in mounts:args += ['--mount',f'type=bind,src={src},dst={dst},readonly']
            args += [provenance['docker_image_id'],'/python/bin/python3.14','-B','/verify_broker_turn.py','--inside']
            subprocess.run(args,check=True,capture_output=True,timeout=15)
            config = json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]
            h = config['HostConfig']
            assert h['NetworkMode']=='none' and h['ReadonlyRootfs'] and not h['Privileged']
            assert h['CapDrop']==['ALL'] and 'no-new-privileges=true' in h['SecurityOpt']
            assert config['Config']['User']=='65532:65532' and config['Image']==provenance['docker_image_id']
            assert h['Memory']==536870912 and h['MemorySwap']==536870912 and h['NanoCpus']==500000000
            assert h['PidsLimit']==64 and h['PidMode']!='host' and h['IpcMode']!='host' and not h.get('PortBindings')
            assert len(config['Mounts'])==len(mounts) and all(not m['RW'] for m in config['Mounts'])
            result = subprocess.run(['docker','start','-ai',name],input=json.dumps(job|{'grant':grant}),
                capture_output=True,text=True,timeout=60)
            assert result.returncode==0, result.stderr[-1000:]+result.stdout[-1000:]
            state = json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]['State']
            assert state['ExitCode']==0 and not state['OOMKilled']
            value = json.loads(result.stdout)
            assert value['uid']==65532 and value['result']=={'status':'ok','final_text':'fixture-response-'+tenant}, value
            value['tenant'] = tenant;value['docker_config_verified']=True
            return value
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(worker,['tenant-a','tenant-b']))
            assert len(calls)==2
            for call in calls:
                tenant = call['body']['model'].removeprefix('fixture-')
                assert call['authorization']=='Bearer fixture-selected-'+tenant
                assert call['path']=='/v1/chat/completions' and not call['body'].get('tools')
                messages = call['body']['messages']
                assert [m['role'] for m in messages]==['system','user','assistant','user']
                assert [m['content'] for m in messages[1:]]==['HISTORY-'+tenant,'PREVIOUS-'+tenant,'SENTINEL-'+tenant]
                assert 'APPROVED-'+tenant in messages[0]['content']
                other = 'tenant-b' if tenant=='tenant-a' else 'tenant-a'
                assert other not in json.dumps(call)
                report['requests'].append({'path':call['path'],'body':call['body'],'selected_key_matches':True})
            report['workers'] = results
            report['overlap_verified'] = max(r['started'] for r in results) < min(r['finished'] for r in results)
            report['passed'] = report['overlap_verified']
        except Exception as error:
            report['blocker'] = type(error).__name__+': '+str(error)[:2000]
        finally:
            for name in names:subprocess.run(['docker','rm','-f',name],capture_output=True,timeout=15)
            left = subprocess.check_output(['docker','ps','-a','--format','{{.Names}}'],text=True).splitlines()
            report['containers_removed'] = all(n not in left for n in names)
            report['passed'] = report['passed'] and report['containers_removed']
            server.shutdown();server.server_close();bt.join(3)
            fixture.shutdown();fixture.server_close();ft.join(3)
    (STATE/'03-contained-broker.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    if sys.argv[1:] == ['--inside']:inside()
    else:raise SystemExit(host())
