"""Exercise the staged webhook nginx locations with a disposable listener and stub backend."""
import http.client
import http.server
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest

ROOT=Path(__file__).resolve().parents[2]


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));return sock.getsockname()[1]


class WebhookNginxTests(unittest.TestCase):
    def test_webhook_reaches_backend_without_cookies_and_never_logs_the_verify_token(self):
        snippet=ROOT/'webui/deployment/wahgwan-webhook-locations.conf'
        self.assertTrue(snippet.is_file(),'Staged webhook nginx configuration is required')
        nginx=shutil.which('nginx')
        if nginx is None:self.fail('Installed nginx required for actual proxy verification')
        seen=[]
        class Backend(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def answer(self):
                length=int(self.headers.get('Content-Length') or 0)
                seen.append(dict(method=self.command,path=self.path,headers=dict(self.headers),body=self.rfile.read(length)))
                self.send_response(200);self.send_header('Content-Length','2');self.end_headers();self.wfile.write(b'ok')
            do_GET=do_POST=answer
        backend=http.server.ThreadingHTTPServer(('127.0.0.1',0),Backend)
        threading.Thread(target=backend.serve_forever,daemon=True).start()
        with tempfile.TemporaryDirectory(prefix='wahgwan-webhook-',dir=os.environ['TMPDIR']) as tmp:
            tmp=Path(tmp);port=free_port()
            # Only the upstream address differs from the staged file under test.
            text=snippet.read_text()
            self.assertEqual(text.count('proxy_pass http://127.0.0.1:8793;'),1)
            (tmp/'snippet.conf').write_text(text.replace('127.0.0.1:8793','127.0.0.1:%d'%backend.server_port))
            config=tmp/'nginx.conf'
            config.write_text(f'''worker_processes 1;
daemon off;
pid {tmp}/nginx.pid;
error_log {tmp}/error.log info;
events {{ worker_connections 32; }}
http {{
 access_log {tmp}/access.log;
 client_body_temp_path {tmp}/body;
 proxy_temp_path {tmp}/proxy;
 fastcgi_temp_path {tmp}/fastcgi;
 uwsgi_temp_path {tmp}/uwsgi;
 scgi_temp_path {tmp}/scgi;
 server {{
  listen 127.0.0.1:{port};
  server_name elevedenbot.tech;
  include {tmp}/snippet.conf;
  location /ordinary {{ return 204; }}
  location / {{ return 404; }}
 }}
}}
''')
            checked=subprocess.run([nginx,'-t','-p',str(tmp),'-c',str(config)],capture_output=True,timeout=10)
            self.assertEqual(checked.returncode,0,checked.stderr.decode())
            process=subprocess.Popen([nginx,'-p',str(tmp),'-c',str(config)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def request(path,method='GET',host='elevedenbot.tech',body=None,headers=None):
                connection=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
                try:
                    connection.request(method,path,body=body,headers={'Host':host,**(headers or {})})
                    response=connection.getresponse();response.read();return response.status
                finally:connection.close()
            hook='/assimilis-api/v1/wahgwan/webhooks/whatsapp/acct-1'
            try:
                for attempt in range(40):
                    try:
                        request('/ordinary');break
                    except OSError:time.sleep(.05)
                self.assertEqual(request(hook+'?hub.mode=subscribe&hub.verify_token=SYNTHETIC_VERIFY_TOKEN&hub.challenge=123',
                                         headers={'Cookie':'__Host-assimilis_account=SYNTHETIC_SESSION'}),200)
                self.assertEqual(seen[-1]['path'],'/v1/wahgwan/webhooks/whatsapp/acct-1?hub.mode=subscribe&hub.verify_token=SYNTHETIC_VERIFY_TOKEN&hub.challenge=123')
                self.assertNotIn('Cookie',seen[-1]['headers'])
                self.assertEqual(request(hook,'POST',body=b'{"entry":[]}',headers={'X-Hub-Signature-256':'sha256=abc',
                    'Content-Type':'application/json','Authorization':'Bearer SYNTHETIC'}),200)
                self.assertEqual((seen[-1]['method'],seen[-1]['body']),('POST',b'{"entry":[]}'))
                self.assertEqual(seen[-1]['headers'].get('X-Hub-Signature-256'),'sha256=abc')
                self.assertNotIn('Authorization',seen[-1]['headers'])
                count=len(seen)
                self.assertEqual(request(hook,'PUT',body=b'{}'),403)
                self.assertEqual(request(hook,'DELETE'),403)
                self.assertEqual(request(hook,host='attacker.invalid'),404)
                self.assertEqual(request(hook+'/extra'),404)
                # nginx normalizes dot segments first; traversal can never leave the webhook prefix.
                self.assertEqual(request('/assimilis-api/v1/wahgwan/webhooks/whatsapp/..%2F..%2Flogin','POST',body=b'{}'),404)
                self.assertEqual(request('/assimilis-api/v1/wahgwan/webhooks/whatsapp/a%2F..%2Fme'),200)
                self.assertEqual(seen.pop()['path'],'/v1/wahgwan/webhooks/whatsapp/me')
                self.assertEqual(request(hook,'POST',body=b'x'*(1024*1024+1)),413)
                self.assertEqual(len(seen),count,'rejected requests never reach the backend')
            finally:
                process.terminate()
                try:process.wait(5)
                except subprocess.TimeoutExpired:process.kill();process.wait(3)
                backend.shutdown();backend.server_close()
            logs=(tmp/'access.log').read_text()+(tmp/'error.log').read_text()
            self.assertNotIn('SYNTHETIC_VERIFY_TOKEN',logs)


if __name__=='__main__':unittest.main()
