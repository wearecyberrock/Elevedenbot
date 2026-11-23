"""AssimilisParallel: runs every workspace's own Assimilis agent, side by side and fenced off.

Assimilis custom runtime on the Hermes agent core. Root on purpose (it starts
systemd jails); it connects to the accounts service's agents socket, which decides
who may ask what.

Each agent turn runs in a throwaway-user systemd jail whose only writable place is
that workspace's state directory (/var/lib/private/assimilis-tenants/<id>: Hermes
home with its memory, skills and history, plus a workspace for files). Host services,
other workspaces, owner files and local networks are out of reach, and memory,
processes and time are capped. Turns from different workspaces run in parallel up to
ASSIMILIS_PARALLEL_AGENTS at once; waiting work is taken round-robin per workspace
so one busy client cannot hold the others up.

  accounts -> here: agent_turn {req, tenant, job}, agent_file {req, tenant, name}
  here -> accounts: agent_done {req, result}, agent_file_done {req, ok, mimetype, data}
  clawlink {req, tenant, request} -> clawlink_done {req, ok, connected, url?, error?}
"""
import base64
from collections import OrderedDict, deque
from contextlib import contextmanager
import fcntl
import tempfile
import uuid
import json
import logging
import mimetypes
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time

SOCKET = '/run/assimilis-wahgwan-link/agents.sock'
STATE = Path('/var/lib/private/assimilis-tenants')
TURN = Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan/link/tenant_turn.py'
LOGIN = Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan/link/tenant_login.py'
CLAWLINK = Path(__file__).resolve().parents[1] / 'organelle/channels/wahgwan/link/tenant_clawlink.py'
PYTHON = '/opt/assimilis-wahgwan-hermes/bin/python'
AGENT = Path(__file__).resolve().parents[1] / 'runtime/hermes-release/hermes-agent'
TENANT = re.compile(r'[a-z0-9][a-z0-9_-]{0,62}')
FILE = re.compile(r'[\w][\w .()-]{0,120}')
MAX_FILE = 15 * 1024 * 1024
log = logging.getLogger('assimilis.parallel')

# The jail. Everything not listed stays read-only; these are hidden outright.
HIDDEN = ['/var/lib/assimilis-controlplane', '/var/lib/assimilis-wahgwan-link', '/run/assimilis-wahgwan-link',
          '/var/run/docker.sock', '/run/docker.sock', '/opt/Elevedenbot', '/opt/assimilis-reviews', '/var/backups',
          '/etc/eleveden', '/root', '/home']
# Other workspaces need no entry: systemd exposes only this workspace's state directory.
PRIVATE_NETS = '127.0.0.0/8 ::1/128 169.254.0.0/16 fe80::/10 224.0.0.0/4 ff00::/8 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 fc00::/7'


def jail(tenant, memory='900M', seconds=240, script=TURN):
    return ['systemd-run', '--quiet', '--wait', '--pipe', '--collect', '--unit', 'assimilis-agent-%s-%d' % (tenant, time.time_ns() % 10**9),
            '-p', 'DynamicUser=yes', '-p', 'StateDirectory=assimilis-tenants/' + tenant, '-p', 'StateDirectoryMode=0700',
            '-p', 'ProtectSystem=strict', '-p', 'ProtectHome=yes', '-p', 'PrivateTmp=yes', '-p', 'PrivateDevices=yes',
            '-p', 'NoNewPrivileges=yes', '-p', 'ProtectKernelTunables=yes', '-p', 'ProtectKernelModules=yes',
            '-p', 'ProtectControlGroups=yes', '-p', 'ProtectClock=yes', '-p', 'ProtectProc=invisible', '-p', 'RestrictSUIDSGID=yes',
            '-p', 'LockPersonality=yes', '-p', 'RestrictNamespaces=yes', '-p', 'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX',
            # Internet yes; this server's services and private networks no. 127.0.0.53 is the DNS resolver.
            '-p', 'IPAddressDeny=' + PRIVATE_NETS, '-p', 'IPAddressAllow=127.0.0.53/32',
            '-p', 'InaccessiblePaths=' + ' '.join('-' + p for p in HIDDEN),
            '-p', 'MemoryMax=' + memory, '-p', 'TasksMax=128', '-p', 'CPUQuota=100%', '-p', 'RuntimeMaxSec=%d' % seconds,
            PYTHON, '-I', str(script), str(AGENT)]


