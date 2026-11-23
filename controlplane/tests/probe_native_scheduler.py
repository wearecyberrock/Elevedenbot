"""Disposable real client gateway + automatic cron proof, with no model/network sends."""
from pathlib import Path
import importlib.util,uuid,json,os,time,http.client,socket,datetime,hashlib
if os.getenv('ASSIMILIS_NATIVE_SYSTEMD_PROBE') != '1':
 raise SystemExit('Set ASSIMILIS_NATIVE_SYSTEMD_PROBE=1 for this disposable real-systemd test')
src=Path(__file__).resolve().parents[1] / 'native_workspace.py'
s=importlib.util.spec_from_file_location('scheduler_candidate',src);assert s and s.loader
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
principal='disposable-scheduler-'+uuid.uuid4().hex;wid=m.worker_id(principal)
owner_jobs=Path('/root/.hermes/cron/jobs.json');before=hashlib.sha256(owner_jobs.read_bytes()).hexdigest() if owner_jobs.exists() else None

def req(path,target,body=None):
 c=http.client.HTTPConnection('localhost',timeout=12);c.sock=socket.socket(socket.AF_UNIX);c.sock.settimeout(12);c.sock.connect(path)
 c.request('GET' if body is None else 'POST',target,body=None if body is None else json.dumps(body),headers={'Host':'elevedenbot.tech','X-Assimilis-Client':principal,'X-Forwarded-Proto':'https','Content-Type':'application/json'})
 r=c.getresponse();status=r.status;data=r.read();c.close()
 if status!=200:raise RuntimeError(str(status)+':'+data.decode()[:600])
 return json.loads(data)
try:
 path=m.ensure_worker(principal);state=m.state_path(wid);e=json.loads((state/'containment.json').read_text());uid=e['uid']
 deadline=time.monotonic()+40;status={}
 while time.monotonic()<deadline:
  status=req(path,'/api/gateway/status')
  if status.get('running'):break
  time.sleep(1)
 assert status.get('configured') and status.get('running'),status
 scripts=state/'hermes/scripts';scripts.mkdir(exist_ok=True);os.chown(scripts,uid,uid)
 script=scripts/'scheduler-proof.py';script.write_text("from pathlib import Path\np=Path('/state/workspace/scheduled-proof.txt')\np.write_text('TENANT_SCHEDULER_OK')\nprint('TENANT_SCHEDULER_OK')\n");os.chown(script,uid,uid);script.chmod(0o600)
 created=req(path,'/api/crons/create',{'prompt':'Disposable local scheduler proof; no model or external delivery','schedule':'1h','name':'Disposable scheduler proof','deliver':'local'})
 job=created['job'];due=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(seconds=6)).isoformat()
 updated=req(path,'/api/crons/update',{'job_id':job['id'],'schedule':due,'script':'scheduler-proof.py','no_agent':True,'workdir':'/state/workspace'})
 assert updated['ok'],updated
 # No Run-now endpoint and no further browser/API calls: the gateway must fire it.
 deadline=time.monotonic()+85;proof=state/'workspace/scheduled-proof.txt'
 while time.monotonic()<deadline and not proof.exists():time.sleep(1)
 assert proof.exists() and proof.read_text()=='TENANT_SCHEDULER_OK','Automatic due job did not fire'
 import subprocess
 # Prove systemd failure recovery without an ensure/start call or an open browser.
 subprocess.run(['systemctl','kill','--kill-whom=main','--signal=SIGKILL','assimilis-native-' + wid + '.service'],check=True)
 time.sleep(4)
 deadline=time.monotonic()+40;recovered=False
 while time.monotonic()<deadline:
  try:
   recovered=req(path,'/api/gateway/status').get('running',False)
   if recovered:break
  except (OSError,RuntimeError):pass
  time.sleep(1)
 assert recovered and proof.read_text()=='TENANT_SCHEDULER_OK','Failure recovery/persistence failed'
 after=hashlib.sha256(owner_jobs.read_bytes()).hexdigest() if owner_jobs.exists() else None
 assert before==after,'Owner cron store changed'
 jobs=req(path,'/api/crons');assert any(x['id']==job['id'] for x in jobs['jobs']),jobs
 result={'client_gateway_configured':True,'client_gateway_running':True,'automatic_no_agent_cron_executed':True,'worker_failure_recovery_verified':True,'manual_run_used':False,'browser_connection_not_needed':True,'owner_cron_store_unchanged':True,'uid':uid,'os_containment_retained':all(e[k] for k in ('source_write_denied','engine_write_denied','owner_unavailable','other_tenants_unavailable','shared_credentials_unavailable','loopback_denied','private_denied'))}
 print(json.dumps(result,indent=2))
finally:
 m.stop_worker(principal,purge=True)
 record=m.REGISTRY/(wid+'.json')
 if record.exists():record.unlink()
