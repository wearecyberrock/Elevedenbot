"""Fixture-only HTTP recovery boundary and deployment allowlist tests."""
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage import Store
from recovery import PasswordRecovery
from deployment_app import AccountDeployment, ORIGIN
OLD='Fixture-old-password-123'
NEW='Fixture-new-password-456'

class RecoveryApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')); self.addCleanup(self.tmp.cleanup)
        self.store=Store(self.tmp.name,'fixture-owner'); self.owner=self.store.developer()
        self.user=self.store.create_user(self.owner,dict(username='alice',role='client',tenant_id='a',password=OLD))
        self.app=AccountDeployment(self.store)
        self.recovery=PasswordRecovery(self.store)
        self.grant=self.recovery.issue(self.owner,self.user['id'],request_id='fixture')
    def request(self,path,body=None,method='POST',**extra):
        raw=json.dumps(body or {}).encode()
        env=dict(REQUEST_METHOD=method,PATH_INFO=path,HTTP_HOST='elevedenbot.tech',HTTP_ORIGIN=ORIGIN,CONTENT_TYPE='application/json',CONTENT_LENGTH=str(len(raw)),REMOTE_ADDR='127.0.0.1',**{'wsgi.input':io.BytesIO(raw)})
        env.update(extra); result=[]
        payload=b''.join(self.app(env,lambda status,headers:result.append((int(status.split()[0]),dict(headers)))))
        return result[0][0],json.loads(payload),result[0][1]
    def test_redeem_anonymous_post_only_with_token_and_no_auto_login(self):
        status,body,headers=self.request('/v1/recover',{'token':self.grant['token'],'password':NEW})
        self.assertEqual((status,body),(200,{'changed':True}))
        self.assertNotIn('Set-Cookie',headers); self.assertEqual(headers['Cache-Control'],'no-store')
        self.assertTrue(self.store.authenticate('alice',NEW)); self.assertIsNone(self.store.authenticate('alice',OLD))
        self.assertEqual(self.request('/v1/recover',{'token':self.grant['token'],'password':NEW})[:2],(400,{'error':'invalid_request'}))
    def test_security_boundaries_and_no_issuance(self):
        body={'token':self.grant['token'],'password':NEW}
        for extra,status in (({'HTTP_HOST':'evil.invalid'},403),({'HTTP_ORIGIN':'https://evil.invalid'},403),({'HTTP_SEC_FETCH_SITE':'cross-site'},403),({'CONTENT_LENGTH':'65537'},413),({'CONTENT_TYPE':'text/plain'},415),({'QUERY_STRING':'token=not-accepted'},400)):
            self.assertEqual(self.request('/v1/recover',body,**extra)[0],status)
        self.assertNotEqual(self.request('/v1/recover',method='GET')[0],200)
        for path in ('/v1/recovery','/v1/recovery/issue','/v1/recover/issue'):
            self.assertEqual(self.request(path,{'username':'alice'})[0],404)
        for token in ('x'*43,'',None):
            self.assertEqual(self.request('/v1/recover',dict(body,token=token))[:2],(400,{'error':'invalid_request'}))
        self.assertTrue(self.store.authenticate('alice',OLD))
    def test_change_is_authenticated_current_password_only_and_ignores_no_target(self):
        body={'current_password':OLD,'password':NEW}
        self.assertEqual(self.request('/v1/password/change',body)[0],401)
        token=self.store.session(self.user['id']); cookie={'HTTP_COOKIE':'__Host-assimilis_account='+token}
        self.assertEqual(self.request('/v1/password/change',dict(body,user_id=self.owner['id']),**cookie)[0],400)
        self.assertEqual(self.request('/v1/password/change',dict(body,current_password='Wrong-fixture-password'),**cookie)[0],400)
        self.assertEqual(self.request('/v1/password/change',body,**cookie)[:2],(200,{'changed':True}))
        self.assertIsNone(self.store.resolve_session(token)); self.assertTrue(self.store.authenticate('alice',NEW))
    def test_real_loopback_http_recovery_and_login(self):
        from http.client import HTTPConnection
        from threading import Thread
        from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer
        from socketserver import ThreadingMixIn
        class Server(ThreadingMixIn, WSGIServer):
            daemon_threads = True
        class Quiet(WSGIRequestHandler):
            def log_message(self, format, *args): pass
        server=make_server('127.0.0.1',0,self.app,server_class=Server,handler_class=Quiet)
        thread=Thread(target=server.serve_forever,daemon=True);thread.start()
        def post(path,body):
            conn=HTTPConnection('127.0.0.1',server.server_port,timeout=5)
            try:
                conn.request('POST',path,json.dumps(body),{'Host':'elevedenbot.tech','Origin':ORIGIN,'Content-Type':'application/json'})
                response=conn.getresponse();data=json.loads(response.read());return response.status,data
            finally: conn.close()
        try:
            self.assertEqual(post('/v1/recover',{'token':self.grant['token'],'password':NEW}),(200,{'changed':True}))
            self.assertEqual(post('/v1/login',{'username':'alice','password':OLD})[0],401)
            self.assertEqual(post('/v1/login',{'username':'alice','password':NEW})[0],200)
        finally:
            server.shutdown();server.server_close();thread.join(5)

    def test_recovery_attempts_are_rate_limited(self):
        for _ in range(5): self.assertEqual(self.request('/v1/recover',{'token':'x'*43,'password':NEW})[0],400)
        self.assertEqual(self.request('/v1/recover',{'token':'x'*43,'password':NEW})[0],429)

if __name__=='__main__': unittest.main()
