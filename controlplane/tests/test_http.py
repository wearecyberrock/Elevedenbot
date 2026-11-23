"""Real loopback HTTP verification with disposable identities and state."""
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from socketserver import ThreadingMixIn
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from api import Application
from storage import Store

class QuietHandler(WSGIRequestHandler):
    def log_message(self,format,*args): pass

class ThreadedServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True

class HttpTests(unittest.TestCase):
    def test_two_http_clients_never_share_named_records(self):
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as root:
            store=Store(root,'fixture-owner')
            tokens=[]
            for name in ('alice','bob'):
                user=store.create_user(store.developer(),dict(username=name,role='client',tenant_id=name,password='Fixture-password-123'))
                tokens.append(store.session(user['id']))
            server=make_server('127.0.0.1',0,Application(store,origin='https://fixture.invalid'),server_class=ThreadedServer,handler_class=QuietHandler)
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            def request(token,method,path,data=None):
                conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                try:
                    conn.request(method,path,json.dumps(data or {}),{'Host':'fixture.invalid','Origin':'https://fixture.invalid','Cookie':'assimilis_session='+token,'Content-Type':'application/json'})
                    response=conn.getresponse()
                    return response.status,json.loads(response.read())
                finally: conn.close()
            def client(index):
                text=('ALICE-PRIVATE','BOB-PRIVATE')[index]
                for _ in range(3):
                    status,_=request(tokens[index],'POST','/v1/notes/memory',dict(name='same-name',content=text))
                    self.assertEqual(status,200)
                    status,body=request(tokens[index],'GET','/v1/notes/memory')
                    self.assertEqual(status,200)
                    self.assertEqual([n['content'] for n in body['notes']],[text])
                return request(tokens[index],'POST','/v1/contexts',dict(isolated=True))[1]['context']['id']
            try:
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                    contexts=list(pool.map(client,range(2)))
                self.assertEqual(request(tokens[1],'GET','/v1/contexts/'+contexts[0])[0],403)
                self.assertEqual(request(tokens[0],'GET','/v1/contexts/'+contexts[1])[0],403)
                self.assertEqual(request('invalid','GET','/v1/me')[0],401)
            finally:
                server.shutdown();thread.join(5);server.server_close()

if __name__=='__main__':unittest.main()
