"""Disposable HTTP boundary tests; never use live accounts or credentials."""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

class ApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        from storage import Store
        self.store = Store(self.tmp.name, 'fixture-owner')
        from api import Application
        self.app = Application(self.store, origin='https://fixture.invalid')
        self.owner = self.store.developer()
        self.a = self.store.create_user(self.owner, dict(username='alice',role='client',tenant_id='a',password='Fixture-password-123'))
        self.b = self.store.create_user(self.owner, dict(username='bob',role='staff',tenant_id='b',password='Fixture-password-456'))
        self.token = self.store.session(self.a['id'])
        self.other = self.store.session(self.b['id'])
    def tearDown(self):
        self.tmp.cleanup()
    def request(self, method, path, data=None, token=None, origin='https://fixture.invalid', **headers):
        raw = json.dumps(data or {}).encode()
        env = dict(REQUEST_METHOD=method,PATH_INFO=path,CONTENT_LENGTH=str(len(raw)),CONTENT_TYPE='application/json',HTTP_HOST='fixture.invalid',HTTP_ORIGIN=origin,HTTP_COOKIE='assimilis_session='+token if token else '', **{'wsgi.input':io.BytesIO(raw)})
        env.update(headers)
        status=[]; response_headers=[]
        def start(s,h):status.append(int(s.split()[0]));response_headers.extend(h)
        result=b''.join(self.app(env,start))
        return status[0],json.loads(result),dict(response_headers)
    def test_deployed_cookie_is_separate_from_owner_runtime_cookie(self):
        from api import Application
        self.app=Application(self.store,origin='https://fixture.invalid',cookie_name='__Host-assimilis_account')
        status,_,headers=self.request('POST','/v1/login',{'username':'alice','password':'Fixture-password-123'})
        self.assertEqual(status,200)
        from http.cookies import SimpleCookie
        cookie=SimpleCookie(headers['Set-Cookie'])
        self.assertIn('__Host-assimilis_account',cookie)
        token=cookie['__Host-assimilis_account'].value
        self.assertEqual(self.request('GET','/v1/me',token=token)[0],401)
        good='__Host-assimilis_account='+token
        self.assertEqual(self.request('GET','/v1/me',HTTP_COOKIE=good+'; assimilis_session=unrelated')[0],200)
        self.assertEqual(self.request('GET','/v1/me',HTTP_COOKIE=good+'; '+good)[0],401)
        self.assertEqual(self.request('POST','/v1/logout',HTTP_COOKIE=good)[0],200)
        self.assertEqual(self.request('GET','/v1/me',HTTP_COOKIE=good)[0],401)

    def test_prime_status_is_only_assigned_to_the_bound_creator(self):
        creator_token=self.store.session(self.owner['id'])
        status,body,_=self.request('GET','/v1/me',token=creator_token)
        self.assertEqual(status,200)
        self.assertIs(body['user']['enabled'],True)
        self.assertEqual(body['user']['workspace']['label'],'Prime')
        self.assertEqual(body['user']['workspace']['chat_link'],'pending')
        self.assertIn('Prime',body['user']['status'])
        for token in [self.token,self.other]:
            _,member,_=self.request('GET','/v1/me',token=token,HTTP_X_ASSIMILIS_PRIME='true')
            self.assertNotIn('workspace',member['user'])

    def test_unknown_and_disabled_logins_still_run_password_derivation(self):
        from unittest.mock import patch
        import storage
        with patch('storage.password_hash',wraps=storage.password_hash) as kdf:
            self.assertIsNone(self.store.authenticate('missing-user','Disposable-wrong-password'))
            self.assertEqual(kdf.call_count,1)
        self.store.set_enabled(self.owner,self.a['id'],False)
        with patch('storage.password_hash',wraps=storage.password_hash) as kdf:
            self.assertIsNone(self.store.authenticate('alice','Disposable-wrong-password'))
            self.assertEqual(kdf.call_count,1)

    def test_authorized_developer_promotion_revokes_old_session_and_preserves_creator(self):
        self.store.set_role(self.owner,self.a['id'],'developer')
        self.assertEqual(self.request('GET','/v1/me',token=self.token)[0],401)
        fresh=self.store.session(self.a['id'])
        status,body,_=self.request('GET','/v1/me',token=fresh)
        self.assertEqual(status,200)
        self.assertEqual(body['user']['role'],'developer')
        self.assertFalse(body['user']['is_creator'])
        self.assertEqual(self.store.developer()['id'],self.owner['id'])

    def test_authenticated_identity_ignores_client_role_claims(self):
        status,body,_=self.request('GET','/v1/me',token=self.token,HTTP_X_ASSIMILIS_ROLE='developer')
        self.assertEqual(status,200)
        self.assertEqual(body['user']['id'],self.a['id'])
        self.assertEqual(body['user']['status'],'Client')
        self.assertNotEqual(body['user']['role'],'developer')
        self.assertEqual(self.request('GET','/v1/me')[0],401)

    def test_context_creation_requires_origin_and_ownership(self):
        self.assertEqual(self.request('POST','/v1/contexts',token=self.token,origin='https://evil.invalid')[0],403)
        status,body,_=self.request('POST','/v1/contexts',{'isolated':True,'user_id':self.b['id']},token=self.token)
        self.assertEqual(status,201)
        cid=body['context']['id']
        self.assertTrue(body['context']['isolated'])
        self.assertEqual(self.request('GET','/v1/contexts/'+cid,token=self.other)[0],403)
        self.assertEqual(self.request('GET','/v1/contexts/'+cid,token=self.token)[1]['context']['user_id'],self.a['id'])
        self.assertEqual(self.request('POST','/v1/contexts',{'isolated':'false'},token=self.token)[0],400)
        self.assertEqual(self.request('POST','/v1/contexts',token=self.token,HTTP_HOST='evil.invalid')[0],403)

    def test_login_cookie_logout_and_revocation(self):
        status,body,headers=self.request('POST','/v1/login',{'username':'alice','password':'Fixture-password-123'})
        self.assertEqual(status,200)
        self.assertNotIn('password',json.dumps(body))
        from http.cookies import SimpleCookie
        cookie=SimpleCookie(headers['Set-Cookie'])
        self.assertTrue(cookie['assimilis_session']['httponly'])
        self.assertTrue(cookie['assimilis_session']['secure'])
        token=cookie['assimilis_session'].value
        self.assertEqual(self.request('POST','/v1/logout',token=token)[0],200)
        self.assertEqual(self.request('GET','/v1/me',token=token)[0],401)
        self.store.set_enabled(self.owner,self.a['id'],False)
        self.assertEqual(self.request('GET','/v1/me',token=self.token)[0],401)
        for _ in range(5):
            self.assertEqual(self.request('POST','/v1/login',{'username':'alice','password':'incorrect'},REMOTE_ADDR='127.0.0.1')[0],401)
        self.assertEqual(self.request('POST','/v1/login',{'username':'alice','password':'incorrect'},REMOTE_ADDR='127.0.0.1')[0],429)

    def test_byok_management_is_scoped_and_never_echoes_secret(self):
        secret='fixture-only-key-not-real-123'
        self.assertEqual(self.request('POST','/v1/credentials/openai',{'key':secret,'label':'Own key','user_id':self.b['id']},token=self.token)[0],200)
        status,body,_=self.request('GET','/v1/credentials',token=self.token)
        self.assertEqual(status,200)
        self.assertEqual(body['credentials'][0]['provider'],'openai')
        self.assertNotIn(secret,json.dumps(body))
        self.assertEqual(body['validation'],'not_inference_tested')
        self.assertEqual(self.request('GET','/v1/credentials',token=self.other)[1]['credentials'],[])
        self.assertEqual(self.request('GET','/v1/credentials/openai',token=self.token)[0],404)
        self.assertEqual(self.request('DELETE','/v1/credentials/openai',token=self.token)[0],200)
        self.assertEqual(self.store.credential_env(self.a['id']),{})
        self.assertEqual(self.request('POST','/v1/credentials/unknown',{'key':secret},token=self.token)[0],400)

    def test_account_management_requires_actual_developer(self):
        token=self.store.session(self.owner['id'])
        admin=self.store.create_user(self.owner,dict(username='admin',role='admin',password='Fixture-admin-password'))
        admin_token=self.store.session(admin['id'])
        self.assertEqual(self.request('GET','/v1/users',token=admin_token,HTTP_X_ASSIMILIS_ROLE='developer')[0],403)
        self.assertEqual(self.request('POST','/v1/users',dict(username='created',role='client',tenant_id='x',password='Fixture-created-pass'),token=token)[0],201)
        self.assertEqual(len(self.request('GET','/v1/users',token=token)[1]['users']),5)
        self.assertEqual(self.request('POST','/v1/users',dict(username='intruder',role='developer',password='Fixture-created-pass'),token=token)[0],400)
        self.assertEqual(self.request('POST','/v1/users/'+self.owner['id']+'/enabled',{'enabled':False},token=token)[0],403)
        self.assertEqual(self.request('POST','/v1/users/'+self.a['id']+'/enabled',{'enabled':False},token=token)[0],200)
        self.assertEqual(self.request('GET','/v1/me',token=self.token)[0],401)

    def test_private_notes_same_names_remain_separate(self):
        for token,text in [(self.token,'private alice'),(self.other,'private bob')]:
            self.assertEqual(self.request('POST','/v1/notes/memory',{'name':'same','content':text,'user_id':self.owner['id']},token=token)[0],200)
            self.assertEqual(self.request('GET','/v1/notes/memory',token=token)[1]['notes'][0]['content'],text)
        self.assertEqual(self.request('POST','/v1/notes/skills',{'name':'skill','content':'instructions'},token=self.token)[1]['note']['state'],'private-quarantine')
        self.assertEqual(self.request('POST','/v1/notes/memory',{'name':'../escape','content':'bad'},token=self.token)[0],400)
        self.assertEqual(self.request('GET','/v1/notes/all',token=self.token)[0],400)

    def test_runs_fail_closed_without_contained_runtime(self):
        cid=self.request('POST','/v1/contexts',{'isolated':True},token=self.token)[1]['context']['id']
        self.assertEqual(self.request('POST','/v1/contexts/'+cid+'/runs',{'text':'hello','provider':'openai','model':'gpt-fixture'},token=self.other)[0],403)
        status,body,_=self.request('POST','/v1/contexts/'+cid+'/runs',{'text':'hello','provider':'openai','model':'gpt-fixture'},token=self.token)
        self.assertEqual(status,503)
        self.assertEqual(body['error'],'contained_runtime_not_available')
        self.assertNotIn('reply',body)

    def test_context_notes_never_import_personal_or_neighbor_context(self):
        self.store.save_note(self.a,'memory','same','personal')
        cid=self.store.create_context(self.a,True)['id']
        other=self.store.create_context(self.a,True)['id']
        path='/v1/contexts/'+cid+'/notes/memory'
        self.assertEqual(self.request('GET',path,token=self.token)[1].get('notes'),[])
        self.assertEqual(self.request('POST',path,{'name':'same','content':'session only','context_id':other},token=self.token)[0],200)
        self.assertEqual(self.request('GET',path,token=self.token)[1]['notes'][0]['content'],'session only')
        self.assertEqual(self.request('GET','/v1/contexts/'+other+'/notes/memory',token=self.token)[1]['notes'],[])
        self.assertEqual(self.request('GET',path,token=self.other)[0],403)
        self.assertEqual(self.request('POST',path,{'name':'same','content':'intrude'},token=self.other)[0],403)
        self.assertEqual(self.store.notes(self.a,'memory')[0]['content'],'personal')

    def test_developer_inspection_requires_reason_and_audit(self):
        self.store.save_note(self.a,'memory','private','targeted content')
        owner_token=self.store.session(self.owner['id'])
        body={'target_user_id':self.a['id'],'kind':'memory','reason':'Owner-authorized fixture audit'}
        self.assertEqual(self.request('POST','/v1/inspection/notes',body,token=self.other)[0],403)
        self.assertEqual(self.request('POST','/v1/inspection/notes',dict(body,reason=''),token=owner_token)[0],400)
        status,result,_=self.request('POST','/v1/inspection/notes',body,token=owner_token)
        self.assertEqual(status,200)
        self.assertEqual(result['notes'][0]['content'],'targeted content')
        with self.store.db() as db:
            record=db.execute("SELECT actor,target FROM audit WHERE event='notes.inspect'").fetchone()
        self.assertEqual(record['actor'],self.owner['id'])
        self.assertIn(self.a['id'],record['target'])
        self.assertEqual(self.request('GET','/v1/notes/memory',token=owner_token)[1]['notes'],[])

if __name__=='__main__': unittest.main()
