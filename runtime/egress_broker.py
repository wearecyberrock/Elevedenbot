"""Staged server-owned egress. No listener/credentials discovered at import.

Only trusted coordinator code may issue authority. Socket clients can spend a
single opaque capability, never choose a credential, destination or identity.
Admission/deployment deliberately remain disabled. Stdlib only; no owner state.
"""
import base64
import hashlib
import http.client
import json
import os
import re
import secrets
import socket
import socketserver
import struct
import subprocess
import sys
import threading
import time
import urllib.parse

MAX_REQUEST = 196608
MAX_RESPONSE = 1048576
MAX_MEDIA = 5242880
# Base64 framing of the largest permitted body, plus JSON overhead.
WIRE_MAX = 2*MAX_MEDIA
TURN_SECONDS = 20
# Each IPC write is bounded separately; allow request receipt and reply framing
# around the provider turn, without renewing the absolute response deadline.
IPC_FRAME_SECONDS = 2
MEDIA_TYPES = ('image/jpeg','image/png','image/webp','audio/ogg','audio/mpeg','audio/mp4','audio/aac',
               'audio/amr','video/mp4','video/3gpp','application/pdf')
GRAPH_NODE = r'/v[1-9][0-9]{0,2}\.[0-9]{1,2}/[0-9]{1,32}'
LOOKASIDE_PATH = r'/whatsapp_business/attachments/\?[A-Za-z0-9=&_.%-]{1,2048}'


class Denied(Exception):
    """Deliberately generic public error, with no credential/provider body."""


class DeliveryUnknown(Exception):
    """A send may have been accepted. Never retry automatically."""


def send_route(method, host, path):
    return method == 'POST' and ((host == 'graph.facebook.com' and
        re.fullmatch(GRAPH_NODE+'/messages', path)) or
        (host == 'gmail.googleapis.com' and path == '/gmail/v1/users/me/messages/send'))


def checked_response(method, host, path, result):
    """Validate transport fixtures and subprocess output at the same boundary."""
    policy = route_policy(method, host, path)
    sending = send_route(method, host, path)
    try:
        status, ctype, raw = result
        if (policy is None or type(status) is not int or type(raw) is not bytes or
                len(raw) > policy['max_bytes']):
            raise ValueError()
        if sending and 400 <= status < 500 and status != 408:
            return status, 'application/json', sanitized_error(raw)
        if not 200 <= status < 300 or ctype not in policy['content_types']:
            raise ValueError()
        if sending:
            value = json.loads(raw)
            identifier = (value['messages'][0]['id'] if host == 'graph.facebook.com' else value['id'])
            if not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 512 or 'error' in value:
                raise ValueError()
        return status, ctype, raw
    except Exception:
        if sending:
            raise DeliveryUnknown('delivery_unknown') from None
        raise Denied('egress_denied') from None


def packed(value):
    return json.dumps(value, separators=(',', ':'), allow_nan=False).encode()


def receive(sock, maximum, *, timeout=TURN_SECONDS):
    deadline = time.monotonic() + timeout
    def read(n):
        chunks = []
        while n:
            seconds = deadline - time.monotonic()
            if seconds <= 0:
                raise Denied('egress_denied')
            sock.settimeout(min(2, seconds))
            try:
                block = sock.recv(n)
            except socket.timeout:
                # A polling slice is not the frame deadline. Never resend.
                continue
            if not block:
                raise Denied('egress_denied')
            chunks.append(block); n -= len(block)
        return b''.join(chunks)
    length = struct.unpack('!I', read(4))[0]
    if not 1 <= length <= maximum:
        raise Denied('egress_denied')
    def unique(pairs):
        value = {}
        for key, item in pairs:
            if key in value:
                raise Denied('egress_denied')
            value[key] = item
        return value
    def invalid_constant(value):
        raise Denied('egress_denied')
    return json.loads(read(length), object_pairs_hook=unique, parse_constant=invalid_constant)


