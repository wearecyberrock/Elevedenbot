"""OpenRouter-only shared inference; owner secrets never enter a worker."""
import json,uuid,urllib.request,urllib.error,threading,time
from decimal import Decimal,ROUND_CEILING
MICRO=Decimal(1_000_000)
def validate_shared_body(body):
 """Single safe text/tool envelope shared by both transports."""
 return Engine.shared_body(body)

class NoCredentialRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):
  # Never forward the creator Authorization header to another destination.
  return None
class Engine:
 def __init__(self,ledger,key_loader,catalog_loader=None):
  self.ledger=ledger;self.key_loader=key_loader;self.catalog_loader=catalog_loader or self.load_catalog;self._catalog={};self._at=0;self._lock=threading.Lock()
 @staticmethod
 def load_catalog():
  with urllib.request.urlopen('https://openrouter.ai/api/v1/models',timeout=20) as r:return {x['id']:x for x in json.load(r)['data']}
 def catalog(self):
  with self._lock:
   if time.monotonic()-self._at>300:
    self._catalog=self.catalog_loader();self._at=time.monotonic()
   return self._catalog
 def available(self):
  result=[]
  for mid,m in self.catalog().items():
   try:self.price(m)
   except (ValueError,KeyError,ArithmeticError):continue
   result.append(mid)
  return sorted(result)
 @staticmethod
 def price(m):
  p=m['pricing'];prompt=Decimal(p['prompt']);completion=Decimal(p['completion']);context=m['context_length']
  if not prompt.is_finite() or not completion.is_finite() or prompt<0 or completion<0 or type(context) is not int or not 1<=context<=10_000_000:raise ValueError('Unsupported model pricing')
  # Ancillary billed features have no usable request-local hard bound here.
  for key in ('request','image','web_search','internal_reasoning'):
   if Decimal(str(p.get(key) or '0'))!=0:raise ValueError('Ancillary-priced models are unavailable for sharing')
  if 'text' not in m.get('architecture',{}).get('output_modalities',['text']):raise ValueError('Text models required')
  return prompt,completion,context
 @staticmethod
 def shared_body(body):
  if not isinstance(body,dict):raise ValueError('JSON object required')
  allowed={'model','messages','tools','tool_choice','temperature','top_p','max_tokens','max_completion_tokens','stream','stream_options','parallel_tool_calls','stop','seed','frequency_penalty','presence_penalty','response_format','reasoning','reasoning_effort','user'}
  if set(body)-allowed:raise ValueError('Unsupported shared request fields')
  messages=body.get('messages')
  if not isinstance(messages,list) or not 1<=len(messages)<=1000:raise ValueError('Messages required')
  for msg in messages:
   if not isinstance(msg,dict):raise ValueError('Invalid message')
   content=msg.get('content')
   if isinstance(content,list) and any(not isinstance(x,dict) or x.get('type')!='text' for x in content):raise ValueError('Shared models currently support text only')
   if content is not None and not isinstance(content,(str,list)):raise ValueError('Text content required')
  tools=body.get('tools',[])
  if not isinstance(tools,list) or any(not isinstance(x,dict) or x.get('type')!='function' for x in tools):raise ValueError('Only local function tools supported')
  n=body.get('max_completion_tokens',body.get('max_tokens',4096))
  if type(n) is not int or n<1:raise ValueError('Positive output token limit required')
  n=min(n,4096)
  def cache_directive(value):
   if isinstance(value,dict):return 'cache_control' in value or any(cache_directive(v) for v in value.values())
   if isinstance(value,list):return any(cache_directive(v) for v in value)
   return False
  if cache_directive(messages):raise ValueError('Explicit cache-write directives are not supported for shared access')
  reasoning=body.get('reasoning')
  if isinstance(reasoning,dict) and 'max_tokens' in reasoning:
   if type(reasoning['max_tokens']) is not int or reasoning['max_tokens']<1:raise ValueError('Invalid reasoning token limit')
   body=dict(body,reasoning=dict(reasoning,max_tokens=min(reasoning['max_tokens'],n)))
  outgoing=dict(body);outgoing.pop('max_completion_tokens',None);outgoing.pop('stream_options',None);outgoing.pop('user',None)
  outgoing.update(max_tokens=n,stream=False)
  return outgoing
 def prepare(self,body):
  if not isinstance(body,dict):raise ValueError('JSON object required')
  mid=body.get('model');m=self.catalog().get(mid)
  if not m:raise ValueError('Unknown model')
  prompt,completion,context=self.price(m)
  allowed={'model','messages','tools','tool_choice','temperature','top_p','max_tokens','max_completion_tokens','stream','stream_options','parallel_tool_calls','stop','seed','frequency_penalty','presence_penalty','response_format','reasoning','reasoning_effort','user'}
  if set(body)-allowed:raise ValueError('Unsupported shared request fields')
  messages=body.get('messages')
  if not isinstance(messages,list) or not 1<=len(messages)<=1000:raise ValueError('Messages required')
  for msg in messages:
   if not isinstance(msg,dict):raise ValueError('Invalid message')
   content=msg.get('content')
   if isinstance(content,list) and any(not isinstance(x,dict) or x.get('type')!='text' for x in content):raise ValueError('Shared models currently support text only')
   if content is not None and not isinstance(content,(str,list)):raise ValueError('Text content required')
  tools=body.get('tools',[])
  if not isinstance(tools,list) or any(not isinstance(x,dict) or x.get('type')!='function' for x in tools):raise ValueError('Only local function tools supported')
  n=body.get('max_completion_tokens',body.get('max_tokens',4096))
  if type(n) is not int or n<1:raise ValueError('Positive output token limit required')
  n=min(n,4096)
  # Reserve the model's ENTIRE context at provider-enforced price ceilings.
  # Unknown/abandoned costs remain charged at this upper bound.
  upper=max(1,int(((prompt*context+completion*n)*MICRO).to_integral_value(rounding=ROUND_CEILING)))
  def cache_directive(value):
   if isinstance(value,dict):return 'cache_control' in value or any(cache_directive(v) for v in value.values())
   if isinstance(value,list):return any(cache_directive(v) for v in value)
   return False
  if cache_directive(messages):raise ValueError('Explicit cache-write directives are not supported for shared access')
  reasoning=body.get('reasoning')
  if isinstance(reasoning,dict) and 'max_tokens' in reasoning:
   if type(reasoning['max_tokens']) is not int or reasoning['max_tokens']<1:raise ValueError('Invalid reasoning token limit')
   body=dict(body,reasoning=dict(reasoning,max_tokens=min(reasoning['max_tokens'],n)))
  outgoing=dict(body);outgoing.pop('max_completion_tokens',None);outgoing.pop('stream_options',None);outgoing.pop('user',None)
  outgoing.update(max_tokens=n,stream=False,provider={'max_price':{'prompt':str(prompt*MICRO),'completion':str(completion*MICRO)}})
  return mid,outgoing,upper
 def completion(self,uid,body):
  mid,outgoing,upper=self.prepare(body);rid=uuid.uuid4().hex;self.ledger.reserve(uid,mid,rid,upper)
  # Reserve before key loading/network; unknown failures intentionally retain upper charge.
  key=self.key_loader()
  if not key:raise PermissionError('Creator OpenRouter API is not configured')
  req=urllib.request.Request('https://openrouter.ai/api/v1/chat/completions',data=json.dumps(outgoing).encode(),headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'},method='POST')
  try:
   opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoCredentialRedirect())
   with opener.open(req,timeout=180) as r:
    raw=r.read(8_000_001)
    if len(raw)>8_000_000:raise ValueError('Provider response too large')
    response=json.loads(raw)
  except urllib.error.HTTPError as error:
   code=error.code;error.close()
   raise RuntimeError('Creator model provider returned HTTP '+str(code)) from None
  if response.get('error'):raise RuntimeError('Creator model provider rejected the request')
  cost=response.get('usage',{}).get('cost')
  if cost is not None:
   amount=Decimal(str(cost))
   if amount.is_finite() and amount>=0:self.ledger.settle(uid,rid,int((amount*MICRO).to_integral_value(rounding=ROUND_CEILING)))
  return response
