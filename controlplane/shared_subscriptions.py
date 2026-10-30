"""Subscription/OAuth inference through Hermes' own native clients.

Tokens never leave the root broker; tenants receive only an OpenAI-compatible
response. Each request consumes a separate request quota, not API dollars.
"""
import sys,threading,time,uuid,re
from urllib.parse import urlsplit
from typing import Any
ENGINE='/opt/assimilis/runtime/hermes-release/hermes-agent'
ORIGINS={'openai-codex':{'chatgpt.com'},'nous':{'inference-api.nousresearch.com'},'xai-oauth':{'api.x.ai'},'qwen-oauth':{'portal.qwen.ai'},'minimax-oauth':{'api.minimax.io'}}
BANNED={'openrouter','openai-api','anthropic','gemini','deepseek'}

def value(obj,key,default=None):return obj.get(key,default) if isinstance(obj,dict) else getattr(obj,key,default)

def configure_persistence():
 import os
 if os.environ.get('ASSIMILIS_AUTH_PERSIST_SOCKET'):
  sys.path.insert(0,ENGINE)
  from hermes_cli import auth
  from shared_auth_persistence import install
  install(auth,os.environ['ASSIMILIS_AUTH_PERSIST_SOCKET'])

def native_models():
 sys.path.insert(0,ENGINE)
 configure_persistence()
 from hermes_cli.auth import _load_auth_store
 from hermes_cli.models import provider_model_ids
 from hermes_cli.config import load_config_readonly
 store=_load_auth_store();result={};cfg=load_config_readonly().get('model') or {}
 for provider in ORIGINS:
  rows=(store.get('credential_pool') or {}).get(provider) or []
  if isinstance(rows,dict):rows=rows.get('entries') or []
  present=any(isinstance(r,dict) and r.get('auth_type')=='oauth' and (r.get('access_token') or r.get('refresh_token')) for r in rows)
  state=(store.get('providers') or {}).get(provider) or {}
  if provider=='openai-codex':present=present or bool((state.get('tokens') or {}).get('access_token') or (state.get('tokens') or {}).get('refresh_token'))
  if provider=='nous':present=bool(state.get('agent_key') or (state.get('refresh_token') and state.get('access_token'))) or present
  if not present:continue
  ids=provider_model_ids(provider) or []
  if cfg.get('provider')==provider and cfg.get('default') and cfg['default'] not in ids:ids=[cfg['default']]+list(ids)
  ids=[m for m in ids if isinstance(m,str) and re.fullmatch(r'[A-Za-z0-9_.:/@+\-]{1,180}',m)]
  if ids:result[provider]=list(dict.fromkeys(ids))[:500]
 return result

def native_factory(provider,model):
 sys.path.insert(0,ENGINE)
 # Install only in the explicitly configured broker process, before native clients
 # import the save function. Owner CLI/WebUI runtimes remain untouched.
 configure_persistence()
 from agent.auxiliary_client import resolve_provider_client
 return resolve_provider_client(provider,model=model)

class Subscriptions:
 def __init__(self,factory=native_factory,models=native_models):
  self.factory=factory;self.models=models;self.slot=threading.BoundedSemaphore(1);self._models={};self._at=0;self._lock=threading.Lock()
 def available(self):
  with self._lock:
   if time.monotonic()-self._at>60:self._models=self.models();self._at=time.monotonic()
   return [('oauth/'+p+'/'+m,p,m) for p,ms in self._models.items() if p in ORIGINS and p not in BANNED for m in ms]
 def approved(self,mid):
  for logical,provider,model in self.available():
   if logical==mid:return provider,model
  raise PermissionError('Unapproved OAuth/subscription model')
 @staticmethod
 def check_client(client,provider):
  base=str(getattr(client,'base_url','') or '');parsed=urlsplit(base)
  if parsed.scheme!='https' or parsed.hostname not in ORIGINS[provider] or parsed.username or parsed.query or parsed.fragment:raise PermissionError('Subscription credential endpoint is not approved')
  if parsed.port not in (None,443):raise PermissionError('Subscription endpoint port is not approved')
  if provider=='openai-codex' and parsed.path.rstrip('/')!='/backend-api/codex':raise PermissionError('Unapproved Codex endpoint')
  try:
   import httpx
   node=client
   for _ in range(6):
    if isinstance(node,httpx.Client):node.follow_redirects=False;break
    node=getattr(node,'_client',None)
    if node is None:break
  except Exception:pass
 def completion(self,ledger,uid,body):
  from shared_inference import validate_shared_body
  logical=body.get('model') if isinstance(body,dict) else None
  provider,model=self.approved(logical)
  outgoing:dict[str,Any]=validate_shared_body(body)
  if provider=='openai-codex':
   # The native auxiliary converter takes only the LAST system message and
   # drops developer messages; Chat Completions uses developer for GPT identity.
   # Hermes chat carries durable soul/memory and ephemeral guidance separately;
   # fold both into one instructions envelope without mutating tenant history.
   systems=[m for m in outgoing['messages'] if m.get('role') in ('system','developer')]
   if systems:
    parts=[]
    for msg in systems:
     content=msg.get('content') or ''
     parts.append(content if isinstance(content,str) else '\n'.join(p.get('text','') for p in content))
    outgoing=dict(outgoing,messages=[{'role':'system','content':'\n\n'.join(parts)}]+[m for m in outgoing['messages'] if m.get('role') not in ('system','developer')])
  if not self.slot.acquire(blocking=False):raise PermissionError('Creator subscription is busy; retry after the active call finishes')
  client=None;rid=uuid.uuid4().hex;reserved=False
  try:
   ledger.reserve_subscription(uid,logical,rid);reserved=True
   client,resolved=self.factory(provider,model)
   if client is None or not resolved:raise PermissionError('Creator OAuth login is unavailable; reauthentication may be required')
   self.check_client(client,provider)
   outgoing['model']=resolved;outgoing['timeout']=120;outgoing['stream']=False
   response=client.chat.completions.create(**outgoing)
   choices=[]
   for i,choice in enumerate(value(response,'choices',[]) or []):
    message=value(choice,'message',{});public={'role':value(message,'role','assistant'),'content':value(message,'content')}
    tools=[]
    for tc in value(message,'tool_calls',[]) or []:
     f=value(tc,'function',{});tools.append({'id':value(tc,'id'),'type':value(tc,'type','function'),'function':{'name':value(f,'name'),'arguments':value(f,'arguments')}})
    if tools:public['tool_calls']=tools
    choices.append({'index':value(choice,'index',i),'message':public,'finish_reason':value(choice,'finish_reason','tool_calls' if tools else 'stop')})
   if not choices:raise RuntimeError('Subscription provider returned no completion')
   raw_usage=value(response,'usage');usage={}
   for key in ('prompt_tokens','completion_tokens','total_tokens'):
    n=value(raw_usage,key)
    if type(n) is int and n>=0:usage[key]=n
   ledger.finish_subscription(uid,rid,usage)
   return {'id':value(response,'id') or 'shared-oauth-'+rid,'object':'chat.completion','created':value(response,'created') or int(time.time()),'model':logical,'choices':choices,'usage':usage or None}
  except Exception:
   if reserved:ledger.finish_subscription(uid,rid,failed=True)
   raise
  finally:
   try:
    if client is not None:
     target=getattr(client,'_client',client)
     if callable(getattr(target,'close',None)):target.close()
   finally:self.slot.release()
