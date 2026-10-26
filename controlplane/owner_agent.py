"""Owner agent bridge: the creator's and admins' own agents for Wha Gwan.

Runs as root (the agents' logins live there) and connects to the accounts
service's owner socket; the accounts service decides who may ask what.

  owner_turn    the line owner wrote in their self chat: Hermes, then agy, then
                Claude Code. act=true only after the owner approved the
                request in the web workspace; then the agents may use tools.
  customer_turn a contact wrote to an owner's line and the bot's own keys
                failed: Claude Code with every tool and MCP server disabled.

  python3 controlplane/owner_agent.py [SOCKET]
"""
import json
import logging
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time

SOCKET = '/run/assimilis-wahgwan-link/owner.sock'
SPOOL = '/var/lib/assimilis-owner-agent/outbox'
TOOL = ('To send a WhatsApp message or picture from the owner\'s line (for example from a scheduled job), run: '
        'assimilis-send --to +<country code><number> --text "..." [--image /path/to/file]. It prints the result. '
        'To read or update the owner\'s HES life stats, run: assimilis-hes status, or assimilis-hes ops \'{"ops":[...]}\'.')
log = logging.getLogger('wahgwan.owner')
# Hermes can print a provider failure and still exit 0.
FAILED = re.compile(r'(?i)billing|credits? (?:remaining|exhausted)|quota|rate.?limit|request was not processed|'
                    r'HTTP [45]\d\d|switch providers|no (?:llm )?provider|api key was rejected|traceback')
TIMEOUT = {'hermes': 150, 'agy': 150, 'claude': 240}


def agents(act):
    """(engine, argv builder) in the owner's chosen order."""
    yolo = ['--yolo'] if act else []
    skip = ['--dangerously-skip-permissions'] if act else []
    return [('hermes', lambda p: ['hermes', '-z', p, *yolo]),
            ('agy', lambda p: ['agy', '-p', p, '--print-timeout', '140s', *skip]),
            ('claude', lambda p: ['claude', '-p', p, '--no-session-persistence', *skip])]


def no_tool_claude(prompt, system, empty_mcp):
    return ['claude', '-p', prompt, '--tools', '', '--strict-mcp-config', '--mcp-config', empty_mcp,
            '--setting-sources', '', '--no-session-persistence', '--system-prompt', system]


def run(argv, timeout, cwd):
    try:
        done = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, cwd=cwd, stdin=subprocess.DEVNULL)
    except (subprocess.TimeoutExpired, OSError) as error:
        return None, type(error).__name__
    text = (done.stdout or '').strip()
    if done.returncode != 0 or not text or (argv[0] == 'hermes' and FAILED.search(text[:600])):
        return None, (text or done.stderr or 'exit %d' % done.returncode).strip().splitlines()[-1][:160]
    return text, None


def owner_turn(request, workdir):
    history = '\n'.join('%s: %s' % ('Owner' if m['role'] == 'user' else 'You', m['text'][:800])
                        for m in request.get('history', [])[-12:])
    if request.get('act'):
        prompt = ('You are Assimilis. %s approved this request in the Wha Gwan workspace. Carry it out carefully, then reply '
                  'with a short WhatsApp-sized report of what you did. %s\n\nRequest: %s' % (request['who'], TOOL, request['text']))
    else:
        prompt = ('You are Assimilis, %s\'s own agent (never call yourself Hermes, Claude, agy or a model name unless asked), answering in their WhatsApp chat with themselves. Reply in a '
                  'few short lines suitable for WhatsApp. Answer and advise; do not change systems, files or '
                  'services in this turn (changes need approval in Wha Gwan).\n\nRecent chat:\n%s\n\nNew message: %s'
                  % (request['who'], history or '(none)', request['text']))
        if isinstance(request.get('hes'), str) and request['hes'].strip():
            # HES contract and summary from the accounts service; the reply's ```hes block is stripped there.
            prompt += '\n\n' + request['hes'][:8000]
    failures = []
    for engine, argv in agents(bool(request.get('act'))):
        text, error = run(argv(prompt), TIMEOUT[engine], workdir)
        if text:
            # Room for a trailing ```hes block; the accounts service strips it and trims the reply.
            return dict(ok=True, text=text[:8000 if request.get('hes') else 3500], engine=engine, failed=failures)
        failures.append('%s: %s' % (engine, error))
        log.info('owner agent %s failed', engine)
    return dict(ok=False, error='; '.join(failures)[:400])


