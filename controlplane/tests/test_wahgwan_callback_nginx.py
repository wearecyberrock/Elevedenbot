"""Exercise scoped OAuth landing log policy with a disposable nginx listener."""
import http.client
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import unittest

ROOT=Path(__file__).resolve().parents[2]


class CallbackNginxTests(unittest.TestCase):
    def test_callback_queries_are_not_logged_but_normal_requests_still_are(self):
        snippet=ROOT/'server/deployment/wahgwan-oauth-locations.conf'
        self.assertTrue(snippet.is_file(),'Scoped callback nginx configuration is required')
        nginx=shutil.which('nginx')
        if nginx is None:self.fail('Installed nginx required for actual log-policy verification')
        with tempfile.TemporaryDirectory(prefix='wahgwan-nginx-',dir=os.environ.get('TMPDIR')) as tmp:
            tmp=Path(tmp)
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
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
  include {snippet};
  location /ordinary {{ return 204; }}
 }}
}}
''')
            checked=subprocess.run([nginx,'-t','-p',str(tmp),'-c',str(config)],capture_output=True,timeout=10)
            self.assertEqual(checked.returncode,0,checked.stderr.decode())
            process=subprocess.Popen([nginx,'-p',str(tmp),'-c',str(config)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            def request(path,method='GET',host='elevedenbot.tech'):
                connection=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
                try:
                    connection.request(method,path,headers={'Host':host})
                    response=connection.getresponse();data=response.read()
                    return response.status,dict(response.getheaders()),data
                finally:connection.close()
            try:
                for attempt in range(40):
                    try:
                        request('/ordinary?startup=1');break
                    except OSError:time.sleep(.05)
                result=request('/wahgwan-oauth-callback?code=SYNTHETIC_PRIVATE_QUERY&state=SYNTHETIC_PRIVATE_QUERY')
                self.assertEqual(result[0],200)
                self.assertEqual(result[1].get('Cache-Control'),'no-store')
                self.assertEqual(result[1].get('Referrer-Policy'),'no-referrer')
                self.assertIn(b'callback-status',result[2])
                self.assertEqual(request('/wahgwan-oauth-callback?code=SYNTHETIC_PRIVATE_QUERY','POST')[0],403)
                self.assertEqual(request('/wahgwan-oauth-callback?code=SYNTHETIC_PRIVATE_QUERY',host='attacker.invalid')[0],404)
                self.assertEqual(request('/wahgwan-oauth-callback.js')[0],200)
                self.assertEqual(request('/ordinary?NORMAL_LOG_SENTINEL=1')[0],204)
            finally:
                process.terminate()
                try:process.wait(5)
                except subprocess.TimeoutExpired:process.kill();process.wait(3)
            access=(tmp/'access.log').read_text()
            error=(tmp/'error.log').read_text()
            self.assertIn('NORMAL_LOG_SENTINEL',access)
            self.assertNotIn('SYNTHETIC_PRIVATE_QUERY',access+error)
            self.assertNotIn('GET /wahgwan-oauth-callback?',access)


if __name__=='__main__':unittest.main()
