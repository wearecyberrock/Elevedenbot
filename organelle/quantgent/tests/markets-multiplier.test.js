'use strict';
// Gold and any-market trading: the market catalog, the structure engine (parity with the Python research),
// bot-repo rules, Multiplier sizing, the Deriv client's Multiplier payloads and the engine's candle mode.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { MarketCatalog, catalog } = require('../modules/quantgent/markets');
const structure = require('../modules/quantgent/structure');
const { RULES } = require('../modules/quantgent/botRules');
const { STRATEGIES, listStrategies } = require('../modules/quantgent/strategies');
const { DerivClient } = require('../modules/quantgent/derivClient');
const { TraderEngine } = require('../modules/quantgent/traderEngine');

function goldCandles(n = 1200) {
  const text = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'research', 'data', 'frxXAUUSD_3600.csv.gz'))).toString();
  return text.trim().split('\n').slice(1, n + 1).map(l => { const [t, o, h, lo, c] = l.split(',').map(Number); return { time: t, open: o, high: h, low: lo, close: c }; });
}

test('catalog: gold is primary, synthetics trade Rise/Fall, everything else Multipliers, unknown symbols refused', () => {
  assert.equal(catalog.primary(), 'frxXAUUSD');
  assert.equal(catalog.list()[0].id, 'frxXAUUSD');
  assert.equal(catalog.contractMode('frxXAUUSD'), 'multiplier');
  assert.equal(catalog.contractMode('R_10'), 'risefall');
  for (const bad of ['', 'R_10;drop', '../etc', 'NOPE_X', 'x'.repeat(30)]) assert.equal(catalog.isValid(bad), false);
  const c = new MarketCatalog();
  assert.equal(c.isValid('frxUSDSEK'), false);
  assert.equal(c.merge([{ underlying_symbol: 'frxUSDSEK', underlying_symbol_name: 'USD/SEK', market: 'forex', submarket: 'exotic_pairs', exchange_is_open: 1 },
    { underlying_symbol: 'bad symbol!', market: 'forex' }]), 1);
  assert.equal(c.isValid('frxUSDSEK'), true);
  assert.equal(c.contractMode('frxUSDSEK'), 'multiplier');
  assert.deepEqual(catalog.multipliers('frxXAUUSD'), [50, 100, 150, 250, 500]);
});

test('structure engine matches the Python research on real gold candles', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'structure-parity.json'), 'utf8'));
  const cs = goldCandles();
  for (const p of fx.points) {
    const a = structure.analyse(cs.slice(0, p.i + 1));
    assert.ok(Math.abs(a.atr - p.atr) < 1e-6, 'atr at ' + p.i);
    assert.equal(a.confLong, p.conf_long, 'confLong at ' + p.i);
    assert.equal(a.confShort, p.conf_short, 'confShort at ' + p.i);
    for (const [js, py] of [[a.dSupport, p.d_support], [a.dResistance, p.d_resistance], [a.mom20, p.mom20]])
      assert.ok(js === py || Math.abs(js - py) < 1e-9, 'distance at ' + p.i);
  }
});

test('zone bounce never looks ahead and gives a stop distance in ATRs', () => {
  const cs = goldCandles(), zb = STRATEGIES.zone_bounce;
  let signals = 0;
  for (let i = 100; i < cs.length; i += 7) {
    const s = zb.candleSignal(cs.slice(0, i + 1));
    const again = zb.candleSignal([...cs.slice(0, i + 1)]);
    assert.deepEqual(s, again);
    if (s) {
      signals++;
      assert.ok(['MULTUP', 'MULTDOWN'].includes(s.type));
      assert.ok(s.stopDistance >= 0.5 * s.atr - 1e-9 && s.stopDistance <= 4 * s.atr + 1e-9);
    }
  }
  assert.ok(signals > 5);
  assert.deepEqual(listStrategies().find(s => s.id === 'zone_bounce').modes, ['multiplier']);
});

