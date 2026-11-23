"""Real HTTP invite -> registration -> login, using only disposable fixtures."""
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from http.cookies import SimpleCookie
from wsgiref.simple_server import make_server
import test_http as http_fixture
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from storage import Store
from api import Application

class RegistrationHttpTests(unittest.TestCase):
    def test_real_http_single_use_registration_and_scoped_admission(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            store=Store(root,'SHAKIRCREATOR');store.set_creator_password(store.developer(),'Disposable-creator-http-pass')
            app=Application(store,origin='https://fixture.invalid')
            server=make_server('127.0.0.1',0,app,server_class=http_fixture.ThreadedServer,handler_class=http_fixture.QuietHandler)
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            def request(method,path,payload=None,cookie=''):
                conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=10)
                try:
                    conn.request(method,path,json.dumps(payload or {}),{'Host':'fixture.invalid','Origin':'https://fixture.invalid','Content-Type':'application/json','Cookie':cookie})
                    response=conn.getresponse();return response.status,json.loads(response.read()),response.getheader('Set-Cookie')
                finally:conn.close()
            try:
                status,_,cookie=request('POST','/v1/login',dict(username='SHAKIRCREATOR',password='Disposable-creator-http-pass'))
                self.assertEqual(status,200)
                creator_cookie='assimilis_session='+SimpleCookie(cookie)['assimilis_session'].value
                status,body,_=request('POST','/v1/invites',dict(role='client',tenant_id='fixture-business'),creator_cookie)
                self.assertEqual(status,201);token=body['invite']['token']
                barrier=threading.Barrier(2)
                def register(index):
                    barrier.wait(timeout=5)
                    return index,request('POST','/v1/register',dict(token=token,username='client_'+str(index),password='Disposable-customer-http-pass',accept_privacy=True))[0]
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(register,range(2)))
                self.assertEqual(sorted(status for _,status in results),[201,403])
                winner=next(index for index,status in results if status==201)
                status,_,cookie=request('POST','/v1/login',dict(username='client_'+str(winner),password='Disposable-customer-http-pass'))
                self.assertEqual(status,200)
                client_cookie='assimilis_session='+SimpleCookie(cookie)['assimilis_session'].value
                status,me,_=request('GET','/v1/me',cookie=client_cookie)
                self.assertEqual((status,me['user']['role'],me['user']['tenant_id']),(200,'client','fixture-business'))
                self.assertEqual(request('POST','/v1/invites',dict(role='admin'),client_cookie)[0],403)
                self.assertEqual(request('POST','/v1/invites',dict(role='client',tenant_id='other-business'),client_cookie)[0],403)
                self.assertEqual(request('POST','/v1/invites',dict(role='staff',tenant_id='other-business'),client_cookie)[0],403)
                # A business owner sees only staff invitations for their own business, never the creator's list.
                status,body,_=request('GET','/v1/invites',cookie=client_cookie)
                self.assertEqual((status,body['invites']),(200,[]))
                status,body,_=request('POST','/v1/invites',dict(role='staff',tenant_id='fixture-business'),client_cookie)
                self.assertEqual((status,body['invite']['role'],body['invite']['tenant_id']),(201,'staff','fixture-business'))
            finally:
                server.shutdown();thread.join(5);server.server_close()

if __name__=='__main__':unittest.main()
