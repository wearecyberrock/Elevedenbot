"""Assimilis staged control-plane API. Not a public server or tenant runtime.

Host/origin are configured by the operator, never request-forwarded values.
Only the opaque session cookie selects identity. No root WebUI proxy exists.
"""
import json
import threading
import time
from http.cookies import SimpleCookie
from urllib.parse import urlsplit

COOKIE = 'assimilis_session'

class Application:
    def __init__(self, store, *, origin):
        parsed = urlsplit(origin)
        if parsed.scheme != 'https' or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username:
            raise ValueError('An exact HTTPS origin is required')
        self.store = store
        self.origin = origin
        self.host = parsed.netloc
        self._login_attempts = {}
        self._login_lock = threading.Lock()

    def __call__(self, env, start_response):
        headers = [('Content-Type','application/json'),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff')]
        try:
            if env.get('HTTP_HOST') != self.host:
                return self.reply(start_response,403,{'error':'forbidden'},headers)
            method = env.get('REQUEST_METHOD','')
            path = env.get('PATH_INFO','')
            if method not in ('GET','POST','DELETE'):
                return self.reply(start_response,405,{'error':'method_not_allowed'},headers)
            body = {}
            if method != 'GET':
                if env.get('HTTP_ORIGIN') != self.origin or env.get('HTTP_SEC_FETCH_SITE') == 'cross-site':
                    return self.reply(start_response,403,{'error':'forbidden'},headers)
                if env.get('CONTENT_TYPE','').split(';')[0] != 'application/json':
                    return self.reply(start_response,415,{'error':'json_required'},headers)
                try:
                    length = int(env.get('CONTENT_LENGTH','0'))
                    if not 0 <= length <= 65536:
                        return self.reply(start_response,413,{'error':'body_too_large'},headers)
                    body = json.loads(env['wsgi.input'].read(length) or b'{}')
                    if not isinstance(body,dict): raise ValueError()
                except (ValueError, UnicodeError):
                    return self.reply(start_response,400,{'error':'invalid_json'},headers)
            if method == 'POST' and path == '/v1/login':
                # This per-process admission limiter is not a distributed edge limiter.
                address = env.get('REMOTE_ADDR','unknown')
                now = time.monotonic()
                with self._login_lock:
                    self._login_attempts = {key:value for key,value in self._login_attempts.items() if value[1] > now}
                    count,until = self._login_attempts.get(address,(0,now+300))
                    if count >= 5 or len(self._login_attempts) >= 10000:
                        return self.reply(start_response,429,{'error':'retry_later'},headers)
                    self._login_attempts[address] = (count+1,until)
                user = self.store.authenticate(body.get('username'),body.get('password'))
                if not user:
                    return self.reply(start_response,401,{'error':'authentication_required'},headers)
                token = self.store.session(user['id'])
                headers.append(('Set-Cookie',f'{COOKIE}={token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800'))
                return self.reply(start_response,200,{'authenticated':True},headers)
            cookie = SimpleCookie()
            cookie.load(env.get('HTTP_COOKIE',''))
            token = cookie[COOKIE].value if COOKIE in cookie else ''
            actor = self.store.resolve_session(token)
            if not actor:
                return self.reply(start_response,401,{'error':'authentication_required'},headers)
            if method == 'POST' and path == '/v1/logout':
                self.store.logout(token)
                headers.append(('Set-Cookie',f'{COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'))
                return self.reply(start_response,200,{'authenticated':False},headers)
            if env.get('REQUEST_METHOD') == 'GET' and env.get('PATH_INFO') == '/v1/me':
                actor['status'] = {'developer':'Developer/Creator','admin':'Administrator','client':'Client','staff':'Staff — '+str(actor.get('tenant_id') or '')}[actor['role']]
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
                    return self.reply(start_response,200,{'users':self.store.users(actor)},headers)
                return self.reply(start_response,201,{'user':self.store.create_user(actor,body)},headers)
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
        except PermissionError:
            return self.reply(start_response,403,{'error':'forbidden'},headers)
        except (ValueError,TypeError,KeyError):
            return self.reply(start_response,400,{'error':'invalid_request'},headers)
        except Exception:
            return self.reply(start_response,500,{'error':'internal_error'},headers)

    @staticmethod
    def reply(start_response,status,body,headers):
        payload = json.dumps(body,ensure_ascii=False).encode()
        names={200:'OK',201:'Created',400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',409:'Conflict',413:'Payload Too Large',415:'Unsupported Media Type',429:'Too Many Requests',500:'Internal Server Error',503:'Service Unavailable'}
        start_response(f'{status} {names[status]}',headers+[('Content-Length',str(len(payload)))])
        return [payload]
