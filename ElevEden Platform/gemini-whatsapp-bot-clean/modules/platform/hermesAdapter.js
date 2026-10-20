'use strict';
/**
 * ============================================================================
 * Production Hermes Adapter for ElevEden
 * ============================================================================
 * Responsibility:
 * - Accept an Eden message and authenticated user context.
 * - Manage Hermes conversation sessions.
 * - Dispatch to the real Hermes runtime (HTTP Daemon or Local Agent CLI).
 * - Maintain correlation IDs, user IDs, conversation IDs, and timestamps.
 * - Enforce security clearance & permission boundaries.
 * - Return structured response with proveable `backend_route`.
 * - Never use invisible fallback; provide safe error reporting.
 */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Secrets scrubbing pattern
const SECRET_REGEX = /(?:sk-[a-zA-Z0-9_-]{20,}|AQ\.[a-zA-Z0-9_-]{30,}|AIza[0-9A-Za-z-_]{35}|Bearer\s+[a-zA-Z0-9._-]+|(?:password|passwd|secret|token|api_key|apikey)["':=\s]+["']?[^"',\s]+["']?)/gi;

function redactSecrets(text) {
  if (typeof text !== 'string') return text;
  return text.replace(SECRET_REGEX, '[REDACTED_SECRET]');
}

// In-memory telemetry for observability
const adapterMetrics = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  lastSuccessfulAt: null,
  lastRouteUsed: null,
  lastError: null,
  activeRequests: 0,
};

/**
 * Checks connectivity to the real Hermes runtime.
 * Finds an executable CLI without treating it as a healthy model runtime.
 */
function resolveHermesBinary(env = process.env) {
  // An explicit path is authoritative; a broken override must not silently select
  // another user's installation. Presence alone does not establish executability.
  const candidates = env.HERMES_CLI_PATH ? [env.HERMES_CLI_PATH] : [
    path.resolve(__dirname, '../../../eden-agent/.hermes/bin/hermes'),
    '/root/.local/bin/hermes',
    '/usr/local/bin/hermes',
    '/usr/bin/hermes',
    ...String(env.PATH || '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, 'hermes'))
  ];
  for (const c of candidates) {
    try {
      if (!fs.statSync(c).isFile()) continue;
      fs.accessSync(c, fs.constants.X_OK);
      return path.resolve(c);
    } catch {}
  }
  return null;
}

/**
 * Checks connectivity to the real Hermes runtime.
 * Authenticates to the gateway's non-inference readiness endpoint. CLI file
 * availability is reported separately and never makes the API healthy.
 */
async function checkHermesHealth({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const start = Date.now();
  const url = String(env.HERMES_API_URL || 'http://127.0.0.1:8642').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
  const key = String(env.HERMES_API_KEY || '').trim();
  // The authenticated detailed endpoint verifies gateway/storage/config/model
  // readiness, not merely an open port. No inference or tools run in this probe.
  let httpHealthy = false;
  let httpStatus = 0;
  let reason = 'Hermes API is not configured';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    if (key && /^https?:\/\//.test(url)) {
      const resp = await fetchImpl(url + '/health/detailed', {
        signal: controller.signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + key },
      });
      httpStatus = resp.status;
      const data = resp.ok ? await resp.json() : null;
      httpHealthy = Boolean(resp.ok && data?.platform === 'hermes-agent' && data?.readiness?.status === 'ok');
      reason = httpHealthy ? null : 'Hermes API readiness failed';
    }
  } catch {
    reason = 'Hermes API is unreachable or returned invalid health data';
  } finally {
    clearTimeout(timeout);
  }

  const resolvedCli = resolveHermesBinary(env);
  const latencyMs = Date.now() - start;

  return {
    healthy: httpHealthy,
    transport: httpHealthy ? 'http' : 'none',
    httpEndpoint: url,
    httpHealthy,
    httpStatus,
    cliAvailable: Boolean(resolvedCli),
    cliReady: false, // File access is not a successful CLI/provider invocation.
    cliPath: resolvedCli,
    inferenceVerified: false,
    reason,
    latencyMs,
    timestamp: new Date().toISOString()
  };
}

/** Shared primary transport, with an explicitly labelled read-only backup for
 * server-verified dashboard administrators only. */
async function sendToHermes({ userId, conversationId = 'default', message, permissions = {}, requestId = null,
  systemPrompt = '', history = [], abortSignal = null, env = process.env, fetchImpl = globalThis.fetch, fallbackImpl }) {
  const start = Date.now();
  adapterMetrics.totalRequests++;
  adapterMetrics.activeRequests++;
  const correlationId = requestId || `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const metadata = () => ({ requestId: correlationId, userId, conversationId, timestamp: new Date().toISOString(), durationMs: Date.now() - start });
  try {
    if (typeof message !== 'string' || !message.trim()) throw new Error('Message payload cannot be empty.');
    let backupResult;
    const isAdmin = permissions.role === 'admin';
    const trustedFallbackContext = isAdmin ? { source: 'dashboard', authorizedAdmin: true, isGroup: false } : undefined;
    // Lazy require avoids the binary resolver's dependency cycle.
    const reply = await require('./hermesBrain').askHermes({
      message, system: systemPrompt, history,
      env: { ...env, HERMES_API_URL: env.HERMES_API_URL || 'http://127.0.0.1:8642/v1', HERMES_API_KEY: env.HERMES_API_KEY || 'hermes-local' },
      fetchImpl: (url, options) => fetchImpl(url, {
        ...options,
        headers: { ...options.headers, 'X-Correlation-Id': correlationId, 'X-User-Id': String(userId || ''), 'X-Conversation-Id': String(conversationId || '') },
        body: JSON.stringify({ ...JSON.parse(options.body), user: String(userId || 'anonymous') }),
      }),
      signal: abortSignal,
      canExecuteTools: Boolean(permissions.canManageSystem || isAdmin || permissions.isCreator),
      trustedFallbackContext,
      fallbackImpl: async input => {
        const run = fallbackImpl || require('./antigravityFallback').runAntigravityFallback;
        backupResult = await run(input);
        return backupResult;
      },
    });
    const route = backupResult ? 'antigravity' : 'hermes';
    adapterMetrics.successfulRequests++;
    adapterMetrics.lastSuccessfulAt = new Date().toISOString();
    const model = backupResult?.model || env.HERMES_MODEL_NAME || 'hermes-agent';
    return { success: true, reply, backend_route: route, model, ...metadata() };
  } catch (error) {
    const cleanError = redactSecrets(error.message || 'Hermes runtime service unavailable.');
    adapterMetrics.failedRequests++;
    adapterMetrics.lastError = cleanError;
    adapterMetrics.lastRouteUsed = 'error';
    return { success: false, reply: `[Eden System Warning] The real Hermes Agent backend is currently unavailable (${cleanError}). No alternate AI response was produced.`, backend_route: 'error', error: cleanError, ...metadata() };
  } finally { adapterMetrics.activeRequests--; }
}

// Business-only native inference. Never routes through the privileged gateway,
// owner conversation helper, Antigravity, or a configured provider fallback chain.
const BUSINESS_RUNNER = String.raw`
import os,sys,json,contextlib,tempfile,pathlib
sys.dont_write_bytecode=True
sys.path.insert(0,sys.argv[1])
sys._hermes_pin_default_home=True
with contextlib.redirect_stdout(sys.stderr):
    import hermes_bootstrap
    native_home=pathlib.Path.home()/'.hermes'
    scratch=tempfile.TemporaryDirectory(prefix='business-text-',dir=str(pathlib.Path.home()/'.cache'))
    root=pathlib.Path(scratch.name)
    os.environ.update(HERMES_HOME=str(root),TMPDIR=str(root),TERMINAL_CWD=str(root))
    os.chdir(root)
    # Auth resolution may initialize the native home's config and eagerly inspect
    # SOUL.md even with identity disabled. Deny that read before the OS opens it;
    # leave supported auth refresh and dependency locks/leases operational.
    denied_private_reads=[]
    def audit(event,args):
        if event=='open' and isinstance(args[0],(str,bytes)):
            source_path=pathlib.Path(os.fsdecode(args[0]))
            path=source_path.resolve()
            if path==root or root in path.parents or str(path)=='/dev/null':return
            name=source_path.name.upper()
            if name in ('SOUL.MD','MEMORY.MD','USER.MD','AGENTS.MD','CLAUDE.MD','.HERMES.MD','STATE.DB') or any(p in ('sessions','memories','memory') for p in path.parts):
                denied_private_reads.append(path.name)
                raise PermissionError('Private context is unavailable in business inference')
            if args[2] & (os.O_WRONLY|os.O_RDWR|os.O_CREAT|os.O_TRUNC|os.O_APPEND):
                if path.name not in ('.install.lock','auth.lock','auth.json') and '.leases' not in path.parts and not (path.parent==native_home and path.name.startswith('.auth')):
                    raise PermissionError('Business inference write boundary')
        if event in ('subprocess.Popen','os.system','os.exec','os.posix_spawn'):
            raise PermissionError('Business inference has no subprocess tools')
        if event in ('os.mkdir','os.remove','os.rename','os.rmdir','os.unlink'):
            if isinstance(args[0],(str,bytes)):
                path=pathlib.Path(os.fsdecode(args[0])).resolve()
                if path==root or root in path.parents or '.leases' in path.parts:return
                if event=='os.mkdir' and path.is_dir():return
                if event=='os.rename' and path.parent==native_home and pathlib.Path(os.fsdecode(args[1])).name=='auth.json':return
            raise PermissionError('Business inference filesystem boundary')
    sys.addaudithook(audit)
    from hermes_cli.config import load_config
    cfg=load_config()
    from hermes_constants import set_hermes_home_override,reset_hermes_home_override
    from hermes_cli.auth_codex import resolve_codex_runtime_credentials
    token=set_hermes_home_override(native_home)
    try: creds=resolve_codex_runtime_credentials()
    finally: reset_hermes_home_override(token)
    from run_agent import AIAgent
    payload=json.load(sys.stdin)
    agent=AIAgent(model='gpt-6.1-sol',provider='openai-codex',api_key=creds['api_key'],base_url=creds['base_url'],fallback_model=None,enabled_toolsets=[],disabled_toolsets=['all'],skip_context_files=True,load_soul_identity=False,skip_memory=True,skip_background_review=True,session_db=None,save_trajectories=False,quiet_mode=True,max_iterations=1,max_tokens=512,run_budget_seconds=25,ephemeral_system_prompt=payload['system'],cwd=str(root))
    def isolation():
        return dict(skip_context_files=agent.skip_context_files,load_soul_identity=agent.load_soul_identity,memory_none=agent._memory_store is None and agent._memory_manager is None,skip_background_review=agent.skip_background_review,session_db_none=agent._session_db is None,save_trajectories=agent.save_trajectories)
    expected=dict(skip_context_files=True,load_soul_identity=False,memory_none=True,skip_background_review=True,session_db_none=True,save_trajectories=False)
    if agent.tools or isolation()!=expected:raise RuntimeError('Business isolation unavailable')
    result=agent.run_conversation(payload['message'],conversation_history=payload['history'])
    if agent.tools or isolation()!=expected:raise RuntimeError('Business isolation changed')
    if result.get('completed') is not True or result.get('failed') or result.get('error'):raise RuntimeError('Business provider did not complete')
    if list((root/'sessions').glob('*')) or (root/'state.db').exists():raise RuntimeError('Business persistence detected')
    response=dict(reply=result.get('final_response',''),completed=True,tool_count=0,isolation=isolation(),denied_private_read_attempts=len(denied_private_reads),persisted_sessions=0)
    scratch.cleanup()
print(json.dumps(response))
`;
let activeBusinessRequests = 0;
async function askHermesBusiness({ tenant, system, history = [], message, env = process.env }) {
  const fail = code => Object.assign(new Error('Business text provider unavailable.'), { code });
  // Credentials belong to the service account, never root's owner runtime.
  if (tenant !== 'primary' || process.getuid?.() === 0 || env.HOME !== '/home/eleveden') throw fail('BUSINESS_SCOPE');
  if (typeof system !== 'string' || !system || system.length > 200000 || typeof message !== 'string' || !message.trim() || message.length > 16000 || !Array.isArray(history) || history.length > 40 || history.some(h => !h || !['user','assistant'].includes(h.role) || typeof h.content !== 'string' || h.content.length > 16000)) throw fail('BUSINESS_INPUT_LIMIT');
  const payload = JSON.stringify({ system, history: history.map(h => ({role:h.role,content:h.content})), message });
  if (Buffer.byteLength(payload) > 768 * 1024) throw fail('BUSINESS_INPUT_LIMIT');
  if (activeBusinessRequests >= 2) throw fail('BUSINESS_CAPACITY');
  const executable = resolveHermesBinary({ ...env, HERMES_CLI_PATH: env.HERMES_CLI_PATH || path.resolve(__dirname, '../../../eden-agent/.hermes/bin/hermes') });
  if (!executable) throw fail('RUNTIME_UNAVAILABLE');
  const runtimeRoot = path.resolve(__dirname, '../../../eden-agent');
  const childEnv = { HOME:env.HOME, USER:'eleveden', LOGNAME:'eleveden', PATH:'/usr/local/bin:/usr/bin:/bin', LANG:'C.UTF-8', HERMES_SAFE_MODE:'1', HERMES_IGNORE_RULES:'1', HERMES_DISABLE_LAZY_INSTALLS:'1', PYTHONDONTWRITEBYTECODE:'1' };
  if (env.HERMES_CODEX_BASE_URL) childEnv.HERMES_CODEX_BASE_URL = env.HERMES_CODEX_BASE_URL;
  const { execFile } = require('child_process');
  const execute = (file, args, options, body) => new Promise((resolve,reject) => {
    const child = execFile(file,args,{...options,shell:false,encoding:'utf8'},(error,stdout,stderr='') => {
      if (error) {
        const code = error.killed ? 'RUNTIME_TIMEOUT' : /quota|rate.limit|\b429\b/i.test(stderr) ? 'PROVIDER_QUOTA' : /AuthError|authentication|unauthorized|\b401\b/i.test(stderr) ? 'PROVIDER_AUTH' : 'RUNTIME_UNAVAILABLE';
        return reject(fail(code));
      }
      resolve(stdout);
    });
    if (body !== undefined) { child.stdin.on?.('error',()=>{}); child.stdin.end(body); }
  });
  activeBusinessRequests++;
  try {
    const command = JSON.parse(await execute(executable,['--print-runtime-command'],{env:childEnv,timeout:5000,maxBuffer:16384}));
    if (!Array.isArray(command) || typeof command[0] !== 'string' || !path.isAbsolute(command[0])) throw fail('RUNTIME_UNAVAILABLE');
    const output = await execute(command[0],['-I','-B','-c',BUSINESS_RUNNER,runtimeRoot],{env:childEnv,cwd:runtimeRoot,timeout:35000,maxBuffer:256*1024},payload);
    const result = JSON.parse(output);
    const expected = {skip_context_files:true,load_soul_identity:false,memory_none:true,skip_background_review:true,session_db_none:true,save_trajectories:false};
    if (result.completed !== true || result.tool_count !== 0 || !result.isolation || Object.entries(expected).some(([k,v])=>result.isolation[k]!==v) || typeof result.reply !== 'string' || !result.reply.trim() || result.reply.length > 12000) throw fail('BUSINESS_INVALID_RESPONSE');
    return { text:result.reply.trim(), provider:'hermes-native-business', model:'gpt-6.1-sol', backend_route:'hermes-native-business' };
  } catch (error) { throw fail(error.code || 'RUNTIME_UNAVAILABLE'); }
  finally { activeBusinessRequests--; }
}

module.exports = {
  askHermesBusiness,
  resolveHermesBinary,
  sendToHermes,
  checkHermesHealth,
  redactSecrets,
  getMetrics: () => ({ ...adapterMetrics })
};
