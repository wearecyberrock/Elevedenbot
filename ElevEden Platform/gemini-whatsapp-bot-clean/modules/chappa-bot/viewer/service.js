'use strict';
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

const PUBLIC_PATH = '/chappa/viewer/';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const loopback = host => host === '[::1]' || (net.isIP(host) === 4 && host.split('.')[0] === '127');

function upstreamURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Set CHAPPA_GODEYE_URL to the installed viewer service URL.'); }
  if (url.username || url.password || url.search || url.hash || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('The viewer service URL must use HTTP(S) without credentials, a query, or a fragment.');
  }
  if (url.protocol === 'http:' && !loopback(url.hostname)) throw new Error('HTTP viewers must use a literal loopback address, such as http://127.0.0.1:4173/. Use HTTPS for a remote service.');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

function targetURL(base, suffix) {
  const split = String(suffix || '/').indexOf('?');
  const raw = split < 0 ? String(suffix || '/') : String(suffix).slice(0, split);
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { throw new Error('Invalid viewer path.'); }
  if (decoded.includes('\\') || decoded.includes('\0') || decoded.startsWith('//') || /(^|\/)\.\.?($|\/)/.test(decoded) || /%2f|%5c|%2e/i.test(decoded)) throw new Error('Invalid viewer path.');
  const target = new URL(base.href);
  target.pathname = base.pathname + raw.replace(/^\//, '');
  target.search = split < 0 ? '' : String(suffix).slice(split);
  if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname)) throw new Error('Invalid viewer path.');
  return target;
}

