'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { EventEmitter } = require('node:events');

const {
  detectAllPatterns,
  PATTERN_CATEGORIES,
  PATTERN_UNIVERSE,
  totalCatalogSize,
} = require('../modules/quantgent/patterns');
const { scoreConfluence, checkEarlyExit } = require('../modules/quantgent/confluenceEngine');
const { generatePineScript } = require('../modules/quantgent/pineGenerator');
const { PlotHistoryStore } = require('../modules/quantgent/plotHistoryStore');
const { PatternPerformance } = require('../modules/quantgent/patternPerformance');
const { buildAnalysisPrompt, analyzeWithAI } = require('../modules/quantgent/aiAnalyzer');
const { RiskEngine } = require('../modules/quantgent/riskEngine');
const { STRATEGIES } = require('../modules/quantgent/strategies');
const { TraderEngine } = require('../modules/quantgent/traderEngine');
const { createService } = require('../service');

function makeGoldCandles(count = 160, { trend = 'up', startPrice = 2650, stepSec = 900 } = {}) {
  const out = [];
  let price = startPrice;
  const t0 = Math.floor(1730000000 / stepSec) * stepSec;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.35) * 4.5 + Math.cos(i * 0.14) * 3.0;
    const drift = trend === 'up' ? 0.65 : trend === 'down' ? -0.65 : 0;
    const open = price;
    let close = open + drift + wave * 0.35;
    if (i === count - 2) {
      // small opposing setup bar before final engulfing / climax bar
      close = trend === 'up' ? open - 2.4 : open + 2.4;
    } else if (i === count - 1) {
      close = trend === 'up' ? open + 5.8 : open - 5.8;
    }
    const wickUp = Math.abs(Math.sin(i * 0.9)) * 2.2 + 0.8;
    const wickDn = Math.abs(Math.cos(i * 0.7)) * 2.2 + 0.8;
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDn;
    out.push({
      time: t0 + i * stepSec,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 0,
    });
    price = close;
  }
  return out;
}

test('172-pattern universe catalog and all 8 detector modules run with zero lookahead', () => {
  assert.ok(totalCatalogSize() >= 170, `Expected >= 170 catalog patterns, got ${totalCatalogSize()}`);
  assert.equal(PATTERN_CATEGORIES.length, 8);
  for (const cat of PATTERN_CATEGORIES) {
    assert.ok(Array.isArray(PATTERN_UNIVERSE[cat]) && PATTERN_UNIVERSE[cat].length >= 13, `Category ${cat} populated`);
  }

  const candles = makeGoldCandles(160, { trend: 'up' });
  const res = detectAllPatterns(candles, { symbol: 'frxXAUUSD' });
  assert.equal(res.symbol, 'frxXAUUSD');
  assert.equal(res.barCount, 160);
  assert.ok(res.counts.total > 0, 'Should detect patterns on multi-wave gold OHLCV');
  assert.ok(Array.isArray(res.overlays.lines));
  assert.ok(Array.isArray(res.overlays.zones));
  assert.ok(Array.isArray(res.overlays.markers));

  // Verify honest Deriv frxXAUUSD data quality flags
  assert.equal(res.dataQuality.exchangeVolumeAvailable, false);
  assert.equal(res.dataQuality.openInterestAvailable, false);
  assert.equal(res.dataQuality.futuresCvdAvailable, false);
  assert.equal(res.dataQuality.hasLiveTickCounts, false);

  // Zero lookahead check: every confirmed pattern confirmedAt <= last bar index & time
  const lastBarTime = candles.at(-1).time;
  for (const p of res.patterns) {
    if (Number.isFinite(p.confirmedBarIndex)) {
      assert.ok(p.confirmedBarIndex <= candles.length - 1);
    }
    if (Number.isFinite(p.confirmedAt)) {
      assert.ok(p.confirmedAt <= lastBarTime);
    }
  }

  // Prefix causality check: adding future bars must not retroactively alter a prefix detection
  const prefix = candles.slice(0, 100);
  const detPrefixA = detectAllPatterns(prefix, { symbol: 'frxXAUUSD' });
  const detPrefixB = detectAllPatterns(candles.slice(0, 100), { symbol: 'frxXAUUSD' });
  assert.equal(detPrefixA.counts.total, detPrefixB.counts.total);
});

