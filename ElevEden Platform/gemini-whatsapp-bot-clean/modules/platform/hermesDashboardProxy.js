'use strict';
const http = require('node:http');
const PREFIX = '/hermes-dashboard';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const REQUEST_HEADERS = ['accept', 'accept-encoding', 'accept-language', 'content-type', 'content-length', 'range', 'if-none-match', 'if-modified-since', 'x-hermes-session-token'];
const RESPONSE_HEADERS = ['content-type', 'content-length', 'content-encoding', 'content-disposition', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'vary'];

// This route precedes AccessService's generic CSRF middleware because Hermes
// uses its own session token header. Eden identity plus exact Origin protect it.
function createHermesDashboardProxy({ access, target = 'http://127.0.0.1:9119', recheckMs = 1000 } = {}) {
  const upstream = new URL(target);
  if (upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || upstream.pathname !== '/' || upstream.search || upstream.hash || upstream.username || upstream.password) throw new Error('Dashboard target must be fixed loopback HTTP');
  const active = new Set();
  function matches(req) { return req.url === PREFIX || req.url.startsWith(PREFIX + '/') || req.url.startsWith(PREFIX + '?'); }
  function status(req, websocket = false) {
    let actor;
    try { actor = access.actor(req); } catch { return 401; }
    if (!actor || actor.enabled === false) return 401;
    if (actor.role !== 'admin') return 403;
    const origin = req.headers.origin;
    const scheme = req.protocol || (req.socket.encrypted ? 'https' : 'http');
    if ((origin && origin !== `${scheme}://${req.headers.host}`) || req.headers['sec-fetch-site'] === 'cross-site') return 403;
    if ((websocket || !SAFE_METHODS.has(req.method)) && !origin) return 403;
    return 0;
  }
  function headers(req, websocket = false) {
    const out = { host: upstream.host, 'x-forwarded-prefix': PREFIX };
    for (const name of REQUEST_HEADERS) if (req.headers[name] !== undefined) out[name] = req.headers[name];
    if (/^Bearer /i.test(req.headers.authorization || '')) out.authorization = req.headers.authorization;
    if (req.headers.origin) out.origin = upstream.origin;
    if (websocket) {
      out.connection = 'Upgrade'; out.upgrade = 'websocket';
      for (const name of ['sec-websocket-key', 'sec-websocket-version', 'sec-websocket-protocol', 'sec-websocket-extensions']) if (req.headers[name]) out[name] = req.headers[name];
    }
    return out;
  }
  function watch(req, stop) {
    const timer = setInterval(() => { if (status(req)) stop(); }, recheckMs);
    timer.unref(); active.add(stop);
    return () => { clearInterval(timer); active.delete(stop); };
  }
  function upstreamPath(req) {
    const suffix = req.url.slice(PREFIX.length);
    return !suffix || suffix.startsWith('?') ? '/' + suffix : suffix;
  }
  function fail(res, code) {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify({ error: code === 401 ? 'Login required' : code === 403 ? 'Administrator same-origin access required' : 'Hermes dashboard unavailable' }));
  }
  function handle(req, res, next) {
    if (!matches(req)) return next ? next() : res.writeHead(404).end();
    const denied = status(req);
    if (denied) return fail(res, denied);
    const out = http.request({ hostname: upstream.hostname, port: upstream.port, path: upstreamPath(req), method: req.method, headers: headers(req) }, incoming => {
      const deniedNow = status(req);
      if (deniedNow) { incoming.destroy(); return fail(res, deniedNow); }
      const response = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'same-origin' };
      for (const name of RESPONSE_HEADERS) if (incoming.headers[name] !== undefined) response[name] = incoming.headers[name];
      const location = incoming.headers.location;
      if (location) response.location = location.startsWith('/') && !location.startsWith('//') ? PREFIX + location : location.startsWith(upstream.origin + '/') ? PREFIX + location.slice(upstream.origin.length) : location;
      res.writeHead(incoming.statusCode, response);
      incoming.on('error', () => res.destroy());
      incoming.pipe(res);
    });
    out.setTimeout(120000, () => out.destroy());
    const stop = () => { out.destroy(); res.destroy(); };
    const unwatch = watch(req, stop);
    res.once('close', () => { unwatch(); out.destroy(); });
    req.once('aborted', stop);
    out.on('error', () => { if (!res.headersSent && !res.destroyed) fail(res, 502); else res.destroy(); });
    req.pipe(out);
  }
  function upgrade(req, socket, head) {
    if (!matches(req)) return;
    socket.on('error', () => {});
    // Upgrade requests do not pass through Express's trusted-proxy resolver.
    const remote = req.socket.remoteAddress;
    if (['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote) && ['http', 'https'].includes(req.headers['x-forwarded-proto'])) req.protocol = req.headers['x-forwarded-proto'];
    const deny = code => socket.end(`HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    const denied = status(req, true);
    if (denied) return deny(denied);
    if (req.headers.upgrade?.toLowerCase() !== 'websocket') return deny(400);
    const out = http.request({ hostname: upstream.hostname, port: upstream.port, path: upstreamPath(req), method: 'GET', headers: headers(req, true) });
    let peer;
    const stop = () => { out.destroy(); peer?.destroy(); socket.destroy(); };
    const unwatch = watch(req, stop);
    socket.once('close', () => { unwatch(); out.destroy(); peer?.destroy(); });
    out.setTimeout(10000, () => { deny(502); out.destroy(); });
    out.once('error', () => { if (!socket.destroyed) deny(502); });
    out.once('response', response => { response.resume(); deny(response.statusCode === 401 ? 401 : 502); });
    out.once('upgrade', (response, upstreamSocket, upstreamHead) => {
      peer = upstreamSocket;
      const deniedNow = status(req, true);
      if (deniedNow) { peer.destroy(); return deny(deniedNow); }
      const lines = ['HTTP/1.1 101 Switching Protocols', 'Connection: Upgrade', 'Upgrade: websocket'];
      for (const name of ['sec-websocket-accept', 'sec-websocket-protocol', 'sec-websocket-extensions']) if (response.headers[name]) lines.push(`${name}: ${response.headers[name]}`);
      socket.write(lines.join('\r\n') + '\r\n\r\n');
      if (upstreamHead.length) socket.write(upstreamHead);
      if (head.length) peer.write(head);
      peer.on('error', stop); peer.once('close', stop);
      // Recheck before relaying data as well as on the idle timer.
      socket.on('data', () => { if (status(req)) stop(); });
      peer.on('data', () => { if (status(req)) stop(); });
      socket.pipe(peer); peer.pipe(socket);
    });
    out.end();
  }
  const attached = new Set();
  return { handle, attach(server) { if (!attached.has(server)) { attached.add(server); server.on('upgrade', upgrade); } }, close() { for (const server of attached) server.removeListener('upgrade', upgrade); attached.clear(); for (const stop of active) stop(); active.clear(); } };
}
module.exports = { createHermesDashboardProxy, PREFIX };