function config(env) {
  if (!env.CHAPPA_GODEYE_URL) {
    if (env.CHAPPA_GODEYE_DIR) {
      const build = path.join(env.CHAPPA_GODEYE_DIR, 'dist', 'index.html');
      return { configured: false, state: fs.existsSync(build) ? 'installed' : 'not_configured', code: fs.existsSync(build) ? 'service_url_required' : 'build_missing', reason: fs.existsSync(build) ? 'A build exists. Configure its production service URL and health marker; Chappa does not start a development server.' : 'The viewer build is missing. Install/build the viewer separately, then configure its production service URL and health marker.' };
    }
    return { configured: false, state: 'not_configured', code: 'not_configured', reason: 'Install a trusted production viewer and set CHAPPA_GODEYE_URL and CHAPPA_GODEYE_HEALTH_MARKER. No viewer is downloaded or started automatically.' };
  }
  try {
    const base = upstreamURL(env.CHAPPA_GODEYE_URL);
    const marker = String(env.CHAPPA_GODEYE_HEALTH_MARKER || '');
    if (marker.length < 3 || marker.length > 200) throw new Error('Set CHAPPA_GODEYE_HEALTH_MARKER to a distinctive expected string from the installed viewer health page (3–200 characters).');
    const healthPath = String(env.CHAPPA_GODEYE_HEALTH_PATH || '');
    if (healthPath.startsWith('/') || /[?#]/.test(healthPath)) throw new Error('CHAPPA_GODEYE_HEALTH_PATH must be a relative path beneath the configured viewer URL.');
    const health = targetURL(base, '/' + healthPath);
    // God's Eye intentionally denies framing its ordinary pages. Probe the same
    // opt-in document mode used by the iframe, without weakening its headers or
    // accepting operator-supplied query credentials in the configured URL.
    health.searchParams.set('embed', '1');
    // The page the iframe opens is the probed page: God's Eye under a sub-path only allows framing of index.html?embed=1.
    return { configured: true, base, marker, health, page: healthPath };
  } catch (e) { return { configured: false, state: 'configuration_error', code: 'invalid_configuration', reason: e.message }; }
}

// The transport verifies an operator-configured service identity. A browser renderer/tiles
// handshake is a separate integration; an HTTP response never proves that a globe works.
function createViewerService(options = {}) {
  const env = options.env || process.env;
  const startProcess = options.spawn || spawn;
  const request = options.request || ((url, settings, callback) => (url.protocol === 'https:' ? https : http).request(url, settings, callback));
  const timeout = options.timeoutMs ?? 2500;
  const cacheMs = options.cacheMs ?? 1000;
  const bootTimeout = options.bootTimeoutMs ?? 10000;
  const stopTimeout = options.stopTimeoutMs ?? 2500;
  let cache = null, checking = null, owned = null, booting = null, generation = 0, lastProcessError = null;

  function launcher(cfg) {
    if (!env.CHAPPA_GODEYE_START_FILE) return { valid: false, reason: 'This viewer service is managed outside Chappa. Start or stop it using its configured service manager.' };
    if (!cfg.configured || cfg.base.protocol !== 'http:' || !loopback(cfg.base.hostname)) return { valid: false, reason: 'Chappa can start only an explicitly configured local loopback service.' };
    try {
      const file = env.CHAPPA_GODEYE_START_FILE, cwd = env.CHAPPA_GODEYE_DIR;
      if (!path.isAbsolute(file) || !fs.statSync(file).isFile()) throw new Error('Configure an existing absolute CHAPPA_GODEYE_START_FILE for the production service.');
      fs.accessSync(file, fs.constants.X_OK);
      if (!cwd || !path.isAbsolute(cwd) || !fs.statSync(cwd).isDirectory()) throw new Error('Configure an existing absolute CHAPPA_GODEYE_DIR for the production service.');
      const args = JSON.parse(env.CHAPPA_GODEYE_START_ARGS || '[]');
      if (!Array.isArray(args) || args.length > 64 || args.some(a => typeof a !== 'string' || a.includes('\0') || a.length > 4096)) throw new Error('CHAPPA_GODEYE_START_ARGS must be a JSON array of at most 64 string arguments.');
      return { valid: true, file, cwd, args };
    } catch (e) { return { valid: false, reason: 'The configured production launcher is unavailable or invalid. Check START_FILE, START_ARGS and DIR; install/build dependencies separately.' }; }
  }

  function probe(cfg) {
    return new Promise(resolve => {
      let finished = false, upstream;
      const deadline = setTimeout(() => { finish({ reachable: false, code: 'health_timeout', reason: 'The configured viewer service did not respond in time.' }); upstream?.destroy(); }, timeout);
      const finish = value => { if (finished) return; finished = true; clearTimeout(deadline); resolve(value); };
      try {
        upstream = request(cfg.health, { method: 'GET', headers: { accept: 'text/html, application/json', 'accept-encoding': 'identity' }, rejectUnauthorized: true }, response => {
          if (response.statusCode !== 200) { response.destroy(); return finish({ reachable: false, code: 'health_http_error', reason: 'The viewer health request did not return HTTP 200. Check the configured production service and health path.' }); }
          const framing = String(response.headers['x-frame-options'] || '').toLowerCase();
          const csp = String(response.headers['content-security-policy'] || '');
          if (framing === 'deny' || /frame-ancestors\s+'none'/i.test(csp)) { response.destroy(); return finish({ reachable: false, code: 'embedding_denied', reason: 'The viewer denies embedding. Configure the trusted viewer to allow the dashboard origin.' }); }
          let body = '', bytes = 0;
          response.on('data', chunk => { bytes += chunk.length; if (bytes > 256 * 1024) { finish({ reachable: false, code: 'health_too_large', reason: 'The health response exceeds 256 KB. Configure a small viewer health page.' }); upstream.destroy(); } else body += chunk.toString('utf8'); });
          response.on('error', () => finish({ reachable: false, code: 'health_failed', reason: 'The viewer health response was interrupted.' }));
          response.on('end', () => {
            if (!body.includes(cfg.marker)) return finish({ reachable: false, code: 'identity_mismatch', reason: 'The service response does not contain the configured viewer health marker. A listening port alone is not a working viewer.' });
            // A build for /assets/... will escape the authenticated viewer transport.
            const roots = [...body.matchAll(/(?:src|href)\s*=\s*["'](\/[^/][^"']*)["']/gi)].map(match => match[1]);
            if (roots.some(asset => !asset.startsWith(PUBLIC_PATH) && /\.(?:js|css)(?:[?#]|$)|^\/(?:src|assets)\//i.test(asset))) return finish({ reachable: false, code: 'asset_base_mismatch', reason: 'Build/configure viewer assets for the /chappa/viewer/ public base path; root asset URLs would escape the authenticated transport.' });
            finish({ reachable: true, code: 'service_reachable', reason: 'The configured viewer service responded with its expected marker. Renderer, tiles and entity integration are not yet verified.' });
          });
        });
        upstream.setTimeout(timeout, () => { finish({ reachable: false, code: 'health_timeout', reason: 'The configured viewer service did not respond in time.' }); upstream.destroy(); });
        upstream.on('error', () => finish({ reachable: false, code: 'service_unreachable', reason: 'The configured viewer service is unreachable. Check its installation, production service and HTTPS certificate.' }));
        upstream.end();
      } catch { finish({ reachable: false, code: 'service_unreachable', reason: 'The configured viewer service could not be contacted.' }); }
    });
  }

  async function status(force = false) {
    const cfg = config(env), launch = launcher(cfg);
    const base = { configured: cfg.configured, running: false, serviceReachable: false, rendererReady: false, bridgeAvailable: false, url: null };
    const ownership = (reachable = false) => ({ canStart: launch.valid && !owned && !booting && !reachable, canStop: !!owned, managed: !!owned });
    if (!cfg.configured) return { ...base, ...ownership(), state: cfg.state, code: cfg.code, reason: cfg.reason };
    const key = cfg.health.href + '\n' + cfg.marker;
    const usable = cache && cache.key === key && cache.result.reachable;
    if (checking && checking.key === key && !usable) await checking.promise;
    const expired = !cache || cache.key !== key || Date.now() - cache.at >= cacheMs;
    if (force || (expired && !usable)) {
      const promise = probe(cfg).then(result => { cache = { key, at: Date.now(), result }; });
      checking = { key, promise }; await promise; if (checking?.promise === promise) checking = null;
    } else if (expired && !checking) {
      // Last answer was good but is due for a re-check: refresh in the background and keep serving meanwhile. A globe
      // loading hundreds of files must not become 503s because the busy server answered the re-check slowly.
      const promise = probe(cfg).then(result => { cache = { key, at: Date.now(), result }; }).finally(() => { if (checking?.promise === promise) checking = null; });
      checking = { key, promise };
    }
    const result = cache.result;
    return { ...base, ...ownership(result.reachable), state: result.reachable ? 'reachable' : booting ? 'starting' : 'unavailable', code: result.code, reason: result.reachable ? result.reason : lastProcessError || result.reason, running: result.reachable, serviceReachable: result.reachable, url: result.reachable ? PUBLIC_PATH + (/.html?$/i.test(cfg.page) ? cfg.page : '') : null, ...(launch.valid ? {} : { startReason: launch.reason }) };
  }

  async function boot() {
    if (booting) return booting;
    const ticket = generation;
    const run = async () => {
      const before = await status(true); if (before.running) return { ...before, success: true };
      const cfg = config(env), launch = launcher(cfg);
      if (!launch.valid || generation !== ticket) return { ...before, success: false, reason: launch.reason || before.reason };
      if (owned) return { ...before, success: false, reason: 'The owned viewer process is not healthy. Stop it before trying again.' };
      lastProcessError = null;
      let child;
      try {
        child = startProcess(launch.file, launch.args, { cwd: launch.cwd, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        owned = child;
        child.stdout?.on('data', () => {}); child.stderr?.on('data', () => {});
        child.once('error', () => { if (owned === child) owned = null; lastProcessError = 'The production viewer launcher failed. Check the configured executable and its installed dependencies.'; });
        child.once('close', () => { if (owned === child) owned = null; cache = null; });
      } catch { lastProcessError = 'The production viewer launcher failed. Check its installation and permissions.'; return { ...before, success: false, reason: lastProcessError }; }
      const deadline = Date.now() + bootTimeout;
      while (Date.now() < deadline && owned === child && generation === ticket && !lastProcessError) {
        const next = await status(true); if (next.running) return { ...next, success: true };
        await delay(options.pollMs ?? 200);
      }
      if (owned === child) child.kill('SIGTERM');
      cache = null;
      return { ...await status(true), state: 'error', success: false, reason: lastProcessError || 'The configured production viewer did not become healthy. Check its build, loopback binding, health path and service logs.' };
    };
    booting = run();
    try { return await booting; } finally { booting = null; }
  }

  async function stop() {
    generation++;
    const child = owned;
    if (!child) return { ...await status(true), success: false, stopped: false, reason: 'Chappa does not own this viewer process. Use its configured service manager; no unrelated process was stopped.' };
    try { child.kill('SIGTERM'); } catch { return { ...await status(true), success: false, stopped: false, reason: 'The owned viewer process could not be stopped.' }; }
    const deadline = Date.now() + stopTimeout;
    while (owned === child && Date.now() < deadline) await delay(options.pollMs ?? 50);
    cache = null;
    return { ...await status(true), success: owned !== child, stopped: owned !== child, ...(owned === child ? { reason: 'The owned viewer process has not stopped yet.' } : {}) };
  }

  async function proxy(req, res) {
    if (!['GET', 'HEAD'].includes(req.method) || req.headers.upgrade) return res.status(405).set('Allow', 'GET, HEAD').json({ error: 'The viewer transport supports read-only assets. An API/websocket bridge must be verified separately.' });
    const cfg = config(env);
    let target;
    try { if (cfg.configured) target = targetURL(cfg.base, req.url); } catch { return res.status(400).json({ error: 'Invalid viewer path.' }); }
    const health = await status();
    if (req.aborted || res.destroyed) return;
    if (!health.running || !target) return res.status(503).json({ error: health.reason, code: health.code });
    let upstream, settled = false, bytes = 0, assetDeadline;
    const fail = message => { if (settled) return; settled = true;clearTimeout(assetDeadline);if (!res.headersSent) { res.removeHeader('Content-Length');res.removeHeader('Content-Encoding');res.status(502).json({ error: message }); } else res.destroy(); };
    try {
      assetDeadline = setTimeout(() => { upstream?.destroy();fail('The viewer request exceeded the transport time limit.'); }, options.assetTimeoutMs ?? 30000);
      const headers = { 'accept-encoding': 'identity' };
      const incomingHop = String(req.headers.connection || '').toLowerCase().split(',').map(name => name.trim());
      for (const name of ['accept', 'accept-language', 'range', 'if-none-match', 'if-modified-since']) if (req.headers[name] && !incomingHop.includes(name)) headers[name] = req.headers[name];
      upstream = request(target, { method: req.method, headers, rejectUnauthorized: true }, response => {
        const code = response.statusCode || 502;
        if (code >= 300 && code < 400 && response.headers.location) {
          let destination;
          try { destination = new URL(response.headers.location, target); } catch {}
          response.destroy();
          if (!destination || destination.origin !== cfg.base.origin || !destination.pathname.startsWith(cfg.base.pathname)) return fail('The viewer redirected outside its configured base path. Check its production public URL.');
          settled = true;clearTimeout(assetDeadline);return res.redirect(code, PUBLIC_PATH + destination.pathname.slice(cfg.base.pathname.length) + destination.search + destination.hash);
        }
        if (Number(response.headers['content-length']) > (options.maxAssetBytes ?? 64 * 1024 * 1024)) { response.destroy(); return fail('The viewer asset exceeds the transport size limit.'); }
        res.status(code);
        const outgoingHop = String(response.headers.connection || '').toLowerCase().split(',').map(name => name.trim());
        for (const name of ['content-type', 'content-length', 'content-encoding', 'etag', 'last-modified', 'accept-ranges', 'content-range', 'vary', 'content-security-policy', 'x-frame-options', 'x-content-type-options']) if (response.headers[name] != null && !outgoingHop.includes(name)) res.setHeader(name, response.headers[name]);
        res.setHeader('Cache-Control', 'no-store');
        response.on('data', chunk => {
          bytes += chunk.length;
          if (bytes > (options.maxAssetBytes ?? 64 * 1024 * 1024)) { response.destroy();upstream.destroy();return fail('The viewer asset exceeds the transport size limit.'); }
          if (!settled && !res.write(chunk)) { response.pause();res.once('drain', () => response.resume()); }
        });
        response.on('error', () => fail('The viewer response was interrupted.'));
        response.on('end', () => { if (!settled) { settled = true;clearTimeout(assetDeadline);res.end(); } });
      });
      upstream.setTimeout(timeout, () => { upstream.destroy(); fail('The viewer request timed out.'); });
      upstream.on('error', () => fail('The configured viewer could not serve this request.'));
      req.on('aborted', () => { clearTimeout(assetDeadline);upstream.destroy(); });res.on('close', () => { clearTimeout(assetDeadline);if (!res.writableEnded) upstream.destroy(); });
      upstream.end();
    } catch { fail('The configured viewer could not serve this request.'); }
  }
  return { status, boot, stop, proxy, close() { generation++; if (owned) owned.kill('SIGTERM'); } };
}
module.exports = { createViewerService, upstreamURL, targetURL, PUBLIC_PATH };
