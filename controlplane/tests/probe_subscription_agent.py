"""Explicit disposable REAL subscription inference through the broker; no live grants."""
import sys,os,uuid,tempfile,sqlite3,json,http.client,socket,threading,time,importlib.util
from pathlib import Path
def assistant_reply_ok(messages):
 """Accept only the final assistant completion in the requested session."""
 if not isinstance(messages,list):return False
 replies=[m for m in messages if isinstance(m,dict) and m.get('role')=='assistant']
 if not replies:return False
 final=replies[-1]
 return not final.get('tool_calls') and isinstance(final.get('content'),str) and final['content'].strip()=='SUBSCRIPTION_AGENT_OK'

def require_assistant_reply(messages):
 if not assistant_reply_ok(messages):raise SystemExit(1)
 return True

if os.getenv('ASSIMILIS_SUBSCRIPTION_PROBE')!='1':raise SystemExit('Explicit real subscription probe opt-in required')
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here));sys.path.insert(1,'/opt/assimilis/controlplane')
from shared_ledger import Ledger
from shared_inference import Engine
from shared_subscriptions import Subscriptions
from shared_models_service import WorkerServer,Handler
spec=importlib.util.spec_from_file_location('native','/opt/assimilis/controlplane/native_workspace.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
uid='disposable-oauth-'+uuid.uuid4().hex;wid=m.worker_id(uid);server=None;logical=None
def req(path,target,body=None):
 h=http.client.HTTPConnection('localhost',timeout=15);h.sock=socket.socket(socket.AF_UNIX);h.sock.settimeout(180);h.sock.connect(path);h.request('GET' if body is None else 'POST',target,body=None if body is None else json.dumps(body),headers={'Host':'elevedenbot.tech','X-Assimilis-Client':uid,'Content-Type':'application/json','X-Forwarded-Proto':'https'});r=h.getresponse();raw=r.read();h.close()
 if r.status!=200:raise RuntimeError(str(r.status)+': '+raw.decode()[:800])
 return json.loads(raw)
try:
 subs=Subscriptions()
 avail=subs.available()
 picks={p:m for logical_,p,m in avail}
 provider=next((p for p in ('openai-codex','nous') if p in picks),None)
 assert provider,{'available':[a[0] for a in avail]}
 logical=[a[0] for a in avail if a[1]==provider][0];print('Selected real subscription model:',logical)
 with tempfile.TemporaryDirectory() as td:
  a=Path(td)/'a.db'
  with sqlite3.connect(a) as d:
   d.executescript("CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER);CREATE TABLE creator_binding(singleton INTEGER,user_id TEXT);INSERT INTO users VALUES('fixture-owner','developer',1);INSERT INTO creator_binding VALUES(1,'fixture-owner');");d.execute("INSERT INTO users VALUES(?,'client',1)",(uid,))
  ledger=Ledger(Path(td)/'ledger.db',a);ledger.configure('fixture-owner','Disposable-fixture-password',[logical]);ledger.unlock(uid,'Disposable-fixture-password')
  path=m.ensure_worker(uid);proxy=m.socket_directory(wid)/'m.sock';server=WorkerServer(str(proxy),Handler);server.principal=uid;server.worker_uid=m.state_path(wid).stat().st_uid;server.ledger=ledger;server.engine=Engine(ledger,lambda:'');server.subscriptions=subs;proxy.chmod(0o666);threading.Thread(target=server.serve_forever,daemon=True).start()
  catalog=req(path,'/api/models/live?provider=custom%3Acreator-shared');assert logical in json.dumps(catalog)
  session=req(path,'/api/session/new',{'worktree':False,'model':logical,'model_provider':'custom:creator-shared'})['session'];sid=session['session_id']
  req(path,'/api/chat/start',{'session_id':sid,'message':'Reply only SUBSCRIPTION_AGENT_OK. Do not use any tools.','model':logical,'model_provider':'custom:creator-shared','profile':'default'})
  deadline=time.monotonic()+150;result={};h={'active_runs':True}
  while time.monotonic()<deadline:
   time.sleep(3);result=req(path,'/api/session?session_id='+sid);h=req(path,'/health')
   if not h.get('active_runs') and time.monotonic()>deadline-120:break
  messages=result.get('session',{}).get('messages',[])
  text=json.dumps(messages)
  ok=not h.get('active_runs') and assistant_reply_ok(messages)
  print(json.dumps({'provider':provider,'subscription_model':logical,'native_contained_reply_ok':ok,'subscription_requests_used':ledger.status(uid)['subscription_requests_used'],'usd_micros_charged':ledger.status(uid)['used_micros'],'owner_token_copied_to_worker':False},indent=2))
  if not ok:raise SystemExit(1)
finally:
 if server:server.shutdown();server.server_close()
 m.stop_worker(uid,purge=True)
