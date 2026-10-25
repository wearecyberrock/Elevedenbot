"""Fixture-only offline AIAgent turn gate. No real inference or promotion.
Host side only hashes data and manages frozen Docker; engine runs non-root only.
"""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
import uuid

ROOT = Path(__file__).resolve().parent
PYTHON = '/python/bin/python3.14'

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def preflight():
    provenance = json.loads((ROOT/'probe-provenance.json').read_text())
    engine = ROOT/'hermes-release/hermes-agent'
    deps = ROOT/'sealed-deps-quarantine'
    inventories = [(engine,json.loads((ROOT/'engine-files.sha256.json').read_text())),
                   (deps,json.loads((deps/'.assimilis-dependency-hashes.json').read_text())['sha256'])]
    counts = {}
    for base, inventory in inventories:
        for name,want in inventory.items():
            path = base/name
            if Path(name).is_absolute() or '..' in Path(name).parts or path.is_symlink() or digest(path)!=want:
                raise RuntimeError('artifact hash drift')
        actual = {str(p.relative_to(base)) for p in base.rglob('*') if p.is_file()}
        if any(p.is_symlink() for p in base.rglob('*')):
            raise RuntimeError('artifact symlink')
        extra = {'.assimilis-dependency-hashes.json'} if base==deps else {x['file'] for x in provenance['powershell_line_ending_changes']}
        if base==engine:
            # Existing generated packaging METADATA, not source inventory entries.
            # Pinned separately after data-only inspection; no inventory mutation.
            metadata={'top_level.txt':'1069198dd611f0616cc744f726f6bb3544fe7654ac7bd8b4862a1f7bec9b6de3',
                      'PKG-INFO':'416f7a31dcc9fad7d6aa752554e188e171e5081f688a6343e190928f2bcf4c45',
                      'requires.txt':'af9b5c51887e0596730c4c6f425777d5569f62e99830f47baaf9a9be09a5560f',
                      'SOURCES.txt':'c0b3afe89587a08f32e307ca2ea58cdaba887332988e361831d4be5be61b0b5b',
                      'dependency_links.txt':'01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b',
                      'entry_points.txt':'d410a612ab7c6c766b972a4cbfdee716d43a2d411d44270c51bf8f063d7e22ee'}
            for name,want in metadata.items():
                relative='hermes_agent.egg-info/'+name
                if digest(base/relative)!=want:raise RuntimeError('packaging metadata drift')
                extra.add(relative)
        if actual != set(inventory)|extra:
            raise RuntimeError('unexpected artifact file set')
        counts[base.name] = len(inventory)
    for item in provenance['powershell_line_ending_changes']:
        if digest(engine/item['file'])!=item['snapshot_sha256']:
            raise RuntimeError('snapshot exception drift')
    if digest(engine/'run_agent.py')!=provenance['engine_entrypoint_sha256']:
        raise RuntimeError('entrypoint drift')
    image=provenance['docker_image_id']
    if not isinstance(image,str) or len(image)!=71 or not image.startswith('sha256:'):
        raise RuntimeError('invalid image id')
    inspected=json.loads(subprocess.check_output(['docker','image','inspect',image],text=True,timeout=15))[0]
    if inspected['Id']!=image:
        raise RuntimeError('image id mismatch')
    for name in ('tenant_worker.py','test_tenant_worker.py','verify_tenant_turn.py'):
        path=ROOT/name
        if path.is_symlink() or not path.is_file():
            raise RuntimeError('code input invalid')
        compile(path.read_text(),str(path),'exec')
    native=ROOT/'native-libs-quarantine/libgcc_s.so.1'
    if native.is_symlink() or not native.is_file() or digest(native)!='d93224d2b0dab4247598be683adca02f5cf00586f99c187579cd7e92058fb7cb':
        raise RuntimeError('native runtime artifact drift')
    return provenance, counts

