"""AgentMail: send one email from a person's own AgentMail inbox (POST /inboxes/{inbox_id}/messages/send)."""
import json
import urllib.request
from urllib.parse import quote

API = 'https://api.agentmail.to'


def send(api_key, inbox_id, to, subject, text, timeout=20, opener=urllib.request.urlopen, attachments=None):
    if not api_key or not inbox_id:
        raise ValueError('AgentMail needs an API key and an inbox id')
    message = {'to': to, 'subject': subject[:200], 'text': text[:20000]}
    if attachments:  # base64 content, as the AgentMail send API takes it
        message['attachments'] = [{'filename': a['filename'], 'content_type': a['mimetype'], 'content': a['data']} for a in attachments]
    body = json.dumps(message).encode()
    request = urllib.request.Request(
        '%s/inboxes/%s/messages/send' % (API, quote(inbox_id, safe='')), data=body, method='POST',
        headers={'Authorization': 'Bearer ' + api_key, 'Content-Type': 'application/json'})
    with opener(request, timeout=timeout) as response:
        return json.loads(response.read().decode() or '{}')
