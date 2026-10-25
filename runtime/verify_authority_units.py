"""Disposable restricted-unit acceptance. Fixture ONLY; never production auth.

Root orchestrates Docker/systemd but imports no quarantined dependencies. The
account fixture uses disposable canonical stores as the actual account UID.
Separate nobody broker/HTTP fixture has PrivateNetwork; tenants network=none.
"""
import concurrent.futures
import errno
import http.client
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import threading
import time
import uuid

ROOT = Path(__file__).resolve().parent
STATE = Path('/root/.local/state/assimilis-build/wahgwan')
LABELS = ('tenant-a', 'tenant-b', 'failure', 'cancel')


def save(path, value):
    temporary = path.with_suffix('.writing')
    temporary.write_text(json.dumps(value))
    os.chmod(temporary, 0o640)
    temporary.rename(path)


def wait_file(path, seconds=20):
    deadline = time.monotonic()+seconds
    while time.monotonic() < deadline:
        if path.exists():
            return json.loads(path.read_text())
        time.sleep(0.05)
    raise RuntimeError('fixture deadline: '+path.name)


def account(directory):
    sys.path[:0] = [str(ROOT.parent/'controlplane'), str(ROOT.parent/'organelle/channels/wahgwan')]
    from storage import Store
    from hub import HubStore
    from hub.credentials import ConnectorVault
    from egress_policy import ScopedEgress
    from authority_ipc import AccountListener
    # Real seccomp denial, before creating the accepted-connection listener.
    probe = subprocess.run(['/usr/bin/python3', '-I', '-c',
        "import socket; s=socket.socket(socket.AF_UNIX); s.connect('/run/assimilis-absent-probe.sock')"],
        capture_output=True, timeout=3)
    # Production policy defaults to SIGSYS, not errno. Preserve that behavior.
    import signal
    assert probe.returncode == -signal.SIGSYS, probe.returncode
    private = directory/'private-account'
    private.mkdir(mode=0o700)
    os.chmod(private, 0o700)
    store = Store(private/'accounts', 'fixture-owner')
    hub = HubStore(private/'hub', store.user)
    def account_record(actor, aid):
        return next(a for a in hub.accounts(actor) if a['id'] == aid)
    vault = ConnectorVault(private/'vault', store.user, account_record)
    holder = {}
    listener = AccountListener(str(directory/'authority.sock'), broker_uid=65534,
                               check=lambda scope: holder['policy'].current(scope))
    save(directory/'account-ready.json', {'uid':os.getuid(), 'connect_denied':True})
    try:
        remote = listener.accept()
        policy = ScopedEgress(store, hub, vault,
                              models={'openai':{'fixture-'+x for x in LABELS}}, authority=remote)
        holder['policy'] = policy
        jobs, scopes = {}, {}
        for label in LABELS:
            if label in ('failure', 'cancel'):
                if label == 'failure':
                    save(directory/'jobs.json', jobs)
                wait_file(directory/('request-'+label+'.json'), 100)
            actor = store.create_user(store.developer(), dict(username=label, role='client',
                                      tenant_id=label, password='Fixture-password-only'))
            session = store.session(actor['id'])
            context = store.create_context(actor)
            entry = hub.create_account(actor, dict(label='same-account', channel='whatsapp', connection_mode='cloud'))
            store.save_credential(actor, 'openai', 'fixture-selected-'+label)
            job = dict(tenant_id=label, context_id=context['id'], request_id='same-request', model='fixture-'+label,
                       context_text='APPROVED-'+label, history=[{'role':'user','content':'HISTORY-'+label},
                       {'role':'assistant','content':'PREVIOUS-'+label}], prompt='SENTINEL-'+label)
            grant, scope = policy.inference(session=session, account_id=entry['id'], context_id=context['id'],
                                           request_id='same-request', provider='openai', model=job['model'],
                                           context_text=job['context_text'], history=job['history'], prompt=job['prompt'])
            jobs[label] = job | {'grant':grant}
            scopes[label] = scope
            if label == 'tenant-b':
                revoked_session = store.session(actor['id'])
                revoked, _ = policy.inference(session=revoked_session, account_id=entry['id'],
                    context_id=context['id'], request_id='revoked-request', provider='openai', model=job['model'],
                    context_text=job['context_text'], history=job['history'], prompt=job['prompt'])
                store.logout(revoked_session)
                jobs['_revoked_grant'] = revoked
            if label in ('failure', 'cancel'):
                save(directory/('job-'+label+'.json'), jobs[label])
                if label == 'cancel':
                    break
        deadline = time.monotonic()+65
        cancelled = False
        while time.monotonic() < deadline and not (directory/'finish.json').exists():
            if (directory/'cancel-start.json').exists() and not cancelled:
                remote.cancel(scopes['cancel'])
                cancelled = True
                save(directory/'cancelled.json', {'exact_scope_cancelled':True})
            time.sleep(0.025)
        save(directory/'account-result.json', {'uid':os.getuid(), 'connect_denied':True, 'cancelled':cancelled})
    finally:
        listener.close()


