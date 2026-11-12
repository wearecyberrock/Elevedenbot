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
    const run = (args, extraEnv) => new Promise((resolve) => execFile(process.execPath, [path.join(require('../modules/platform/angelHome').angelHome(), 'hermes_run.js'), ...args], { env: { ...process.env, HERMES_API_URL: '', HERMES_API_KEY: '', ...extraEnv } }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr })));
    let r = await run(['Fix T-012'], env);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /tests pass/);
    assert.match(seen[seen.length - 1].body.messages[0].content, /AGENTS\.md/, 'the bridge tells Hermes to follow AGENTS.md');
    assert.match(seen[seen.length - 1].body.messages[0].content, /propose hermes/, 'the bridge tells Hermes to propose before changing server code');
    r = await run(['Fix T-012'], {});
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not configured/);
    const { DEFAULTS } = (() => { try { return { DEFAULTS: require('../../../components/angel/runner').DEFAULTS }; } catch { return {}; } })();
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
    const angelLib = require('../../../components/angel/lib');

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
          files: ['scripts/defense_guard.py', 'index.js'],
          plan: 'Bind local diagnostic service strictly to 127.0.0.1 and guard socket write on reconnect.',
          tests: 'node tests/test_hermes_brain.js',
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
      assert.equal(ctl.getStatus().state, 'sleeping', 'scheduler waits between pulses');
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
      assert.equal(ctl.getStatus().state, 'sleeping', 'scheduler returns to idle after the AUTO pulse');
      assert(llmPrompts.length >= 1, 'existing API model was used to power Hermes');
      console.log('  6. Hermes Controller: off/auto/24-7 toggle, existing API model brain, Git sync, Chappa Sekki defense scan, proposal output, and idle scan scheduler ✓');
    } finally {
      ctl.stop();
    }

    // 7. Eden Agent WhatsApp Wake-Word Router ("Hey Eden", "Yow Eden", voice notes, [Eden] tagging, Mr. Russell addressing, shared chat filter)
    process.env.EDEN_WAKE_ROUTER_FILE = path.join(tmpDir, 'eden-wake-router.json');
    const {
      createEdenWakeRouter,
      matchWakeTrigger,
      isEdenTaggedMessage,
      formatEdenOutbound,
      parseDirectTextCommand,
    } = require('../modules/platform/edenWakeRouter');

    // Trigger matching: "Hey Eden", "Yow Eden", and voice notes
    const mHey = matchWakeTrigger('Hey Eden what is our server status?');
    assert.equal(mHey.matched, true);
    assert.equal(mHey.body, 'what is our server status?');

    const mYow = matchWakeTrigger('Yow Eden, tell the client Mr. Russell will join shortly');
    assert.equal(mYow.matched, true);
    assert.equal(mYow.body, 'tell the client Mr. Russell will join shortly');

    const mVoice = matchWakeTrigger('[Voice Note]: Hey, Eden, check the deployment');
    assert.equal(mVoice.matched, true);
    assert.equal(mVoice.body, 'check the deployment');

    // Normal personal chat without wake word is NOT matched
    const mNormal = matchWakeTrigger('Hey bro are we still meeting at 6pm?');
    assert.equal(mNormal.matched, false);

    // Self-loop guard: messages starting with [Eden] are never matched as triggers
    assert.equal(isEdenTaggedMessage('[Eden] Hello, Mr. Russell asked me to reach out.'), true);
    const mSelf = matchWakeTrigger('[Eden] Hey Eden this is an automated reply');
    assert.equal(mSelf.matched, false);
    assert.equal(mSelf.isEdenTagged, true);

    // Outbound formatting always prefixes [Eden] once
    assert.equal(formatEdenOutbound('Good afternoon, Mr. Russell is reviewing this now.'), '[Eden] Good afternoon, Mr. Russell is reviewing this now.');
    assert.equal(formatEdenOutbound('[Eden] Already tagged message.'), '[Eden] Already tagged message.');

    // Direct text command parsing ("Hey Eden text +18765559999: ...")
    const mCmd = matchWakeTrigger('Hey Eden text +18765559999: tell him Mr. Russell will call at 5 PM');
    assert.equal(mCmd.matched, true);
    assert(mCmd.directCommand, 'direct text command parsed from wake body');
    assert.equal(mCmd.directCommand.phone, '18765559999');
    assert.equal(mCmd.directCommand.chatId, '18765559999@c.us');
    assert.equal(parseDirectTextCommand('normal question without phone'), null);

    const wakeRouter = createEdenWakeRouter({
      repoRoot: path.join(__dirname, '..'),
      llm: {
        textCompletion: async (prompt) => {
          assert.match(prompt, /Mr\. Russell/, 'System prompt instructs Eden Agent to represent/address Mr. Russell');
          return 'Yes Mr. Russell, all systems are green.';
        },
      },
      env: {},
      log: () => {},
    });

    // Shared personal chat filter config persistence
    wakeRouter.updateConfig({ wakeWordOnly: true });
    assert.equal(wakeRouter.getConfig().wakeWordOnly, true);
    assert.equal(wakeRouter.getConfig().ownerTitle, 'Mr. Russell');
    assert.equal(wakeRouter.getConfig().tagPrefix, '[Eden]');

    const replyRes = await wakeRouter.generateWakeReply({
      body: mHey.body,
      trigger: mHey.trigger,
      fromMe: true,
      isOwner: true,
      contactName: 'Mr. Russell',
      chatId: '18765550000@c.us',
    });
    assert.match(replyRes.reply, /^\[Eden\] Yes Mr\. Russell/, 'outbound reply is prefixed with [Eden] and addresses Mr. Russell');

    // Outbound message composition for third-party contact on behalf of Mr. Russell
    const outbound = await wakeRouter.composeOutboundForContact({
      recipientPhone: mCmd.directCommand.phone,
      instruction: mCmd.directCommand.content,
      senderIsOwner: true,
    });
    assert.equal(outbound.chatId, '18765559999@c.us');
    assert.match(outbound.formattedText, /^\[Eden\] /, 'outbound text to contact is tagged with [Eden]');
    console.log('  7. Eden Wake-Word Router: "Hey Eden" / "Yow Eden" / voice notes, shared chat filter, [Eden] tag, Mr. Russell addressing & direct contact texting ✓');

    // 8. Live-Server & Multi-Agent Concurrency Hardening Guard (Antigravity + ChatGPT/Codex simultaneous work protection)
    const {
      atomicWriteJson,
      safeReadJson,
      verifyRepoSyntaxAndConflicts,
      checkAngelFileCollisions,
    } = require('../modules/platform/liveHardeningGuard');

    const stateTestFile = path.join(tmpDir, 'concurrent-state.json');
    atomicWriteJson(stateTestFile, { step: 1, ok: true });
    atomicWriteJson(stateTestFile, { step: 2, ok: true }); // creates .bak of step 1
    assert.equal(safeReadJson(stateTestFile).step, 2);
    // Simulate a torn/corrupted write from a simultaneous process — safeReadJson automatically recovers from .bak!
    fs.writeFileSync(stateTestFile, '{corrupted_half_written_json', 'utf8');
    assert.equal(safeReadJson(stateTestFile).step, 1, 'automatically recovers from .bak when main JSON is mid-write or corrupted');

    // Syntax & Git conflict marker gate
    const goodJs = path.join(tmpDir, 'good.js');
    const conflictJs = path.join(tmpDir, 'conflict.js');
    const badSyntaxJs = path.join(tmpDir, 'bad.js');
    fs.writeFileSync(goodJs, 'const x = 1 + 2;\nmodule.exports = x;\n', 'utf8');
    fs.writeFileSync(conflictJs, '<<<<<<< HEAD\nconst a = 1;\n=======\nconst a = 2;\n>>>>>>> branch\n', 'utf8');
    fs.writeFileSync(badSyntaxJs, 'function broken( { return 1; }\n', 'utf8');

    assert.equal(verifyRepoSyntaxAndConflicts(tmpDir, ['good.js']).ok, true);
    const conflictCheck = verifyRepoSyntaxAndConflicts(tmpDir, ['conflict.js']);
    assert.equal(conflictCheck.ok, false);
    assert.equal(conflictCheck.issues[0].type, 'conflict_marker');
    const syntaxCheck = verifyRepoSyntaxAndConflicts(tmpDir, ['bad.js']);
    assert.equal(syntaxCheck.ok, false);
    assert.equal(syntaxCheck.issues[0].type, 'syntax_error');

    // Cross-agent file collision detection via Angel board
    const tCodex = angelLib.apply('add', { title: 'Codex live edit', files: ['modules/quantgent/quantEngine.js'], for: 'codex' }, 'you');
    angelLib.apply('claim', { task: tCodex.id, text: 'Editing quantEngine.js' }, 'codex');
    const col = checkAngelFileCollisions(tmpDir, ['modules/quantgent/quantEngine.js', 'index.js'], 'antigravity');
    assert.equal(col.hasCollision, true);
    assert.equal(col.collisions[0].owner, 'codex');
    assert.deepEqual(col.collisions[0].overlappingFiles, ['modules/quantgent/quantEngine.js']);
    console.log('  8. Multi-Agent Live Hardening Guard: atomic JSON + .bak shadow recovery, Git conflict & AST syntax gate, and Angel cross-agent collision detection ✓');

    angelLib.apply('release', { task: p2.taskId, text: 'Done testing proposal' }, 'hermes');
    angelLib.apply('release', { task: tCodex.id, text: 'Done testing collision' }, 'codex');

    // 9. Hermes Multi-Agent Cross-Audit & Hardening Handshake Engine (Antigravity <-> Codex <-> Hermes)
    process.env.HERMES_COAUDIT_FILE = path.join(tmpDir, 'hermes-coaudit.json');
    const hermesCoAudit = require('../modules/platform/hermesCoAudit');
    const crossRep = await hermesCoAudit.runCrossAudit({
      repoRoot: path.join(__dirname, '..'),
      skipFetch: true,
      writeDoc: false,
      antigravityRef: 'HEAD',
      codexRef: 'HEAD',
    });
    assert.equal(crossRep.ok, true, 'Cross-audit on clean HEAD passes');
    assert.equal(crossRep.antigravityAudit.verdict, 'PASS');
    assert.equal(crossRep.codexAudit.verdict, 'PASS');
    assert.equal(crossRep.overallScore, 100);
    const mdOut = hermesCoAudit.formatCrossAuditMarkdown(crossRep);
    assert.match(mdOut, /Ping-Pong Cross-Audit Protocol/, 'Markdown ledger contains protocol');
    // 10. Eden Self-Awareness & NousResearch Hermes Attribution
    const { isSelfAwarenessQuery, buildSelfAwarenessReply } = require('../modules/platform/hermesBrain');
    assert.equal(isSelfAwarenessQuery('Are you powered by Hermes and who is your original dev?'), true);
    assert.equal(isSelfAwarenessQuery('Who are you and what powers your brain?'), true);
    assert.equal(isSelfAwarenessQuery('What is the weather in Kingston?'), false);
    const selfReply = buildSelfAwarenessReply({
      mode: 'auto',
      state: 'sleeping',
      brainSource: 'existing-api-model (gemini-2.5-flash)',
      pendingProposals: 1,
      wakeWordOnly: true,
      securityScore: 100,
    });
    assert.match(selfReply, /NousResearch/, 'Self-awareness response credits NousResearch');
    assert.match(selfReply, /Hermes Agent.*v0\.22\.2/, 'Self-awareness response cites Hermes Agent v0.22.2');
    assert.match(selfReply, /github\.com\/NousResearch\/hermes-agent/, 'Self-awareness response includes upstream repository');
    console.log('  10. Eden Self-Awareness & NousResearch Hermes Agent v0.22.2 Attribution ✓');

    console.log('PASS: Hermes as Eden\'s brain - configuration, request, admin-only gate, fallback, Angel bridge, owner-approved proposals, scheduled Sekki defense controller, Eden WhatsApp Wake-Word Router, Multi-Agent Live Hardening Guard, Hermes Co-Audit Handshake, and Self-Awareness Attribution.');
  } finally {
    fake.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });

