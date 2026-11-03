'use strict';
// Quantgent Trader: Deriv WebSocket client (against a fake Deriv server), the trader engine's
// honest stats + risk controls, trader accounts, and the signup→connect→trade routes.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const http = require('http'), express = require('express');
const { WebSocketServer } = require('ws');
const { DerivClient } = require('../modules/quantgent/derivClient');
const { TraderEngine } = require('../modules/quantgent/traderEngine');
const { QuantAccounts } = require('../modules/quantgent/accounts');
const { setupQuantgent } = require('../modules/quantgent/quantRoutes');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A fake Deriv WebSocket server: authorize, balance, tick stream, proposal, buy, settle.
function fakeDeriv({ prices = [], outcomes = [] } = {}) {
  const wss = new WebSocketServer({ port: 0 });
  let n = 0, oi = 0;
  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const m = JSON.parse(raw); const reply = (o) => ws.send(JSON.stringify({ ...o, req_id: m.req_id }));
      if (m.authorize) return reply({ authorize: { loginid: 'VRTC123', currency: 'USD', balance: 1000, is_virtual: 1, fullname: 'Demo Trader' } });
      if (m.balance) return reply({ balance: { balance: 1000, currency: 'USD', loginid: 'VRTC123' } });
      if (m.ticks) { const id = 'ticks1'; reply({ subscription: { id }, tick: { symbol: m.ticks, quote: prices[0], epoch: 1, pip_size: 2 } }); let i = 1; const t = setInterval(() => { if (i >= prices.length || ws.readyState !== 1) return clearInterval(t); ws.send(JSON.stringify({ subscription: { id }, tick: { symbol: m.ticks, quote: prices[i++], epoch: 1 + i, pip_size: 2 } })); }, 5); return; }
      if (m.proposal) return reply({ proposal: { id: 'prop' + (++n), ask_price: m.amount, payout: +(m.amount * 1.95).toFixed(2), spot: prices.at(-1) || 100 } });
      if (m.buy) { const stake = Number(String(m.buy).replace('prop', '')) ? 1 : 1; return reply({ buy: { contract_id: 10000 + n, buy_price: m.price, payout: +(m.price * 1.95).toFixed(2), transaction_id: 1000 + n, longcode: 'Win payout if...' } }); }
      if (m.proposal_open_contract) { const win = outcomes[oi++] ?? true; const profit = win ? 0.95 : -1; return reply({ subscription: { id: 'poc' + n }, proposal_open_contract: { contract_id: m.proposal_open_contract === 1 ? (10000 + n) : m.contract_id, is_sold: 1, status: win ? 'won' : 'lost', profit, payout: win ? 1.95 : 0, entry_spot: 100, exit_spot: win ? 101 : 99 } }); }
      if (m.forget) return reply({ forget: 1 });
    });
  });
  return { url: 'ws://127.0.0.1:' + wss.address().port, close: () => wss.close() };
}

// A stub Deriv client for engine/route tests: lets us drive ticks and scripted outcomes directly.
function stubClient({ outcomes = [], balance = 100, isVirtual = true } = {}) {
  let oi = 0, onTick = null;
  return {
    authorized: { loginid: 'VRTC1', currency: 'USD', balance, isVirtual, name: 'Stub' },
    connect: async () => ({ loginid: 'VRTC1', currency: 'USD', balance, isVirtual, name: 'Stub' }),
    marketStatus: async()=>({siteStatus:'up',available:true,checkedAt:Date.now()}),
    balance: async () => ({ balance, currency: 'USD', loginid: 'VRTC1' }),
    subscribeTicks: async (sym, cb) => { onTick = cb; return async () => { onTick = null; }; },
    proposal: async ({ amount }) => ({ id: 'p', ask: amount, payout: amount * 1.95, spot: 100 }),
    buyAndSettle: async ({ maxPrice }) => { const win = outcomes[oi++] ?? true; return { contractId: 'c', buyPrice: maxPrice, payout: win ? maxPrice * 1.95 : 0, profit: win ? +(maxPrice * 0.95).toFixed(2) : -maxPrice, status: win ? 'won' : 'lost' }; },
    close: () => {},
    feed: (price) => onTick && onTick({ quote: price })
  };
}

