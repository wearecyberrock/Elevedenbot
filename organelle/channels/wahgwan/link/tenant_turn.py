"""One turn of a client's own Assimilis agent, run inside that client's systemd jail.

The runner starts this as a throwaway user whose only writable place is the
client's state directory ($STATE_DIRECTORY): Hermes home (memory, skills, session
history) and workspace (files the agent makes). Everything else is read-only or
hidden, local services are unreachable, and memory, processes and time are capped.

  stdin:  {"provider","model","key","fallbacks":[{"provider","model","key"}],"toolsets":[...],
           "system","history":[{"role","text"}],"text","identity","max_iterations"}
  stdout: {"ok":true,"text","engine","files":[...]} or {"ok":false,"error"}
"""
import contextlib
import io
import json
import logging
import os
from pathlib import Path
import sys
import time

URLS = {'openai': 'https://api.openai.com/v1', 'openrouter': 'https://openrouter.ai/api/v1',
        'gemini': 'https://generativelanguage.googleapis.com/v1beta/openai'}
KEY_ENV = {'openai': 'OPENAI_API_KEY', 'openrouter': 'OPENROUTER_API_KEY', 'anthropic': 'ANTHROPIC_API_KEY',
           'gemini': 'GEMINI_API_KEY'}
# Never available to a client, whatever the policy says: host and owner powers.
DENIED = {'computer_use', 'delegation', 'kanban', 'connections', 'yuanbao', 'x_search'}


def route(provider):
    return dict(provider='anthropic') if provider == 'anthropic' else dict(provider='custom', base_url=URLS[provider],
                                                                             api_mode='chat_completions')


def stage(root, text):
    # Progress for the operator, never message text or keys.
    with open(root / 'last-turn.log', 'a') as log:
        log.write('%s %s\n' % (time.strftime('%H:%M:%S'), text))


def main(agent_dir):
    job = json.loads(sys.stdin.read())
    root = Path(os.environ['STATE_DIRECTORY'])
    (root / 'last-turn.log').write_text('')
    stage(root, 'job read')
    home, workspace = root / 'hermes', root / 'workspace'
    for path in (home, workspace, home / 'memories'):
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
    toolsets = [t for t in job.get('toolsets', []) if t not in DENIED]
    # The client's own config: their tools, memory on, commands run in their workspace only.
    (home / 'config.yaml').write_text(
        'memory:\n  memory_enabled: true\n  user_profile_enabled: true\n'
        'compression:\n  enabled: true\n'
        'agent:\n  max_api_retries: 1\n'
        'terminal:\n  backend: local\n  cwd: %s\n' % workspace)
    before = {p.name for p in workspace.iterdir()}
    keys = [dict(provider=job['provider'], model=job['model'], key=job['key'])] + list(job.get('fallbacks') or [])
    os.environ.clear()
    os.environ.update(HOME=str(root), HERMES_HOME=str(home), XDG_CACHE_HOME=str(root / 'cache'), TMPDIR='/tmp',
                      PATH='/usr/bin:/bin', HERMES_NONINTERACTIVE='1', HERMES_SKIP_ENV='1', PYTHONDONTWRITEBYTECODE='1')
    os.chdir(workspace)
    sys.path.insert(0, agent_dir)
    logging.disable(logging.CRITICAL)
    stage(root, 'importing agent core')
    with contextlib.redirect_stdout(io.StringIO()):
        from run_agent import AIAgent
    stage(root, 'agent core loaded')
    try:
        # Hermes' bundled skills (Google Workspace, Word, Excel, PowerPoint, PDF, …) into this
        # workspace's own home; skills the agent has edited are left as they are.
        from tools.skills_sync import sync_skills
        with contextlib.redirect_stdout(io.StringIO()):
            sync_skills(quiet=True)
    except Exception as error:
        stage(root, 'skill sync skipped: %s' % type(error).__name__)
    failures = []
    for attempt in keys[:3]:
        # Tools such as image generation read the provider key from the environment.
        os.environ[KEY_ENV[attempt['provider']]] = attempt['key']
        try:
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                stage(root, 'starting %s' % attempt['provider'])
                agent = AIAgent(model=attempt['model'], api_key=attempt['key'], enabled_toolsets=toolsets,
                                max_iterations=int(job.get('max_iterations') or 12), max_tokens=1500, quiet_mode=True,
                                save_trajectories=False, skip_context_files=True, load_soul_identity=False,
                                skip_memory=False, checkpoints_enabled=False, cwd=str(workspace), platform='assimilis',
                                user_id=job.get('identity') or 'client',
                                tool_progress_callback=lambda *a, **k: stage(root, 'tool ' + ' '.join(str(x)[:40] for x in a[:2])),
                                **route(attempt['provider']))
                stage(root, 'agent ready, %d tools' % len(agent.tools or []))
                history = [dict(role=m['role'], content=m['text']) for m in job.get('history', [])]
                result = agent.run_conversation(job['text'], system_message=job['system'], conversation_history=history)
            stage(root, 'turn finished')
            text = result.get('final_response') if isinstance(result, dict) else None
            if result.get('failed') or not isinstance(text, str) or not text.strip():
                raise RuntimeError(str(result.get('error') or 'no reply'))
            for key in (k['key'] for k in keys):
                text = text.replace(key, '***')
            made = sorted(p.name for p in workspace.iterdir() if p.name not in before and p.is_file())
            return dict(ok=True, text=text.strip(), engine='%s/%s' % (attempt['provider'], attempt['model']),
                        files=made, failed=failures)
        except Exception as error:
            message = str(error) or type(error).__name__
            for key in (k['key'] for k in keys):
                message = message.replace(key, '***')
            failures.append('%s/%s: %s' % (attempt['provider'], attempt['model'], message[:160]))
        finally:
            os.environ.pop(KEY_ENV[attempt['provider']], None)
    return dict(ok=False, error='; '.join(failures) or 'no AI provider configured')


if __name__ == '__main__':
    protocol = os.fdopen(os.dup(1), 'w')
    null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1)
    os.dup2(null, 2)
    started = time.time()
    try:
        reply = main(sys.argv[1])
    except Exception as error:
        reply = dict(ok=False, error=type(error).__name__ + ': ' + str(error)[:200])
    reply['seconds'] = round(time.time() - started, 1)
    protocol.write(json.dumps(reply))
    protocol.flush()
