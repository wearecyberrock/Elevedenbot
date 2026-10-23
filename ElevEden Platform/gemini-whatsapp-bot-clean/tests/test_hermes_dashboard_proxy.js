'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const modulePath = path.join(__dirname, '../modules/platform/hermesDashboardProxy.js');
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

test('dashboard rejects anonymous and non-admin HTTP requests before reaching upstream', async () => {
  assert.ok(fs.existsSync(modulePath), 'Missing authenticated Hermes dashboard proxy');
  const { createHermesDashboardProxy } = require(modulePath);
  let hits = 0;
  const upstream = http.createServer((req, res) => { hits++; res.end('private dashboard'); });
  const port = await listen(upstream);
  const proxy = createHermesDashboardProxy({ access: { actor: req => req.headers.cookie === 'admin' ? { role: 'admin' } : req.headers.cookie ? { role: 'owner', instances: ['*'] } : null }, target: `http://127.0.0.1:${port}` });
  const server = http.createServer(proxy.handle);
  const base = `http://127.0.0.1:${await listen(server)}/hermes-dashboard`;
  try {
    for (const suffix of ['/', '/assets/private.js', '/api/config', '/api/ws']) {
      assert.equal((await fetch(base + suffix, { redirect: 'manual' })).status, 401);
      assert.equal((await fetch(base + suffix, { headers: { cookie: 'client' } })).status, 403);
    }
    assert.equal(hits, 0);
    assert.equal(await (await fetch(base + '/', { headers: { cookie: 'admin' } })).text(), 'private dashboard');
    assert.equal(hits, 1);
  } finally { proxy.close(); await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>upstream.close(r))]); }
});

async function withProxy(run, responder) {
  const { createHermesDashboardProxy } = require(modulePath);
  const upstream = http.createServer(responder || ((req, res) => res.end('ok')));
  const port = await listen(upstream);
  let valid = true;
  const access = { actor: req => valid && req.headers.cookie === 'admin' ? { role: 'admin' } : null };
  const proxy = createHermesDashboardProxy({ access, target: `http://127.0.0.1:${port}`, recheckMs: 25 });
  const server = http.createServer(proxy.handle);
  if (proxy.attach) proxy.attach(server);
  const origin = `http://127.0.0.1:${await listen(server)}`;
  try { await run({ origin, proxy, upstream, server, revoke: () => { valid = false; } }); }
  finally { proxy.close(); server.closeAllConnections(); upstream.closeAllConnections(); await Promise.all([new Promise(r=>server.close(r)), new Promise(r=>upstream.close(r))]); }
}

test('HTTP strips Eden credentials and spoofed proxy headers, preserves body, query and Hermes auth', async () => {
  await withProxy(async ({ origin }) => {
    const response = await fetch(origin + '/hermes-dashboard/api/config?profile=default', { method: 'POST', headers: { cookie: 'admin', origin, 'content-type': 'application/json', authorization: 'Basic secret', 'x-hermes-session-token': 'hermes-fixture-token', 'x-forwarded-prefix': '/evil', 'x-forwarded-host': 'evil.test' }, body: '{"safe":true}' });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.url, '/api/config?profile=default');
    assert.equal(data.body, '{"safe":true}');
    assert.equal(data.headers['content-type'], 'application/json');
    assert.equal(data.headers['x-hermes-session-token'], 'hermes-fixture-token');
    assert.equal(data.headers['x-forwarded-prefix'], '/hermes-dashboard');
    assert.equal(data.headers.cookie, undefined);
    assert.equal(data.headers.authorization, undefined);
    assert.equal(data.headers['x-forwarded-host'], undefined);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }, (req, res) => { let body=''; req.on('data', b=>body+=b); req.on('end',()=> { res.setHeader('content-type','application/json'); res.setHeader('set-cookie','upstream=secret'); res.end(JSON.stringify({url:req.url, headers:req.headers, body})); }); });
});

const { WebSocket, WebSocketServer } = require('ws');
const { once } = require('node:events');

