'use strict';
// The tool belt Vigil's agents get, spoken as MCP (JSON-RPC 2.0 over HTTP POST, the "streamable HTTP" shape Vigil already supports).
// Every tool is read-only, a rating, a WhatsApp note or an approval request. None of them changes the server.
const crypto = require('crypto');
const { rateFinding, decide, TIERS } = require('./riskRating');
const { fingerprint } = require('./findings');

const MAX_BODY = 64 * 1024;
const RATE_PER_MIN = 60;
const s = (v, n) => String(v == null ? '' : v).slice(0, n);

const FINDING_PROPS = {
  title: { type: 'string', description: 'One line: what was found or what you want to do.' },
  severity: { type: 'string', enum: ['info', 'low', 'medium', 'high', 'critical'] },
  confidence: { type: 'number', minimum: 0, maximum: 1, description: 'How sure you are, 0 to 1.' },
  asset: { type: 'string', enum: ['low', 'normal', 'high', 'protected'], description: 'protected = secrets, customer data, SSH, the Eden service.' },
  exposure: { type: 'string', enum: ['none', 'internal', 'public'] },
  action_kind: { type: 'string', description: 'e.g. read_only, block_ip, change_firewall, stop_service, modify_env, isolate_host.' },
  read_only: { type: 'boolean', description: 'true only if the action changes nothing.' },
  reversibility: { type: 'string', enum: ['readonly', 'reversible', 'hard', 'irreversible'] },
  protected_asset: { type: 'boolean' },
  recommended: { type: 'string', description: 'The exact action you propose, in plain words.' },
  summary: { type: 'string' },
};

const toInput = (a = {}) => ({ severity: a.severity, confidence: a.confidence, asset: a.asset, exposure: a.exposure,
  action: { kind: a.action_kind, readOnly: a.read_only === true, reversibility: a.reversibility, protectedAsset: a.protected_asset === true } });

// Validate before coercion or truncation. Only bounded primitive semantic fields
// are accepted, so canonicalisation cannot hide cycles, nested commands or NaN.
function approvalPayload(a) {
  if (!a || Object.getPrototypeOf(a) !== Object.prototype) throw new Error('Invalid approval payload');
  const out = {};
  for (const key of Object.keys(a).sort()) {
    const spec = FINDING_PROPS[key];
    const value = a[key];
    if (!Object.hasOwn(FINDING_PROPS, key) || !spec || typeof value !== spec.type ||
        (spec.type === 'string' && value.length > 4096) ||
        (spec.type === 'number' && (!Number.isFinite(value) || value < 0 || value > 1)) ||
        (spec.enum && !spec.enum.includes(value))) throw new Error('Invalid approval field');
    out[key] = value;
  }
  for (const key of ['title', 'severity', 'confidence', 'recommended']) if (!Object.hasOwn(out, key)) throw new Error('Invalid approval: missing field');
  return out;
}

function buildTools({ service, approvals, notifier, modes, store }) {
  const rated = (a) => { const rating = rateFinding(toInput(a)); return { rating, decision: decide(rating, modes) }; };
  const brief = (rating, decision) => ({ score: rating.score, tier: rating.tier, needs_human: decision.needsHuman, proceed: decision.proceed, dry_run: decision.dryRun, reasons: decision.reasons });
  return [
    { name: 'defense_audit', description: 'Run the Chappa defence check on this server now (read-only). Returns the host score and every finding with its 0-100 rating and whether a person must approve. Alerts the owner on WhatsApp for anything MEDIUM or above.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => service.runCycle({ source: 'vigil' }) },
    { name: 'defense_status', description: 'Current safety modes (auto-response, force-approval, dry-run), the last audit and the approvals waiting for the owner.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => service.status() },
    { name: 'rate_finding', description: 'Rate a finding or a planned action from 0 to 100 and learn whether a person must approve it. Call this before any response action.',
      inputSchema: { type: 'object', properties: FINDING_PROPS, required: ['title', 'severity', 'confidence'], additionalProperties: false },
      run: async (a) => { const { rating, decision } = rated(a); return { title: s(a.title, 160), ...brief(rating, decision), tiers: TIERS }; } },
    { name: 'request_approval', description: 'Ask the owner to approve an action that changes the server. Rates it first. If a person must decide, it is sent to the owner on WhatsApp and you get an id. Act only when proceed is true; poll check_approval.',
      inputSchema: { type: 'object', properties: FINDING_PROPS, required: ['title', 'severity', 'confidence', 'recommended'], additionalProperties: false },
      run: async (a) => {
        a = approvalPayload(a);
        const { rating, decision } = rated(a);
        if (!decision.needsHuman) { store.audit('agent_action_cleared', { title: s(a.title, 120), tier: rating.tier, proceed: decision.proceed }); return { ...brief(rating, decision), status: 'not-needed' }; }
        const action = toInput(a).action;
        const fp = crypto.createHash('sha256').update(JSON.stringify(a)).digest('hex');
        const approval = approvals.request({ title: s(a.title, 160), summary: s(a.summary, 400), recommended: s(a.recommended, 300), rating: { score: rating.score, tier: rating.tier }, decision, action, fingerprint: fp, scope: a });
        const f = { title: s(a.title, 160), detail: s(a.summary, 300), recommended: s(a.recommended, 300), rating: { score: rating.score, tier: rating.tier, reasons: rating.reasons }, decision };
        const sent = approval.reused ? { sent: false, why: 'already-asked' } : await notifier.deliver(notifier.formatFinding(f, approval), { critical: rating.tier === 'CRITICAL', kind: 'approval' });
        const cur = approvals.get(approval.id) || { status: 'pending', proceed: false };
        return { ...brief(rating, decision), proceed: cur.proceed, status: cur.status, approval_id: approval.id, owner_notified: sent.sent, note: 'Do not act until proceed is true.' };
      } },
    { name: 'check_approval', description: 'Read status without consuming. To obtain a one-use proceed grant, pass consume:true and the exact fingerprint after checking scope. Approved records expire at expiresAt; dry-run never grants execution.',
      inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'e.g. V-12' }, consume: { type: 'boolean' }, fingerprint: { type: 'string' } }, required: ['id'], additionalProperties: false },
      run: async (a) => (a.consume === true ? approvals.consume(s(a.id, 12), a.fingerprint) : approvals.get(s(a.id, 12))) || { status: 'not-found', proceed: false } },
    { name: 'notify_owner', description: 'Tell the owner what you did or found. level "alert" is sent on WhatsApp now (limited and de-duplicated); "info" goes into the daily report. Never put secrets in the message.',
      inputSchema: { type: 'object', properties: { message: { type: 'string' }, level: { type: 'string', enum: ['info', 'alert'] } }, required: ['message'], additionalProperties: false },
      run: async (a) => {
        if (a.level === 'alert') { const r = await notifier.notifyText(s(a.message, 600), { kind: 'agent' }); return { sent: r.sent, why: r.why }; }
        service.addNote(s(a.message, 200)); return { sent: false, why: 'queued-for-daily-report' };
      } },
  ];
}