def transmit(sock, value, maximum, *, timeout=IPC_FRAME_SECONDS):
    raw = packed(value)
    if len(raw) > maximum:
        raise Denied('egress_denied')
    import select
    deadline = time.monotonic() + timeout
    remaining = memoryview(struct.pack('!I', len(raw)) + raw)
    while remaining:
        seconds = deadline - time.monotonic()
        if seconds <= 0 or not select.select([], [sock], [], seconds)[1]:
            raise Denied('egress_denied')
        try:
            sent = sock.send(remaining, socket.MSG_DONTWAIT)
        except (BlockingIOError, InterruptedError):
            continue
        if not sent:
            raise Denied('egress_denied')
        remaining = remaining[sent:]


def route_policy(method, host, path):
    """The only destinations egress may reach, with per-route body limits.

    report_errors: a provider rejection after a send is returned as a sanitized
    status/code so it is not mistaken for an uncertain delivery.
    """
    if not all(isinstance(v,str) for v in (method,host,path)):
        return None
    def policy(types=('application/json',), max_bytes=MAX_RESPONSE, report_errors=False):
        return {'content_types':types,'max_bytes':max_bytes,'report_errors':report_errors}
    streaming = ('application/json','text/event-stream')
    if (host,method,path) in (('api.openai.com','POST','/v1/chat/completions'),
                              ('openrouter.ai','POST','/api/v1/chat/completions'),
                              ('gmail.googleapis.com','GET','/gmail/v1/users/me/profile'),
                              ('oauth2.googleapis.com','POST','/token')):
        return policy(streaming)
    if (host,method,path) == ('gmail.googleapis.com','POST','/gmail/v1/users/me/messages/send'):
        return policy(report_errors=True)
    if host == 'graph.facebook.com':
        if method == 'GET' and re.fullmatch(GRAPH_NODE+r'\?fields=verified_name,display_phone_number,id',path):
            return policy(streaming)
        if method == 'POST' and re.fullmatch(GRAPH_NODE+'/messages',path):
            return policy(report_errors=True)
        if method == 'GET' and re.fullmatch(GRAPH_NODE,path):
            return policy()
    if (host == 'lookaside.fbsbx.com' and method == 'GET' and re.fullmatch(LOOKASIDE_PATH,path)
            and not re.search(r'%(?![A-Fa-f0-9]{2})', path)
            and not any(ord(c) < 33 or ord(c) > 126 for c in urllib.parse.unquote(path))):
        return policy(MEDIA_TYPES,MAX_MEDIA)
    return None


def sanitized_error(raw):
    """Keep only a numeric code and a short type/status word, never messages or ids."""
    out = {}
    try:
        error = json.loads(raw[:65536]).get('error')
    except Exception:
        error = None
    if isinstance(error,dict):
        if type(error.get('code')) is int and 0 <= error['code'] < 10**7:
            out['code'] = error['code']
        for key,pattern in (('type',r'[A-Za-z_]{1,40}'),('status',r'[A-Z_]{1,40}')):
            if isinstance(error.get(key),str) and re.fullmatch(pattern,error[key]):
                out[key] = error[key]
    return packed({'error':out})


class HTTPS:
    """Pinned HTTPS only. No proxy environment, redirects, retries or cookies."""
    deadline_seconds = TURN_SECONDS

    def connection(self, host):
        return http.client.HTTPSConnection(host, timeout=2)

    def __call__(self, method, host, path, headers, body, stop, *, policy=None):
        # Callers without a policy keep the original JSON/SSE, 1 MiB, 2xx-only rules.
        policy = policy or {'content_types':('application/json','text/event-stream'),
                            'max_bytes':MAX_RESPONSE,'report_errors':False}
        conn = self.connection(host)
        deadline = time.monotonic() + self.deadline_seconds
        finished = threading.Event()
        active_socket = [None]
        def interrupt():
            while not finished.wait(0.025):
                if stop.is_set() or time.monotonic() >= deadline:
                    stop.set()
                    sock = conn.sock or active_socket[0]
                    if sock is not None:
                        try:
                            sock.shutdown(socket.SHUT_RDWR)
                        except OSError:
                            pass
                    return
        watcher = threading.Thread(target=interrupt, daemon=True)
        watcher.start()
        try:
            if stop.is_set():
                raise Denied('egress_denied')
            conn.request(method, path, body=body, headers=headers)
            active_socket[0] = conn.sock
            response = conn.getresponse()
            if not 200 <= response.status < 300:
                if not policy['report_errors'] or not 400 <= response.status < 500 or response.status == 408:
                    raise Denied('egress_denied')
                return response.status, 'application/json', sanitized_error(response.read(65536))
            data = response.read(policy['max_bytes'] + 1)
            if len(data) > policy['max_bytes'] or stop.is_set() or time.monotonic() >= deadline:
                raise Denied('egress_denied')
            content_type = response.getheader('Content-Type', '').split(';')[0].strip().lower()
            if content_type not in policy['content_types']:
                raise Denied('egress_denied')
            if send_route(method, host, path):
                return checked_response(method, host, path, (response.status, content_type, data))
            return response.status, content_type, data
        except Exception:
            if send_route(method, host, path):
                raise DeliveryUnknown('delivery_unknown') from None
            raise Denied('egress_denied') from None
        finally:
            finished.set()
            conn.close()
            watcher.join(0.1)