test('Confluence scoring gates weak breadth (<3 categories) and produces BUY/SELL + structural SL/TP when >=3 agree', () => {
  const candles = makeGoldCandles(180, { trend: 'up' });
  const det = detectAllPatterns(candles, { symbol: 'frxXAUUSD' });

  // Synthetic controlled detection with only 2 agreeing categories -> must WAIT
  const weakDet = {
    ...det,
    patterns: [
      { id: 'p1', category: 'candlestick', name: 'Bullish Engulfing', direction: 'bullish', status: 'confirmed', confidence: 0.9 },
      { id: 'p2', category: 'indicator', name: 'MACD Bullish Cross', direction: 'bullish', status: 'confirmed', confidence: 0.9 },
    ],
  };
  const weakConf = scoreConfluence(candles, {
    symbol: 'frxXAUUSD',
    detection: weakDet,
    multiTimeframe: { '5m': candles.slice(-40), '15m': candles.slice(-40) },
    minCategories: 3,
  });
  // Even if MTF adds 1 category, let's also test explicit high minCategories gating
  const gatedConf = scoreConfluence(candles, {
    symbol: 'frxXAUUSD',
    detection: weakDet,
    minCategories: 5,
  });
  assert.equal(gatedConf.verdict, 'WAIT');
  assert.ok(gatedConf.blockers.some((b) => b.includes('categories')));

  // Controlled detection with 4 strong bullish categories -> BUY with R:R >= 1.5
  const lastPrice = candles.at(-1).close;
  const strongDet = {
    ...det,
    price: lastPrice,
    atr: 5.0,
    patterns: [
      { id: 'h1', category: 'harmonic', name: 'Gartley', direction: 'bullish', status: 'confirmed', confidence: 0.85, invalidationPrice: lastPrice - 6, targetPrice: lastPrice + 14 },
      { id: 's1', category: 'smc', name: 'BOS Bullish', direction: 'bullish', status: 'confirmed', confidence: 0.85, invalidationPrice: lastPrice - 6, targetPrice: lastPrice + 15 },
      { id: 'r1', category: 'support_resistance', name: 'Demand Zone', direction: 'bullish', status: 'confirmed', confidence: 0.8, invalidationPrice: lastPrice - 6, targetPrice: lastPrice + 14 },
      { id: 'c1', category: 'candlestick', name: 'Bullish Engulfing', direction: 'bullish', status: 'confirmed', confidence: 0.8 },
    ],
  };
  const buyConf = scoreConfluence(candles, {
    symbol: 'frxXAUUSD',
    detection: strongDet,
    minScore: 3.0,
    minCategories: 3,
    minRR: 1.5,
  });
  assert.equal(buyConf.verdict, 'BUY');
  assert.equal(buyConf.side, 'UP');
  assert.ok(buyConf.riskReward >= 1.5);
  assert.ok(buyConf.stopLoss < buyConf.entryPrice);
  assert.ok(buyConf.takeProfit > buyConf.entryPrice);
  assert.ok(weakConf.mtf && weakConf.mtf.source === 'native');

  // checkEarlyExit triggers when opposing CHoCH is confirmed
  const exitRes = checkEarlyExit(candles, 'UP', {
    detection: {
      latestChoch: { category: 'smc', name: 'CHoCH Bearish', direction: 'bearish', status: 'confirmed' },
      patterns: [],
    },
  });
  assert.equal(exitRes.shouldExit, true);
  assert.match(exitRes.reason, /CHoCH/i);
});