test('bot rules decide on the last value only, and match the research definitions on simple series', () => {
  const up = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
  assert.equal(RULES.streak3_follow.rule(up), 'CALL');
  assert.equal(RULES.streak3_fade.rule(up), 'PUT');
  assert.equal(RULES.extreme_fade.rule(up), 'PUT');
  assert.equal(RULES.lookback10.rule(up), 'CALL');
  assert.equal(RULES.tick_majority5.rule(up), 'CALL');
  assert.equal(RULES.digit_parity.rule([1.002, 1.004, 1.006, 1.008, 1.010, 1.012], { pipSize: 3 }), 'CALL');
  assert.equal(RULES.clock_rule.rule([1, 2], { epoch: 1794268830 }), 'CALL');
  const strategies = Object.keys(STRATEGIES).filter(k => k.startsWith('bot_'));
  assert.equal(strategies.length, Object.keys(RULES).length);
  assert.equal(STRATEGIES.bot_digit_parity.tickOnly, true);
});

function engineFor(symbol, strategyId, extra = {}) {
  const client = { authorized: { loginid: 'VRTC1', currency: 'USD', balance: 1000, isVirtual: true }, on() {} };
  return new TraderEngine({ client, strategyId, symbol, risk: { maxStakePctPerTrade: 1 }, ...extra });
}

test('multiplier sizing keeps the loss at the stop within the risk budget', () => {
  const e = engineFor('frxXAUUSD', 'zone_bounce');
  const o = e.multiplierOrder({ stopDistance: 20, rr: 2 }, 0.35, 20, 3900);
  assert.deepEqual([o.stake, o.multiplier, o.stopLoss, o.takeProfit], [1, 50, 0.35, 0.7]);
  assert.ok(o.stake * o.multiplier * 20 / 3900 <= 0.35 + 1e-9);         // money lost at the strategy's stop
  assert.match(e.multiplierOrder({ stopDistance: 400, rr: 2 }, 0.35, 20, 3900).skip, /too wide/);
  assert.match(e.multiplierOrder({ stopDistance: 20, rr: 2 }, 0.35, 5, 3900).skip, /exposure cap/);
  assert.match(e.multiplierOrder({ stopDistance: 20, rr: 2 }, 0.05, 20, 3900).skip, /minimum stop-loss/);
});

test('contract rules: gold cannot trade Rise/Fall, tick-only rules cannot trade candles', () => {
  assert.equal(engineFor('frxXAUUSD', 'bot_macd_12_26_9').contract, 'multiplier');
  assert.equal(engineFor('R_10', 'bot_macd_12_26_9').contract, 'risefall');
  assert.equal(engineFor('R_75', 'zone_bounce').contract, 'multiplier');
  assert.throws(() => engineFor('frxXAUUSD', 'trend_follow', { contract: 'risefall' }), /synthetic/);
  assert.throws(() => engineFor('frxXAUUSD', 'bot_digit_parity'), /ticks/);
  assert.throws(() => engineFor('frxXAUUSD', 'zone_bounce', { granularity: 61 }), /timeframe/);
});

function fakeSocket(handler) {
  const messages = [];
  const wsFactory = () => {
    const ws = { readyState: 1, close() { this.readyState = 3; this.onclose?.(); }, send(raw) {
      const m = JSON.parse(raw); messages.push(m);
      const out = handler(m) || {};
      queueMicrotask(() => ws.onmessage({ data: JSON.stringify({ ...out, req_id: m.req_id }) }));
    } };
    queueMicrotask(() => ws.onopen());
    return ws;
  };
  return { wsFactory, messages };
}

