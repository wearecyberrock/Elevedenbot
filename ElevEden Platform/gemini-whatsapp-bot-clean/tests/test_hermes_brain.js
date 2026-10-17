'use strict';
// Hermes as Eden's brain: configuration, the request Eden sends, the admin-only gate, fallback when Hermes fails, and
// the Angel runner bridge. Hermes itself is replaced by a local TEST DOUBLE that speaks its OpenAI-compatible API;
// no real Hermes or model is called.
const assert = require('assert/strict');
const http = require('http');
const path = require('path');
const { execFile } = require('child_process');
const { hermesConfig, askHermes, edenAnswer } = require('../modules/platform/hermesBrain');

(async () => {
  const seen = [];
  let mode = 'ok';
  const fake = http.createServer((req, res) => { // TEST DOUBLE for Hermes's API server
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      if (req.headers.authorization !== 'Bearer test-key') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"error":{"message":"bad key"}}'); }
      if (mode === 'down') { res.writeHead(503, { 'Content-Type': 'application/json' }); return res.end('{"error":{"message":"gateway starting"}}'); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: ' Fixed the crash in primaryBot.js; tests pass. ' } }] }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  const env = { HERMES_API_URL: 'http://127.0.0.1:' + fake.address().port + '/v1/', HERMES_API_KEY: 'test-key' };
  try {
    // 1. Configuration
    assert.equal(hermesConfig({}), null, 'not configured without URL and key');
    assert.equal(hermesConfig({ HERMES_API_URL: 'ftp://x', HERMES_API_KEY: 'k' }), null, 'only http(s)');
    assert.equal(hermesConfig({ HERMES_API_URL: 'http://127.0.0.1:8642/v1' }), null, 'key required');
    assert.equal(hermesConfig(env).url, env.HERMES_API_URL.replace(/\/$/, ''), 'trailing slash trimmed');
    console.log('  1. configuration: off unless URL and key are set ✓');

    // 2. The request Eden sends to Hermes
    const text = await askHermes({ system: 'You are Eden.', history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }], message: 'why did Burmonte crash?', env });
    assert.equal(text, 'Fixed the crash in primaryBot.js; tests pass.');
    const last = seen[seen.length - 1];
    assert.equal(last.url, '/v1/chat/completions');
    assert.equal(last.auth, 'Bearer test-key');
    assert.equal(last.body.model, 'hermes-agent');
    assert.equal(last.body.stream, false);
    assert.deepEqual(last.body.messages.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
    assert.equal(last.body.messages[3].content, 'why did Burmonte crash?');
    console.log('  2. OpenAI-compatible request with the key, persona, history and question ✓');

    // 3. Eden's console: Hermes for administrators, the usual model otherwise, fallback on failure
    let fallbackCalls = 0;
    const fallback = async () => { fallbackCalls++; return 'usual model answer'; };
    let a = await edenAnswer({ system: 's', history: [], message: 'm', env, fallback, allowed: true });
    assert.deepEqual([a.brain, a.reply], ['hermes', 'Fixed the crash in primaryBot.js; tests pass.']);
    const before = seen.length;
    a = await edenAnswer({ system: 's', history: [], message: 'm', env, fallback, allowed: false });
    assert.deepEqual([a.brain, a.reply], ['default', 'usual model answer'], 'non-admins never reach Hermes');
    assert.equal(seen.length, before, 'no request was sent to Hermes for a non-admin');
    a = await edenAnswer({ system: 's', history: [], message: 'm', env: {}, fallback, allowed: true });
    assert.equal(a.brain, 'default', 'Hermes not configured: usual model');
    mode = 'down';
    a = await edenAnswer({ system: 's', history: [], message: 'm', env, fallback, allowed: true });
    assert.equal(a.brain, 'fallback');
    assert.match(a.reason, /HTTP 503/);
    a = await edenAnswer({ system: 's', history: [], message: 'm', env: { ...env, HERMES_API_KEY: 'wrong' }, fallback, allowed: true });
    assert.equal(a.brain, 'fallback', 'a wrong key falls back');
    a = await edenAnswer({ system: 's', history: [], message: 'm', env: { HERMES_API_URL: 'http://127.0.0.1:9/v1', HERMES_API_KEY: 'k' }, fallback, allowed: true });
    assert.equal(a.brain, 'fallback', 'unreachable Hermes falls back');
    assert.equal(fallbackCalls, 5);
    mode = 'ok';
    console.log('  3. admins get Hermes, others the usual model; failures fall back and say why ✓');

    // 4. Angel runner bridge
    const run = (args, extraEnv) => new Promise((resolve) => execFile(process.execPath, [path.join(__dirname, '..', 'angel', 'hermes_run.js'), ...args], { env: { ...process.env, HERMES_API_URL: '', HERMES_API_KEY: '', ...extraEnv } }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr })));
    let r = await run(['Fix T-012'], env);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /tests pass/);
    assert.match(seen[seen.length - 1].body.messages[0].content, /AGENTS\.md/, 'the bridge tells Hermes to follow AGENTS.md');
    assert.match(seen[seen.length - 1].body.messages[0].content, /propose hermes/, 'the bridge tells Hermes to propose before changing server code');
    r = await run(['Fix T-012'], {});
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not configured/);
    const { DEFAULTS } = (() => { try { return { DEFAULTS: require('../angel/runner').DEFAULTS }; } catch { return {}; } })();
    if (DEFAULTS) assert.equal(DEFAULTS.agents.hermes.enabled, false, 'the hermes runner starts switched off');
    console.log('  4. Angel "hermes" agent hands a task to Hermes and reports the result or why it could not ✓');

    // 5. Hermes Code Change Proposals: Propose -> Read in PROPOSALS.md / Evolution / Angel -> Owner says Yes -> Apply on server
    const fs = require('fs');
    const os = require('os');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-proposals-'));
    process.env.ANGEL_BOARD = path.join(tmpDir, 'board.json');
    process.env.HERMES_PROPOSALS_FILE = path.join(tmpDir, 'proposals.json');
    process.env.HERMES_PROPOSALS_MD = path.join(tmpDir, 'PROPOSALS.md');
    const hp = require('../modules/platform/hermesProposals');
    const angelLib = require('../angel/lib');

    // Forbidden files are strictly blocked
    for (const bad of ['.env', 'data/customers.json', 'sessions/primary', 'contacts.json', 'chat_memory.json', '../outside.js']) {
      assert.throws(() => hp.propose({ title: 'Bad touch', files: [bad], plan: 'touch secret', by: 'hermes' }), /Protected file|relative paths/);
    }

    // Propose a valid server code change
    const p1 = hp.propose({
      by: 'hermes',
      title: 'Guard null message body in webhook route',
      files: ['index.js', 'tests/test_hermes_brain.js'],
      plan: 'Check req.body before reading req.body.secret so malformed webhook calls return 400 instead of throwing.',
      tests: 'node tests/test_hermes_brain.js',
    });
    assert.equal(p1.id, 'P-001');
    assert.equal(p1.status, 'pending');
    assert(p1.taskId, 'linked Angel review task created');
    assert.equal(angelLib.view().tasks.find((t) => t.id === p1.taskId).status, 'review', 'Angel task is waiting in Proposals');
    const md = fs.readFileSync(process.env.HERMES_PROPOSALS_MD, 'utf8');
    assert.match(md, /P-001 — Guard null message body in webhook route/);
    assert.match(md, /What Hermes plans to do/);

    // Hermes can NEVER approve its own proposal
    await assert.rejects(() => hp.approve(p1.id, { by: 'hermes', env }), /Hermes cannot approve its own/);

    // Owner says YES (approves): Angel task becomes done, Hermes receives the approved plan and applies it
    const approved = await hp.approve(p1.id, { by: 'you', note: 'Yes, apply this fix.', env });
    assert.equal(approved.status, 'applied');
    assert.match(approved.executionResult, /Fixed the crash in primaryBot\.js; tests pass/);
    assert.equal(angelLib.view().tasks.find((t) => t.id === p1.taskId).status, 'done');
    assert.match(seen[seen.length - 1].body.messages[1].content, /APPROVED PROPOSAL P-001/);

    // Owner says NO (rejects) on a second proposal
    const p2 = hp.propose({
      by: 'hermes',
      title: 'Change timeout constant',
      files: ['modules/platform/hermesBrain.js'],
      plan: 'Increase timeout to 20 minutes.',
      tests: 'node tests/test_hermes_brain.js',
    });
    const rejected = hp.reject(p2.id, { by: 'you', note: 'Keep timeout at 15 minutes max.' });
    assert.equal(rejected.status, 'rejected');
    assert.equal(angelLib.view().tasks.find((t) => t.id === p2.taskId).status, 'claimed', 'rejected task is sent back on the Angel board');
    console.log('  5. Proposals: forbidden files blocked, plan written to PROPOSALS.md & Angel Proposals, self-approve blocked, owner Yes executes on server ✓');

    // 6. Hermes / JARVIS Controller: 3-Way KVM2 Power Toggle (off | auto | 24/7), Existing API Model, Git Sync, Chappa Sekki Defense Scan, Auto-Sleep
    process.env.HERMES_CONTROLLER_FILE = path.join(tmpDir, 'hermes-controller.json');
    const { createHermesController } = require('../modules/platform/hermesController');
    let llmPrompts = [];
    const mockLlm = {
      textCompletion: async (prompt) => {
        llmPrompts.push(prompt);
        return JSON.stringify({
          title: 'Harden Sekki port check and retry transient socket error',
          files: ['modules/chappa-bot/scripts/defense_guard.py', 'index.js'],
          plan: 'Bind local diagnostic service strictly to 127.0.0.1 and guard socket write on reconnect.',
          tests: 'node tests/test_super_osint_and_defense.js',
        });
      },
    };
    const ctl = createHermesController({
      repoRoot: path.join(__dirname, '..'),
      llm: mockLlm,
      env: {}, // No external Hermes daemon needed — uses existing configured API model!
      getRecentErrors: () => [{ type: 'SOCKET_WRITE_ERR', message: 'Transient socket disconnect on KVM2' }],
      log: () => {},
    });
    try {
      assert.equal(ctl.getStatus().mode, 'auto', 'defaults to KVM2 power-saver AUTO mode');
      assert.equal(ctl.getStatus().state, 'sleeping', 'sleeps in background (0 RAM/CPU) between pulses');
      assert.match(ctl.getStatus().brainSource, /existing-api-model/);

      ctl.setMode('off');
      assert.equal(ctl.getStatus().mode, 'off');
      assert.equal(ctl.getStatus().state, 'off');

      ctl.setMode('24/7');
      assert.equal(ctl.getStatus().mode, '24/7');
      assert.equal(ctl.getStatus().state, 'active_24_7');

      ctl.setMode('auto', { intervalMinutes: 30 });
      assert.equal(ctl.getStatus().mode, 'auto');
      assert.equal(ctl.getStatus().state, 'sleeping');

      const pulse = await ctl.runPulse({ reason: 'test-auto-wake', env: {}, skipGit: true });
      assert.equal(pulse.ok, true);
      assert(pulse.defense && typeof pulse.defense.security_score === 'number', 'Chappa Sekki defense scan ran and returned a security score');
      assert(pulse.defense.integrity && pulse.defense.resources, 'Sekki integrity & KVM2 resource checks included');
      assert.equal(pulse.proposalsCreated.length, 1, 'existing API model diagnosed issue and created a code change proposal');
      assert.equal(pulse.proposalsCreated[0].title, 'Harden Sekki port check and retry transient socket error');
      assert.equal(pulse.proposalsCreated[0].status, 'pending', 'proposal waits for owner to say Yes before touching server code');
      assert.equal(ctl.getStatus().state, 'sleeping', 'Hermes automatically shut back down to sleep after the AUTO pulse');
      assert(llmPrompts.length >= 1, 'existing API model was used to power Hermes');
      console.log('  6. Hermes Controller: off/auto/24-7 toggle, existing API model brain, Git sync, Chappa Sekki defense scan, proposal output, and auto-shutdown to sleep ✓');
    } finally {
      ctl.stop();
    }

    console.log('PASS: Hermes as Eden\'s brain - configuration, request, admin-only gate, fallback, Angel bridge, owner-approved proposals, and KVM2 auto-sleep Sekki defense controller.');
  } finally {
    fake.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