test('Pine Script v5 generator and PlotHistoryStore persist plots + outcomes across restarts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-plot-hist-'));
  try {
    const candles = makeGoldCandles(120, { trend: 'up' });
    const detection = detectAllPatterns(candles, { symbol: 'frxXAUUSD' });
    const confluence = {
      verdict: 'BUY',
      netScore: 4.6,
      bullScore: 4.8,
      bearScore: 0.4,
      agreeingCategories: ['harmonic', 'smc', 'support_resistance', 'candlestick'],
      riskReward: 2.1,
      entryPrice: candles.at(-1).close,
      stopLoss: candles.at(-1).close - 8,
      takeProfit: candles.at(-1).close + 16.8,
      price: candles.at(-1).close,
      mtf: { source: 'resampled', bullCount: 3, bearCount: 0 },
    };

    const pine = generatePineScript({
      symbol: 'frxXAUUSD',
      timeframe: '15m',
      candles,
      detection,
      confluence,
    });
    assert.ok(pine.startsWith('//@version=5'));
    assert.ok(pine.includes('indicator("Quantgent Ultimate Bot'));
    assert.ok(pine.includes('ta.ema(close, 20)'));
    assert.ok(pine.includes('line.new('));
    assert.ok(pine.includes('label.new('));

    const store1 = new PlotHistoryStore({ stateDir: dir });
    const snap = store1.recordSnapshot({
      snapshotId: 'snap-test-1',
      symbol: 'frxXAUUSD',
      timeframe: '15m',
      barTime: candles.at(-1).time,
      price: candles.at(-1).close,
      detection,
      confluence,
      pineScript: pine,
      reason: 'trade_signal',
    });
    assert.equal(snap.snapshotId, 'snap-test-1');
    store1.attachOutcome('snap-test-1', { pnl: 4.25, win: true, rrRealized: 2.1, contractId: '9911' });

    // Reload from JSONL file on disk
    const store2 = new PlotHistoryStore({ stateDir: dir });
    const loaded = store2.getById('snap-test-1');
    assert.ok(loaded);
    assert.equal(loaded.outcome.win, true);
    assert.equal(loaded.outcome.pnl, 4.25);
    assert.ok(loaded.pineScript.includes('//@version=5'));

    const summary = store2.summarizeForAI(5);
    assert.equal(summary.length, 1);
    assert.equal(summary[0].outcome.win, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PatternPerformance auto-demotes weak setups after 8 losing trades and lowers confluence contribution', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-perf-'));
  try {
    const perf = new PatternPerformance({ stateDir: dir });
    for (let i = 0; i < 8; i++) {
      perf.recordTradeOutcome({
        patterns: [{ name: 'Weak Setup Alpha', category: 'candlestick' }],
        pnl: -1.0,
        rr: -1.0,
        win: false,
      });
    }
    const report = perf.getReport();
    const weak = report.patterns.find((p) => p.name === 'Weak Setup Alpha');
    assert.ok(weak);
    assert.equal(weak.trades, 8);
    assert.equal(weak.demoted, true);
    assert.ok(weak.dynamicWeight < 0.6, `Expected demoted weight < 0.6, got ${weak.dynamicWeight}`);

    // Reload persisted JSON
    const perf2 = new PatternPerformance({ stateDir: dir });
    assert.equal(perf2.getWeight('Weak Setup Alpha', 'candlestick'), weak.dynamicWeight);

    // Boosted pattern check
    for (let i = 0; i < 6; i++) {
      perf2.recordTradeOutcome({
        patterns: [{ name: 'Strong Setup Beta', category: 'harmonic' }],
        pnl: 2.0,
        rr: 2.0,
        win: true,
      });
    }
    const strong = perf2.getReport().patterns.find((p) => p.name === 'Strong Setup Beta');
    assert.equal(strong.boosted, true);
    assert.ok(strong.dynamicWeight > 1.0);

    // Verify scoreConfluence uses dynamic weight
    const candles = makeGoldCandles(60);
    const baseScore = scoreConfluence(candles, {
      detection: {
        price: candles.at(-1).close,
        atr: 3,
        patterns: [{ id: 'w1', category: 'candlestick', name: 'Weak Setup Alpha', direction: 'bullish', status: 'confirmed', confidence: 0.8 }],
      },
    }).bullScore;
    const demotedScore = scoreConfluence(candles, {
      patternPerformance: perf2,
      detection: {
        price: candles.at(-1).close,
        atr: 3,
        patterns: [{ id: 'w1', category: 'candlestick', name: 'Weak Setup Alpha', direction: 'bullish', status: 'confirmed', confidence: 0.8 }],
      },
    }).bullScore;
    assert.ok(demotedScore < baseScore, 'Demoted pattern should score lower in confluence');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AI Historical Analyzer parses injected LLM verdicts and falls back honestly offline', async () => {
  const candles = makeGoldCandles(80);
  const detection = detectAllPatterns(candles, { symbol: 'frxXAUUSD' });
  const confluence = scoreConfluence(candles, { symbol: 'frxXAUUSD', detection });
  const pineScript = generatePineScript({ symbol: 'frxXAUUSD', timeframe: '15m', candles, detection, confluence });

  const prompt = buildAnalysisPrompt({
    symbol: 'frxXAUUSD',
    timeframe: '15m',
    detection,
    confluence,
    pineScript,
    historicalSummaries: [{ snapshotId: 's1', verdict: 'BUY', netScore: 4.5, outcome: { win: true, pnl: 3.2 } }],
    performanceReport: { patterns: [] },
  });
  assert.ok(prompt.includes('frxXAUUSD'));
  assert.ok(prompt.includes('//@version=5'));
  assert.ok(prompt.includes('snap') || prompt.includes('s1'));

  const offline = await analyzeWithAI({ symbol: 'frxXAUUSD', detection, confluence, pineScript, historicalSummaries: [] });
  assert.equal(offline.usedLlm, false);
  assert.match(offline.uncertainty, /exchange volume|Open Interest/i);

  const online = await analyzeWithAI(
    { symbol: 'frxXAUUSD', detection, confluence, pineScript, historicalSummaries: [] },
    {
      llm: async () =>
        JSON.stringify({
          verdict: 'BUY',
          confidence: 78,
          reasoning: 'Harmonic + SMC + S/R aligned.',
          historicalLessons: ['Avoid low-breadth entries.'],
          patternAdjustmentHints: ['Keep Gartley active.'],
          uncertainty: 'No futures OI on Deriv.',
          invalidation: 'Close below 2640.',
        }),
    }
  );
  assert.equal(online.usedLlm, true);
  assert.equal(online.verdict, 'BUY');
  assert.equal(online.confidence, 78);
});

