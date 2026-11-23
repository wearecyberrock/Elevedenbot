"""Sign a workspace's Assimilis in to the client's own ChatGPT subscription (Assimilis runtime).

Runs inside the same throwaway-user systemd jail as tenant_turn.py, so the login is saved only
in that workspace's Hermes home. Uses Hermes' own Codex device sign-in: the client opens
auth.openai.com/codex/device and types the code; nothing here sees their password.

  stdin:  {"action": "start"} | {"action": "wait", "device_auth_id", "user_code", "interval"}
          | {"action": "status"} | {"action": "disconnect"}
  stdout: JSON result
"""
import contextlib
import io
import json
import os
from pathlib import Path
import sys

ISSUER = 'https://auth.openai.com'


def main(agent_dir):
    request = json.loads(sys.stdin.read())
    root = Path(os.environ['STATE_DIRECTORY'])
    home = root / 'hermes'
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.environ.clear()
    os.environ.update(HOME=str(root), HERMES_HOME=str(home), XDG_CACHE_HOME=str(root / 'cache'), TMPDIR='/tmp',
                      PATH='/usr/bin:/bin', HERMES_NONINTERACTIVE='1', HERMES_SKIP_ENV='1')
    sys.path.insert(0, agent_dir)
    with contextlib.redirect_stdout(io.StringIO()):
        from hermes_cli import auth_codex
        from hermes_cli.auth_constants import CODEX_OAUTH_CLIENT_ID
    action = request.get('action')
    if action == 'start':
        with contextlib.redirect_stdout(io.StringIO()):
            device = auth_codex._codex_request_device_code(ISSUER, CODEX_OAUTH_CLIENT_ID)
        return dict(ok=True, url=ISSUER + '/codex/device', user_code=device['user_code'],
                    device_auth_id=device['device_auth_id'], interval=int(device['interval']))
    if action == 'wait':
        with contextlib.redirect_stdout(io.StringIO()):
            code = auth_codex._codex_poll_authorization_code(ISSUER, device_auth_id=str(request['device_auth_id']),
                                                             user_code=str(request['user_code']),
                                                             poll_interval=max(3, int(request.get('interval') or 5)))
            tokens = auth_codex._codex_exchange_authorization_code(ISSUER, CODEX_OAUTH_CLIENT_ID, code)
            auth_codex._save_codex_tokens(dict(access_token=tokens.get('access_token', ''),
                                               refresh_token=tokens.get('refresh_token', '')))
        return dict(ok=True, connected=True)
    if action == 'status':
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                auth_codex._read_codex_tokens()
            return dict(ok=True, connected=True)
        except Exception:
            return dict(ok=True, connected=False)
    if action == 'disconnect':
        from hermes_cli.auth import _load_auth_store, _save_auth_store
        store = _load_auth_store()
        changed = False
        for section in ('providers', 'credential_pool'):
            if isinstance(store.get(section), dict) and store[section].pop('openai-codex', None) is not None:
                changed = True
        if store.get('active_provider') == 'openai-codex':
            store['active_provider'] = None
            changed = True
        if changed:
            _save_auth_store(store)
        return dict(ok=True, connected=False)
    return dict(ok=False, error='unknown action')


if __name__ == '__main__':
    protocol = os.fdopen(os.dup(1), 'w')
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    os.dup2(null, 2)
    try:
        reply = main(sys.argv[1])
    except Exception as error:
        reply = dict(ok=False, error=(type(error).__name__ + ': ' + str(error))[:300])
    protocol.write(json.dumps(reply))
    protocol.flush()
