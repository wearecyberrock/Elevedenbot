"""Exercise installed native handlers on an isolated workspace, not live authentication."""
import io,json,os,sys,tempfile,types,unittest
from pathlib import Path
from urllib.parse import urlparse
os.environ['HERMES_HOME']='/opt/assimilis/components/carmic/tests/handler-state'
sys.path.insert(0,'/opt/assimilis/webui')
from api import routes
from unittest.mock import patch
class Handler:
 command='GET';headers={}
 def __init__(self):self.status=None;self.wfile=io.BytesIO()
 def send_response(self,n):self.status=n
 def send_header(self,*args):pass
 def end_headers(self):pass
class Native(unittest.TestCase):
 def test_real_create_save_read_and_boundary(self):
  with tempfile.TemporaryDirectory(prefix='carmic-native-') as d:
   s=types.SimpleNamespace(workspace=d,profile='default')
   def selected(sid):
    if sid!='carmic-native':raise KeyError(sid)
    return s
   with patch.object(routes,'get_session_for_file_ops',selected):
    p='carmic-projects/proof/scene.yaml';b={'session_id':'carmic-native','path':p,'content':'{"carmic":1}'}
    h=Handler();routes._handle_file_create(h,b);self.assertEqual(h.status,200,h.wfile.getvalue());self.assertEqual((Path(d)/p).read_text(),b['content'])
    b['content']='{"carmic":1,"duration":2}';h=Handler();routes._handle_file_save(h,b);self.assertEqual(h.status,200,h.wfile.getvalue())
    h=Handler();routes._handle_file_read(h,urlparse('/api/file?session_id=carmic-native&path='+p));self.assertEqual(h.status,200,h.wfile.getvalue());self.assertEqual(json.loads(h.wfile.getvalue())['content'],b['content'])
    for bad in ['../outside.yaml','/etc/passwd']:
     h=Handler();routes._handle_file_create(h,{**b,'path':bad});self.assertNotEqual(h.status,200)
    (Path(d)/'carmic-projects/link').symlink_to('/etc',target_is_directory=True)
    h=Handler();routes._handle_file_create(h,{**b,'path':'carmic-projects/link/carmic-no-write'});self.assertNotEqual(h.status,200)
    h=Handler();routes._handle_file_read(h,urlparse('/api/file?session_id=wrong&path='+p));self.assertEqual(h.status,404)
if __name__=='__main__':unittest.main()