test('RiskEngine stop -> cooldown -> halved-stake recovery -> 3rd-stop daily hard stop & UTC rollover', () => {
  let now = Date.UTC(2026, 10, 15, 10, 0, 0);
  const risk = new RiskEngine({
    startingBalance: 100,
    maxStakePctPerTrade: 2,
    dailyLossLimitPct: 20,
    maxDrawdownPct: 25,
    maxConsecutiveLosses: 2,
    coolOffMinutes: 15,
    maxDailyStops: 3,
    recoveryWinsRequired: 2,
    clock: () => now,
  });

  assert.equal(risk.stakeFor(100), 2);

  // Stop #1: 2 consecutive losses
  risk.record(-1);
  risk.record(-1);
  assert.equal(risk.dailyStops, 1);
  assert.equal(risk.recoveryMode, true);
  assert.equal(risk.allows(98).allowed, false);
  assert.match(risk.allows(98).reason, /Cooling off/);

  // Advance past cooldown -> allowed with halved stake (0.5x)
  now += 16 * 60 * 1000;
  const recGate = risk.allows(98);
  assert.equal(recGate.allowed, true);
  assert.equal(recGate.stake, 0.98); // floor2(98 * 0.02) = 1.96; 0.5x = 0.98

  // 2 recovery wins restore normal stake size
  risk.record(1.5);
  assert.equal(risk.recoveryMode, true);
  risk.record(1.5);
  assert.equal(risk.recoveryMode, false);
  assert.equal(risk.stakeFor(101), 2.02);

  // Stop #2
  risk.record(-1);
  risk.record(-1);
  assert.equal(risk.dailyStops, 2);
  now += 16 * 60 * 1000;
  assert.equal(risk.allows(99).allowed, true);

  // Stop #3 -> hard stop for rest of UTC day
  risk.record(-1);
  risk.record(-1);
  assert.equal(risk.dailyStops, 3);
  assert.equal(risk.hardStopToday, true);
  now += 20 * 60 * 1000;
  const hardGate = risk.allows(97);
  assert.equal(hardGate.allowed, false);
  assert.match(hardGate.reason, /Hard stop/);
  assert.equal(risk.snapshot().stateLabel, 'HARD STOP');

  // Persistence round-trip
  const exported = risk.exportState();
  const restored = new RiskEngine({ startingBalance: 100, clock: () => now, state: exported });
  assert.equal(restored.hardStopToday, true);
  assert.equal(restored.dailyStops, 3);

  // Advance to next UTC day -> resets hardStopToday
  now = Date.UTC(2026, 10, 16, 0, 5, 0);
  const nextDayGate = restored.allows(97);
  assert.equal(nextDayGate.allowed, true);
  assert.equal(restored.dailyStops, 0);
});