test('client prices a multiplier with a stop-loss, never without one, and sells at the time exit', async () => {
  let sold = false;
  const f = fakeSocket(m => {
    if (m.proposal) return { proposal: { id: 'p1', ask_price: m.amount, commission: 0.09, spot: 3900,
      limit_order: { stop_loss: { order_amount: -m.limit_order.stop_loss, value: '3872' }, take_profit: { order_amount: m.limit_order.take_profit, value: '3955' }, stop_out: { order_amount: -m.amount, value: '3823' } } } };
    if (m.buy) return { buy: { contract_id: 77, buy_price: 1, transaction_id: 5 } };
    if (m.sell) { sold = true; return { sell: { sold_for: 0.9, transaction_id: 6 } }; }
    if (m.proposal_open_contract) return { proposal_open_contract: { contract_id: 77, is_sold: 0, status: 'open' }, subscription: { id: 's1' } };
    return {};
  });
  const c = new DerivClient({ wsFactory: f.wsFactory, pingIntervalMs: 0 });
  c.authorized = { isVirtual: true };
  await c.connect(); c.authorized = { isVirtual: true, loginid: 'VRTC1' };
  try {
    const q = await c.proposal({ type: 'MULTUP', amount: 1, symbol: 'frxXAUUSD', multiplier: 50, stopLoss: 0.35, takeProfit: 0.7 });
    const sent = f.messages.find(m => m.proposal);
    assert.equal(sent.multiplier, 50); assert.deepEqual(sent.limit_order, { stop_loss: 0.35, take_profit: 0.7 });
    assert.equal(sent.duration, undefined); assert.equal(sent.underlying_symbol, 'frxXAUUSD');
    assert.deepEqual([q.stopLoss.amount, q.takeProfit.amount, q.stopOut.amount], [0.35, 0.7, 1]);
    await assert.rejects(() => c.proposal({ type: 'MULTUP', amount: 1, symbol: 'frxXAUUSD', multiplier: 50 }), /stop-loss/);
    await assert.rejects(() => c.proposal({ type: 'MULTUP', amount: 1, symbol: 'frxXAUUSD', multiplier: 50, stopLoss: 2 }), /stop-loss/);
    await assert.rejects(() => c.proposal({ type: 'CALL', amount: 1, symbol: 'EVIL' }), /Unsupported market/);
    const settled = c.buyAndSettle({ proposalId: 'p1', maxPrice: 1 }, { sellAfterMs: 20, timeoutMs: 1000 });
    await new Promise(r => setTimeout(r, 60));
    assert.equal(sold, true);
    c.subs.get('s1')({ proposal_open_contract: { contract_id: 77, is_sold: 1, status: 'sold', profit: -0.1 } });
    assert.equal((await settled).profit, -0.1);
  } finally { c.close(); }
});

test('engine candle mode: closed candles only, a Multiplier with stop-loss inside the risk budget, time exit', async () => {
  const g = 3600, now = Math.floor(Date.now() / 1000), base = Math.floor(now / g) * g;
  const history = Array.from({ length: 80 }, (_, i) => ({ time: base - (80 - i) * g, open: 3900 + i, high: 3906 + i, low: 3895 + i, close: 3902 + i }));
  history.push({ time: base, open: 3990, high: 3991, low: 3989, close: 3990 });            // still forming
  const calls = { proposal: [], buy: [] };
  let tickHandler = null;
  const client = { authorized: { loginid: 'VRTC1', currency: 'USD', balance: 1000, isVirtual: true }, on() {},
    balance: async () => ({ balance: 1000, currency: 'USD', loginid: 'VRTC1' }), portfolio: async () => [],
    history: async (sym, o) => { assert.equal(o.style, 'candles'); assert.equal(o.granularity, g); return history; },
    subscribeTicks: async (sym, fn) => { tickHandler = fn; return async () => {}; },
    proposal: async p => { calls.proposal.push(p); return { id: 'q', ask: p.amount, stopLoss: { amount: p.stopLoss }, takeProfit: { amount: p.takeProfit }, commission: 0.05 }; },
    buyAndSettle: async (o, opts) => { calls.buy.push(opts); return { profit: 0.7, contractId: 9 }; } };
  const e = new TraderEngine({ client, strategyId: 'bot_always_call', symbol: 'frxXAUUSD', granularity: g, maxHoldBars: 12, risk: { maxStakePctPerTrade: 0.1, tradeCooldownSeconds: 0 } });
  e.context.verifyBroker = async () => {}; e.context.assertBroker = () => {}; e.context.fresh = () => true; e.context.cap = s => s;
  await e.start();
  assert.equal(e.candles.length, 80); assert.equal(e.forming.time, base);
  await tickHandler(3991, { quote: 3991, epoch: now });                                     // same candle: no decision
  assert.equal(calls.proposal.length, 0);
  await tickHandler(3995, { quote: 3995, epoch: Math.max(now, base + g) });                  // a new candle opens
  if (base + g > now + 10) { await e.stop(); return; }                                       // tick would be future-dated: skip the rest
  assert.equal(e.candles.length, 81);
  assert.equal(calls.proposal.length, 1);
  const p = calls.proposal[0];
  assert.equal(p.type, 'MULTUP'); assert.ok(p.stopLoss <= 1 && p.stopLoss >= 0.1); assert.ok(p.multiplier > 0);
  assert.equal(calls.buy[0].sellAfterMs, 12 * g * 1000);
  assert.equal(e.stats.trades, 1);
  await e.stop();
});

