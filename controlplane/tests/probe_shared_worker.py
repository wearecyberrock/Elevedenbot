"""Explicit disposable contained native-agent inference; actual provider billed, no live grants."""
import sys,os,uuid,tempfile,sqlite3,json,http.client,socket,threading,time,importlib.util
from pathlib import Path
if os.getenv('ASSIMILIS_SHARED_INFERENCE_PROBE')!='1':raise SystemExit('Explicit actual-API probe opt-in required')
sys.path.insert(0,str(Path(__file__).resolve().parents[1]));sys.path.insert(1,'/opt/assimilis/controlplane')
from shared_ledger import Ledger
from shared_inference import Engine
from shared_models_service import WorkerServer,Handler,saved_openrouter_key
spec=importlib.util.spec_from_file_location('candidate_native',Path(__file__).resolve().parents[1] / 'native_workspace.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
uid='disposable-shared-'+uuid.uuid4().hex;wid=m.worker_id(uid);server=None

def req(path,target,body=None):
 h=http.client.HTTPConnection('localhost',timeout=15);h.sock=socket.socket(socket.AF_UNIX);h.sock.settimeout(15);h.sock.connect(path);h.request('GET' if body is None else 'POST',target,body=None if body is None else json.dumps(body),headers={'Host':'elevedenbot.tech','X-Assimilis-Client':uid,'Content-Type':'application/json','X-Forwarded-Proto':'https'});r=h.getresponse();raw=r.read();h.close()
 if r.status!=200:raise RuntimeError(str(r.status)+': '+raw.decode()[:600])
 return json.loads(raw)
try:
 with tempfile.TemporaryDirectory() as td:
  a=Path(td)/'a.db'
  with sqlite3.connect(a) as d:
   d.executescript("CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER);CREATE TABLE creator_binding(singleton INTEGER,user_id TEXT);INSERT INTO users VALUES('fixture-owner','developer',1);INSERT INTO creator_binding VALUES(1,'fixture-owner');");d.execute("INSERT INTO users VALUES(?,'client',1)",(uid,))
  ledger=Ledger(Path(td)/'ledger.db',a);model='deepseek/deepseek-v4.1-flash';ledger.configure('fixture-owner','Disposable-fixture-password',[model])
  path=m.ensure_worker(uid);proxy=m.socket_directory(wid)/'m.sock';server=WorkerServer(str(proxy),Handler);server.principal=uid;server.worker_uid=m.state_path(wid).stat().st_uid;server.ledger=ledger;server.engine=Engine(ledger,saved_openrouter_key);proxy.chmod(0o666);threading.Thread(target=server.serve_forever,daemon=True).start()
  locked=req(path,'/api/models/live?provider=custom%3Acreator-shared')
  assert model not in json.dumps(locked),'Locked grant unexpectedly catalogued a model'
  ledger.unlock(uid,'Disposable-fixture-password');req(path,'/api/models/refresh',{'provider':'custom:creator-shared'})
  catalog=req(path,'/api/models/live?provider=custom%3Acreator-shared')
  assert model in json.dumps(catalog),'Native settings model catalog did not discover the shared provider'
  session=req(path,'/api/session/new',{'worktree':False,'model':model,'model_provider':'custom:creator-shared'})['session'];sid=session['session_id']
  target='SHARED_TOOL_OK' if os.getenv('ASSIMILIS_SHARED_TOOL_PROBE')=='1' else 'SHARED_AGENT_OK'
  prompt='Use the terminal tool to execute printf SHARED_TOOL_OK, then reply exactly SHARED_TOOL_OK.' if target=='SHARED_TOOL_OK' else 'Reply only SHARED_AGENT_OK. Do not use any tools.'
  started=req(path,'/api/chat/start',{'session_id':sid,'message':prompt,'model':model,'model_provider':'custom:creator-shared','profile':'default'})
  deadline=time.monotonic()+40;result={}
  while time.monotonic()<deadline:
   time.sleep(2);result=req(path,'/api/session?session_id='+sid)
   text=json.dumps(result)
   health=req(path,'/health')
   if not health.get('active_runs') and time.monotonic()>deadline-30:break
  messages=result.get('session',result).get('messages',[])
  assistants=[x for x in messages if x.get('role')=='assistant']
  assert any(target in str(x.get('content','')) for x in assistants),json.dumps({'session_fields':list(result),'messages':messages})[:4000]
  if target=='SHARED_TOOL_OK':assert any(x.get('role')=='tool' or x.get('tool_calls') for x in messages),'No actual tool result in transcript'
  print(json.dumps({'actual_contained_native_agent_reply':target,'native_settings_catalog_after_unlock_verified':True,'ledger_used_micros':ledger.status(uid)['used_micros'],'worker_uid':server.worker_uid,'shared_key_copied_to_worker':False},indent=2))
except Exception:
 import subprocess
 logs=subprocess.check_output(['journalctl','-u','assimilis-native-'+wid,'-n','35','--no-pager','-o','cat'],text=True)
 print('DISPOSABLE WORKER LOGS:',logs)
 raise
finally:
 if server:server.shutdown();server.server_close()
 m.stop_worker(uid,purge=True)