class Scheduler:
    """Round-robin across workspaces, at most `limit` jails at once."""

    def __init__(self, limit, run):
        self.limit, self.run = limit, run
        self.queues = OrderedDict()
        self.active = 0
        self.lock = threading.Condition()

    def submit(self, tenant, item):
        with self.lock:
            self.queues.setdefault(tenant, deque()).append(item)
            self.lock.notify()

    def next(self):
        with self.lock:
            while self.active >= self.limit or not any(self.queues.values()):
                self.lock.wait()
            for tenant in list(self.queues):
                queue = self.queues[tenant]
                if queue:
                    item = queue.popleft()
                    self.queues.move_to_end(tenant)  # this workspace waits behind the others now
                    self.active += 1
                    return tenant, item

    def done(self):
        with self.lock:
            self.active -= 1
            self.lock.notify()

    def loop(self):
        while True:
            tenant, item = self.next()
            threading.Thread(target=self._run, args=(tenant, item), daemon=True).start()

    def _run(self, tenant, item):
        try:
            self.run(tenant, item)
        finally:
            self.done()


def run_turn(tenant, job, command=jail):
    try:
        done = subprocess.run(command(tenant), input=json.dumps(job), capture_output=True, text=True, timeout=300)
        return json.loads(done.stdout) if done.stdout.strip() else dict(ok=False, error='agent stopped (time or memory limit)')
    except (subprocess.TimeoutExpired, ValueError) as error:
        return dict(ok=False, error=type(error).__name__)


def chatgpt(tenant, request, seconds=60, command=jail):
    """ChatGPT sign-in for one workspace (tenant_login.py in its own jail): start, wait, status, disconnect."""
    if not TENANT.fullmatch(tenant):
        return dict(ok=False, error='invalid workspace')
    try:
        done = subprocess.run(command(tenant, memory='300M', seconds=seconds, script=LOGIN), input=json.dumps(request),
                              capture_output=True, text=True, timeout=seconds + 30)
        return json.loads(done.stdout) if done.stdout.strip() else dict(ok=False, error='sign-in stopped')
    except (subprocess.TimeoutExpired, ValueError) as error:
        return dict(ok=False, error=type(error).__name__)


def clawlink(tenant, request, command=jail, state=STATE):
    """ClawLink pairing for one workspace (tenant_clawlink.py in its own jail): begin, finish, disconnect.
    status only checks for the saved key, so listing integrations never starts a jail."""
    if not TENANT.fullmatch(tenant):
        return dict(ok=False, error='invalid workspace')
    if request.get('action') == 'status':
        return dict(ok=True, connected=(state / tenant / 'clawlink.json').is_file())
    if request.get('action') not in ('begin', 'finish', 'disconnect'):
        return dict(ok=False, error='unknown action')
    try:
        done = subprocess.run(command(tenant, memory='200M', seconds=60, script=CLAWLINK), input=json.dumps(dict(action=request['action'])),
                              capture_output=True, text=True, timeout=90)
        return json.loads(done.stdout) if done.stdout.strip() else dict(ok=False, error='ClawLink step stopped')
    except (subprocess.TimeoutExpired, ValueError) as error:
        return dict(ok=False, error=type(error).__name__)


def read_file(tenant, name, state=STATE):
    if not TENANT.fullmatch(tenant) or not FILE.fullmatch(name) or name in ('.', '..'):
        return dict(ok=False, error='invalid file')
    path = state / tenant / 'workspace' / name
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_FILE:
            return dict(ok=False, error='file unavailable')
        return dict(ok=True, mimetype=mimetypes.guess_type(name)[0] or 'application/octet-stream',
                    data=base64.b64encode(path.read_bytes()).decode())
    except OSError:
        return dict(ok=False, error='file unavailable')


GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'


def google_files(tenant, state=STATE):
    home = state / tenant / 'hermes'
    return home, home / 'google_token.json', home / 'google_client_secret.json'


@contextmanager
def google_lock(tenant, state):
    # Outside the tenant's writable jail: revocations must survive home deletion,
    # process restarts and concurrent workers. Never unlink/replace the lock inode.
    directory = state / '.google-oauth' / tenant
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(directory / 'lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'r+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield directory / 'revision'


def google_atomic_write(path, content):
    # mkstemp is exclusive and private from creation, even under a permissive umask.
    fd, name = tempfile.mkstemp(prefix='.' + path.name + '-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w') as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(name, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        Path(name).unlink(missing_ok=True)


def google_revision(path):
    try:
        return path.read_text()
    except FileNotFoundError:
        return ''


def google_exchange(tenant, message, state=STATE, post=None):
    """Trade a one-time Google code for this workspace's token, kept only in its jailed agent home."""
    if not TENANT.fullmatch(tenant):
        return dict(ok=False, error='invalid workspace')
    form = dict(code=message['code'], code_verifier=message['verifier'], client_id=message['client_id'],
                client_secret=message['client_secret'], redirect_uri=message['redirect_uri'], grant_type='authorization_code')
    if post is None:
        import urllib.parse
        import urllib.request

        def post(url, data):
            request = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), method='POST',
                                             headers={'Content-Type': 'application/x-www-form-urlencoded'})
            try:
                with urllib.request.urlopen(request, timeout=20) as response:
                    return response.status, json.loads(response.read(65536))
            except urllib.error.HTTPError as error:
                return error.code, {}
    with google_lock(tenant, state) as revision_path:
        revision = google_revision(revision_path)
    # External HTTP deliberately runs without the workspace lock.
    status, token = post(GOOGLE_TOKEN_URL, form)
    if status != 200 or not token.get('access_token') or not token.get('refresh_token'):
        return dict(ok=False, error='Google did not grant access (HTTP %s)' % status)
    with google_lock(tenant, state) as revision_path:
        if google_revision(revision_path) != revision:
            return dict(ok=False, error='Google sign-in cancelled by disconnect; start again')
        home, token_path, secret_path = google_files(tenant, state)
        home.mkdir(mode=0o700, parents=True, exist_ok=True)
        # The format Hermes' google-workspace skill reads (authorized-user file).
        expiry = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + int(token.get('expires_in') or 3600)))
        contents = ((secret_path, dict(web=dict(client_id=message['client_id'], client_secret=message['client_secret'],
                                               auth_uri='https://accounts.google.com/o/oauth2/v2/auth', token_uri=GOOGLE_TOKEN_URL,
                                               redirect_uris=[message['redirect_uri']]))),
                    (token_path, dict(token=token['access_token'], refresh_token=token['refresh_token'], token_uri=GOOGLE_TOKEN_URL,
                                      client_id=message['client_id'], client_secret=message['client_secret'],
                                      scopes=str(token.get('scope') or '').split(), expiry=expiry)))
        try:
            # Publish the token last; cooperating commits/disconnects are serialized.
            for path, content in contents:
                google_atomic_write(path, json.dumps(content))
        except OSError:
            for path in (token_path, secret_path):
                path.unlink(missing_ok=True)
            raise
    return dict(ok=True, scopes=str(token.get('scope') or '').split())


