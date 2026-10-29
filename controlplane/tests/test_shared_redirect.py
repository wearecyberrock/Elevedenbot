import sys,unittest,threading,urllib.request,urllib.error
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from shared_inference import NoCredentialRedirect
class RedirectBoundary(unittest.TestCase):
 def test_credential_redirect_is_denied_without_second_request(self):
  seen=[]
  class H(BaseHTTPRequestHandler):
   def log_message(self,*args):pass
   def do_GET(self):
    seen.append(self.path)
    if self.path=='/first':self.send_response(302);self.send_header('Location','/leak');self.end_headers()
    else:self.send_response(200);self.end_headers()
  s=ThreadingHTTPServer(('127.0.0.1',0),H);t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
  try:
   opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoCredentialRedirect())
   request=urllib.request.Request('http://127.0.0.1:'+str(s.server_port)+'/first',headers={'Authorization':'Bearer fixture-not-real'})
   with self.assertRaises(urllib.error.HTTPError) as error:opener.open(request,timeout=3)
   self.assertEqual(error.exception.code,302);error.exception.close();self.assertEqual(seen,['/first'])
  finally:s.shutdown();s.server_close();t.join()
if __name__=='__main__':unittest.main()
