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
    r = await run(['Fix T-012'], {});
    assert.equal(r.code, 1);
    assert.match(r.stderr, /not configured/);
    const { DEFAULTS } = (() => { try { return { DEFAULTS: require('../angel/runner').DEFAULTS }; } catch { return {}; } })();
    if (DEFAULTS) assert.equal(DEFAULTS.agents.hermes.enabled, false, 'the hermes runner starts switched off');
    console.log('  4. Angel "hermes" agent hands a task to Hermes and reports the result or why it could not ✓');

    console.log('PASS: Hermes as Eden\'s brain - configuration, request, admin-only gate, fallback, Angel bridge (Hermes replaced by a labelled test double).');
  } finally {
    fake.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
