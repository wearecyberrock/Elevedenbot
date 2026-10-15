'use strict';
/**
 * Quantgent Trader API + live updates.
 *   POST /api/quant/signup | /login | /logout        self-service trader accounts
 *   GET  /api/quant/me                                who am I, plan, Deriv connection
 *   POST /api/quant/connect-deriv                     store a Deriv OAuth token (demo or real)
 *   POST /api/quant/disconnect-deriv
 *   GET  /api/quant/strategies
 *   POST /api/quant/start { strategyId, symbol, risk } | /api/quant/stop | /api/quant/kill
 *   GET  /api/quant/status
 * Socket.IO namespace /quant streams: log, trade, tick, state for the signed-in trader.
 *
 * Demo-first: a user with no connected account, or a free plan, can only trade a Deriv DEMO
 * account. Live (real-money) trading needs plan 'pro' AND a non-virtual connected account.
 */
const express = require('express');
const path = require('path');
const { QuantAccounts } = require('./accounts');
const { DerivClient } = require('./derivClient');
const { TraderEngine } = require('./traderEngine');
const { listStrategies, STRATEGIES } = require('./strategies');

function setupQuantgent(app, io, options = {}) {
  const accounts = options.accounts || new QuantAccounts(options);
  const clientFactory = options.clientFactory || ((opts) => new DerivClient(opts));
  const engines = new Map(); // email -> { engine, client }
  const COOKIE = 'quant_session';

  const json = express.json({ limit: '16kb' });
  const tokenOf = (req) => (String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)) || null;
  const setCookie = (res, token) => res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 24 * 3600 * 1000 });
  const wrap = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
  const need = (req) => { const u = accounts.actor(tokenOf(req)); if (!u) { const e = new Error('Sign in first'); e.status = 401; throw e; } return u; };

  // ---- accounts ----
  app.post('/api/quant/signup', json, wrap((req, res) => { const { token, user } = accounts.signup(req.body.email, req.body.password); setCookie(res, token); res.status(201).json({ user }); }));
  app.post('/api/quant/login', json, wrap((req, res) => { const { token, user } = accounts.login(req.body.email, req.body.password); setCookie(res, token); res.json({ user }); }));
  app.post('/api/quant/logout', wrap((req, res) => { const t = tokenOf(req); if (t) accounts.logout(t); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); }));
  app.get('/api/quant/me', wrap((req, res) => res.json({ user: accounts.public(need(req)) })));
  app.get('/api/quant/strategies', (req, res) => res.json({ strategies: listStrategies(), symbols: SYMBOLS }));

  // ---- Deriv connection ----
  // The page gets the token from Deriv's OAuth redirect (?token1=...&acct1=...&cur1=...) and posts it here.
  app.post('/api/quant/connect-deriv', json, wrap(async (req, res) => {
    const u = need(req);
    const token = String(req.body.token || '').trim();
    // Verify the token with Deriv before storing it.
    const client = clientFactory({ token, appId: process.env.DERIV_APP_ID });
    let info;
    try { info = await client.connect(); } finally { client.close(); }
    accounts.connectDeriv(u.email, { token, loginid: info.loginid, currency: info.currency, isVirtual: info.isVirtual });
    res.json({ user: accounts.public(accounts.actor(tokenOf(req))) });
  }));
  app.post('/api/quant/disconnect-deriv', wrap((req, res) => { const u = need(req); stopEngine(u.email); accounts.disconnectDeriv(u.email); res.json({ ok: true }); }));

  // ---- trading ----
  app.post('/api/quant/start', json, wrap(async (req, res) => {
    const u = need(req);
    if (engines.has(u.email)) throw new Error('Already running. Stop first.');
    const token = accounts.derivToken(u.email);
    if (!token) throw new Error('Connect a Deriv account first.');
    const strategyId = String(req.body.strategyId || '');
    if (!STRATEGIES[strategyId]) throw new Error('Pick a strategy.');
    const symbol = SYMBOLS.find(s => s.id === req.body.symbol)?.id || 'R_100';

    const client = clientFactory({ token, appId: process.env.DERIV_APP_ID });
    const info = await client.connect();
    // Safety gate: real-money trading needs plan 'pro'; everyone else is demo-only.
    if (!info.isVirtual && u.plan !== 'pro') { client.close(); throw new Error('Live trading needs the Pro plan. Connect a demo account to try it free.'); }
    const risk = sanitizeRisk(req.body.risk);
    const engine = new TraderEngine({ client, strategyId, symbol, risk });
    for (const ev of ['log', 'trade', 'tick', 'state']) engine.on(ev, (data) => io.of('/quant').to(u.email).emit(ev, data));
    engines.set(u.email, { engine, client });
    await engine.start();
    res.json({ status: engine.status() });
  }));
  app.post('/api/quant/stop', wrap(async (req, res) => { const u = need(req); await stopEngine(u.email); res.json({ ok: true }); }));
  app.post('/api/quant/kill', json, wrap((req, res) => { const u = need(req); const e = engines.get(u.email); if (e) e.engine.setKillSwitch(req.body.on !== false); res.json({ ok: true }); }));
  app.get('/api/quant/status', wrap((req, res) => { const u = need(req); const e = engines.get(u.email); res.json({ running: !!e, status: e ? e.engine.status() : null }); }));

  async function stopEngine(email) { const e = engines.get(email); if (!e) return; engines.delete(email); try { await e.engine.stop(); } catch {} e.client.close(); }

  // Socket.IO: a trader joins a room named by their email so they only get their own events.
  io.of('/quant').on('connection', (socket) => {
    const u = accounts.actor(tokenOf(socket.request));
    if (!u) return socket.disconnect(true);
    socket.join(u.email);
    const e = engines.get(u.email); if (e) socket.emit('state', e.engine.status());
  });

  app.get('/quantgent/trader', (req, res) => res.sendFile(path.join(__dirname, 'public', 'trader.html')));
  return { accounts, engines };
}

const SYMBOLS = [
  { id: 'R_10', name: 'Volatility 10' }, { id: 'R_25', name: 'Volatility 25' }, { id: 'R_50', name: 'Volatility 50' },
  { id: 'R_75', name: 'Volatility 75' }, { id: 'R_100', name: 'Volatility 100' }
];
function sanitizeRisk(r = {}) {
  const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
  return { maxStakePctPerTrade: clamp(r.maxStakePctPerTrade, 0.1, 10, 2), dailyLossLimitPct: clamp(r.dailyLossLimitPct, 1, 50, 10),
    maxTradesPerDay: clamp(r.maxTradesPerDay, 1, 1000, 100), maxConsecutiveLosses: clamp(r.maxConsecutiveLosses, 1, 20, 5), coolOffMinutes: clamp(r.coolOffMinutes, 1, 240, 15) };
}
module.exports = { setupQuantgent, SYMBOLS, sanitizeRisk };