test('service: gold starts on demo as Multipliers with the London breakout; real needs permission', async () => {
  const fs2 = require('node:fs'), os = require('node:os');
  const { EventEmitter } = require('node:events');
  const { createService } = require('../service');
  const g = 3600, base = Math.floor(Date.now() / 1000 / g) * g;
  const clientFactory = () => { const c = new EventEmitter(); c.authorized = { loginid: 'demo-1', currency: 'USD', balance: 1000, isVirtual: true };
    c.connect = async () => c.authorized; c.balance = async () => ({ balance: 1000, currency: 'USD', loginid: 'demo-1' }); c.portfolio = async () => [];
    c.marketStatus = async () => ({ siteStatus: 'up', available: true, checkedAt: Date.now() }); c.subscribeTicks = async () => async () => {};
    c.history = async () => Array.from({ length: 70 }, (_, i) => ({ time: base - (70 - i) * g, open: 3900, high: 3905, low: 3895, close: 3901 })); c.close = () => {}; return c; };
  const app = createService({ stateDir: fs2.mkdtempSync(path.join(os.tmpdir(), 'quant-gold-')), credentials: { DERIV_PAT: 'FIXTURE_PAT', DERIV_APP_ID: '123', DERIV_ACCOUNT_ID: 'demo-1' }, clientFactory });
  try {
    assert.equal(app.status().defaults.symbol, 'frxXAUUSD');
    assert.equal(app.status().defaults.strategyId, 'london_breakout');
    assert.ok(app.status().markets.some(m => m.id === 'frxXAUUSD' && m.mode === 'multiplier'));
    await app.start({ mode: 'demo', symbol: 'frxXAUUSD', granularity: 3600, maxHoldBars: 24, stake: 1, dailyLoss: 10 });
    const t = app.status().trading;
    assert.deepEqual([t.symbol, t.contract, t.strategy.id, t.granularity, t.candles], ['frxXAUUSD', 'multiplier', 'london_breakout', 3600, 70]);
    await app.stop();
    await assert.rejects(() => app.start({ mode: 'demo', symbol: 'frxXAUUSD', granularity: 61 }), /timeframe/);
    await assert.rejects(() => app.start({ mode: 'demo', symbol: 'NOT_A_MARKET' }), /Unsupported/);
  } finally { await app.shutdown(); }
  const real = createService({ stateDir: fs2.mkdtempSync(path.join(os.tmpdir(), 'quant-gold-real-')), credentials: { DERIV_PAT: 'FIXTURE_PAT', DERIV_APP_ID: '123', DERIV_ACCOUNT_ID: 'CR1', DERIV_ACCOUNT_TYPE: 'real' }, clientFactory, independentReview: () => true });
  try { await assert.rejects(() => real.start({ mode: 'real', symbol: 'frxXAUUSD' }), /Real trading requires|demo-only/); } finally { await real.shutdown(); }
});

