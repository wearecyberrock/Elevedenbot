from contextlib import closing
import sys,json,unittest,tempfile,sqlite3,threading,http.client,socket,os
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from shared_inference import Engine
from shared_ledger import Ledger
from shared_models_service import Handler,WorkerServer
MODEL={'id':'fixture/model','context_length':10000,'pricing':{'prompt':'0.000001','completion':'0.000002'},'architecture':{'output_modalities':['text']}}
class ProxyTests(unittest.TestCase):
 def test_request_bounds_and_price_ceiling(self):
  e=Engine(None,lambda:'fixture',lambda:{MODEL['id']:MODEL});mid,bound,cost=e.prepare(dict(model=MODEL['id'],messages=[{'role':'user','content':'hi'}],max_tokens=20))
  self.assertEqual(cost,10040);self.assertFalse(bound['stream']);self.assertEqual(bound['provider']['max_price']['prompt'],'1.000000')
  for more in ({'plugins':[{'id':'web'}]},{'max_tokens':0},{'messages':[{'role':'user','content':[{'type':'image_url'}]}]}):
   with self.assertRaises(ValueError):e.prepare(dict(model=MODEL['id'],messages=[{'role':'user','content':'hi'}],**{k:v for k,v in more.items() if k!='messages'}) if 'messages' not in more else dict(model=MODEL['id'],**more))
 def test_secret_only_goes_to_fixed_upstream(self):
  class L:
   def reserve(self,*args):pass
   def settle(self,*args):pass
  e=Engine(L(),lambda:'fixture-owner-key-not-real',lambda:{MODEL['id']:MODEL})
  class R:
   def __enter__(self):return self
   def __exit__(self,*args):pass
   def read(self,*args):return json.dumps({'id':'fixture-response','choices':[{'message':{'role':'assistant','content':'fixture answer'},'finish_reason':'stop'}],'usage':{'cost':0.00001}}).encode()
  with patch('shared_inference.urllib.request.build_opener') as builder:
   call=builder.return_value.open;call.return_value=R()
   result=e.completion('a',dict(model=MODEL['id'],messages=[{'role':'user','content':'hi'}]))
   req=call.call_args.args[0];self.assertEqual(req.full_url,'https://openrouter.ai/api/v1/chat/completions');self.assertNotIn('fixture-owner-key-not-real',json.dumps(result))
 def test_worker_transport_uses_unix_socket(self):
  import httpx
  from shared_transport import install
  with tempfile.TemporaryDirectory() as td:
   db=Path(td)/'a.db'
   with closing(sqlite3.connect(db)) as d, d:
    d.executescript("CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER);CREATE TABLE creator_binding(singleton INTEGER,user_id TEXT);INSERT INTO users VALUES('owner','developer',1),('a','client',1);INSERT INTO creator_binding VALUES(1,'owner');")
   ledger=Ledger(Path(td)/'l.db',db);ledger.configure('owner','Fixture-password-123',[MODEL['id']]);ledger.unlock('a','Fixture-password-123')
   path=str(Path(td)/'proxy.sock');server=WorkerServer(path,Handler);server.ledger=ledger;server.engine=Engine(ledger,lambda:'unused',lambda:{MODEL['id']:MODEL});server.principal='a';server.worker_uid=os.getuid()
   thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
   try:
    install(path)
    with httpx.Client() as c:
     response=c.get('http://assimilis-shared.invalid/v1/models');self.assertEqual(response.status_code,200);self.assertEqual(response.json()['data'][0]['id'],MODEL['id'])
     ledger.revoke('owner','a');self.assertEqual(c.get('http://assimilis-shared.invalid/v1/models').status_code,403)
   finally:server.shutdown();server.server_close();thread.join()
if __name__=='__main__':unittest.main()