function createMcpHandler({ tools, serverInfo = { name: 'eden-defense', version: '1.0.0' } }) {
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
  const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  async function one(msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.method !== 'string') return err(msg && msg.id !== undefined ? msg.id : null, -32600, 'Invalid request');
    const { id, method, params } = msg;
    const note = id === undefined;
    switch (method) {
      case 'initialize': return ok(id, { protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26', capabilities: { tools: { listChanged: false } }, serverInfo });
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const tool = tools.find((t) => t.name === params?.name);
        if (!tool) return err(id, -32602, 'Unknown tool');
        try { return ok(id, { content: [{ type: 'text', text: JSON.stringify(await tool.run(params.arguments || {})) }], isError: false }); }
        catch (e) { return ok(id, { content: [{ type: 'text', text: JSON.stringify({ error: s(e.message, 200) }) }], isError: true }); }
      }
      default: return note || method.startsWith('notifications/') ? null : err(id, -32601, 'Method not found');
    }
  }
  return async function handle(body) {
    if (Array.isArray(body)) { const out = (await Promise.all(body.slice(0, 20).map(one))).filter(Boolean); return out.length ? out : null; }
    return one(body);
  };
}

// Reads a small JSON body from a plain Node request (no framework needed). Resolves {} for an empty body, rejects on junk or too much.
function readJsonBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    if (req.readableEnded || (req.complete && req.readable === false)) return resolve(req.body || {});
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const t = Buffer.concat(chunks).toString('utf8'); resolve(t.trim() ? JSON.parse(t) : {}); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// Token-guarded endpoint. Direct connections only (a proxied request carries forwarding headers), 60 requests a minute.
// respond() is the pure decision; serve() is the thin Node http wrapper around it.
function createMcpHttp({ token, handle, now = Date.now }) {
  const digest = (v) => crypto.createHash('sha256').update(String(v)).digest();
  const expected = digest(token);
  let windowStart = 0, count = 0;
  // The checks that need no body: method, direct connection, token. Returns a refusal, or null when the caller may continue.
  function refuse(method, headers = {}) {
    if (method !== 'POST') return { status: 405, headers: { Allow: 'POST' }, json: { error: 'POST only' } };
    if (headers['x-forwarded-for'] || headers.forwarded || headers['x-real-ip']) return { status: 403, json: { error: 'direct connections only' } };
    const m = /^Bearer (.+)$/.exec(headers.authorization || '');
    if (!m || !crypto.timingSafeEqual(digest(m[1]), expected)) return { status: 401, json: { error: 'unauthorized' } };
    return null;
  }
  async function respond({ method, headers = {}, body }) {
    const no = refuse(method, headers);
    if (no) return no;
    if (now() - windowStart > 60000) { windowStart = now(); count = 0; }
    if (++count > RATE_PER_MIN) return { status: 429, json: { error: 'slow down' } };
    try {
      const out = await handle(body);
      return out === null ? { status: 202 } : { status: 200, json: out };
    } catch { return { status: 500, json: { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } } }; }
  }
  async function serve(req, res) {
    const send = (r) => { const text = r.json === undefined ? '' : JSON.stringify(r.json); res.writeHead(r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(r.headers || {}) }); res.end(text); };
    const url = String(req.url || '').split('?')[0];
    if (url !== '/mcp') return send({ status: 404, json: { error: 'not found' } });
    // Check the token before reading the body, so strangers cannot make us buffer anything.
    const early = refuse(req.method, req.headers);
    if (early) return send(early);
    let body;
    try { body = await readJsonBody(req); } catch (e) { return send({ status: e.status || 400, json: { error: e.message } }); }
    return send(await respond({ method: req.method, headers: req.headers, body }));
  }
  return { respond, serve };
}

module.exports = { buildTools, createMcpHandler, createMcpHttp, readJsonBody, MAX_BODY, RATE_PER_MIN };