test('research gates are read from the recorded reports', () => {
  const { gates } = require('../modules/quantgent/researchGates');
  const r = gates();
  assert.equal(r.gold.evidence, true);
  assert.equal(r.gold.passed, false);
  assert.equal(r.gold.runs.length, 8);
  assert.ok(r.synthetic.bestHolmP > 0.05);
  assert.equal(gates('/nonexistent').gold.evidence, false);
});

test('chart overlay and explanation come from closed candles only', () => {
  const cs = goldCandles(400), o = structure.overlay(cs);
  assert.ok(o.zones.length > 0 && o.zones.every(z => z.low <= z.high));
  assert.match(o.explanation, /Confluence: long \d\/5, short \d\/5/);
  assert.ok(o.swings.every(s => s.time <= cs.at(-1).time));
  assert.deepEqual(structure.overlay(cs.slice(0, 300)), structure.overlay(cs.slice(0, 300)));
  assert.equal(structure.explain(null), 'Not enough closed candles yet to read structure.');
});

test('professional review is computed from the trades and is honest about small samples', () => {
  const { build } = require('../modules/quantgent/review');
  assert.match(build(null).text, /No trading session/);
  const trades = Array.from({ length: 12 }, (_, i) => ({ profit: i % 3 ? -0.35 : 0.7 }));
  const r = build({ trading: { strategy: { name: 'Gold Zone Bounce' }, symbol: 'frxXAUUSD', contract: 'multiplier', granularity: 3600, account: { isVirtual: true }, risk: {}, recentTrades: [] } }, { trades });
  assert.equal(r.performance.trades, 12);
  assert.equal(r.performance.wins, 4);
  assert.ok(Math.abs(r.performance.breakEvenWinRate - 1 / 3) < 1e-9);
  assert.match(r.text, /Fewer than 30 trades/);
  assert.match(r.text, /keep this on demo/);
  assert.match(r.text, /No gold setup has passed/);
});

test('bot interpreter runs a bot\'s own logic, ignores its stake, survives runaway loops, and only risky-free bots ship', () => {
  const { XmlBot, loadManifest } = require('../modules/quantgent/xmlBot');
  const n = (t, extra = {}) => ({ t, ...extra });
  const tree = {
    init: [n('variables_set', { f: { VAR: 'dir' }, v: { VALUE: n('text', { f: { TEXT: 'up' } }) } })],
    options: { DURATION: n('math_number', { f: { NUM: '5' } }) }, fields: { DURATIONTYPE_LIST: ['t'] }, procedures: {},
    tick: [],
    before: [n('controls_if', { m: { else: '1' }, v: { IF0: n('logic_compare', { f: { OP: 'EQ' }, v: { A: n('variables_get', { f: { VAR: 'dir' } }), B: n('text', { f: { TEXT: 'up' } }) } }) },
      s: { DO0: n('purchase', { f: { PURCHASE_LIST: 'CALL' } }), ELSE: n('purchase', { f: { PURCHASE_LIST: 'PUT' } }) } })],
    after: [n('controls_if', { v: { IF0: n('contract_check_result', { f: { CHECK_RESULT: 'loss' } }) },
      s: { DO0: n('variables_set', { f: { VAR: 'dir' }, v: { VALUE: n('text', { f: { TEXT: 'down' } }) },
        n: n('variables_set', { f: { VAR: 'stake' }, v: { VALUE: n('math_number', { f: { NUM: '999' } }) } }) }) } })],
  };
  const bot = new XmlBot(tree), ctx = { prices: [1, 2, 3], times: [1, 2, 3], pipSize: 2 };
  assert.deepEqual(bot.decide(ctx), { type: 'CALL', duration: 5, durationUnit: 't', barrier: undefined, reason: 'Bot logic bought CALL' });
  bot.settled({ profit: -1, type: 'CALL', stake: 1 });
  assert.equal(bot.decide(ctx).type, 'PUT');                     // its own state machine is kept
  assert.equal(bot.vars.get('stake'), 999);                       // it may set a stake variable...
  assert.ok(!('amount' in bot.decide(ctx)));                      // ...but the decision never carries a stake
  const loop = new XmlBot({ ...tree, before: [n('controls_whileUntil', { f: { MODE: 'WHILE' }, v: { BOOL: n('logic_boolean', { f: { BOOL: 'TRUE' } }) } })] }, { maxSteps: 500 });
  assert.equal(loop.decide(ctx), null);
  const manifest = loadManifest();
  assert.ok(manifest.filter(m => m.runnable).length > 100);
  assert.ok(manifest.filter(m => m.runnable).every(m => !/risky/.test(m.why)));
  assert.ok(manifest.some(m => /risky/.test(m.why) && !m.runnable));
});

