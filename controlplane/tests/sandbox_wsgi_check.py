"""Real Waitress HTTP smoke test, only inside a non-root offline sandbox."""
import os
if os.geteuid()==0:raise SystemExit('Run as the isolated account service user, never root')
import http.client,json,sys,tempfile,threading
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'vendor'))
from storage import Store
from deployment_app import build_application
from waitress import create_server

def main():
 with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as temp:
  store=Store(temp,'SHAKIRCREATOR');store.set_creator_password(store.developer(),'Disposable-fixture-password')
  server=create_server(build_application(store,enable_wahgwan=True),host='127.0.0.1',port=0,threads=2)
  checks=0
  thread=threading.Thread(target=server.run,daemon=True);thread.start()
  def request(method,path,payload=None,cookie='',origin='https://elevedenbot.tech'):
   nonlocal checks
   checks+=1
   c=http.client.HTTPConnection('127.0.0.1',int(server.effective_port),timeout=5)
   try:
    c.request(method,path,json.dumps(payload or {}),{'Host':'elevedenbot.tech','Origin':origin,'Content-Type':'application/json','Cookie':cookie})
    response=c.getresponse();return response.status,json.loads(response.read()),response.getheader('Set-Cookie')
   finally:c.close()
  try:
   assert request('GET','/v1/me')[0]==401
   status,_,header=request('POST','/v1/login',{'username':'SHAKIRCREATOR','password':'Disposable-fixture-password'});assert status==200
   assert header is not None
   cookie=header.split(';')[0];assert cookie.startswith('__Host-assimilis_account=')
   assert request('GET','/v1/me',cookie=cookie)[1]['user']['role']=='developer'
   assert request('GET','/v1/credentials',cookie=cookie)[0]==404
   assert request('POST','/v1/invites',{'role':'admin'},cookie=cookie,origin='https://evil.invalid')[0]==403
   assert request('GET','/v1/wahgwan/status',cookie=cookie)[1]['status']['transports_active']==0
   status,data,_=request('POST','/v1/wahgwan/accounts',{'label':'Fixture phone','channel':'whatsapp','connection_mode':'cloud'},cookie=cookie);assert status==201;account=data['account']
   status,data,_=request('POST','/v1/wahgwan/bots',{'label':'Fixture bot','account_id':account['id'],'playbook':'Fixture only'},cookie=cookie);assert status==201;bot=data['bot']
   payload={'account_id':account['id'],'bot_id':bot['id'],'conversation_id':'fixture','event_id':'event','text':'Local-only fixture'}
   status,data,_=request('POST','/v1/wahgwan/messages',payload,cookie=cookie);assert status==201 and data['message']['status']=='queued_local';message=data['message']
   assert request('POST','/v1/wahgwan/messages',payload,cookie=cookie)[1]['message']['id']==message['id']
   assert len(request('GET','/v1/wahgwan/messages',cookie=cookie)[1]['messages'])==1
   assert request('GET','/v1/wahgwan/messages?account_id=foreign',cookie=cookie)[0]==404
   assert request('POST','/v1/logout',cookie=cookie)[0]==200
   assert request('GET','/v1/me',cookie=cookie)[0]==401
   print(json.dumps({'real_waitress_http':'passed','uid':os.geteuid(),'cases':checks,'real_accounts_modified':False}))
  finally:
   server.close();server.task_dispatcher.shutdown();thread.join(timeout=3)
if __name__=='__main__':main()
