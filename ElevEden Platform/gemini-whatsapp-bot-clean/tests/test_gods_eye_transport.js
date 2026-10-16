'use strict';
// Synthetic upstream and child processes only: no viewer, download, live scan or provider.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const express = require('express');
const { createViewerService, upstreamURL, targetURL } = require('../modules/chappa-bot/viewer/service');
const { registerViewer } = require('../modules/chappa-bot/viewer/routes');

async function listen(app) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/', close: async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); } };
}
async function main() {
  assert.throws(() => upstreamURL('http://viewer.example/'), /literal loopback/);
  assert.throws(() => upstreamURL('http://localhost:4173/'), /literal loopback/);
  assert.throws(() => upstreamURL('https://user:password@viewer.example/'));
  assert.throws(() => upstreamURL('https://viewer.example/?key=private'));
  assert.throws(() => upstreamURL('file:///viewer'));
  assert.equal(upstreamURL('http://[::1]:4173/').hostname, '[::1]');
  assert.equal(upstreamURL('https://viewer.example/base').pathname, '/base/');
  const base = upstreamURL('https://viewer.example/base/');
  for (const value of ['//evil.example/', '/../secret', '/%2e%2e/secret', '/%252e%252e/secret', '/%5csecret', '/bad%00path']) assert.throws(() => targetURL(base, value), value);
  assert.equal(targetURL(base, '/assets/main.js?v=2').href, 'https://viewer.example/base/assets/main.js?v=2');

  let spawns = 0, serviceOnline = true, identity = true, assetBase = true, framingBlocked = false, cspBlocked = false, oversizedHealth = false, probeCount = 0;
  const requests = [];
  const upstream = await listen((req, res) => {
    requests.push({ url: req.url, headers: req.headers });
    if (!serviceOnline) { res.writeHead(503); return res.end('service unavailable'); }
    const incoming = new URL(req.url, 'http://fixture.test');
    if (incoming.pathname === '/production/health' || incoming.pathname === '/production/') {
      probeCount++; res.setHeader('content-type', 'text/html');
      // Mirror upstream: ordinary documents keep DENY; only ?embed=1 can
      // receive the configured embedding policy. Chappa must not strip either.
      if (framingBlocked || incoming.searchParams.get('embed') !== '1') res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Content-Security-Policy', cspBlocked ? "frame-ancestors 'none'" : "frame-ancestors 'self'");
      if (oversizedHealth) return res.end(Buffer.alloc(256 * 1024 + 1));
      return res.end(identity ? '<!doctype html><title>Nose fixture viewer</title>' + (assetBase ? '' : '<script src="/assets/main.js"></script>') : '<!doctype html><title>Unrelated server</title>');
    }
    if (req.url === '/production/redirect') { res.writeHead(302, { location: '/production/assets/main.js' }); return res.end(); }
    if (req.url === '/production/escape') { res.writeHead(302, { location: 'https://external.example/' }); return res.end(); }
    if (req.url === '/production/chunked') { res.writeHead(200, { 'Content-Type': 'application/octet-stream' });res.write(Buffer.alloc(100));return res.end(); }
    res.setHeader('Set-Cookie', 'eleveden_session=upstream; Path=/');
    res.setHeader('WWW-Authenticate', 'Basic realm="viewer"');
    res.setHeader('Cache-Control', 'public, max-age=9999');
    res.setHeader('Content-Type', req.url.includes('.js') ? 'application/javascript' : 'text/html');
    res.end(req.url.includes('.js') ? 'window.fixture=true;' : '<!doctype html><script src="/chappa/viewer/assets/main.js"></script>');
  });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'godeye-transport-'));
  let appServer, limitedServer, ownedService;
  try {
    const env = { CHAPPA_GODEYE_URL: upstream.url + 'production/', CHAPPA_GODEYE_HEALTH_PATH: 'health', CHAPPA_GODEYE_HEALTH_MARKER: 'Nose fixture viewer' };
    const service = createViewerService({ env, cacheMs: 500, spawn() { spawns++; throw new Error('No process should run'); } });
    const missing = createViewerService({ env: {}, spawn() { spawns++; } });
    assert.equal((await missing.status()).state, 'not_configured');
    assert.equal((await missing.boot()).success, false);
    assert.equal(spawns, 0);
    assert.equal((await createViewerService({ env: { CHAPPA_GODEYE_DIR: directory } }).status()).code, 'build_missing');
    fs.mkdirSync(path.join(directory, 'dist')); fs.writeFileSync(path.join(directory, 'dist/index.html'), '<html>fixture</html>');
    assert.equal((await createViewerService({ env: { CHAPPA_GODEYE_DIR: directory } }).status()).code, 'service_url_required');
    const ready = await service.status();
    assert.equal(ready.state, 'reachable'); assert.equal(ready.url, '/chappa/viewer/');
    assert.equal(ready.rendererReady, false); assert.equal(ready.bridgeAvailable, false);
    assert.equal(ready.canStart, false); assert.equal(ready.canStop, false);
    assert(requests.some(r => r.url === '/production/health?embed=1'), 'identity probe checks the opt-in embed document');
    const rootHealthService = createViewerService({ env: { ...env, CHAPPA_GODEYE_HEALTH_PATH: '' }, cacheMs: 0 });
    assert.equal((await rootHealthService.status()).code, 'service_reachable', 'stock root framing restrictions do not reject a permitted embed document');
    assert(requests.some(r => r.url === '/production/?embed=1'), 'default root health also selects embed mode');
    const beforeProbes = probeCount;
    await Promise.all([service.status(), service.status(), service.status()]);
    assert.equal(probeCount, beforeProbes, 'polling uses a bounded short cache');
    assert.equal((await service.stop()).success, false, 'unmanaged process cannot be reported stopped');
    assert.equal(spawns, 0);
    identity = false; assert.equal((await service.status(true)).code, 'identity_mismatch');
    identity = true; assetBase = false; assert.equal((await service.status(true)).code, 'asset_base_mismatch');
    assetBase = true;
    framingBlocked = true;assert.equal((await service.status(true)).code, 'embedding_denied');framingBlocked = false;
    cspBlocked = true; assert.equal((await service.status(true)).code, 'embedding_denied', 'embed opt-in does not bypass upstream CSP denial'); cspBlocked = false;
    oversizedHealth = true; assert.equal((await service.status(true)).code, 'health_too_large', 'embed health retains the bounded response limit'); oversizedHealth = false;
    const httpsService = createViewerService({ env: { CHAPPA_GODEYE_URL: 'https://viewer.example/base/', CHAPPA_GODEYE_HEALTH_MARKER: 'HTTPS fixture' }, request(url, settings, receive) {
      assert.equal(url.href, 'https://viewer.example/base/?embed=1');assert.equal(settings.rejectUnauthorized, true);assert.equal(settings.headers.authorization, undefined); assert.equal(settings.headers.cookie, undefined);
      const req = new EventEmitter();req.setTimeout = () => {};req.destroy = () => {};req.end = () => { const response = new PassThrough();response.statusCode = 200;response.headers = {};receive(response);response.end('HTTPS fixture'); };return req;
    } });
    assert.equal((await httpsService.status()).url, '/chappa/viewer/');
    const timeoutService = createViewerService({ env, timeoutMs: 15, request() { const req = new EventEmitter();req.setTimeout = () => {};req.end = () => {};req.destroy = () => {};return req; } });
    assert.equal((await timeoutService.status()).code, 'health_timeout', 'health has a wall-clock deadline even without response or idle events');

    const app = express();
    app.use((req, res, next) => { const role = req.get('X-Fixture-Role'); if (role) req.actor = { role, instances: ['*'], enabled: true }; next(); });
    registerViewer(app, { env, cacheMs: 0 }); appServer = await listen(app);
    const call = (pathname, settings = {}) => fetch(appServer.url + pathname.replace(/^\//, ''), { redirect: 'manual', ...settings, headers: { 'X-Fixture-Role': 'admin', ...settings.headers } });
    assert.equal((await fetch(appServer.url + 'chappa/viewer/')).status, 401);
    assert.equal((await call('chappa/viewer/', { headers: { 'X-Fixture-Role': 'owner' } })).status, 403);
    assert.equal((await call('api/godeye/status', { headers: { 'X-Fixture-Role': 'owner' } })).status, 403);
    assert.equal((await call('chappa/viewer', {})).headers.get('location'), '/chappa/viewer/');
    const ordinaryDocument = await call('chappa/viewer/');
    assert.equal(ordinaryDocument.status, 200); assert.equal(ordinaryDocument.headers.get('x-frame-options'), 'DENY', 'ordinary upstream document restrictions are preserved'); await ordinaryDocument.text();
    const embedDocument = await call('chappa/viewer/?embed=1');
    assert.equal(embedDocument.status, 200); assert.equal(embedDocument.headers.get('x-frame-options'), null); assert.equal(embedDocument.headers.get('content-security-policy'), "frame-ancestors 'self'", 'embed CSP is forwarded unchanged'); await embedDocument.text();
    const response = await call('chappa/viewer/assets/main.js?v=2', { headers: { Cookie: 'eleveden_session=private', Authorization: 'Basic confidential', Connection: 'X-Private', 'X-Private': 'secret' } });
    assert.equal(response.status, 200); assert.match(await response.text(), /fixture/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null); assert.equal(response.headers.get('www-authenticate'), null);
    const assetRequest = requests.find(r => r.url === '/production/assets/main.js?v=2');
    assert(assetRequest); assert.equal(assetRequest.headers.cookie, undefined); assert.equal(assetRequest.headers.authorization, undefined); assert.equal(assetRequest.headers['x-private'], undefined);
    assert.equal((await call('chappa/viewer/assets/main.js', { method: 'HEAD' })).status, 200);
    assert.equal((await call('chappa/viewer/assets/main.js', { method: 'POST' })).status, 405);
    const redirect = await call('chappa/viewer/redirect'); assert.equal(redirect.status, 302); assert.equal(redirect.headers.get('location'), '/chappa/viewer/assets/main.js');
    assert.equal((await call('chappa/viewer/escape')).status, 502);
    assert.equal((await call('chappa/viewer/%252e%252e/escape')).status, 400);
    env.CLIENT_SHELL_ACCESS = 'true';
    assert.equal((await call('chappa/viewer/', { headers: { 'X-Fixture-Role': 'owner' } })).status, 200);
    const limitedApp = express();limitedApp.use((req, res, next) => { req.actor = { role: 'admin' };next(); });
    registerViewer(limitedApp, { env, maxAssetBytes: 8 });limitedServer = await listen(limitedApp);
    const overflow = await fetch(limitedServer.url + 'chappa/viewer/chunked');
    assert.equal(overflow.status, 502);assert.match((await overflow.json()).error, /size limit/, 'unknown-length first oversized chunk produces an error without write-after-end');

    // The production executable is a fixture file; the injected spawn never executes it.
    const executable = path.join(directory, 'viewer-service'); fs.writeFileSync(executable, 'fixture only'); fs.chmodSync(executable, 0o700);
    let child, closeCount = 0;
    serviceOnline = false;
    ownedService = createViewerService({
      env: { ...env, CHAPPA_GODEYE_DIR: directory, CHAPPA_GODEYE_START_FILE: executable, CHAPPA_GODEYE_START_ARGS: '["--production"]' },
      pollMs: 5, bootTimeoutMs: 200, stopTimeoutMs: 200,
      spawn(file, args, settings) {
        spawns++; assert.equal(file, executable); assert.deepEqual(args, ['--production']); assert.equal(settings.shell, false); assert.equal(settings.cwd, directory);
        child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
        child.kill = signal => { assert.equal(signal, 'SIGTERM'); serviceOnline = false; closeCount++; queueMicrotask(() => child.emit('close', 0)); return true; };
        serviceOnline = true; return child;
      },
    });
    const [first, second] = await Promise.all([ownedService.boot(), ownedService.boot()]);
    assert.equal(first.success, true); assert.equal(second.success, true); assert.equal(spawns, 1, 'concurrent starts spawn exactly once');
    assert.equal((await ownedService.status()).canStop, true);
    const stopped = await ownedService.stop(); assert.equal(stopped.success, true); assert.equal(stopped.stopped, true); assert.equal(stopped.running, false); assert.equal(closeCount, 1);
    assert.equal((await ownedService.stop()).success, false, 'repeat stop does not claim ownership');
    console.log('PASS: explicit viewer configuration and service identity, stable same-origin authenticated assets, credential/header isolation, path and redirect checks, unavailable/build diagnostics, serialized owned lifecycle, no automatic viewer install or renderer/fusion claims.');
  } finally {
    ownedService?.close();if (limitedServer) await limitedServer.close();if (appServer) await appServer.close();await upstream.close();fs.rmSync(directory, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
