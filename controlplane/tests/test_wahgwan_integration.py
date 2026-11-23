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
 def call(self,user,method,path,data=None):
  connection=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=10)
  try:
   connection.request(method,'/v1/wahgwan/'+path,json.dumps(data or {}),{'Host':'elevedenbot.tech','Origin':'https://elevedenbot.tech','Content-Type':'application/json','Cookie':'__Host-assimilis_account='+self.tokens[user]})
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

 def test_staff_grant_handoff_controls_use_real_http_and_canonical_authority(self):
  # New team routes are staged only, not added to the public deployment allowlist.
  self.server.set_app(self.app.application)
  account,bot,message,payload=self.create(0)
  staff=self.store.create_user(self.store.developer(),dict(username='desk-staff',role='staff',tenant_id='business-0',password='Disposable-fixture-password'))
  self.tokens.append(self.store.session(staff['id']))
  self.assertEqual(self.call(2,'GET','desk')[1]['desk']['bots'],[])
  grant=dict(bot_id=bot['id'],user_id=staff['id'],enabled=True)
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
  reply=dict(bot_id=bot['id'],conversation_id='same-conversation',request_id='click-1',recipient='+'+'1876'+'5550101',text='Staff answer')
  self.assertEqual(self.call(0,'POST','handoff-replies',reply)[0],403)
  sent=self.call(2,'POST','handoff-replies',reply);self.assertEqual(sent[0],201)
  self.assertEqual((sent[1]['delivery']['status'],sent[1]['delivery']['author_id']),('approved',staff['id']))
  self.assertEqual(self.call(2,'POST','handoff-replies',reply)[1]['delivery']['id'],sent[1]['delivery']['id'])
  self.assertEqual(self.call(2,'POST','handoff-replies',dict(reply,text='changed'))[0],409)
  self.assertEqual(self.call(1,'POST','handoff-replies',reply)[0],404)
  self.assertEqual(self.call(0,'POST','staff-grants',dict(grant,enabled=False))[0],200)
  self.assertEqual(self.call(2,'GET','desk')[1]['desk']['messages'],[])
  self.assertEqual(self.call(2,'POST','handoffs',dict(action,action='resolve',version=2))[0],403)
  self.assertEqual(self.call(2,'POST','handoff-replies',dict(reply,request_id='click-2'))[0],403)
  self.assertEqual(self.app.application.hub.deliveries(self.users[0])[0]['status'],'cancelled')
  self.assertEqual(self.call(0,'GET','desk?tenant_id=business-1')[0],400)
  self.store.logout(self.tokens[2])
  self.assertEqual(self.call(2,'GET','desk')[0],401)

 def test_bot_configuration_routes_are_owner_scoped_and_revision_checked(self):
  # Staged routes, like the team routes, are not on the public allowlist.
  self.server.set_app(self.app.application)
  account,bot,message,payload=self.create(0)
  path='bots/'+bot['id']+'/'
  status,data=self.call(0,'GET',path+'config');self.assertEqual(status,200);self.assertEqual(data['bot']['approved_version'],1)
  self.assertEqual(self.call(1,'GET',path+'config')[0],404)
  draft=self.call(0,'POST',path+'playbook',{'revision':0,'playbook':'Draft'});self.assertEqual(draft[0],200)
  self.assertEqual(self.call(0,'POST',path+'playbook',{'revision':0,'playbook':'Stale'})[0],409)
  self.assertEqual(self.call(0,'POST',path+'settings',{'revision':1,'provider':'owner-env'})[0],400)
  self.assertEqual(self.call(0,'POST',path+'settings',{'revision':1,'provider':'openai'})[1]['bot']['approved_playbook'],'Private fixture 0')
  capability=self.call(0,'GET',path+'capability')[1]['capability']
  self.assertIn('provider_credential_missing',capability['reasons']);self.assertFalse(capability['ready'])
  self.store.save_credential(self.users[0],'openai','sk-fixture-only-not-real')
  self.assertNotIn('provider_credential_missing',self.call(0,'GET',path+'capability')[1]['capability']['reasons'])
  clone=self.call(0,'POST',path+'clone',{'label':'Copy','account_id':account['id']});self.assertEqual(clone[0],201)
  self.assertEqual((clone[1]['bot']['approved_playbook'],clone[1]['bot']['enabled']),('Private fixture 0',False))
  self.assertEqual(self.call(0,'GET',path+'unknown')[0],404)
  self.assertEqual(self.call(0,'POST',path+'config',{})[0],405)
  self.assertEqual(self.call(0,'GET',path+'config?tenant_id=business-1')[0],400)

 def test_deliveries_are_scoped_and_only_uncertain_sends_can_be_confirmed(self):
  account,bot,message,payload=self.create(0)
  hub=self.app.application.hub
  operation=hub.propose_send(self.users[0],message['id'],'+'+'1876'+'5550101');hub.approve_send(self.users[0],operation['id'])
  lease=hub.claim_send(self.users[0],'worker');hub.mark_sending(self.users[0],lease['lease_token'])
  self.server.set_app(self.app.application)
  path='deliveries/'+operation['id']+'/confirm'
  self.assertEqual(self.call(0,'POST',path,{'delivered':True})[0],409)
  hub.settle_send(self.users[0],lease['lease_token'],outcome='delivery_unknown')
  self.assertEqual(self.call(1,'GET','deliveries')[1]['deliveries'],[])
  self.assertEqual(self.call(1,'POST',path,{'delivered':True})[0],404)
  self.assertEqual(self.call(0,'POST',path,{'delivered':True,'resend':True})[0],400)
  status,data=self.call(0,'POST',path,{'delivered':True})
  self.assertEqual((status,data['delivery']['status']),(200,'confirmed_delivered'))
  self.assertEqual(self.call(0,'GET','deliveries')[1]['deliveries'][0]['status'],'confirmed_delivered')

 def test_media_downloads_are_scoped_and_sandboxed(self):
  import hashlib
  account,bot,message,payload=self.create(0)
  hub=self.app.application.hub
  jpeg=b'\xff\xd8\xff\xe0fixture'
  hub.ingest_whatsapp(account['id'],[dict(event_type='inbound_message',message_id='wamid.M',**{'from':'18765550101'},type='image',text=None,
   media=dict(id='media-1',mime_type='image/jpeg',sha256=hashlib.sha256(jpeg).hexdigest(),caption='Receipt'))])
  stored=[m for m in hub.messages(self.users[0]) if m['event_id']=='wa:wamid.M'][0]
  self.server.set_app(self.app.application)
  path='/v1/wahgwan/messages/'+stored['id']+'/attachments/0'
  def raw(user,suffix=''):
   connection=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=10)
   try:
    connection.request('GET',path+suffix,headers={'Host':'elevedenbot.tech','Cookie':'__Host-assimilis_account='+self.tokens[user]})
    response=connection.getresponse();return response.status,dict(response.getheaders()),response.read()
   finally:connection.close()
  self.assertEqual(raw(0)[0],409)
  hub.store_media(account['id'],stored['id'],0,jpeg,'image/jpeg')
  status,headers,data=raw(0)
  self.assertEqual((status,data,headers['Content-Type'],headers['Content-Disposition'],headers['X-Content-Type-Options']),(200,jpeg,'image/jpeg','attachment','nosniff'))
  self.assertIn('sandbox',headers['Content-Security-Policy'])
  self.assertEqual(raw(1)[0],404)
  self.assertEqual(raw(0,'?download=1')[0],404)

 def test_customer_directory_exports_and_deletion_over_http(self):
  account,bot,message,payload=self.create(0)
  hub=self.app.application.hub
  hub.ingest_whatsapp(account['id'],[dict(event_type='inbound_message',message_id='wamid.C',**{'from':'18765550101'},type='text',text='=cmd')])
  self.server.set_app(self.app.application)
  status,data=self.call(0,'GET','customers?query=0101&limit=10')
  self.assertEqual((status,data['total']),(200,1))
  conversation=data['customers'][0]['conversation_id']
  self.assertEqual(self.call(0,'GET','customers?tenant_id=x')[0],400)
  self.assertEqual(self.call(0,'GET','customers?limit=abc')[0],400)
  self.assertEqual(self.call(1,'GET','customers')[1]['total'],0)
  target={'account_id':account['id'],'conversation_id':conversation}
  self.assertEqual(self.call(0,'POST','customers/correct',dict(target,stage='won'))[1]['customer']['stage'],'won')
  self.assertEqual(self.call(1,'POST','customers/correct',dict(target,stage='won'))[0],404)
  exported=self.call(0,'GET','export')[1]['export']
  self.assertNotIn('lease_token',json.dumps(exported))
  connection=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=10)
  try:
   connection.request('GET','/v1/wahgwan/customers.csv',headers={'Host':'elevedenbot.tech','Cookie':'__Host-assimilis_account='+self.tokens[0]})
   response=connection.getresponse();body=response.read().decode()
   self.assertEqual((response.status,response.getheader('Content-Disposition')),(200,'attachment; filename="customers.csv"'))
   self.assertIn("'=cmd",body)
  finally:connection.close()
  self.assertEqual(self.call(0,'POST','customers/delete',dict(target,confirm='wrong'))[0],400)
  self.assertEqual(self.call(0,'POST','customers/delete',dict(target,confirm='+18765550101'))[1]['deleted']['local_only'],True)
  self.assertEqual(self.call(0,'GET','customers')[1]['total'],0)

 def test_policy_routes_are_owner_scoped_and_kill_switch_is_creator_only(self):
  self.server.set_app(self.app.application)
  self.assertEqual(self.call(0,'GET','policy')[1]['policy'],{'paused':False,'retention_days':None,'global_kill':False})
  self.assertEqual(self.call(0,'POST','policy',{'paused':True,'retention_days':90})[1]['policy']['paused'],True)
  self.assertEqual(self.call(1,'GET','policy')[1]['policy']['paused'],False)
  self.assertEqual(self.call(0,'POST','policy',{'retention_days':1})[0],400)
  self.assertEqual(self.call(0,'POST','policy/purge',{})[1]['retention'],{'purged':0,'held':0,'undated':0})
  self.assertEqual(self.call(0,'POST','global-kill',{'killed':True})[0],403)
  self.tokens.append(self.store.session(self.store.developer()['id']))
  self.assertEqual(self.call(2,'POST','global-kill',{'killed':True})[1],{'global_kill':True})
  self.assertEqual(self.call(1,'GET','policy')[1]['policy']['global_kill'],True)

 def test_team_members_lists_only_same_business_staff_for_the_owner(self):
  self.server.set_app(self.app.application)
  staff=self.store.create_user(self.store.developer(),dict(username='picker-staff',role='staff',tenant_id='business-0',password='Disposable-fixture-password'))
  foreign=self.store.create_user(self.store.developer(),dict(username='other-staff',role='staff',tenant_id='business-1',password='Disposable-fixture-password'))
  self.tokens.append(self.store.session(staff['id']))
  members=self.call(0,'GET','team-members')
  self.assertEqual(members[0],200)
  self.assertEqual(members[1]['members'],[dict(id=staff['id'],display_name=staff['display_name'],enabled=True)])
  self.assertNotIn(foreign['id'],json.dumps(members[1]))
  self.assertNotIn(staff['id'],json.dumps(self.call(1,'GET','team-members')[1]))
  self.assertEqual(self.call(2,'GET','team-members')[0],403)
  self.assertEqual(self.call(0,'POST','team-members')[0],405)

 def test_system_overview_is_developer_only_and_content_free(self):
  self.server.set_app(self.app.application)
  account,bot,message,payload=self.create(0)
  self.assertEqual(self.call(0,'GET','system')[0],403)
  self.tokens.append(self.store.session(self.store.developer()['id']))
  status,data=self.call(2,'GET','system')
  self.assertEqual(status,200)
  self.assertEqual((data['system']['totals']['accounts'],data['system']['totals']['bots']),(1,1))
  self.assertNotIn('Private fixture',json.dumps(data))
  self.assertEqual(self.call(2,'POST','system')[0],405)

 def test_channels_lists_the_engine_adapters_truthfully(self):
  self.server.set_app(self.app.application)
  status,data=self.call(0,'GET','channels')
  self.assertEqual(status,200)
  self.assertEqual([(c['id'],c['status']) for c in data['channels'][:3]],[('whatsapp','live'),('gmail','live'),('webchat','live')])
  self.assertTrue(all(c['status']=='coming_soon' for c in data['channels'][3:]))
  self.assertEqual(self.call(0,'POST','channels')[0],405)

if __name__=='__main__':unittest.main()
