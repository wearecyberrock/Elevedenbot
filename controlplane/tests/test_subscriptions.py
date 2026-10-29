import sys,tempfile,sqlite3,unittest,concurrent.futures
from pathlib import Path
from types import SimpleNamespace as N
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from shared_ledger import Ledger
from shared_subscriptions import Subscriptions
class SubscriptionTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();a=Path(self.tmp.name)/'accounts.db';d=sqlite3.connect(a);d.executescript("CREATE TABLE users(id TEXT,role TEXT,enabled INTEGER);CREATE TABLE creator_binding(singleton INTEGER,user_id TEXT);INSERT INTO users VALUES('owner','developer',1),('a','client',1),('b','staff',1);INSERT INTO creator_binding VALUES(1,'owner');");d.commit();d.close();self.ledger=Ledger(Path(self.tmp.name)/'l.db',a)
  self.mid='oauth/openai-codex/fixture-model';self.ledger.configure('owner','Fixture-password-123',[self.mid],subscription_daily_limit=2);self.ledger.unlock('a','Fixture-password-123')
 def tearDown(self):self.tmp.cleanup()
 def test_same_password_grant_separate_request_budget_and_no_usd_charge(self):
  self.ledger.reserve_subscription('a',self.mid,'one');self.ledger.reserve_subscription('a',self.mid,'two')
  with self.assertRaises(PermissionError):self.ledger.reserve_subscription('a',self.mid,'three')
  s=self.ledger.status('a');self.assertEqual(s['subscription_requests_used'],2);self.assertEqual(s['used_micros'],0)
  with self.assertRaises(PermissionError):self.ledger.reserve_subscription('b',self.mid,'other')
 def test_native_adapter_forwards_actual_content_not_credentials(self):
  calls=[]
  class Client:
   base_url='https://chatgpt.com/backend-api/codex'
   def __init__(self):self.chat=N(completions=N(create=self.create))
   def create(self,**kwargs):calls.append(kwargs);return N(choices=[N(index=0,message=N(role='assistant',content='fixture provider reply',tool_calls=None),finish_reason='stop')],usage=N(prompt_tokens=10,completion_tokens=3,total_tokens=13))
   def close(self):pass
  adapter=Subscriptions(factory=lambda p,m:(Client(),m),models=lambda:{'openai-codex':['fixture-model']})
  r=adapter.completion(self.ledger,'a',{'model':self.mid,'messages':[{'role':'user','content':'fixture prompt'}]})
  self.assertEqual(r['choices'][0]['message']['content'],'fixture provider reply');self.assertEqual(calls[0]['model'],'fixture-model');self.assertNotIn('api_key',calls[0]);self.assertEqual(self.ledger.status('a')['subscription_requests_used'],1)
 def test_unapproved_upstream_is_rejected(self):
  adapter=Subscriptions(factory=lambda p,m:(N(base_url='https://evil.invalid/v1'),m),models=lambda:{'openai-codex':['fixture-model']})
  with self.assertRaises(PermissionError):adapter.completion(self.ledger,'a',{'model':self.mid,'messages':[{'role':'user','content':'test'}]})
 def test_atomic_subscription_limit(self):
  def reserve(i):
   try:self.ledger.reserve_subscription('a',self.mid,str(i));return True
   except PermissionError:return False
  with concurrent.futures.ThreadPoolExecutor(5) as pool:self.assertEqual(sum(pool.map(reserve,range(8))),2)
if __name__=='__main__':unittest.main()
