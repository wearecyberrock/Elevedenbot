"""AgentMail send: the request goes to the inbox's send route with the key as a bearer token."""
import json
import sys
import unittest
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[1])]
import agentmail  # noqa: E402


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self.payload


class AgentMailTests(unittest.TestCase):
    def test_send_posts_to_the_inbox_route_with_bearer_key(self):
        seen = {}

        def opener(request, timeout):
            seen['url'] = request.full_url
            seen['method'] = request.get_method()
            seen['auth'] = request.get_header('Authorization')
            seen['body'] = json.loads(request.data.decode())
            return FakeResponse(b'{"message_id":"m1"}')

        result = agentmail.send('KEY', 'inbox@agentmail.to', 'a@example.com', 'Hi', 'Body', opener=opener)
        self.assertEqual(result, {'message_id': 'm1'})
        self.assertEqual(seen['url'], 'https://api.agentmail.to/inboxes/inbox%40agentmail.to/messages/send')
        self.assertEqual(seen['method'], 'POST')
        self.assertEqual(seen['auth'], 'Bearer KEY')
        self.assertEqual(seen['body'], {'to': 'a@example.com', 'subject': 'Hi', 'text': 'Body'})

    def test_send_with_a_pdf_attachment(self):
        seen = {}

        class Reply:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return b'{}'

        def opener(request, timeout):
            seen['body'] = json.loads(request.data)
            return Reply()
        agentmail.send('KEY', 'inbox', 'a@example.com', 'Hi', 'Body', opener=opener,
                       attachments=[dict(mimetype='application/pdf', data='JVBERi0=', filename='R.pdf')])
        self.assertEqual(seen['body']['attachments'], [{'filename': 'R.pdf', 'content_type': 'application/pdf', 'content': 'JVBERi0='}])

    def test_missing_key_or_inbox_is_refused_before_any_request(self):
        def opener(request, timeout):
            raise AssertionError('no request should be made')

        with self.assertRaises(ValueError):
            agentmail.send('', 'inbox', 'a@example.com', 'Hi', 'Body', opener=opener)
        with self.assertRaises(ValueError):
            agentmail.send('KEY', '', 'a@example.com', 'Hi', 'Body', opener=opener)


if __name__ == '__main__':
    unittest.main()