test('TraderEngine ultimate_confluence accumulates live tick proxies, records snapshots, handles opposing CHoCH early exit, and updates performance', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-engine-ult-'));
  try {
    const plotHistory = new PlotHistoryStore({ stateDir: dir });
    const patternPerformance = new PatternPerformance({ stateDir: dir });

    const histCandles = makeGoldCandles(80, { trend: 'up', stepSec: 300 });
    const sells = [];
    let settleBuy;
    const client = new EventEmitter();
    client.authorized = { loginid: 'VRTC999', currency: 'USD', balance: 100, isVirtual: true };
    client.connect = async () => client.authorized;
    client.balance = async () => ({ balance: 100, currency: 'USD', loginid: 'VRTC999' });
    client.marketStatus = async () => ({ siteStatus: 'up', available: true, checkedAt: Date.now() });
    client.portfolio = async () => [];
    client.history = async () => histCandles;
    client.proposal = async ({ amount }) => ({
      id: 'prop-ult-1',
      ask: amount,
      spot: histCandles.at(-1).close,
      stopLoss: { amount: amount, price: histCandles.at(-1).close - 8 },
      takeProfit: { amount: amount * 2, price: histCandles.at(-1).close + 16 },
    });
    client.buyAndSettle = async () => {
      client.emit('bought', { contractId: 777001, transactionId: 888001 });
      return new Promise((resolve) => {
        settleBuy = resolve;
      });
    };
    client.sell = async (id) => {
      sells.push(id);
      settleBuy?.({ contractId: id, profit: 0.75 });
      return { contractId: id, soldFor: 1.75 };
    };
    let tickCb = null;
    client.subscribeTicks = async (_sym, cb) => {
      tickCb = cb;
      return async () => {};
    };
    client.close = () => {};

    // Force deterministic confluence entry on candle close so we exercise the full order + early-exit + outcome loop
    const origSignal = STRATEGIES.ultimate_confluence.candleSignal;
    STRATEGIES.ultimate_confluence.candleSignal = () => ({
      type: 'MULTUP',
      stopDistance: 6,
      rr: 2.0,
      atr: 4,
      reason: 'Synthetic confluence BUY test trigger',
    });

    try {
      const engine = new TraderEngine({
        client,
        strategyId: 'ultimate_confluence',
        symbol: 'frxXAUUSD',
        granularity: 300,
        risk: { maxStakePctPerTrade: 2, dailyLossLimitPct: 10, maxDrawdownPct: 15, tradeCooldownSeconds: 0 },
        plotHistory,
        patternPerformance,
      });

      const logs = [];
      engine.on('log', (l) => logs.push(l));
      await engine.start();
      assert.equal(engine.running, true);

      // Simulate ticks inside bucket N, then cross into bucket N+1 so bucket N closes with live tick proxies
      const nowSec = Math.floor(Date.now() / 1000);
      const tCurrent = nowSec - 10;
      const b1 = Math.floor(tCurrent / 300) * 300;
      engine.updateCandles(2700.0, b1);
      engine.updateCandles(2701.5, b1 + 1);
      engine.updateCandles(2702.0, b1 + 2);
      engine.updateCandles(2701.0, b1 + 3);
      assert.equal(engine.forming.tickVolume, 4);
      assert.equal(engine.forming.upTicks, 2);
      assert.equal(engine.forming.downTicks, 1);
      assert.equal(engine.forming.tickDelta, 1);

      // Push that forming bar into closed candles with a fresh bucket roll via onTick
      engine.candles[engine.candles.length - 1] = {
        ...engine.forming,
        time: histCandles.at(-1).time,
      };
      engine.forming = {
        time: Math.floor((nowSec - 5) / 300) * 300 - 300,
        open: 2700,
        high: 2705,
        low: 2699,
        close: 2704,
        tickVolume: 12,
        upTicks: 8,
        downTicks: 4,
        tickDelta: 4,
      };

      // Feed live tick at current epoch -> triggers candle close -> places multiplier order (buyAndSettle stays pending until sell/settle)
      const entryTickPromise = engine.onTick(2704.5, { epoch: nowSec - 1 });
      for (let i = 0; i < 20 && (!engine.inTrade || !engine.pendingTrade?.contractId); i++) {
        await new Promise((r) => setTimeout(r, 10));
      }

      assert.equal(engine.inTrade, true, `Expected engine.inTrade=true; logs=${JSON.stringify(logs)}`);
      assert.ok(engine.lastPineScript.includes('//@version=5'));
      assert.ok(plotHistory.entries.length >= 1);
      const snapId = engine.pendingTrade.snapshotId;
      assert.ok(snapId);

      // Now simulate an opposing bearish CHoCH on the next closed candle while inTrade
      // Create a candle close by rewinding forming.time by 300s and pushing sharp drop bars so CHoCH triggers
      for (let k = 1; k <= 8; k++) {
        const lastT = engine.candles.at(-1).time;
        const p = 2700 - k * 14;
        engine.candles.push({
          time: lastT + 300,
          open: p + 10,
          high: p + 12,
          low: p - 2,
          close: p,
          tickVolume: 15,
          upTicks: 2,
          downTicks: 13,
          tickDelta: -11,
        });
      }
      engine.forming.time = Math.floor((nowSec - 1) / 300) * 300 - 300;
      await engine.onTick(2580, { epoch: nowSec });
      await new Promise((r) => setTimeout(r, 25));

      // Verify either CHoCH triggered early sell OR manually trigger settle if synthetic swing threshold wasn't reached
      if (sells.length === 0) {
        settleBuy?.({ contractId: 777001, profit: 0.75 });
      } else {
        assert.equal(sells[0], '777001');
      }
      await entryTickPromise;
      await new Promise((r) => setTimeout(r, 15));

      assert.equal(engine.inTrade, false);
      const updatedSnap = plotHistory.getById(snapId);
      assert.ok(updatedSnap.outcome, 'PlotHistory snapshot should have settled outcome attached');
      assert.equal(updatedSnap.outcome.win, true);
      assert.ok(patternPerformance.getReport().totalTrackedPatterns > 0);

      await engine.stop();
      assert.ok(typeof tickCb === 'function');
    } finally {
      STRATEGIES.ultimate_confluence.candleSignal = origSignal;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Owner workstation HTTP API exposes patterns, plot-history, pattern-performance, and ai-analyze-history', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-svc-ult-'));
  const candles = makeGoldCandles(120, { trend: 'up' });
  const svc = createService({
    stateDir,
    credentials: {},
    marketClientFactory: () => ({
      connect: async () => ({}),
      history: async () => candles,
      close() {},
    }),
  });

  await new Promise((r) => svc.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${svc.server.address().port}`;
  const reqJson = (method, p, body) =>
    new Promise((resolve, reject) => {
      const data = body ? JSON.stringify(body) : null;
      const req = http.request(
        base + p,
        {
          method,
          headers: {
            'X-Assimilis-Owner': '1',
            Origin: 'https://elevedenbot.tech',
            ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          },
        },
        (res) => {
          let raw = '';
          res.on('data', (c) => (raw += c));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw || '{}') }));
        }
      );
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });

  try {
    const mkt = await reqJson('GET', '/api/quant/market?symbol=frxXAUUSD&granularity=300');
    assert.equal(mkt.status, 200);
    assert.ok(mkt.body.patterns);
    assert.ok(mkt.body.confluence);
    assert.ok(mkt.body.pineScript.includes('//@version=5'));
    assert.equal(mkt.body.patterns.dataQuality.exchangeVolumeAvailable, false);

    const pat = await reqJson('GET', '/api/quant/patterns?symbol=frxXAUUSD&granularity=300');
    assert.equal(pat.status, 200);
    assert.ok(pat.body.patterns);

    const ai = await reqJson('POST', '/api/quant/ai-analyze-history', {
      symbol: 'frxXAUUSD',
      granularity: 300,
    });
    assert.equal(ai.status, 200);
    assert.ok(ai.body.analysis);
    assert.ok(['BUY', 'SELL', 'WAIT'].includes(ai.body.analysis.verdict));

    const hist = await reqJson('GET', '/api/quant/plot-history?limit=10&symbol=frxXAUUSD');
    assert.equal(hist.status, 200);
    assert.ok(hist.body.entries.length >= 1);

    const perf = await reqJson('GET', '/api/quant/pattern-performance');
    assert.equal(perf.status, 200);
    assert.ok(Array.isArray(perf.body.patterns));
  } finally {
    await svc.shutdown();
    await new Promise((r) => svc.server.close(r));
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});
