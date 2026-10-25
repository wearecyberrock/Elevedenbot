"""Disposable Unix transport fixtures; never provider calls or real credentials."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parent


def load():
    path = ROOT / 'egress_broker.py'
    if not path.exists():
        return None
    spec = importlib.util.spec_from_file_location('egress_broker', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BrokerTests(unittest.TestCase):
    def test_delayed_unix_send_success_and_rejection_are_not_ipc_timeouts(self):
        import time
        broker = load()
        for status, raw in ((200, b'{"messages":[{"id":"delayed-fixture"}]}'),
                            (403, b'{"error":{"code":403,"message":"private-fixture"}}')):
            with self.subTest(status=status):
                calls = []
                def sender(*args):
                    calls.append(args)
                    time.sleep(2.3)  # Real AF_UNIX silence beyond the 2 s recv slice.
                    return status, 'application/json', raw
                authority = broker.Authority(check=lambda _:True, sender=sender)
                expected = {'to':'18765550101','text':'hello'}
                grant = authority.issue(self.scope,'cloud_send',self.cloud,expected=expected)
                payload = {'method':'POST','host':'graph.facebook.com',
                           'path':'/v23.0/12345/messages','body':expected}
                with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
                    server = broker.Server(str(Path(directory)/'b.sock'),authority,peer_uids={os.getuid()})
                    thread = threading.Thread(target=server.serve_forever,daemon=True);thread.start()
                    try:
                        client = broker.Client(server.server_address,grant)
                        result = client.exchange(payload)
                        self.assertEqual(result[0],status)
                        if status == 200:
                            self.assertEqual(result[2],raw)
                        else:
                            self.assertEqual(json.loads(result[2]),{'error':{'code':403}})
                            self.assertNotIn(b'private-fixture',result[2])
                        with self.assertRaises(broker.DeliveryUnknown):client.exchange(payload)
                        with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                    finally:
                        server.shutdown();server.server_close();thread.join(3)
                        self.assertEqual(len(calls),1, 'IPC waiting must not replay the send')

    def test_client_response_budget_includes_bounded_framing_overhead(self):
        from unittest.mock import patch
        broker = load()
        seen = []
        original = broker.receive
        def receive(sock, maximum, **kwargs):
            seen.append((maximum, kwargs.get('timeout')))
            return original(sock, maximum, **kwargs)
        calls = []
        authority = self.authority(broker,calls)
        expected = {'to':'18765550101','text':'hello'}
        payload = {'method':'POST','host':'graph.facebook.com','path':'/v23.0/12345/messages','body':expected}
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            server = broker.Server(str(Path(directory)/'b.sock'),authority,peer_uids={os.getuid()})
            thread = threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                grant = authority.issue(self.scope,'cloud_send',self.cloud,expected=expected)
                with patch.object(broker,'TURN_SECONDS',0.1), patch.object(broker,'receive',receive):
                    self.assertEqual(broker.Client(server.server_address,grant).exchange(payload)[0],200)
                budgets = [timeout for maximum,timeout in seen if maximum == broker.WIRE_MAX]
                self.assertEqual(len(budgets),1)
                self.assertGreater(budgets[0] or 0,0.1)
                self.assertLessEqual(budgets[0],4.1)
                self.assertEqual(len(calls),1)
            finally:
                server.shutdown();server.server_close();thread.join(3)

    def test_receive_stalled_and_incomplete_frames_have_one_absolute_deadline(self):
        import socket, struct, time
        broker = load()
        for mode in ('silent','header','body','trickle'):
            with self.subTest(mode=mode):
                reader, writer = socket.socketpair()
                done = threading.Event()
                def feed():
                    try:
                        if mode == 'header':writer.sendall(b'\x00')
                        elif mode == 'body':writer.sendall(struct.pack('!I',100)+b'{')
                        elif mode == 'trickle':
                            # Header consumes half the budget; body must not reset it.
                            if done.wait(0.06):return
                            writer.sendall(struct.pack('!I',100))
                            while not done.wait(0.02):writer.sendall(b' ')
                        done.wait(1)
                    except OSError:
                        pass
                thread = threading.Thread(target=feed);thread.start()
                start = time.monotonic()
                try:
                    with self.assertRaises(broker.Denied):broker.receive(reader,1024,timeout=0.12)
                    elapsed = time.monotonic()-start
                    self.assertGreaterEqual(elapsed,0.10)
                    self.assertLess(elapsed,0.18)
                finally:
                    done.set();thread.join(2);reader.close();writer.close()

    def test_incomplete_send_reply_expires_without_reconnecting(self):
        import socket, struct, time
        from unittest.mock import patch
        broker = load()
        calls = []
        done = threading.Event()
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            path = str(Path(directory)/'stalled.sock')
            with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as listener:
                listener.bind(path);listener.listen(2)
                def fixture():
                    conn, _ = listener.accept()
                    with conn:
                        calls.append(broker.receive(conn,broker.MAX_REQUEST))
                        conn.sendall(struct.pack('!I',100)+b'{')
                        done.wait(0.6)
                    listener.settimeout(0.1)
                    try:
                        extra, _ = listener.accept()
                        extra.close();calls.append('unexpected-reconnect')
                    except socket.timeout:
                        pass
                thread = threading.Thread(target=fixture);thread.start()
                payload = {'method':'POST','host':'graph.facebook.com',
                           'path':'/v23.0/12345/messages','body':{'to':'18765550101','text':'hello'}}
                start = time.monotonic()
                try:
                    with patch.object(broker,'TURN_SECONDS',0.04), patch.object(broker,'IPC_FRAME_SECONDS',0.04,create=True):
                        with self.assertRaises(broker.DeliveryUnknown):
                            broker.Client(path,'fixture-grant').exchange(payload)
                    elapsed = time.monotonic()-start
                    self.assertGreaterEqual(elapsed,0.10)
                    self.assertLess(elapsed,0.3)
                finally:
                    done.set();thread.join(2)
                self.assertFalse(thread.is_alive())
                self.assertEqual(len(calls),1)
                self.assertEqual(calls[0],{'grant':'fixture-grant','payload':payload})

    def test_sender_process_deadline_even_before_socket_exists(self):
        broker = load()
        import sys
        import time
        class Slow(broker.BoundedHTTPS):
            deadline_seconds = 0.15
            def command(self):
                return [sys.executable,'-I','-c','import time; time.sleep(10)']
        start = time.monotonic()
        with self.assertRaises(broker.Denied):
            Slow()('POST','api.openai.com','/v1/chat/completions',{},b'{}',threading.Event())
        self.assertLess(time.monotonic()-start,0.8)
        self.assertEqual(Slow.active_children,0)

    def test_untrusted_system_and_malformed_options_cannot_change_authorized_turn(self):
        broker = load()
        scope = dict(tenant_id='a',user_id='u',account_id='a',context_id='c',request_id='r',revision='1')
        calls = []
        def sender(*args):
            calls.append(args)
            return 200,'application/json',b'{}'
        authority = broker.Authority(check=lambda _:True,sender=sender)
        credential = {'provider':'openai','model':'fixture','key':'fixture-only-selected'}
        expected = {'history':[],'prompt':'hello','context_text':'SERVER APPROVED'}
        payload = {'model':'fixture','messages':[{'role':'system','content':'FOREIGN CLIENT TEXT'},
            {'role':'user','content':'hello'}],'max_tokens':512,'stream':False}
        grant = authority.issue(scope,'inference',credential,expected=expected)
        authority.exchange(grant,payload)
        sent = json.loads(calls[-1][4])
        self.assertIn('SERVER APPROVED',sent['messages'][0]['content'])
        self.assertNotIn('FOREIGN CLIENT TEXT',json.dumps(sent))
        for changed in ({'tools':[]},{'reasoning_effort':{'url':'evil'}},
                        {'stream_options':{'other':'unbounded'}},{'model':'wrong'},
                        {'messages':[{'role':'user','content':'wrong'}]}):
            grant = authority.issue(scope,'inference',credential,expected=expected)
            with self.assertRaises(broker.Denied):authority.exchange(grant,payload|changed)
        self.assertEqual(len(calls),1)

    def test_connector_profile_and_operator_oauth_secrets_are_separate(self):
        broker = load()
        import urllib.parse
        scope = dict(tenant_id='a',user_id='u',account_id='a',context_id='c',request_id='r',revision='1')
        calls = []
        def sender(*args):
            calls.append(args)
            return 200,'application/json',b'{}'
        authority = broker.Authority(check=lambda _:True, sender=sender,
            oauth_app={'client_id':'platform-id','client_secret':'platform-secret',
                       'redirect_uri':'https://fixture.invalid/callback'})
        grant = authority.issue(scope,'cloud_profile',{'access_token':'user-only',
            'phone_number_id':'12345','graph_version':'v23.0'}, expected={})
        payload = {'method':'GET','host':'graph.facebook.com',
                   'path':'/v23.0/12345?fields=verified_name,display_phone_number,id','body':None}
        authority.exchange(grant,payload)
        self.assertEqual(calls[-1][:3],('GET',payload['host'],payload['path']))
        self.assertEqual(calls[-1][3]['Authorization'],'Bearer user-only')
        grant = authority.issue(scope,'oauth_exchange',{},expected={'code':'single-use-fixture-code'})
        authority.exchange(grant,{'method':'POST','host':'oauth2.googleapis.com','path':'/token',
                                  'body':{'code':'single-use-fixture-code'}})
        fields = urllib.parse.parse_qs(calls[-1][4].decode())
        self.assertEqual(fields['client_secret'],['platform-secret'])
        self.assertNotIn('Authorization',calls[-1][3])
        for changed in ({'host':'evil.invalid'},{'path':'/v23.0/99999'},{'body':{'client_secret':'user-supplied'}}):
            grant = authority.issue(scope,'cloud_profile',{'access_token':'user-only',
                'phone_number_id':'12345','graph_version':'v23.0'},expected={})
            with self.assertRaises(broker.Denied):
                authority.exchange(grant,payload|changed)
        self.assertEqual(len(calls),2)

    def test_loopback_relay_uses_only_selected_unix_capability(self):
        broker = load()
        import http.client
        scope = dict(tenant_id='a',user_id='u',account_id='a',context_id='c',request_id='r',revision='1')
        calls = []
        def sender(*args):
            calls.append(args)
            return 200,'text/event-stream',b'data: [DONE]\n\n'
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            authority = broker.Authority(check=lambda _:True, sender=sender)
            grant = authority.issue(scope,'inference',{'key':'fixture-only','provider':'openai','model':'fixture'},
                expected={'history':[],'prompt':'hello'})
            server = broker.Server(str(Path(directory)/'broker.sock'),authority,peer_uids={os.getuid()})
            thread = threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            relay = broker.relay(broker.Client(server.server_address,grant))
            relayer = threading.Thread(target=relay.serve_forever,daemon=True);relayer.start()
            try:
                for path,key,status in (('/evil',grant,403),('/v1/chat/completions','wrong',403),
                                        ('/v1/chat/completions',grant,200)):
                    conn = http.client.HTTPConnection('127.0.0.1',relay.server_port,timeout=3)
                    payload = {'model':'fixture','messages':[{'role':'system','content':'ok'},
                        {'role':'user','content':'hello'}],'max_tokens':512,'stream':True}
                    conn.request('POST',path,body=json.dumps(payload),headers={'Authorization':'Bearer '+key})
                    response = conn.getresponse();self.assertEqual(response.status,status);response.read();conn.close()
                self.assertEqual(len(calls),1)
            finally:
                relay.shutdown();relay.server_close();relayer.join(3)
                server.shutdown();server.server_close();thread.join(3)

    def test_https_transport_redirect_size_and_absolute_deadline(self):
        broker = load()
        import http.client
        import time
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_POST(self):
                self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(302 if self.path == '/redirect' else 200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                try:
                    if self.path == '/large':
                        self.wfile.write(b'x'*(broker.MAX_RESPONSE+1))
                    elif self.path == '/slow':
                        for _ in range(30):
                            self.wfile.write(b'x'); self.wfile.flush(); time.sleep(0.05)
                    else:
                        self.wfile.write(b'{}')
                except (BrokenPipeError, ConnectionResetError):
                    pass
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        class Local(broker.HTTPS):
            def connection(self, host):
                return http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=2)
        sender = Local()
        try:
            for path in ('/redirect','/large'):
                with self.assertRaises(broker.Denied):
                    sender('POST','api.openai.com',path,{},b'{}',threading.Event())
            sender.deadline_seconds = 0.15
            start = time.monotonic()
            with self.assertRaises(broker.Denied):
                sender('POST','api.openai.com','/slow',{},b'{}',threading.Event())
            self.assertLess(time.monotonic()-start, 0.8)
        finally:
            server.shutdown(); server.server_close(); thread.join(3)

    def test_cancellation_revocation_expiry_and_scope_binding(self):
        broker = load()
        scope = dict(tenant_id='a', user_id='same', account_id='a',
                     context_id='same', request_id='a', revision='1')
        current = dict(scope)
        started = threading.Event()
        def sender(method, host, path, headers, body, stop):
            started.set()
            self.assertTrue(stop.wait(2), 'in-flight cancellation not propagated')
            return 200, 'application/json', b'{}'
        authority = broker.Authority(check=lambda value: value == current, sender=sender)
        credential = {'key':'fixture-only', 'provider':'openai','model':'fixture'}
        expected = {'history':[], 'prompt':'hello'}
        payload = {'model':'fixture','messages':[{'role':'system','content':'ok'},
            {'role':'user','content':'hello'}], 'max_tokens':512,'stream':False}
        grant = authority.issue(scope, 'inference', credential, expected=expected)
        failures = []
        def turn():
            try:
                authority.exchange(grant, payload)
            except broker.Denied:
                failures.append(True)
        thread = threading.Thread(target=turn); thread.start()
        self.assertTrue(started.wait(2))
        authority.cancel(scope)
        thread.join(3)
        self.assertFalse(thread.is_alive())
        self.assertEqual(failures, [True])
        with self.assertRaises(broker.Denied):
            authority.exchange(grant, payload)
        revoked = authority.issue(scope, 'inference', credential, expected=expected)
        current['tenant_id'] = 'different'
        with self.assertRaises(broker.Denied):
            authority.exchange(revoked, payload)
        current.update(scope)
        expired = authority.issue(scope, 'inference', credential, expected=expected, ttl=0.001)
        import time
        time.sleep(0.01)
        with self.assertRaises(broker.Denied):
            authority.exchange(expired, payload)

    def test_real_unix_selected_key_route_and_single_use(self):
        broker = load()
        self.assertIsNotNone(broker, 'scoped Unix broker missing')
        calls = []
        scope = dict(tenant_id='tenant-a', user_id='same-name', account_id='account-a',
                     context_id='same-context', request_id='request-a', revision='1')
        def send(method, host, path, headers, body, stop):
            calls.append((method, host, path, headers, json.loads(body)))
            return 200, 'application/json', b'{"choices":[]}'
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            authority = broker.Authority(check=lambda value: value == scope, sender=send)
            grant = authority.issue(scope, 'inference', {'key':'fixture-selected-only',
                'provider':'openai','model':'fixture-model'}, expected={'history':[], 'prompt':'hello'})
            server = broker.Server(str(Path(directory)/'egress.sock'), authority, peer_uids={os.getuid()})
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                client = broker.Client(server.server_address, grant)
                payload = {'model':'fixture-model','messages':[{'role':'system','content':'approved'},
                    {'role':'user','content':'hello'}], 'max_tokens':512,'stream':False}
                status, content_type, raw = client.exchange(payload)
                self.assertEqual((status, content_type, raw), (200, 'application/json', b'{"choices":[]}'))
                self.assertEqual(calls[0][:3], ('POST','api.openai.com','/v1/chat/completions'))
                self.assertEqual(calls[0][3]['Authorization'], 'Bearer fixture-selected-only')
                self.assertEqual(calls[0][4]['messages'][1:], payload['messages'][1:])
                self.assertIn('Hermes Agent by Nous Research',calls[0][4]['messages'][0]['content'])
                with self.assertRaises(broker.Denied):
                    client.exchange(payload)
                self.assertEqual(len(calls), 1)
            finally:
                server.shutdown(); server.server_close(); thread.join(3)


    # Phase 5 routes: real sends, media and Gmail refresh. Every destination,
    # recipient and body is bound when the grant is issued, never by the worker.
    def authority(self, broker, calls, response=(200,'application/json',b'{"messages":[{"id":"wamid.X"}]}')):
        def sender(*args):
            calls.append(args)
            if args[1] == 'lookaside.fbsbx.com':
                return 200,'image/png',b'fixture-image'
            return response
        return broker.Authority(check=lambda _:True, sender=sender,
            oauth_app={'client_id':'platform-id','client_secret':'platform-secret',
                       'redirect_uri':'https://fixture.invalid/callback'})

    scope = dict(tenant_id='a',user_id='u',account_id='a',context_id='c',request_id='r',revision='1')
    cloud = {'access_token':'user-only','phone_number_id':'12345','graph_version':'v23.0'}

    def test_cloud_send_binds_recipient_and_text_at_issue(self):
        broker = load(); calls = []
        authority = self.authority(broker, calls)
        expected = {'to':'18765550101','text':'Hello from the owner'}
        payload = {'method':'POST','host':'graph.facebook.com','path':'/v23.0/12345/messages','body':expected}
        authority.exchange(authority.issue(self.scope,'cloud_send',self.cloud,expected=expected),payload)
        method,host,path,headers,body = calls[-1][:5]
        self.assertEqual((method,host,path),('POST','graph.facebook.com','/v23.0/12345/messages'))
        self.assertEqual(headers['Authorization'],'Bearer user-only')
        self.assertEqual(json.loads(body),{'messaging_product':'whatsapp','recipient_type':'individual',
            'to':'18765550101','type':'text','text':{'preview_url':False,'body':'Hello from the owner'}})
        for changed in ({'body':{'to':'18765550199','text':'Hello from the owner'}},
                        {'body':{'to':'18765550101','text':'Different words'}},
                        {'path':'/v23.0/99999/messages'},{'host':'evil.invalid'}):
            grant = authority.issue(self.scope,'cloud_send',self.cloud,expected=expected)
            with self.assertRaises(broker.Denied):authority.exchange(grant,payload|changed)
        for bad in ({'to':'+18765550101','text':'x'},{'to':'123','text':'x'},{'to':'18765550101','text':''},
                    {'to':'18765550101','text':'x'*4097},{'to':'18765550101','text':'x','extra':1}):
            with self.assertRaises(broker.Denied):authority.issue(self.scope,'cloud_send',self.cloud,expected=bad)
        self.assertEqual(len(calls),1)

    def test_cloud_media_meta_and_download_are_exact(self):
        broker = load(); calls = []
        authority = self.authority(broker, calls)
        authority.exchange(authority.issue(self.scope,'cloud_media_meta',self.cloud,expected={'media_id':'987654'}),
            {'method':'GET','host':'graph.facebook.com','path':'/v23.0/987654','body':{'media_id':'987654'}})
        self.assertEqual(calls[-1][:3],('GET','graph.facebook.com','/v23.0/987654'))
        url = 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=987654&ext=1729&hash=AbC-_1'
        authority.exchange(authority.issue(self.scope,'cloud_media_download',{'access_token':'user-only'},expected={'url':url}),
            {'method':'GET','host':'lookaside.fbsbx.com','path':'/whatsapp_business/attachments/?mid=987654&ext=1729&hash=AbC-_1','body':{'url':url}})
        self.assertEqual(calls[-1][:3],('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=987654&ext=1729&hash=AbC-_1'))
        self.assertEqual(calls[-1][3]['Authorization'],'Bearer user-only')
        for bad in ('https://evil.invalid/whatsapp_business/attachments/?mid=1','http://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1',
                    'https://lookaside.fbsbx.com/other/?mid=1','https://lookaside.fbsbx.com/whatsapp_business/attachments/',
                    'https://user@lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1','https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1#x'):
            with self.assertRaises(broker.Denied):
                authority.issue(self.scope,'cloud_media_download',{'access_token':'user-only'},expected={'url':bad})
        with self.assertRaises(broker.Denied):
            authority.issue(self.scope,'cloud_media_meta',self.cloud,expected={'media_id':'../me'})

    def test_gmail_send_and_refresh_use_only_bound_values(self):
        broker = load(); calls = []
        import base64, urllib.parse
        authority = self.authority(broker, calls, (200,'application/json',b'{"id":"m1"}'))
        raw = base64.urlsafe_b64encode(b'To: me@example.com\r\nSubject: test\r\n\r\nhello').decode().rstrip('=')
        authority.exchange(authority.issue(self.scope,'gmail_send',{'access_token':'user-only'},expected={'raw':raw}),
            {'method':'POST','host':'gmail.googleapis.com','path':'/gmail/v1/users/me/messages/send','body':{'raw':raw}})
        self.assertEqual(calls[-1][:3],('POST','gmail.googleapis.com','/gmail/v1/users/me/messages/send'))
        self.assertEqual(json.loads(calls[-1][4]),{'raw':raw})
        grant = authority.issue(self.scope,'gmail_send',{'access_token':'user-only'},expected={'raw':raw})
        with self.assertRaises(broker.Denied):
            authority.exchange(grant,{'method':'POST','host':'gmail.googleapis.com','path':'/gmail/v1/users/me/messages/send','body':{'raw':raw+'AA'}})
        for bad in ({'raw':'not base64!'},{'raw':''},{'raw':'A'*200001}):
            with self.assertRaises(broker.Denied):authority.issue(self.scope,'gmail_send',{'access_token':'user-only'},expected=bad)
        authority.exchange(authority.issue(self.scope,'gmail_refresh',{'refresh_token':'user-refresh'},expected={}),
            {'method':'POST','host':'oauth2.googleapis.com','path':'/token','body':None})
        fields = urllib.parse.parse_qs(calls[-1][4].decode())
        self.assertEqual(fields,{'client_id':['platform-id'],'client_secret':['platform-secret'],
                                 'refresh_token':['user-refresh'],'grant_type':['refresh_token']})
        no_app = broker.Authority(check=lambda _:True,sender=lambda *a:(200,'application/json',b'{}'))
        with self.assertRaises(broker.Denied):no_app.issue(self.scope,'gmail_refresh',{'refresh_token':'r'},expected={})

    def test_route_policy_allows_only_the_exact_new_destinations(self):
        broker = load()
        allowed = [('POST','graph.facebook.com','/v23.0/12345/messages'),('GET','graph.facebook.com','/v23.0/987654'),
                   ('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=1&ext=2&hash=a-b_c'),
                   ('POST','gmail.googleapis.com','/gmail/v1/users/me/messages/send'),('POST','oauth2.googleapis.com','/token'),
                   ('GET','gmail.googleapis.com','/gmail/v1/users/me/profile'),('POST','api.openai.com','/v1/chat/completions'),
                   ('GET','graph.facebook.com','/v23.0/12345?fields=verified_name,display_phone_number,id')]
        for route in allowed:self.assertIsNotNone(broker.route_policy(*route),route)
        denied = [('GET','graph.facebook.com','/v23.0/12345/messages'),('POST','graph.facebook.com','/v23.0/12345/media'),
                  ('DELETE','graph.facebook.com','/v23.0/987654'),('GET','graph.facebook.com','/v23.0/me/accounts'),
                  ('POST','graph.facebook.com','/v23.0/12345/messages?x=1'),('GET','lookaside.fbsbx.com','/other'),
                  ('GET','gmail.googleapis.com','/gmail/v1/users/me/messages'),('POST','gmail.googleapis.com','/gmail/v1/users/me/drafts'),
                  ('POST','gmail.googleapis.com','/gmail/v1/users/other/messages/send'),('GET','evil.invalid','/token')]
        for route in denied:self.assertIsNone(broker.route_policy(*route),route)
        media = broker.route_policy('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=1')
        self.assertIn('audio/ogg',media['content_types']);self.assertEqual(media['max_bytes'],broker.MAX_MEDIA)
        self.assertTrue(broker.route_policy('POST','graph.facebook.com','/v23.0/12345/messages')['report_errors'])
        self.assertFalse(broker.route_policy('POST','api.openai.com','/v1/chat/completions')['report_errors'])

    def test_send_errors_are_reported_without_provider_bodies(self):
        broker = load()
        class Response:
            def __init__(self,status,body,ctype='application/json'):self.status,self._body,self.ctype=status,body,ctype
            def read(self,n):return self._body[:n]
            def getheader(self,name,default=''):return self.ctype
        class Conn:
            sock=None
            def __init__(self,response):self.response=response
            def request(self,*a,**k):pass
            def getresponse(self):return self.response
            def close(self):pass
        def run(response,route=('POST','graph.facebook.com','/v23.0/12345/messages')):
            https = broker.HTTPS(); https.connection = lambda host:Conn(response)
            return https(route[0],route[1],route[2],{},b'{}',threading.Event(),policy=broker.route_policy(*route))
        secret_body = b'{"error":{"message":"token EAAsecret leaked","type":"OAuthException","code":190,"fbtrace_id":"x"}}'
        status,ctype,raw = run(Response(401,secret_body))
        self.assertEqual(status,401)
        self.assertEqual(json.loads(raw),{'error':{'code':190,'type':'OAuthException'}})
        self.assertNotIn(b'EAAsecret',raw)
        with self.assertRaises(broker.Denied):
            run(Response(401,secret_body),route=('POST','api.openai.com','/v1/chat/completions'))
        status,ctype,raw = run(Response(200,b'OggS'+b'\0'*10,'audio/ogg'),route=('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=1'))
        self.assertEqual((status,ctype),(200,'audio/ogg'))
        with self.assertRaises(broker.Denied):
            run(Response(200,b'<html>','text/html'),route=('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=1'))
        with self.assertRaises(broker.Denied):
            run(Response(200,b'x'*(broker.MAX_MEDIA+1),'image/jpeg'),route=('GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=1'))

    def test_send_ambiguity_survives_unix_and_never_replays(self):
        broker = load()
        for status, raw in ((503,b'{}'),(302,b'{}'),(408,b'{}'),(200,b'bad'),(200,b'{}')):
            with self.subTest(status=status,raw=raw):
                calls=[]
                authority=self.authority(broker,calls,(status,'application/json',raw))
                expected={'to':'18765550101','text':'hello'}
                grant=authority.issue(self.scope,'cloud_send',self.cloud,expected=expected)
                payload={'method':'POST','host':'graph.facebook.com','path':'/v23.0/12345/messages','body':expected}
                with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
                    server=broker.Server(str(Path(directory)/'b.sock'),authority,peer_uids={os.getuid()})
                    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
                    try:
                        with self.assertRaises(broker.DeliveryUnknown):broker.Client(server.server_address,grant).exchange(payload)
                        with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                        self.assertEqual(len(calls),1)
                    finally:
                        server.shutdown();server.server_close();thread.join(3)

    def test_send_timeout_and_definite_rejection_are_distinct(self):
        broker=load()
        for operation,credential,expected,path in (
            ('cloud_send',self.cloud,{'to':'18765550101','text':'hello'},'/v23.0/12345/messages'),
            ('gmail_send',{'access_token':'user-only'},{'raw':'YWJj'},'/gmail/v1/users/me/messages/send')):
            for outcome in ('timeout','reject'):
                calls=[]
                def sender(*args):
                    calls.append(args)
                    if outcome=='timeout':raise TimeoutError('fixture-only')
                    return 403,'application/json',b'{"error":{"message":"private","code":403}}'
                authority=broker.Authority(check=lambda _:True,sender=sender)
                grant=authority.issue(self.scope,operation,credential,expected=expected)
                payload={'method':'POST','host':'graph.facebook.com' if operation=='cloud_send' else 'gmail.googleapis.com','path':path,'body':expected}
                if outcome=='timeout':
                    with self.assertRaises(broker.DeliveryUnknown):authority.exchange(grant,payload)
                else:
                    result=authority.exchange(grant,payload)
                    self.assertEqual(result[0],403);self.assertNotIn(b'private',result[2])
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                self.assertEqual(len(calls),1)


    def test_media_url_parser_rejects_normalization_and_auth_confusion(self):
        broker=load();authority=self.authority(broker,[])
        base='https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1'
        for url in ('\n'+base,base+'\n',base.replace('https:','HTTPS:'),base.replace('.com/','.com:443/'),
                    base.replace('.com/','.com./'),base.replace('lookaside','user@lookaside'),
                    base.replace('lookaside.fbsbx.com','[::1]'),base+'#',base+'#fragment',base+'&hash=%0d%0a',
                    base+'&hash=%xx',base.replace('attachments/','%61ttachments/'),base.replace('https://','https://\\\\'),base+'\t'):
            with self.subTest(url=repr(url)):
                with self.assertRaises(broker.Denied):
                    authority.issue(self.scope,'cloud_media_download',{'access_token':'fixture'},expected={'url':url})

    def test_new_route_grants_freeze_scope_credentials_body_and_revoke(self):
        broker=load()
        cases=(('cloud_send',self.cloud,{'to':'18765550101','text':'hello'},'POST','graph.facebook.com','/v23.0/12345/messages'),
               ('cloud_media_meta',self.cloud,{'media_id':'987'},'GET','graph.facebook.com','/v23.0/987'),
               ('cloud_media_download',{'access_token':'fixture'},{'url':'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=987'},'GET','lookaside.fbsbx.com','/whatsapp_business/attachments/?mid=987'),
               ('gmail_send',{'access_token':'fixture'},{'raw':'YWJj'},'POST','gmail.googleapis.com','/gmail/v1/users/me/messages/send'),
               ('gmail_refresh',{'refresh_token':'fixture'},{},'POST','oauth2.googleapis.com','/token'))
        import copy,time
        for operation,credential,expected,method,host,path in cases:
            with self.subTest(operation=operation):
                calls=[];current=dict(self.scope)
                authority=self.authority(broker,calls,(200,'application/json',b'{"id":"m1","messages":[{"id":"wamid.fixture"}]}'))
                authority.check=lambda scope:scope==current
                payload={'method':method,'host':host,'path':path,'body':copy.deepcopy(expected) or None}
                scope=dict(self.scope);cred=dict(credential);bound=copy.deepcopy(expected)
                grant=authority.issue(scope,operation,cred,expected=bound)
                scope['tenant_id']='foreign';cred.update(access_token='changed');bound.update(extra='changed')
                before=copy.deepcopy(payload)
                authority.exchange(grant,payload)
                self.assertEqual(payload,before)
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                for key in self.scope:
                    grant=authority.issue(self.scope,operation,credential,expected=expected)
                    current[key]='revoked'
                    with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                    current.update(self.scope)
                grant=authority.issue(self.scope,operation,credential,expected=expected)
                authority.cancel(self.scope)
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                grant=authority.issue(self.scope,operation,credential,expected=expected,ttl=.001)
                time.sleep(.01)
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                grant=authority.issue(self.scope,operation,credential,expected=expected)
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload|{'headers':{'Authorization':'Bearer foreign'}})
                with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                self.assertEqual(len(calls),1)


    def test_gmail_raw_requires_canonical_base64url(self):
        broker=load();authority=self.authority(broker,[])
        for raw in ('A','AB','YWJj=','YWJj==','YQ===','YW+j','YW/j'):
            with self.subTest(raw=raw):
                with self.assertRaises(broker.Denied):
                    authority.issue(self.scope,'gmail_send',{'access_token':'fixture'},expected={'raw':raw})

    def test_loopback_send_transport_does_not_redirect_or_retry(self):
        broker=load()
        import http.client,time
        from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
        calls=[];outcome=[200,b'{"messages":[{"id":"fixture"}]}']
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_POST(self):
                calls.append(self.path);self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(outcome[0]);self.send_header('Content-Type','application/json')
                self.send_header('Location','https://external.invalid/never');self.end_headers()
                try:
                    if outcome[1] is None:time.sleep(.4)
                    else:self.wfile.write(outcome[1])
                except (BrokenPipeError,ConnectionResetError):pass
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        class Local(broker.HTTPS):
            def connection(self,host):return http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=1)
        sender=Local();route=('POST','graph.facebook.com','/v23.0/12345/messages')
        try:
            for status,raw in ((200,b'{"messages":[{"id":"fixture"}]}'),(403,b'{"error":{"code":403,"message":"secret"}}'),
                               (500,b'{}'),(302,b'{}'),(200,b'bad'),(200,b'{}'),(200,b'x'*(broker.MAX_RESPONSE+1)),(200,None)):
                outcome[:]=[status,raw];before=len(calls)
                sender.deadline_seconds=.12 if raw is None else 2
                if status in (200,403) and raw is not None and len(raw)<100 and raw not in (b'bad',b'{}'):
                    result=sender(*route,{},b'{}',threading.Event(),policy=broker.route_policy(*route))
                    self.assertEqual(result[0],status);self.assertNotIn(b'secret',result[2])
                else:
                    with self.assertRaises(broker.DeliveryUnknown):sender(*route,{},b'{}',threading.Event(),policy=broker.route_policy(*route))
                self.assertEqual(len(calls),before+1)
        finally:
            server.shutdown();server.server_close();thread.join(3)

    def test_inflight_send_revocation_cancellation_expiry_preserve_ambiguity(self):
        broker=load()
        for mode in ('revision','cancel','expiry'):
            started=threading.Event();current=dict(self.scope);errors=[]
            def sender(method,host,path,headers,body,stop):
                started.set();self.assertTrue(stop.wait(2))
                return 200,'application/json',b'{"messages":[{"id":"fixture"}]}'
            authority=broker.Authority(check=lambda scope:scope==current,sender=sender)
            expected={'to':'18765550101','text':'hello'}
            grant=authority.issue(self.scope,'cloud_send',self.cloud,expected=expected,ttl=.2 if mode=='expiry' else 30)
            def run():
                try:authority.exchange(grant,{'method':'POST','host':'graph.facebook.com','path':'/v23.0/12345/messages','body':expected})
                except Exception as error:errors.append(error)
            thread=threading.Thread(target=run);thread.start();self.assertTrue(started.wait(1))
            if mode=='revision':current['revision']='2'
            elif mode=='cancel':authority.cancel(self.scope)
            thread.join(3);self.assertFalse(thread.is_alive())
            self.assertEqual(len(errors),1);self.assertIsInstance(errors[0],broker.DeliveryUnknown)


    def test_subprocess_output_cannot_forge_send_rejection_or_success(self):
        broker=load();import sys,base64
        class Fixture(broker.BoundedHTTPS):
            reply={}
            def command(self):
                return [sys.executable,'-I','-c','import sys;sys.stdin.buffer.read();sys.stdout.write('+repr(json.dumps(self.reply))+')']
        route=('POST','gmail.googleapis.com','/gmail/v1/users/me/messages/send')
        fixture=Fixture()
        for status,raw in ((503,b'{}'),(302,b'{}'),(200,b'bad'),(200,b'{}')):
            fixture.reply={'status':status,'content_type':'application/json','data':base64.b64encode(raw).decode()}
            with self.assertRaises(broker.DeliveryUnknown):fixture(*route,{},b'{}',threading.Event())
        self.assertEqual(Fixture.active_children,0)

    def test_media_maximum_crosses_unix_framing_and_url_auth_are_exact(self):
        broker=load();calls=[]
        url='https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=987&hash=fixture'
        expected={'url':url};payload={'method':'GET','host':'lookaside.fbsbx.com','path':url.split('.com')[1],'body':dict(expected)}
        def sender(*args):calls.append(args);return 200,'image/png',b'x'*broker.MAX_MEDIA
        authority=broker.Authority(check=lambda _:True,sender=sender)
        with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as directory:
            server=broker.Server(str(Path(directory)/'b.sock'),authority,peer_uids={os.getuid()})
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            try:
                grant=authority.issue(self.scope,'cloud_media_download',{'access_token':'selected-fixture'},expected=expected)
                self.assertEqual(len(broker.Client(server.server_address,grant).exchange(payload)[2]),broker.MAX_MEDIA)
                self.assertEqual(calls[0][3]['Authorization'],'Bearer selected-fixture')
                for changed in (payload|{'path':payload['path']+'x'},payload|{'body':{'url':url+'x'}},payload|{'host':'graph.facebook.com'}):
                    grant=authority.issue(self.scope,'cloud_media_download',{'access_token':'selected-fixture'},expected=expected)
                    with self.assertRaises(broker.Denied):authority.exchange(grant,changed)
                    with self.assertRaises(broker.Denied):authority.exchange(grant,payload)
                self.assertEqual(len(calls),1)
            finally:server.shutdown();server.server_close();thread.join(3)


if __name__ == '__main__':
    unittest.main()
