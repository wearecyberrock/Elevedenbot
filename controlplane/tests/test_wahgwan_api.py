"""HTTP authority glue tests; RecordingHub is not a transport or inference mock."""
import io,json,os,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from storage import Store
from api import Application

class RecordingHub:
 def __init__(self):self.calls=[]
 def record(self,name,actor,data=None):self.calls.append((name,actor,data))
 def status(self,actor):self.record('status',actor);return {'transports_active':0,'customer_runtime_available':False}
 def accounts(self,actor):self.record('accounts',actor);return []
 def create_account(self,actor,data):self.record('create_account',actor,data);return {'id':'fixture-account','connection_status':'not_connected'}
 def bots(self,actor):self.record('bots',actor);return []
 def create_bot(self,actor,data):self.record('create_bot',actor,data);return {'id':'fixture-bot'}
 def messages(self,actor,account_id=None):self.record('messages',actor,account_id);return []
 def enqueue(self,actor,data):self.record('enqueue',actor,data);return {'status':'queued_local'}

class WahGwanApiTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'));self.store=Store(self.tmp.name,'SHAKIRCREATOR')
  self.user=self.store.create_user(self.store.developer(),{'username':'client-a','role':'client','tenant_id':'a','password':'Disposable-fixture-password'})
  self.token=self.store.session(self.user['id']);self.hub=RecordingHub();self.app=Application(self.store,origin='https://fixture.invalid',hub=self.hub)
 def tearDown(self):self.tmp.cleanup()
 def call(self,method,path,body=None,token=None,query='',origin='https://fixture.invalid'):
  raw=json.dumps(body or {}).encode();env=dict(REQUEST_METHOD=method,PATH_INFO=path,QUERY_STRING=query,HTTP_HOST='fixture.invalid',HTTP_ORIGIN=origin,CONTENT_TYPE='application/json',CONTENT_LENGTH=str(len(raw)),HTTP_COOKIE='assimilis_session='+token if token else '',HTTP_X_ASSIMILIS_ROLE='developer',**{'wsgi.input':io.BytesIO(raw)})
  result=[]
  def start(status,headers):result.append(int(status.split()[0]))
  data=json.loads(b''.join(self.app(env,start)));return result[0],data
 def test_hub_routes_use_only_session_resolved_identity_and_keep_delivery_honest(self):
  self.assertEqual(self.call('GET','/v1/wahgwan/accounts')[0],401)
  self.assertEqual(self.call('POST','/v1/wahgwan/accounts',{'label':'Phone A','channel':'whatsapp','connection_mode':'cloud'},token=self.token,origin='https://evil.invalid')[0],403)
  self.assertEqual(self.call('GET','/v1/wahgwan/status',token=self.token)[1]['status']['transports_active'],0)
  self.assertEqual(self.call('GET','/v1/wahgwan/accounts',token=self.token)[0],200)
  self.assertEqual(self.call('POST','/v1/wahgwan/accounts',{'label':'Phone A','channel':'whatsapp','connection_mode':'cloud'},token=self.token)[0],201)
  self.assertEqual(self.call('GET','/v1/wahgwan/bots',token=self.token)[0],200)
  self.assertEqual(self.call('POST','/v1/wahgwan/bots',{'label':'Bot','account_id':'fixture-account','playbook':'Approved fixture'},token=self.token)[0],201)
  self.assertEqual(self.call('POST','/v1/wahgwan/messages',{'account_id':'fixture-account','bot_id':'fixture-bot','conversation_id':'c','event_id':'e','text':'Fixture'},token=self.token)[1]['message']['status'],'queued_local')
  self.assertEqual(self.call('GET','/v1/wahgwan/messages',token=self.token,query='account_id=fixture-account')[0],200)
  self.assertEqual(self.hub.calls[-1][2],'fixture-account')
  self.assertTrue(all(actor['id']==self.user['id'] and actor['role']=='client' for _,actor,_ in self.hub.calls))
  self.store.set_enabled(self.store.developer(),self.user['id'],False)
  self.assertEqual(self.call('GET','/v1/wahgwan/accounts',token=self.token)[0],401)
 def test_hub_backpressure_and_conflict_are_not_reported_as_delivery(self):
  class CapacityError(ValueError):status=429
  class ConflictError(ValueError):status=409
  for error,status in [(CapacityError('private fixture details'),429),(ConflictError('private fixture details'),409)]:
   def reject(actor,data):raise error
   self.hub.enqueue=reject
   result,body=self.call('POST','/v1/wahgwan/messages',{'text':'fixture'},token=self.token)
   self.assertEqual(result,status)
   self.assertNotIn('private fixture details',json.dumps(body))
   self.assertNotIn('message',body)
 def test_hub_query_and_unsupported_paths_fail_closed(self):
  self.assertEqual(self.call('GET','/v1/wahgwan/messages',token=self.token,query='account_id=a&account_id=b')[0],400)
  self.assertEqual(self.call('GET','/v1/wahgwan/messages',token=self.token,query='tenant_id=foreign')[0],400)
  self.assertEqual(self.call('POST','/v1/wahgwan/send',{},token=self.token)[0],404)
  self.assertEqual(self.call('GET','/v1/wahgwan/credentials',token=self.token)[0],404)

if __name__=='__main__':unittest.main()