def customer_turn(request, workdir, empty_mcp):
    history = '\n'.join('%s: %s' % ('Customer' if m['role'] == 'user' else 'You', m['text'][:800])
                        for m in request.get('messages', [])[:-1][-12:])
    prompt = 'Conversation so far:\n%s\n\nCustomer: %s\n\nWrite only your WhatsApp reply.' % (
        history or '(none)', request['messages'][-1]['text'])
    text, error = run(no_tool_claude(prompt, request['system'][:20000], empty_mcp), TIMEOUT['claude'], workdir)
    return dict(ok=True, text=text[:3500], engine='claude') if text else dict(ok=False, error='claude: %s' % error)


def serve(path):
    workdir = tempfile.mkdtemp(prefix='owner-agent-')
    empty_mcp = os.path.join(workdir, 'no-mcp.json')
    Path(empty_mcp).write_text('{"mcpServers":{}}')
    while True:
        try:
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            sock.connect(path)
        except OSError:
            time.sleep(2)
            continue
        log.info('connected')
        lock, slots = threading.Lock(), threading.BoundedSemaphore(2)

        def answer(message):
            try:
                kind = message.get('type')
                result = (owner_turn(message, workdir) if kind == 'owner_turn'
                          else customer_turn(message, workdir, empty_mcp) if kind == 'customer_turn'
                          else dict(ok=False, error='unknown request'))
            except Exception as error:  # never let one request kill the bridge
                result = dict(ok=False, error=type(error).__name__)
            finally:
                slots.release()
            data = json.dumps(dict(result, type='owner_done', req=message.get('req'))).encode() + b'\n'
            with lock:
                try:
                    sock.sendall(data)
                except OSError:
                    pass

        def finish_send(message):
            name = str(message.get('req') or '')
            if re.fullmatch(r'[0-9a-f]{32}', name):
                Path(SPOOL, name + '.result').write_text(json.dumps({k: v for k, v in message.items() if k in ('ok', 'error', 'provider_id', 'result')}))

        def spool():
            # assimilis-send and assimilis-hes drop requests here; each is sent once.
            while not stop.is_set():
                for item in sorted(Path(SPOOL).glob('*.json')):
                    try:
                        request = json.loads(item.read_text())
                        item.rename(item.with_suffix('.sent'))
                        kind = 'hes_call' if request.get('kind') == 'hes' else 'owner_send'
                        data = json.dumps(dict(request, type=kind, req=item.stem)).encode() + b'\n'
                        with lock:
                            sock.sendall(data)
                    except (OSError, ValueError):
                        pass
                stop.wait(1)

        stop = threading.Event()
        os.makedirs(SPOOL, mode=0o700, exist_ok=True)
        threading.Thread(target=spool, daemon=True).start()
        buffer = b''
        try:
            sock.sendall(b'{"type":"hello","role":"owner_agent"}\n')
            while True:
                chunk = sock.recv(65536)
                if not chunk:
                    break
                buffer += chunk
                while b'\n' in buffer:
                    line, buffer = buffer.split(b'\n', 1)
                    message = json.loads(line)
                    if not isinstance(message, dict):
                        continue
                    if message.get('type') in ('owner_send_done', 'hes_call_done'):
                        finish_send(message)
                        continue
                    slots.acquire()
                    threading.Thread(target=answer, args=(message,), daemon=True).start()
        except (OSError, ValueError):
            pass
        finally:
            stop.set()
            sock.close()
        log.info('disconnected')
        time.sleep(2)


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO, format='%(name)s %(levelname)s %(message)s')
    serve(sys.argv[1] if len(sys.argv) > 1 else SOCKET)
