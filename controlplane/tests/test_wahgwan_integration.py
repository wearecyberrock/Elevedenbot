"""Real threaded HTTP + real hub/store fixtures; no provider or customer data."""
import concurrent.futures,http.client,json,os,sys,tempfile,threading,unittest
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer,WSGIRequestHandler,make_server
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from storage import Store
from deployment_app import build_application
class Server(ThreadingMixIn,WSGIServer):daemon_threads=True
class Quiet(WSGIRequestHandler):
 def log_message(self,format,*args):pass
class HubHttpTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'));self.store=Store(self.temp.name,'SHAKIRCREATOR');creator=self.store.developer()
  self.users=[self.store.create_user(creator,{'username':'client-'+str(n),'role':'client','tenant_id':'business-'+str(n),'password':'Disposable-fixture-password'}) for n in range(2)]
  self.tokens=[self.store.session(u['id']) for u in self.users]
  self.app=build_application(self.store,enable_wahgwan=True)
  self.server=make_server('127.0.0.1',0,self.app,Server,Quiet);self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
 def tearDown(self):self.server.shutdown();self.server.server_close();self.thread.join();self.temp.cleanup()
 def call(self,user,method,path,data=None,headers=None):
  connection=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=10)
  try:
   connection.request(method,'/v1/wahgwan/'+path,json.dumps(data or {}),{'Host':'elevedenbot.tech','Origin':'https://elevedenbot.tech','Content-Type':'application/json','Cookie':'__Host-assimilis_account='+self.tokens[user],**(headers or {})})
   response=connection.getresponse();return response.status,json.loads(response.read())
  finally:connection.close()
 def create(self,user):
  status,data=self.call(user,'POST','accounts',{'label':'Same phone label','channel':'whatsapp','connection_mode':'cloud'});self.assertEqual(status,201);account=data['account']
  status,data=self.call(user,'POST','bots',{'label':'Same bot label','account_id':account['id'],'playbook':'Private fixture '+str(user)});self.assertEqual(status,201);bot=data['bot']
  payload={'account_id':account['id'],'bot_id':bot['id'],'conversation_id':'same-conversation','event_id':'same-event','text':'Private fixture '+str(user)}
  status,data=self.call(user,'POST','messages',payload);self.assertEqual(status,201);message=data['message'];self.assertEqual(message['status'],'queued_local')
  self.assertEqual(self.call(user,'POST','messages',payload)[1]['message']['id'],message['id'])
  return account,bot,message,payload
 def test_two_overlapping_http_clients_keep_accounts_bots_and_duplicate_events_scoped(self):
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:rows=list(pool.map(self.create,range(2)))
  for user in range(2):
   self.assertEqual(len(self.call(user,'GET','accounts')[1]['accounts']),1)
   self.assertEqual(self.call(user,'GET','bots')[1]['bots'][0]['playbook'],'Private fixture '+str(user))
   messages=self.call(user,'GET','messages')[1]['messages'];self.assertEqual(len(messages),1);self.assertEqual(messages[0]['text'],'Private fixture '+str(user))
   self.assertEqual(self.call(user,'GET','status')[1]['status']['transports_active'],0)
   self.assertEqual(self.call(user,'GET','messages?account_id='+rows[1-user][0]['id'])[0],404)
   self.assertEqual(self.call(user,'POST','bots',{'label':'foreign','account_id':rows[1-user][0]['id'],'playbook':'bad'})[0],404)
   changed=dict(rows[user][3],text='different payload');self.assertEqual(self.call(user,'POST','messages',changed)[0],409)
   self.assertEqual(self.call(user,'POST','accounts',{'label':'forged','channel':'whatsapp','connection_mode':'cloud','tenant_id':'business-other'})[0],400)
 def test_actual_hub_survives_fresh_application_and_cap_errors_are_http_backpressure(self):
  account,bot,message,payload=self.create(0)
  self.app.application.hub.capacity['max_pending']=1
  self.assertEqual(self.call(0,'POST','messages',dict(payload,event_id='another'))[0],429)
  fresh=build_application(self.store,enable_wahgwan=True)
  self.assertEqual(fresh.application.hub.messages(self.users[0])[0]['id'],message['id'])
  self.assertEqual(fresh.application.hub.messages(self.users[1]),[])

 def test_versioned_bot_edit_and_clean_clone_use_scoped_http(self):
  self.server.set_app(self.app.application)
  account,bot,_,_=self.create(0)
  clone=self.call(0,'POST','bot-clone',dict(bot_id=bot['id'],label='Clean copy'))
  self.assertEqual(clone[0],201)
  copy=clone[1]['bot']
  edit=dict(bot_id=copy['id'],version=1,label='Reviewed copy',playbook='Reviewed instructions')
  self.assertEqual(self.call(1,'POST','bot-edit',edit)[0],404)
  self.assertEqual(self.call(0,'POST','bot-edit',edit,{'Origin':'https://attacker.invalid'})[0],403)
  self.assertEqual(self.call(0,'POST','bot-edit',dict(edit,provider_key='forbidden'))[0],400)
  self.assertEqual(self.call(0,'POST','bot-edit',edit)[1]['bot']['version'],2)
  self.assertEqual(self.call(0,'POST','bot-edit',edit)[0],409)
  versions=self.call(0,'POST','bot-versions',dict(bot_id=copy['id']))
  self.assertEqual(versions[0],200)
  self.assertEqual([v['version'] for v in versions[1]['versions']],[1,2])
  self.assertEqual(self.call(1,'POST','bot-versions',dict(bot_id=copy['id']))[0],404)
  self.assertNotEqual(copy['account_id'],account['id'])
  self.assertEqual(self.call(0,'GET','messages?account_id='+copy['account_id'])[1]['messages'],[])
  self.assertEqual(self.call(0,'POST','bot-edit',dict(edit,bot_id=bot['id']))[0],409)

 def test_staff_grant_handoff_controls_use_real_http_and_canonical_authority(self):
  # New team routes are staged only, not added to the public deployment allowlist.
  self.server.set_app(self.app.application)
  account,bot,message,payload=self.create(0)
  staff=self.store.create_user(self.store.developer(),dict(username='desk-staff',role='staff',tenant_id='business-0',password='Disposable-fixture-password'))
  self.tokens.append(self.store.session(staff['id']))
  foreign=self.store.create_user(self.store.developer(),dict(username='other-staff',role='staff',tenant_id='business-1',password='Disposable-fixture-password'))
  members=self.call(0,'GET','team-members')
  self.assertEqual(members[0],200)
  self.assertEqual(members[1]['members'],[dict(id=staff['id'],display_name=staff['display_name'],enabled=True)])
  self.assertNotIn(foreign['id'],json.dumps(members[1]))
  self.assertEqual(self.call(2,'GET','team-members')[0],403)
  self.assertEqual(self.call(2,'GET','desk')[1]['desk']['bots'],[])
  grant=dict(bot_id=bot['id'],user_id=staff['id'],enabled=True)
  for headers in ({'Origin':'https://attacker.invalid'},{'Host':'attacker.invalid'},{'Sec-Fetch-Site':'cross-site'}):
   self.assertEqual(self.call(0,'POST','staff-grants',grant,headers)[0],403)
  self.assertEqual(self.call(0,'GET','desk',headers={'Cookie':''})[0],401)
  self.assertEqual(self.call(0,'POST','staff-grants',dict(grant,role='developer'))[0],400)
  self.assertEqual(self.call(1,'POST','staff-grants',grant)[0],404)
  self.assertEqual(self.call(2,'POST','staff-grants',grant)[0],403)
  self.assertEqual(self.call(0,'POST','staff-grants',grant)[0],200)
  desk=self.call(2,'GET','desk')[1]['desk']
  self.assertEqual(desk['messages'],[message])
  self.assertNotIn('playbook',desk['bots'][0])
  self.assertEqual(self.call(2,'GET','bots')[0],403)
  opened=self.call(0,'POST','handoffs',dict(bot_id=bot['id'],conversation_id='same-conversation',action='open',version=0,reason='Help'))
  self.assertEqual(opened[0],200)
  action=dict(bot_id=bot['id'],conversation_id='same-conversation',action='claim',version=opened[1]['handoff']['version'],reason='Taking over')
  self.assertEqual(self.call(2,'POST','handoffs',action)[0],200)
  self.assertEqual(self.call(2,'POST','handoffs',action)[0],409)
  self.assertEqual(self.call(0,'POST','staff-grants',dict(grant,enabled=False))[0],200)
  self.assertEqual(self.call(2,'GET','desk')[1]['desk']['messages'],[])
  self.assertEqual(self.call(2,'POST','handoffs',dict(action,action='resolve',version=2))[0],403)
  self.assertEqual(self.call(0,'GET','desk?tenant_id=business-1')[0],400)
  self.store.logout(self.tokens[2])
  self.assertEqual(self.call(2,'GET','desk')[0],401)

if __name__=='__main__':unittest.main()
