"""Synthetic socket fixtures only; no provider calls or real credentials."""
import base64
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import transports as t

CLOUD = {'access_token': 'synthetic-cloud-token', 'phone_number_id': '12345', 'graph_version': 'v23.0'}
GMAIL = {'access_token': 'synthetic-gmail-token', 'email': 'sender@example.test'}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_GET(self): self.handle_request()
    def do_POST(self): self.handle_request()
    def handle_request(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        self.server.seen.append((self.command, self.path, dict(self.headers), body))
        status, payload = self.server.responses.pop(0)
        raw = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        import time
        time.sleep(getattr(self.server, 'fixture_delay', 0))
        self.send_response(status)
        self.send_header('Location', 'http://127.0.0.1:1/stolen')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        try:
            self.wfile.write(raw)
        except BrokenPipeError:
            pass  # Expected when the local timeout test closes first.

class TransportTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.server.responses = []
        self.server.seen = []
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        outer = self
        class LocalHTTP(t.HTTPClient):
            def _connection(self, host, timeout):
                outer.assertIn(host, ('graph.facebook.com', 'gmail.googleapis.com', 'oauth2.googleapis.com'))
                return http.client.HTTPConnection('127.0.0.1', outer.server.server_port, timeout=timeout)
        self.http = LocalHTTP()
    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
    def respond(self, payload, status=200): self.server.responses.append((status, payload))
    def test_cloud_verify_and_send_serialization(self):
        self.respond({'id': '12345', 'verified_name': 'Fixture', 'display_phone_number': '+15551234567'})
        self.respond({'messages': [{'id': 'wamid.synthetic'}]})
        before = dict(os.environ)
        client = t.WhatsAppCloudTransport(CLOUD, http_client=self.http)
        self.assertEqual(client.verify_connection(), {'status': 'verified', 'phone_number_id': '12345'})
        result = client.send({'id': 'op1', 'recipient': '+15551234567', 'text': 'hello'})
        self.assertEqual(result, {'status': 'provider_accepted', 'message_id': 'wamid.synthetic'})
        method, path, headers, body = self.server.seen[-1]
        self.assertEqual((method, path), ('POST', '/v23.0/12345/messages'))
        self.assertEqual(headers['Authorization'], 'Bearer synthetic-cloud-token')
        self.assertEqual(json.loads(body), {'messaging_product': 'whatsapp', 'to': '15551234567', 'type': 'text', 'text': {'body': 'hello'}})
        self.assertEqual(dict(os.environ), before)

    def test_cloud_credentials_reject_wrong_types_paths_and_implicit_versions(self):
        bad = [dict(CLOUD, access_token=True), dict(CLOUD, phone_number_id='../me'), dict(CLOUD, graph_version='v23.0\n'), dict(CLOUD, access_token=' token '), {k:v for k,v in CLOUD.items() if k!='graph_version'}]
        for credential in bad:
            with self.subTest(fields=list(credential)):
                with self.assertRaises(ValueError): t.WhatsAppCloudTransport(credential, http_client=self.http)
        self.assertEqual(self.server.seen, [])

    def test_gmail_requires_profile_verification_and_serializes_verified_sender(self):
        from email.parser import BytesParser
        from email import policy
        client=t.GmailTransport(GMAIL,http_client=self.http)
        operation={'recipient':'recipient@example.test','subject':'Fixture subject','text':'Fixture body','from':'forged@example.test','to':'wrong@example.test'}
        self.respond({'emailAddress':GMAIL['email']})
        with self.assertRaises(t.TransportError):client.send(operation)
        self.assertEqual(self.server.seen,[])
        self.assertEqual(client.verify_connection(),{'status':'verified','email':GMAIL['email']})
        self.respond({'id':'fixture-gmail-id'})
        self.assertEqual(client.send(operation),{'status':'provider_accepted','message_id':'fixture-gmail-id'})
        method,path,headers,body=self.server.seen[-1]
        self.assertEqual((method,path),('POST','/gmail/v1/users/me/messages/send'))
        encoded=json.loads(body)['raw'];message=BytesParser(policy=policy.default).parsebytes(base64.urlsafe_b64decode(encoded+'='*(-len(encoded)%4)))
        self.assertEqual(message['From'],GMAIL['email']);self.assertEqual(message['To'],operation['recipient'])
        self.assertEqual(message['Subject'],operation['subject']);self.assertIn('Fixture body',message.get_content())

    def test_ambiguous_send_responses_are_uncertain_and_never_retried(self):
        client=t.WhatsAppCloudTransport(CLOUD,http_client=self.http)
        for status,payload in [(503,{'error':'FIXTURE_PROVIDER_SECRET'}),(200,b'not-json'),(200,{}),(302,{})]:
            with self.subTest(status=status,payload_type=type(payload).__name__):
                before=len(self.server.seen);self.respond(payload,status=status)
                with self.assertRaises(t.TransportError) as error:
                    client.send({'recipient':'+15551234567','text':'Fixture only'})
                self.assertTrue(error.exception.is_uncertain)
                self.assertNotIn('FIXTURE_PROVIDER_SECRET',str(error.exception));self.assertNotIn(CLOUD['access_token'],str(error.exception))
                self.assertEqual(len(self.server.seen),before+1)

    def test_oauth_callbacks_and_authorization_fields_are_strict(self):
        for uri in (None, True, 'https://user:pass@example.test/cb',
                    'https://example.test/cb#fragment', 'https://example.test/cb?x=1',
                    'https://example.test/cb\r\nInjected:yes', 'https://example.test:bad/cb',
                    'https://example.test/\\evil', 'https://example.test/%0aevil'):
            with self.subTest(uri_type=type(uri).__name__):
                with self.assertRaises(ValueError): t.validate_redirect_uri(uri)
        for field in ('client_id', 'state'):
            for value in (True, {}, 'bad\r\nheader', ' spaced '):
                args = dict(client_id='synthetic-client', redirect_uri='https://example.test/cb', state='synthetic-state')
                args[field] = value
                with self.assertRaises(ValueError): t.google_oauth_authorization_url(**args)

    def test_gmail_credentials_reject_types_and_header_injection(self):
        for credential in (dict(GMAIL, access_token=True), dict(GMAIL, access_token={}),
                           dict(GMAIL, access_token='token\r\nX-Evil:yes'),
                           dict(GMAIL, email='sender@example.test\n'),
                           dict(GMAIL, email=True), {'access_token': 'only'}):
            with self.assertRaises(ValueError): t.GmailTransport(credential, http_client=self.http)
        self.assertEqual(self.server.seen, [])

    def test_oauth_code_exchange_requires_valid_tokens_expiry_and_exact_scopes(self):
        good = dict(access_token='synthetic-access', refresh_token='synthetic-refresh', token_type='Bearer',
                    expires_in=3600, scope=' '.join(t.GMAIL_MINIMAL_SCOPES))
        for field, value in [('access_token', True), ('access_token', 'bad\r\nheader'),
                             ('refresh_token', None), ('refresh_token', ''), ('token_type', 'MAC'),
                             ('expires_in', True), ('expires_in', '3600'), ('expires_in', 0),
                             ('expires_in', 99999999), ('scope', ''), ('scope', []),
                             ('scope', good['scope'] + ' https://mail.google.com/')]:
            with self.subTest(field=field, value_type=type(value).__name__):
                self.respond(dict(good, **{field: value}))
                with self.assertRaises(t.TransportError):
                    t.google_oauth_exchange_code('fixture-client', 'fixture-secret', 'https://example.test/cb',
                                                'fixture-code', http_client=self.http)
        for field in ('client_id', 'client_secret', 'code'):
            args = dict(client_id='fixture-client', client_secret='fixture-secret',
                        redirect_uri='https://example.test/cb', code='fixture-code')
            args[field] = True
            with self.assertRaises(ValueError): t.google_oauth_exchange_code(**args, http_client=self.http)

    def test_profile_verification_rejects_coerced_or_padded_identity(self):
        cloud = t.WhatsAppCloudTransport(CLOUD, http_client=self.http)
        for value in (12345, True, None, ['12345']):
            self.respond({'id': value})
            with self.assertRaises(t.TransportError): cloud.verify_connection()
        gmail = t.GmailTransport(GMAIL, http_client=self.http)
        for value in (True, None, GMAIL['email'] + '\n', ' ' + GMAIL['email']):
            self.respond({'emailAddress': value})
            with self.assertRaises(t.TransportError): gmail.verify_connection()
            self.assertIsNone(gmail.verified_email)

    def test_local_http_timeout_is_uncertain_and_never_retried(self):
        import time
        outer = self
        class TimeoutFixture(t.HTTPClient):
            def _connection(self, host, timeout):
                outer.assertEqual(host, t.GOOGLE_OAUTH_TOKEN_HOST)
                return http.client.HTTPConnection('127.0.0.1', outer.server.server_port, timeout=0.02)
        self.server.fixture_delay = 0.1
        self.respond({'error': 'SYNTHETIC_TIMEOUT_BODY'})
        with self.assertRaises(t.TransportError) as error:
            t.google_oauth_exchange_code('fixture-client', 'fixture-secret', 'https://example.test/cb',
                                        'fixture-code', http_client=TimeoutFixture())
        self.assertTrue(error.exception.is_uncertain)
        self.assertNotIn('SYNTHETIC_TIMEOUT_BODY', str(error.exception))
        time.sleep(0.15)
        self.assertEqual(len(self.server.seen), 1)

if __name__ == '__main__': unittest.main()