def broker_process(directory):
    import egress_broker as broker
    from authority_ipc import BrokerConnection
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    calls, lock = [], threading.Lock()
    overlap = threading.Barrier(2)
    class Fixture(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass
        def do_POST(self):
            payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            label = payload['model'].removeprefix('fixture-')
            assert label in LABELS
            assert self.path == '/v1/chat/completions'
            assert self.headers['Authorization'] == 'Bearer fixture-selected-'+label
            assert not payload.get('tools')
            assert [m['content'] for m in payload['messages'][1:]] == [
                'HISTORY-'+label, 'PREVIOUS-'+label, 'SENTINEL-'+label]
            assert 'APPROVED-'+label in payload['messages'][0]['content']
            assert all(other not in json.dumps(payload) for other in LABELS if other != label)
            with lock:
                calls.append(dict(label=label, key_model_history_tools_verified=True, started=time.time()))
            if label in ('tenant-a', 'tenant-b'):
                overlap.wait(10)
                time.sleep(0.2)
            if label == 'cancel':
                save(directory/'cancel-start.json', {'started':True})
                wait_file(directory/'cancelled.json', 5)
                time.sleep(0.2)
            if label == 'failure':
                status, content_type, raw = 503, 'application/json', b'{"error":"FIXTURE_PRIVATE_PROVIDER_BODY"}'
            else:
                chunk = dict(id='fixture', object='chat.completion.chunk', created=1, model=payload['model'],
                             choices=[dict(index=0, delta={'content':'fixture-response-'+label}, finish_reason=None)])
                final = dict(chunk, choices=[dict(index=0, delta={}, finish_reason='stop')])
                raw = ('data: '+json.dumps(chunk)+'\n\ndata: '+json.dumps(final)+'\n\ndata: [DONE]\n\n').encode()
                status, content_type = 200, 'text/event-stream'
            try:
                self.send_response(status)
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass
    fixture = ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
    ft = threading.Thread(target=fixture.serve_forever, daemon=True)
    ft.start()
    class Local(broker.HTTPS):
        def connection(self, host):
            assert host == 'api.openai.com'
            return http.client.HTTPConnection('127.0.0.1', fixture.server_port, timeout=2)
    connection = BrokerConnection(str(directory/'authority.sock'), account_uid=997, sender=Local())
    server = broker.Server(str(directory/'egress.sock'), connection.authority, peer_uids={65532})
    os.chmod(directory/'egress.sock', 0o660)
    st = threading.Thread(target=server.serve_forever, daemon=True)
    st.start()
    save(directory/'broker-ready.json', {'uid':os.getuid()})
    try:
        wait_file(directory/'finish.json', 150)
        with lock:
            save(directory/'broker-result.json', {'uid':os.getuid(), 'calls':calls})
    finally:
        server.shutdown(); server.server_close(); st.join(3)
        connection.close()
        fixture.shutdown(); fixture.server_close(); ft.join(3)


def host(reduced=False):
    from verify_tenant_turn import preflight, digest
    from verify_broker_turn import verify_derived
    provenance, counts = preflight()
    deps = STATE/'03-quarantine/deps-without-resvg'
    binding = verify_derived(ROOT/'sealed-deps-quarantine', deps)
    if reduced:
        from reduced_dependencies import stage
        from reduced_rootfs import verify_tar, ROOTFS_SHA256
        deps = STATE/'03-quarantine/deps-reduced-text'
        binding = stage(ROOT/'sealed-deps-quarantine', deps)
        image_manifest = json.loads((STATE/'03-reduced-rootfs.json').read_text())
        rootfs = STATE/'03-quarantine/rootfs-reduced-text.tar'
        import hashlib
        def archive_digest(path):
            with path.open('rb') as source:
                return hashlib.file_digest(source, 'sha256').hexdigest()
        assert archive_digest(ROOT/'probe-image/rootfs.tar') == ROOTFS_SHA256
        assert archive_digest(rootfs) == image_manifest['derived_rootfs_sha256']
        image_manifest['verification'] = verify_tar(ROOT/'probe-image/rootfs.tar', rootfs,
                                                   image_manifest['notices_sha256'])
        image = json.loads(subprocess.check_output(['docker','image','inspect',image_manifest['docker_image_id']]))[0]
        assert image['RootFS']['Layers'] == ['sha256:'+archive_digest(rootfs)]
        provenance = dict(provenance, docker_image_id=image['Id'])
    run_id = uuid.uuid4().hex[:12]
    directory = Path('/run/assimilis-ipc-'+run_id)
    directory.mkdir(mode=0o770)
    os.chown(directory, 997, 987)
    os.chmod(directory, 0o2770)
    units, containers = [], []
    report = dict(passed=False, run_id=run_id, directory=str(directory), original_counts=counts,
                  derived_binding=binding, source_sha256={n:digest(ROOT/n) for n in (
                      'authority_ipc.py','egress_broker.py','verify_authority_units.py','tenant_worker.py')})
    if reduced:
        report['reduced_rootfs'] = {k:v for k,v in image_manifest.items() if k not in ('notices_sha256','notice_sources')}
    try:
        # Policy is read from the deployed unit, not guessed or loosened.
        properties = ('SystemCallFilter','RestrictAddressFamilies','IPAddressDeny','NoNewPrivileges',
                      'CapabilityBoundingSet')
        policy = {key:subprocess.check_output(['systemctl','show','assimilis-accounts.service',
                  '-p', key,'--value'], text=True).strip() for key in properties}
        assert 'connect' in policy['SystemCallFilter'] and policy['SystemCallFilter'].startswith('~')
        report['deployed_account_policy'] = policy
        def start(role, uid):
            unit = 'assimilis-ipc-'+role+'-'+run_id
            args = ['systemd-run','--quiet','--unit='+unit,'--collect',
                    '-p','User='+uid,'-p','Group=assimilis-account','-p','NoNewPrivileges=yes',
                    '-p','RuntimeMaxSec=180','-p','MemoryMax=256M','-p','TasksMax=48',
                    '-p','ProtectHome=yes','-p','ProtectSystem=strict','-p','ReadWritePaths='+str(directory),
                    '-p','PrivateTmp=yes','-p','UMask=0027']
            if role == 'account':
                for key,value in policy.items():
                    args += ['-p', key+'='+value]
            else:
                args += ['-p','PrivateNetwork=yes','-p','RestrictAddressFamilies=AF_UNIX AF_INET']
            args += ['/usr/bin/python3','-B',str(ROOT/'verify_authority_units.py'),role,str(directory)]
            subprocess.run(args, check=True, capture_output=True, timeout=15)
            units.append(unit)
            report[role+'_unit'] = unit
        start('account', 'assimilis-account')
        report['account_ready'] = wait_file(directory/'account-ready.json')
        start('broker', 'nobody')
        report['broker_ready'] = wait_file(directory/'broker-ready.json')
        jobs = wait_file(directory/'jobs.json')
        for role in ('account', 'broker'):
            unit = report[role+'_unit']
            report[role+'_unit_properties'] = subprocess.check_output(['systemctl','show',unit,
                '-p','User','-p','Group','-p','SystemCallFilter','-p','RestrictAddressFamilies',
                '-p','IPAddressDeny','-p','PrivateNetwork','-p','NoNewPrivileges'], text=True)
        def worker(label):
            name = 'assimilis-ipc-worker-'+run_id+'-'+label
            containers.append(name)
            args = ['docker','create','-i','--name',name,'--pull=never','--network=none','--read-only',
                '--user=65532:65532','--group-add=987','--init','--cap-drop=ALL','--security-opt=no-new-privileges=true',
                '--pids-limit=64','--memory=512m','--memory-swap=512m','--cpus=0.5','--ulimit=nofile=256:256',
                '--tmpfs=/state:rw,noexec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700',
                '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700']
            # Mount only the data socket; not account credentials/control socket.
            mounts = [(ROOT/'hermes-release/hermes-agent','/engine'),(deps,'/deps'),
                (ROOT/'tenant_worker.py','/tenant_worker.py'),(ROOT/'egress_broker.py','/egress_broker.py'),
                (ROOT/'verify_broker_turn.py','/verify_broker_turn.py'),(directory/'egress.sock','/broker/egress.sock'),
                (ROOT/'native-libs-quarantine/libgcc_s.so.1','/lib/x86_64-linux-gnu/libgcc_s.so.1')]
            for src,dst in mounts:
                args += ['--mount',f'type=bind,src={src},dst={dst},readonly']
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
            result = subprocess.run(['docker','start','-ai',name],input=json.dumps(jobs[label]),
                                    capture_output=True,text=True,timeout=55)
            assert result.returncode == 0, result.stderr[-1000:]+result.stdout[-1000:]
            value = json.loads(result.stdout)
            assert value['uid']==65532
            assert value['malformed_revoked_unknown_denied'] is True
            if label in ('tenant-a','tenant-b'):
                assert value['result']==dict(status='ok',final_text='fixture-response-'+label), value
            else:
                assert value['result']['status']=='error' and 'final_text' not in value['result'], value
                assert 'FIXTURE_PRIVATE_PROVIDER_BODY' not in result.stdout
            state = json.loads(subprocess.check_output(['docker','inspect',name],text=True))[0]['State']
            assert state['ExitCode']==0 and not state['OOMKilled']
            receipt = dict(label=label, docker_config_verified=True, **value)
            save(STATE/('03-unit-worker-'+label+'.json'), receipt)
            return receipt
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            for label in LABELS[:2]:
                jobs[label]['_denial_probe'] = jobs['_revoked_grant']
            results = list(pool.map(worker, LABELS[:2]))
        for label in LABELS[2:]:
            save(directory/('request-'+label+'.json'), {'requested':True})
            jobs[label] = wait_file(directory/('job-'+label+'.json'))
            jobs[label]['_denial_probe'] = jobs['_revoked_grant']
            results.append(worker(label))
        report['workers'] = results
        save(directory/'finish.json', {'done':True})
        report['account_result'] = wait_file(directory/'account-result.json')
        report['broker_result'] = wait_file(directory/'broker-result.json')
        calls = report['broker_result']['calls']
        assert sorted(c['label'] for c in calls) == sorted(LABELS), calls
        good = [r for r in results if r['label'].startswith('tenant-')]
        report['overlap_verified'] = max(r['started'] for r in good) < min(r['finished'] for r in good)
        assert report['overlap_verified'] and report['account_result']['cancelled']
        report['passed'] = True
    except Exception as error:
        report['blocker'] = type(error).__name__+': '+str(error)[:2000]
    finally:
        for name in containers:
            subprocess.run(['docker','rm','-f',name],capture_output=True,timeout=15)
        for unit in units:
            journal = subprocess.run(['journalctl','-u',unit,'--no-pager','-n','60'],capture_output=True,text=True,timeout=15)
            (STATE/(unit+'.log')).write_text(journal.stdout)
            subprocess.run(['systemctl','stop',unit],capture_output=True,timeout=15)
        left = subprocess.check_output(['docker','ps','-a','--format','{{.Names}}'],text=True).splitlines()
        report['containers_removed'] = all(n not in left for n in containers)
        report['passed'] = report['passed'] and report['containers_removed']
        # Only our exact disposable fixture tree, never a production store.
        shutil.rmtree(directory)
        report['fixture_tree_removed'] = not directory.exists()
        report_file = '03-authority-units-reduced.json' if reduced else '03-authority-units.json'
        (STATE/report_file).write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] in ('account','broker'):
        globals()['account' if sys.argv[1]=='account' else 'broker_process'](Path(sys.argv[2]))
    elif sys.argv[1:] in ([], ['--reduced']):
        raise SystemExit(host(reduced=bool(sys.argv[1:])))
    else:
        raise SystemExit(2)
