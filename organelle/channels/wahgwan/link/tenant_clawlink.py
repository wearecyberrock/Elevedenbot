"""Connect a workspace's Assimilis to the client's own ClawLink account (1,000+ apps over one MCP server).

Runs inside the same throwaway-user systemd jail as tenant_turn.py, so the ClawLink key is saved only
in that workspace's state directory (clawlink.json, 0600); tenant_turn.py adds it as an MCP server.
Pairing uses ClawLink's approval flow: begin gives a link the client approves in their browser,
finish fetches the key once approved. The client's app logins stay with ClawLink.

  stdin:  {"action": "begin"} | {"action": "finish"} | {"action": "disconnect"}
  stdout: JSON result
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

BASE = 'https://claw-link.dev'
SAVED, PENDING = 'clawlink.json', 'clawlink-pending.json'


def request_json(method, url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {'accept': 'application/json', 'user-agent': 'assimilis-clawlink/1'}
    if data:
        headers['content-type'] = 'application/json'
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method, headers=headers), timeout=20) as reply:
            return json.loads(reply.read().decode())
    except urllib.error.HTTPError as error:
        raise RuntimeError('ClawLink answered %d' % error.code) from None


def write(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value))
    os.chmod(temp, 0o600)
    temp.replace(path)


def pending(root, now):
    try:
        session = json.loads((root / PENDING).read_text())
        expires = datetime.fromisoformat(str(session.get('expires_at')).replace('Z', '+00:00')).timestamp()
    except (OSError, ValueError):
        return None
    return session if expires > now + 30 else None


def main(root, request, call=request_json, now=None):
    now = datetime.now(timezone.utc).timestamp() if now is None else now
    action = request.get('action')
    if action == 'begin':
        session = pending(root, now)
        if not session:
            session = call('POST', BASE + '/api/hermes/bootstrap-sessions', dict(
                agent_family='hermes', agent_version=None, client_label='Assimilis', hostname='assimilis',
                platform='linux', approval_return_hint='chat', requested_transport='mcp_http_header'))
            if not str(session.get('approval_url', '')).startswith(BASE + '/'):
                raise RuntimeError('ClawLink gave no approval link')
            write(root / PENDING, {k: session.get(k) for k in ('session_id', 'approval_url', 'poll_url', 'expires_at')})
        return dict(ok=True, connected=(root / SAVED).exists(), url=session['approval_url'])
    if action == 'finish':
        session = pending(root, now)
        if not session:
            return dict(ok=False, error='The approval link expired. Press Connect ClawLink again.')
        if not str(session.get('poll_url', '')).startswith(BASE + '/'):
            raise RuntimeError('Invalid ClawLink session')
        data = call('GET', session['poll_url'])
        install = data.get('install') or {}
        key = (install.get('headers') or {}).get('x-clawlink-api-key')
        if data.get('status') != 'approved' or not key:
            return dict(ok=False, waiting=True, url=session['approval_url'],
                        error='Not approved yet: open the link, approve, then press I approved it.')
        url = str(install.get('url') or BASE + '/api/mcp')
        if not re.fullmatch(r'https://claw-link\.dev/[^\s]{1,200}', url):
            raise RuntimeError('ClawLink gave an unexpected server address')
        write(root / SAVED, dict(url=url, key=key, timeout=int(install.get('timeout') or 180),
                                 connect_timeout=int(install.get('connect_timeout') or 60)))
        try:
            call('POST', '%s/api/hermes/bootstrap-sessions/%s/consume' % (BASE, session['session_id']))
        except (RuntimeError, OSError):
            pass  # the key is saved; marking the link used is only tidiness
        (root / PENDING).unlink(missing_ok=True)
        return dict(ok=True, connected=True)
    if action == 'disconnect':
        for name in (SAVED, PENDING):
            (root / name).unlink(missing_ok=True)
        return dict(ok=True, connected=False)
    return dict(ok=False, error='unknown action')


if __name__ == '__main__':
    protocol = os.fdopen(os.dup(1), 'w')
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    os.dup2(null, 2)
    try:
        reply = main(Path(os.environ['STATE_DIRECTORY']), json.loads(sys.stdin.read()))
    except Exception as error:
        reply = dict(ok=False, error=(type(error).__name__ + ': ' + str(error))[:300])
    protocol.write(json.dumps(reply))
    protocol.flush()