def send_email(message, post=None):
    """One outbound email for Wha Gwan (the accounts service cannot open connections). AgentMail with the
    person's own inbox, or Gmail through the creator's Google Bridge. Returns {ok, error}."""
    to, subject, body = message.get('to'), message.get('subject'), message.get('body')
    attachments = message.get('attachments') or []
    if not isinstance(attachments, list) or len(attachments) > 3 or any(
            not isinstance(a, dict) or not all(isinstance(a.get(k), str) for k in ('mimetype', 'data', 'filename'))
            for a in attachments):
        return dict(ok=False, error='invalid attachments')
    attachments = [dict(mimetype=a['mimetype'], data=a['data'], filename=a['filename']) for a in attachments]
    if not isinstance(to, str) or not re.fullmatch(r'[^@\s,;]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+', to) \
            or not isinstance(subject, str) or not isinstance(body, str):
        return dict(ok=False, error='invalid email')
    try:
        if message.get('transport') == 'agentmail':
            import agentmail
            agentmail.send(str(message.get('key') or ''), str(message.get('inbox') or ''), to, subject[:200], body[:20000],
                           **({'opener': post} if post else {}), **({'attachments': attachments} if attachments else {}))
            return dict(ok=True)
        if message.get('transport') == 'bridge':
            url, token = str(message.get('url') or ''), str(message.get('token') or '')
            if not url.startswith('https://script.google.com/') or not token:
                return dict(ok=False, error='invalid Google Bridge')
            import urllib.request
            request = urllib.request.Request(url, data=json.dumps(dict(token=token, action='gmail.send',
                                             args=dict(to=to, subject=subject[:200], body=body[:20000],
                                                                          **({'attachments': attachments} if attachments else {})))).encode(),
                                             headers={'Content-Type': 'application/json'})
            with (post or urllib.request.urlopen)(request, timeout=80) as response:
                reply = json.loads(response.read().decode() or '{}')
            if attachments and isinstance(reply, dict) and reply.get('ok') and not (reply.get('result') or reply).get('attached'):
                # An older Bridge script sends the email but drops files: say so instead of claiming the PDF went.
                return dict(ok=False, error='sent without the attachment: paste the updated Google Bridge script into Apps Script')
            return dict(ok=bool(isinstance(reply, dict) and reply.get('ok')), error=None if isinstance(reply, dict) and reply.get('ok')
                        else str((reply or {}).get('error') if isinstance(reply, dict) else 'not JSON')[:200])
        return dict(ok=False, error='unknown transport')
    except Exception as error:  # network, HTTP or JSON failure: report, never crash the loop
        return dict(ok=False, error=str(error)[:200])


def public_https(url):
    """True for an https URL whose host resolves only to public addresses (never this server or its networks)."""
    import ipaddress
    from urllib.parse import urlsplit
    parts = urlsplit(url)
    if parts.scheme != 'https' or not parts.hostname:
        return False
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(parts.hostname, parts.port or 443, proto=socket.IPPROTO_TCP)}
    except OSError:
        return False
    return bool(addresses) and all(ipaddress.ip_address(a.split('%')[0]).is_global for a in addresses)


def web_push(message, post=None, check=public_https):
    """Post one already encrypted, signed Web Push to a public push service. Returns {status}."""
    endpoint, headers, body = message.get('endpoint'), message.get('headers'), message.get('body')
    if not isinstance(endpoint, str) or len(endpoint) > 1024 or not check(endpoint) or not isinstance(headers, dict) \
            or set(headers) - {'Content-Encoding', 'Content-Type', 'TTL', 'Urgency', 'Authorization'} or not isinstance(body, str):
        return dict(status=0, error='invalid push')
    try:
        if post:
            return dict(status=post(endpoint, headers, base64.b64decode(body)))
        from hes_push import post as push_post
        return dict(status=push_post(endpoint, {k: str(v) for k, v in headers.items()}, base64.b64decode(body)))
    except Exception as error:
        return dict(status=0, error=str(error)[:200])


def google_status(tenant, state=STATE):
    if not TENANT.fullmatch(tenant):
        return dict(ok=False, error='invalid workspace')
    _, token_path, _ = google_files(tenant, state)
    try:
        token = json.loads(token_path.read_text())
        return dict(ok=True, connected=bool(token.get('refresh_token')), scopes=token.get('scopes') or [])
    except (OSError, ValueError):
        return dict(ok=True, connected=False, scopes=[])


