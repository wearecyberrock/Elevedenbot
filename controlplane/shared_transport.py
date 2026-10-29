"""Worker-local httpx routing for the non-secret creator-shared provider."""
import os
HOST='assimilis-shared.invalid'
_installed=False

def install(socket_path=None):
 global _installed
 if _installed:return
 import httpx
 socket_path=socket_path or os.environ.get('ASSIMILIS_SHARED_MODELS_SOCKET','/ipc/m.sock')
 class Routes(httpx.BaseTransport):
  def __init__(self,normal):self.normal=normal;self.shared=httpx.HTTPTransport(uds=socket_path)
  def handle_request(self,request):
   if request.url.host==HOST:
    try:return self.shared.handle_request(request)
    except Exception as error:
     import sys
     print('shared UDS request failed: '+type(error).__name__+': '+str(error),file=sys.stderr,flush=True)
     raise
   return self.normal.handle_request(request)
  def close(self):self.shared.close();self.normal.close()
 class AsyncRoutes(httpx.AsyncBaseTransport):
  def __init__(self,normal):self.normal=normal;self.shared=httpx.AsyncHTTPTransport(uds=socket_path)
  async def handle_async_request(self,request):return await (self.shared if request.url.host==HOST else self.normal).handle_async_request(request)
  async def aclose(self):await self.shared.aclose();await self.normal.aclose()
 original=httpx.Client.__init__;async_original=httpx.AsyncClient.__init__
 def init(self,*args,**kwargs):
  mounts=dict(kwargs.get('mounts') or {});mounts['all://'+HOST]=httpx.HTTPTransport(uds=socket_path);kwargs['mounts']=mounts
  kwargs['transport']=Routes(kwargs.get('transport') or httpx.HTTPTransport());original(self,*args,**kwargs)
 def async_init(self,*args,**kwargs):
  mounts=dict(kwargs.get('mounts') or {});mounts['all://'+HOST]=httpx.AsyncHTTPTransport(uds=socket_path);kwargs['mounts']=mounts
  kwargs['transport']=AsyncRoutes(kwargs.get('transport') or httpx.AsyncHTTPTransport());async_original(self,*args,**kwargs)
 httpx.Client.__init__=init;httpx.AsyncClient.__init__=async_init
 # Native custom-provider catalogs use urllib rather than httpx. Route only
 # this exact synthetic host through UDS; leave all other URLs unchanged.
 import urllib.request,http.client,socket
 from urllib.parse import urlsplit
 original_urlopen=urllib.request.urlopen
 class UnixConnection(http.client.HTTPConnection):
  def connect(self):
   self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
   self.sock.settimeout(self.timeout if self.timeout is not socket._GLOBAL_DEFAULT_TIMEOUT else socket.getdefaulttimeout())
   self.sock.connect(socket_path)
 class UnixHandler(urllib.request.HTTPHandler):
  def http_open(self,request):return self.do_open(UnixConnection,request)
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),UnixHandler())
 def urlopen(url,*args,**kwargs):
  target=url.full_url if isinstance(url,urllib.request.Request) else str(url)
  if urlsplit(target).hostname==HOST:return opener.open(url,*args,**kwargs)
  return original_urlopen(url,*args,**kwargs)
 urllib.request.urlopen=urlopen;_installed=True

def register_provider():
 """Use the supported Hermes CLI to merge one non-secret custom-provider entry."""
 import sys,subprocess,json
 from hermes_cli.config import load_config
 config=load_config();providers=config.get('custom_providers') or []
 if not isinstance(providers,list):raise RuntimeError('Unexpected custom provider configuration')
 entry={'name':'creator-shared','base_url':'http://'+HOST+'/v1','api_key':'peer-authorized-not-a-provider-key'}
 # Preserve all BYOK/custom routes and all model defaults.
 if any(isinstance(x,dict) and x.get('name')=='creator-shared' and x.get('base_url')==entry['base_url'] for x in providers):return
 providers=[x for x in providers if not isinstance(x,dict) or x.get('name')!='creator-shared']+[entry]
 script="import sys;sys.path.insert(0,"+repr(os.environ['HERMES_WEBUI_AGENT_DIR'])+");from hermes_cli.main import main;sys.argv=['hermes','config','set','custom_providers',sys.argv[1]];main()"
 result=subprocess.run([sys.executable,'-I','-B','-c',script,json.dumps(providers)],capture_output=True,text=True,timeout=30)
 if result.returncode:raise RuntimeError('Shared provider registration failed')
