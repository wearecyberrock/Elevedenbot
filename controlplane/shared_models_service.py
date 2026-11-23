"""Root-owned credential broker. Public control API; per-worker peer-bound inference UDS."""
import os,sys,json,socket,socketserver,struct,http.client,threading,time,sqlite3
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from shared_ledger import Ledger
from shared_inference import Engine
from shared_subscriptions import Subscriptions
HOST='elevedenbot.tech';ORIGIN='https://'+HOST
STATE=Path('/var/lib/private/assimilis-shared-models')
ACCOUNTS=Path('/var/lib/assimilis-controlplane/accounts.sqlite')

def saved_openrouter_key():
 # Read one named API key, never OAuth/session credentials or entire owner profile.
 from dotenv import dotenv_values
 return dotenv_values('/root/.hermes/.env').get('OPENROUTER_API_KEY') or ''

def resolve_actor(headers):
 selector=headers.get('X-Assimilis-Session','account')
 if selector not in ('creator','account'):raise PermissionError('Invalid session')
 cookie=headers.get('Cookie','')
 if len(cookie)>8192:raise PermissionError('Invalid session')
 h=http.client.HTTPConnection('127.0.0.1',8793,timeout=5)
 try:
  h.request('GET','/v1/me',headers={'Host':HOST,'Cookie':cookie,'X-Assimilis-Session':selector});r=h.getresponse();raw=r.read(32769)
  if r.status!=200 or len(raw)>32768:raise PermissionError('Sign in required')
  return json.loads(raw)['user']
 finally:h.close()

class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def body(self):
  n=int(self.headers.get('Content-Length','0'))
  if not 0<=n<=2_000_000 or self.headers.get('Content-Type','').split(';')[0]!='application/json':raise ValueError('Bounded JSON required')
  d=json.loads(self.rfile.read(n) or b'{}')
  if not isinstance(d,dict):raise ValueError('JSON object required')
  return d
 def reply(self,status,body):
  raw=json.dumps(body).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)
 def do_GET(self):self.handle_route('GET')
 def do_POST(self):self.handle_route('POST')
 def handle_route(self,method):
  try:
   if getattr(self.server,'principal',None):return self.inference(method)
   if self.headers.get('Host')!=HOST or (method=='POST' and self.headers.get('Origin')!=ORIGIN):raise PermissionError('Forbidden')
   actor=resolve_actor(self.headers);uid=actor['id'];ledger=self.server.ledger;body=self.body() if method=='POST' else {}
   path=self.path
   if '?' in path:raise ValueError('Query fields not supported')
   if path=='/status' and method=='GET':
    data=ledger.status(uid)
    if data['is_creator']:
     data['available_models']=self.server.engine.available();data['api_configured']=bool(self.server.engine.key_loader())
     try:data['available_subscriptions']=[logical for logical,_p,_m in self.server.subscriptions.available()]
     except Exception:data['available_subscriptions']=[]
    return self.reply(200,data)
   if path=='/configure' and method=='POST':
    if set(body)-{'password','models','enabled','subscription_daily_limit'}:raise ValueError('Unsupported fields')
    available=set(self.server.engine.available())|{logical for logical,_p,_m in self.server.subscriptions.available()}
    if not isinstance(body.get('models'),list) or not set(body['models'])<=available:raise ValueError('Select available creator models')
    limit=body.get('subscription_daily_limit')
    ledger.configure(uid,body.get('password'),body['models'],body.get('enabled',True),subscription_daily_limit=limit if limit is None else int(limit))
    return self.reply(200,ledger.status(uid))
   if path=='/unlock' and method=='POST':
    if set(body)!={'password'}:raise ValueError('Password required')
    return self.reply(200,ledger.unlock(uid,body['password']))
   if path=='/revoke' and method=='POST':
    ledger.revoke(uid,body.get('user_id'));return self.reply(200,{'revoked':True})
   return self.reply(404,{'error':'not_found'})
  except PermissionError as e:self.reply(403,{'error':str(e)})
  except ValueError as e:self.reply(400,{'error':str(e)[:180]})
  except (KeyError,TypeError):self.reply(400,{'error':'Invalid shared-model request'})
  except Exception:self.reply(503,{'error':'Shared-model service unavailable'})
 def inference(self,method):
  # The worker's own World server asks which data its account's role may reach. It needs no unlocked models.
  if method=='GET' and self.path=='/v1/role':return self.reply(200,{'role':self.server.ledger.data_scopes(self.server.principal)})
  uid=self.server.principal;engine=self.server.engine;status=self.server.ledger.status(uid)
  if not status['granted']:raise PermissionError('Unlock creator models first; access may have expired or been revoked')
  if method=='GET' and self.path=='/v1/models':
   return self.reply(200,{'object':'list','data':[{'id':m,'object':'model','owned_by':'creator-shared'} for m in status['models']]})
  if method!='POST' or self.path!='/v1/chat/completions':return self.reply(404,{'error':'not_found'})
  body=self.body();model=body.get('model') if isinstance(body,dict) else None
  if isinstance(model,str) and model.startswith('oauth/'):result=self.server.subscriptions.completion(self.server.ledger,uid,body)
  else:result=engine.completion(uid,body)
  if not body.get('stream'):return self.reply(200,result)
  # Buffered upstream completion, emitted using standard OpenAI SSE framing.
  chunks=[]
  for choice in result.get('choices',[]):
   delta=dict(choice.get('message') or {});delta.pop('refusal',None)
   for i,tool in enumerate(delta.get('tool_calls') or []):tool['index']=i
   chunks.append({'index':choice.get('index',0),'delta':delta,'finish_reason':choice.get('finish_reason')})
  packet={k:result[k] for k in ('id','created','model') if k in result};packet.update(object='chat.completion.chunk',choices=chunks,usage=result.get('usage'))
  raw=('data: '+json.dumps(packet)+'\n\ndata: [DONE]\n\n').encode();self.send_response(200);self.send_header('Content-Type','text/event-stream');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(raw)));self.end_headers();self.wfile.write(raw)

