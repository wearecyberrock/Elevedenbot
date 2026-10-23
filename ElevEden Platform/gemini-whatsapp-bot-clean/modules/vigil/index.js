'use strict';
// Vigil, the security agent, as Eden sees it: Chappa defence checks, a risk rating, WhatsApp updates and the owner's approvals.
// Off unless VIGIL_ENABLED=true. Read docs/VIGIL.md before turning it on.
//
// What this module can do:   run Chappa's read-only defence check, rate findings, message the owner, record approvals.
// What it never does:        change the server, the firewall, SSH, secrets or Eden's own code.
const http = require('http');
const path = require('path');
const { createStore } = require('./store');
const { createNotifier } = require('./notifier');
const { createApprovals } = require('./approvals');
const { createService } = require('./service');
const { buildTools, createMcpHandler, createMcpHttp, readJsonBody } = require('./mcp');
const { modesFromEnv } = require('./riskRating');

const on = (v) => /^(1|true|yes|on)$/i.test(String(v || ''));
const digits = (p) => String(p || '').replace(/[^0-9]/g, '');
const WILDCARD_HOSTS = new Set(['', '0.0.0.0', '::', '*', '[::]']);

function parseListen(value) {
  const text = value === undefined || value === '' ? '127.0.0.1:3979' : String(value).trim();
  const bracketed = text.startsWith('[');
  const m = (bracketed ? /^\[([^\]]+)\]:(\d{1,5})$/ : /^([^:]+):(\d{1,5})$/).exec(text);
  if (!m) return null;
  const host = m[1], port = Number(m[2]), family = require('net').isIP(host);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !family || (bracketed && family !== 6)) return null;
  if (family === 4) {
    const [a,b] = host.split('.').map(Number);
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ? {host,port} : null;
  }
  // Only IPv6 loopback or unique-local literals; never DNS names, wildcards,
  // public/link-local addresses or IPv4-mapped spellings.
  const expandedLoopback = /^(?:0*:){7}0*1$/i.test(host);
  return host === '::1' || expandedLoopback || /^f[cd][0-9a-f]{2}:/i.test(host) ? {host,port} : null;
}

function build({ repoRoot, env = process.env, send, now = Date.now, runAudit, spawnFn, dataDir }) {
  const modes = modesFromEnv(env);
  const store = createStore(dataDir || path.join(repoRoot, 'data', 'vigil'), { now });
  const recipients = () => (env.VIGIL_ALERT_PHONES || env.ADMIN_PHONES || env.ADMIN_PHONE || '').split(',').map(digits).filter(Boolean);
  const notifier = createNotifier({ send, recipients, store, modes, now });
  const approvals = createApprovals({ store, modes, now });
  const service = createService({ repoRoot, store, notifier, approvals, modes, now, runAudit, spawnFn });
  const tools = buildTools({ service, approvals, notifier, modes, store });
  const handle = createMcpHandler({ tools });
  return { modes, store, notifier, approvals, service, tools, handle, recipients };
}

