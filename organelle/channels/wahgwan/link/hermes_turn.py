"""Hermes turn worker for the link service: one JSON request per line on stdin,
one JSON result per line on the protocol fd. Each turn runs the pinned Hermes
agent core with the caller's key, no tools, no memory, no plugins and a fresh
private home, so nothing from one client or turn reaches another.

  python -I hermes_turn.py HERMES_AGENT_DIR
  request: {"id","provider","model","key","system","messages":[{"role","text"}],"max_tokens"}
  result:  {"id","ok":true,"text"} or {"id","ok":false,"error"}
"""
import contextlib
import io
import json
import logging
import os
from pathlib import Path
import signal
import shutil
import sys
import tempfile

URLS = {'openai': 'https://api.openai.com/v1', 'openrouter': 'https://openrouter.ai/api/v1',
        'gemini': 'https://generativelanguage.googleapis.com/v1beta/openai'}
CONFIG = ('compression:\n  enabled: false\nskills:\n  auto_load: []\n'
          'memory:\n  memory_enabled: false\n  user_profile_enabled: false\n'
          'agent:\n  max_api_retries: 1\n')
TURN_SECONDS = 50


class TurnTimeout(Exception):
    pass


def turn(request, agent_class):
    provider, key = request['provider'], request['key']
    home = tempfile.mkdtemp(prefix='turn-')
    try:
        os.environ.clear()
        os.environ.update(HOME=home, HERMES_HOME=home + '/hermes', XDG_CACHE_HOME=home + '/cache',
                          XDG_CONFIG_HOME=home + '/config', PATH='/usr/bin:/bin', HERMES_SKIP_ENV='1',
                          HERMES_NONINTERACTIVE='1', TOKENIZERS_PARALLELISM='false', PYTHONDONTWRITEBYTECODE='1')
        os.mkdir(home + '/hermes', 0o700)
        Path(home, 'hermes', 'config.yaml').write_text(CONFIG)
        route = (dict(provider='anthropic') if provider == 'anthropic'
                 else dict(provider='custom', base_url=URLS[provider], api_mode='chat_completions'))
        agent = agent_class(model=request['model'], api_key=key, enabled_toolsets=[], max_iterations=1,
                            max_tokens=min(int(request.get('max_tokens') or 400), 2000), quiet_mode=True,
                            save_trajectories=False, verbose_logging=False, skip_context_files=True,
                            load_soul_identity=False, skip_memory=True, skip_background_review=True,
                            session_db=None, credential_pool=None, fallback_model=None,
                            checkpoints_enabled=False, cwd=home, **route)
        if agent.tools or agent.valid_tool_names:
            raise RuntimeError('tool policy failed')
        history = [dict(role=m['role'], content=m['text']) for m in request['messages'][:-1]]
        result = agent.run_conversation(request['messages'][-1]['text'], system_message=request['system'],
                                        conversation_history=history)
        if agent.tools:
            raise RuntimeError('tool policy failed')
        text = result.get('final_response') if isinstance(result, dict) else None
        if not isinstance(result, dict) or result.get('failed') or not isinstance(text, str) or not text.strip():
            error = str((result or {}).get('error') or 'no reply')
            raise RuntimeError(error.replace(key, '***')[:200])
        if key in text:
            raise RuntimeError('reply withheld')
        return text.strip()
    finally:
        shutil.rmtree(home, ignore_errors=True)


def main():
    sys.path.insert(0, sys.argv[1])
    # Library prints must never mix with the protocol: keep a private copy of
    # stdout for results and point fds 1 and 2 at /dev/null.
    protocol = os.fdopen(os.dup(1), 'w', buffering=1)
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    os.dup2(null, 2)
    logging.disable(logging.CRITICAL)
    with contextlib.redirect_stdout(io.StringIO()):
        from run_agent import AIAgent

    def expired(signum, frame):
        raise TurnTimeout()
    signal.signal(signal.SIGALRM, expired)
    for line in sys.stdin:
        request, reply = None, None
        try:
            request = json.loads(line)
            if (request.get('provider') not in ('openai', 'openrouter', 'gemini', 'anthropic')
                    or not isinstance(request.get('key'), str) or not isinstance(request.get('model'), str)
                    or not isinstance(request.get('messages'), list) or not request['messages']
                    or request['messages'][-1].get('role') != 'user'):
                raise ValueError('invalid turn')
            signal.alarm(TURN_SECONDS)
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                text = turn(request, AIAgent)
            reply = dict(ok=True, text=text)
        except TurnTimeout:
            reply = dict(ok=False, error='Hermes turn timed out')
        except Exception as error:
            message = str(error) or type(error).__name__
            if request and isinstance(request.get('key'), str) and request['key']:
                message = message.replace(request['key'], '***')
            reply = dict(ok=False, error=message[:200])
        finally:
            signal.alarm(0)
        reply['id'] = request.get('id') if isinstance(request, dict) else None
        protocol.write(json.dumps(reply) + '\n')


if __name__ == '__main__':
    main()
