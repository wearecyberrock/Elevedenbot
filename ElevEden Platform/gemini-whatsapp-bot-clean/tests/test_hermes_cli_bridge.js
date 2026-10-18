'use strict';
// Real subprocess transport tests; the executable fixture never calls a model.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { askHermes } = require('../modules/platform/hermesBrain');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-cli-'));
  try {
    const cli = path.join(tmp, 'hermes');
    fs.writeFileSync(cli, '#!/usr/bin/node\nconst a=process.argv.slice(2); if(a[0]!=="chat" || !a.includes("--oneshot") || !a.includes("-Q")) process.exit(3); console.log(JSON.stringify({args:a, home:process.env.HOME}));\n', { mode: 0o700 });
    const message = 'literal $(touch ' + path.join(tmp, 'injected') + ') `id` $HOME "quotes"\nsecond line';
    const env = { ...process.env, HERMES_API_URL: 'http://127.0.0.1:9/v1', HERMES_CLI_PATH: cli, HOME: tmp };
    const reply = await askHermes({ system: 'You are Eden.', history: [{ role: 'assistant', content: 'Earlier reply.' }], message, env, fetchImpl: async () => { throw new Error('test API offline'); } });
    const result = JSON.parse(reply);
    const prompt = result.args[result.args.indexOf('-q') + 1];
    const context = JSON.parse(prompt);
    assert.equal(context.system, 'You are Eden.');
    assert.deepEqual(context.history, [{ role: 'assistant', content: 'Earlier reply.' }]);
    assert.equal(context.message, message);
    assert.equal(result.home, tmp, 'caller environment reaches the subprocess');
    assert.equal(fs.existsSync(path.join(tmp, 'injected')), false, 'message must never be interpreted by a shell');
    console.log('PASS: API outage reaches real CLI subprocess, context/environment retained, message treated literally.');
    fs.writeFileSync(cli, '#!/usr/bin/node\nconsole.log(process.env.HERMES_EPHEMERAL_SYSTEM_PROMPT || "missing persona"); console.log("\\nsession_id: test-session");\n', { mode: 0o700 });
    const personaReply = await askHermes({ system: 'You are Eden.', message: 'who are you', env, fetchImpl: async () => { throw new Error('test API offline'); } });
    assert.equal(personaReply, 'You are Eden.', 'persona reaches real CLI system context; session metadata is not sent to WhatsApp');
    fs.writeFileSync(cli, '#!/usr/bin/node\nprocess.stderr.write("runtime unavailable"); process.exit(7);\n', { mode: 0o700 });
    await assert.rejects(askHermes({ message: 'hello', env, fetchImpl: async () => { throw new Error('test API offline'); } }), /API.*test API offline.*CLI.*7/s);
    console.log('PASS: transport error identifies both API and CLI failures.');
    // Exercise the actual bridge at its subprocess boundary, without consuming model quota.
    const vm = require('node:vm');
    const source = fs.readFileSync(path.join(__dirname, '../modules/platform/hermesBrain.js'), 'utf8');
    const injected = { exports: {} };
    let runtimeFailure = 'quota';
    const childProcess = { execFile(file, args, options, callback) {
      if (args[0] === '--print-runtime-command') {
        assert(options.timeout <= 5000, 'discovery must leave time before the proxy deadline');
        return callback(null, JSON.stringify(['/usr/bin/python3']));
      }
      assert(options.timeout <= 40000, 'runtime must finish before the proxy timeout');
      callback(Object.assign(new Error('failed'), { code: 1, killed: runtimeFailure === 'timeout' }), '', runtimeFailure === 'quota' ? 'AuthError: Codex provider quota exhausted (429); retry after 4731s. SECRET_NEVER_EXPOSE' : 'SECRET_NEVER_EXPOSE');
    } };
    vm.runInNewContext(source, { module: injected, exports: injected.exports, __dirname: path.join(__dirname, '../modules/platform'), process, require: name => name === 'child_process' ? childProcess : require(name), URL, console, setTimeout, clearTimeout, AbortController });
    await assert.rejects(injected.exports.askHermesConversation({ message: 'hello', env: {} }), error => {
      assert.equal(error.code, 'PROVIDER_QUOTA');
      assert.match(error.message, /quota.*try again/i);
      assert(!error.message.includes('SECRET_NEVER_EXPOSE'));
      return true;
    });
    runtimeFailure = 'timeout';
    await assert.rejects(injected.exports.askHermesConversation({ message: 'hello', env: {} }), error => error.code === 'RUNTIME_TIMEOUT' && !error.message.includes('SECRET'));
    console.log('PASS: provider quota and bounded runtime timeout are reported accurately without exposing runtime stderr.');
    const brain = require('../modules/platform/hermesBrain');
    const { getEdenWhatsAppBridge } = require('../modules/platform/edenWhatsAppBridge');
    const bridge = getEdenWhatsAppBridge({ guiLog: () => {} });
    const sent = [];
    bridge.client = { info: { wid: { user: '10000000000' } }, sendMessage: async (to, text) => { sent.push(text); return {}; } };
    const original = brain.askHermes;
    try {
      brain.askHermes = async input => {
        assert.equal(input.history.length, 0, 'current message must not be duplicated in history');
        return 'Hermes connected';
      };
      await bridge.handleIncomingMessage({ id: { id: 'probe-ok' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body: 'check connection' });
      assert.equal(sent.pop(), '[Eden] Hermes connected');
      brain.askHermes = async () => { throw new Error('test transports unavailable'); };
      await bridge.handleIncomingMessage({ id: { id: 'probe-fail' }, fromMe: true, from: '10000000000@c.us', to: '10000000000@c.us', body: 'check again' });
      assert.match(sent.pop(), /Hermes is unavailable; no other AI was substituted/);
      console.log('PASS: WhatsApp routes to real Hermes without duplicate input or another AI fallback.');
    } finally {
      brain.askHermes = original;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
