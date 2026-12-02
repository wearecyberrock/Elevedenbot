"""Restricted public account service. It cannot launch Hermes or proxy owner tools."""
import ipaddress
import os
import json
from pathlib import Path
import sys
from api import Application
from storage import Store

# Assimilis V2: the same service runs on the VPS (defaults below) and on a desktop (set by start.sh / the desktop app).
STATE=os.environ.get('ASSIMILIS_ACCOUNTS_STATE','/var/lib/assimilis-controlplane')
ORIGIN=os.environ.get('ASSIMILIS_ORIGIN','https://elevedenbot.tech')
COOKIE='__Host-assimilis_account'
CREATOR_COOKIE='__Host-assimilis_creator'

# The linked-phone engine's sockets: /run/assimilis-wahgwan-link on the VPS; a private folder in the Assimilis data folder
# on a desktop (ASSIMILIS_LINK_RUN, set by start.sh and the desktop app).
LINK_RUN=os.environ.get('ASSIMILIS_LINK_RUN','/run/assimilis-wahgwan-link')
LINK_SOCKET=LINK_RUN+'/accounts.sock'
OWNER_SOCKET=LINK_RUN+'/owner.sock'
AGENTS_SOCKET=LINK_RUN+'/agents.sock'
MEMORY_SOCKET=LINK_RUN+'/memory.sock'

class AccountDeployment:
 def __init__(self,store,hub=None,link=None,hes=None,business=None):self.application=Application(store,origin=ORIGIN,cookie_name=COOKIE,creator_cookie_name=CREATOR_COOKIE,hub=hub,link=link,hes=hes,business=business)
 def __call__(self,env,start_response):
  path=env.get('PATH_INFO','');method=env.get('REQUEST_METHOD','')
  if path=='/__health' and method=='GET':
   return Application.reply(start_response,200,{'ready':True,'customer_runtime':False},[('Content-Type','application/json'),('Cache-Control','no-store')])
  # Release only enrollment and account controls, never the staged runtime APIs.
  # Every scoped hub route the workspace uses; provider webhooks stay off (no ingress here).
  hub_path=self.application.hub is not None and ((path.startswith('/v1/wahgwan/') and not path.startswith('/v1/wahgwan/webhooks/'))
                                                  or path.startswith('/v1/assimilis/'))
  # Clients save their own AI key; it is encrypted at rest and never returned.
  key_path=path=='/v1/credentials' or (path.startswith('/v1/credentials/') and method in ('POST','DELETE'))
  # HES life stats: only when the operator switched it on (ASSIMILIS_HES=1).
  hes_path=self.application.hes is not None and path.startswith('/v1/hes/')
  # Businesses (shared records, people, directory): on unless ASSIMILIS_BUSINESS=0.
  hes_path=hes_path or (self.application.business is not None and path.startswith('/v1/business/'))
  if path not in {'/v1/login','/v1/register','/v1/logout','/v1/me','/v1/invites','/v1/recover','/v1/password/change','/v1/password/forgot','/v1/password/reset','/v1/email'} and not (method=='DELETE' and path.startswith('/v1/invites/')) and not hub_path and not key_path and not hes_path and not (path=='/v1/users' or (method=='POST' and path.startswith('/v1/users/') and (path.endswith('/role') or path.endswith('/enabled')))):
   return Application.reply(start_response,404,{'error':'not_found'},[('Content-Type','application/json'),('Cache-Control','no-store')])
  forwarded=env.get('HTTP_X_REAL_IP')
  if env.get('REMOTE_ADDR')=='127.0.0.1' and forwarded:
   try:
    env=dict(env,REMOTE_ADDR=str(ipaddress.ip_address(forwarded)))
   except ValueError:
    return Application.reply(start_response,400,{'error':'invalid_request'},[('Content-Type','application/json')])
  if path=='/v1/logout' and method=='POST':
   response=[]
   def capture(status,headers):response.append((status,headers))
   payload=b''.join(self.application(env,capture));status,headers=response[0]
   if status.startswith('200 '):
    headers=[(k,v) for k,v in headers if k.lower()!='content-length']
    headers.append(('Set-Cookie','assimilis_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'))
    payload=json.dumps({'authenticated':False,'trusted_logout_url':'/assimilis-login'}).encode()
    headers.append(('Content-Length',str(len(payload))))
   start_response(status,headers);return [payload]
  return self.application(env,start_response)