async function main() {
  // ---- 1. Deriv WebSocket client against a fake Deriv server ----
  const prices = [100.11, 100.13, 100.20, 100.22, 100.24, 100.26, 100.28, 100.30];
  const srv = fakeDeriv({ prices, outcomes: [true] });
  const client = new DerivClient({ token: 'demo-token-123', appId: '1089', accountId: 'VRTC123', wsFactory: () => new (require('ws'))(srv.url), fetch: async (url) => ({ ok: true, json: async () => url.endsWith('/otp') ? {data:{url:'wss://api.derivws.com/trading/v1/options/ws/demo?otp=test'}} : {data:[{account_id:'VRTC123',account_type:'demo',status:'active',currency:'USD',balance:1000}]} }) });
  const auth = await client.connect();
  assert.equal(auth.loginid, 'VRTC123'); assert.equal(auth.isVirtual, true); assert.equal(auth.balance, 1000);
  const got = []; const stop = await client.subscribeTicks('R_100', t => got.push(t.quote));
  await sleep(80); await stop();
  assert(got.length >= 3 && got[0] === 100.11, 'ticks streamed');
  const prop = await client.proposal({ type: 'CALL', amount: 1, symbol: 'R_100', duration: 5 });
  assert(prop.id && prop.payout > 1);
  const settled = await client.buyAndSettle({ proposalId: prop.id, maxPrice: prop.ask });
  assert.equal(settled.status, 'won'); assert.equal(settled.profit, 0.95);
  client.close(); srv.close();
  console.log('  1. Deriv WS fixture: PAT/OTP, tick stream, proposal, buy-and-settle ✓');

  // ---- 2. Engine honest stats + risk auto-stop ----
  const c2 = stubClient({ outcomes: [true, false, true, false, false], balance: 100 });
  const engine = new TraderEngine({ client: c2, strategyId: 'digit_differ', symbol: 'R_100', risk: { maxStakePctPerTrade: 2 } });
  await engine.start();
  // Feed even-digit prices so digit_differ fires; each settle is immediate (stub), so each eligible tick trades.
  for (const p of [100.10, 100.12, 100.14, 100.16, 100.18, 100.20, 100.22, 100.24, 100.26, 100.28]) { c2.feed(p); await sleep(2); }
  const s = engine.honestStats();
  assert.equal(s.trades, 5, 'five trades settled'); assert.equal(s.wins, 2); assert.equal(s.losses, 3);
  assert(s.netProfit < 0, 'net loss with 2 wins / 3 losses on these payouts'); assert.equal(s.winRatePct, 40);
  assert(s.avgWin > 0 && s.avgLoss > 0 && s.maxDrawdownPct > 0, 'honest stats populated');
  assert(Math.abs(s.expectancyPerTrade - (0.4 * s.avgWin - 0.6 * s.avgLoss)) < 0.01, 'expectancy computed');
  await engine.stop();
  console.log('  2. Engine: honest stats (profit, win rate, expectancy, drawdown) from synthetic settled-trade fixtures ✓');

  // risk: a tiny daily loss limit auto-stops the engine
  const c3 = stubClient({ outcomes: [false, false, false, false, false], balance: 100 });
  const risky = new TraderEngine({ client: c3, strategyId: 'digit_differ', risk: { maxStakePctPerTrade: 2, dailyLossLimitPct: 3, maxConsecutiveLosses: 99 } });
  await risky.start();
  for (const p of [100.10, 100.12, 100.14, 100.16, 100.18, 100.20, 100.22, 100.24]) { c3.feed(p); await sleep(2); }
  assert.equal(risky.running, false, 'auto-stopped at the daily loss limit');
  assert(risky.honestStats().losses <= 3, 'stopped before burning the whole balance');
  console.log('  3. Risk engine: auto-stop at the daily loss limit ✓');

  // kill switch blocks new trades
  const c4 = stubClient({ outcomes: [true], balance: 100 });
  const k = new TraderEngine({ client: c4, strategyId: 'digit_differ' });
  await k.start(); k.setKillSwitch(true);
  for (const p of [100.10, 100.12, 100.14, 100.16, 100.18, 100.20]) { c4.feed(p); await sleep(2); }
  assert.equal(k.honestStats().trades, 0, 'kill switch stops all trading');

  // ---- 4. Accounts: signup, login, Deriv token encrypted and never leaked ----
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-acct-'));
  const acc = new QuantAccounts({ root, secret: 'test-secret' });
  const { token, user } = acc.signup('trader@example.com', 'password123');
  assert.equal(user.plan, 'free'); assert(token);
  assert.throws(() => acc.signup('trader@example.com', 'password123'), /already/);
  assert.throws(() => acc.login('trader@example.com', 'wrong'), /Wrong/);
  assert.throws(() => acc.signup('bad', 'password123'), /valid email/);
  assert.throws(() => acc.signup('x@y.z', 'short'), /8 characters/);
  acc.connectDeriv('trader@example.com', { token: 'deriv-oauth-token-abcdef12', loginid: 'VRTC9', currency: 'USD', isVirtual: true });
  assert.equal(acc.derivToken('trader@example.com'), 'deriv-oauth-token-abcdef12', 'token decrypts for our own use');
  const pub = JSON.stringify(acc.public(acc.actor(token)));
  assert(!pub.includes('deriv-oauth-token'), 'raw Deriv token never in the public view');
  const onDisk = fs.readFileSync(path.join(root, 'traders.json'), 'utf8');
  assert(!onDisk.includes('deriv-oauth-token-abcdef12'), 'Deriv token encrypted at rest');
  console.log('  4. Accounts: signup/login, duplicate & weak-password guards, Deriv token encrypted and never leaked ✓');

  // ---- 5. Routes: signup -> connect Deriv -> start -> status -> stop (with a stub Deriv) ----
  const app = express();
  const io = { of: () => ({ to: () => ({ emit: () => {} }), on: () => {} }) }; // minimal socket.io stand-in
  const liveClients = [];
  setupQuantgent(app, io, { root: fs.mkdtempSync(path.join(os.tmpdir(), 'quant-routes-')), clientFactory: (o) => { const c = stubClient({ outcomes: [true, true] }); liveClients.push(c); return c; } });
  const server = http.createServer(app); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  let jar = '';
  const call = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) jar = sc.split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const get = async (p) => { const r = await fetch(base + p, { headers: { cookie: jar } }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

  assert.equal((await get('/api/quant/me')).status, 401, 'protected before signup');
  assert.equal((await call('/api/quant/signup', { email: 'r@e.com', password: 'password123' })).status, 201);
  assert.equal((await call('/api/quant/start', { strategyId: 'digit_differ' })).status, 400, 'cannot start without a Deriv account');
  assert.equal((await call('/api/quant/connect-deriv', { token: 'oauth-token-xyz12345' })).body.user.deriv.loginid, 'VRTC1');
  const started = await call('/api/quant/start', { strategyId: 'digit_differ', symbol: 'R_100', risk: { maxStakePctPerTrade: 1 } });
  assert.equal(started.status, 200); assert.equal(started.body.status.running, true); assert.equal(started.body.status.strategy.id, 'digit_differ');
  assert.equal((await get('/api/quant/status')).body.running, true);
  assert.equal((await call('/api/quant/start', { strategyId: 'digit_differ' })).status, 400, 'no double start');
  assert.equal((await call('/api/quant/stop')).status, 200);
  assert.equal((await get('/api/quant/status')).body.running, false);
  // free plan cannot trade a real (non-virtual) account
  const liveCtor = { of: () => ({ to: () => ({ emit: () => {} }), on: () => {} }) };
  const app2 = express();
  setupQuantgent(app2, liveCtor, { root: fs.mkdtempSync(path.join(os.tmpdir(), 'quant-live-')), clientFactory: () => stubClient({ isVirtual: false }) });
  const s2 = http.createServer(app2); await new Promise(r => s2.listen(0, '127.0.0.1', r));
  const b2 = 'http://127.0.0.1:' + s2.address().port; let jar2 = '';
  const c2call = async (p, body) => { const r = await fetch(b2 + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar2 }, body: JSON.stringify(body || {}) }); const sc = r.headers.get('set-cookie'); if (sc) jar2 = sc.split(';')[0]; return { status: r.status, body: await r.json().catch(() => ({})) }; };
  await c2call('/api/quant/signup', { email: 'live@e.com', password: 'password123' });
  await c2call('/api/quant/connect-deriv', { token: 'oauth-real-token-123456' });
  const liveStart = await c2call('/api/quant/start', { strategyId: 'digit_differ' });
  assert.equal(liveStart.status, 400); assert.match(liveStart.body.error, /Pro plan/, 'free plan is demo-only; live needs Pro');
  server.close(); s2.close();
  console.log('  5. Routes: signup → connect Deriv → start/stop; demo-only for free plan, no double start ✓');

  console.log('PASS: Quantgent Trader — Deriv WS client, honest stats, risk auto-stop + kill switch, encrypted trader accounts, and the self-service signup/connect/trade API.');
}
main().then(() => { process.exitCode = process.exitCode || 0; }).catch(e => { console.error(e); process.exitCode = 1; });