test('production Socket.IO coexists with a Hermes upgrade delayed beyond Engine.IO cleanup', async () => {
  await withProxy(async ({ origin, upstream, server }) => {
    const { Server } = require('socket.io');
    const source = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
    const constructor = source.match(/const io = (new Server\(server(?:,\s*\{[^}]*\})?\));/);
    assert.ok(constructor, 'extract actual production Socket.IO constructor and options');
    const io = require('node:vm').runInNewContext(constructor[1], { Server, server });
    const wss = new WebSocketServer({ noServer: true });
    let delay, pendingSocket;
    upstream.on('upgrade', (req, socket, head) => {
      pendingSocket = socket;
      delay = setTimeout(() => {
        if (!socket.destroyed) wss.handleUpgrade(req, socket, head, ws => {
          ws.on('message', (data, binary) => ws.send(data, { binary }));
        });
      }, 1500);
    });
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/hermes-dashboard/api/ws', {
      headers: { cookie: 'admin', origin }, handshakeTimeout: 4000
    });
    let eden;
    try {
      await once(ws, 'open');
      const echoed = once(ws, 'message');
      ws.send('Hermes survives Socket.IO cleanup');
      assert.equal((await echoed)[0].toString(), 'Hermes survives Socket.IO cleanup');
      eden = new WebSocket(origin.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
      const handshake = once(eden, 'message');
      await once(eden, 'open');
      assert.match((await handshake)[0].toString(), /^0\{/);
      const connected = once(eden, 'message');
      eden.send('40');
      assert.match((await connected)[0].toString(), /^40\{/);
    } finally {
      clearTimeout(delay);
      pendingSocket?.destroy();
      ws.terminate(); eden?.terminate();
      for (const client of wss.clients) client.terminate();
      wss.close();
      await new Promise(resolve => io.close(resolve));
    }
  });
});

test('WebSocket admin handshake, binary frames and revocation use Eden session', async () => {
  await withProxy(async ({ origin, upstream, revoke }) => {
    const wss = new WebSocketServer({server: upstream});
    wss.on('connection', ws => ws.on('message', (data, binary) => ws.send(data, {binary})));
    const ws = new WebSocket(origin.replace('http:', 'ws:')+'/hermes-dashboard/api/ws?token=fixture', {headers:{cookie:'admin', origin}, handshakeTimeout:500});
    try {
      await once(ws, 'open');
      const message = once(ws, 'message');
      ws.send(Buffer.from([0,1,2,255]));
      const [data, binary] = await message;
      assert.equal(binary,true); assert.deepEqual(data,Buffer.from([0,1,2,255]));
      const closed = once(ws,'close');
      revoke();
      await Promise.race([closed,new Promise((_,reject)=>setTimeout(()=>reject(Error('revoked socket stayed open')),1000).unref())]);
    } finally { ws.terminate(); wss.close(); }
  });
});

test('WebSocket denies anonymous, non-admin, cross-origin and missing Origin upgrades', async () => {
  await withProxy(async ({origin})=> {
    for (const headers of [{origin},{cookie:'admin',origin:'https://evil.test'},{cookie:'admin'}]) {
      const status = await new Promise((resolve,reject)=> {
        const ws=new WebSocket(origin.replace('http:','ws:')+'/hermes-dashboard/api/ws',{headers,handshakeTimeout:500});
        ws.on('unexpected-response',(_req,res)=>{res.resume();resolve(res.statusCode);ws.terminate();});
        ws.on('open',()=>{ws.terminate();reject(Error('unauthorized WS opened'));});
        ws.on('error',e=>{if(!e.message.includes('closed before')) reject(e);});
      });
      assert.equal(status,headers.cookie ? 403 : 401);
    }
  });
});

test('production installs the dashboard gate before generic access and attaches upgrade handling', () => {
  const source=fs.readFileSync(path.join(__dirname,'../index.js'),'utf8');
  assert.ok(source.includes('app.use(hermesDashboardProxy.handle)'), 'production dashboard route missing');
  assert.ok(source.indexOf('app.use(hermesDashboardProxy.handle)') < source.indexOf('access.install(app)'));
  assert.ok(source.includes('hermesDashboardProxy.attach(server)'));
});

