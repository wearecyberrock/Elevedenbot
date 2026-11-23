"""Channel adapter contract and registry.

An adapter describes a channel, normalizes verified inbound payloads and
builds the exact egress-broker operation for a send. It never sends itself:
sends go through the outbox, the last-mile recheck and the broker. Channels
without a connector are listed truthfully as coming soon and refuse to act.
"""
import base64
import email.message
import email.policy
import re

import transports

MAX_WHATSAPP_TEXT = 4096


class NotBuilt(Exception):
    """This channel has no connector yet; nothing is received or sent."""


class Adapter:
    id = name = ''
    status = 'coming_soon'
    capabilities = ()

    def describe(self):
        return dict(id=self.id, name=self.name, status=self.status, capabilities=sorted(self.capabilities))

    def normalize(self, payload, **_):
        raise NotBuilt(self.name + ' inbound is not built yet')

    def send_operation(self, recipient, text, **_):
        raise NotBuilt(self.name + ' sending is not built yet')


class WhatsAppCloud(Adapter):
    id, name, status = 'whatsapp', 'WhatsApp', 'live'
    capabilities = ('webhook', 'receive_text', 'receive_media', 'send_text', 'receipts')

    def normalize(self, payload, *, phone_number_id):
        # Signature and account binding are checked by the ingress before this runs.
        return transports.parse_whatsapp_events(payload, phone_number_id)

    def send_operation(self, recipient, text, **_):
        if not isinstance(recipient, str) or not transports.E164_REGEX.fullmatch(recipient):
            raise ValueError('WhatsApp recipient must be +E.164')
        if not isinstance(text, str) or not 1 <= len(text) <= MAX_WHATSAPP_TEXT:
            raise ValueError('WhatsApp text must be 1 to 4096 characters')
        return 'cloud_send', {'to': recipient[1:], 'text': text}


class Gmail(Adapter):
    id, name, status = 'gmail', 'Gmail', 'live'
    capabilities = ('oauth', 'send_text')

    def send_operation(self, recipient, text, *, sender, subject):
        for value in (recipient, sender):
            if not isinstance(value, str) or not transports.EMAIL_REGEX.fullmatch(value) or re.search(r'[\r\n]', value):
                raise ValueError('Invalid email address')
        if not isinstance(subject, str) or re.search(r'[\r\n]', subject) or len(subject) > 256:
            raise ValueError('Subject must be one line')
        if not isinstance(text, str) or not text.strip():
            raise ValueError('Message body cannot be empty')
        message = email.message.EmailMessage(policy=email.policy.default)
        message['From'], message['To'], message['Subject'] = sender, recipient, subject
        message.set_content(text)
        return 'gmail_send', {'raw': base64.urlsafe_b64encode(message.as_bytes()).decode('ascii').rstrip('=')}


class WebChat(Adapter):
    """The chat bubble on the business's own website. Inbound arrives through the public
    webchat route; replies are delivered when the visitor's widget fetches them."""
    id, name, status = 'webchat', 'Web chat', 'live'
    capabilities = ('receive_text', 'send_text')

    def send_operation(self, recipient, text, **_):
        raise NotBuilt('Web chat replies are delivered by the widget, never through the broker')


class ComingSoon(Adapter):
    def __init__(self, identifier, name):
        self.id, self.name = identifier, name


REGISTRY = (WhatsAppCloud(), Gmail(), WebChat(), ComingSoon('telegram', 'Telegram'), ComingSoon('discord', 'Discord'),
            ComingSoon('slack', 'Slack'), ComingSoon('signal', 'Signal'), ComingSoon('matrix', 'Matrix'),
            ComingSoon('teams', 'Microsoft Teams'), ComingSoon('outlook', 'Outlook'), ComingSoon('chatwoot', 'Chatwoot'))


def get(identifier):
    for adapter in REGISTRY:
        if adapter.id == identifier:
            return adapter
    raise LookupError('Unknown channel')


def channels():
    return [adapter.describe() for adapter in REGISTRY]
