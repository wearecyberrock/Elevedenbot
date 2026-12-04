"""Wha Gwan linked-phone engine inside the accounts service.

The link service (its own OS user, the only process with network access for
linked phones and AI calls) connects to a Unix socket here. SO_PEERCRED must
match its uid. Every decision is made here from canonical hub and account
state; the link service only carries out sends and AI calls it is asked for.

  link -> here: hello, qr, state, inbound, sent, inferred
  here -> link: accounts, logout, send, infer

A client's AI call uses only that client's own key, read for that one call and
never stored by the link service. Replies go through the normal outbox, so a
lost send becomes delivery_unknown and is never retried.
"""
import json
import logging
import os
from pathlib import Path
import queue
import re
import secrets
import socket
import struct
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan'))
from engine import commands, identities, pipeline  # noqa: E402
# HES (organelle/hes) is imported only where it is used, so the link runs without it.
sys.path.append(str(Path(__file__).resolve().parents[1] / 'organelle'))
import assimilis_tools  # noqa: E402
import assimilis_memory  # noqa: E402
from assimilis_memory import WorkspaceMemory  # noqa: E402
try:
    import note_language  # noqa: E402
except Exception:
    note_language = None
from storage import PROVIDERS  # noqa: E402

log = logging.getLogger('wahgwan.link')
MAX_LINE = 24 * 1024 * 1024
MAX_MEMORY_LINE = 256 * 1024  # one owner memory request (a reply with its remember block)
# Older memories memory_unify.py may import from (see docs/ASSIMILIS_MEMORY.md).
IMPORT_SOURCES = frozenset({'eden-memory', 'hermes-user', 'hermes-notepad', 'angel-memory'})
SEND_TIMEOUT = 90
INFER_TIMEOUT = 150   # Hermes may try a main provider and two fallbacks
OWNER_TIMEOUT = 600   # Hermes, agy and Claude Code in turn
CLIENT_MARK = 'Wha Gwan · '
# HES (Human Efficiency System) pings and replies; never read back in as the owner's own words.
HES_MARK = '[HES] '
HES_VAPID_KEY = Path(os.environ.get('ASSIMILIS_HES_VAPID_KEY', '/var/lib/assimilis-controlplane/hes-vapid.pem'))
HES_PUSH_PAYLOAD = json.dumps({'title': 'HES reminder', 'body': 'You have a new personal reminder. Open HES to view it.',
                               'tag': 'hes-alarm', 'requireInteraction': True}).encode()
# Ordinary pings and reminders: a quieter popup that does not stay on screen. The text stays private (lock screens).
HES_PING_PAYLOAD = json.dumps({'title': 'HES', 'body': 'You have a new HES message. Open HES to read it.',
                               'tag': 'hes-ping', 'requireInteraction': False}).encode()
HES_PENDING_TTL = 900
# "Send a test alert": one message through each alert channel, at most once a minute per person.
TEST_ALERT_PAYLOAD = json.dumps({'title': 'Assimilis test alert', 'body': 'Popups work on this device. No action needed.',
                                 'tag': 'assimilis-test', 'requireInteraction': False}).encode()
TEST_ALERT_TEXT = 'Test alert from Assimilis: WhatsApp alerts reach you on this line. No action needed.'
TEST_ALERT_EVERY = 60
EMAIL = re.compile(r'[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,24}')
# "I'm going to stop drinking soda", "I ran 3km": life, not a system request. Such turns stay act=False.
HES_PERSONAL = re.compile(r"(?i)^\s*(?:i|i'm|im|i've|ive|i'll|ill|i'd|me|my|today i|just|going to|gonna|want to)\b")
HES_INFRA = re.compile(r'(?i)\b(?:server|service|deploy|nginx|systemctl|docker|git|sudo|vps|database|webui|bot|repo|branch|cron|pm2|ssh)\b')
# Google for each workspace's Assimilis: Gmail, Calendar, Drive, Docs, Sheets and Slides.
GOOGLE_REDIRECT = 'https://elevedenbot.tech/wahgwan-oauth-callback'
GOOGLE_ORIGIN = 'https://elevedenbot.tech'
_G = 'https://www.googleapis.com/auth/'
# What a client may grant. 'files' is always included: Docs, Sheets and Slides that Assimilis
# creates (Google's non-sensitive drive.file, so no warning screen). The rest are opt-in and
# show Google's unverified-app screen until the app is verified.
GOOGLE_PARTS = {
    'files': ('openid', 'email', _G + 'drive.file'),
    'documents': (_G + 'documents', _G + 'spreadsheets', _G + 'presentations'),
    'gmail': (_G + 'gmail.readonly', _G + 'gmail.send'),
    'calendar': (_G + 'calendar',),
}
GOOGLE_CLIENT_ID = re.compile(r'[0-9]{6,30}-[a-z0-9]{20,64}\.apps\.googleusercontent\.com')
GOOGLE_SECRET = re.compile(r'[A-Za-z0-9_-]{20,80}')


def google_parts(scopes):
    granted = set(scopes or [])
    return [part for part, wanted in GOOGLE_PARTS.items() if set(wanted) - {'openid', 'email'} <= granted]
# The old ElevEden bot may share a line while it is retired: its replies and its
# cmd… commands are never requests to us (and answering them would ping-pong).
# Assimilis is the identity; which agent or model answered is shown only when asked.
# After the owner approves a command in their verified WhatsApp chat, follow-up commands there run without
# another prompt for this long; "stop" ends it. In memory only: a restart always starts from asking.
STANDING_APPROVAL_SECONDS = 30 * 60
ASKS_ENGINE = re.compile(r'(?i)\b(?:what|which|who)\b.{0,40}\b(?:agent|model|engine|ai|llm|answered|running)\b')
OLD_BOT = re.compile(r'(?is)^\s*(?:\[eden\]|\[hermes\]|cmd[a-z]*\b)')
# The owner's private line: "auto mode" (on) lets the agent act without approvals, as in the web chat;
# "auto mode off" goes back to work mode plus approvals for commands.
AUTO_MODE = re.compile(r'(?i)^\s*(?:/|cmd:\s*)?auto(?:\s*mode)?(?:\s*(\?)|\s+(on|off|status)\s*[.!]*)?\s*[.!]*\s*$')
OWNER_ZONE = 'America/Jamaica'   # the owner's default when HES has no timezone set
DUPLICATE_WINDOW = 600           # the same reply to the same chat within 10 minutes is not sent twice
QR_TTL = 60
NUMBER = re.compile(r'\+[1-9][0-9]{6,14}')
QR_IMAGE = re.compile(r'data:image/png;base64,[A-Za-z0-9+/=]{100,90000}')
WORKER = 'wahgwan-link'

# Longest calling-code prefix wins. NANP area codes name the Caribbean islands.
COUNTRIES = {
    '1': 'United States or Canada', '1876': 'Jamaica', '1658': 'Jamaica', '1868': 'Trinidad and Tobago',
    '1246': 'Barbados', '1242': 'Bahamas', '1441': 'Bermuda', '1345': 'Cayman Islands', '1284': 'British Virgin Islands',
    '1758': 'Saint Lucia', '1784': 'Saint Vincent and the Grenadines', '1473': 'Grenada', '1767': 'Dominica',
    '1268': 'Antigua and Barbuda', '1869': 'Saint Kitts and Nevis', '1664': 'Montserrat', '1649': 'Turks and Caicos',
    '1809': 'Dominican Republic', '1829': 'Dominican Republic', '1849': 'Dominican Republic',
    '1787': 'Puerto Rico', '1939': 'Puerto Rico', '1340': 'US Virgin Islands', '1721': 'Sint Maarten',
    '44': 'United Kingdom', '353': 'Ireland', '33': 'France', '49': 'Germany', '31': 'Netherlands', '32': 'Belgium',
    '34': 'Spain', '351': 'Portugal', '39': 'Italy', '41': 'Switzerland', '46': 'Sweden', '47': 'Norway', '45': 'Denmark',
    '48': 'Poland', '7': 'Russia', '90': 'Turkey', '30': 'Greece', '52': 'Mexico', '55': 'Brazil', '54': 'Argentina',
    '56': 'Chile', '57': 'Colombia', '58': 'Venezuela', '51': 'Peru', '592': 'Guyana', '597': 'Suriname', '501': 'Belize',
    '509': 'Haiti', '53': 'Cuba', '507': 'Panama', '506': 'Costa Rica', '297': 'Aruba', '599': 'Curaçao',
    '234': 'Nigeria', '233': 'Ghana', '254': 'Kenya', '27': 'South Africa', '256': 'Uganda', '255': 'Tanzania',
    '263': 'Zimbabwe', '260': 'Zambia', '237': 'Cameroon', '221': 'Senegal', '225': "Côte d'Ivoire", '20': 'Egypt',
    '212': 'Morocco', '251': 'Ethiopia', '250': 'Rwanda', '91': 'India', '92': 'Pakistan', '880': 'Bangladesh',
    '94': 'Sri Lanka', '977': 'Nepal', '86': 'China', '81': 'Japan', '82': 'South Korea', '63': 'Philippines',
    '62': 'Indonesia', '60': 'Malaysia', '65': 'Singapore', '66': 'Thailand', '84': 'Vietnam', '61': 'Australia',
    '64': 'New Zealand', '971': 'United Arab Emirates', '966': 'Saudi Arabia', '974': 'Qatar', '972': 'Israel',
}
DEFAULT_HUNT = ('Be a proactive, warm sales closer. Answer the question in one or two short sentences, connect it to '
                'the result the customer wants, and end with exactly one easy question that moves them to the next step. '
                'Never end on a passive line such as "let me know if you have questions".')
MEMORY_PROMPT = (
    'You keep the memory of one WhatsApp sales or support chat so the business never repeats itself. Read the transcript '
    'and return JSON only: {"summary":"three short sentences: who the customer is, what they want, what has been covered '
    'and promised","stage":"where the chat is now, a few words (for example: greeting, asked name, qualifying, '
    'account setup, pricing, payment, onboarding, support, closed)","next_step":"the single next thing the business '
    'should do","answered":["each question the customer has already answered, with the answer, e.g. name: Andre"],'
    '"name":"","country":"","experience_level":"beginner|intermediate|advanced|unknown","budget_tier":"low|medium|high|unknown",'
    '"communication_style":"brief|analytical|emotional|skeptical|friendly|unknown","interest":"a few words"}. Facts only '
    'from what the customer explicitly said; never guess from tone, language, name or number; use "unknown" when not said.')
# Old-bot mistakes found in BURMONTE's history (2026-10-26): the opener sent twice, the same
# handoff or sympathy line repeated, name and budget asked again after being answered.
NAME_ASK = re.compile(r"(?i)\b(?:your name|what(?:'s| is) your name|who (?:am i|i'm) (?:speaking|chatting) (?:to|with)|what should i call you|may i (?:have|get|know) your name)\b")
BUDGET_ASK = re.compile(r"(?i)\b(?:what(?:'s| is) your (?:budget|capital)|how much (?:are you|can you|do you)\b.{0,25}\b(?:invest|start|put|spend|budget))")
EXPERIENCE_ASK = re.compile(r"(?i)\b(?:have you (?:ever )?traded|are you (?:currently )?(?:trading|new to trading)|how long have you been trading|your (?:trading )?experience)\b")
OPENER = re.compile(r"(?i)\b(?:thank you for reaching out|thanks for reaching out|welcome to|reaching out from)\b")
ALREADY = re.compile(r"(?i)\b(?:you (?:already )?ask(?:ed)? (?:this|that|me)|already (?:told|said|answered|sent)|i told you|same (?:question|thing|message))\b")
SIMILAR = 0.8



def _same(a, b):
    """Near-identical texts, ignoring case, punctuation and spacing."""
    import difflib
    clean = lambda t: re.sub(r'[^a-z0-9 ]', '', t.lower()).split()
    a, b = ' '.join(clean(a)), ' '.join(clean(b))
    return bool(a and b) and difflib.SequenceMatcher(None, a, b).ratio() > SIMILAR


def country_for(number):
    digits = number.lstrip('+')
    for size in (4, 3, 2, 1):
        if digits[:size] in COUNTRIES:
            return COUNTRIES[digits[:size]]
    return None