class Authority:
    def __init__(self, *, check, sender=None, oauth_app=None):
        # Mandatory callback re-resolves canonical scope/session/revision. A
        # fixture callback does not establish deployment authority integration.
        if not callable(check):
            raise ValueError('Canonical authority callback required')
        self.check = check
        self.oauth_app = None
        if oauth_app is not None:
            if type(oauth_app) is not dict or set(oauth_app) != {'client_id','client_secret','redirect_uri'}:
                raise ValueError('Separate operator OAuth app required')
            if any(not isinstance(v,str) or not 1 <= len(v) <= 8192 or any(ord(c)<33 or ord(c)>126 for c in v)
                   for v in oauth_app.values()):
                raise ValueError('Invalid operator OAuth app')
            url = urllib.parse.urlsplit(oauth_app['redirect_uri'])
            if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment:
                raise ValueError('Pinned HTTPS callback required')
            self.oauth_app = dict(oauth_app)
        self.sender = sender if sender is not None else BoundedHTTPS()
        self.lock = threading.RLock()
        self.grants = {}
        self.slots = threading.BoundedSemaphore(4)

    def issue(self, scope, operation, credential, *, expected, ttl=30):
        required = {'tenant_id','user_id','account_id','context_id','request_id','revision'}
        if (type(scope) is not dict or set(scope) != required or any(
                not isinstance(v, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', v)
                for v in scope.values()) or not 0 < ttl <= 30):
            raise Denied('egress_denied')
        scope = json.loads(packed(scope))
        if not self.check(scope) or operation not in ('inference','cloud_profile','gmail_profile','oauth_exchange',
                'cloud_send','cloud_media_meta','cloud_media_download','gmail_send','gmail_refresh'):
            raise Denied('egress_denied')
        if operation == 'inference' and (type(credential) is not dict or set(credential) != {'provider','model','key'}
                or credential['provider'] not in ('openai','openrouter')
                or not isinstance(credential['model'], str)
                or not re.fullmatch(r'[A-Za-z0-9_.:/-]{1,128}', credential['model'])
                or not isinstance(credential['key'], str) or not 1 <= len(credential['key']) <= 8192
                or any(ord(c) < 33 or ord(c) > 126 for c in credential['key'])):
            raise Denied('egress_denied')
        if operation in ('cloud_profile','cloud_send','cloud_media_meta'):
            if (type(credential) is not dict or set(credential) != {'access_token','phone_number_id','graph_version'}
                    or not re.fullmatch(r'[0-9]{1,32}',credential.get('phone_number_id',''))
                    or not re.fullmatch(r'v[1-9][0-9]{0,2}\.[0-9]{1,2}',credential.get('graph_version',''))):
                raise Denied('egress_denied')
        if operation in ('gmail_profile','gmail_send','cloud_media_download') and (
                type(credential) is not dict or set(credential) != {'access_token'}):
            raise Denied('egress_denied')
        if operation == 'gmail_refresh' and (type(credential) is not dict or set(credential) != {'refresh_token'}
                or self.oauth_app is None or expected != {}):
            raise Denied('egress_denied')
        if operation not in ('inference','oauth_exchange'):
            value = credential['refresh_token' if operation == 'gmail_refresh' else 'access_token']
            if not isinstance(value,str) or not 1 <= len(value) <= 16384 or any(ord(c)<33 or ord(c)>126 for c in value):
                raise Denied('egress_denied')
        if operation == 'cloud_send' and (type(expected) is not dict or set(expected) != {'to','text'}
                or not isinstance(expected['to'],str) or not re.fullmatch(r'[1-9][0-9]{6,14}',expected['to'])
                or not isinstance(expected['text'],str) or not 1 <= len(expected['text']) <= 4096):
            raise Denied('egress_denied')
        if operation == 'cloud_media_meta' and (type(expected) is not dict or set(expected) != {'media_id'}
                or not isinstance(expected['media_id'],str) or not re.fullmatch(r'[0-9]{1,32}',expected['media_id'])):
            raise Denied('egress_denied')
        if operation == 'cloud_media_download':
            if type(expected) is not dict or set(expected) != {'url'} or not isinstance(expected['url'],str):
                raise Denied('egress_denied')
            if (not expected['url'].startswith('https://lookaside.fbsbx.com/') or '#' in expected['url']
                    or any(ord(c) < 33 or ord(c) > 126 for c in expected['url'])):
                raise Denied('egress_denied')
            url = urllib.parse.urlsplit(expected['url'])
            if (url.scheme != 'https' or url.netloc != 'lookaside.fbsbx.com' or url.fragment
                    or route_policy('GET',url.netloc,url.path+'?'+url.query) is None):
                raise Denied('egress_denied')
        if operation == 'gmail_send' and (type(expected) is not dict or set(expected) != {'raw'}
                or not isinstance(expected['raw'],str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100000}={0,2}',expected['raw'])):
            raise Denied('egress_denied')
        if operation == 'gmail_send':
            try:
                raw = expected['raw']
                decoded = base64.b64decode(raw.rstrip('=') + '='*((-len(raw.rstrip('='))) % 4), altchars=b'-_', validate=True)
                canonical = base64.urlsafe_b64encode(decoded).decode()
                if raw not in (canonical,canonical.rstrip('=')):
                    raise ValueError()
            except Exception:
                raise Denied('egress_denied') from None
        if operation == 'oauth_exchange' and (credential != {} or self.oauth_app is None
                or type(expected) is not dict or set(expected) != {'code'}
                or not isinstance(expected['code'],str) or not 1 <= len(expected['code']) <= 8192
                or any(ord(c)<33 or ord(c)>126 for c in expected['code'])):
            raise Denied('egress_denied')
        token = secrets.token_urlsafe(32)
        entry = dict(scope=scope, operation=operation, credential=dict(credential),
                     expected=json.loads(packed(expected)), expires=time.monotonic()+ttl,
                     state='issued', stop=threading.Event())
        with self.lock:
            self.grants = {k:v for k,v in self.grants.items() if v['expires'] > time.monotonic()}
            if len(self.grants) >= 128:
                raise Denied('egress_denied')
            self.grants[hashlib.sha256(token.encode()).digest()] = entry
        return token

    def cancel(self, scope):
        """Trusted coordinator only; exact canonical request, not a name match."""
        with self.lock:
            for entry in self.grants.values():
                if entry['scope'] == scope:
                    entry['stop'].set()
                    if entry['state'] == 'issued':
                        entry['state'] = 'cancelled'
                        entry['credential'] = None

    def exchange(self, token, payload):
        if not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            raise Denied('egress_denied')
        with self.lock:
            entry = self.grants.get(hashlib.sha256(token.encode()).digest())
            if (not entry or entry['state'] != 'issued' or entry['expires'] <= time.monotonic()
                    or not self.check(dict(entry['scope']))):
                raise Denied('egress_denied')
            entry['state'] = 'running'
        dispatched = False
        try:
            credential = entry['credential']
            if not isinstance(payload, dict) or len(packed(payload)) > 131072:
                raise Denied('egress_denied')
            if entry['operation'] != 'inference':
                method,host,path,headers,body = self.connector_route(entry,payload)
            else:
                method,host,path,headers,body = self.inference_route(entry,payload)
            if not self.slots.acquire(blocking=False):
                raise Denied('egress_denied')
            finished = threading.Event()
            def revalidate():
                while not finished.wait(0.05):
                    try:
                        valid = self.check(dict(entry['scope'])) and entry['expires'] > time.monotonic()
                    except Exception:
                        valid = False
                    if not valid:
                        entry['stop'].set()
                        return
            watcher = threading.Thread(target=revalidate,daemon=True)
            watcher.start()
            try:
                if (entry['stop'].is_set() or entry['expires'] <= time.monotonic() or
                        not self.check(dict(entry['scope']))):
                    raise Denied('egress_denied')
                dispatched = True
                result = self.sender(method,host,path,headers,body,entry['stop'])
                result = checked_response(method,host,path,result)
            finally:
                finished.set()
                watcher.join(0.1)
                self.slots.release()
            if not self.check(dict(entry['scope'])) or entry['stop'].is_set() or entry['expires'] <= time.monotonic():
                raise Denied('egress_denied')
            return result
        except Exception:
            if dispatched and entry['operation'] in ('cloud_send','gmail_send'):
                raise DeliveryUnknown('delivery_unknown') from None
            raise Denied('egress_denied') from None
        finally:
            with self.lock:
                entry['state'] = 'spent'
                entry['credential'] = None

    def inference_route(self, entry, payload):
        credential = entry['credential']
        allowed = {'model','messages','max_tokens','stream','stream_options','reasoning_effort'}
        if (set(payload)-allowed or payload.get('model') != credential['model']
                or type(payload.get('max_tokens')) is not int or not 1 <= payload['max_tokens'] <= 512
                or type(payload.get('stream')) is not bool
                or ('reasoning_effort' in payload and payload['reasoning_effort'] not in ('low','medium','high'))
                or ('stream_options' in payload and (payload['stream'] is not True
                    or payload['stream_options'] != {'include_usage':True}))):
            raise Denied('egress_denied')
        messages = payload.get('messages')
        expected = entry['expected']
        if (not isinstance(messages, list) or not 2 <= len(messages) <= 34
                or any(type(m) is not dict or set(m) != {'role','content'}
                       or not isinstance(m['content'], str) for m in messages)
                or messages[0]['role'] != 'system' or len(messages[0]['content']) > 65536
                or messages[1:] != expected['history'] + [{'role':'user','content':expected['prompt']}]):
            raise Denied('egress_denied')
        # The worker may add runtime metadata. It is not authoritative model
        # context: replace its system string with the immutable issuer context.
        payload = dict(payload,messages=[{'role':'system','content':
            'You run on Hermes Agent by Nous Research.\n\n'+expected.get('context_text','')}]+messages[1:])
        host, path = {'openai':('api.openai.com','/v1/chat/completions'),
                      'openrouter':('openrouter.ai','/api/v1/chat/completions')}[credential['provider']]
        return 'POST',host,path,{'Authorization':'Bearer '+credential['key'],
            'Content-Type':'application/json','Accept':'application/json'},packed(payload)

    def connector_route(self, entry, payload):
        credential = entry['credential']
        headers = {'Accept':'application/json'}
        method,body = 'GET',None
        if entry['operation'] == 'cloud_profile':
            host = 'graph.facebook.com'
            path = '/'+credential['graph_version']+'/'+credential['phone_number_id']+'?fields=verified_name,display_phone_number,id'
            headers['Authorization'] = 'Bearer '+credential['access_token']
        elif entry['operation'] == 'gmail_profile':
            host,path = 'gmail.googleapis.com','/gmail/v1/users/me/profile'
            headers['Authorization'] = 'Bearer '+credential['access_token']
        elif entry['operation'] in ('cloud_send','cloud_media_meta','cloud_media_download','gmail_send','gmail_refresh'):
            return self.delivery_route(entry,payload,headers)
        else:
            method,host,path = 'POST','oauth2.googleapis.com','/token'
            body = urllib.parse.urlencode(self.oauth_app | {'code':entry['expected']['code'],
                'grant_type':'authorization_code'}).encode()
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        wanted = {'method':method,'host':host,'path':path,
                  'body':{'code':entry['expected']['code']} if entry['operation']=='oauth_exchange' else None}
        if payload != wanted:
            raise Denied('egress_denied')
        return method,host,path,headers,body

    def delivery_route(self, entry, payload, headers):
        credential, expected, operation = entry['credential'], entry['expected'], entry['operation']
        body = None
        if operation == 'cloud_send':
            method,host = 'POST','graph.facebook.com'
            path = '/'+credential['graph_version']+'/'+credential['phone_number_id']+'/messages'
            body = packed({'messaging_product':'whatsapp','recipient_type':'individual','to':expected['to'],
                           'type':'text','text':{'preview_url':False,'body':expected['text']}})
            headers['Content-Type'] = 'application/json'
        elif operation == 'cloud_media_meta':
            method,host,path = 'GET','graph.facebook.com','/'+credential['graph_version']+'/'+expected['media_id']
        elif operation == 'cloud_media_download':
            url = urllib.parse.urlsplit(expected['url'])
            method,host,path = 'GET',url.netloc,url.path+'?'+url.query
        elif operation == 'gmail_send':
            method,host,path = 'POST','gmail.googleapis.com','/gmail/v1/users/me/messages/send'
            body = packed({'raw':expected['raw']})
            headers['Content-Type'] = 'application/json'
        else:
            method,host,path = 'POST','oauth2.googleapis.com','/token'
            body = urllib.parse.urlencode({'client_id':self.oauth_app['client_id'],
                'client_secret':self.oauth_app['client_secret'],'refresh_token':credential['refresh_token'],
                'grant_type':'refresh_token'}).encode()
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        if operation != 'gmail_refresh':
            headers['Authorization'] = 'Bearer '+credential['access_token']
        wanted = {'method':method,'host':host,'path':path,'body':expected or None}
        if payload != wanted or route_policy(method,host,path) is None:
            raise Denied('egress_denied')
        return method,host,path,headers,body


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            uid = struct.unpack('3i', self.request.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
            if uid not in self.server.peer_uids:
                raise Denied('egress_denied')
            value = receive(self.request, MAX_REQUEST)
            if type(value) is not dict or set(value) != {'grant','payload'}:
                raise Denied('egress_denied')
            status, content_type, raw = self.server.authority.exchange(value['grant'], value['payload'])
            transmit(self.request, {'status':status,'content_type':content_type,
                                   'data':base64.b64encode(raw).decode()}, WIRE_MAX)
        except DeliveryUnknown:
            transmit(self.request, {'error':'delivery_unknown'}, MAX_REQUEST)
        except Exception:
            try:
                transmit(self.request, {'error':'egress_denied'}, MAX_REQUEST)
            except OSError:
                pass


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True
    request_queue_size = 8

    def __init__(self, path, authority, *, peer_uids):
        self.authority = authority
        self.peer_uids = frozenset(peer_uids)
        self.handlers = threading.BoundedSemaphore(8)
        super().__init__(path, Handler)
        os.chmod(path, 0o600)

    def process_request(self, request, address):
        if not self.handlers.acquire(blocking=False):
            request.close()
            return
        try:
            super().process_request(request, address)
        except BaseException:
            self.handlers.release()
            raise

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.handlers.release()


class Client:
    def __init__(self, path, grant):
        self.path = path
        self.grant = grant

    def exchange(self, payload):
        try:
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
                conn.settimeout(2)
                conn.connect(self.path)
                transmit(conn, {'grant':self.grant, 'payload':payload}, MAX_REQUEST)
                value = receive(conn, WIRE_MAX, timeout=TURN_SECONDS + 2*IPC_FRAME_SECONDS)
            if value == {'error':'delivery_unknown'}:
                raise DeliveryUnknown('delivery_unknown')
            if type(value) is not dict or set(value) != {'status','content_type','data'}:
                raise Denied('egress_denied')
            raw = base64.b64decode(value['data'], validate=True)
            if len(raw) > MAX_MEDIA:
                raise Denied('egress_denied')
            if 'method' not in payload:
                if len(raw) > MAX_RESPONSE or value['content_type'] not in ('application/json','text/event-stream') or not 200 <= value['status'] < 300:
                    raise Denied('egress_denied')
                return value['status'],value['content_type'],raw
            return checked_response(payload.get('method'),payload.get('host'),payload.get('path'),
                                    (value['status'], value['content_type'], raw))
        except DeliveryUnknown:
            raise
        except Exception:
            # Lost/malformed IPC after spending a send capability is ambiguous.
            if isinstance(payload, dict) and send_route(payload.get('method'),payload.get('host'),payload.get('path')):
                raise DeliveryUnknown('delivery_unknown') from None
            raise Denied('egress_denied') from None


def relay(client):
    """Trusted container-local SDK adapter. Bounded/buffered SSE, not live streaming."""
    import hmac
    from http.server import BaseHTTPRequestHandler, HTTPServer
    class Relay(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(2)

        def do_POST(self):
            try:
                if (self.path != '/v1/chat/completions'
                        or not hmac.compare_digest(self.headers.get('Authorization',''), 'Bearer '+client.grant)
                        or len(self.headers.get_all('Content-Length',[])) != 1
                        or self.headers.get('Transfer-Encoding') is not None):
                    raise Denied('egress_denied')
                length = int(self.headers['Content-Length'])
                if not 1 <= length <= 131072:
                    raise Denied('egress_denied')
                status, content_type, raw = client.exchange(json.loads(self.rfile.read(length)))
            except Exception:
                status, content_type, raw = 403, 'application/json', b'{"error":"egress_denied"}'
            self.send_response(status)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length',str(len(raw)))
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(raw)
    return HTTPServer(('127.0.0.1',0), Relay)


class BoundedHTTPS:
    """Killable stdlib network subprocess, including blocked DNS resolution.

    Keys travel only through private stdin, never argv/environment/logs. Process
    CPU/address-space/fd/core limits are set before network I/O. Caller provides
    no executable, URL, proxy, CA override or redirect policy.
    """
    deadline_seconds = TURN_SECONDS
    active_children = 0
    counter_lock = threading.Lock()

    def command(self):
        return [sys.executable,'-I','-B',os.path.abspath(__file__),'--https-child']

    def __call__(self, method, host, path, headers, body, stop):
        process = subprocess.Popen(self.command(),stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,env={'PATH':'/usr/bin:/bin','HOME':'/nonexistent',
            'PYTHONDONTWRITEBYTECODE':'1'},start_new_session=True,close_fds=True)
        with type(self).counter_lock:type(self).active_children += 1
        deadline = time.monotonic()+self.deadline_seconds
        data = packed({'method':method,'host':host,'path':path,'headers':headers,
                       'body':base64.b64encode(body).decode() if body is not None else None})
        try:
            first = True
            while True:
                if stop.is_set() or time.monotonic() >= deadline:
                    raise Denied('egress_denied')
                try:
                    raw,_ = process.communicate(input=data if first else None,timeout=0.05)
                    break
                except subprocess.TimeoutExpired:
                    first = False
            if process.returncode != 0 or len(raw)>WIRE_MAX:
                raise Denied('egress_denied')
            value = json.loads(raw)
            body = base64.b64decode(value['data'],validate=True)
            policy = route_policy(method,host,path)
            if policy is None or len(body)>policy['max_bytes']:raise Denied('egress_denied')
            return checked_response(method,host,path,(value['status'],value['content_type'],body))
        except Exception:
            if send_route(method,host,path):
                raise DeliveryUnknown('delivery_unknown') from None
            raise Denied('egress_denied') from None
        finally:
            if process.poll() is None:process.kill()
            process.communicate(timeout=2)
            with type(self).counter_lock:type(self).active_children -= 1


def https_child():
    import resource
    resource.setrlimit(resource.RLIMIT_AS,(268435456,268435456))
    resource.setrlimit(resource.RLIMIT_CPU,(3,3))
    resource.setrlimit(resource.RLIMIT_NOFILE,(64,64))
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    value = json.loads(sys.stdin.buffer.read(MAX_REQUEST+1))
    host,path,method = value['host'],value['path'],value['method']
    policy = route_policy(method,host,path)
    if policy is None:raise Denied('egress_denied')
    body = base64.b64decode(value['body'],validate=True) if value['body'] is not None else None
    status,content_type,raw = HTTPS()(method,host,path,value['headers'],body,threading.Event(),policy=policy)
    sys.stdout.buffer.write(packed({'status':status,'content_type':content_type,'data':base64.b64encode(raw).decode()}))


if __name__ == '__main__':
    if sys.argv[1:] != ['--https-child']:
        raise SystemExit(2)
    try:
        https_child()
    except Exception:
        raise SystemExit(1)
