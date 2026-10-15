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
const { TradingStateStore } = require('./tradingState');
const { backtest } = require('./backtest');
const { registerWorkstation } = require('./workstationRoutes');

function setupQuantgent(app, io, options = {}) {
  const accounts = options.accounts || new QuantAccounts(options);
  const clientFactory = options.clientFactory || ((opts) => new DerivClient(opts));
  const engines = new Map(); // email -> { engine, client }
  const stateStore = options.stateStore || new TradingStateStore(path.join(accounts.dir, 'trading-state'));
  const researchRuns = new Map();
  const operationLocks = new Set();
  const loginAttempts = new Map();
  const COOKIE = 'quant_session';

  const json = express.json({ limit: '16kb' });
  const tokenOf = (req) => (String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)) || null;
  const setCookie = (res, token) => res.cookie(COOKIE, token, { httpOnly: true, secure:!!res.req.secure || res.req.get('x-forwarded-proto') === 'https', sameSite: 'lax', path: '/', maxAge: 7 * 24 * 3600 * 1000 });
  const wrap = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
  const need = (req) => { const u = accounts.actor(tokenOf(req)); if (!u) { const e = new Error('Sign in first'); e.status = 401; throw e; } return u; };
  const authLimit = (req, res, next) => {
    const now=Date.now(), key=req.ip, entry=loginAttempts.get(key);
    if(!entry||now-entry.at>60000)loginAttempts.set(key,{at:now,count:1});
    else if(++entry.count>20)return res.status(429).json({error:'Too many sign-in attempts. Try again in a minute.'});
    if(loginAttempts.size>2000)for(const[k,v]of loginAttempts)if(now-v.at>60000)loginAttempts.delete(k);
    next();
  };

  // ---- accounts ----
  app.post('/api/quant/signup', authLimit, json, wrap((req, res) => { const { token, user } = accounts.signup(req.body.email, req.body.password); setCookie(res, token); res.status(201).json({ user }); }));
  app.post('/api/quant/login', authLimit, json, wrap((req, res) => { const { token, user } = accounts.login(req.body.email, req.body.password); setCookie(res, token); res.json({ user }); }));
  app.post('/api/quant/logout', wrap((req, res) => { const t = tokenOf(req); if (t) accounts.logout(t); res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); }));
  app.get('/api/quant/me', wrap((req, res) => res.json({ user: accounts.public(need(req)) })));
  app.get('/api/quant/strategies', (req, res) => res.json({ strategies: listStrategies(), symbols: SYMBOLS }));
  app.post('/api/quant/backtest', express.json({ limit: '256kb' }), wrap((req, res) => {
    const u = need(req), now = Date.now(), last = researchRuns.get(u.email);
    if (last && now - last < 2000) { const e = new Error('Wait two seconds between research runs.'); e.status = 429; throw e; }
    researchRuns.set(u.email, now);
    res.json(backtest({ ...req.body, risk: sanitizeRisk(req.body.risk) }));
  }));

  // ---- Deriv connection ----
  // The page gets the token from Deriv's OAuth redirect (?token1=...&acct1=...&cur1=...) and posts it here.
  app.post('/api/quant/connect-deriv', json, wrap(async (req, res) => {
    const u = need(req);
    if (engines.has(u.email) || operationLocks.has(u.email)) throw new Error('Stop the current session before changing broker accounts.');
    const token = String(req.body.token || '').trim();
    // Verify the token with Deriv before storing it.
    const appId = req.body.appId || u.appId || process.env.DERIV_APP_ID;
    if (appId !== undefined && !/^\d{1,12}$/.test(String(appId))) throw new Error('Use your numeric Deriv application ID.');
    const client = clientFactory({ token, appId });
    let info;
    try { info = await client.connect(); } finally { client.close(); }
    accounts.connectDeriv(u.email, { token, loginid: info.loginid, currency: info.currency, isVirtual: info.isVirtual, appId });
    res.json({ user: accounts.public(accounts.actor(tokenOf(req))) });
  }));
  app.post('/api/quant/disconnect-deriv', wrap(async (req, res) => { const u = need(req); if(operationLocks.has(u.email))throw new Error('Account reconciliation is in progress.'); await stopEngine(u.email); accounts.disconnectDeriv(u.email); res.json({ ok: true }); }));

  // ---- trading ----
  app.post('/api/quant/start', json, wrap(async (req, res) => { const entry = await startSession(need(req), req.body); res.json({status:entry.engine.status()}); }));

  async function startSession(u, config) {
    if (operationLocks.has(u.email)) throw new Error('Account reconciliation is in progress.');
    if (engines.has(u.email)) throw new Error('Already running. Stop first.');
    const token = accounts.derivToken(u.email);
    if (!token) throw new Error('Connect a Deriv account first.');
    const strategyId = String(config.strategyId || '');
    if (!Object.hasOwn(STRATEGIES, strategyId)) throw new Error('Pick a strategy.');
    const symbol = SYMBOLS.find(s => s.id === config.symbol)?.id || 'R_100';

    const client = clientFactory({ token, appId: u.deriv?.appId || process.env.DERIV_APP_ID });
    // Reserve the slot BEFORE the first await: two concurrent starts cannot create orphan traders.
    const entry = { client, engine: null, starting: true, cancelled: false };
    engines.set(u.email, entry);
    try {
      const info = await client.connect();
      if (entry.cancelled) throw new Error('Start was cancelled.');
      if(!['USD','EUR','GBP','AUD'].includes(info.currency))throw new Error('Execution currently supports USD, EUR, GBP and AUD accounts with cent-based stakes. Crypto account precision is not implemented.');
      // Safety gate: real-money trading needs plan 'pro'; everyone else is demo-only.
      if (!info.isVirtual && u.plan !== 'pro' && !u.liveApproved) { client.close(); throw new Error('Live trading needs the Pro plan or administrator approval. Connect a demo account to try it free.'); }
      if (!info.isVirtual && config.liveConfirmation !== info.loginid) throw new Error('Confirm the exact live account ID before trading real money.');
      if (!info.isVirtual && STRATEGIES[strategyId].demoOnly) throw new Error('This baseline strategy is demo-only.');
      const risk = sanitizeRisk(config.risk);
      const state = stateStore.load(u.email, info.loginid);
      if(config.adaptiveRisk!==undefined&&typeof config.adaptiveRisk!=='boolean')throw new Error('Adaptive risk must be true or false.');
      const engine = new TraderEngine({ client, strategyId, symbol, risk, state, mode:config.mode || 'auto', adaptiveRisk:config.adaptiveRisk===true,
        persist: value => stateStore.save(u.email, info.loginid, value) });
      entry.engine = engine;
      for (const ev of ['log', 'trade', 'tick', 'state']) engine.on(ev, (data) => io.of('/quant').to(u.email).emit(ev, data));
      await engine.start();
      if (entry.cancelled) throw new Error('Start was cancelled.');
      entry.starting = false;
      return entry;
    } catch (e) {
      entry.cancelled = true;
      if (entry.engine) await entry.engine.stop();
      client.close();
      if (engines.get(u.email) === entry) engines.delete(u.email);
      throw e;
    }
  }
  app.post('/api/quant/stop', wrap(async (req, res) => { const u = need(req); await stopEngine(u.email); res.json({ ok: true }); }));
  app.post('/api/quant/kill', json, wrap(async (req, res) => {
    const u = need(req), entry = engines.get(u.email), on = req.body.on !== false;
    if (entry?.engine) entry.engine.setKillSwitch(on);
    else {
      if (entry && on) await stopEngine(u.email);
      if (u.deriv?.loginid) {
        const state = stateStore.load(u.email, u.deriv.loginid);
        if (state) { state.risk.killSwitch = on; stateStore.save(u.email, u.deriv.loginid, state); }
      }
    }
    res.json({ ok: true });
  }));
  app.get('/api/quant/status', wrap((req, res) => { const u = need(req); const e = engines.get(u.email); res.json({ running: !!e?.engine?.running, starting: !!e?.starting, status: e?.engine ? e.engine.status() : null }); }));

  async function stopEngine(email) {
    const e = engines.get(email); if (!e) return;
    e.cancelled = true;
    const cleanup = () => { e.client.close(); if (engines.get(email) === e) engines.delete(email); };
    if (!e.engine) { cleanup(); return; }
    await e.engine.stop();
    // Keep the account slot and socket until a submitted contract settles. Stop never sells it.
    if (e.engine.currentTrade) e.engine.currentTrade.finally(cleanup).catch(() => {}); else cleanup();
  }

  // Socket.IO: a trader joins a room named by their email so they only get their own events.
  io.of('/quant').on('connection', (socket) => {
    const u = accounts.actor(tokenOf(socket.request));
    if (!u) return socket.disconnect(true);
    socket.join(u.email);
    const e = engines.get(u.email); if (e?.engine) socket.emit('state', e.engine.status());
  });

  registerWorkstation(app, { accounts, engines, stateStore, clientFactory, need, wrap, startSession, stopEngine, sanitizeRisk, options, operationLocks });

  app.get('/quantgent/trader', (req, res) => res.sendFile(path.join(__dirname, 'public', 'trader.html')));
  return { accounts, engines };
}