def _peer_uid(sock):
    """The user id of the process at the other end of a Unix socket. Linux: SO_PEERCRED (as on the VPS). macOS and the
    BSDs (an Assimilis desktop): getpeereid(3). Anything else refuses the connection."""
    if hasattr(socket, 'SO_PEERCRED'):
        return struct.unpack('3i', sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
    import ctypes
    import ctypes.util
    libc = ctypes.CDLL(ctypes.util.find_library('c'), use_errno=True)
    uid, gid = ctypes.c_uint32(), ctypes.c_uint32()
    if libc.getpeereid(sock.fileno(), ctypes.byref(uid), ctypes.byref(gid)) != 0:
        return -1
    return uid.value

class HesBusy(ValueError):
    status = 429


class LinkError(RuntimeError):
    def __init__(self, message, *, definite=False):
        super().__init__(message)
        self.definite = definite


class Channel:
    """One accepted link connection: JSON lines, with request/response by id."""

    def __init__(self, sock, on_message, on_close):
        self.sock, self.on_message, self.on_close = sock, on_message, on_close
        self.write_lock = threading.Lock()
        self.waiters = {}
        self.closed = threading.Event()
        threading.Thread(target=self._read, daemon=True, name='wahgwan-link-read').start()

    def send(self, value):
        data = json.dumps(value, separators=(',', ':')).encode() + b'\n'
        if len(data) > MAX_LINE:
            raise LinkError('Link message too large', definite=True)
        with self.write_lock:
            if self.closed.is_set():
                raise LinkError('Link service not connected', definite=True)
            try:
                self.sock.sendall(data)
            except OSError:
                self.close()
                raise LinkError('Link connection lost') from None

    def request(self, value, key, timeout):
        identifier = secrets.token_hex(12)
        box = queue.Queue(1)
        self.waiters[identifier] = box
        try:
            self.send(dict(value, **{key: identifier}))
            try:
                return box.get(timeout=timeout)
            except queue.Empty:
                raise LinkError('Link did not answer in time') from None
        finally:
            self.waiters.pop(identifier, None)

    def _read(self):
        buffer = b''
        try:
            while not self.closed.is_set():
                chunk = self.sock.recv(65536)
                if not chunk:
                    break
                buffer += chunk
                if len(buffer) > MAX_LINE and b'\n' not in buffer:
                    break
                while b'\n' in buffer:
                    line, buffer = buffer.split(b'\n', 1)
                    message = json.loads(line)
                    if not isinstance(message, dict) or not isinstance(message.get('type'), str):
                        raise ValueError('Malformed link message')
                    reply = message.get('op') if message['type'] == 'sent' else message.get('req') if message['type'] in ('inferred', 'owner_done', 'media_done', 'agent_file_done', 'google_done', 'chatgpt_done', 'clawlink_done', 'send_email_done', 'web_push_done') else None
                    if reply is not None:
                        box = self.waiters.get(reply)
                        if box:
                            box.put(message)
                        continue
                    self.on_message(message)
        except (OSError, ValueError) as error:
            log.warning('link connection closed: %s', type(error).__name__)
        finally:
            self.close()

    def close(self):
        if self.closed.is_set():
            return
        self.closed.set()
        try:
            self.sock.close()
        finally:
            for box in list(self.waiters.values()):
                box.put({'ok': False, 'error': 'link connection lost'})
            self.on_close(self)


class LinkService:
    def __init__(self, store, hub, *, socket_path, link_uid, owner_socket_path=None, owner_uid=0, agents_socket_path=None,
                 memory_socket_path=None, workers=4, poll=1.0, hes=None, memory=None):
        self.store, self.hub = store, hub
        self._standing = {}   # conversation -> standing approval expiry (owner self chat)
        self._recent_sends = {}   # (account, conversation, text hash) -> monotonic time of the last identical send
        self._auto_path = Path(getattr(hub, 'root', '.')) / 'owner-auto-mode.json'
        # HES life stats (organelle/hes HesStore): passive signals, [HES] replies, pings.
        self.hes = hes
        self.hes_lock = threading.Lock()  # hes_jobs
        self.hes_tick_lock = threading.Lock()
        self.hes_jobs = {}
        self.socket_path, self.link_uid, self.poll = Path(socket_path), link_uid, poll
        # The owner agent bridge (Hermes, agy, Claude Code) connects here as owner_uid.
        self.owner_socket_path, self.owner_uid = (Path(owner_socket_path) if owner_socket_path else None), owner_uid
        # AssimilisParallel (root) connects here to run each workspace's own agent.
        self.agents_socket_path = Path(agents_socket_path) if agents_socket_path else None
        # The owner's own Hermes (main chat, self chat) asks for the creator's memory here, as owner_uid.
        self.memory_socket_path = Path(memory_socket_path) if memory_socket_path else None
        self.channel = self.owner_channel = self.agents_channel = None
        self.agent_jobs = {}
        self.google_pending = {}
        self.chatgpt_pending = {}
        # Beside the account store (/var/lib/assimilis-controlplane in production), so tests never touch it.
        self.google_client_path = str(Path(store.root) / 'google-client.json')
        self.channel_lock = threading.Lock()
        self.qr = {}
        self.stop_event = threading.Event()
        self.jobs = queue.Queue(1024)
        self.conversation_locks = {}
        self.locks_lock = threading.Lock()
        self.workers = workers
        self.own_sends = {}
        self.engines = {}
        self.follow_lock = threading.Lock()
        # Assimilis Agent OS Prime: each workspace's long-term memory and its visible trace.
        self.memory = memory if memory is not None else WorkspaceMemory(Path(store.root) / 'memory')
        self.alert_tests = {}

    # Lifecycle.

    @staticmethod
    def _listen(path):
        # The unit's seccomp filter blocks connect(), so never probe by connecting.
        # A pid file next to each socket records the owning process: refuse to
        # unlink a socket whose owner is still alive (a duplicate start used to
        # replace production sockets with dead files).
        guard = path.with_name(path.name + '.pid')
        if guard.exists():
            try:
                owner = int(guard.read_text().strip())
                # A pid directory read avoids the seccomp-blocked connect/kill probes.
                alive = owner > 0 and os.path.isdir('/proc/%d' % owner)
            except (OSError, ValueError):
                alive = False
            if alive:
                raise RuntimeError('socket already served by pid %d: %s' % (owner, path))
            guard.unlink(missing_ok=True)
        path.unlink(missing_ok=True)
        listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        listener.bind(str(path))
        # Anyone may connect; SO_PEERCRED decides who is answered.
        os.chmod(path, 0o666)
        listener.listen(4)
        guard.write_text(str(os.getpid()))
        return listener

    def start(self):
        self.listener = self._listen(self.socket_path)
        self.owner_listener = self._listen(self.owner_socket_path) if self.owner_socket_path else None
        self.agents_listener = self._listen(self.agents_socket_path) if self.agents_socket_path else None
        self.memory_listener = self._listen(self.memory_socket_path) if self.memory_socket_path else None
        targets = [self._accept, self._send_loop] + [self._work] * self.workers
        if self.owner_listener:
            targets.append(self._accept_owner)
        if self.agents_listener:
            targets.append(self._accept_agents)
        if self.memory_listener:
            targets.append(self._accept_memory)
        self.threads = [threading.Thread(target=target, daemon=True, name='wahgwan-' + target.__name__) for target in targets]
        for thread in self.threads:
            thread.start()
        return self

    def close(self):
        self.stop_event.set()
        for listener in (getattr(self, 'listener', None), getattr(self, 'owner_listener', None), getattr(self, 'agents_listener', None),
                         getattr(self, 'memory_listener', None)):
            try:
                # shutdown wakes a thread blocked in accept(); close alone does not.
                listener.shutdown(socket.SHUT_RDWR)
            except (AttributeError, OSError):
                pass
            try:
                listener.close()
            except (AttributeError, OSError):
                pass
        with self.channel_lock:
            channels = [self.channel, self.owner_channel, self.agents_channel]
        for channel in channels:
            if channel:
                channel.close()
        for thread in getattr(self, 'threads', ()):
            if thread is not threading.current_thread():
                thread.join(INFER_TIMEOUT)

    def _accept(self):
        while not self.stop_event.is_set():
            try:
                sock, _ = self.listener.accept()
            except OSError:
                return
            uid = _peer_uid(sock)
            if uid != self.link_uid:
                log.warning('refused link connection from uid %d', uid)
                sock.close()
                continue
            with self.channel_lock:
                old, self.channel = self.channel, Channel(sock, self._message, self._closed)
            if old:
                old.close()

    def _accept_owner(self):
        while not self.stop_event.is_set():
            try:
                sock, _ = self.owner_listener.accept()
            except OSError:
                return
            uid = _peer_uid(sock)
            if uid != self.owner_uid:
                log.warning('refused owner agent connection from uid %d', uid)
                sock.close()
                continue
            with self.channel_lock:
                old, self.owner_channel = self.owner_channel, Channel(sock, self._owner_message, self._owner_closed)
            if old:
                old.close()

    def _accept_agents(self):
        while not self.stop_event.is_set():
            try:
                sock, _ = self.agents_listener.accept()
            except OSError:
                return
            uid = _peer_uid(sock)
            if uid != self.owner_uid:
                log.warning('refused AssimilisParallel connection from uid %d', uid)
                sock.close()
                continue
            with self.channel_lock:
                old, self.agents_channel = self.agents_channel, Channel(sock, self._agents_message, self._agents_closed)
            if old:
                old.close()

    def _accept_memory(self):
        while not self.stop_event.is_set():
            try:
                sock, _ = self.memory_listener.accept()
            except OSError:
                return
            uid = _peer_uid(sock)
            if uid != self.owner_uid:
                log.warning('refused owner memory connection from uid %d', uid)
                sock.close()
                continue
            threading.Thread(target=self._memory_connection, args=(sock,), daemon=True, name='wahgwan-memory').start()

    def _memory_connection(self, sock):
        """One request line, one answer line, then close."""
        with sock:
            sock.settimeout(10)
            try:
                buffer = b''
                while b'\n' not in buffer and len(buffer) <= MAX_MEMORY_LINE:
                    chunk = sock.recv(65536)
                    if not chunk:
                        return
                    buffer += chunk
                try:
                    message = json.loads(buffer.split(b'\n', 1)[0])
                    result = self.owner_memory(message) if isinstance(message, dict) else dict(ok=False, error='invalid request')
                except (ValueError, LookupError, PermissionError) as error:
                    result = dict(ok=False, error=str(error)[:200] or type(error).__name__)
                sock.sendall(json.dumps(result).encode() + b'\n')
            except OSError:
                pass

    def owner_memory(self, message):
        """The creator's workspace memory, for the owner's own Hermes (the same memory as their Wha Gwan agent)."""
        tenant = self.tenant_id(self.hub._scope({'id': self.store.creator_id}))
        op, text = message.get('op'), message.get('text')
        if op == 'recall' and isinstance(text, str):
            found = self.memory.recall_full(tenant, text[:8000])
            return dict(ok=True, block=found['block'], steps=found['steps'], count=found['count'])
        if op == 'facts':
            # Kept facts for the owner's vault (read-only notes there); edits stay on the Memory page.
            keep = ('id', 'content', 'why', 'tags', 'learned', 'source', 'updated_at')
            return dict(ok=True, facts=[{k: f.get(k) for k in keep} for f in self.memory.items(tenant)['facts']][:200])
        if op == 'learn' and isinstance(text, str):
            return dict(ok=True, steps=self.memory.learn_steps(tenant, text[:MAX_MEMORY_LINE])[1])
        if op == 'propose' and isinstance(text, str):
            tags = message.get('tags') if isinstance(message.get('tags'), list) else []
            return dict(ok=True, memory=self.memory.add(tenant, text, source='hermes', trusted=False, tags=tags))
        if op == 'import' and isinstance(text, str):
            # Facts from the older memories (memory_unify.py), recorded with where they came from.
            # Like the agent's own learning: kept unless the creator turned on review, and always undoable.
            source = message.get('source')
            if source not in IMPORT_SOURCES:
                return dict(ok=False, error='source must be one of ' + ', '.join(sorted(IMPORT_SOURCES)))
            tags = [t for t in (message.get('tags') if isinstance(message.get('tags'), list) else []) if isinstance(t, str)][:5]
            why = message.get('why') if isinstance(message.get('why'), str) else ''
            return dict(ok=True, memory=self.memory.add(tenant, text, source='import:' + source, trusted=False,
                                                       tags=['imported'] + tags, why=why[:300]))
        if op == 'test_alerts':
            # The creator by default; the operator may name another account (root socket only).
            email, username = message.get('email'), message.get('user')
            if email is not None and (not isinstance(email, str) or not EMAIL.fullmatch(email)):
                return dict(ok=False, error='email must be an address')
            user_id = self.store.creator_id
            if username is not None:
                if not isinstance(username, str) or not re.fullmatch(r'[A-Za-z0-9_.@-]{1,64}', username):
                    return dict(ok=False, error='user must be a username')
                with self.store.db() as db:
                    row = db.execute('SELECT id FROM users WHERE username=? AND enabled=1', (username,)).fetchone()
                if not row:
                    return dict(ok=False, error='no such account')
                user_id = row['id']
            return dict(ok=True, result=self.test_alerts(user_id, email=email))
        return dict(ok=False, error='op must be recall, learn, propose, import, facts or test_alerts')

    def _agents_closed(self, channel):
        with self.channel_lock:
            if self.agents_channel is channel:
                self.agents_channel = None

    def _agents_message(self, message):
        if message.get('type') == 'agent_event' and message.get('event') == 'chatgpt':
            scope = self.chatgpt_pending.pop(message.get('tenant'), None)
            if scope:
                try:
                    self.hub.add_agent_message(scope, 'assistant', 'ChatGPT is connected. In AI model, choose “ChatGPT (your subscription)”.'
                                               if message.get('ok') else 'ChatGPT sign-in did not finish: %s' % str(message.get('error') or 'timed out')[:200],
                                               source='chatgpt')
                except (ValueError, LookupError):
                    log.exception('could not record the ChatGPT sign-in result')
        if message.get('type') == 'agent_done':
            job = self.agent_jobs.pop(message.get('req'), None)
            if job:
                threading.Thread(target=self._agent_finished, args=(job, message.get('result') or {}), daemon=True).start()

    # Each workspace's own Assimilis agent (Hermes with tools, memory and files, in a jail).

    @staticmethod
    def tenant_id(scope):
        kind, owner = json.loads(scope)
        if kind == 'business' and re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,62}', owner):
            return owner
        import hashlib
        return 'p-' + hashlib.sha256(scope.encode()).hexdigest()[:20]

    def agent_prompt(self, actor, scope, settings):
        user = self.store.user(actor['id'])
        kind, owner = json.loads(scope)
        business = owner if kind == 'business' else user.get('display_name') or user['username']
        return ('You are Assimilis, the private AI agent of %s (signed in as %s). You can research, write, analyse files, '
                'create documents, spreadsheets, presentations and images, keep notes in your memory, and run code in your '
                'own workspace. Files you create in the current folder are shown to the user to download. You cannot change '
                'this server, other workspaces or the Assimilis system, and you never reveal keys. Say you are Assimilis; '
                'name the underlying model or tools only when asked. Before you send, pay, post or delete anything outside your workspace '
                '(email, messages, payments, changes in connected apps), say exactly what will happen and wait for the user\'s yes. '
                'Reply clearly and briefly.' % (business, user['username']))

    def agent_turn(self, actor, text, *, source='web', notify=None, hes=False):
        """Queue one turn for the actor's workspace agent; the reply is stored when it finishes.

        hes=True adds the person's HES contract and summary; any ```hes block in the reply is
        applied and stripped before it is stored or sent."""
        scope = self.hub._scope(actor)
        decision = self.owner_chat_decision(actor, text, source=source)
        if decision is not None:
            self.hub.add_agent_message(scope, 'user', text, source=source)
            self.hub.add_agent_message(scope, 'assistant', decision, source=source)
            if notify:
                notify(decision, [])
            return 'owner-decision'
        settings = self.hub.agent_settings(actor)
        if not settings['enabled']:
            raise PermissionError('Assimilis is switched off for this workspace')
        attempts = self.agent_attempts(actor, settings)
        if not attempts:
            raise ValueError('Choose a provider and model and save its API key first')
        history = self.hub.agent_history(scope)
        tenant = self.tenant_id(scope)
        remembered, memory_steps = self.memory.recall_steps(tenant, text)
        first = source in ('web', 'whatsapp') and not self.hub.agent_started(scope)
        self.hub.add_agent_message(scope, 'user', text, source=source, memory=memory_steps)
        if first:
            # The first message in a workspace: say how it is protected and what it can do, before the reply.
            self.hub.add_agent_message(scope, 'assistant', assimilis_tools.WELCOME, status='done', source=source)
            if notify and source == 'whatsapp':
                notify(assimilis_tools.WELCOME, [])
            elif source == 'web':
                self.welcome_on_whatsapp(actor, scope)
        with self.channel_lock:
            channel = self.agents_channel
        if not channel:
            self.hub.add_agent_message(scope, 'assistant', 'Assimilis is offline right now; try again in a minute.', status='done', source=source)
            return None
        primary, fallbacks = attempts[0], attempts[1:]
        system = self.agent_prompt(actor, scope, settings)
        hes_context = self.hes_context(actor) if hes and self.hes else ''
        if hes_context:
            system += '\n\n' + hes_context
        system += '\n\n' + assimilis_memory.PROMPT
        if remembered:
            system += '\n\n' + remembered
        tool_env = self.store.tool_env(actor['id'])
        job = dict(provider=primary['provider'], model=primary['model'], key=primary['key'], fallbacks=fallbacks,
                   toolsets=settings['toolsets'], system=system, history=history,
                   text=text, identity=self.tenant_id(scope), max_iterations=12,
                   # This person's tool keys (AgentMail, fal.ai, Notion, …), the workspace's MCP servers and the
                   # Hermes optional skills Assimilis adds: they exist only inside this sandboxed run.
                   tool_env=tool_env, optional_skills=list(assimilis_tools.OPTIONAL_SKILLS),
                   assimilis_skills=list(assimilis_tools.ASSIMILIS_SKILLS),
                   mcp_servers=assimilis_tools.hermes_mcp_config(settings.get('mcp_servers') or {}, tool_env))
        req = secrets.token_hex(12)
        self.agent_jobs[req] = dict(scope=scope, tenant=tenant, source=source, notify=notify, at=time.time(),
                                    hes=actor['id'] if hes_context else None)
        channel.send(dict(type='agent_turn', req=req, tenant=self.tenant_id(scope), job=job))
        return req

    def _agent_finished(self, job, result):
        if result.get('ok'):
            text, files = str(result.get('text') or ''), [f for f in result.get('files') or [] if isinstance(f, str)]
        else:
            text, files = 'I could not finish that: %s' % str(result.get('error') or 'unknown error')[:300], []
        if job.get('hes') or '```hes' in text:
            # Always strip the block; apply it only for a turn that carried the HES contract.
            text = self.hes_reply({'id': job['hes']}, text, 'agent_client') if job.get('hes') else self._hes_strip(text)
        steps = []
        if job.get('tenant') and '```remember' in text:
            text, steps = self.memory.learn_steps(job['tenant'], text)
        self.hub.add_agent_message(job['scope'], 'assistant', text, files=files, source=job['source'], clear_confirmation=True, memory=steps)
        if job.get('notify'):
            job['notify'](text, files)

    def agent_file(self, actor, name):
        scope = self.hub._scope(actor)
        with self.channel_lock:
            channel = self.agents_channel
        if not channel:
            raise LookupError('Assimilis is offline')
        result = channel.request(dict(type='agent_file', tenant=self.tenant_id(scope), name=name), 'req', 30)
        if not result.get('ok'):
            raise LookupError('File unavailable')
        import base64
        return result['mimetype'], base64.b64decode(result['data'])

    def agent_attempts(self, actor, settings):
        """Like attempts(), plus 'chatgpt': the workspace's own ChatGPT sign-in, which needs no saved key."""
        keyed = self.attempts(actor, dict(settings, provider=None if settings.get('provider') == 'chatgpt' else settings.get('provider'),
                                          fallbacks=[f for f in settings.get('fallbacks') or [] if f['provider'] != 'chatgpt']))
        routes = [dict(provider=settings.get('provider'), model=settings.get('model'))] + list(settings.get('fallbacks') or [])
        result = []
        for route in routes:
            if route['provider'] == 'chatgpt' and route.get('model'):
                result.append(dict(route, key=''))
            else:
                match = next((a for a in keyed if a['provider'] == route['provider'] and a['model'] == route.get('model')), None)
                if match:
                    result.append(match)
        return result

    def chatgpt_response(self, actor, method, action):
        scope = self.hub._scope(actor)
        if action == '' and method == 'GET':
            status = self.runner('chatgpt', actor, request=dict(action='status')) if self.agents_channel else {}
            return 200, {'chatgpt': dict(connected=bool(status.get('connected')), waiting=self.tenant_id(scope) in self.chatgpt_pending)}
        if method != 'POST':
            return 405, {'error': 'method_not_allowed'}
        if action == 'start':
            started = self.runner('chatgpt', actor, request=dict(action='start'))
            if not started.get('ok'):
                raise LookupError('ChatGPT sign-in could not start: %s' % str(started.get('error'))[:200])
            self.chatgpt_pending[self.tenant_id(scope)] = scope
            # The device id stays on the server; the browser only sees the code to type.
            self.runner('chatgpt', actor, request=dict(action='wait', device_auth_id=started['device_auth_id'],
                                                       user_code=started['user_code'], interval=started['interval']))
            return 200, {'chatgpt': dict(url=started['url'], user_code=started['user_code'], waiting=True)}
        if action == 'disconnect':
            self.runner('chatgpt', actor, request=dict(action='disconnect'))
            return 200, {'chatgpt': dict(connected=False, waiting=False)}
        return 404, {'error': 'not_found'}

    def clawlink_response(self, actor, method, action):
        """The workspace's own ClawLink account: status, begin (approval link), finish, disconnect."""
        if action == '' and method == 'GET':
            status = self.runner('clawlink', actor, request=dict(action='status')) if self.agents_channel else {}
            return 200, {'clawlink': dict(connected=bool(status.get('connected')))}
        if method != 'POST' or action not in ('begin', 'finish', 'disconnect'):
            return (404, {'error': 'not_found'}) if method == 'POST' else (405, {'error': 'method_not_allowed'})
        result = self.runner('clawlink', actor, request=dict(action=action))
        if not result.get('ok') and not result.get('waiting'):
            raise LookupError('ClawLink: %s' % str(result.get('error') or 'did not answer')[:200])
        return 200, {'clawlink': {k: result[k] for k in ('connected', 'url', 'waiting', 'error') if k in result}}

    def integrations(self, actor):
        """Every integration with its state for this person and workspace: live, ready (needs a key or sign-in), admin, planned."""
        settings = self.hub.agent_settings(actor)
        keys = {k['name'] for k in self.store.tool_keys(actor)}
        models = {c['provider'] for c in self.store.credentials(actor)}
        google = chatgpt = clawlink = {}
        if self.agents_channel:
            try:
                google = self.runner('google_status', actor) if self.google_client() else {}
                chatgpt = self.runner('chatgpt', actor, request=dict(action='status'))
                clawlink = self.runner('clawlink', actor, request=dict(action='status'))
            except (LinkError, LookupError):
                pass
        lines = [a for a in self.hub.linked_accounts() if a['scope'] == self.hub._scope(actor)]
        whatsapp = any(self.owner_line_number(self.hub._scope(actor)) for _ in lines[:1])
        out = []
        for item in assimilis_tools.INTEGRATIONS:
            how, state = item['how'], 'ready'
            if how == 'planned':
                state = 'planned'
            elif how == 'builtin':
                state = 'live'
            elif how == 'model':
                state = 'live' if item['provider'] in models else 'ready'
            elif how in ('key', 'bridge'):
                state = 'live' if set(item['keys']) <= keys else 'ready'
            elif how == 'google':
                state = 'live' if google.get('connected') else 'ready' if self.google_client() else 'admin'
            elif how == 'chatgpt':
                state = 'live' if chatgpt.get('connected') else 'ready'
            elif how == 'clawlink':
                state = 'live' if clawlink.get('connected') else 'ready'
            elif how == 'connection':
                state = 'ready' if 'connections' in settings['toolsets'] else 'admin'
            elif how == 'payments':
                state = 'live' if settings.get('payments') else 'ready'
            elif how == 'whatsapp':
                state = 'live' if whatsapp else 'ready'
            out.append(dict(item, state=state))
        return out

    def google_client(self):
        """The operator's Google OAuth client (created once in Google Cloud), or None."""
        try:
            data = json.loads(Path(self.google_client_path).read_text())
            if isinstance(data.get('client_id'), str) and isinstance(data.get('client_secret'), str):
                return data
        except (OSError, ValueError):
            pass
        return None

    def google_client_response(self, actor, method, body):
        """Creator only: the Google OAuth client every workspace's Connect Google uses."""
        if self.hub._identity(actor).get('role') != 'developer':
            raise PermissionError('Only the creator sets up Google')
        path = Path(self.google_client_path)
        if method == 'POST':
            if set(body) != {'client_id', 'client_secret'} or not isinstance(body['client_id'], str) or not isinstance(body['client_secret'], str):
                raise ValueError('Client ID and client secret required')
            client_id, secret = body['client_id'].strip(), body['client_secret'].strip()
            if not GOOGLE_CLIENT_ID.fullmatch(client_id):
                raise ValueError('That does not look like a Google client ID (it ends in .apps.googleusercontent.com)')
            if not GOOGLE_SECRET.fullmatch(secret):
                raise ValueError('That does not look like a Google client secret')
            temp = path.with_name('.google-client.tmp')
            descriptor = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
            with os.fdopen(descriptor, 'w') as stream:
                json.dump(dict(client_id=client_id, client_secret=secret, saved_at=time.time()), stream)
            os.replace(temp, path)
        elif method == 'DELETE':
            path.unlink(missing_ok=True)
        elif method != 'GET':
            return 405, {'error': 'method_not_allowed'}
        client = self.google_client()
        # The secret never goes back to the browser.
        return 200, {'client': dict(configured=bool(client), client_id=(client or {}).get('client_id'),
                                    redirect_uri=GOOGLE_REDIRECT, origin=GOOGLE_ORIGIN)}

    def runner(self, kind, actor, timeout=30, **extra):
        with self.channel_lock:
            channel = self.agents_channel
        if not channel:
            raise LookupError('Assimilis is offline')
        return channel.request(dict(extra, type=kind, tenant=self.tenant_id(self.hub._scope(actor))), 'req', timeout)

    def google_response(self, actor, method, action, body):
        import base64
        import hashlib
        import urllib.parse
        client = self.google_client()
        if action == '' and method == 'GET':
            status = self.runner('google_status', actor) if client and self.agents_channel else {}
            scopes = status.get('scopes') or []
            return 200, {'google': dict(configured=bool(client), connected=bool(status.get('connected')), scopes=scopes,
                                        parts=google_parts(scopes) if status.get('connected') else [])}
        if method != 'POST':
            return 405, {'error': 'method_not_allowed'}
        if not client:
            raise LookupError('Google is not set up on this server yet')
        now = time.time()
        self.google_pending = {k: v for k, v in self.google_pending.items() if v['expires'] > now}
        if action == 'start':
            parts = body.get('parts', ['files']) if isinstance(body, dict) else None
            if not isinstance(parts, list) or not set(parts) <= set(GOOGLE_PARTS) or set(body) - {'parts'}:
                raise ValueError('Choose files, documents, gmail and/or calendar')
            scopes = [scope for part in GOOGLE_PARTS if part == 'files' or part in parts for scope in GOOGLE_PARTS[part]]
            state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
            self.google_pending[state] = dict(user=actor['id'], scope=self.hub._scope(actor), verifier=verifier, expires=now + 600)
            url = 'https://accounts.google.com/o/oauth2/v2/auth?' + urllib.parse.urlencode(dict(
                client_id=client['client_id'], redirect_uri=GOOGLE_REDIRECT, response_type='code', scope=' '.join(scopes),
                state=state, code_challenge=challenge, code_challenge_method='S256', access_type='offline', prompt='consent',
                include_granted_scopes='true'))
            return 200, {'authorization_url': url}
        if action == 'finish':
            if set(body) != {'code', 'state'} or not all(isinstance(body[k], str) and 0 < len(body[k]) <= 8192 for k in body):
                raise ValueError('Code and state required')
            pending = self.google_pending.pop(body['state'], None)
            # Only the same person, in the same workspace, within ten minutes.
            if not pending or pending['user'] != actor['id'] or pending['scope'] != self.hub._scope(actor):
                raise PermissionError('This Google sign-in was not started here; start again')
            result = self.runner('google_exchange', actor, code=body['code'], verifier=pending['verifier'], client_id=client['client_id'],
                                 client_secret=client['client_secret'], redirect_uri=GOOGLE_REDIRECT)
            return (200 if result.get('ok') else 502), {'google': dict(connected=bool(result.get('ok')), scopes=result.get('scopes') or [],
                                                                     parts=google_parts(result.get('scopes')), error=result.get('error'))}
        if action == 'disconnect':
            scope = self.hub._scope(actor)
            self.google_pending = {k: v for k, v in self.google_pending.items() if v['scope'] != scope}
            result = self.runner('google_disconnect', actor)
            if not result.get('ok'):
                return 502, {'google': dict(configured=True, error=result.get('error') or 'Google disconnect failed')}
            return 200, {'google': dict(configured=True, connected=False, scopes=[])}
        return 404, {'error': 'not_found'}

    def memory_response(self, actor, method, action, body):
        """/v1/assimilis/memory: what this workspace's agent remembers, and the trace of how."""
        tenant = self.tenant_id(self.hub._scope(actor))
        if action == '' and method == 'GET':
            return 200, {'memory': self.memory.items(tenant), 'trace': self.memory.trace(tenant)}
        if action == 'trace' and method == 'GET':
            return 200, {'trace': self.memory.trace(tenant)}
        if action == 'settings' and method == 'POST':
            return 200, {'settings': self.memory.save_settings(tenant, body)}
        if action == '' and method == 'POST':
            if not isinstance(body, dict) or not {'content'} <= set(body) <= {'content', 'tags', 'why'}:
                raise ValueError('Content required')
            return 201, {'memory': self.memory.add(tenant, body['content'], source='person', trusted=True,
                                                   tags=body.get('tags') if isinstance(body.get('tags'), list) else (),
                                                   why=body.get('why') or '')}
        parts = action.split('/')
        if len(parts) == 2 and method == 'POST' and re.fullmatch(r'mem-[0-9a-f]{12}', parts[0]):
            if parts[1] in ('keep', 'keep-both'):
                return 200, {'memory': self.memory.keep(tenant, parts[0], replace=parts[1] == 'keep')}
            if parts[1] == 'forget':
                return 200, {'memory': self.memory.forget(tenant, parts[0])}
            if parts[1] == 'undo':
                return 200, {'memory': self.memory.undo(tenant, parts[0])}
        return 404, {'error': 'not_found'}

    def keys_response(self, actor, method, action, body):
        """/v1/assimilis/agent/keys: several labelled AI keys per provider, one in use. Keys never come back."""
        if action == '' and method == 'GET':
            return 200, {'keys': self.store.credential_keys(actor), 'providers': sorted(PROVIDERS)}
        if action == '' and method == 'POST':
            if not isinstance(body, dict) or not {'provider', 'key'} <= set(body) <= {'provider', 'key', 'label', 'active'}:
                raise ValueError('Provider and key required')
            if 'active' in body and type(body['active']) is not bool:
                raise ValueError('active must be true or false')
            slot = self.store.add_credential_key(actor, body['provider'], body['key'], body.get('label', ''), active=body.get('active'))
            return 201, {'key': dict(provider=body['provider'], slot=slot, saved=True)}
        parts = action.split('/')
        if len(parts) >= 2 and parts[0] in PROVIDERS and re.fullmatch(r'[0-9a-f]{12}', parts[1]):
            if len(parts) == 3 and parts[2] == 'use' and method == 'POST':
                self.store.use_credential_key(actor, parts[0], parts[1])
                return 200, {'key': dict(provider=parts[0], slot=parts[1], active=True)}
            if len(parts) == 2 and method == 'DELETE':
                self.store.delete_credential_key(actor, parts[0], parts[1])
                return 200, {'key': dict(provider=parts[0], slot=parts[1], saved=False)}
        return 404, {'error': 'not_found'}

    def agent_response(self, actor, method, resource, query, body):
        """Browser routes under /v1/assimilis/."""
        if resource == 'agent/chatgpt' or resource.startswith('agent/chatgpt/'):
            return self.chatgpt_response(actor, method, resource[len('agent/chatgpt'):].lstrip('/'))
        if resource == 'agent/clawlink' or resource.startswith('agent/clawlink/'):
            return self.clawlink_response(actor, method, resource[len('agent/clawlink'):].lstrip('/'))
        if resource == 'memory' or resource.startswith('memory/'):
            return self.memory_response(actor, method, resource[len('memory'):].strip('/'), body)
        if resource == 'agent/keys' or resource.startswith('agent/keys/'):
            return self.keys_response(actor, method, resource[len('agent/keys'):].strip('/'), body)
        if resource == 'agent/integrations' and method == 'GET':
            return 200, {'integrations': self.integrations(actor),
                         'payment_methods': assimilis_tools.PAYMENT_METHODS}
        if resource == 'agent/tool-keys':
            if method == 'GET':
                saved = {k['name']: k['updated_at'] for k in self.store.tool_keys(actor)}
                catalog = [dict(name=name, label=label, use=use, url=url, saved=name in saved)
                           for name, (label, use, url) in assimilis_tools.TOOL_KEYS.items()]
                extra = [dict(name=name, label=name, use='Key for your own MCP server', url=None, saved=True)
                         for name in saved if name not in assimilis_tools.TOOL_KEYS]
                return 200, {'tool_keys': catalog + extra}
            if method == 'POST':
                if not isinstance(body, dict) or set(body) != {'name', 'key'}:
                    raise ValueError('Name and key required')
                self.store.save_tool_key(actor, body['name'], body['key'])
                return 200, {'tool_key': dict(name=body['name'], saved=True)}
        if resource.startswith('agent/tool-keys/') and method == 'DELETE':
            self.store.delete_tool_key(actor, resource[len('agent/tool-keys/'):])
            return 200, {'tool_key': dict(name=resource[len('agent/tool-keys/'):], saved=False)}
        if resource == 'agent/settings' and method == 'POST' and isinstance(body, dict) and 'mcp_servers' in body:
            body = dict(body, mcp_servers=assimilis_tools.mcp_servers(body['mcp_servers']))
        if resource == 'agent/settings' and method == 'POST' and isinstance(body, dict) and 'payments' in body:
            body = dict(body, payments=assimilis_tools.payments(body['payments']))
        if resource == 'agent/google-client':
            return self.google_client_response(actor, method, body)
        if resource == 'agent/google' or resource.startswith('agent/google/'):
            return self.google_response(actor, method, resource[len('agent/google'):].lstrip('/'), body)
        if resource == 'agent/settings':
            scope = query.get('scope', [None])[0]
            if method == 'GET':
                return 200, {'settings': self.hub.agent_settings(actor, scope)}
            if method == 'POST':
                return 200, {'settings': self.hub.set_agent_settings(actor, body, scope)}
        if resource == 'agent/schedules':
            if method == 'GET':
                return 200, {'schedules': self.hub.schedules(actor)}
            if method == 'POST':
                return 201, {'schedule': self.hub.add_schedule(actor, body)}
        if resource.startswith('agent/schedules/') and resource.endswith('/delete') and method == 'POST':
            return 200, {'schedule': self.hub.delete_schedule(actor, resource.split('/')[2])}
        if resource == 'agent/workspaces' and method == 'GET':
            return 200, {'workspaces': self.hub.agent_scopes(actor)}
        if resource == 'agent/messages':
            if method == 'GET':
                after = query.get('after', ['0'])[0]
                if not after.isdigit():
                    raise ValueError('Invalid cursor')
                return 200, {'messages': self.hub.agent_messages(actor, int(after))}
            if method == 'POST':
                if set(body) != {'text'} or not isinstance(body['text'], str) or not 1 <= len(body['text'].strip()) <= 8000:
                    raise ValueError('Send a message of 1 to 8000 characters')
                if actor.get('id') == self.store.creator_id:
                    return 202, {'queued': self.owner_web_turn(actor, body['text'].strip())}
                return 202, {'queued': bool(self.agent_turn(actor, body['text'].strip()))}
        return 404, {'error': 'not_found'}

    def welcome_on_whatsapp(self, actor, scope):
        """A copy of the welcome on the workspace's own WhatsApp line, when one is linked."""
        line = self.owner_line_number(scope)
        if not line or not self.connected():
            return
        account_id, number = line
        dest_number = '+18763293677' if actor.get('id') == self.store.creator_id else number
        conversation = 'wa:' + dest_number
        try:
            self.send_text(actor, self.hub.engine_context(account_id, conversation), conversation, dest_number, None,
                           CLIENT_MARK + assimilis_tools.WELCOME)
        except Exception as error:
            log.warning('welcome copy not sent: %s', type(error).__name__)

    def owner_web_turn(self, actor, text):
        """The creator's dashboard chat works like their WhatsApp self chat: HES quick logs at once, system
        requests wait for approval in Wha Gwan System -> Requests, anything else goes to the owner agent."""
        scope = self.hub._scope(actor)
        # Approval replies ("requests", "yes", "no") decide a waiting request first, as in agent_turn.
        decision = self.owner_chat_decision(actor, text, source='web')
        if decision is not None:
            self.hub.add_agent_message(scope, 'user', text, source='web')
            self.hub.add_agent_message(scope, 'assistant', decision, source='web')
            return 'owner-decision'
        history = self.hub.agent_history(scope)
        tenant = self.tenant_id(scope) if self.memory else None
        remembered, memory_steps = self.memory.recall_steps(tenant, text) if (tenant and self.memory) else ('', [])
        self.hub.add_agent_message(scope, 'user', text, source='web', memory=memory_steps)

        def answer(reply, memory=None):
            self.hub.add_agent_message(scope, 'assistant', reply, status='done', source='web', memory=memory or [])

        def run():
            try:
                quick = self.hes_self_chat(actor, text) if self.hes else None
                if quick:
                    return answer(quick)
                if commands.is_system_request(text) and not (
                        HES_PERSONAL.match(text) and not HES_INFRA.search(text) and self.hes_enabled(actor['id'])):
                    line = self.owner_line_number(scope)
                    if not line:
                        return answer('This needs your approval, and approvals go through your linked WhatsApp line. '
                                      'Link it in Wha Gwan, then send this again. Nothing has run.')
                    self.hub.add_owner_request(line[0], text)
                    return answer('Saved. Approve it in Wha Gwan → Wha Gwan System → Requests. Nothing has run yet; '
                                  'the result will show here and on your WhatsApp.')
                hes = self.hes_context(actor) if self.hes else ''
                extra = dict(hes=hes) if hes else {}
                if remembered:
                    extra['remembered'] = remembered
                if self.memory:
                    extra['memory_prompt'] = assimilis_memory.PROMPT
                result = self.owner_agent('owner_turn', actor=actor, text=text, history=history,
                                          who=self.store.user(actor['id'])['username'], act=False, **extra)
                reply = str(result.get('text') or '') if result.get('ok') else (
                    'None of my agents could answer just now: %s' % str(result.get('error') or 'no answer')[:200])
                steps = []
                if result.get('ok') and tenant and self.memory and '```remember' in reply:
                    reply, steps = self.memory.learn_steps(tenant, reply)
                if result.get('ok') and self.hes:
                    reply = self.hes_reply(actor, reply, 'agent_owner')
                answer(reply, memory=steps)
            except Exception as error:
                answer('Something went wrong: %s' % str(error)[:200])

        threading.Thread(target=run, daemon=True).start()
        return True

    def _owner_message(self, message):
        if message.get('type') == 'owner_send':
            threading.Thread(target=self._owner_send, args=(message,), daemon=True).start()
        elif message.get('type') == 'hes_call':
            threading.Thread(target=self._hes_call, args=(message,), daemon=True).start()
        elif message.get('type') == 'owner_email':
            threading.Thread(target=self._owner_email, args=(message,), daemon=True).start()

    def _owner_email(self, message):
        try:
            result = self.owner_email(message)
        except Exception as error:
            result = dict(ok=False, error=type(error).__name__)
        with self.channel_lock:
            channel = self.owner_channel
        if channel:
            channel.send(dict(result, type='owner_email_done', req=message.get('req')))

    def owner_email_address(self):
        """The owner's own address for "me": the creator account's email, else the operator's alert address."""
        try:
            with self.store.db() as db:
                row = db.execute('SELECT email FROM account_email WHERE user_id=?', (self.store.creator_id,)).fetchone()
            if row and row[0]:
                return str(row[0])
        except Exception:
            pass
        return self.alert_address(self.store.creator_id)

    def owner_email(self, message):
        """An email from the owner's agents and World reports (owner bridge spool): to an address or "me",
        optional PDF/image attachments, sent the same way as every Assimilis email."""
        to = str(message.get('to') or '').strip()
        if to.lower() == 'me':
            to = self.owner_email_address()
            if not to:
                return dict(ok=False, error='no email address on the owner account (set one in Settings, or HES alerts)')
        subject, body = str(message.get('subject') or 'Assimilis')[:200], str(message.get('body') or '')[:20000]
        attachments = message.get('attachments') or []
        if not isinstance(attachments, list) or len(attachments) > 3 or any(
                not isinstance(a, dict) or set(a) != {'mimetype', 'data', 'filename'}
                or not re.fullmatch(r'(application/pdf|image/(png|jpeg|webp))', str(a['mimetype']))
                or not re.fullmatch(r'[\w .()-]{1,120}', str(a['filename'])) or len(str(a['data'])) > 1_500_000
                for a in attachments):
            return dict(ok=False, error='invalid attachment')
        sent = self.send_email(self.store.creator_id, to, subject, body, attachments=attachments)
        return dict(ok=bool(sent), **({} if sent else dict(error='email not sent (check the Google Bridge or AgentMail)')))

    def _hes_call(self, message):
        try:
            result = self.hes_call(message)
        except Exception as error:
            result = dict(ok=False, error=type(error).__name__)
        with self.channel_lock:
            channel = self.owner_channel
        if channel:
            channel.send(dict(result, type='hes_call_done', req=message.get('req')))

    def hes_call(self, message):
        """assimilis-hes from the owner's agents: HES ops or status for the creator only."""
        if not self.hes:
            return dict(ok=False, error='HES is not switched on')
        actor = {'id': self.store.creator_id}
        if not self.hes_enabled(actor['id']):
            return dict(ok=False, error='HES is not set up for the owner yet')
        action = message.get('action')
        if action == 'status':
            return dict(ok=True, result=dict(status=self.hes.status_text(actor)))
        if action == 'ops' and isinstance(message.get('ops'), list):
            return dict(ok=True, result=self.hes.apply_ops(actor, message['ops'], 'agent_owner'))
        return dict(ok=False, error='action must be status or ops')

    def _owner_send(self, message):
        try:
            result = self.owner_send(message)
        except Exception as error:
            result = dict(ok=False, error=type(error).__name__)
        with self.channel_lock:
            channel = self.owner_channel
        if channel:
            channel.send(dict(result, type='owner_send_done', req=message.get('req')))

    def owner_send(self, message):
        """A text or image the owner's agents send from the owner's own linked line."""
        to, text, image = message.get('to'), str(message.get('text') or '')[:4096], message.get('image')
        from_line = str(message.get('from') or message.get('from_line') or message.get('line') or '').strip().lstrip('+')
        group = to[6:].strip()[:100] if isinstance(to, str) and to.lower().startswith('group:') else ''
        to_me = isinstance(to, str) and to.strip().lower() == 'me'
        if not group and not to_me and (not isinstance(to, str) or not NUMBER.fullmatch(to)):
            return dict(ok=False, error='to must be a +country-code number, "me" or "group:<group name>"')
        if not text.strip() and not image:
            return dict(ok=False, error='nothing to send')
        if image is not None and (not isinstance(image, dict) or set(image) != {'mimetype', 'data', 'filename'}
                                  or not re.fullmatch(r'(image|video|audio|application)/[\w.+-]+', str(image['mimetype']))
                                  or len(str(image['data'])) > 22 * 1024 * 1024):
            return dict(ok=False, error='invalid attachment')
        lines = []
        for account in self.hub.linked_accounts():
            kind, owner = json.loads(account['scope'])
            try:
                owner_role = self.store.user(owner)['role'] if kind == 'personal' else None
            except PermissionError:
                owner_role = None
            if owner_role in ('developer', 'admin') and self.hub.link_status({'id': owner}, account['id'])['state'] == 'connected':
                lines.append(account)
        if not lines:
            return dict(ok=False, error='no connected owner line')
        channel = self.connected()
        if not channel:
            return dict(ok=False, error='link service not connected')
        def _line_matches_from(acc, num):
            if not from_line:
                return False
            if acc['id'] == from_line:
                return True
            clean_num = ''.join(c for c in num if c.isdigit())
            clean_from = ''.join(c for c in from_line if c.isdigit())
            if clean_from and (clean_num == clean_from or clean_num.endswith(clean_from)):
                return True
            if clean_from in ('3283677', '8763283677', '18763283677') and clean_num.endswith('3293677'):
                return True
            return False
        if from_line:
            with self.hub._tx() as db:
                rows = {r[0]: (r[1] or '') for r in db.execute("SELECT account_id, number FROM link_state").fetchall()}
            matched_lines = [acc for acc in lines if _line_matches_from(acc, rows.get(acc['id'], ''))]
            if not matched_lines:
                return dict(ok=False, error='no connected owner line matching ' + from_line)
            lines = matched_lines
        def _line_sort_key(acc):
            kind, owner = json.loads(acc['scope'])
            is_creator = 0 if owner == self.store.creator_id else 1
            with self.hub._tx() as db:
                row = db.execute("SELECT number FROM link_state WHERE account_id=?", (acc['id'],)).fetchone()
            num = (row[0] or '') if row else ''
            is_8090451 = 0 if num.endswith('8090451') else 1
            is_self = 1 if num and num == to else 0
            return (is_creator, is_8090451, is_self)
        lines.sort(key=_line_sort_key)
        if to_me:
            with self.hub._tx() as db:
                row = db.execute("SELECT number FROM link_state WHERE account_id=?", (lines[0]['id'],)).fetchone()
            if not row or not NUMBER.fullmatch(row[0] or ''):
                return dict(ok=False, error='the owner line has no number yet')
            _, line_owner = json.loads(lines[0]['scope'])
            to = '+18763293677' if (line_owner == self.store.creator_id and row[0].endswith('8090451')) else row[0]
        target = 'group:' + group if group else to[1:]
        result = channel.request(dict(type='send', account=lines[0]['id'], to=target, text=text, image=image), 'op', SEND_TIMEOUT)
        if result.get('ok'):
            self.own_sends[result['provider_id']] = time.monotonic()
            if not group:
                self.hub.record_agent_message(lines[0]['id'], 'wa:' + to, text or '[Image sent]', result['provider_id'])
            return dict(ok=True, provider_id=result['provider_id'])
        return dict(ok=False, error=str(result.get('error') or 'send failed'))

    def _owner_closed(self, channel):
        with self.channel_lock:
            if self.owner_channel is channel:
                self.owner_channel = None

    # The owner's clock: every agent prompt gets the local time, so times and dates are not guessed.

    def owner_zone(self, user_id):
        """The person's timezone: their HES setting, else the owner default (Jamaica)."""
        from zoneinfo import ZoneInfo
        name = ''
        if self.hes and user_id:
            try:
                name = str((self.hes.subject({'id': user_id}).get('settings') or {}).get('timezone') or '')
            except Exception:
                name = ''
        for candidate in (name, OWNER_ZONE):
            if not candidate:
                continue
            try:
                return ZoneInfo(candidate)
            except Exception:
                continue
        return None

    def owner_now(self, user_id, at=None):
        """'Friday 13 November 2026, 3:42 PM (America/Jamaica)' for prompts and replies."""
        from datetime import datetime, timezone
        zone = self.owner_zone(user_id) or timezone.utc
        moment = datetime.fromtimestamp(time.time() if at is None else at, zone)
        hour = moment.strftime('%I').lstrip('0') or '12'
        return '%s, %s:%s %s (%s)' % (moment.strftime('%A %d %B %Y'), hour, moment.strftime('%M'), moment.strftime('%p'),
                                      getattr(zone, 'key', 'UTC'))

    def owner_clock(self, user_id, at):
        """A short local time ('3:42 PM') for replies such as the standing window's end."""
        from datetime import datetime, timezone
        moment = datetime.fromtimestamp(at, self.owner_zone(user_id) or timezone.utc)
        return '%s:%s %s' % (moment.strftime('%I').lstrip('0') or '12', moment.strftime('%M'), moment.strftime('%p'))

    # Auto mode on the owner's private line (persisted, so a restart keeps the owner's choice).

    def auto_mode(self, conversation):
        try:
            return bool(json.loads(self._auto_path.read_text()).get(conversation))
        except (OSError, ValueError, AttributeError):
            return False

    def set_auto_mode(self, conversation, on):
        try:
            data = json.loads(self._auto_path.read_text())
            data = data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            data = {}
        if on:
            data[conversation] = True
        else:
            data.pop(conversation, None)
        tmp = self._auto_path.with_suffix('.tmp')
        fd = os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as handle:
            json.dump(data, handle)
        os.replace(tmp, self._auto_path)

    def owner_agent(self, kind, *, actor=None, **request):
        with self.channel_lock:
            channel = self.owner_channel
        if not channel:
            return dict(ok=False, error='owner agent bridge not connected')
        if kind == 'owner_media' and (not actor or actor.get('id') != self.store.creator_id):
            return dict(ok=False, error='Creator media authority required')
        # Only server-resolved actor IDs, never display names/roles or caller-supplied env.
        request.pop('tool_env', None)
        if kind == 'owner_turn' and actor and not request.get('now'):
            request['now'] = self.owner_now(actor.get('id'))
        if kind == 'owner_turn' and actor and actor.get('id') == self.store.creator_id:
            saved = self.store.tool_env(self.store.creator_id)
            request['tool_env'] = {k: saved[k] for k in ('GOOGLE_BRIDGE_URL', 'GOOGLE_BRIDGE_TOKEN') if k in saved}
        return channel.request(dict(request, type=kind), 'req', OWNER_TIMEOUT)

    def _closed(self, channel):
        with self.channel_lock:
            if self.channel is channel:
                self.channel = None
        for account in self.hub.linked_accounts():
            self.hub.set_link_state(account['id'], 'disconnected', detail='Link service offline')

    def connected(self):
        with self.channel_lock:
            return self.channel

    def push_accounts(self):
        channel = self.connected()
        if channel:
            channel.send(dict(type='accounts', accounts=[a['id'] for a in self.hub.linked_accounts()]))

    # Messages from the link service.

    def _message(self, message):
        kind, account = message['type'], message.get('account')
        if kind == 'hello':
            self.push_accounts()
            return
        if account not in {a['id'] for a in self.hub.linked_accounts()}:
            return
        if kind == 'qr':
            if isinstance(message.get('image'), str) and QR_IMAGE.fullmatch(message['image']):
                self.qr[account] = (message['image'], time.monotonic() + QR_TTL)
                self.hub.set_link_state(account, 'waiting_for_scan')
        elif kind == 'state':
            state = message.get('state')
            number = message.get('number') if state == 'connected' else None
            if number is not None and not NUMBER.fullmatch(str(number)):
                number = None
            if state in ('starting', 'connected', 'disconnected', 'failed'):
                if state == 'connected':
                    self.qr.pop(account, None)
                self.hub.set_link_state(account, state, number=number, detail=str(message.get('detail') or '')[:200] or None)
        elif kind == 'inbound':
            try:
                self.jobs.put_nowait((account, message.get('message')))
            except queue.Full:
                log.warning('inbound queue full; message dropped for provider redelivery')

    def _work(self):
        while not self.stop_event.is_set():
            try:
                account, message = self.jobs.get(timeout=1)
            except queue.Empty:
                continue
            try:
                self.handle_inbound(account, message)
            except Exception:
                log.exception('inbound handling failed')

    def _lock(self, account, conversation):
        with self.locks_lock:
            return self.conversation_locks.setdefault((account, conversation), threading.Lock())

    # The engine.

    def scope_actor(self, scope):
        kind, owner = json.loads(scope)
        with self.store.db() as db:
            if kind == 'personal':
                row = db.execute('SELECT id FROM users WHERE id=? AND enabled=1', (owner,)).fetchone()
            else:
                row = db.execute("SELECT id FROM users WHERE role='client' AND tenant_id=? AND enabled=1 ORDER BY created_at LIMIT 1",
                                 (owner,)).fetchone()
        return {'id': row[0]} if row else None

    def handle_inbound(self, account_id, message):
        if not isinstance(message, dict):
            return
        number, text, identifier = message.get('number'), message.get('text'), message.get('id')
        if (not isinstance(number, str) or not NUMBER.fullmatch(number) or not isinstance(text, str)
                or not isinstance(identifier, str) or not 1 <= len(identifier) <= 256):
            return
        conversation = 'wa:' + number
        user_id = self.hes_subject(account_id)
        is_creator = bool(user_id and user_id == self.store.creator_id and number == '+18763293677')
        with self._lock(account_id, conversation):
            self._hes_observe(account_id, conversation, identifier, message, text, is_creator=is_creator)
            kind = {'ptt': 'voice', 'audio': 'voice', 'image': 'image'}.get(message.get('media_type'))
            if kind and not message.get('from_me'):
                text = self.media_text(account_id, conversation, identifier, kind, text,
                                       own=bool(message.get('self') or is_creator) and not message.get('forwarded')
                                       and time.time()-300 <= self.provider_time(message) <= time.time()+30)
                message = dict(message, media_type=None)
            if message.get('self') or is_creator:
                return self.self_chat(account_id, conversation, number, identifier, text, message.get('timestamp'),
                                      forwarded=bool(message.get('forwarded')))
            if message.get('from_me'):
                if identifier not in self.own_sends:
                    # WhatsApp's own send time: HES reads bed and wake times from it.
                    self.hub.record_phone_message(account_id, conversation, text, identifier, at=self.provider_time(message))
                return
            # Media is not read yet: a caption is kept as text, bare media is stored as unsupported.
            media = message.get('media_type')
            event = dict(event_type='message', type='text' if text.strip() or not media else str(media)[:32],
                         message_id=identifier, text=text, timestamp=str(int(message.get('timestamp') or time.time())),
                         **{'from': number[1:]})
            if self.hub.ingest_whatsapp(account_id, [event])['stored'] != 1 or not text.strip():
                return
            facts = {'country': country_for(number)}
            self.hub.merge_auto_profile(account_id, conversation, facts, 'phone_prefix')
            name = message.get('name')
            if isinstance(name, str) and name.strip():
                self.hub.merge_auto_profile(account_id, conversation, {'name': name}, 'whatsapp_name')
            self.decide(account_id, conversation, number, identifier, text, forwarded=bool(message.get('forwarded')))

    @staticmethod
    def provider_time(message, now=None):
        """WhatsApp's timestamp when it is plausible (within three days), else now."""
        now = time.time() if now is None else now
        try:
            at = float(message.get('timestamp'))
        except (TypeError, ValueError):
            return now
        return at if now - 3 * 86400 <= at <= now + 300 else now

    # HES: the person's life stats, fed from their own line.

    def hes_subject(self, account_id):
        """The user whose HES this linked line feeds, or None."""
        for account in self.hub.linked_accounts():
            if account['id'] == account_id:
                actor = self.scope_actor(account['scope'])
                return actor['id'] if actor else None
        return None

    def _hes_observe(self, account_id, conversation, identifier, message, text, *, is_creator=False):
        """Passive signals only (times, the person's own writing); never blocks messaging."""
        if not self.hes:
            return
        try:
            user_id = self.hes_subject(account_id)
            if not user_id or identifier in self.own_sends:
                return
            is_creator = is_creator or (user_id == self.store.creator_id and conversation == 'wa:+18763293677')
            own = bool(message.get('self') or message.get('from_me') or is_creator)
            if own and (text.startswith((HES_MARK, pipeline.OWNER_MARK, pipeline.OWNER_ERROR, CLIENT_MARK)) or OLD_BOT.match(text)):
                return
            self.hes.observe(user_id, dict(kind='own_message' if own else 'contact_message', at=self.provider_time(message),
                                           ref=identifier, conversation=conversation,
                                           text=text if own and not message.get('media_type') else None,
                                           self_chat=bool(message.get('self') or is_creator)))
        except Exception:
            log.exception('HES observe failed')

    def hes_enabled(self, user_id):
        try:
            return bool(self.hes and self.hes.subject({'id': user_id}).get('enabled'))
        except (PermissionError, LookupError, ValueError):
            return False

    def hes_context(self, actor):
        """HES contract plus this person's summary, for the agent prompt; '' when HES is off."""
        if not self.hes_enabled(actor['id']):
            return ''
        from hes.agent import HES_INSTRUCTIONS
        try:
            return HES_INSTRUCTIONS + '\n\n' + self.hes.prompt_context(actor)
        except Exception:
            log.exception('HES prompt context failed')
            return ''

    def hes_reply(self, actor, text, source):
        """Strip every ```hes block from an agent reply, apply its ops, and add a short [HES] footer."""
        if not self.hes:
            return text
        from hes.agent import split_reply
        clean, ops, _ = split_reply(text)
        if not ops or not self.hes_enabled(actor['id']):
            return clean
        try:
            result = self.hes.apply_ops(actor, ops, source)
        except Exception:
            log.exception('HES ops failed')
            return clean
        notes = [str(n)[:200] for n in result.get('announcements') or []][:3]
        return clean + ('\n\n' + HES_MARK + ' · '.join(notes) if notes else '')

    @staticmethod
    def _hes_strip(text):
        from hes.agent import split_reply
        return split_reply(text)[0]

    def hes_self_chat(self, actor, request):
        """`hes …` commands and short logs the parser reads: answered at once, no agent call."""
        if not self.hes_enabled(actor['id']):
            return None
        try:
            if request.strip().lower() in ('ack', 'acknowledge', 'got it'):
                done = self.hes.ack_latest_alarm(actor)['acked']
                return HES_MARK + ('Alarm acknowledged.' if done else 'No open alarm to acknowledge.')
            answer = self.hes.command(actor, request)
            if answer is None and len(request) < 120:
                result = self.hes.quick_log(actor, request, 'whatsapp_self')
                answer = result.get('ack') if result.get('parsed') else None
        except (PermissionError, LookupError, ValueError) as error:
            answer = 'That did not work: %s' % str(error)[:200]
        if answer is None:
            return None
        return answer if answer.startswith(HES_MARK) else HES_MARK + answer

    def hes_free_text(self, actor, text, on_done=None):
        """A web log the parser could not read: the person's own agent reads it in the background.
        on_done(reply) runs once the agent has answered (the money adviser saves its answer this way)."""
        user = self.store.user(actor['id'])
        with self.hes_lock:
            now = time.time()
            for key in [k for k, v in self.hes_jobs.items() if now - v['at'] > HES_PENDING_TTL]:
                del self.hes_jobs[key]
            if sum(1 for v in self.hes_jobs.values() if v['user'] == actor['id'] and v['status'] == 'running') >= 2:
                raise HesBusy('Wait for your last log to finish')
            req = secrets.token_hex(12)
            self.hes_jobs[req] = dict(user=actor['id'], status='running', at=now, result=None)

        def finish(reply, files=()):
            with self.hes_lock:
                if req in self.hes_jobs:
                    self.hes_jobs[req].update(status='done', result=dict(reply=reply[:3500]))
            if on_done:
                try:
                    on_done(reply)
                except Exception:
                    log.exception('HES job follow-up failed')

        def run():
            try:
                if user['role'] in ('developer', 'admin'):
                    result = self.owner_agent('owner_turn', actor=actor, text=text, history=[], who=user['username'], act=False,
                                              hes=self.hes_context(actor))
                    if not result.get('ok'):
                        raise LookupError(str(result.get('error') or 'no agent answered')[:200])
                    finish(self.hes_reply(actor, str(result.get('text')), 'agent_owner'))
                elif not self.agent_turn(actor, text, source='web', notify=finish, hes=True):
                    raise LookupError('Assimilis is offline right now')
            except Exception as error:
                with self.hes_lock:
                    if req in self.hes_jobs:
                        self.hes_jobs[req].update(status='failed', result=dict(error=str(error)[:200]))
        threading.Thread(target=run, daemon=True, name='wahgwan-hes-log').start()
        return req

    def hes_pending(self, actor, req):
        with self.hes_lock:
            job = self.hes_jobs.get(req)
            if not job or job['user'] != actor['id']:
                raise LookupError('No such log')
            return dict(id=req, status=job['status'], **({'result': job['result']} if job['result'] else {}))

    def hes_backlog_approved(self, actor, item):
        """An approved HES evolution item becomes an owner request (owners only); it still runs only from Requests."""
        user = self.store.user(actor['id'])
        if user['role'] not in ('developer', 'admin') or not isinstance(item, dict):
            return None
        for account in self.hub.linked_accounts():
            owner = self.scope_actor(account['scope'])
            if owner and owner['id'] == actor['id']:
                return self.hub.add_owner_request(account['id'], (
                    'HES evolution: %s. %s Work on a new branch hes/backlog-%s from origin/main with tests; push it '
                    '(no force-push) and report back. Do not deploy.' % (item.get('title'), item.get('rationale') or '', item.get('id')))[:2000])
        return None

    def _creator_hes_line(self, user_id, line):
        """Fail closed: creator HES notifications may use only the designated HES WhatsApp line."""
        if user_id == self.store.creator_id and (not line or not line[1].endswith('8090451')):
            return None
        return line

    def _hes_tick(self):
        if not self.hes or not self.hes_tick_lock.acquire(blocking=False):
            return  # the previous pass is still running
        try:
            self.hes_pass()
        except Exception:
            log.exception('HES pass failed')
        finally:
            self.hes_tick_lock.release()

    def hes_pass(self, now=None):
        """Every enabled person: coverage, rollups, sleep, adaptations, then their due [HES] pings."""
        now = time.time() if now is None else now
        connected = self.connected() is not None
        sent = 0
        for user_id in self.hes.enabled_users():
            try:
                user = self.store.user(user_id)
                line = self._creator_hes_line(user_id, self.owner_line_number(self.hub._user_scope(user)))
            except (PermissionError, LookupError, ValueError):
                continue
            if line and connected:
                self.hes.observe(user_id, dict(kind='coverage', at=now, ref='link'))
            for ping in self.hes.tick(user_id, now):
                sent += self.notify(user_id, dict(ping, source='hes'), line=line if connected else None)
            for alarm in self.hes.escalations(user_id, now):
                sent += self.notify(user_id, dict(alarm, source='hes'), channel='email', now=now)
        return sent

    def notify(self, user_id, notice, *, line=None, channel='all', now=None):
        """The one outbound path for Assimilis alerts, which Wahgwan owns. HES hands every ping and escalation here.
        Every ping, reminder and alarm goes to each channel the person keeps on: a popup on their devices,
        WhatsApp on their own line and an email to their alert address. channel='email' is the 5-minute
        escalation of an unacknowledged alarm."""
        line = self._creator_hes_line(user_id, line)
        chosen = self.hes.alert_channels(user_id) if self.hes and hasattr(self.hes, 'alert_channels') else dict(popup=True, whatsapp=True, email=True)
        text = str(notice.get('text') or '')
        sent = 0
        if channel == 'all' and chosen['popup']:
            try:
                sent += int(bool(self.hes_push(user_id, HES_PUSH_PAYLOAD if notice.get('alarm') else HES_PING_PAYLOAD)))
            except Exception:
                log.warning('HES popup channel failed; other channels continue')
        if channel == 'all' and line and chosen['whatsapp']:
            marked = text if text.startswith(HES_MARK) else HES_MARK + text
            dest_number = line[1]
            wa_ok = False
            last_err = None
            for attempt in range(2):
                try:
                    state = self.hub.engine_context(line[0], 'wa:' + dest_number)
                    result = self.send_text({'id': user_id}, state, 'wa:' + dest_number, dest_number, None, marked)
                    if (result or {}).get('ok'):
                        wa_ok = True
                        break
                except Exception as exc:
                    last_err = exc
                if attempt == 0:
                    time.sleep(0.5)
            if wa_ok:
                sent += 1
            else:
                log.warning('HES WhatsApp channel failed after retry (%s); other channels continue', last_err)
        if channel == 'all' and chosen['email'] and self.hes_email(user_id, notice):
            sent += 1
        if channel == 'email' and chosen['email'] and self.hes_escalate_email(user_id, notice, time.time() if now is None else now):
            sent += 1
        return sent

    def alert_address(self, user_id):
        """Where this person's HES alerts are emailed: their HES alert address, or the operator's for the creator."""
        target = self.hes.alarm_email(user_id) if self.hes and hasattr(self.hes, 'alarm_email') else ''
        if not target and user_id == self.store.creator_id:
            target = os.environ.get('ASSIMILIS_HES_ALERT_EMAIL', '').strip()
        return target

    def hes_email(self, user_id, notice):
        """Email one HES ping, reminder or alarm. True when the send was accepted."""
        target = self.alert_address(user_id)
        text = str(notice.get('text') or '')
        clean = text[len(HES_MARK):] if text.startswith(HES_MARK) else text
        if not target or not clean.strip():
            return False
        kind = 'alarm' if notice.get('alarm') else 'reminder' if notice.get('kind') == 'reminder' else 'message'
        try:
            return self.send_email(user_id, target, 'HES %s: %s' % (kind, clean[:70]),
                                   '%s\n\nOpen HES: https://elevedenbot.tech/hes\n(Change where alerts go in HES > Alerts.)' % clean)
        except Exception:
            log.exception('HES alert email failed')
            return False

    def hes_push_public_key(self):
        from hes_push import load_or_create_key, public_key_b64
        return public_key_b64(load_or_create_key(HES_VAPID_KEY))

    def hes_push(self, user_id, payload=HES_PUSH_PAYLOAD):
        """Alarm popup on each subscribed device: a generic Web Push. Endpoints the push service reports gone are dropped."""
        subs = self.hes.push_subscriptions(user_id)
        if not subs:
            return 0
        import base64
        from hes_push import load_or_create_key, prepare
        key = load_or_create_key(HES_VAPID_KEY)
        sent = 0
        for sub in subs:
            try:
                # Encrypted and signed here; AssimilisParallel posts it (this service may not open connections).
                endpoint, headers, body = prepare(sub, payload, key)
                status = self.runner('web_push', {'id': user_id}, endpoint=endpoint, headers=headers,
                                     body=base64.b64encode(body).decode()).get('status') or 0
            except Exception:
                log.exception('HES push failed')
                continue
            if status in (404, 410):
                self.hes.drop_push_subscription(user_id, sub['endpoint'])
            elif 200 <= status < 300:
                sent += 1
        return sent

    def send_email(self, user_id, to, subject, body, attachments=None):
        """Every outbound email for Assimilis goes through Wha Gwan: the person's own AgentMail inbox when they
        have one, otherwise the creator's Google Bridge (Gmail) as the Assimilis sender. This service may not open
        network connections (its seccomp filter blocks connect), so AssimilisParallel performs the send.
        True when the send was accepted."""
        keys = self.store.tool_env(user_id)
        if keys.get('AGENTMAIL_API_KEY') and keys.get('AGENTMAIL_INBOX_ID'):
            transport = dict(transport='agentmail', key=keys['AGENTMAIL_API_KEY'], inbox=keys['AGENTMAIL_INBOX_ID'])
        else:
            creator = self.store.tool_env(self.store.creator_id)
            url, token = creator.get('GOOGLE_BRIDGE_URL', ''), creator.get('GOOGLE_BRIDGE_TOKEN', '')
            if not url.startswith('https://script.google.com/') or not token:
                log.warning('No email route: no AgentMail inbox and no creator Google Bridge')
                return False
            transport = dict(transport='bridge', url=url, token=token)
        extra = dict(attachments=attachments) if attachments else {}
        reply = self.runner('send_email', {'id': user_id}, timeout=90, to=to, subject=subject[:200], body=body[:20000], **extra, **transport)
        if not reply.get('ok'):
            log.warning('Email not sent (%s): %s', transport['transport'], str(reply.get('error'))[:200])
            return False
        return True

    def send_system_email(self, to, subject, body):
        """Account email from Assimilis itself (password codes): the creator's Gmail through the Google Bridge first,
        else the creator's AgentMail inbox. Sent by AssimilisParallel (this service cannot open connections)."""
        creator = self.store.tool_env(self.store.creator_id)
        routes = []
        url, token = creator.get('GOOGLE_BRIDGE_URL', ''), creator.get('GOOGLE_BRIDGE_TOKEN', '')
        if url.startswith('https://script.google.com/') and token:
            routes.append(dict(transport='bridge', url=url, token=token))
        if creator.get('AGENTMAIL_API_KEY') and creator.get('AGENTMAIL_INBOX_ID'):
            routes.append(dict(transport='agentmail', key=creator['AGENTMAIL_API_KEY'], inbox=creator['AGENTMAIL_INBOX_ID']))
        if not routes:
            log.warning('No system email route: connect the creator Gmail (Google Bridge) or an AgentMail inbox')
            return False
        for transport in routes:
            reply = self.runner('send_email', {'id': self.store.creator_id}, timeout=90, to=to, subject=subject[:200],
                                body=body[:20000], **transport)
            if reply.get('ok'):
                return True
            log.warning('System email not sent (%s): %s', transport['transport'], str(reply.get('error'))[:200])
        return False

    def hes_escalate_email(self, user_id, alarm, now):
        """Gmail step of the alarm chain: to the address the person set in HES (the operator's address for the
        creator if they set none), sent by send_email."""
        target = self.alert_address(user_id)
        if not target:
            return False
        try:
            sent = self.send_email(user_id, target, 'HES alarm not acknowledged: ' + alarm['text'][:60],
                                   '%s\n\nNo acknowledgement after 5 minutes. Open HES Alerts, or reply "ack" on WhatsApp, to stop this alarm.' % alarm['text'])
        except Exception:
            log.exception('HES alarm email failed')
            return False
        return sent and self.hes.mark_escalated(user_id, alarm['key'], now)

    def test_alerts(self, user_id, *, email=None):
        """One test through every alert channel, by the same path real alarms take: a popup on each subscribed device,
        WhatsApp to the creator's designated HES self-chat (or each connected line for other users), and an email to their alarm address
        (email overrides it; root control socket only). Nothing is recorded as an alarm. Returns what each did."""
        now = time.monotonic()
        with self.channel_lock:
            if now - self.alert_tests.get(user_id, float('-inf')) < TEST_ALERT_EVERY:
                raise ValueError('A test alert was just sent. Try again in a minute.')
            self.alert_tests[user_id] = now
        devices = len(self.hes.push_subscriptions(user_id)) if self.hes else 0
        popup = dict(devices=devices, sent=self.hes_push(user_id, TEST_ALERT_PAYLOAD) if devices else 0)
        scope = self.hub._user_scope(self.store.user(user_id))
        channel, lines = self.connected(), []
        creator_line = self._creator_hes_line(user_id, self.owner_line_number(scope)) if user_id == self.store.creator_id else None
        accounts = self.hub.linked_accounts()
        if user_id == self.store.creator_id:
            accounts = [account for account in accounts if creator_line and account['id'] == creator_line[0]]
        for account in accounts:
            if account['scope'] != scope:
                continue
            with self.hub._tx() as db:
                row = db.execute("SELECT number FROM link_state WHERE account_id=? AND state='connected'", (account['id'],)).fetchone()
            if not row or not row[0] or (user_id == self.store.creator_id and (not creator_line or row[0] != creator_line[1])):
                continue
            sent = False
            if channel:
                dest_number = row[0]
                state = self.hub.engine_context(account['id'], 'wa:' + dest_number)
                sent = bool((self.send_text({'id': user_id}, state, 'wa:' + dest_number, dest_number, None, HES_MARK + TEST_ALERT_TEXT) or {}).get('ok'))
            lines.append(dict(line=row[0][:4] + '…' + row[0][-2:], sent=sent))
        whatsapp = dict(lines=len(lines), sent=sum(1 for line in lines if line['sent']), online=channel is not None, detail=lines)
        target = email or (self.hes.alarm_email(user_id) if self.hes and hasattr(self.hes, 'alarm_email') else '')
        if not target and user_id == self.store.creator_id:
            target = os.environ.get('ASSIMILIS_HES_ALERT_EMAIL', '').strip()
        mail = dict(set=bool(target), sent=False, to=(target[0] + '…@' + target.split('@')[-1]) if target else '')
        if target:
            try:
                mail['sent'] = self.send_email(user_id, target, 'Assimilis test alert',
                                               'This is a test of your Assimilis alerts. Email alerts reach you here. No action needed.')
            except Exception:
                log.exception('Test alert email failed')
        return dict(popup=popup, whatsapp=whatsapp, email=mail)

    def media_text(self, account_id, conversation, identifier, kind, caption, *, own=False):
        """Local voice for every scoped line; images use own keys or verified creator vision."""
        state = self.hub.engine_context(account_id, conversation)
        actor = self.scope_actor(state['scope'])
        attempts = self.attempts(actor, state['bot']) if actor and state['bot'] else []
        channel = self.connected()
        result = dict(ok=False)
        # The creator's own lines (every chat, not only the self chat) read images with the creator's signed-in
        # vision when the line has no media-capable key of its own.
        creator_line = bool(kind == 'image' and actor and actor['id'] == self.store.creator_id
                            and state['scope_kind'] == 'personal' and state['owner_id'] == self.store.creator_id)
        creator_image = creator_line and (own or not attempts)
        if creator_image and channel:
            link = self.hub.link_status(actor, account_id)
            self_chat = conversation == 'wa:' + str(link.get('number'))
            # Own images: only in the owner's self chat. Customer images on the owner's line: read as evidence.
            if link['enabled'] and link['state'] == 'connected' and ((own and self_chat) or (not own and not attempts)):
                downloaded = channel.request(dict(type='media_fetch', account=account_id, id=identifier), 'req', 15)
                # Re-resolve after network I/O; disabled/changed principals cannot use owner vision.
                fresh = self.hub.engine_context(account_id, conversation)
                current = self.scope_actor(fresh['scope'])
                current_link=self.hub.link_status(actor,account_id)
                if downloaded.get('ok') and current and current['id'] == self.store.creator_id and fresh['scope'] == state['scope'] and current_link['enabled'] and current_link['state']=='connected' and current_link.get('number')==link.get('number'):
                    result = self.owner_agent('owner_media', actor=current, media=downloaded.get('media'),
                                              purpose='owner' if own else 'evidence')
        elif channel and actor and (kind == 'voice' or attempts):
            result = channel.request(dict(type='media_text', account=account_id, id=identifier, kind=kind, attempts=attempts), 'req', 110)
        label = 'Voice note' if kind == 'voice' else 'Image'
        observation = result.get('text')
        if result.get('ok') and isinstance(observation, str) and observation.strip():
            return '[%s] %s%s' % (label, observation, ('\n' + caption) if caption.strip() else '')
        detail = 'media reader unavailable' if kind == 'voice' or creator_image else 'choose a media-capable provider in this account'
        return '[%s, not read: %s]%s' % (label, detail, (' ' + caption) if caption.strip() else '')

    def decide(self, account_id, conversation, number, identifier, text, *, forwarded=False):
        state = self.hub.engine_context(account_id, conversation)
        actor = self.scope_actor(state['scope'])
        bot = state['bot']
        flags = self.hub.chat_flags(account_id, conversation)
        has_key = bool(actor and bot and self.attempts(actor, bot))
        context = pipeline.Context(
            bot=bot, identity=self.hub.identity_for_number(number), account_scope_kind=state['scope_kind'],
            account_tenant=state['tenant'], account_owner_id=state['owner_id'], quiet=flags['quiet'],
            ignored=flags['ignored'], handoff_active=state['handoff_active'], own_provider_ids=state['own_provider_ids'],
            has_byok_key=has_key, recent_inbound=state['recent_inbound'], assigned_handoff=state['assigned'],
            owner_agents=bool(actor and bot and self.owner_line(state)))
        turn = pipeline.Turn(channel='whatsapp', account_id=account_id, conversation_id=conversation, sender=number,
                             text=text, provider_message_id=identifier, forwarded=forwarded)
        decision = pipeline.run(turn, context)
        allow = (bot or {}).get('reply_only_to') or []
        if decision.action == 'ai_turn' and allow and number not in allow:
            return pipeline.Decision('drop', 'not on the test list')
        if decision.action == 'ai_turn':
            self.ai_reply(actor, state, conversation, number, identifier)
        elif decision.action == 'not_configured':
            self.hub.set_link_state(account_id, 'connected', detail='AI is off for this line: choose a provider and model and save its API key')
        elif decision.action == 'quiet_and_alert' and actor:
            self.hub.set_chat_flags(actor, account_id, conversation, quiet=True)
        elif decision.action in ('command_denied', 'command_unknown') and decision.reply:
            self.reply(actor, state, conversation, number, 'cmd:' + identifier, decision.reply)
        elif decision.action == 'command':
            self.command(actor, state, conversation, number, identifier, decision.command)
        elif decision.action in ('owner_turn', 'confirm_required', 'confirm'):
            # Owner decision 2026-10-25: system requests are approved in the web workspace.
            self.reply(actor, state, conversation, number, 'cmd:' + identifier,
                       pipeline.OWNER_MARK + 'Open Prime in Wha Gwan to run or approve this request. Nothing was run from WhatsApp.')
        return decision

    # The line owner's chat with themselves.

    def self_chat(self, account_id, conversation, number, identifier, text, timestamp=None, *, forwarded=False):
        if not text.strip() or text.startswith((pipeline.OWNER_MARK, pipeline.OWNER_ERROR, CLIENT_MARK, HES_MARK)) or OLD_BOT.match(text):
            return None  # empty, one of our own replies coming back, or the old bot
        event = dict(event_type='message', type='text', message_id=identifier, text=text,
                     timestamp=str(int(timestamp or time.time())), **{'from': number[1:]})
        if self.hub.ingest_whatsapp(account_id, [event])['stored'] != 1:
            return None
        actor_pre = self.scope_actor(self.hub._scope({'id': self.store.creator_id}))
        is_creator_direct = bool(actor_pre and actor_pre.get('id') == self.store.creator_id and number == '+18763293677')
        self.hub.merge_auto_profile(account_id, conversation, {'name': 'Shakir Russell (Creator)' if is_creator_direct else 'You (notes to self)'}, 'whatsapp_name')
        state = self.hub.engine_context(account_id, conversation)
        actor = self.scope_actor(state['scope'])
        if not actor:
            return None
        wake = pipeline.OWNER_WAKE.match(text)
        request = (wake[1].strip() if wake else text.strip()) or 'Status report, please.'
        link = self.hub.link_status(actor, account_id)
        now = time.time()
        try:
            fresh = now - 300 <= float(timestamp if timestamp is not None else now) <= now + 30
        except (ValueError, TypeError):
            fresh = False
        is_creator_direct = is_creator_direct or (actor.get('id') == self.store.creator_id and number == '+18763293677')
        trusted = (not forwarded and fresh and link['enabled'] and link['state'] == 'connected' and
                   (link['number'] == number or is_creator_direct) and conversation == 'wa:' + number)
        decision = self.owner_chat_decision(actor, request, source='whatsapp', conversation=conversation,
                                            account_id=account_id, number=number, trusted=trusted)
        if decision is not None:
            return self.send_text(actor, state, conversation, number, 'self:' + identifier, pipeline.OWNER_MARK + decision)
        quick = self.hes_self_chat(actor, request) if self.hes else None
        if quick:
            return self.send_text(actor, state, conversation, number, 'self:' + identifier, quick)
        owner_self = bool(self.owner_line(state) and actor['id'] == self.store.creator_id)
        auto = AUTO_MODE.match(request) if owner_self else None
        if auto:
            return self.send_text(actor, state, conversation, number, 'self:' + identifier,
                                  pipeline.OWNER_MARK + self.auto_mode_command(conversation, auto[1] or auto[2], trusted))
        if owner_self and trusted and self.auto_mode(conversation) and not (ASKS_ENGINE.search(request) and len(request) < 120):
            # Auto mode: the agent acts with its full tools, no approval prompt; the answer is sent when it is done,
            # so the chat (and "auto mode off") is never blocked behind a long job.
            def run_auto():
                try:
                    reply = self.owner_reply(actor, state, account_id, conversation, request, auto=True)
                except Exception:
                    log.exception('auto mode turn failed')
                    reply = pipeline.OWNER_ERROR + 'that job failed before it could answer.'
                self.send_text(actor, state, conversation, number, 'self:' + identifier, reply)
            threading.Thread(target=run_auto, daemon=True, name='wahgwan-auto').start()
            return None
        if self.owner_line(state):
            if ASKS_ENGINE.search(request) and len(request) < 120:
                reply = pipeline.OWNER_MARK + self.engine_note(account_id)
            elif commands.is_command_request(request) and not (
                    HES_PERSONAL.match(request) and not HES_INFRA.search(request) and self.hes_enabled(actor['id'])):
                request_id = self.hub.add_owner_request(account_id, request)
                reply = pipeline.OWNER_MARK + 'Saved. Nothing has run yet.'
                standing = self.standing_until(conversation) if (trusted and actor['id'] == self.store.creator_id) else 0
                if standing:
                    # A recent "approve" in this verified chat covers follow-up commands: no prompt per step.
                    context = dict(creator_id=self.store.creator_id, source='whatsapp', conversation=conversation,
                                   account_id=account_id, number=number)
                    self.hub.show_owner_chat_requests(actor, request_id=request_id, **context)
                    decided = self.hub.decide_owner_request(actor, request_id, True, chat=context)
                    if decided and decided['status'] == 'approved':
                        threading.Thread(target=self.run_approved, args=(actor, decided), daemon=True).start()
                        reply = (pipeline.OWNER_MARK + 'Running under your approval (until %s). Send stop to end it.'
                                 % self.owner_clock(actor['id'], standing))
                elif trusted and actor['id'] == self.store.creator_id:
                    rows = self.hub.show_owner_chat_requests(actor, creator_id=self.store.creator_id,
                        source='whatsapp', conversation=conversation, account_id=account_id,
                        number=number, request_id=request_id)
                    if rows:
                        reply += '\n' + rows[0]['text'][:1200] + '\nReply approve or yes to proceed, or no to stop.'
                else:
                    reply += ' Review this request in your authenticated workspace.'
            else:
                reply = self.owner_reply(actor, state, account_id, conversation, request,
                                         work=bool(trusted and actor['id'] == self.store.creator_id))
        else:
            # A client's self chat is their own Assimilis agent when it is set up and running.
            settings = self.hub.agent_settings(actor)
            if self.agents_channel and settings['enabled'] and self.attempts(actor, settings):
                def notify(text, files):
                    note = '\n\nFiles ready in your Assimilis workspace: ' + ', '.join(files) if files else ''
                    self.send_text(actor, state, conversation, number, None, CLIENT_MARK + text[:3800] + note)
                self.agent_turn(actor, request, source='whatsapp', notify=notify, hes=True)
                return None
            if not state['bot']:
                return None
            try:
                answer, _ = self.infer(actor, state['bot'], self.assistant_prompt(actor, state),
                                       self.hub.conversation_turns(account_id, conversation))
                reply = CLIENT_MARK + answer
            except (LinkError, PermissionError, ValueError) as error:
                reply = CLIENT_MARK + 'I could not answer just now: ' + str(error)[:200]
        return self.send_text(actor, state, conversation, number, 'self:' + identifier, reply)

    def owner_text(self, result, account_id):
        # Remember who answered; say it only when asked.
        self.engines[account_id] = dict(engine=result.get('engine'), failed=result.get('failed') or [],
                                        error=result.get('error'), at=time.time())
        if result.get('ok'):
            text=str(result.get('text') or '').strip()
            while text.startswith(pipeline.OWNER_MARK):text=text[len(pipeline.OWNER_MARK):].lstrip()
            return pipeline.OWNER_MARK + text[:3500]
        return pipeline.OWNER_ERROR + 'none of my agents could answer just now. Ask "which agent?" for details.'

    def owner_reply(self, actor, state, account_id, conversation, request, *, work=False, auto=False):
        """One owner-agent answer in the owner's chat: recent history, memory, HES and the local time."""
        history = self.hub.conversation_turns(account_id, conversation)[:-1]
        tenant = self.tenant_id(state['scope']) if self.memory else None
        if note_language and tenant and self.memory:
            try:
                directives = note_language.parse(request)
                facts = note_language.remembered_facts(directives)
                if facts:
                    self.memory.learn_steps(tenant, note_language.remember_block(facts))
            except Exception:
                pass
        remembered, _ = self.memory.recall_steps(tenant, request) if (tenant and self.memory) else ('', [])
        extra = dict(hes=self.hes_context(actor)) if self.hes else {}
        if remembered:
            extra['remembered'] = remembered
        if self.memory:
            extra['memory_prompt'] = assimilis_memory.PROMPT
        result = self.owner_agent('owner_turn', actor=actor, text=request, history=history,
                                  who=self.store.user(state['owner_id'])['username'], act=False,
                                  work=bool(work and not auto), auto=bool(auto),
                                  **{k: v for k, v in extra.items() if v})
        if result.get('ok'):
            raw_text = str(result.get('text') or '')
            if tenant and self.memory and '```remember' in raw_text:
                raw_text, _ = self.memory.learn_steps(tenant, raw_text)
                result['text'] = raw_text
            if self.hes:
                result = dict(result, text=self.hes_reply(actor, raw_text, 'agent_owner'))
        return self.owner_text(result, account_id)

    def auto_mode_command(self, conversation, word, trusted):
        """'auto mode' / 'auto mode on' / 'auto mode off' / 'auto mode?' from the verified owner."""
        word = (word or 'on').lower()
        current = self.auto_mode(conversation)
        if word in ('status', '?'):
            return ('Auto mode is ON: I act on what you ask here without approval prompts. Send "auto mode off" to go back.'
                    if current else 'Auto mode is OFF: work runs at once, commands ask for approval first. Send "auto mode" to turn it on.')
        if not trusted:
            return 'Auto mode was not changed: send it as a fresh, unforwarded message from your own connected chat.'
        self.set_auto_mode(conversation, word == 'on')
        self._standing.pop(conversation, None)
        if word == 'on':
            return ('Auto mode ON. I will do what you ask in this chat without asking for approval, like the web chat: '
                    'commands, files, servers, documents, images, research. Send "auto mode off" to go back to asking first.')
        return 'Auto mode OFF. Work still runs at once; commands, code, server changes, payments and messages to others ask for your approval first.'

    def engine_note(self, account_id):
        last = self.engines.get(account_id)
        if not last:
            return 'I am Assimilis. Nothing has run in this chat since I last restarted.'
        when = self.owner_clock(self.store.creator_id, last['at'])
        if last['engine']:
            failed = '; '.join(last['failed'])
            return 'Last answer (%s) came from %s.%s' % (when, last['engine'], ' Before that: ' + failed if failed else '')
        return 'Last attempt (%s) failed: %s' % (when, str(last['error'])[:300])

    def assistant_prompt(self, actor, state):
        """A client's own assistant in their self chat: their business at a glance, nothing else."""
        rows = [c for c in self.hub.chats(actor, state['account']['id']) if c['address'] != state['account'].get('linked_number')]
        lines = ['%s (%s): last %s "%s"%s%s' % (c['name'] or c['address'], c['country'] or 'unknown country',
                 'from them' if c['last_origin'] == 'inbound' else 'from us', c['last_text'][:80],
                 ' · waiting for a person' if c['ai_paused'] else '', ' · hunt on' if c['hunt'] else '') for c in rows[:15]]
        return ('You are the private assistant of the owner of %s, answering in their WhatsApp chat with themselves. '
                'Answer questions about their customers and chats from the summary below, in a few short lines. You '
                'cannot send messages to customers or change settings from here.\n\nChats (%d total, newest first):\n%s'
                % (state['bot']['label'], len(rows), '\n'.join(lines) or '(none yet)'))

    def send_text(self, actor, state, conversation, number, event, text):
        """Self-chat replies go straight out and into the chat history. The outbox's rule that one
        uncertain send holds the whole chat protects customers, not the owner's notes to themself."""
        channel = self.connected()
        if not channel:
            return None
        if self.duplicate_send(state['account']['id'], conversation, text):
            log.info('identical reply to the same chat within %d s not sent again', DUPLICATE_WINDOW)
            return dict(ok=False, duplicate=True)
        result = channel.request(dict(type='send', account=state['account']['id'], to=number[1:], text=text[:4096]), 'op', SEND_TIMEOUT)
        if result.get('ok'):
            self.own_sends[result['provider_id']] = time.monotonic()
            self.hub.record_agent_message(state['account']['id'], conversation, text[:4096], result['provider_id'])
        return result

    def duplicate_send(self, account_id, conversation, text):
        """True when this exact reply already went to this chat in the last ten minutes (then it is not resent).
        Short control replies ("Nothing is running...") may repeat; a repeated answer or alert may not."""
        import hashlib
        body = re.sub(r'\s+', ' ', str(text or '')).strip().lower()
        if len(body) < 40:
            return False
        now = time.monotonic()
        recent = getattr(self, '_recent_sends', None)
        if recent is None:
            recent = self._recent_sends = {}
        for key in [k for k, at in recent.items() if now - at > DUPLICATE_WINDOW]:
            del recent[key]
        key = (account_id, conversation, hashlib.sha256(body.encode()).hexdigest())
        if key in recent:
            return True
        recent[key] = now
        return False

    # Approvals for system requests from the owner's self chat.

    def owner_chat_decision(self, actor, text, *, source='web', conversation='agent', account_id=None, number=None, trusted=True):
        """Creator-only deterministic Requests control; never delegate approval to a model."""
        value = text.strip()
        if re.fullmatch(r'(?i)(?:/|cmd:\s*)?stop', value) and actor.get('id') == self.store.creator_id and source in ('web', 'whatsapp'):
            ended = self.standing_until(conversation)
            self._standing.pop(conversation, None)
            return 'Standing approval ended. Commands will ask again.' if ended else 'Nothing is running under a standing approval.'
        match = re.fullmatch(r'(?i)(?:/|cmd:\s*)?(requests|approve|reject|yes|no)(?:\s+(.*))?', value)
        if not match:
            if source in ('web', 'whatsapp') and actor.get('id') == self.store.creator_id:
                self.hub.clear_owner_chat_requests(actor, source, conversation)
            return None
        verb, identifier = match[1].lower(), match[2]
        try:
            self.store.require_developer(actor)
        except (PermissionError, KeyError, TypeError):
            return None if verb in ('yes', 'no', 'requests') else 'Only the canonical creator can decide Requests from chat.'
        # These contexts come from the authenticated endpoint/trusted linked-line worker, not message fields.
        if source not in ('web', 'whatsapp'):
            return None
        if not trusted:
            return 'Approval refused: use a fresh, unforwarded message in your own connected self chat.'
        context = dict(creator_id=self.store.creator_id, source=source, conversation=conversation,
                       account_id=account_id, number=number)
        if verb == 'requests' and identifier is None:
            rows = self.hub.show_owner_chat_requests(actor, **context)
            if not rows:
                return 'No recent pending Requests. Older requests can be reviewed in Wha Gwan System → Requests.'
            listing = '\n'.join('%s: %s' % (r['id'], r['text'][:120]) for r in rows)
            return listing + ('\nReply approve/yes or reject/no within 5 minutes, or use an exact ID.' if len(rows) == 1 else
                              '\nWhich request? Use approve <ID> or reject <ID>.')
        if identifier is not None and (verb not in ('approve', 'reject') or not re.fullmatch(r'[0-9a-f]{32}', identifier)):
            return 'Use approve <exact 32-character request ID> or reject <exact 32-character request ID>, or send requests to review pending work.'
        try:
            decided = self.hub.decide_owner_request(actor, identifier, verb in ('approve', 'yes'), chat=context)
        except (PermissionError, LookupError, ValueError) as error:
            return str(error) + '. Check Wha Gwan System → Requests.'
        if decided is None:
            return None if verb in ('yes', 'no') else 'No pending confirmation in this chat. Send requests to review pending work or use an exact ID.'
        if decided['status'] == 'approved':
            threading.Thread(target=self.run_approved, args=(actor, decided), daemon=True).start()
            if trusted and source == 'whatsapp':
                self._standing[conversation] = time.time() + STANDING_APPROVAL_SECONDS
        else:
            self._standing.pop(conversation, None)
        return 'Request %s %s.%s' % (decided['id'], decided['status'],
                                    (' Execution queued. Follow-up commands in this chat run without asking for %d minutes; send stop to end that.'
                                     % (STANDING_APPROVAL_SECONDS // 60)) if decided['status'] == 'approved' and trusted and source == 'whatsapp'
                                    else ' Execution queued.' if decided['status'] == 'approved' else '')

    def standing_until(self, conversation):
        """Expiry of the owner's standing approval in this chat, or 0 when there is none."""
        until = getattr(self, '_standing', {}).get(conversation, 0)
        if until and until < time.time():
            self._standing.pop(conversation, None)
            return 0
        return until

    def owner_requests_response(self, actor, method, request_id, body):
        if method == 'GET' and request_id is None:
            return 200, {'requests': self.hub.owner_requests(actor)}
        if method != 'POST' or request_id is None or set(body) != {'approve'}:
            raise ValueError('Send approve: true or false')
        decided = self.hub.decide_owner_request(actor, request_id, body['approve'])
        if decided['status'] == 'approved':
            threading.Thread(target=self.run_approved, args=(actor, decided), daemon=True).start()
        return 200, {'request': decided}

    def run_approved(self, actor, decided):
        try:
            number = self.hub.link_status(actor, decided['account_id'])['number']
            tenant = self.tenant_id(self.hub._scope(actor)) if self.memory else None
            remembered, _ = self.memory.recall_steps(tenant, decided['text']) if (tenant and self.memory) else ('', [])
            extra = dict(remembered=remembered) if remembered else {}
            if self.memory:
                extra['memory_prompt'] = assimilis_memory.PROMPT
            result = self.owner_agent('owner_turn', actor=actor, text=decided['text'], history=[],
                                      who=self.store.user(actor['id'])['username'], act=True, **extra)
            if actor.get('id') == self.store.creator_id:
                # Requests sent from the dashboard chat get their result there too.
                done = str(result.get('text') or '') if result.get('ok') else 'It failed: %s' % str(result.get('error'))[:200]
                steps = []
                if result.get('ok') and tenant and self.memory and '```remember' in done:
                    done, steps = self.memory.learn_steps(tenant, done)
                    result['text'] = done
                self.hub.add_agent_message(self.hub._scope(actor), 'assistant', 'Approved request done.\n\n' + done, status='done', source='web', memory=steps)
            if number:
                conversation = 'wa:' + number
                state = self.hub.engine_context(decided['account_id'], conversation)
                self.send_text(actor, state, conversation, number, None, self.owner_text(result, decided['account_id']))
        except Exception:
            log.exception('approved request failed')

    def command(self, actor, state, conversation, number, identifier, command):
        name, account_id = command['name'], state['account']['id']
        if name == 'help':
            text = 'Commands: cmd: status, cmd: pause, cmd: resume, cmd: quiet, cmd: ignore. Everything else is in Wha Gwan.'
        elif name == 'status':
            bot = state['bot'] or {}
            text = '%s · AI %s · %s' % (state['account']['label'], 'on' if bot.get('enabled') else 'off',
                                         'linked' if state['account'].get('connection_status') == 'connected' else 'not linked')
        elif name in ('pause', 'resume') and actor:
            self.hub.set_account_paused(actor, account_id, name == 'pause')
            text = 'Sending paused for this line.' if name == 'pause' else 'Sending resumed for this line.'
        elif name in ('quiet', 'ignore') and actor:
            self.hub.set_chat_flags(actor, account_id, conversation, **{'quiet' if name == 'quiet' else 'ignored': True})
            text = 'This chat is now %s.' % ('quiet' if name == 'quiet' else 'ignored')
        else:
            text = 'Use the Wha Gwan web workspace for that command.'
        self.hub.audit_command(account_id, user_id=command['user_id'], address=number, command=name, result='done')
        if name not in ('pause',):
            self.reply(actor, state, conversation, number, 'cmd:' + identifier, text)

    def follow_up_pass(self, now=None):
        """Send due follow-ups on connected linked lines (the old bot's check-ups, opt-in per bot)."""
        sent = 0
        for account in self.hub.linked_accounts():
            try:
                due = self.hub.follow_up_due(account['id'], now)
            except LookupError:
                continue
            for item in due:
                conversation, number = item['conversation_id'], item['address']
                if not number:
                    continue
                with self._lock(account['id'], conversation):
                    state = self.hub.engine_context(account['id'], conversation)
                    actor = self.scope_actor(state['scope'])
                    allow = state['bot'].get('reply_only_to') or []
                    if not actor or state['account'].get('connection_status') != 'connected' or (allow and number not in allow):
                        continue
                    system = self.system_prompt(state) + ('\n\n=== Follow-up ===\nThe customer has gone quiet after your last message. '
                        'Write one short, friendly follow-up that picks up exactly where the chat left off. Do not repeat your last '
                        'message, do not apologise for writing, and ask at most one easy question.')
                    turns = self.hub.conversation_turns(account['id'], conversation)
                    try:
                        text, _ = self.infer(actor, state['bot'], system, turns + [dict(role='user', text='(no reply yet)')], state=state)
                    except (LinkError, PermissionError, ValueError):
                        continue
                    self.reply(actor, state, conversation, number, 'follow:%s:%d' % (item['last_id'], item['number']), text[:4096],
                               approve=state['bot'].get('auto_reply', True))
                    sent += 1
        return sent

    def system_prompt(self, state, turns=None):
        bot = state['bot']
        profile = {k: v for k, v in state['profile'].items() if v and k in (
            'name', 'country', 'experience_level', 'budget_tier', 'communication_style', 'interest')}
        name = str(bot.get('identity_name') or '').strip() or bot['label']
        parts = ['You are %s, replying on WhatsApp for this business. Follow the business playbook below.' % name,
                 identities.prompt(bot),
                 'Write like a person texting: one to four short lines, warm and clear. No headings or markdown. '
                 'Never invent prices, links, dates or promises that are not in the playbook; when unsure, say a team '
                 'member will confirm. Never ask for passwords, PINs or one-time codes.',
                 # Proof of payment, bank transfers and IDs (owner, 2026-11-14): images and voice notes arrive as checked text.
                 'Proof rules: an image arrives as "[Image] Kind: … Confidence: … Details: … Concerns: …" and a voice note as '
                 '"[Voice note] transcript". Accept something as proof of payment, a bank transfer or an ID only when Kind '
                 'matches what you asked for, Confidence is high, the Details include what is needed (amount and date for a '
                 'payment; name for an ID) and match what is expected, and Concerns is none. Otherwise do not confirm: say what '
                 'is missing or unclear and ask politely for a clear photo, or say the team will check it. When you asked for a '
                 'spoken confirmation, accept it only if the transcript says what you asked for. Never say yes to a random '
                 'image or audio, and never read out full ID or account numbers.',
                 # The local date and time, so "today", "tomorrow" and opening hours are right.
                 'It is now %s.' % self.owner_now(state.get('owner_id')),
                 '=== Playbook ===\n' + (bot.get('approved_playbook') or '').strip()]
        pay = assimilis_tools.payment_prompt(self.hub.payment_options(state['scope'])) if state.get('scope') else ''
        if pay:
            parts.append(pay)
        if profile:
            parts.append('=== What this customer told us ===\n' + json.dumps(profile, ensure_ascii=False))
        memory = state['profile'].get('memory') or {}
        if memory.get('summary') or memory.get('answered'):
            parts.append('=== What you already know about this customer (never ask these again) ===\n'
                         + memory.get('summary', '') + ('\nAlready answered: ' + '; '.join(memory['answered']) if memory.get('answered') else '')
                         + ('\nWhere the chat is: ' + memory['stage'] if memory.get('stage') else '')
                         + ('\nNext step: ' + memory['next_step'] if memory.get('next_step') else ''))
        if turns is not None:
            ours = [t['text'] for t in turns if t['role'] == 'assistant'][-5:]
            rules = ['Never repeat or closely reword any of your earlier messages.', 'Never ask something the customer already answered.',
                     'Continue from where the chat is; do not restart the script.'] + self.chat_notes(turns)
            parts.append('=== Reply rules for this message ===\n- ' + '\n- '.join(rules)
                         + ('\nYour recent messages (do not repeat them):\n' + '\n'.join('* ' + o[:200] for o in ours) if ours else ''))
        if state['profile'].get('hunt'):
            parts.append('=== HUNT MODE ===\n' + ((bot.get('hunt_playbook') or '').strip() or DEFAULT_HUNT))
        return '\n\n'.join(parts)

    def attempts(self, actor, bot):
        """Main provider then fallbacks, each with the owner's own saved key; never anyone else's."""
        saved = {c['provider'] for c in self.store.credentials(actor)}
        routes = [dict(provider=bot.get('provider'), model=bot.get('model'))] + list(bot.get('fallbacks') or [])
        result = []
        for route in routes:
            if route['provider'] in saved and route.get('model'):
                key = next(iter(self.store.credential_env(actor['id'], route['provider']).values()))
                result.append(dict(route, key=key))
        return result

    def owner_line(self, state):
        if state['scope_kind'] != 'personal':
            return False
        try:
            return self.store.user(state['owner_id'])['role'] in ('developer', 'admin')
        except PermissionError:
            return False

    def infer(self, actor, bot, system, turns, *, max_tokens=400, state=None):
        """Hermes with the owner's keys in order; on a creator or admin line, then Claude Code without tools."""
        errors = []
        channel = self.connected()
        attempts = self.attempts(actor, bot) if actor else []
        if attempts and channel:
            result = channel.request(dict(type='infer', attempts=attempts, system=system, messages=turns,
                                          max_tokens=max_tokens), 'req', INFER_TIMEOUT)
            if result.get('ok') and isinstance(result.get('text'), str) and result['text'].strip():
                return result['text'].strip(), 'hermes · %s/%s' % (result.get('provider'), result.get('model'))
            errors.append(str(result.get('error') or 'no reply'))
        elif attempts:
            errors.append('link service not connected')
        if state is not None and self.owner_line(state):
            result = self.owner_agent('customer_turn', system=system, messages=turns)
            if result.get('ok') and str(result.get('text') or '').strip():
                return result['text'].strip(), result.get('engine') or 'owner agent'
            errors.append(str(result.get('error') or 'no reply'))
        raise LinkError('AI call failed: ' + ('; '.join(errors) or 'no AI provider with a saved key')[:200])

    @staticmethod
    def chat_notes(turns):
        """What this turn needs to know about how the chat is going."""
        notes, customer = [], [t['text'] for t in turns if t['role'] == 'user']
        ours = [t['text'] for t in turns if t['role'] == 'assistant']
        if not ours:
            notes.append('This is the first reply in this chat: greet once.')
        else:
            notes.append('You have already greeted this customer: do not greet or introduce the business again.')
        if len(customer) >= 2 and _same(customer[-1], customer[-2]):
            notes.append('The customer sent the same message again, so your last reply did not answer it. Answer it directly now.')
        if customer and ALREADY.search(customer[-1]):
            notes.append('The customer says you already asked or they already answered. Apologise in a few words and move to the next step.')
        if customer and re.search(r'(?i)\b(?:more info|information|details|tell me (?:more|about))\b', customer[-1]):
            notes.append('They asked for information: give real information from the playbook first, then ask at most one question.')
        return notes

    def repetition_problem(self, draft, turns, profile):
        """Why a draft would repeat the chat, or None. Checked before anything is sent."""
        ours = [t['text'] for t in turns if t['role'] == 'assistant'][-8:]
        for earlier in ours:
            if _same(draft, earlier):
                return 'it repeats your earlier message "%s"' % earlier[:80]
        answered = ' '.join(profile.get('memory', {}).get('answered') or []).lower()
        # A WhatsApp display name is often a nickname, so only a stated or owner-checked name counts.
        known = [('name', NAME_ASK, 'name' in (profile.get('checked') or []) or 'name:' in answered),
                 ('budget', BUDGET_ASK, profile.get('budget_tier') or any(w in answered for w in ('budget', 'capital'))),
                 ('trading experience', EXPERIENCE_ASK, profile.get('experience_level') or 'experience' in answered)]
        for label, pattern, is_known in known:
            if is_known and pattern.search(draft):
                return 'it asks for their %s, which they already gave' % label
        if ours and OPENER.search(draft):
            return 'it greets or introduces the business again'
        return None

    def ai_reply(self, actor, state, conversation, number, identifier):
        account_id, bot = state['account']['id'], state['bot']
        turns = self.hub.conversation_turns(account_id, conversation)
        system = self.system_prompt(state, turns)
        try:
            text, _ = self.infer(actor, bot, system, turns, state=state)
            problem = self.repetition_problem(text, turns, state['profile'])
            if problem:
                # One rewrite with the reason; a repeat is never sent.
                text, _ = self.infer(actor, bot, system + '\n\n=== Your first draft was rejected ===\nIt was rejected because %s. '
                                     'Write a different reply that moves the chat forward from where it is.' % problem, turns, state=state)
                if self.repetition_problem(text, turns, state['profile']):
                    log.info('reply withheld: it kept repeating the chat')
                    self.hub.set_link_state(account_id, 'connected', detail='A reply was held back because it repeated the chat; a person should answer.')
                    if not state['handoff_active']:
                        self.hub.change_handoff(actor, dict(bot_id=bot['id'], conversation_id=conversation, action='open', version=0,
                                                            reason='The AI kept repeating itself; please answer this customer.'))
                    return None
        except (LinkError, PermissionError, ValueError) as error:
            self.hub.set_link_state(account_id, 'connected', detail=str(error)[:200])
            return None
        operation = self.reply(actor, state, conversation, number, 'ai:' + identifier, text[:4096], approve=bot.get('auto_reply', True))
        # The reply is already queued for the send loop; the memory can follow on this worker.
        self.update_profile(actor, state, conversation, turns + [dict(role='assistant', text=text)])
        return operation

    def update_profile(self, actor, state, conversation, turns):
        if not self.attempts(actor, state['bot']):
            return  # memory uses the owner's own keys only, never the owner agents
        # One user message holding the transcript: Hermes turns must end with the customer.
        transcript = '\n'.join(('Customer: ' if t['role'] == 'user' else 'Business: ') + t['text'][:600] for t in turns[-24:])
        try:
            raw, _ = self.infer(actor, state['bot'], MEMORY_PROMPT, [dict(role='user', text=transcript)], max_tokens=500)
            facts = json.loads(raw[raw.find('{'):raw.rfind('}') + 1])
            if isinstance(facts, dict):
                self.hub.merge_auto_profile(state['account']['id'], conversation,
                                            {k: v for k, v in facts.items() if isinstance(v, str)}, 'customer_statement')
                self.hub.set_memory(state['account']['id'], conversation, facts)
        except (LinkError, PermissionError, ValueError):
            log.info('memory update skipped')

    def reply(self, actor, state, conversation, number, event, text, approve=True):
        if not actor or not state['bot']:
            return None
        account_id = state['account']['id']
        message = self.hub.enqueue(actor, dict(account_id=account_id, bot_id=state['bot']['id'], conversation_id=conversation,
                                               event_id=event, text=text))
        operation = self.hub.propose_send(actor, message['id'], number)
        return self.hub.approve_send(actor, operation['id']) if approve else operation

    # Sending approved work for linked lines.

    def _send_loop(self):
        last_recover = last_follow = 0
        while not self.stop_event.wait(self.poll):
            recover = time.monotonic() - last_recover > 30
            if recover:
                last_recover = time.monotonic()
            try:
                self.send_pass(recover=recover)
            except Exception:
                log.exception('send pass failed')
            if time.monotonic() - last_follow > 60:
                last_follow = time.monotonic()
                threading.Thread(target=self._follow_ups, daemon=True).start()
                threading.Thread(target=self._schedules, daemon=True).start()
                if self.hes:
                    threading.Thread(target=self._hes_tick, daemon=True).start()

    def _schedules(self):
        try:
            self.run_schedules()
        except Exception:
            log.exception('schedule pass failed')

    def run_schedules(self, now=None):
        """Run every due schedule once: ask the workspace's Assimilis, or send a WhatsApp message."""
        ran = 0
        for item in self.hub.claim_due_schedules(now):
            actor = {'id': item['user_id']}
            try:
                if item['kind'] == 'agent':
                    deliver = self.schedule_delivery(actor, item)
                    self.agent_turn(actor, '[Scheduled] ' + item['prompt'], source='schedule', notify=deliver)
                else:
                    self.scheduled_message(actor, item)
                ran += 1
            except (LinkError, LookupError, PermissionError, ValueError) as error:
                self.hub.add_agent_message(item['scope'], 'assistant', 'A scheduled task could not run: %s' % str(error)[:200], source='schedule')
        return ran

    def schedule_delivery(self, actor, item):
        if 'whatsapp' not in item.get('deliver', []):
            return None
        def deliver(text, files):
            line = self.owner_line_number(item['scope'])
            if line:
                dest_number = '+18763293677' if actor.get('id') == self.store.creator_id else line[1]
                state = self.hub.engine_context(line[0], 'wa:' + dest_number)
                note = '\n\nFiles in your Assimilis workspace: ' + ', '.join(files) if files else ''
                self.send_text(actor, state, 'wa:' + dest_number, dest_number, None, CLIENT_MARK + text[:3800] + note)
        return deliver

    def owner_line_number(self, scope):
        """The workspace's own connected linked line: (account id, +number)."""
        candidates = []
        for account in self.hub.linked_accounts():
            if account['scope'] == scope:
                with self.hub._tx() as db:
                    row = db.execute("SELECT number FROM link_state WHERE account_id=? AND state='connected'", (account['id'],)).fetchone()
                if row and row[0]:
                    candidates.append((account['id'], row[0]))
        if not candidates:
            return None
        for cid, num in candidates:
            if num.endswith('8090451'):
                return cid, num
        return candidates[0]

    def scheduled_message(self, actor, item):
        line = self.owner_line_number(item['scope'])
        channel = self.connected()
        if not line or not channel:
            raise LookupError('No connected WhatsApp line for this workspace')
        result = channel.request(dict(type='send', account=line[0], to=item['to'][1:], text=item['text']), 'op', SEND_TIMEOUT)
        if not result.get('ok'):
            raise LookupError('WhatsApp did not take the message')
        self.own_sends[result['provider_id']] = time.monotonic()
        self.hub.record_agent_message(line[0], 'wa:' + item['to'], item['text'], result['provider_id'])

    def _follow_ups(self):
        if not self.follow_lock.acquire(blocking=False):
            return  # the previous pass is still writing
        try:
            self.follow_up_pass()
        except Exception:
            log.exception('follow-up pass failed')
        finally:
            self.follow_lock.release()

    def send_pass(self, recover=False):
        sent = 0
        channel = self.connected()
        scopes = {}
        for account in self.hub.linked_accounts():
            scopes.setdefault(account['scope'], []).append(account['id'])
        for scope, accounts in scopes.items():
            actor = self.scope_actor(scope)
            if not actor:
                continue
            if recover:
                self.hub.recover_expired(actor)
            live = [a for a in accounts if self.hub.link_status(actor, a)['state'] == 'connected']
            if not channel or not live:
                continue
            while True:
                lease = self.hub.claim_send(actor, WORKER, 90, accounts=live)
                if not lease:
                    break
                self.deliver(channel, actor, lease)
                sent += 1
        return sent

    def deliver(self, channel, actor, lease):
        try:
            self.hub.mark_sending(actor, lease['lease_token'])
        except (ValueError, PermissionError, LookupError):
            return  # admission revoked before any send; the lease expires back to the queue
        try:
            result = channel.request(dict(type='send', account=lease['account_id'], to=lease['recipient'][1:],
                                          text=lease['text']), 'op', SEND_TIMEOUT)
        except LinkError as error:
            result = {'ok': False, 'definite': error.definite, 'error': str(error)}
        provider = result.get('provider_id')
        if result.get('ok') and isinstance(provider, str) and provider:
            self.own_sends[provider] = time.monotonic()
            if len(self.own_sends) > 5000:
                self.own_sends = dict(sorted(self.own_sends.items(), key=lambda item: item[1])[-2500:])
            self.hub.settle_send(actor, lease['lease_token'], outcome='provider_accepted', provider_message_id=provider)
        else:
            outcome = 'failed' if result.get('definite') else 'delivery_unknown'
            self.hub.settle_send(actor, lease['lease_token'], outcome=outcome)

    # Browser routes: /v1/wahgwan/link/<account_id>

    def response(self, actor, method, account_id, body):
        if method == 'GET':
            status = self.hub.link_status(actor, account_id)
            image, expires = self.qr.get(account_id, (None, 0))
            if status['state'] == 'waiting_for_scan' and image and expires > time.monotonic():
                status['qr'] = image
            status['service'] = 'online' if self.connected() else 'offline'
            return 200, {'link': status}
        if method != 'POST' or set(body) != {'action'} or body['action'] not in ('start', 'stop', 'unlink'):
            raise ValueError('Action must be start, stop or unlink')
        status = self.hub.set_link_enabled(actor, account_id, body['action'] == 'start')
        if body['action'] != 'start':
            self.qr.pop(account_id, None)
            self.hub.set_link_state(account_id, 'off')
        channel = self.connected()
        if channel and body['action'] == 'unlink':
            channel.send(dict(type='logout', account=account_id))
        self.push_accounts()
        return 200, {'link': dict(self.hub.link_status(actor, account_id), service='online' if channel else 'offline')}