class WorkerServer(socketserver.ThreadingMixIn,socketserver.UnixStreamServer):
 daemon_threads=True
 def get_request(self):
  client,addr=self.socket.accept();_,uid,_=struct.unpack('3i',client.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
  if uid not in (0,self.worker_uid):client.close();raise PermissionError('Foreign worker')
  return client,addr

def serve_workers(ledger,engine,subscriptions):
 import native_workspace as native
 servers={}
 while True:
  try:
   for uid in native.registered_principals():
    if not native.account_allowed(uid):continue
    wid=native.worker_id(uid);parent=native.socket_directory(wid);state=native.state_path(wid)
    if not parent.exists() or not (parent/'http.sock').exists():continue
    path=parent/'m.sock';worker_uid=state.stat().st_uid
    previous=servers.get(wid)
    if previous and path.exists() and path.stat().st_ino==previous[1]:continue
    if previous:previous[0].shutdown();previous[0].server_close()
    path.unlink(missing_ok=True);server=WorkerServer(str(path),Handler);server.ledger=ledger;server.engine=engine;server.subscriptions=subscriptions;server.principal=uid;server.worker_uid=worker_uid;path.chmod(0o666)
    servers[wid]=(server,path.stat().st_ino);threading.Thread(target=server.serve_forever,daemon=True).start()
  except Exception:print('shared worker socket reconciliation failed',file=sys.stderr,flush=True)
  time.sleep(3)

def main():
 if os.geteuid()!=0:raise PermissionError('Credential broker requires its dedicated root service')
 os.umask(0o077);STATE.mkdir(parents=True,exist_ok=True,mode=0o700)
 ledger=Ledger(STATE/'usage.sqlite',ACCOUNTS);engine=Engine(ledger,saved_openrouter_key);subscriptions=Subscriptions()
 threading.Thread(target=serve_workers,args=(ledger,engine,subscriptions),daemon=True).start()
 server=ThreadingHTTPServer(('127.0.0.1',8795),Handler);server.ledger=ledger;server.engine=engine;server.subscriptions=subscriptions;server.serve_forever()
if __name__=='__main__':main()