test('existing Eden login and logout authorize HTTP and revoke upgraded sockets', async () => {
  const express = require('express');
  const { AccessService } = require('../modules/access/accessService');
  const { createHermesDashboardProxy } = require(modulePath);
  const access = new AccessService({ file:path.join(process.env.TMPDIR || '/root/.hermes/cache/scratch','p018-nonexistent-fixture-users.json'),env:{DASHBOARD_USER:'fixture-admin',DASHBOARD_PASS:'fixture-password-long'}});
  access.users=[];
  const upstream = http.createServer((req,res)=>res.end('dashboard'));
  const wss = new WebSocketServer({server:upstream});
  wss.on('connection', ws=>ws.on('message',data=>ws.send(data)));
  const proxy=createHermesDashboardProxy({access,target:`http://127.0.0.1:${await listen(upstream)}`,recheckMs:25});
  const app=express(); app.use(proxy.handle); access.install(app);
  const server=http.createServer(app); proxy.attach(server);
  const origin=`http://127.0.0.1:${await listen(server)}`;
  let ws;
  try {
    const login=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'fixture-admin',password:'fixture-password-long'})});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(origin+'/hermes-dashboard/',{headers:{cookie}})).status,200);
    ws=new WebSocket(origin.replace('http:','ws:')+'/hermes-dashboard/api/ws',{headers:{cookie,origin}});
    await once(ws,'open');
    const closed=once(ws,'close');
    assert.equal((await fetch(origin+'/api/auth/logout',{method:'POST',headers:{cookie,origin,'x-eleveden-request':'1'}})).status,200);
    assert.equal((await fetch(origin+'/hermes-dashboard/',{headers:{cookie}})).status,401);
    await Promise.race([closed,new Promise((_,rej)=>setTimeout(()=>rej(Error('logout did not close WS')),1000).unref())]);
  } finally {ws?.terminate();proxy.close();wss.close();server.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>upstream.close(r))]);}
});

test('real staff and expired admin sessions cannot reach Hermes HTTP or WebSocket upstream', async () => {
  const { AccessService } = require('../modules/access/accessService');
  const { createHermesDashboardProxy } = require(modulePath);
  const access = new AccessService({ file: path.join(__dirname, 'p018-nonexistent-fixture-users.json'), env: { DASHBOARD_USER: 'fixture-admin' } });
  access.users = [{ username: 'fixture-staff', role: 'staff', instances: ['primary'], enabled: true }];
  access.sessions.set('staff-token', { username: 'fixture-staff', role: 'staff', expires: Date.now() + 60000 });
  access.sessions.set('expired-token', { username: 'fixture-admin', role: 'admin', expires: Date.now() - 1 });
  let hits = 0;
  const upstream = http.createServer((_req, res) => { hits++; res.end('private'); });
  upstream.on('upgrade', (_req, socket) => { hits++; socket.destroy(); });
  const proxy = createHermesDashboardProxy({ access, target: `http://127.0.0.1:${await listen(upstream)}` });
  const server = http.createServer(proxy.handle);
  proxy.attach(server);
  const origin = `http://127.0.0.1:${await listen(server)}`;
  try {
    for (const [token, expected] of [['staff-token', 403], ['expired-token', 401]]) {
      const cookie = `eleveden_session=${token}`;
      for (const suffix of ['/', '/assets/private.js', '/api/config', '/api/ws']) {
        assert.equal((await fetch(origin + '/hermes-dashboard' + suffix, { headers: { cookie } })).status, expected);
      }
      const status = await new Promise((resolve, reject) => {
        const ws = new WebSocket(origin.replace('http:', 'ws:') + '/hermes-dashboard/api/ws', { headers: { cookie, origin }, handshakeTimeout: 500 });
        ws.on('unexpected-response', (_req, res) => { res.resume(); resolve(res.statusCode); ws.terminate(); });
        ws.on('open', () => { ws.terminate(); reject(Error('unauthorized session opened WS')); });
        ws.on('error', error => { if (!error.message.includes('closed before')) reject(error); });
      });
      assert.equal(status, expected);
    }
    assert.equal(hits, 0);
    assert.equal(access.sessions.has('expired-token'), false);
  } finally {
    proxy.close(); server.closeAllConnections(); upstream.closeAllConnections();
    await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => upstream.close(resolve))]);
  }
});

test('HTTP rejects cross-origin reads and writes, missing write Origin, and revoked sessions', async () => {
  await withProxy(async ({ origin, revoke }) => {
    for (const method of ['GET','POST','PUT','DELETE']) {
      assert.equal((await fetch(origin+'/hermes-dashboard/api/config', {method, headers:{cookie:'admin',origin:'https://evil.test'}})).status,403);
    }
    assert.equal((await fetch(origin+'/hermes-dashboard/api/config', {method:'POST',headers:{cookie:'admin'}})).status,403);
    revoke();
    assert.equal((await fetch(origin+'/hermes-dashboard/assets/x.js', {headers:{cookie:'admin'}})).status,401);
  });
});
