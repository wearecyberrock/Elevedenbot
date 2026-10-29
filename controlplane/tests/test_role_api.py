import sys,unittest,tempfile,io,json
from pathlib import Path
sys.path.insert(0,'/opt/assimilis/controlplane');sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from storage import Store
from deployment_app import AccountDeployment,ORIGIN
class RoleApi(unittest.TestCase):
 def test_login_cookie_and_developer_authority_are_separate_from_creator_identity(self):
  with tempfile.TemporaryDirectory() as td:
   s=Store(td,'fixture-owner');owner=s.developer();staff=s.create_user(owner,dict(username='fixture-dev',role='staff',tenant_id='fixture',password='Fixture-password-123'));s.set_role(owner,staff['id'],'developer');app=AccountDeployment(s)
   def call(path,body=None,token=None,selector='account'):
    data=json.dumps(body or {}).encode();result=[];env={'REQUEST_METHOD':'GET' if body is None else 'POST','PATH_INFO':path,'HTTP_HOST':'elevedenbot.tech','HTTP_ORIGIN':ORIGIN,'CONTENT_TYPE':'application/json','CONTENT_LENGTH':str(len(data)),'wsgi.input':io.BytesIO(data),'REMOTE_ADDR':'127.0.0.1','HTTP_X_ASSIMILIS_SESSION':selector,'HTTP_COOKIE':('__Host-assimilis_'+selector+'='+token) if token else ''};raw=b''.join(app(env,lambda status,headers:result.append((status,headers))));return result[0],json.loads(raw)
   (status,headers),data=call('/v1/login',{'username':'fixture-dev','password':'Fixture-password-123'})
   self.assertTrue(status.startswith('200'));self.assertEqual(data['session'],'account');self.assertTrue(any(k=='Set-Cookie' and v.startswith('__Host-assimilis_account=') for k,v in headers))
   invite=s.issue_invite(staff,'admin');self.assertEqual(invite['role'],'admin');
   token=s.session(staff['id']);(_, _),data=call('/v1/me',token=token);self.assertFalse(data['user']['is_creator']);self.assertEqual(data['user']['role'],'developer')
   (status,_),_=call('/v1/users',token=token);self.assertTrue(status.startswith('200'))
   (status,_),_=call('/v1/users/'+owner['id']+'/role',{'role':'admin'},token=token);self.assertTrue(status.startswith('403'))
if __name__=='__main__':unittest.main()