def build_application(store=None,hub=None,*,enable_wahgwan=False,enable_link=False,enable_hes=False):
 if store is None:
  # Refuse accidental new identity creation at deployment startup.
  if not (Path(STATE)/'accounts.sqlite').is_file():raise RuntimeError('Migrated account store missing')
  store=Store(STATE,'SHAKIRCREATOR')
  with store.db() as db:
   row=db.execute('SELECT password_hash FROM users WHERE id=?',(store.creator_id,)).fetchone()
  if not row or not row['password_hash']:raise RuntimeError('Creator password setup required')
 if enable_wahgwan:
  if hub is not None:raise ValueError('Choose one hub configuration')
  sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'organelle/channels/wahgwan'))
  from hub import HubStore
  # Presence only: provider keys stay in the canonical encrypted store.
  hub=HubStore(store.root/'wahgwan',store.user,
               has_credential=lambda uid,provider:any(c['provider']==provider for c in store.credentials({'id':uid})))
 hes=None
 if enable_hes:
  sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'organelle'))
  from hes import HesStore
  hes=HesStore(store.root/'hes',store.user)
 link=None
 if enable_link:
  if hub is None:raise ValueError('Linked phones need the Wha Gwan hub')
  from wahgwan_link import LinkService
  # Numeric uid from the unit: a name lookup would connect() to systemd-userdb,
  # which this service's syscall filter forbids.
  uid=os.environ.get('ASSIMILIS_WAHGWAN_LINK_UID','')
  # VPS: the link is its own unprivileged user, never root. A desktop (ASSIMILIS_DESKTOP=1) runs everything as the one
  # person signed in to the computer, whoever that is; its sockets sit in a private 0700 folder.
  desktop=os.environ.get('ASSIMILIS_DESKTOP')=='1'
  if not uid.isdigit() or (int(uid)==0 and not desktop):raise RuntimeError('ASSIMILIS_WAHGWAN_LINK_UID must be the link user uid')
  # The owner agent bridge runs as root (its agents' logins live there).
  # AssimilisParallel (root) runs each workspace's own agent; it connects on AGENTS_SOCKET.
  # The owner's own Hermes (main chat) reads and proposes the creator's memory on MEMORY_SOCKET.
  link=LinkService(store,hub,socket_path=LINK_SOCKET,link_uid=int(uid),owner_socket_path=OWNER_SOCKET,owner_uid=int(os.environ.get('ASSIMILIS_OWNER_UID','0')),
                   agents_socket_path=AGENTS_SOCKET,memory_socket_path=MEMORY_SOCKET,hes=hes).start()
 business=None
 if os.environ.get('ASSIMILIS_BUSINESS','1')!='0':
  from business import BusinessService
  business=BusinessService(store,store.root/'business')
 return AccountDeployment(store,hub=hub,link=link,hes=hes,business=business)

if __name__=='__main__':
 sys.path.insert(0,str(Path(__file__).resolve().parent/'vendor'))
 from waitress import serve
 import logging
 logging.basicConfig(level=logging.INFO,format='%(name)s %(levelname)s %(message)s')
 serve(build_application(enable_wahgwan=os.environ.get('ASSIMILIS_WAHGWAN_HUB')=='1',enable_link=os.environ.get('ASSIMILIS_WAHGWAN_LINK')=='1',enable_hes=os.environ.get('ASSIMILIS_HES')=='1'),host='127.0.0.1',port=int(os.environ.get('ASSIMILIS_ACCOUNTS_PORT','8793')),threads=4,connection_limit=64,channel_timeout=30,max_request_body_size=524288,max_request_header_size=16384,clear_untrusted_proxy_headers=True)
