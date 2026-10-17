'use strict';
// Only synthetic child streams are used; the Socket.IO server/transport is real.
const assert = require('assert/strict');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const http = require('http');
const { EventEmitter } = require('events');
const { Server } = require('socket.io');
const WebSocket = require('ws');
const { test } = require('node:test');

function load(name, spawn) {
  const filename = require.resolve('../modules/chappa-bot/' + name);
  const localRequire = require('module').createRequire(filename);
  const context = { module: { exports: {} }, __dirname: path.dirname(filename),
    process, Buffer, setTimeout, clearTimeout,
    console: { log() {}, warn() {}, error() {} },
    require: (id) => id === 'child_process' ? { spawn }
      : id === './runtime' ? { root: () => process.cwd(), toolState: () => ({ state: 'installed' }) }
        : localRequire(id) };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return context.module.exports;
}
function childFixture() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  child.stdin = { destroyed: false, write() {} };
  child.kills = [];
  child.kill = (signal) => { child.kills.push(signal); setImmediate(() => child.emit('close', null)); return true; };
  return child;
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function transport(t) {
  const server = http.createServer();
  const io = new Server(server);
  const peers = [];
  t.after(async () => { for (const peer of peers) peer.close(); await new Promise((r) => io.close(r)); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  async function connect() {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`);
    peers.push(ws);
    const events = [];
    await new Promise((resolve, reject) => {
      ws.on('error', reject);
      ws.on('message', (raw) => {
        const packet = raw.toString();
        if (packet.startsWith('0')) ws.send('40');
        if (packet === '2') ws.send('3');
        if (packet.startsWith('42')) events.push(JSON.parse(packet.slice(2)));
        if (packet.startsWith('40')) resolve();
      });
    });
    return { events, send: (event, value) => ws.send('42' + JSON.stringify([event, value])) };
  }
  // Identity must exist before the manager's connection handler, like engine middleware in index.js.
  const actors = [];
  io.on('connection', (socket) => { socket.request.actor = actors.shift(); });
  return { io, connect: async (actor) => { actors.push(actor); return connect(actor); } };
}

test('PTY history, stdout, stderr and restart stay isolated from unauthorized sockets', async (t) => {
  const f = await transport(t), children = [];
  const PtyManager = load('pty_manager', () => { const c = childFixture(); children.push(c); return c; });
  const manager = new PtyManager(f.io); t.after(() => manager.close());
  manager.historyBuffer = 'synthetic private history';
  const absent = await f.connect(undefined);
  const client = await f.connect({ id: 'fixture-client', role: 'owner', enabled: true });
  const disabled = await f.connect({ id: 'fixture-disabled', role: 'admin', enabled: false });
  const admin = await f.connect({ id: 'fixture-admin', role: 'admin', enabled: true });
  await delay(20);
  for (const peer of [absent, client, disabled]) assert.equal(peer.events.length, 0, 'unauthorized history must not leak');
  assert.equal(admin.events[0][0], 'pty_history');
  for (const peer of [absent, client, disabled]) {
    peer.send('pty_input', 'synthetic'); peer.send('pty_restart', {}); peer.send('pty_resize', { cols: 1, rows: 1 });
  }
  await delay(20); assert.equal(children.length, 0, 'unauthorized input must not launch a shell');
  manager.start();
  children[0].stdout.emit('data', Buffer.from('synthetic stdout'));
  children[0].stderr.emit('data', Buffer.from('synthetic stderr'));
  manager.restart(); await delay(20);
  for (const peer of [absent, client, disabled]) assert.equal(peer.events.length, 0, 'unauthorized live output must not leak');
  assert(admin.events.some(([event, value]) => event === 'pty_output' && value === 'synthetic stdout'));
  assert(admin.events.some(([event, value]) => event === 'pty_output' && value === 'synthetic stderr'));
  assert(admin.events.some(([event, value]) => event === 'pty_output' && value.includes('Restarted')));
});

function runnerFixture(io, spawn, timeout = 1) {
  const { CommandRunner } = load('runner', spawn);
  const updates = [];
  const runner = new CommandRunner({
    get: () => ({ id: 'fixture', binary: 'synthetic-only', timeout_seconds: timeout,
      commands: [{ id: 'fixture', args_template: [] }] }),
    isBinaryAllowed: () => true,
  }, { insertRun() {}, updateRun(id, value) { updates.push({ id, ...value }); } }, io);
  return { runner, updates, options: { toolId: 'fixture', commandId: 'fixture', cwd: process.cwd() } };
}
async function bounded(promise) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('internal run completion did not settle')), 250);
    })]);
  } finally { clearTimeout(timer); }
}
test('awaited run completion uses an internal signal with real Socket.IO', async (t) => {
  const { io } = await transport(t);
  const child = childFixture();
  const f = runnerFixture(io, () => child);
  const pending = f.runner.runCommand(f.options);
  child.stdout.emit('data', Buffer.from('synthetic result'));
  child.emit('close', 0);
  const result = await bounded(pending);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout, 'synthetic result');
  assert.equal(f.runner.activeProcesses.size, 0);
  assert.equal(f.updates.length, 1);
  assert.equal(io.listenerCount('run_completed'), 0);
});

test('PTY explicit shell policy still requires identity and rechecks revocation', async (t) => {
  const f = await transport(t), children = [];
  const PtyManager = load('pty_manager', () => { const c = childFixture(); children.push(c); return c; });
  const manager = new PtyManager(f.io, { authorizeSocket: () => true });
  t.after(() => manager.close());
  manager.historyBuffer = 'synthetic policy history';
  const absent = await f.connect(undefined);
  const actor = { id: 'fixture-explicit-shell', role: 'owner', enabled: true };
  const allowed = await f.connect(actor);
  await delay(20);
  assert.equal(absent.events.length, 0, 'a permissive callback cannot bypass authentication');
  assert.equal(allowed.events[0][0], 'pty_history');
  actor.enabled = false;
  allowed.send('pty_input', 'synthetic'); await delay(20);
  assert.equal(children.length, 0);
  manager.start();
  children[0].stdout.emit('data', Buffer.from('synthetic after revocation'));
  await delay(20);
  assert.equal(allowed.events.length, 1, 'revoked identity must not receive live output');
  assert.equal(manager.outputSockets.size, 0);
});

test('spawn error settles once despite a subsequent close event', async (t) => {
  const { io } = await transport(t), child = childFixture();
  const f = runnerFixture(io, () => child);
  const pending = f.runner.runCommand(f.options);
  child.emit('error', new Error('synthetic spawn failure'));
  child.emit('close', -1);
  const result = await bounded(pending);
  assert.equal(result.exitCode, -1);
  assert.equal(result.error, 'synthetic spawn failure');
  assert.equal(f.updates.length, 1);
  assert.equal(f.runner.activeProcesses.size, 0);
  assert.equal(io.listenerCount('run_completed'), 0);
});

test('synchronous spawn failure rejects without leaving a completion listener', async (t) => {
  const { io } = await transport(t);
  const f = runnerFixture(io, () => { throw new Error('synthetic synchronous failure'); });
  await assert.rejects(f.runner.runCommand(f.options), /synthetic synchronous failure/);
  assert.equal(f.runner.activeProcesses.size, 0);
  assert.equal(io.listenerCount('run_completed'), 0);
});

test('timeout settles even if killing the child never produces close', async (t) => {
  const { io } = await transport(t), child = childFixture();
  child.kill = (signal) => { child.kills.push(signal); return false; };
  const f = runnerFixture(io, () => child, 0.01);
  const result = await bounded(f.runner.runCommand(f.options));
  assert.equal(result.timedOut, true);
  assert.equal(child.kills[0], 'SIGKILL');
  assert.equal(f.runner.activeProcesses.size, 0);
  child.emit('close', null);
  assert.equal(f.updates.length, 1);
  assert.equal(io.listenerCount('run_completed'), 0);
});