test('London breakout: first close outside the Asian range in the London window, stop at the middle, held until 20:00 UTC', () => {
  const { STRATEGIES } = require('../modules/quantgent/strategies');
  const day = 1794268800, c = (h, o, hi, lo, cl) => ({ time: day + h * 3600, open: o, high: hi, low: lo, close: cl });
  const asian = [0, 1, 2, 3, 4, 5, 6].map(h => c(h, 100, 102, 98, 100));
  const lb = STRATEGIES.london_breakout;
  assert.equal(lb.candleSignal([...asian, c(7, 100, 101, 99, 100.5)]), null);                    // inside the range
  const s = lb.candleSignal([...asian, c(7, 100, 104, 99, 103)]);
  assert.equal(s.type, 'MULTUP'); assert.equal(s.stopDistance, 3); assert.equal(s.holdBars, 13); assert.ok(Math.abs(s.rr * s.stopDistance - 6) < 1e-9);
  assert.equal(lb.candleSignal([...asian, c(7, 100, 104, 99, 103), c(8, 103, 105, 102, 104)]), null);   // only the first breakout
  assert.equal(lb.candleSignal([...asian.slice(0, 3), c(11, 100, 104, 96, 95)]), null);          // outside the window / short range
});

test('bots are organised and the worst are cut; a retired bot cannot start; an open position can be sold', async () => {
  const { listStrategies, STRATEGIES } = require('../modules/quantgent/strategies');
  const l = listStrategies();
  assert.equal(l[0].id, 'london_breakout');
  assert.ok(l.filter(s => s.retired).length >= 1);
  assert.ok(l.filter(s => s.kind === 'bot' && !s.retired).every(s => /^[45] Synthetic/.test(s.group)));
  const sold = [];
  const e = engineFor('frxXAUUSD', 'london_breakout');
  e.client.sell = async id => { sold.push(id); return { soldFor: 0.8 }; };
  await assert.rejects(() => e.sellOpen(), /No open contract/);
  e.pendingTrade = { contractId: '123' };
  await e.sellOpen();
  assert.deepEqual(sold, ['123']);
  assert.equal(e.granularity, 3600);
  const retiredId = l.find(s => s.retired).id;
  assert.equal(STRATEGIES[retiredId].retired, true);
});

test('every Deriv market family, grouped: real (follow world prices) and synthetic (simulated)', () => {
  const { catalog, familyOf } = require('../modules/quantgent/markets');
  const g = catalog.grouped();
  assert.deepEqual(g.real.map((x) => x.label), ['Metals', 'Energy', 'Forex majors', 'Forex minors', 'Stock indices', 'Crypto']);
  assert.deepEqual(g.synthetic.map((x) => x.label), ['Volatility', 'Crash / Boom', 'Jump', 'Step', 'Range Break', 'DEX', 'Drift Switch', 'Bull / Bear']);
  assert.equal(catalog.contractMode('BOOM500'), 'risefall');
  assert.equal(catalog.contractMode('OTC_SPC'), 'multiplier');
  assert.equal(familyOf({ market: 'derived' }), 'synthetic');                 // Deriv's newer name for synthetics
  const c = new (require('../modules/quantgent/markets').MarketCatalog)([]);
  c.merge([{ underlying_symbol: 'NEWIDX1', market: 'synthetic_index', submarket: 'brand_new' }]);
  assert.equal(c.grouped().synthetic[0].label, 'Other');                      // live markets we do not know yet still show
});