const SYMBOLS = [
  { id: 'R_10', name: 'Volatility 10' }, { id: 'R_25', name: 'Volatility 25' }, { id: 'R_50', name: 'Volatility 50' },
  { id: 'R_75', name: 'Volatility 75' }, { id: 'R_100', name: 'Volatility 100' }
];
function sanitizeRisk(r = {}) {
  if(!r||typeof r!=='object'||Array.isArray(r))throw new Error('Risk settings must be an object.');
  const clamp = (v, lo, hi, d) => { if(v===undefined)return d; const n = Number(v); if(v===null||v===''||!Number.isFinite(n)||n<lo||n>hi)throw new Error('Risk value must be between '+lo+' and '+hi+'.'); return n; };
  for(const key of ['maxTradesPerDay','maxConsecutiveLosses'])if(r[key]!==undefined&&!Number.isInteger(Number(r[key])))throw new Error(key+' must be a whole number.');
  return { maxStakePctPerTrade: clamp(r.maxStakePctPerTrade, 0.1, 10, 2), dailyLossLimitPct: clamp(r.dailyLossLimitPct, 1, 50, 10),
    maxDrawdownPct: clamp(r.maxDrawdownPct, 1, 50, 15), tradeCooldownSeconds: clamp(r.tradeCooldownSeconds, 0, 3600, 2),
    maxTradesPerDay: Math.floor(clamp(r.maxTradesPerDay, 1, 1000, 100)), maxConsecutiveLosses: Math.floor(clamp(r.maxConsecutiveLosses, 1, 20, 5)), coolOffMinutes: clamp(r.coolOffMinutes, 1, 240, 15) };
}
module.exports = { setupQuantgent, SYMBOLS, sanitizeRisk };