def inside(tenant):
    # This listener exists ONLY in the verifier entrypoint, inside network-none.
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    requests=[]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def do_POST(self):
            payload=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            requests.append({'authorization':self.headers.get('Authorization'),'path':self.path,'body':payload})
            time.sleep(1)
            failure=payload['model'].endswith('-failure')
            body=({'error':{'message':'FIXTURE_PROVIDER_SECRET_DO_NOT_ECHO','type':'invalid_request_error'}} if failure else
                  {'id':'fixture-only','object':'chat.completion','created':1,'model':payload['model'],
                   'choices':[{'index':0,'message':{'role':'assistant','content':'fixture-response-'+tenant},'finish_reason':'stop'}],
                   'usage':{'prompt_tokens':20,'completion_tokens':5,'total_tokens':25}})
            content_type='application/json'
            raw=json.dumps(body).encode()
            if payload.get('stream') and not failure:
                content_type='text/event-stream'
                chunk={'id':'fixture-only','object':'chat.completion.chunk','created':1,'model':payload['model'],
                       'choices':[{'index':0,'delta':{'role':'assistant','content':'fixture-response-'+tenant},'finish_reason':None}]}
                final=dict(chunk,choices=[{'index':0,'delta':{},'finish_reason':'stop'}],usage=body['usage'])
                raw=('data: '+json.dumps(chunk)+'\n\ndata: '+json.dumps(final)+'\n\ndata: [DONE]\n\n').encode()
            self.send_response(400 if failure else 200)
            self.send_header('Content-Type',content_type);self.send_header('Content-Length',str(len(raw)))
            self.end_headers();self.wfile.write(raw)
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    endpoint=f'http://127.0.0.1:{server.server_port}/v1'
    key='fixture-not-a-real-key-'+tenant
    job={'tenant_id':tenant,'context_id':'context-'+tenant,'request_id':'request-'+tenant,
         'model':'fixture-'+tenant,'provider':'custom','base_url':endpoint,'api_key':key,
         'context_text':'APPROVED-CONTEXT-'+tenant,
         'history':[{'role':'user','content':'HISTORY-USER-'+tenant},{'role':'assistant','content':'HISTORY-ASSISTANT-'+tenant}],
         'prompt':'SENTINEL-'+tenant}
    policy={'version':1,'broker_base_url':endpoint,'models':[job['model'],job['model']+'-failure']}
    def invoke(value, trusted=policy):
        readfd,writefd=os.pipe()
        try:
            os.write(writefd,json.dumps(trusted).encode());os.close(writefd);writefd=-1
            env={'PATH':'/python/bin','PYTHONPATH':'/deps:/engine','PYTHONDONTWRITEBYTECODE':'1',
                 'HOME':'/state','HERMES_HOME':'/state/unused','TMPDIR':'/tmp'}
            completed=subprocess.run([PYTHON,'-B','/tenant_worker.py','--policy-fd',str(readfd)],
                pass_fds=(readfd,),input=json.dumps(value),text=True,capture_output=True,env=env,timeout=45,cwd='/state')
            assert completed.stderr=='' and len(completed.stdout)<70000, completed.stderr[-2000:]
            assert key not in completed.stdout and 'FIXTURE_PROVIDER_SECRET' not in completed.stdout
            result=json.loads(completed.stdout)
            assert completed.returncode==(0 if result['status']=='ok' else 1)
            return result
        finally:
            os.close(readfd)
            if writefd>=0:os.close(writefd)
    try:
        started=time.time()
        good=invoke(job)
        if good != {'status':'ok','final_text':'fixture-response-'+tenant}:
            assert good.get('status')=='error' and 'final_text' not in good
            before_rejections=len(requests)
            malformed=[]
            for changed in ({'tools':['terminal']},{'base_url':'http://127.0.0.1:1/v1'},
                            {'history':[{'role':'system','content':'bad'}]}, {'api_key':''}):
                rejected=invoke(job|changed)
                assert rejected.get('status')=='error' and 'final_text' not in rejected
                malformed.append(rejected)
            assert len(requests)==before_rejections
            probe="import json,re\ntry:\n import openai\n print(json.dumps({'openai_import':'ok'}))\nexcept ImportError as e:\n print(json.dumps({'openai_import':'failed','module':e.name,'missing_libraries':re.findall(r'lib[A-Za-z0-9_.+-]+[.]so(?:[.][0-9]+)*',str(e))}))\n"
            native=subprocess.run([PYTHON,'-B','-c',probe],env={'PYTHONPATH':'/deps','HOME':'/state','PYTHONDONTWRITEBYTECODE':'1'},
                                  capture_output=True,text=True,timeout=10)
            diagnostic=json.loads(native.stdout)
            # Verifier-only diagnostics use fixture inputs, never production keys.
            trace_script="""import sys,json,runpy,os
seen=[]
def trace(frame,event,arg):
 if event=='return' and isinstance(arg,dict) and 'final_response' in arg and 'completed' in arg:
  seen.append({'result_flags':{k:arg.get(k) for k in ('completed','failed','interrupted','turn_exit_reason')},'final_text_preview':str(arg.get('final_response'))[:100]})
 if event=='exception' and os.path.basename(frame.f_code.co_filename) in ('agent_init.py','agent_runtime_helpers.py'):
  seen.append({'file':os.path.basename(frame.f_code.co_filename),'line':frame.f_lineno,'type':arg[0].__name__,'detail':str(arg[1])[:240]})
 return trace
ns=runpy.run_path('/tenant_worker.py')
job=json.loads(sys.stdin.read())
sys.settrace(trace)
try:ns['execute'](job)
except BaseException:pass
finally:sys.settrace(None)
print(json.dumps({'fixture_only_init_exceptions':seen[-8:]}))
"""
            traced=subprocess.run([PYTHON,'-B','-c',trace_script],input=json.dumps(job),text=True,capture_output=True,
                env={'PYTHONPATH':'/deps:/engine','HOME':'/state','PYTHONDONTWRITEBYTECODE':'1'},timeout=45,cwd='/state')
            trace_result=json.loads(traced.stdout)
            return {'tenant':tenant,'started':started,'finished':time.time(),'uid':os.getuid(),
                    'result':good,'malformed':malformed,'outbound':[{'path':r['path'],'authorization_matches_selected_key':r['authorization']=='Bearer '+key,'body':r['body']} for r in requests],'native_dependency_probe':diagnostic,
                    'fixture_init_diagnostic':trace_result,
                    'checks':{'no_protocol_chatter':True,'no_fake_failure_reply':True,'malformed_no_provider_requests':True},
                    'not_exercised':['successful AIAgent turn','outbound model/key/messages isolation','empty runtime registry',
                                     'provider HTTP failure handling'], 'passed':False}
        assert len(requests)==1
        sent=requests[0]
        assert sent['authorization']=='Bearer '+key
        assert sent['path']=='/v1/chat/completions'
        assert sent['body']['model']==job['model'] and not sent['body'].get('tools')
        messages=sent['body']['messages']
        assert [m['role'] for m in messages]==['system','user','assistant','user'], messages
        assert [m['content'] for m in messages[1:]]==[m['content'] for m in job['history']]+[job['prompt']]
        assert job['context_text'] in messages[0]['content']
        other='tenant-b' if tenant=='tenant-a' else 'tenant-a'
        assert other not in json.dumps(sent)
        malformed=[]
        for changed in ({'tools':['terminal']},{'base_url':'http://127.0.0.1:1/v1'},
                        {'history':[{'role':'system','content':'bad'}]}, {'api_key':''}):
            result=invoke(job|changed)
            assert result['status']=='error' and 'final_text' not in result
            malformed.append(result)
        assert len(requests)==1
        failure=invoke(job|{'model':job['model']+'-failure'})
        assert failure=={'status':'error','code':'PROVIDER_FAILED'}, failure
        assert len(requests)==2
        assert all(r['authorization']=='Bearer '+key and not r['body'].get('tools') for r in requests)
        # Persist sanitized outbound captures, never the selected key.
        captures=[{'path':r['path'],'authorization_matches_selected_key':r['authorization']=='Bearer '+key,
                   'body':r['body']} for r in requests]
        return {'tenant':tenant,'started':started,'finished':time.time(),'uid':os.getuid(),
                'result':good,'provider_failure':failure,'malformed':malformed,'outbound':captures,
                'checks':{'exact_model_key_history':True,'empty_tools':True,'no_protocol_chatter':True,
                          'no_fake_failure_reply':True,'malformed_no_provider_requests':True},'passed':True}
    finally:
        server.shutdown();server.server_close();thread.join(timeout=3)

