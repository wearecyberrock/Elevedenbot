'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const express = require('express');
const { checkHermesHealth, resolveHermesBinary, sendToHermes } = require('../modules/platform/hermesAdapter');
const { installProductionHealth } = require('../modules/platform/productionReadiness');
const { gatewayLaunch } = require('../scripts/start_hermes_gateway');
const { configureLocalHermes } = require('../scripts/configure_local_hermes');
const { AccessService } = require('../modules/access/accessService');

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}
async function close(server) {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

(async () => {
  const work = path.resolve(__dirname, '../work');
  fs.mkdirSync(work, { recursive: true });
  const lab = fs.mkdtempSync(path.join(work, 'readiness-'));
  let backend, dashboard;
  try {
    const executable = path.join(lab, 'hermes');
    fs.writeFileSync(executable, '#!/bin/sh\nexit 0\n', { mode: 0o600 });
    assert.equal(resolveHermesBinary({ HERMES_CLI_PATH: executable }), null, 'non-executable file is not a usable CLI');
    fs.chmodSync(executable, 0o700);
    assert.equal(resolveHermesBinary({ HERMES_CLI_PATH: executable }), executable);
    assert.equal(resolveHermesBinary({ HERMES_CLI_PATH: lab }), null, 'directory is not a CLI');
    assert.equal(resolveHermesBinary({ HERMES_CLI_PATH: lab + '/missing', PATH: lab }), null, 'explicit broken path never falls back');
    const configDir = path.join(lab, 'configuration');
    fs.mkdirSync(configDir);
    const configFile = path.join(configDir, '.env');
    const initialConfig = '# Existing provider/account settings\nAI_PROVIDER=fixture-provider\nBOT_OPENAI_API_KEY=fixture-provider-secret-unchanged\n';
    fs.writeFileSync(configFile, initialConfig, { mode: 0o640 });
    fs.chmodSync(configFile, 0o640);
    const localConfig = { appDir: configDir, env: { HERMES_CLI_PATH: executable } };
    assert.equal(configureLocalHermes(localConfig).updated, true);
    const configuredText = fs.readFileSync(configFile, 'utf8');
    const configured = require('dotenv').parse(configuredText);
    assert.match(configured.HERMES_API_KEY, /^[0-9a-f]{64}$/);
    assert.equal(configured.HERMES_API_URL, 'http://127.0.0.1:8642/v1');
    assert.equal(configured.HERMES_CLI_PATH, executable);
    assert.equal(configured.BOT_OPENAI_API_KEY, 'fixture-provider-secret-unchanged');
    assert.equal(configured.AI_PROVIDER, 'fixture-provider');
    assert.equal(fs.statSync(configFile).mode & 0o777, 0o640);
    assert.equal(fs.statSync(configFile + '.before-production-fix').mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(configFile + '.before-production-fix', 'utf8'), initialConfig);
    assert.equal(configureLocalHermes(localConfig).updated, false, 'reruns keep the existing local key');
    assert.equal(fs.readFileSync(configFile, 'utf8'), configuredText);
    assert.throws(() => configureLocalHermes({ ...localConfig, env: { ...localConfig.env, HERMES_API_KEY: 'different-fixture-key-123456' } }), /differs/);
    assert.equal(fs.readFileSync(configFile, 'utf8'), configuredText);
    fs.writeFileSync(configFile, initialConfig);
    const rename = fs.renameSync;
    try {
      fs.renameSync = (from, to) => { if (to === configFile) throw new Error('fixture rename denied'); return rename(from, to); };
      assert.throws(() => configureLocalHermes(localConfig), /rename denied/);
      assert.equal(fs.readFileSync(configFile, 'utf8'), initialConfig, 'failed atomic replacement never overwrites provider settings');
    } finally { fs.renameSync = rename; }
    assert(!fs.existsSync(configFile + '.production.lock'));
    assert(!fs.readdirSync(configDir).some(file => file.startsWith('.env.production-')));
    const key = 'fixture-local-api-key-123456';
    const launch = gatewayLaunch({ HERMES_API_KEY: key, HERMES_CLI_PATH: executable, HERMES_API_URL: 'http://127.0.0.1:8765/v1' });
    assert.deepEqual(launch.args, ['gateway', 'run', '--replace', '--external-supervisor']);
    assert.equal(launch.env.API_SERVER_ENABLED, 'true');
    assert.equal(launch.env.API_SERVER_KEY, key);
    assert.equal(launch.env.API_SERVER_PORT, '8765');
    assert.equal(launch.env.API_SERVER_HOST, '127.0.0.1');
    assert.throws(() => gatewayLaunch({ HERMES_API_KEY: 'short' }), /HERMES_API_KEY/);
    for (const url of ['https://example.com/v1', 'http://0.0.0.0:8642/v1', 'http://user:pass@127.0.0.1/v1', 'http://127.0.0.1/p/private/v1']) {
      assert.throws(() => gatewayLaunch({ ...launch.env, HERMES_API_URL: url }), /local gateway setup/);
    }

    let mode = 'ready', requests = 0;
    backend = http.createServer((req, res) => {
      requests++;
      assert.equal(req.url, '/health/detailed');
      assert.equal(req.headers.authorization, 'Bearer ' + key);
      if (mode === '404') { res.writeHead(404); return res.end(); }
      if (mode === '401') { res.writeHead(401); return res.end(); }
      if (mode === 'redirect') { res.writeHead(302, { Location: '/login' }); return res.end(); }
      if (mode === 'html') return res.end('<html>login</html>');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ platform: mode === 'wrong-server' ? 'other' : 'hermes-agent', readiness: { status: mode === 'degraded' ? 'degraded' : 'ok' } }));
    });
    const api = await listen(backend);
    const env = { HERMES_API_KEY: key, HERMES_API_URL: api + '/v1/', HERMES_CLI_PATH: executable };
    for (const failure of ['404', '401', 'redirect', 'html', 'wrong-server', 'degraded']) {
      mode = failure;
      const health = await checkHermesHealth({ env });
      assert.equal(health.healthy, false, failure + ' must fail readiness');
      assert.equal(health.cliAvailable, true);
      assert.equal(health.cliReady, false, 'an executable cannot rescue an unhealthy API');
    }
    const before = requests;
    assert.equal((await checkHermesHealth({ env: { HERMES_CLI_PATH: executable }, fetchImpl: () => { throw Error('unexpected fetch'); } })).healthy, false);
    assert.equal(requests, before, 'missing credentials are not sent as fabricated defaults');
    assert.equal((await checkHermesHealth({ env, fetchImpl: async () => { throw Error('offline'); } })).healthy, false);
    mode = 'ready';
    assert.equal((await checkHermesHealth({ env })).healthy, true);

    // Run the real scheduler against disposable storage and the HTTP fixture.
    const fixtureModules = path.join(lab, 'scheduler/modules/platform');
    fs.mkdirSync(fixtureModules, { recursive: true });
    for (const file of ['hermesAdapter.js', 'hermesScheduler.js']) {
      fs.copyFileSync(path.resolve(__dirname, '../modules/platform', file), path.join(fixtureModules, file));
    }
    const realScheduler = require(path.join(fixtureModules, 'hermesScheduler'));
    try {
      mode = 'degraded';
      realScheduler.startScheduler({ env });
      for (let i = 0; i < 50 && realScheduler.getJobStatus('eden-hermes-heartbeat').lastStatus === 'running'; i++) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.equal(realScheduler.getJobStatus('eden-hermes-heartbeat').lastStatus, 'failed', 'unhealthy heartbeat must not be recorded as success');
      mode = 'ready';
      await realScheduler.triggerJob('eden-hermes-heartbeat');
      assert.equal(realScheduler.getJobStatus('eden-hermes-heartbeat').lastStatus, 'success');
    } finally { realScheduler.stopScheduler(); }

    // Exercise the foreground launcher as a real process: it stays alive with
    // its child and forwards systemd's termination signal without a shell.
    const scriptDir = path.join(lab, 'scheduler/scripts');
    fs.mkdirSync(scriptDir, { recursive: true });
    const launcherFile = path.join(scriptDir, 'start_hermes_gateway.js');
    fs.copyFileSync(path.resolve(__dirname, '../scripts/start_hermes_gateway.js'), launcherFile);
    const processState = path.join(lab, 'gateway-process.json');
    const signalState = path.join(lab, 'gateway-stopped');
    const foreground = path.join(lab, 'foreground-hermes');
    fs.writeFileSync(foreground, '#!' + process.execPath + '\n' + `
      const fs=require('fs');
      fs.writeFileSync(process.env.PROBE_STATE,JSON.stringify({args:process.argv.slice(2),parent:process.ppid}));
      process.on('SIGTERM',()=>{fs.writeFileSync(process.env.PROBE_STOPPED,'stopped');process.exit(0)});
      setInterval(()=>{},1000);
    `, { mode: 0o700 });
    const launcher = spawn(process.execPath, [launcherFile], {
      env: { PATH: process.env.PATH, NODE_PATH: process.env.NODE_PATH || path.resolve(__dirname, '../node_modules'), HERMES_API_KEY: key, HERMES_CLI_PATH: foreground, PROBE_STATE: processState, PROBE_STOPPED: signalState },
      stdio: 'ignore',
    });
    const exited = new Promise(resolve => launcher.once('exit', resolve));
    try {
      for (let i = 0; i < 100 && !fs.existsSync(processState) && launcher.exitCode === null; i++) await new Promise(resolve => setTimeout(resolve, 20));
      assert(fs.existsSync(processState), 'gateway child must actually start');
      assert.equal(launcher.exitCode, null, 'launcher must remain in foreground');
      const state = JSON.parse(fs.readFileSync(processState, 'utf8'));
      assert.deepEqual(state.args, launch.args);
      assert.equal(state.parent, launcher.pid);
      launcher.kill('SIGTERM');
      const exitCode = await Promise.race([exited, new Promise(resolve => { const timer = setTimeout(() => resolve('timeout'), 3000); timer.unref(); })]);
      assert.equal(exitCode, 0, 'gateway termination must be forwarded and reaped');
      assert.equal(fs.readFileSync(signalState, 'utf8'), 'stopped');
    } finally { if (launcher.exitCode === null) launcher.kill('SIGKILL'); }

    // The diagnostic fix must preserve the real CLI fallback request path.
    fs.writeFileSync(executable, '#!' + process.execPath + '\nif(process.argv[2]!=="chat" || !process.argv.includes("--oneshot"))process.exit(3);console.log("Fixture Hermes reply");\n', { mode: 0o700 });
    const fallback = await sendToHermes({
      userId: 'fixture-admin', message: 'Hello Eden', permissions: { role: 'admin' },
      env, fetchImpl: async () => { throw Object.assign(Error('fixture API offline'), { code: 'ECONNREFUSED' }); },
    });
    assert.equal(fallback.success, true);
    assert.equal(fallback.reply, 'Fixture Hermes reply');
    const unavailable = await sendToHermes({
      userId: 'fixture-admin', message: 'Hello Eden', env: { ...env, HERMES_CLI_PATH: lab + '/missing' },
      fetchImpl: async () => { throw Object.assign(Error('fixture API offline'), { code: 'ECONNREFUSED' }); },
    });
    assert.equal(unavailable.success, false);

    let scheduler = { active: true, isLeader: true, totalJobs: 1 };
    let channels = { primary: { required: true, ready: true }, eden: { required: true, ready: true, secret: 'private' } };
    let failProbe = false;
    const app = express();
    installProductionHealth(app, {
      getHermes: () => failProbe ? Promise.reject(Error('private backend error')) : checkHermesHealth({ env }),
      getScheduler: () => scheduler,
      getWhatsApp: () => channels,
    });
    const access = new AccessService({ file: path.join(lab, 'users.json'), env: { DASHBOARD_USER: 'fixture-admin', DASHBOARD_PASS: 'fixture-password' } });
    access.install(app);
    app.get('/api/private', (req, res) => res.json({ private: true }));
    dashboard = http.createServer(app);
    const base = await listen(dashboard);
    assert.deepEqual(await (await fetch(base + '/health')).json(), { status: 'ok' });
    assert.equal((await fetch(base + '/api/private', { redirect: 'manual' })).status, 401);
    assert.equal((await fetch(base + '/private', { redirect: 'manual' })).status, 302);
    async function readiness(expected) {
      const response = await fetch(base + '/ready', { redirect: 'manual' });
      assert.equal(response.status, expected);
      assert.equal(response.headers.get('location'), null, 'health probes never redirect to login');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const json = await response.json();
      assert(!JSON.stringify(json).includes(key));
      assert(!JSON.stringify(json).includes(executable));
      assert(!JSON.stringify(json).includes('private'));
      return json;
    }
    assert.equal((await readiness(200)).inferenceVerified, false);
    for (const channel of ['primary', 'eden']) {
      channels[channel].ready = false;
      assert.equal((await readiness(503)).checks.whatsapp, false);
      channels[channel].required = false;
      await readiness(200);
      channels[channel] = { required: true, ready: true };
    }
    for (const bad of [{ active: false, isLeader: true, totalJobs: 1 }, { active: true, isLeader: false, totalJobs: 1 }, { active: true, isLeader: true, totalJobs: 0 }]) {
      scheduler = bad;
      assert.equal((await readiness(503)).checks.scheduler, false);
    }
    scheduler = { active: true, isLeader: true, totalJobs: 1 };
    mode = 'degraded';
    assert.equal((await readiness(503)).checks.hermes, false);
    mode = 'ready';
    await readiness(200);
    failProbe = true;
    assert.deepEqual(await readiness(503), { status: 'degraded', error: 'Readiness probe failed' });
    console.log('PASS: real HTTP health/auth/redirect failures, executable validation, foreground launch, both WhatsApp channels, heartbeat failure/recovery and safe public readiness.');
  } finally {
    if (dashboard) await close(dashboard);
    if (backend) await close(backend);
    fs.rmSync(lab, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
