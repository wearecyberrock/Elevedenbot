"""Assimilis staged control-plane API. Not a public server or tenant runtime.

Host/origin are configured by the operator, never request-forwarded values.
Only the opaque session cookie selects identity. No root WebUI proxy exists.
"""
import json
import threading
import time
from http.cookies import SimpleCookie
from urllib.parse import urlsplit,parse_qs

COOKIE = 'assimilis_session'
REASONS = {200:'OK',201:'Created',202:'Accepted',502:'Bad Gateway',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',409:'Conflict',413:'Payload Too Large',415:'Unsupported Media Type',429:'Too Many Requests',500:'Internal Server Error',503:'Service Unavailable'}

class Application:
    def __init__(self, store, *, origin, cookie_name=COOKIE, creator_cookie_name=None, hub=None, connectors=None, ingress=None, link=None, hes=None, business=None):
        self.hub = hub
        # Businesses: shared records, positions, people, directory (business.BusinessService).
        self.business = business
        # HES life stats (organelle/hes HesStore); trusted injection only.
        self.hes = None
        if hes is not None:
            from hes_api import HesRoutes
            self.hes = HesRoutes(hes, link)
        # Provider-authenticated webhook ingress; trusted injection only.
        self.ingress = ingress
        # Trusted server injection only. Deployment does not supply this manager.
        self.connectors = connectors
        # Linked-phone engine (wahgwan_link.LinkService); trusted injection only.
        self.link = link
        parsed = urlsplit(origin)
        # Assimilis V2: a desktop serves on http://127.0.0.1 (or localhost), which browsers treat as a secure origin.
        loopback = parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', 'localhost', '::1')
        if (parsed.scheme != 'https' and not loopback) or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username:
            raise ValueError('An exact HTTPS origin is required')
        if cookie_name not in (COOKIE,'__Host-assimilis_account') or creator_cookie_name not in (None,'__Host-assimilis_creator'):
            raise ValueError('Unsupported session cookie')
        self.cookie_name = cookie_name
        # Optional second cookie so the creator and a client can be signed in
        # in one browser. Each cookie still carries its own server-side session.
        self.creator_cookie_name = creator_cookie_name
        self.store = store
        from recovery import PasswordRecovery
        self.recovery = PasswordRecovery(store)
        # Account email and "forgot password" codes; email goes out through the linked-phone engine when present.
        from email_reset import EmailReset
        self.email_reset = EmailReset(store, send=getattr(link, 'send_system_email', None))
        self.origin = origin
        self.host = parsed.netloc
        if loopback:
            port_suffix = f":{parsed.port}" if parsed.port else ""
            self.allowed_hosts = {
                self.host,
                f"127.0.0.1{port_suffix}",
                f"localhost{port_suffix}",
                f"[::1]{port_suffix}",
            }
            self.allowed_origins = {self.origin} | {f"http://{h}" for h in self.allowed_hosts}
        else:
            self.allowed_hosts = {self.host}
            self.allowed_origins = {self.origin}
        self._login_attempts = {}
        self._login_lock = threading.Lock()

    def __call__(self, env, start_response):
        headers = [('Content-Type','application/json'),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff')]
        try:
            method = env.get('REQUEST_METHOD','')
            path = env.get('PATH_INFO','')
            # HES V2 paired devices (Android phone + Desktop PC sensor) authenticate via Bearer `hes_<token>`
            # so they work identically on local Desktop Assimilis (zero VPS) and VPS without browser Origin cookies.
            auth_hdr = env.get('HTTP_AUTHORIZATION', '')
            if self.hes is not None and path.startswith('/v1/hes/') and auth_hdr.startswith('Bearer hes_'):
                if method not in ('GET','POST','DELETE'):
                    return self.reply(start_response,405,{'error':'method_not_allowed'},headers)
                actor, device = self.hes.authenticate_device(auth_hdr[7:].strip())
                if not actor or not device:
                    return self.reply(start_response,401,{'error':'authentication_required'},headers)
                body = {}
                if method != 'GET':
                    if env.get('CONTENT_TYPE','').split(';')[0] != 'application/json':
                        return self.reply(start_response,415,{'error':'json_required'},headers)
                    try:
                        length = int(env.get('CONTENT_LENGTH','0'))
                        if not 0 <= length <= 524288:
                            return self.reply(start_response,413,{'error':'body_too_large'},headers)
                        body = json.loads(env['wsgi.input'].read(length) or b'{}')
                        if not isinstance(body,dict): raise ValueError()
                    except (ValueError, UnicodeError):
                        return self.reply(start_response,400,{'error':'invalid_json'},headers)
                if method == 'POST' and path == '/v1/hes/devices/session':
                    token = self.store.session(actor['id'])
                    creator = self.creator_cookie_name is not None and actor['id'] == self.store.creator_id
                    cookie_n = self.creator_cookie_name if creator else self.cookie_name
                    secure_flag = '; Secure' if self.origin.startswith('https://') else ''
                    headers.append(('Set-Cookie',f'{cookie_n}={token}; Path=/; HttpOnly{secure_flag}; SameSite=Lax; Max-Age=28800'))
                    return self.reply(start_response,200,{'authenticated':True,'device':device['id'],'dashboard':'/hes'},headers)
                query = parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=6)
                status,payload = self.hes.response(actor,method,path[len('/v1/hes/'):],query,body,device=device)
                return self.reply(start_response,status,payload,headers)
            if env.get('HTTP_HOST') not in self.allowed_hosts:
                return self.reply(start_response,403,{'error':'forbidden'},headers)
            # Web chat: public, for visitors on a business's own website (no account, no cookie).
            if self.hub is not None and path.startswith('/v1/wahgwan/webchat/'):
                return self.webchat_response(env, start_response, method, path[len('/v1/wahgwan/webchat/'):])
            hook = '/v1/wahgwan/webhooks/whatsapp/'
            if self.ingress is not None and path.startswith(hook) and '/' not in path[len(hook):]:
                status,content_type,payload = self.ingress.response(env,path[len(hook):])
                start_response(f'{status} {REASONS[status]}',[('Content-Type',content_type),('Cache-Control','no-store'),
                               ('X-Content-Type-Options','nosniff'),('Content-Length',str(len(payload)))])
                return [payload]
            if method not in ('GET','POST','DELETE'):
                return self.reply(start_response,405,{'error':'method_not_allowed'},headers)
            body = {}
            if method != 'GET':
                if env.get('HTTP_ORIGIN') not in self.allowed_origins or env.get('HTTP_SEC_FETCH_SITE') == 'cross-site':
                    return self.reply(start_response,403,{'error':'forbidden'},headers)
                if env.get('CONTENT_TYPE','').split(';')[0] != 'application/json':
                    return self.reply(start_response,415,{'error':'json_required'},headers)
                try:
                    length = int(env.get('CONTENT_LENGTH','0'))
                    max_len = 524288 if path.startswith('/v1/hes/') else 65536
                    if not 0 <= length <= max_len:
                        return self.reply(start_response,413,{'error':'body_too_large'},headers)
                    body = json.loads(env['wsgi.input'].read(length) or b'{}')
                    if not isinstance(body,dict): raise ValueError()
                except (ValueError, UnicodeError):
                    return self.reply(start_response,400,{'error':'invalid_json'},headers)
            if path in ('/v1/recover','/v1/password/change','/v1/password/forgot','/v1/password/reset','/v1/email') and env.get('QUERY_STRING'):
                raise ValueError('Password query fields prohibited')
            if method == 'POST' and path in ('/v1/login','/v1/register','/v1/recover','/v1/password/change','/v1/password/forgot','/v1/password/reset','/v1/email'):
                # This per-process admission limiter is not a distributed edge limiter. Emailed-code requests
                # and redemptions have their own bucket so a reset does not lock the person out of signing in.
                address = env.get('REMOTE_ADDR','unknown') + ('|reset' if path in ('/v1/password/forgot','/v1/password/reset') else '')
                now = time.monotonic()
                with self._login_lock:
                    self._login_attempts = {key:value for key,value in self._login_attempts.items() if value[1] > now}
                    count,until = self._login_attempts.get(address,(0,now+300))
                    if count >= 5 or len(self._login_attempts) >= 10000:
                        return self.reply(start_response,429,{'error':'retry_later'},headers)
                    self._login_attempts[address] = (count+1,until)
                if path == '/v1/recover':
                    if set(body) != {'token','password'}:
                        raise ValueError('Invalid recovery fields')
                    self.recovery.redeem(body['token'],body['password'])
                    return self.reply(start_response,200,{'changed':True},headers)
                if path == '/v1/register':
                    if set(body)-{'token','username','password','display_name','email','accept_privacy'}:
                        raise ValueError('Unsupported registration field')
                    if body.get('accept_privacy') is not True:
                        raise ValueError('Please read and accept the privacy notice and terms')
                    if body.get('email'):
                        from email_reset import clean_email
                        clean_email(body['email'])                    # refuse a bad address before redeeming
                    user = self.store.redeem_invite(body.get('token'),body.get('username'),body.get('password'),body.get('display_name'))
                    self.email_reset.on_register(user['id'], body.get('email') or None, accepted_privacy=True)
                    return self.reply(start_response,201,{'registered':True},headers)
                if path == '/v1/password/forgot':
                    if set(body) != {'login'}:
                        raise ValueError('Enter your username or email')
                    return self.reply(start_response,200,self.email_reset.request(body['login']),headers)
                if path == '/v1/password/reset':
                    if set(body) != {'login','code','password'}:
                        raise ValueError('Invalid reset fields')
                    return self.reply(start_response,200,self.email_reset.reset(body['login'],body['code'],body['password']),headers)
            if method == 'POST' and path == '/v1/login':
                if set(body)-{'username','password'}:
                    raise ValueError('Unsupported login field')
                user = self.store.authenticate(body.get('username'),body.get('password'))
                if not user:
                    return self.reply(start_response,401,{'error':'authentication_required'},headers)
                token = self.store.session(user['id'])
                creator = self.creator_cookie_name is not None and user['id'] == self.store.creator_id
                headers.append(('Set-Cookie',f'{self.creator_cookie_name if creator else self.cookie_name}={token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800'))
                return self.reply(start_response,200,{'authenticated':True,'session':'creator' if creator else 'account'},headers)
            selected = self.session_cookie(env)
            if selected is None:
                return self.reply(start_response,401,{'error':'authentication_required'},headers)
            cookie_name,token = selected
            actor = self.store.resolve_session(token)
            if not actor:
                return self.reply(start_response,401,{'error':'authentication_required'},headers)
            if path == '/v1/email' and method == 'GET':
                from email_reset import mask
                email = self.email_reset.email(actor)
                return self.reply(start_response,200,{'email':email,'masked':mask(email)},headers)
            if path == '/v1/email' and method == 'POST':
                if set(body) != {'email','current_password'}:
                    raise ValueError('Invalid email fields')
                return self.reply(start_response,200,{'email':self.email_reset.set_email(actor,body['email'],body['current_password'])},headers)
            if method == 'POST' and path == '/v1/password/change':
                if set(body) != {'current_password','password'}:
                    raise ValueError('Invalid password fields')
                self.recovery.change(actor,body['current_password'],body['password'])
                return self.reply(start_response,200,{'changed':True},headers)
            connector_parts = path.strip('/').split('/')
            if (self.connectors is not None and len(connector_parts) in (5,6)
                    and connector_parts[:3] == ['v1','wahgwan','accounts']):
                if env.get('QUERY_STRING'):
                    raise ValueError('Connector query fields prohibited')
                action = '/'.join(connector_parts[4:])
                status,payload = self.connectors.response(actor,method,connector_parts[3],action,body)
                return self.reply(start_response,status,payload,headers)
            if self.business is not None and path.startswith('/v1/business/'):
                query = parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=2)
                if set(query)-{'q'} or any(len(v)>1 for v in query.values()):
                    raise ValueError('Invalid query')
                status,payload = self.business.response(actor,method,path[len('/v1/business/'):],query,body)
                return self.reply(start_response,status,payload,headers)
            if self.hes is not None and path.startswith('/v1/hes/'):
                query = parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=4)
                status,payload = self.hes.response(actor,method,path[len('/v1/hes/'):],query,body)
                return self.reply(start_response,status,payload,headers)
            if self.link is not None and path.startswith('/v1/assimilis/'):
                resource = path[len('/v1/assimilis/'):]
                if method == 'GET' and resource.startswith('agent/files/') and not env.get('QUERY_STRING'):
                    from urllib.parse import unquote
                    media_type, data = self.link.agent_file(actor, unquote(resource[len('agent/files/'):]))
                    # Files the agent made: always a download, never rendered here.
                    start_response('200 OK',[('Content-Type',media_type),('Content-Length',str(len(data))),('Cache-Control','no-store'),
                                   ('X-Content-Type-Options','nosniff'),('Content-Disposition','attachment'),
                                   ('Content-Security-Policy',"default-src 'none'; sandbox")])
                    return [data]
                query = parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=4)
                if any(len(v)>1 for v in query.values()) or set(query)-{'after','scope'}:
                    raise ValueError('Invalid query')
                status,payload = self.link.agent_response(actor,method,resource,query,body)
                return self.reply(start_response,status,payload,headers)
            if self.hub is not None and method=='GET' and path=='/v1/wahgwan/customers.csv' and not env.get('QUERY_STRING'):
                data=self.hub.customers_csv(actor).encode()
                start_response('200 OK',[('Content-Type','text/csv; charset=utf-8'),('Content-Length',str(len(data))),('Cache-Control','no-store'),
                               ('X-Content-Type-Options','nosniff'),('Content-Disposition','attachment; filename="customers.csv"')])
                return [data]
            media=path.strip('/').split('/')
            if (self.hub is not None and method=='GET' and len(media)==6 and media[:3]==['v1','wahgwan','messages']
                    and media[4]=='attachments' and media[5].isdigit() and not env.get('QUERY_STRING')):
                media_type,data=self.hub.media_blob(actor,media[3],int(media[5]))
                # Verified bytes only; served as a sandboxed download, never rendered inline.
                start_response('200 OK',[('Content-Type',media_type),('Content-Length',str(len(data))),('Cache-Control','no-store'),
                               ('X-Content-Type-Options','nosniff'),('Content-Disposition','attachment'),
                               ('Content-Security-Policy',"default-src 'none'; sandbox")])
                return [data]
            if self.hub is not None and path.startswith('/v1/wahgwan/'):
                status,payload=self.hub_response(env,actor,method,path,body)
                return self.reply(start_response,status,payload,headers)
            if path == '/v1/invites' and method in ('GET','POST'):
                if method == 'GET':
                    return self.reply(start_response,200,{'invites':self.store.list_invites(actor)},headers)
                if set(body)-{'role','tenant_id','ttl_seconds'}:raise ValueError('Unsupported invitation field')
                invite=self.store.issue_invite(actor,body.get('role'),body.get('tenant_id'),body.get('ttl_seconds',86400))
                return self.reply(start_response,201,{'invite':invite},headers)
            if method == 'DELETE' and path.startswith('/v1/invites/'):
                invite=self.store.revoke_invite(actor,path[len('/v1/invites/'):])
                return self.reply(start_response,200,{'invite':invite},headers)
            if method == 'POST' and path == '/v1/logout':
                self.store.logout(token)
                headers.append(('Set-Cookie',f'{cookie_name}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'))
                return self.reply(start_response,200,{'authenticated':False},headers)
            if env.get('REQUEST_METHOD') == 'GET' and env.get('PATH_INFO') == '/v1/me':
                actor['is_creator'] = actor['id'] == self.store.creator_id
                actor['status'] = {'developer':('Prime · Developer/Creator' if actor['is_creator'] else 'Developer · System administrator'),'admin':'Administrator','client':'Client','staff':'Staff — '+str(actor.get('tenant_id') or '')}[actor['role']]
                if actor['role']=='developer':
                    self.store.require_developer(actor)
                    actor['workspace']={'label':'Prime' if actor['is_creator'] else 'Developer workspace','chat_link':'pending'}
                return self.reply(start_response,200,{'user':actor},headers)
            if method == 'POST' and path == '/v1/inspection/notes':
                notes = self.store.inspect_notes(actor,body.get('target_user_id'),body.get('kind'),context_id=body.get('context_id'),reason=body.get('reason',''))
                return self.reply(start_response,200,{'notes':notes},headers)
            parts = path.strip('/').split('/')
            if len(parts) == 5 and parts[:2] == ['v1','contexts'] and parts[3] == 'notes' and method in ('GET','POST'):
                cid,kind = parts[2],parts[4]
                self.store.context(actor,cid)
                if kind not in ('memory','skills'): raise ValueError('Invalid resource kind')
                if method == 'GET':
                    return self.reply(start_response,200,{'notes':self.store.notes(actor,kind,context_id=cid)},headers)
                note = self.store.save_note(actor,kind,body.get('name'),body.get('content'),context_id=cid)
                return self.reply(start_response,200,{'note':note},headers)
            if path.startswith('/v1/notes/') and method in ('GET','POST'):
                kind = path[len('/v1/notes/'):]
                if kind not in ('memory','skills'): raise ValueError('Invalid resource kind')
                if method == 'GET':
                    return self.reply(start_response,200,{'notes':self.store.notes(actor,kind)},headers)
                note = self.store.save_note(actor,kind,body.get('name'),body.get('content'))
                return self.reply(start_response,200,{'note':note},headers)
            if path == '/v1/users' and method in ('GET','POST'):
                self.store.require_developer(actor)
                if method == 'GET':
                    return self.reply(start_response,200,{'users':self.store.users(actor),'creator_id':self.store.creator_id},headers)
                return self.reply(start_response,201,{'user':self.store.create_user(actor,body)},headers)
            if method == 'POST' and path.startswith('/v1/users/') and path.endswith('/role'):
                if set(body) != {'role'}:raise ValueError('Role required')
                uid = path[len('/v1/users/'):-len('/role')]
                user = self.store.set_role(actor,uid,body['role'])
                return self.reply(start_response,200,{'user':user},headers)
            if method == 'POST' and path.startswith('/v1/users/') and path.endswith('/enabled'):
                enabled = body.get('enabled')
                if type(enabled) is not bool: raise ValueError('enabled must be boolean')
                uid = path[len('/v1/users/'):-len('/enabled')]
                self.store.set_enabled(actor,uid,enabled)
                return self.reply(start_response,200,{'enabled':enabled},headers)
            if method == 'GET' and path == '/v1/credentials':
                return self.reply(start_response,200,{'credentials':self.store.credentials(actor),'validation':'not_inference_tested'},headers)
            if method in ('POST','DELETE') and path.startswith('/v1/credentials/'):
                provider = path[len('/v1/credentials/'):]
                from storage import PROVIDERS
                if provider not in PROVIDERS: raise ValueError('Unsupported provider')
                if method == 'POST':
                    self.store.save_credential(actor,provider,body.get('key'),body.get('label',''))
                else:
                    self.store.delete_credential(actor,provider)
                return self.reply(start_response,200,{'saved':method == 'POST','validation':'not_inference_tested'},headers)
            if method == 'POST' and path == '/v1/contexts':
                isolated = body.get('isolated',False)
                if type(isolated) is not bool:
                    raise ValueError('isolated must be boolean')
                return self.reply(start_response,201,{'context':self.store.create_context(actor,isolated)},headers)
            if method == 'GET' and path == '/v1/contexts':
                return self.reply(start_response,200,{'contexts':self.store.contexts(actor)},headers)
            if method == 'POST' and path.startswith('/v1/contexts/') and path.endswith('/runs'):
                cid = path[len('/v1/contexts/'):-len('/runs')]
                self.store.context(actor,cid)
                # Never send a customer turn to the privileged owner runtime.
                return self.reply(start_response,503,{'error':'contained_runtime_not_available'},headers)
            if method == 'GET' and path.startswith('/v1/contexts/'):
                return self.reply(start_response,200,{'context':self.store.context(actor,path[len('/v1/contexts/'):])},headers)
            return self.reply(start_response,404,{'error':'not_found'},headers)
        except Exception as exc:
            code,error=self.exception_status(exc)
            return self.reply(start_response,code,{'error':error},headers)

    def webchat_response(self, env, start_response, method, rest):
        """Visitors only post to and read their own conversation on a webchat account."""
        from pathlib import Path
        if rest == 'widget.js' and method == 'GET':
            data = (Path(__file__).resolve().parent / 'webchat_widget.js').read_bytes()
            start_response('200 OK', [('Content-Type', 'application/javascript; charset=utf-8'), ('Content-Length', str(len(data))),
                                      ('Cache-Control', 'public, max-age=300'), ('X-Content-Type-Options', 'nosniff'),
                                      ('Cross-Origin-Resource-Policy', 'cross-origin')])
            return [data]
        # Chatwoot's website SDK (copy-first, 2026-11-17): its own files, then the chat page it opens in its iframe.
        if method == 'GET' and (rest.startswith('sdk/') or rest == 'audio/widget/ding.mp3'):
            return self.webchat_sdk_file(start_response, rest[4:] if rest.startswith('sdk/') else rest)
        if method == 'GET' and rest in ('frame.js', 'frame.css'):
            name = 'webchat_frame.js' if rest == 'frame.js' else 'webchat_frame.css'
            data = (Path(__file__).resolve().parent / name).read_bytes()
            kind = 'application/javascript' if rest == 'frame.js' else 'text/css'
            start_response('200 OK', [('Content-Type', kind + '; charset=utf-8'), ('Content-Length', str(len(data))),
                                      ('Cache-Control', 'public, max-age=300'), ('X-Content-Type-Options', 'nosniff'),
                                      ('Cross-Origin-Resource-Policy', 'same-origin')])
            return [data]
        if method == 'GET' and rest == 'widget':
            return self.webchat_frame_page(env, start_response)
        parts = rest.split('/')
        origin = env.get('HTTP_ORIGIN')
        headers = [('Content-Type', 'application/json'), ('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'), ('Vary', 'Origin')]
        if len(parts) != 2 or parts[1] != 'messages' or not parts[0]:
            return self.reply(start_response, 404, {'error': 'not_found'}, headers)
        account_id = parts[0]
        try:
            # The chat page inside Chatwoot's SDK is served from here, so its requests carry this server's own origin;
            # which websites may show that page is its CSP's frame-ancestors (webchat_frame_page).
            if origin is not None and origin != self.origin and not self.hub.webchat_origin_allowed(account_id, origin):
                return self.reply(start_response, 403, {'error': 'This website may not use this chat'}, headers)
        except LookupError:
            return self.reply(start_response, 404, {'error': 'Chat unavailable'}, headers)
        if origin:
            headers += [('Access-Control-Allow-Origin', origin), ('Access-Control-Allow-Methods', 'GET, POST'),
                        ('Access-Control-Allow-Headers', 'Content-Type'), ('Access-Control-Max-Age', '600')]
        if method == 'OPTIONS':
            return self.reply(start_response, 200, {}, headers)
        # A per-address bound, separate from sign-in attempts.
        address = env.get('REMOTE_ADDR', 'unknown')
        now = time.monotonic()
        with self._login_lock:
            bucket = getattr(self, '_webchat_hits', {})
            bucket = {k: v for k, v in bucket.items() if v[1] > now}
            count, until = bucket.get(address, (0, now + 60))
            if count >= 60 or len(bucket) >= 20000:
                self._webchat_hits = bucket
                return self.reply(start_response, 429, {'error': 'Too many requests; wait a minute'}, headers)
            bucket[address] = (count + 1, until)
            self._webchat_hits = bucket
        try:
            if method == 'GET':
                query = parse_qs(env.get('QUERY_STRING', ''), keep_blank_values=True, max_num_fields=3)
                if set(query) - {'visitor', 'after'} or any(len(v) > 1 for v in query.values()):
                    raise ValueError('Invalid query')
                after = query.get('after', ['0'])[0]
                if not after.isdigit():
                    raise ValueError('Invalid cursor')
                return self.reply(start_response, 200, self.hub.webchat_poll(account_id, query.get('visitor', [''])[0], int(after)), headers)
            if method == 'POST':
                if env.get('CONTENT_TYPE', '').split(';')[0] != 'application/json':
                    return self.reply(start_response, 415, {'error': 'json_required'}, headers)
                length = int(env.get('CONTENT_LENGTH', '0') or 0)
                if not 0 < length <= 8192:
                    return self.reply(start_response, 413, {'error': 'Message too large'}, headers)
                body = json.loads(env['wsgi.input'].read(length) or b'{}')
                if not isinstance(body, dict) or set(body) - {'visitor', 'text', 'client_id', 'name'}:
                    raise ValueError('Unsupported field')
                return self.reply(start_response, 200, self.hub.webchat_post(account_id, body.get('visitor'), body.get('text'),
                                                                              body.get('client_id'), body.get('name')), headers)
            return self.reply(start_response, 405, {'error': 'method_not_allowed'}, headers)
        except LookupError:
            return self.reply(start_response, 404, {'error': 'Chat unavailable'}, headers)
        except ValueError as exc:
            status = 429 if type(exc).__name__ == 'CapacityError' else 400
            return self.reply(start_response, status, {'error': str(exc)[:200]}, headers)

    WEBCHAT_SDK = None   # the files webui/scripts/gen_chatwoot.mjs made (controlplane/webchat_sdk/GENERATED.json)

    def webchat_sdk_file(self, start_response, path):
        """One of Chatwoot's SDK files, exactly as generated. Websites load them as modules, so any site may (CORS *)."""
        from pathlib import Path
        here = Path(__file__).resolve().parent / 'webchat_sdk'
        if Application.WEBCHAT_SDK is None:
            Application.WEBCHAT_SDK = frozenset(json.loads((here / 'GENERATED.json').read_text(encoding='utf-8'))['files'])
        if path not in Application.WEBCHAT_SDK or path.endswith('.json'):
            return self.reply(start_response, 404, {'error': 'not_found'}, [('Content-Type', 'application/json'), ('Cache-Control', 'no-store')])
        data = (here / path).read_bytes()
        kind = 'audio/mpeg' if path.endswith('.mp3') else 'text/javascript; charset=utf-8'
        start_response('200 OK', [('Content-Type', kind), ('Content-Length', str(len(data))), ('Cache-Control', 'public, max-age=300'),
                                  ('X-Content-Type-Options', 'nosniff'), ('Cross-Origin-Resource-Policy', 'cross-origin'),
                                  ('Access-Control-Allow-Origin', '*')])
        return [data]

    WEBCHAT_WORDS = None  # Chatwoot's widget words the chat page uses, from its widget/i18n/locale/en.json

    def webchat_frame_page(self, env, start_response):
        """The chat page Chatwoot's SDK opens in its iframe: <baseUrl>/widget?website_token=<account>[&cw_conversation=<visitor>].

        Only the websites on the account's list may frame it (CSP frame-ancestors); with no list, any may, as for
        widget.js. The visitor id comes back from the SDK's cw_conversation cookie on the website. Our own page and
        script (webchat_frame.js); the words are Chatwoot's."""
        from pathlib import Path
        import html as html_lib
        import re
        def page(status, text, csp="default-src 'none'; style-src 'self'; frame-ancestors *"):
            data = text.encode()
            start_response(status, [('Content-Type', 'text/html; charset=utf-8'), ('Content-Length', str(len(data))),
                                    ('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'),
                                    ('Referrer-Policy', 'no-referrer'), ('Content-Security-Policy', csp)])
            return [data]
        query = parse_qs(env.get('QUERY_STRING', ''), keep_blank_values=True, max_num_fields=5)
        if set(query) - {'website_token', 'cw_conversation', 'locale'} or any(len(v) > 1 for v in query.values()):
            return page('400 Bad Request', '<!doctype html><title>Chat</title><p>That chat link isn\'t valid.</p>')
        account_id = query.get('website_token', [''])[0]
        missing = '<!doctype html><title>Chat</title><p>This chat isn\'t available.</p>'
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', account_id):
            return page('404 Not Found', missing)
        try:
            frame = self.hub.webchat_frame(account_id)
        except (LookupError, ValueError):
            return page('404 Not Found', missing)
        visitor = query.get('cw_conversation', [''])[0]
        visitor = visitor if re.fullmatch(r'[A-Za-z0-9_-]{22,64}', visitor) else ''
        if Application.WEBCHAT_WORDS is None:
            en = json.loads((Path(__file__).resolve().parent / 'webchat_sdk/chatwoot/widget/i18n/locale/en.json').read_text(encoding='utf-8'))
            Application.WEBCHAT_WORDS = dict(
                label=en['BUBBLE']['LABEL'], placeholder=en['CHAT_PLACEHOLDER'], you=en['YOU'],
                not_sent=en['COMPONENTS']['MESSAGE_BUBBLE']['ERROR_MESSAGE'], close=en['UNREAD_VIEW']['CLOSE_MESSAGES_BUTTON'],
                send='Send')   # "Send" is ours: Chatwoot's send button is an icon
        ancestors = ("'none'" if not frame['origins'] else ' '.join(frame['origins'])) if frame['limited'] else '*'
        csp = ("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; "
               f"base-uri 'none'; form-action 'none'; frame-ancestors {ancestors}")
        config = json.dumps(dict(account=account_id, visitor=visitor, color='#3d8c6e', words=Application.WEBCHAT_WORDS))
        config = config.replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
        title = html_lib.escape(Application.WEBCHAT_WORDS['label'])
        body = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width, initial-scale=1">'
                f'<title>{title}</title><link rel="stylesheet" href="frame.css"></head><body>'
                f'<script type="application/json" id="cw-config">{config}</script>'
                '<script src="frame.js"></script></body></html>')
        return page('200 OK', body, csp)

    def session_cookie(self, env):
        """Return (cookie name, token) for this request, or None when ambiguous.

        X-Assimilis-Session only chooses between cookies this browser already
        holds; it grants nothing. Without it, the client cookie wins.
        """
        names = [self.cookie_name] + ([self.creator_cookie_name] if self.creator_cookie_name else [])
        raw_cookie = env.get('HTTP_COOKIE','')
        for name in names:
            if sum(part.strip().partition('=')[0] == name for part in raw_cookie.split(';')) > 1:
                return None
        cookie = SimpleCookie()
        cookie.load(raw_cookie)
        wanted = env.get('HTTP_X_ASSIMILIS_SESSION')
        if wanted is not None:
            if wanted not in ('account','creator') or (wanted == 'creator' and not self.creator_cookie_name):
                return None
            names = [self.creator_cookie_name if wanted == 'creator' else self.cookie_name]
        for name in names:
            if name in cookie:
                return name, cookie[name].value
        return names[0], ''

    @staticmethod
    def exception_status(exc):
        if isinstance(exc,PermissionError):return 403,'forbidden'
        if isinstance(exc,(ValueError,TypeError,KeyError)):
            code=getattr(exc,'status',400)
            if type(code) is not int or code not in (409,429):code=400
            return code,{400:'invalid_request',409:'conflict',429:'capacity_exceeded'}[code]
        if isinstance(exc,LookupError):return 404,'not_found'
        return 500,'internal_error'

    def hub_response(self,env,actor,method,path,body):
        hub=self.hub
        if hub is None:
            return 404,{'error':'not_found'}
        resource=path[len('/v1/wahgwan/'):]
        parts=resource.split('/')
        if len(parts)==2 and parts[0]=='link' and parts[1]:
            if self.link is None or env.get('QUERY_STRING'):return 404,{'error':'not_found'}
            return self.link.response(actor,method,parts[1],body)
        if parts[0]=='owner-requests' and len(parts)<=2:
            if self.link is None or env.get('QUERY_STRING'):return 404,{'error':'not_found'}
            return self.link.owner_requests_response(actor,method,parts[1] if len(parts)==2 else None,body)
        if resource in ('chats','chat') and method=='GET':
            query=parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=4)
            allowed={'account_id'} if resource=='chats' else {'account_id','conversation_id','after'}
            if set(query)-allowed or 'account_id' not in query or any(len(v)>1 for v in query.values()):
                raise ValueError('Invalid chat filter')
            if resource=='chats':return 200,{'chats':hub.chats(actor,query['account_id'][0])}
            after=query.get('after',['0'])[0]
            if not after.isdigit() or 'conversation_id' not in query:raise ValueError('Invalid chat filter')
            return 200,{'chat':hub.chat(actor,query['account_id'][0],query['conversation_id'][0],int(after))}
        if resource=='queue':
            # One queue across every connected channel: who needs a person first (DAOP phase 5).
            if env.get('QUERY_STRING'):
                raise ValueError('Queue query fields prohibited')
            if method!='GET':
                return 405,{'error':'method_not_allowed'}
            return 200,{'queue':hub.queue(actor)}
        if resource=='hunt' and method=='POST':
            if set(body)!={'account_id','conversation_id','on'}:raise ValueError('Hunt takes account_id, conversation_id and on')
            return 200,{'hunt':hub.set_hunt(actor,body['account_id'],body['conversation_id'],body['on'])}
        if resource=='channels':
            # The engine's adapter registry: what is live and what is honestly not built.
            if env.get('QUERY_STRING'):
                raise ValueError('Channel query fields prohibited')
            if method!='GET':
                return 405,{'error':'method_not_allowed'}
            from engine import adapters
            return 200,{'channels':adapters.channels()}
        if resource=='alert-health':
            # Wha Gwan health for the asking person only: their WhatsApp line(s), Gmail and Web Push.
            if env.get('QUERY_STRING'):
                raise ValueError('Alert health query fields prohibited')
            if method!='GET':
                return 405,{'error':'method_not_allowed'}
            lines=[]
            for a in hub.accounts(actor):
                if a.get('channel')!='whatsapp' or a.get('connection_mode')!='qr' or not a.get('id'):
                    continue
                link=hub.link_status(actor,a['id'])
                lines.append({'account_id':a['id'],'label':a.get('label') or '','number':link['number'] or '',
                              'state':link['state'],'online':link['state']=='connected'})
            whatsapp_online=any(l['online'] for l in lines)
            hes_store=getattr(self.link,'hes',None) if self.link else None
            push_devices=len(hes_store.push_subscriptions(actor['id'])) if hes_store is not None else 0
            saved={k['name'] for k in self.store.tool_keys(actor)}  # names only; no secret is decrypted
            gmail_ok={'AGENTMAIL_API_KEY','AGENTMAIL_INBOX_ID'}<=saved or {'GOOGLE_BRIDGE_URL','GOOGLE_BRIDGE_TOKEN'}<=saved
            note=('WhatsApp online: alerts reach your phone directly.' if whatsapp_online else
                  'WhatsApp offline: alerts fall back to Gmail. Scan the QR on the Wha Gwan page to reconnect.'
                  if gmail_ok else 'WhatsApp offline and no Gmail fallback set up: alerts only reach Web Push devices.')
            return 200,{'status':{'whatsapp_online':whatsapp_online,'lines':lines,'web_push_devices':push_devices,
                                  'gmail_ok':gmail_ok,'fallback_active':not whatsapp_online,'note':note}}
        if resource=='system':
            # Platform totals only; the hub checks developer/admin clearance itself.
            if env.get('QUERY_STRING'):
                raise ValueError('System query fields prohibited')
            if method!='GET':
                return 405,{'error':'method_not_allowed'}
            return 200,{'system':hub.system_overview(actor)}
        if resource=='helpdesk':
            # The help desk (Chatwoot · assimilated): labels, notes and mentions, saved replies, attributes, saved
            # views, business hours, rules and reports. One POST with an op; the hub checks owner and staff itself.
            if env.get('QUERY_STRING'):
                raise ValueError('Help desk query fields prohibited')
            if method!='POST':
                return 405,{'error':'method_not_allowed'}
            return 200,{'helpdesk':hub.helpdesk(actor,body)}
        if resource in ('desk','staff-grants','handoffs','handoff-replies','team-members'):
            if env.get('QUERY_STRING'):
                raise ValueError('Team query fields prohibited')
            if resource=='desk' and method=='GET':
                return 200,{'desk':hub.desk(actor)}
            if resource=='team-members' and method=='GET':
                return 200,{'members':self.store.team_members(actor)}
            if resource=='staff-grants' and method=='POST':
                return 200,{'grant':hub.set_staff_grant(actor,body)}
            if resource=='handoffs' and method=='POST':
                return 200,{'handoff':hub.change_handoff(actor,body)}
            if resource=='handoff-replies' and method=='POST':
                return 201,{'delivery':hub.human_reply(actor,body)}
            return 405,{'error':'method_not_allowed'}
        if len(parts)==3 and parts[0]=='bots' and parts[1]:
            if env.get('QUERY_STRING'):
                raise ValueError('Bot query fields prohibited')
            bot_id,action=parts[1],parts[2]
            getters={'config':('bot',hub.bot_config),'versions':('versions',hub.bot_versions),'capability':('capability',hub.capability)}
            posters={'settings':hub.update_bot_settings,'playbook':hub.propose_playbook,'approve':hub.approve_playbook}
            if method=='GET' and action in getters:
                name,reader=getters[action]
                return 200,{name:reader(actor,bot_id)}
            if method=='POST' and action in posters:
                return 200,{'bot':posters[action](actor,bot_id,body)}
            if method=='POST' and action=='clone':
                return 201,{'bot':hub.clone_bot(actor,bot_id,body)}
            if action in {*getters,*posters,'clone'}:
                return 405,{'error':'method_not_allowed'}
            return 404,{'error':'not_found'}
        if resource=='customers' and method=='GET':
            query=parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=8)
            if set(query)-{'query','account_id','offset','limit'} or any(len(v)>1 for v in query.values()):
                raise ValueError('Invalid customer filter')
            filters={key:values[0] for key,values in query.items()}
            for key in ('offset','limit'):
                if key in filters:
                    if not filters[key].isdigit():raise ValueError('Invalid page')
                    filters[key]=int(filters[key])
            return 200,hub.customers(actor,filters)
        if resource in ('customers/correct','customers/delete') and method=='POST':
            action=hub.correct_customer if resource.endswith('correct') else hub.delete_customer
            return 200,{'customer' if resource.endswith('correct') else 'deleted':action(actor,body)}
        if resource=='policy':
            if env.get('QUERY_STRING'):raise ValueError('Policy query fields prohibited')
            if method=='GET':return 200,{'policy':hub.policy(actor)}
            if method=='POST':return 200,{'policy':hub.set_policy(actor,body)}
        if resource=='policy/purge' and method=='POST':
            if body:raise ValueError('Purge takes no fields')
            return 200,{'retention':hub.purge_retention(actor)}
        if resource=='global-kill' and method=='POST':
            if set(body)!={'killed'}:raise ValueError('Only killed may be set')
            return 200,hub.set_global_kill(actor,body['killed'])
        if resource=='export' and method=='GET' and not env.get('QUERY_STRING'):
            return 200,{'export':hub.export_snapshot(actor)}
        if len(parts)==3 and parts[0]=='deliveries' and parts[2]=='confirm':
            if method!='POST':
                return 405,{'error':'method_not_allowed'}
            if set(body)!={'delivered'}:
                raise ValueError('Only delivered may be confirmed')
            return 200,{'delivery':hub.confirm_unknown(actor,parts[1],body['delivered'])}
        if method=='GET' and resource in ('status','accounts','bots','deliveries'):
            return 200,{resource:getattr(hub,resource)(actor)}
        writers={'accounts':('account',hub.create_account),'bots':('bot',hub.create_bot),'messages':('message',hub.enqueue)}
        if method=='POST' and resource in writers:
            name,action=writers[resource]
            return 201,{name:action(actor,body)}
        if method=='GET' and resource=='messages':
            query=parse_qs(env.get('QUERY_STRING',''),keep_blank_values=True,max_num_fields=4)
            if set(query)-{'account_id'} or len(query.get('account_id',[]))>1:
                raise ValueError('Invalid message filter')
            return 200,{'messages':hub.messages(actor,query.get('account_id',[None])[0])}
        return 404,{'error':'not_found'}

    @staticmethod
    def reply(start_response,status,body,headers):
        payload = json.dumps(body,ensure_ascii=False).encode()
        start_response(f'{status} {REASONS[status]}',headers+[('Content-Length',str(len(payload)))])
        return [payload]