function mount(app, { bridge, repoRoot, env = process.env, log = () => {}, now = Date.now } = {}) {
  if (!on(env.VIGIL_ENABLED)) { log('[Vigil] off (set VIGIL_ENABLED=true to turn it on)', '#94a3b8'); return null; }
  const v = build({ repoRoot, env, send: (phone, text) => bridge.sendTextMessage(phone, text), now });
  const { modes } = v;

  // Owner's WhatsApp replies ("approve V-3", "vigil pending"): the bridge only calls this for the verified owner.
  bridge.vigilHook = (text) => v.approvals.handleOwnerText(text);

  // Administrator-only endpoints (the access layer already limits /api/vigil/ to administrators; this checks again).
  const admin = (req, res, next) => (req.actor && req.actor.role === 'admin' ? next() : res.status(403).json({ error: 'Administrator access required.' }));
  app.get('/api/vigil/status', admin, (req, res) => res.json({ enabled: true, ...v.service.status(), recipients: v.recipients().length, mcp: mcpInfo }));
  app.post('/api/vigil/audit/run', admin, async (req, res) => { try { res.json(await v.service.runCycle({ source: 'dashboard' })); } catch (e) { res.status(500).json({ error: e.message }); } });
  app.get('/api/vigil/approvals', admin, (req, res) => res.json({ approvals: v.approvals.list(req.query.status ? String(req.query.status) : undefined) }));
  app.post('/api/vigil/approvals/:id/decision', admin, async (req, res) => {
    let body; try { body = await readJsonBody(req, 2048); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
    const decision = String((body && body.decision) || '');
    if (!/^(approve|deny)$/i.test(decision)) return res.status(400).json({ error: 'decision must be "approve" or "deny"' });
    const r = v.approvals.decide(req.params.id, decision, `dashboard:${req.actor.username || 'admin'}`);
    res.status(r.ok ? 200 : r.error === 'not-found' ? 404 : 409).json(r);
  });

  // The tool endpoint for Vigil's agents: its own listener, a private address, a bearer token. Never on Eden's public port.
  let mcpInfo = { listening: false, why: 'not started' };
  const token = String(env.VIGIL_MCP_TOKEN || '');
  const listen = parseListen(env.VIGIL_MCP_LISTEN);
  let server = null;
  if (token.length < 32) mcpInfo.why = 'VIGIL_MCP_TOKEN must be set (32+ characters)';
  else if (!listen || WILDCARD_HOSTS.has(listen.host)) mcpInfo.why = 'VIGIL_MCP_LISTEN must be a specific private address (not 0.0.0.0)';
  else {
    server = http.createServer(createMcpHttp({ token, handle: v.handle, now }).serve);
    server.on('error', (e) => { mcpInfo = { listening: false, why: e.message }; log(`[Vigil] tool endpoint failed: ${e.message}`, '#ef4444'); });
    server.listen(listen.port, listen.host, () => { mcpInfo = { listening: true, address: `${listen.host}:${listen.port}` }; log(`[Vigil] tool endpoint on ${listen.host}:${listen.port}`, '#38bdf8'); });
  }
  if (!mcpInfo.listening && mcpInfo.why !== 'not started') log(`[Vigil] tool endpoint off: ${mcpInfo.why}`, '#f59e0b');

  // The schedule: a check every VIGIL_AUDIT_MINUTES (default 30), a daily report, one hello per restart (at most every 6 hours).
  const minutes = Math.min(1440, Math.max(5, Number(env.VIGIL_AUDIT_MINUTES) || 30));
  const digestMs = Math.min(168, Math.max(1, Number(env.VIGIL_DIGEST_HOURS) || 24)) * 3600e3;
  const tick = async () => {
    try {
      await v.service.runCycle({ source: 'schedule' });
      if (now() - (v.store.state.lastDigestAt || 0) >= digestMs) await v.service.sendDigest();
    } catch (e) { v.store.audit('cycle_error', { error: String(e.message).slice(0, 120) }); }
  };
  const first = setTimeout(async () => {
    try {
      if (now() - (v.store.state.lastStartupAt || 0) > 6 * 3600e3) {
        v.store.state.lastStartupAt = now(); v.store.save();
        await v.notifier.notifyText(`Defence is on. Checking every ${minutes} min. Auto-response ${modes.autoResponse ? 'on' : 'off'}, force-approval ${modes.forceApproval ? 'on' : 'off'}, dry-run ${modes.dryRun ? 'on' : 'off'}. Reply "vigil pending" any time.`, { kind: 'startup' });
      }
    } catch {}
    tick();
  }, 60 * 1000);
  const timer = setInterval(tick, minutes * 60e3);
  first.unref?.(); timer.unref?.();
  log(`[Vigil] on: every ${minutes} min, auto-response ${modes.autoResponse}, force-approval ${modes.forceApproval}, dry-run ${modes.dryRun}`, '#22c55e');

  return { ...v, close() { clearTimeout(first); clearInterval(timer); server?.close(); } };
}

module.exports = { mount, build, parseListen };
