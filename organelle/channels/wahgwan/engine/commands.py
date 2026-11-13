"""WhatsApp command tiers.

A command counts only when the sender's provider-verified number is mapped to
a canonical account. The tier comes from that account (role, Creator binding),
never from a display name, the message text or a badge. Customers and unmapped
numbers have no commands: command-like text is an ordinary message.
"""
import hashlib
import hmac
import re
import secrets

KNOWN = ('help', 'status', 'pause', 'resume', 'wake', 'holding', 'health', 'quiet', 'ignore', 'handoff',
         'claim', 'resolve', 'reply', 'system')
TIERS = ('creator', 'developer', 'admin', 'client', 'staff')
DENIED = 'That command is not permitted at your level.'
SYSTEM_DENIED = 'Code, system and terminal requests are not permitted at your level.'
OWN_LINE_ONLY = 'Assimilis requests run only from your own Assimilis line, never through a client number.'

# Who may run what. "own" means only bots in the sender's own business.
RULES = {
    'help': {'creator', 'developer', 'admin', 'client', 'staff'},
    'status': {'creator', 'developer', 'admin', 'client:own'},
    'pause': {'creator', 'developer', 'admin', 'client:own'},
    'resume': {'creator', 'developer', 'admin', 'client:own'},
    'wake': {'creator', 'developer', 'admin', 'client:own'},
    'holding': {'creator', 'developer', 'admin'},
    'health': {'creator', 'developer', 'admin'},
    'quiet': {'creator', 'developer', 'client:own'},
    'ignore': {'creator', 'developer', 'client:own'},
    'handoff': {'creator', 'developer', 'client:own'},
    'claim': {'staff:assigned'},
    'resolve': {'staff:assigned'},
    'reply': {'staff:assigned'},
}

# Conservative: anything that could change code, configuration, data or
# money needs a confirmation code; admins are refused outright.
SYSTEM_WORDS = re.compile(r'\b(restart|reboot|stop|start|kill|deploy|install|uninstall|update|upgrade|delete|remove|rm|'
                          r'drop|truncate|wipe|reset|run|execute|exec|edit|change|modify|write|create|commit|push|merge|'
                          r'pull|git|chmod|chown|sudo|systemctl|pm2|docker|nginx|terminal|shell|bash|script|code|config|'
                          r'configure|migrate|rollback|send|transfer|pay|grant|revoke|enable|disable|fix|patch)\b', re.I)


def parse(text):
    """(name, argument) for a command, ('unknown','') for an unknown one, else None."""
    value = str(text or '').strip()
    confirm = re.fullmatch(r'(?i)yes\s+([0-9]{6})', value)
    if confirm:
        return 'yes', confirm[1]
    match = re.match(r'(?is)^(?:cmd\s*:\s*|/)([a-z][a-z-]*)(?![a-z-])\s*(.*)$', value)
    if not match:
        return None
    name = match[1].lower()
    return (name, match[2].strip()) if name in KNOWN else ('unknown', '')


def tier(identity):
    if not identity:
        return None
    if identity.get('role') == 'developer':
        return 'creator' if identity.get('creator') is True else 'developer'
    return identity.get('role') if identity.get('role') in TIERS else None


# Owner's private line: only these need an approval. Content work (create a document, write a message,
# make an image, update notes...) runs straight away in the no-terminal work mode instead.
COMMAND_WORDS = re.compile(r'\b(restart|reboot|kill|deploy|install|uninstall|upgrade|delete|rm|drop|truncate|wipe|'
                           r'execute|exec|commit|push|merge|git|chmod|chown|sudo|systemctl|pm2|docker|nginx|terminal|'
                           r'shell|bash|script|code|coding|server|vps|database|config|configure|migrate|rollback|'
                           r'transfer|pay|payment|grant|revoke|firewall|cron|ssh|repo|repository)\b', re.I)
OTHER_PEOPLE = re.compile(r'\b(send|message|text|email|whatsapp|call|post|publish)\b.{0,40}\b(to|them|him|her|client|'
                          r'customer|group|everyone|list|contacts?)\b', re.I)


def is_command_request(text):
    """Owner line: commands, code, server changes, money and messages to other people need approval."""
    text = str(text or '')
    return bool(COMMAND_WORDS.search(text) or OTHER_PEOPLE.search(text))


def is_system_request(text):
    return bool(SYSTEM_WORDS.search(str(text or '')))


def authorized(level, name, *, own_business, assigned):
    for rule in RULES.get(name, ()):
        who, _, condition = rule.partition(':')
        if who != level:
            continue
        if not condition or (condition == 'own' and own_business) or (condition == 'assigned' and assigned):
            return True
    return False


class Confirmations:
    """Single-use codes bound to identity, conversation and the exact request."""
    expired_reply = 'That confirmation code has expired. Send the request again.'

    def __init__(self, ttl=300):
        self.ttl = ttl
        self.pending = {}

    @staticmethod
    def _key(identity_id, conversation, code):
        return hashlib.sha256('\n'.join((identity_id, conversation, code)).encode()).hexdigest()

    def issue(self, *, identity_id, conversation, request, now):
        self.pending = {k: v for k, v in self.pending.items() if v[1] > now}
        code = '%06d' % secrets.randbelow(1000000)
        self.pending[self._key(identity_id, conversation, code)] = (request, now + self.ttl)
        return code

    def redeem(self, *, identity_id, conversation, code, now):
        if not isinstance(code, str) or not re.fullmatch(r'[0-9]{6}', code):
            return None
        key = self._key(identity_id, conversation, code)
        for stored in list(self.pending):
            if hmac.compare_digest(stored, key):
                request, expires = self.pending.pop(stored)
                return request if expires >= now else None
        return None
