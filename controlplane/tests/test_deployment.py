"""Disposable tests for the public account deployment boundary."""
import io,json,os,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

class DeploymentTests(unittest.TestCase):
 def test_wahgwan_is_not_exposed_without_explicit_hub_configuration(self):
  from deployment_app import AccountDeployment
  from test_wahgwan_api import RecordingHub
  from storage import Store
  with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
   store=Store(root,'SHAKIRCREATOR');token=store.session(store.developer()['id'])
   def request(app,path,cookie=True):
    env=dict(REQUEST_METHOD='GET',PATH_INFO=path,HTTP_HOST='elevedenbot.tech',HTTP_COOKIE='__Host-assimilis_account='+token if cookie else '',**{'wsgi.input':io.BytesIO(b'')});codes=[]
    def start(status,headers):codes.append(int(status.split()[0]))
    data=json.loads(b''.join(app(env,start)));return codes[0],data
   self.assertEqual(request(AccountDeployment(store),'/v1/wahgwan/status')[0],404)
   enabled=AccountDeployment(store,hub=RecordingHub())
   self.assertEqual(request(enabled,'/v1/wahgwan/status',cookie=False)[0],401)
   self.assertEqual(request(enabled,'/v1/wahgwan/status')[0],200)
   self.assertEqual(request(enabled,'/v1/wahgwan/send')[0],404)
   # Clients manage their own AI key; other account-service routes stay closed.
   self.assertEqual(request(enabled,'/v1/credentials')[0],200)
   self.assertEqual(request(enabled,'/v1/contexts')[0],404)

 def test_only_host_scoped_account_cookie_is_admitted_and_logout_closes_both_surfaces(self):
  from deployment_app import build_application
  with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
   from storage import Store
   store=Store(root,'SHAKIRCREATOR');store.set_creator_password(store.developer(),'Disposable-fixture-password')
   app=build_application(store=store)
   def request(method,path,body=None,cookie='',**overrides):
    raw=json.dumps(body or {}).encode();env=dict(REQUEST_METHOD=method,PATH_INFO=path,HTTP_HOST='elevedenbot.tech',HTTP_ORIGIN='https://elevedenbot.tech',CONTENT_TYPE='application/json',CONTENT_LENGTH=str(len(raw)),HTTP_COOKIE=cookie,REMOTE_ADDR='127.0.0.1',**{'wsgi.input':io.BytesIO(raw)});env.update(overrides)
    result=[];headers=[]
    def start(status,h):result.append(int(status.split()[0]));headers.extend(h)
    data=json.loads(b''.join(app(env,start)));return result[0],data,headers
   status,_,headers=request('POST','/v1/login',{'username':'SHAKIRCREATOR','password':'Disposable-fixture-password'})
   self.assertEqual(status,200)
   cookie=next(v.split(';')[0] for k,v in headers if k=='Set-Cookie')
   self.assertTrue(cookie.startswith('__Host-assimilis_creator='))
   self.assertEqual(request('GET','/v1/me',cookie=cookie)[1]['user']['role'],'developer')
   self.assertEqual(request('GET','/v1/credentials',cookie=cookie)[0],200)
   self.assertEqual(request('GET','/v1/users',cookie=cookie)[0],200)
   self.assertEqual(request('POST','/v1/contexts',cookie=cookie)[0],404)
   self.assertEqual(request('POST','/v1/logout',cookie=cookie)[1]['trusted_logout_url'],'/assimilis-login')
   self.assertEqual(request('GET','/v1/me',cookie=cookie)[0],401)
   self.assertEqual(request('GET','/v1/me',cookie='assimilis_session=unrelated')[0],401)

 def test_code_handoff_and_redeem_is_creator_only_and_single_use(self):
  from deployment_app import AccountDeployment
  from storage import Store
  with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
   store=Store(root,'SHAKIRCREATOR');creator_token=store.session(store.creator_id)
   client=store.create_user(store.developer(),dict(username='bob',role='client',tenant_id='fixturebusiness',password='Disposable-client-pass-123!'));client_token=store.session(client['id'])
   app=AccountDeployment(store)
   def raw_get(path,cookie='',query='',remote='127.0.0.1',real_ip=None):
    env=dict(REQUEST_METHOD='GET',PATH_INFO=path,QUERY_STRING=query,HTTP_HOST='elevedenbot.tech',HTTP_COOKIE=cookie,REMOTE_ADDR=remote,**{'wsgi.input':io.BytesIO(b'')})
    if real_ip is not None:env['HTTP_X_REAL_IP']=real_ip
    res=[];hdrs=[]
    def start(s,h):res.append(int(s.split()[0]));hdrs.extend(h)
    b''.join(app(env,start));return res[0],dict(hdrs),hdrs
   st,h,_=raw_get('/v1/code-handoff')
   self.assertEqual(st,302);self.assertEqual(h['Location'],'https://elevedenbot.tech/assimilis-login?next=code')
   st,h,_=raw_get('/v1/code-handoff',cookie='__Host-assimilis_account='+client_token)
   self.assertEqual(st,302);self.assertEqual(h['Location'],'https://elevedenbot.tech/assimilis-access')
   st,h,_=raw_get('/v1/code-handoff',cookie='__Host-assimilis_account='+client_token+'; __Host-assimilis_creator='+creator_token)
   self.assertEqual(st,302);self.assertTrue(h['Location'].startswith('https://code.elevedenbot.tech/_assimilis_code_auth?code='))
   code=h['Location'].split('code=',1)[1]
   self.assertEqual(raw_get('/v1/code-redeem',query='code='+code,real_ip='1.2.3.4')[0],403)
   self.assertEqual(raw_get('/v1/code-redeem',query='code='+code,remote='1.2.3.4')[0],403)
   st,h,all_h=raw_get('/v1/code-redeem',query='code='+code)
   self.assertEqual(st,302);self.assertEqual(h['Location'],'https://code.elevedenbot.tech/')
   set_cookie=next(v for k,v in all_h if k=='Set-Cookie')
   self.assertTrue(set_cookie.startswith('__Host-assimilis_creator='))
   # Replay fails and redirects back to handoff.
   st2,h2,all_h2=raw_get('/v1/code-redeem',query='code='+code)
   self.assertEqual(st2,302);self.assertEqual(h2['Location'],'https://elevedenbot.tech/assimilis-code-handoff')
   self.assertFalse(any(k=='Set-Cookie' for k,_ in all_h2))

if __name__=='__main__':unittest.main()