def host():
    report={'purpose':'Fixture-only actual Hermes loop plumbing; NOT real inference, broker acceptance, promotion or complete containment security',
            'passed':False,'remaining_gates':['reviewed real broker and controlled egress','license/security promotion approval',
                'selected real provider inference','revocation/cancellation/lifecycle and adversarial containment review']}
    names=[];lock=threading.Lock();barrier=threading.Barrier(2)
    try:
        provenance,counts=preflight()
        report['preflight']={'image_id':provenance['docker_image_id'],'hash_counts':counts,
                             'code_sha256':{n:digest(ROOT/n) for n in ('tenant_worker.py','test_tenant_worker.py','verify_tenant_turn.py')},
                             'native_runtime':json.loads((ROOT/'native-libs-quarantine/provenance.json').read_text())}
        def worker(tenant):
            name='assimilis-turn-'+uuid.uuid4().hex[:12]
            with lock:names.append(name)
            args=['docker','create','-i','--name',name,'--pull=never','--network=none','--read-only','--user=65532:65532',
                  '--init','--cap-drop=ALL','--security-opt=no-new-privileges=true','--pids-limit=64','--memory=512m',
                  '--memory-swap=512m','--cpus=0.5','--ulimit=nofile=256:256',
                  '--tmpfs=/state:rw,noexec,nosuid,nodev,size=32m,uid=65532,gid=65532,mode=0700',
                  '--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=16m,uid=65532,gid=65532,mode=0700']
            mounts=[(ROOT/'hermes-release/hermes-agent','/engine'),(ROOT/'sealed-deps-quarantine','/deps'),
                    (ROOT/'tenant_worker.py','/tenant_worker.py'),(ROOT/'verify_tenant_turn.py','/verify_tenant_turn.py'),
                    (ROOT/'native-libs-quarantine/libgcc_s.so.1','/lib/x86_64-linux-gnu/libgcc_s.so.1')]
            for src,dst in mounts:args+=['--mount',f'type=bind,src={src},dst={dst},readonly']
            args+=['--env=HOME=/state','--env=HERMES_HOME=/state/hermes','--env=PYTHONDONTWRITEBYTECODE=1',
                   '--env=TMPDIR=/tmp',provenance['docker_image_id'],PYTHON,'-B','/verify_tenant_turn.py','--inside',tenant]
            subprocess.run(args,check=True,capture_output=True,text=True,timeout=20)
            try:
                config=json.loads(subprocess.check_output(['docker','inspect',name],text=True,timeout=10))[0]
                h=config['HostConfig']
                assert h['NetworkMode']=='none' and h['ReadonlyRootfs'] and not h['Privileged']
                assert h['CapDrop']==['ALL'] and 'no-new-privileges=true' in h['SecurityOpt']
                assert config['Config']['User']=='65532:65532' and config['Image']==provenance['docker_image_id']
                assert h['Memory']==536870912 and h['MemorySwap']==536870912 and h['NanoCpus']==500000000
                assert h['PidsLimit']==64 and h['PidMode']!='host' and h['IpcMode']!='host' and not h.get('PortBindings')
                assert len(config['Mounts'])==5 and all(not m['RW'] for m in config['Mounts'])
                assert {m['Source'] for m in config['Mounts']}=={str(src) for src,_ in mounts}
                assert set(h['Tmpfs'])=={'/state','/tmp'}
                barrier.wait(timeout=20)
                done=subprocess.run(['docker','start','-ai',name],capture_output=True,text=True,timeout=150)
                state=json.loads(subprocess.check_output(['docker','inspect',name],text=True,timeout=10))[0]['State']
                if done.returncode or state['ExitCode'] or state['OOMKilled']:
                    raise RuntimeError('contained verifier failed: '+done.stdout[-1500:]+done.stderr[-1000:])
                result=json.loads(done.stdout)
                result['docker_config_verified']=True;result['exit_code']=state['ExitCode']
                return result
            finally:
                subprocess.run(['docker','rm','-f',name],capture_output=True,check=True,timeout=20)
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(worker,['tenant-a','tenant-b']))
        report['workers']=results
        if not all(r['passed'] for r in results):
            report['blocker']='Actual contained AIAgent turn failed; inspect measured worker diagnostics, not import success alone'
        report['documentation']={'source':'pinned executable AIAgent constructor/run_conversation',
            'official_url':'https://hermes-agent.nousresearch.com/docs/developer-guide/programmatic-integration',
            'live_fetch':'web extraction backend unsupported; existing reference HTML inspected as data',
            'signature_divergence':'not established; pinned executable signature used'}
        report['metadata_note']='Six existing generated egg-info metadata files were data-inspected and separately hash-pinned in verifier; original inventories unchanged'
        report['overlap_verified']=max(r['started'] for r in results)<min(r['finished'] for r in results)
        report['passed']=all(r['passed'] and r['uid']==65532 for r in results) and report['overlap_verified']
    except Exception as error:
        report['blocker']=str(error)[:3000]
    finally:
        for name in names:
            subprocess.run(['docker','rm','-f',name],capture_output=True,timeout=20)
        left=subprocess.check_output(['docker','ps','-a','--format','{{.Names}}'],text=True,timeout=15).splitlines()
        report['containers_removed']=all(name not in left for name in names)
        report['passed']=report['passed'] and report['containers_removed']
        (ROOT/'tenant-turn-results.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
    return 0 if report['passed'] else 1

if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--inside':
        print(json.dumps(inside(sys.argv[2])))
    else:
        raise SystemExit(host())
