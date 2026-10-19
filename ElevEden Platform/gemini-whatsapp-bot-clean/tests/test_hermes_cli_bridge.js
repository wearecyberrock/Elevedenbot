'use strict';
// Real subprocess transport tests; the executable fixture never calls a model.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const { askHermes } = require('../modules/platform/hermesBrain');

(async () => {
  const work = path.resolve(__dirname, '../work');
  fs.mkdirSync(work, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(work, 'hermes-cli-'));
  try {
    const cli = path.join(tmp, 'hermes');
    const shebang = '#!' + process.execPath + '\n';
    fs.writeFileSync(cli, shebang + 'const a=process.argv.slice(2); if(a[0]!=="chat" || !a.includes("--oneshot") || !a.includes("-Q")) process.exit(3); console.log(JSON.stringify({args:a, home:process.env.HOME}));\n', { mode: 0o700 });
    const message = 'literal $(touch ' + path.join(tmp, 'injected') + ') `id` $HOME "quotes"\nsecond line';
    const env = { ...process.env, HERMES_API_URL: 'http://127.0.0.1:9/v1', HERMES_API_KEY: 'fixture-local-api-key', HERMES_CLI_PATH: cli, HOME: tmp };
    const backupCalls = [];
    const trustedFallbackContext = { source: 'owner-whatsapp', authorizedOwner: true, isGroup: false };
    const fallbackImpl = async input => { backupCalls.push(input); return { reply: '[Eden · Antigravity backup] Plan only', backend_route: 'antigravity' }; };
    const quotaFetch = async () => ({ ok: false, status: 429, json: async () => ({ error: { executionStarted: false } }) });
    const backup = await askHermes({ message: 'plan', system: 'persona', history: [{ role: 'user', content: 'earlier' }], env, fetchImpl: quotaFetch, trustedFallbackContext, fallbackImpl });
    assert.equal(backup, '[Eden · Antigravity backup] Plan only');
    assert.equal(backupCalls.length, 1);
    assert.equal(backupCalls[0].reason.code, 'PROVIDER_QUOTA');
    assert.equal(backupCalls[0].reason.executionStarted, false);
    assert.deepEqual(backupCalls[0].history, [{ role: 'user', content: 'earlier' }]);
    assert.deepEqual(backupCalls[0].context, trustedFallbackContext);
    console.log('PASS: verified owner quota rejection routes directly to labelled backup with history.');
    const primary = text => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: text } }] }) });
    const streamFetch = (prefix='', usage={prompt_tokens:0,completion_tokens:0,total_tokens:0}, done=true, normal=false) => async (url, options) => {
      const chunk = normal ? {choices:[{delta:{content:'PRIMARY_STREAM_OK'},finish_reason:null}]} : {choices:[{delta:{},finish_reason:'error'}],error:{message:'Billing or credits exhausted: insufficient_quota'},usage};
      return new Response(prefix+'data: '+JSON.stringify(chunk)+'\n\n'+(normal?'data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}],usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3}})+'\n\n':'')+(done?'data: [DONE]\n\n':''),{headers:{'Content-Type':'text/event-stream','X-Hermes-Session-Id':'fixture-native-session'}});
    };
    const nativeEnv={...env,HERMES_API_URL:'http://127.0.0.1:8642/v1'};
    assert.equal(await askHermes({message:'native first-step quota',env:nativeEnv,streamEvidenceImpl:()=>true,fetchImpl:streamFetch(),trustedFallbackContext,fallbackImpl}),backup);
    assert.equal(await askHermes({message:'native primary',env:nativeEnv,streamEvidenceImpl:()=>true,fetchImpl:streamFetch('',undefined,true,true),trustedFallbackContext,fallbackImpl}),'PRIMARY_STREAM_OK');
    for(const fetchImpl of [streamFetch('event: hermes.tool.progress\ndata: {"tool":"terminal","status":"running"}\n\n'),streamFetch('',{prompt_tokens:4,completion_tokens:1,total_tokens:5}),streamFetch('',undefined,false),streamFetch('data: '+JSON.stringify({choices:[{delta:{content:'Earlier assistant output'}}]})+'\n\n'),streamFetch('data: '+JSON.stringify({choices:[{delta:{},finish_reason:'error'}],usage:{prompt_tokens:0,completion_tokens:0,total_tokens:0}})+'\n\n')]) {
      await assert.rejects(askHermes({message:'uncertain native run',env:nativeEnv,streamEvidenceImpl:()=>true,fetchImpl,trustedFallbackContext,fallbackImpl}));
    }
    await assert.rejects(askHermes({message:'missing deployment evidence',env:nativeEnv,streamEvidenceImpl:()=>false,fetchImpl:streamFetch(),trustedFallbackContext,fallbackImpl}));
    const slowPrimary = await askHermes({message:'slow primary',env:{...nativeEnv,HERMES_TIMEOUT_MS:'60000'},trustedFallbackContext,fallbackImpl,fetchImpl:async (url,options)=>{
      await new Promise((resolve,reject)=>{const t=setTimeout(resolve,11000);options.signal.addEventListener('abort',()=>{clearTimeout(t);reject(Object.assign(new Error('primary budget elapsed'),{name:'AbortError'}))},{once:true})});
      return primary('SLOW_PRIMARY_OK')();
    }});
    assert.equal(slowPrimary,'SLOW_PRIMARY_OK');
    console.log('PASS: an 11-second primary stays on Hermes within the explicit route budget.');
    console.log('PASS: native gateway stream certifies zero-token first-step quota; prior tools/tokens/incomplete streams prohibit replay.');
    for (const status of [402, 429, 503]) {
      await assert.rejects(askHermes({ message: 'no admission evidence', env, fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }), trustedFallbackContext, fallbackImpl }));
    }
    for (const data of [{ executionStarted: true, error: { executionStarted: false } }, { error: { executionStarted: false }, toolSteps: [{ tool: 'terminal' }] }, { error: { executionStarted: false }, choices: [{ message: { tool_calls: [{ id: 'already-executed' }] } }] }]) {
      await assert.rejects(askHermes({ message: 'tool evidence forbids replay', env, fetchImpl: async () => ({ ok: false, status: 429, json: async () => data }), trustedFallbackContext, fallbackImpl }));
    }
    const initialCalls = backupCalls.length;
    for (const error of [new Error('unknown transport status'), Object.assign(new Error('aborted'), { name: 'AbortError' }), Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })]) {
      await assert.rejects(askHermes({ message: 'no replay', env, fetchImpl: async () => { throw error; }, trustedFallbackContext, fallbackImpl }));
      assert.equal(backupCalls.length, initialCalls);
    }
    let abortFetches = 0;
    const cancelled = new AbortController();
    cancelled.abort();
    await assert.rejects(askHermes({ message: 'cancelled', env, signal: cancelled.signal, trustedFallbackContext, fallbackImpl, fetchImpl: async () => { abortFetches++; return quotaFetch(); } }));
    assert.equal(abortFetches, 0);
    await assert.rejects(askHermes({ message: 'abort wins connection race', env, trustedFallbackContext, fallbackImpl, fetchImpl: async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError', cause: { code: 'ECONNREFUSED' } }); } }));
    for (const context of [undefined, { source: 'dashboard', authorizedAdmin: false, isGroup: false }, { ...trustedFallbackContext, isGroup: true }, { source: 'public', authorizedOwner: true, isGroup: false }]) {
      await assert.rejects(askHermes({ message: 'denied', env, fetchImpl: quotaFetch, trustedFallbackContext: context, fallbackImpl }));
      assert.equal(backupCalls.length, initialCalls, 'unauthorized contexts never invoke even injected fallback');
    }
    assert.equal(await askHermes({ message: 'primary', env, fetchImpl: primary('A normal answer about insufficient_quota and billing'), trustedFallbackContext, fallbackImpl }), 'A normal answer about insufficient_quota and billing');
    assert.equal(backupCalls.length, initialCalls);
    for (const status of [401, 402, 403]) {
      assert.equal(await askHermes({ message: 'auth', env, fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: { executionStarted: false } }) }), trustedFallbackContext, fallbackImpl }), backup);
    }
    await assert.rejects(askHermes({ message: 'billing without admission evidence', env, fetchImpl: primary('Error: insufficient_quota'), trustedFallbackContext, fallbackImpl }));
    assert.equal(await askHermes({ message: 'billing', env, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ executionStarted: false, choices: [{ message: { content: 'Error: insufficient_quota' } }] }) }), trustedFallbackContext, fallbackImpl }), backup);
    await assert.rejects(askHermes({ message: 'unknown server error', env, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }), trustedFallbackContext, fallbackImpl }));
    const missingEnv = { ...env, HERMES_API_URL: '', HERMES_CLI_PATH: path.join(tmp, 'missing-cli') };
    assert.equal(await askHermes({ message: 'missing runtime', env: missingEnv, trustedFallbackContext, fallbackImpl }), backup);
    console.log('PASS: safe failures only; unknown/abort/timeout/group/public requests never replay, normal primary preserved.');
    const { sendToHermes } = require('../modules/platform/hermesAdapter');
    const staffCLI = JSON.parse((await sendToHermes({ message: 'staff guidance', permissions: { role: 'staff' }, env, fetchImpl: async () => { throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }); } })).reply);
    assert(staffCLI.args.includes('-t') && staffCLI.args.includes('none'), 'shared adapter CLI must retain disabled toolsets');
    const fixtureSource = fs.readFileSync(cli, 'utf8');
    fs.writeFileSync(cli, shebang + 'process.stderr.write("quota exhausted; earlier tool ran"); process.exit(7);\n', { mode: 0o700 });
    const callsBeforeCLI = backupCalls.length;
    await assert.rejects(askHermes({ message: 'no CLI replay', env: { ...env, HERMES_API_URL: '' }, trustedFallbackContext, fallbackImpl }));
    assert.equal(backupCalls.length, callsBeforeCLI, 'final quota stderr cannot certify no prior tool execution');
    fs.writeFileSync(cli, fixtureSource, { mode: 0o700 });
    console.log('PASS: CLI transport retains permission limits and never replays unknown execution failures.');
    const reply = await askHermes({ system: 'You are Eden.', history: [{ role: 'assistant', content: 'Earlier reply.' }], message, env, fetchImpl: async () => { throw Object.assign(new Error('test API offline'), { code: 'ECONNREFUSED' }); } });
    const result = JSON.parse(reply);
    const prompt = result.args[result.args.indexOf('-q') + 1];
    const context = JSON.parse(prompt);
    assert.equal(context.system, 'You are Eden.');
    assert.deepEqual(context.history, [{ role: 'assistant', content: 'Earlier reply.' }]);
    assert.equal(context.message, message);
    assert.equal(result.home, tmp, 'caller environment reaches the subprocess');
    assert.equal(fs.existsSync(path.join(tmp, 'injected')), false, 'message must never be interpreted by a shell');
    console.log('PASS: API outage reaches real CLI subprocess, context/environment retained, message treated literally.');
    fs.writeFileSync(cli, shebang + 'console.log(process.env.HERMES_EPHEMERAL_SYSTEM_PROMPT || "missing persona"); console.log("\\nsession_id: test-session");\n', { mode: 0o700 });
    const personaReply = await askHermes({ system: 'You are Eden.', message: 'who are you', env, fetchImpl: async () => { throw Object.assign(new Error('test API offline'), { code: 'ECONNREFUSED' }); } });
    assert.equal(personaReply, 'You are Eden.', 'persona reaches real CLI system context; session metadata is not sent to WhatsApp');
    fs.writeFileSync(cli, shebang + 'process.stderr.write("runtime unavailable"); process.exit(7);\n', { mode: 0o700 });
    await assert.rejects(askHermes({ message: 'hello', env, fetchImpl: async () => { throw Object.assign(new Error('test API offline'), { code: 'ECONNREFUSED' }); } }), /API.*test API offline.*CLI.*7/s);
    console.log('PASS: transport error identifies both API and CLI failures.');
    // Exercise the actual bridge at its subprocess boundary, without consuming model quota.
    const vm = require('node:vm');
    const source = fs.readFileSync(path.join(__dirname, '../modules/platform/hermesBrain.js'), 'utf8');
    const injected = { exports: {} };
    let runtimeFailure = 'quota';
    const childProcess = { execFile(file, args, options, callback) {
      if (args[0] === 'chat') {
        assert(options.timeout <= 40000, 'CLI leaves room inside combined route deadline');
        assert.equal(options.killSignal, 'SIGKILL', 'timed-out subprocess must not outlive the route deadline');
        return callback(Object.assign(new Error('quota then timeout'), { code: 'ETIMEDOUT', killed: true }), '', 'quota exhausted');
      }
      if (args[0] === '--print-runtime-command') {
        assert(options.timeout <= 5000, 'discovery must leave time before the proxy deadline');
        return callback(null, JSON.stringify(['/usr/bin/python3']));
      }
      assert(options.timeout <= 40000, 'runtime must finish before the proxy timeout');
      callback(Object.assign(new Error('failed'), { code: 1, killed: runtimeFailure === 'timeout' }), '', runtimeFailure === 'quota' ? 'AuthError: Codex provider quota exhausted (429); retry after 4731s. SECRET_NEVER_EXPOSE' : 'SECRET_NEVER_EXPOSE');
    } };
    const localRequire = createRequire(path.resolve(__dirname, '../modules/platform/hermesBrain.js'));
    vm.runInNewContext(source, { module: injected, exports: injected.exports, __dirname: path.join(__dirname, '../modules/platform'), process, require: name => name === 'child_process' ? childProcess : localRequire(name), URL, console, setTimeout, clearTimeout, AbortController });
    const beforeTimeout = backupCalls.length;
    await assert.rejects(injected.exports.askHermes({ message: 'timeout does not replay', env: { HERMES_CLI_PATH: cli }, trustedFallbackContext, fallbackImpl }), /CLI failed.*timed out/);
    assert.equal(backupCalls.length, beforeTimeout);
    await assert.rejects(injected.exports.askHermesConversation({ message: 'hello', env: { HERMES_CLI_PATH: cli } }), error => {
      assert.equal(error.code, 'PROVIDER_QUOTA');
      assert.match(error.message, /quota.*try again/i);
      assert(!error.message.includes('SECRET_NEVER_EXPOSE'));
      return true;
    });
    runtimeFailure = 'timeout';
    await assert.rejects(injected.exports.askHermesConversation({ message: 'hello', env: { HERMES_CLI_PATH: cli } }), error => error.code === 'RUNTIME_TIMEOUT' && !error.message.includes('SECRET'));
    console.log('PASS: provider quota and bounded runtime timeout are reported accurately without exposing runtime stderr.');
    const brain = require('../modules/platform/hermesBrain');
    const { getEdenWhatsAppBridge } = require('../modules/platform/edenWhatsAppBridge');
    const bridge = getEdenWhatsAppBridge({ guiLog: () => {} });
    const sent = [];
    bridge.client = { info: { wid: { user: '10000000000' } }, sendMessage: async (to, text) => { sent.push(text); return {}; } };
    const original = brain.askHermes;
    const originalConfig = brain.hermesConfig;
    try {
      brain.hermesConfig = () => null; // Missing HTTP settings must not block a working CLI.
      brain.askHermes = async input => {
        assert.equal(input.history.length, 0, 'current message must not be duplicated in history');
        assert.deepEqual(input.trustedFallbackContext, { source: 'owner-whatsapp', authorizedOwner: true, isGroup: false });
        return '[Eden · Antigravity backup] Plan only';
      };
      await bridge.handleIncomingMessage({ id: { id: 'probe-ok' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body: 'Hey Eden check connection' });
      assert.equal(sent.pop(), '[Eden · Antigravity backup] Plan only');
      let unwantedOwnerCalls = 0;
      brain.askHermes = async () => { unwantedOwnerCalls++; return 'must not run'; };
      await bridge.handleIncomingMessage({ id: { id: 'backup-loop' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body: '[Eden · Antigravity backup] Plan only' });
      await bridge.handleOwnerMessage({ id: { id: 'direct-group' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@g.us', body: 'Hey Eden group task' });
      assert.equal(unwantedOwnerCalls, 0, 'labelled backup messages cannot self-loop; groups never authorize owner fallback');
      brain.askHermes = async () => { throw new Error('test transports unavailable'); };
      await bridge.handleIncomingMessage({ id: { id: 'probe-fail' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body: 'check again' });
      assert.match(sent.pop(), /Hermes is unavailable; no other AI was substituted/);
      console.log('PASS: WhatsApp routes to real Hermes without duplicate input or another AI fallback.');
    } finally {
      brain.askHermes = original;
      brain.hermesConfig = originalConfig;
    }
    // Replay the reported sequence through the actual bridge and CLI subprocess,
    // without any HTTP settings or model/provider access.
    const saved = Object.fromEntries(['HERMES_CLI_PATH', 'HERMES_API_URL'].map(key => [key, process.env[key]]));
    const callLog = path.join(tmp, 'cli-calls');
    fs.writeFileSync(cli, shebang + 'const fs=require("fs");fs.appendFileSync(' + JSON.stringify(callLog) + ',"call\\n");console.log("Fixture Hermes reply");\n', { mode: 0o700 });
    try {
      process.env.HERMES_CLI_PATH = cli;
      process.env.HERMES_API_URL = ' ';
      const message = (id, body) => ({ id: { id }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body });
      await bridge.handleIncomingMessage(message('reported-updated', 'Hey eden I just updated you'));
      assert.equal(sent.pop(), '[Eden] Fixture Hermes reply');
      await bridge.handleIncomingMessage(message('reported-wake', 'Hey eden'));
      assert.match(sent.pop(), /Active listening engaged/);
      await bridge.handleIncomingMessage(message('reported-question', 'Is hermes up'));
      assert.equal(sent.pop(), '[Eden] Fixture Hermes reply');
      assert.equal(fs.readFileSync(callLog, 'utf8').trim().split('\n').length, 2, 'wake acknowledgment itself must not be mistaken for a model call');
      console.log('PASS: reported wake/update/question sequence reaches a real CLI subprocess with HTTP unconfigured.');
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
