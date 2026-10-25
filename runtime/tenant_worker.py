"""One-shot contained Hermes adapter. Sandbox evaluation, NOT promoted.
Policy is supplied separately by the trusted launcher on FD 3, never in job JSON.
Only a reviewed OpenAI-compatible selected-key broker is supported.
"""
import json
import re

class Rejected(Exception):
    pass

def validate_job(job, policy):
    if policy is None:
        raise Rejected('POLICY_REQUIRED')
    from urllib.parse import urlsplit
    if (not isinstance(policy, dict) or set(policy) != {'version','broker_base_url','models'}
            or policy['version'] != 1):
        raise Rejected('POLICY_INVALID')
    url = policy['broker_base_url']
    if not isinstance(url, str) or len(url)>2048:
        raise Rejected('POLICY_INVALID')
    parsed = urlsplit(url)
    if (parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username
            or parsed.password or parsed.query or parsed.fragment or not parsed.path.endswith('/v1')
            or (parsed.scheme == 'http' and parsed.hostname != '127.0.0.1')):
        raise Rejected('POLICY_INVALID')
    models = policy['models']
    if not isinstance(models,list) or not 1 <= len(models) <= 16 or any(not isinstance(m,str) or not re.fullmatch(r'[A-Za-z0-9_.:/-]{1,128}',m) for m in models):
        raise Rejected('POLICY_INVALID')
    fields = {'tenant_id','context_id','request_id','model','provider','base_url','api_key','context_text','history','prompt'}
    if not isinstance(job,dict) or set(job) != fields:
        raise Rejected('INVALID_JOB')
    for field in ('tenant_id','context_id','request_id'):
        if not isinstance(job[field],str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',job[field]):
            raise Rejected('INVALID_JOB')
    if job['provider'] != 'custom' or job['base_url'] != url or job['model'] not in models:
        raise Rejected('ROUTE_DENIED')
    for field,limit,minimum in [('api_key',4096,1),('context_text',32768,0),('prompt',32768,1)]:
        value=job[field]
        if not isinstance(value,str) or not minimum <= len(value) <= limit or '\x00' in value:
            raise Rejected('INVALID_JOB')
    if any(ord(c)<33 or ord(c)>126 for c in job['api_key']):
        raise Rejected('INVALID_JOB')
    history=job['history']
    if not isinstance(history,list) or len(history)>32 or len(history)%2:
        raise Rejected('INVALID_JOB')
    for i,message in enumerate(history):
        if (not isinstance(message,dict) or set(message)!={'role','content'}
                or message['role'] != ('user' if i%2==0 else 'assistant')
                or not isinstance(message['content'],str) or len(message['content'])>8192):
            raise Rejected('INVALID_JOB')
    if len(json.dumps(job).encode())>131072:
        raise Rejected('INVALID_JOB')
    return job


def execute(job):
    import os
    import sys
    import tempfile
    import logging
    import signal
    from pathlib import Path
    # Outer launch contract is mandatory; this check alone is NOT containment.
    if os.getuid()!=65532 or not Path('/engine/run_agent.py').is_file() or not Path('/state').is_dir():
        raise Rejected('CONTAINMENT_REQUIRED')
    def expired(signum, frame):
        raise Rejected('TURN_TIMEOUT')
    signal.signal(signal.SIGALRM, expired)
    signal.alarm(30)
    protocol = os.dup(1)
    saved_error = os.dup(2)
    null = os.open(os.devnull, os.O_WRONLY)
    # FD-level redirection catches imports, native prints and engine logging.
    os.dup2(null,1);os.dup2(null,2);os.close(null)
    try:
        with tempfile.TemporaryDirectory(prefix='turn-',dir='/state') as home:
            os.environ.clear()
            os.environ.update({'HOME':home,'HERMES_HOME':home+'/hermes',
                'XDG_CACHE_HOME':home+'/cache','XDG_CONFIG_HOME':home+'/config',
                'TMPDIR':'/tmp','PATH':'/python/bin','PYTHONDONTWRITEBYTECODE':'1',
                'HERMES_SKIP_ENV':'1','HERMES_NONINTERACTIVE':'1','TOKENIZERS_PARALLELISM':'false'})
            os.mkdir(home+'/hermes',0o700)
            os.chdir(home)
            logging.disable(logging.CRITICAL)
            sys.path[:0]=['/deps','/engine']
            # Per-process adapter restrictions established BEFORE AIAgent imports.
            import hermes_cli.plugins as plugins
            plugins.discover_plugins=lambda *a,**k: None
            from tools.registry import registry
            registry._tools.clear();registry._scoped_tools.clear()
            registry.register=lambda *a,**k: None
            from run_agent import AIAgent
            # Private, immutable-for-this-turn config; no plugins, skills or persistence.
            Path(home+'/hermes/config.yaml').write_text(
                'compression:\n  enabled: false\nskills:\n  auto_load: []\n'
                'memory:\n  memory_enabled: false\n  user_profile_enabled: false\n'
                'agent:\n  max_api_retries: 0\nmodel:\n  context_length: 64000\n')
            try:
                agent=AIAgent(model=job['model'],provider='custom',api_mode='chat_completions',
                    api_key=job['api_key'],base_url=job['base_url'],enabled_toolsets=[],
                    max_iterations=1,max_tokens=512,run_budget_seconds=20,
                    quiet_mode=True,save_trajectories=False,verbose_logging=False,
                    skip_context_files=True,load_soul_identity=False,skip_memory=True,
                    skip_background_review=True,session_db=None,credential_pool=None,
                    fallback_model=None,checkpoints_enabled=False,cwd=home,
                    user_id=job['tenant_id'],chat_id=job['context_id'])
            except Exception:
                raise Rejected('ENGINE_INIT_FAILED') from None
            if registry._snapshot_entries() or agent.tools or agent.valid_tool_names:
                raise Rejected('TOOL_POLICY_FAILED')
            agent._skip_mcp_refresh=True
            agent._auto_load_skills_resolved=True
            agent._auto_load_skills_result=('',[],[])
            agent.compression_enabled=False
            if getattr(agent,'_fallback_models',None) or getattr(agent,'_credential_pool',None):
                raise Rejected('ROUTE_POLICY_FAILED')
            try:
                result=agent.run_conversation(job['prompt'],system_message=job['context_text'] or 'Answer the user.',
                                              conversation_history=job['history'])
            except Exception:
                raise Rejected('PROVIDER_FAILED') from None
            if registry._snapshot_entries() or agent.tools:
                raise Rejected('TOOL_POLICY_FAILED')
            if (not isinstance(result,dict) or result.get('failed') or result.get('error')
                    or result.get('interrupted') or result.get('completed') is not True):
                raise Rejected('PROVIDER_FAILED')
            text=result.get('final_response')
            if not isinstance(text,str) or not text.strip():
                raise Rejected('EMPTY_RESPONSE')
            if job['api_key'] in text:
                raise Rejected('RESPONSE_REDACTED')
            if len(text)>16384:
                raise Rejected('OUTPUT_LIMIT')
            return {'status':'ok','final_text':text}
    finally:
        signal.alarm(0)
        sys.stdout.flush();sys.stderr.flush()
        os.dup2(protocol,1);os.dup2(saved_error,2)
        os.close(protocol);os.close(saved_error)


def main():
    import os
    import sys
    # One EOF-delimited JSON object per process. Trusted launcher owns policy FD.
    result = {'status':'error','code':'INTERNAL_ERROR'}
    try:
        if len(sys.argv) != 3 or sys.argv[1] != '--policy-fd':
            raise Rejected('POLICY_REQUIRED')
        fd = int(sys.argv[2])
        if fd < 3:
            raise Rejected('POLICY_REQUIRED')
        with os.fdopen(fd, 'rb') as source:
            raw_policy = source.read(16385)
        if len(raw_policy)>16384:
            raise Rejected('POLICY_INVALID')
        policy = json.loads(raw_policy)
        raw = sys.stdin.buffer.read(131073)
        if len(raw)>131072:
            raise Rejected('INVALID_JOB')
        job = validate_job(json.loads(raw), policy)
        result = execute(job)
    except Rejected as error:
        result = {'status':'error','code':str(error)}
    except (ValueError, TypeError, OSError):
        result = {'status':'error','code':'INVALID_INPUT'}
    except BaseException:
        result = {'status':'error','code':'WORKER_FAILED'}
    sys.stdout.write(json.dumps(result, ensure_ascii=True)+'\n')
    return 0 if result['status']=='ok' else 1

if __name__ == '__main__':
    raise SystemExit(main())
