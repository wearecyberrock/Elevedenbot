"""Run the actual Subfinder binary against controlled CRT HTTP data in an offline namespace."""
import http.server,json,os,pathlib,ssl,subprocess,tempfile,threading,unittest
BINARY='/opt/assimilis/components/chappa-tools/current/subfinder'
class SubfinderHoldout(unittest.TestCase):
    def test_real_subfinder_parses_controlled_certificate_data(self):
        with tempfile.TemporaryDirectory(prefix='subfinder-holdout-') as folder:
            root=pathlib.Path(folder);cert=root/'cert.pem';key=root/'key.pem'
            subprocess.run(['/usr/bin/openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=crt.sh','-addext','subjectAltName=DNS:crt.sh'],check=True,capture_output=True)
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key);requests=[]
            class Proxy(http.server.BaseHTTPRequestHandler):
                def log_message(self,*args):pass
                def do_CONNECT(self):
                    if self.path!='crt.sh:443':self.send_error(403);return
                    self.send_response(200);self.end_headers()
                    try:
                        with context.wrap_socket(self.connection,server_side=True) as s:
                            data=b''
                            while b'\r\n\r\n'not in data:data+=s.recv(8192)
                            requests.append(data.decode().splitlines()[0])
                            payload=json.dumps([{'id':1,'name_value':'alpha.fixture.example\nbeta.fixture.example'}]).encode()
                            s.sendall(b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: '+str(len(payload)).encode()+b'\r\n\r\n'+payload)
                    except (ssl.SSLError,ConnectionError):pass
            server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Proxy);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                env={'PATH':'/usr/bin:/bin','HOME':folder,'XDG_CONFIG_HOME':folder,'SSL_CERT_FILE':str(cert)}
                args=[BINARY,'-d','fixture.example','-s','crtsh','-json','-cs','-duc','-nc','-timeout','2','-max-time','1','-proxy','http://127.0.0.1:'+str(server.server_port)]
                result=subprocess.run(args,env=env,capture_output=True,text=True,timeout=15)
                self.assertEqual(result.returncode,0,result.stderr)
                rows=[json.loads(s)for s in result.stdout.splitlines()if s.strip()]
                self.assertEqual({r['host']for r in rows},{'alpha.fixture.example','beta.fixture.example'},result.stderr)
                self.assertTrue(requests);self.assertTrue(all('fixture.example'in r for r in requests))
                print('Real Subfinder holdout:',json.dumps({'hosts':sorted(r['host']for r in rows),'fixture_requests':len(requests),'external_network':'disabled by systemd PrivateNetwork'}))
            finally:server.shutdown();server.server_close();thread.join()
if __name__=='__main__':unittest.main()