def google_disconnect(tenant, state=STATE):
    if not TENANT.fullmatch(tenant):
        return dict(ok=False, error='invalid workspace')
    with google_lock(tenant, state) as revision_path:
        google_atomic_write(revision_path, uuid.uuid4().hex)
        for path in google_files(tenant, state)[1:]:
            path.unlink(missing_ok=True)
    return dict(ok=True, connected=False)


def serve(path, limit, runner=run_turn):
    while True:
        try:
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            sock.connect(path)
        except OSError:
            time.sleep(2)
            continue
        log.info('connected; up to %d agents at once', limit)
        lock = threading.Lock()

        def send(value):
            with lock:
                try:
                    sock.sendall(json.dumps(value).encode() + b'\n')
                except OSError:
                    pass

        def finish(tenant, item):
            started = time.time()
            result = runner(tenant, item['job'])
            log.info('agent turn for %s: %s in %.0fs', tenant, 'ok' if result.get('ok') else 'failed', time.time() - started)
            send(dict(type='agent_done', req=item['req'], result=result))

        scheduler = Scheduler(limit, finish)
        threading.Thread(target=scheduler.loop, daemon=True).start()
        buffer = b''
        try:
            send(dict(type='hello', role='assimilis_parallel', limit=limit))
            while True:
                chunk = sock.recv(1 << 20)
                if not chunk:
                    break
                buffer += chunk
                while b'\n' in buffer:
                    line, buffer = buffer.split(b'\n', 1)
                    message = json.loads(line)
                    tenant = str(message.get('tenant') or '')
                    if message.get('type') == 'agent_turn' and TENANT.fullmatch(tenant):
                        scheduler.submit(tenant, message)
                    elif message.get('type') == 'agent_file':
                        send(dict(read_file(tenant, str(message.get('name') or '')), type='agent_file_done', req=message.get('req')))
                    elif message.get('type') == 'chatgpt':
                        request = dict(message.get('request') or {})
                        if request.get('action') == 'wait':
                            # The client has up to 15 minutes to approve; report back when they do.
                            def wait(tenant=tenant, request=request):
                                result = chatgpt(tenant, request, seconds=960)
                                send(dict(type='agent_event', tenant=tenant, event='chatgpt', ok=bool(result.get('connected')),
                                          error=result.get('error')))
                            threading.Thread(target=wait, daemon=True).start()
                            send(dict(type='chatgpt_done', req=message.get('req'), ok=True, waiting=True))
                        else:
                            send(dict(chatgpt(tenant, request), type='chatgpt_done', req=message.get('req')))
                    elif message.get('type') == 'clawlink':
                        def pair(tenant=tenant, message=message):
                            send(dict(clawlink(tenant, dict(message.get('request') or {})), type='clawlink_done', req=message.get('req')))
                        # A jail takes a few seconds; never hold up other workspaces' messages for it.
                        threading.Thread(target=pair, daemon=True).start()
                    elif message.get('type') == 'send_email':
                        # Off the read loop: an Apps Script call can take many seconds.
                        threading.Thread(target=lambda m=message: send(dict(send_email(m), type='send_email_done', req=m.get('req'))),
                                         daemon=True).start()
                    elif message.get('type') == 'web_push':
                        threading.Thread(target=lambda m=message: send(dict(web_push(m), type='web_push_done', req=m.get('req'))),
                                         daemon=True).start()
                    elif message.get('type') in ('google_exchange', 'google_status', 'google_disconnect'):
                        kind = message['type']
                        result = (google_exchange(tenant, message) if kind == 'google_exchange'
                                  else google_status(tenant) if kind == 'google_status' else google_disconnect(tenant))
                        send(dict(result, type='google_done', req=message.get('req')))
        except (OSError, ValueError):
            pass
        finally:
            sock.close()
        log.info('disconnected')
        time.sleep(2)


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO, format='%(name)s %(levelname)s %(message)s')
    serve(sys.argv[1] if len(sys.argv) > 1 else SOCKET, int(os.environ.get('ASSIMILIS_PARALLEL_AGENTS') or 2))
