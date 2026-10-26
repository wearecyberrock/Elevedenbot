"""AssimilisParallel turn worker (Assimilis custom runtime on the Hermes agent core).

One process answers many customer turns at once: a turn mostly waits on the AI
provider, so turns run on a thread pool instead of one per process. Each turn
runs the pinned Hermes agent core with the caller's own key, no tools and no
memory; the process has one private, empty Hermes home.

  python -I hermes_turn.py HERMES_AGENT_DIR [THREADS]
  request (stdin, one per line): {"id","provider","model","key","system","messages":[{"role","text"}],"max_tokens"}
  result (stdout, one per line): {"id","ok":true,"text"} or {"id","ok":false,"error"}
"""
import contextlib
import io
import json
import logging
import os
from pathlib import Path
import shutil
import sys
import tempfile

URLS = {'openai': 'https://api.openai.com/v1', 'openrouter': 'https://openrouter.ai/api/v1',
        'gemini': 'https://generativelanguage.googleapis.com/v1beta/openai'}
CONFIG = ('compression:\n  enabled: false\nskills:\n  auto_load: []\n'
          'memory:\n  memory_enabled: false\n  user_profile_enabled: false\n'
          'agent:\n  max_api_retries: 1\n')
TURN_SECONDS = 50


def turn(request, agent_class):
    provider, key = request['provider'], request['key']
    route = (dict(provider='anthropic') if provider == 'anthropic'
             else dict(provider='custom', base_url=URLS[provider], api_mode='chat_completions'))
    # The key is passed to this agent only; nothing per-turn goes in the shared environment.
    agent = agent_class(model=request['model'], api_key=key, enabled_toolsets=[], max_iterations=1,
                        max_tokens=min(int(request.get('max_tokens') or 400), 2000), quiet_mode=True,
                        save_trajectories=False, verbose_logging=False, skip_context_files=True,
                        load_soul_identity=False, skip_memory=True, skip_background_review=True,
                        session_db=None, credential_pool=None, fallback_model=None,
                        checkpoints_enabled=False, cwd=os.environ['HOME'], run_budget_seconds=TURN_SECONDS, **route)
    if agent.tools or agent.valid_tool_names:
        raise RuntimeError('tool policy failed')
    history = [dict(role=m['role'], content=m['text']) for m in request['messages'][:-1]]
    result = agent.run_conversation(request['messages'][-1]['text'], system_message=request['system'],
                                    conversation_history=history)
    if agent.tools:
        raise RuntimeError('tool policy failed')
    text = result.get('final_response') if isinstance(result, dict) else None
    if not isinstance(result, dict) or result.get('failed') or not isinstance(text, str) or not text.strip():
        raise RuntimeError(str((result or {}).get('error') or 'no reply').replace(key, '***')[:200])
    if key in text:
        raise RuntimeError('reply withheld')
    return text.strip()


def answer(request, agent_class):
    try:
        if (request.get('provider') not in URLS and request.get('provider') != 'anthropic'
                or not isinstance(request.get('key'), str) or not isinstance(request.get('model'), str)
                or not isinstance(request.get('messages'), list) or not request['messages']
                or request['messages'][-1].get('role') != 'user'):
            raise ValueError('invalid turn')
        return dict(ok=True, text=turn(request, agent_class))
    except Exception as error:
        message = str(error) or type(error).__name__
        if isinstance(request.get('key'), str) and request['key']:
            message = message.replace(request['key'], '***')
        return dict(ok=False, error=message[:200])


def main():
    from concurrent.futures import ThreadPoolExecutor
    import threading
    sys.path.insert(0, sys.argv[1])
    threads = int(sys.argv[2]) if len(sys.argv) > 2 else 8
    # Library prints must never mix with the protocol: keep a private copy of
    # stdout for results and point fds 1 and 2 at /dev/null.
    protocol = os.fdopen(os.dup(1), 'w', buffering=1)
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    os.dup2(null, 2)
    logging.disable(logging.CRITICAL)
    home = tempfile.mkdtemp(prefix='assimilis-parallel-')
    os.environ.clear()
    os.environ.update(HOME=home, HERMES_HOME=home + '/hermes', XDG_CACHE_HOME=home + '/cache',
                      XDG_CONFIG_HOME=home + '/config', PATH='/usr/bin:/bin', HERMES_SKIP_ENV='1',
                      HERMES_NONINTERACTIVE='1', TOKENIZERS_PARALLELISM='false', PYTHONDONTWRITEBYTECODE='1')
    os.mkdir(home + '/hermes', 0o700)
    Path(home, 'hermes', 'config.yaml').write_text(CONFIG)
    with contextlib.redirect_stdout(io.StringIO()):
        from run_agent import AIAgent
    lock = threading.Lock()

    def run(request):
        reply = answer(request, AIAgent) if isinstance(request, dict) else dict(ok=False, error='invalid turn')
        reply['id'] = request.get('id') if isinstance(request, dict) else None
        with lock:
            protocol.write(json.dumps(reply) + '\n')

    with ThreadPoolExecutor(max_workers=threads, thread_name_prefix='assimilis-parallel') as pool:
        for line in sys.stdin:
            try:
                request = json.loads(line)
            except ValueError:
                request = None
            pool.submit(run, request)
    shutil.rmtree(home, ignore_errors=True)


if __name__ == '__main__':
    main()
