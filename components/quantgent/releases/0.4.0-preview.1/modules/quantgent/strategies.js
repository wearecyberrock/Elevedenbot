'use strict';
const { sma, ema, rsi, bollinger, efficiencyRatio, lastDigit } = require('./indicators');
// Fixed hypotheses, not calibrated probabilities. Supply only prices observed at the decision tick.
const STRATEGIES = {
  trend_follow: {
    name: 'EMA + RSI Trend',
    blurb: '12/26 EMA crossover with RSI confirmation and a trend-efficiency filter. Test on recorded ticks first; indicators do not establish an edge.',
    warmup: 60, duration: 5, durationUnit: 't',
    signal(prices) {
      if (prices.length < this.warmup) return null;
      const prev = prices.slice(0, -1), fast = ema(prices, 12), slow = ema(prices, 26);
      const fastPrev = ema(prev, 12), slowPrev = ema(prev, 26), strength = rsi(prices), efficiency = efficiencyRatio(prices);
      if (efficiency < 0.25) return null;
      if (fastPrev <= slowPrev && fast > slow && strength > 50 && strength < 75) return { type: 'CALL', reason: 'Bullish EMA cross, RSI confirmation and trend filter' };
      if (fastPrev >= slowPrev && fast < slow && strength < 50 && strength > 25) return { type: 'PUT', reason: 'Bearish EMA cross, RSI confirmation and trend filter' };
      return null;
    }
  },
  mean_reversion: {
    name: 'Bollinger + RSI Re-entry',
    blurb: 'Waits for price to return inside a 20-tick, 2-SD band after an RSI extreme; skips strong trends. Experimental, with no guaranteed return.',
    warmup: 60, duration: 5, durationUnit: 't',
    signal(prices) {
      if (prices.length < this.warmup || efficiencyRatio(prices) > 0.45) return null;
      const prev = prices.slice(0, -1), before = bollinger(prev), now = bollinger(prices), strength = rsi(prev);
      if (!before?.sd || !now?.sd) return null;
      if (prev.at(-1) < before.lower && prices.at(-1) >= now.lower && strength < 35) return { type: 'CALL', reason: 'Lower-band re-entry after RSI oversold in a ranging market' };
      if (prev.at(-1) > before.upper && prices.at(-1) <= now.upper && strength > 65) return { type: 'PUT', reason: 'Upper-band re-entry after RSI overbought in a ranging market' };
      return null;
    }
  },
  donchian_breakout: {
    name: 'Donchian Breakout',
    blurb: 'Breaks the previous 20-tick channel with RSI and trend-efficiency confirmation. Channel bounds exclude the current tick.',
    warmup: 60, duration: 5, durationUnit: 't',
    signal(prices) {
      if (prices.length < this.warmup || efficiencyRatio(prices) < 0.35) return null;
      const prior = prices.slice(-21, -1), strength = rsi(prices), price = prices.at(-1);
      if (price > Math.max(...prior) && strength >= 55 && strength <= 80) return { type: 'CALL', reason: 'Break above prior Donchian channel with trend confirmation' };
      if (price < Math.min(...prior) && strength <= 45 && strength >= 20) return { type: 'PUT', reason: 'Break below prior Donchian channel with trend confirmation' };
      return null;
    }
  },
  digit_differ: {
    name: 'Even/Odd Baseline · demo only',
    blurb: 'Research baseline: repeats parity after four matching digits. Independent random digits have no memory; streaks do not improve the next tick’s odds.',
    demoOnly: true, warmup: 6, duration: 1, durationUnit: 't',
    signal(prices, { pipSize = 2 } = {}) {
      if (prices.length < this.warmup) return null;
      const digits = prices.slice(-4).map(p => lastDigit(p, pipSize));
      if (digits.some(d => d === null)) return null;
      if (digits.every(d => d % 2 === 0)) return { type: 'DIGITEVEN', reason: 'Even-streak research baseline (not predictive evidence)' };
      if (digits.every(d => d % 2 === 1)) return { type: 'DIGITODD', reason: 'Odd-streak research baseline (not predictive evidence)' };
      return null;
    }
  }
};
// Strategies run on ticks (synthetic Rise/Fall) unless marked candleOnly; on candle markets
// (gold and other Multiplier markets) a tick strategy reads closed-candle closes instead, and a
// CALL/PUT becomes an up/down Multiplier with an ATR stop. digit_differ is tick-only.
STRATEGIES.digit_differ.tickOnly = true;

const { analyse } = require('./structure');
STRATEGIES.zone_bounce = {
  name: 'Gold Zone Bounce (structure)',
  blurb: 'Buys a bounce from a support zone (sells from resistance) when at least 2 of 5 confluence conditions agree; stop 0.5 ATR beyond the zone, target 2R. Research: no out-of-sample edge yet (see research/reports/GOLD_REPORT.md).',
  candleOnly: true, warmup: 60, minConfluence: 2, near: 1, stopAtr: 0.5, rr: 2,
  candleSignal(candles) {
    const a = analyse(candles); if (!a) return null;
    const long = a.support && a.dSupport <= this.near && a.confLong >= this.minConfluence ? a.confLong : 0;
    const short = a.resistance && a.dResistance <= this.near && a.confShort >= this.minConfluence ? a.confShort : 0;
    if (!long && !short || long === short) return null;
    const up = long > short, stop = up ? a.support.low - this.stopAtr * a.atr : a.resistance.high + this.stopAtr * a.atr;
    const stopDistance = Math.abs(a.close - stop);
    if (stopDistance < 0.5 * a.atr || stopDistance > 4 * a.atr) return null;
    return { type: up ? 'MULTUP' : 'MULTDOWN', stopDistance, rr: this.rr, atr: a.atr,
      reason: (up ? 'Support' : 'Resistance') + ' zone bounce, confluence ' + (up ? a.confLong : a.confShort) + '/5, ' + (up ? a.support.touches : a.resistance.touches) + ' touches' };
  }
};

// London breakout (research/gold_setups.py): the first gold setup positive in every out-of-sample fold
// (+0.32R a trade, 95% range +0.05..+0.60, 68 trades, positive at 2x costs). It misses only the strict
// multiple-testing gate, so it is a CANDIDATE that the demo run must confirm.
STRATEGIES.london_breakout = {
  name: 'Gold London Breakout (H1) · candidate',
  blurb: 'Asian range = 00:00-06:59 UTC. Between 07:00 and 10:59 UTC the first H1 close outside it is traded in that direction: stop at the range middle, target 1.5x the range, closed by 20:00 UTC. Research: positive in all 6 out-of-sample folds, not yet past the strict multiple-testing gate.',
  candleOnly: true, granularity: 3600, warmup: 30, research: 'candidate',
  candleSignal(candles) {
    const last = candles.at(-1), t = new Date(last.time * 1000), h = t.getUTCHours();
    if (h < 7 || h > 10) return null;
    const day = Math.floor(last.time / 86400), today = candles.filter(c => Math.floor(c.time / 86400) === day);
    const asian = today.filter(c => new Date(c.time * 1000).getUTCHours() < 7);
    if (asian.length < 5) return null;
    const hi = Math.max(...asian.map(c => c.high)), lo = Math.min(...asian.map(c => c.low)), mid = (hi + lo) / 2;
    const session = today.filter(c => { const x = new Date(c.time * 1000).getUTCHours(); return x >= 7 && c.time < last.time; });
    if (session.some(c => c.close > hi || c.close < lo)) return null;            // only the first breakout of the day
    const holdBars = Math.max(1, 20 - h), range = hi - lo;
    if (last.close > hi) return { type: 'MULTUP', stopDistance: last.close - mid, rr: 1.5 * range / (last.close - mid), holdBars, reason: 'London breakout above the Asian range ' + lo.toFixed(2) + '-' + hi.toFixed(2) };
    if (last.close < lo) return { type: 'MULTDOWN', stopDistance: mid - last.close, rr: 1.5 * range / (mid - last.close), holdBars, reason: 'London breakout below the Asian range ' + lo.toFixed(2) + '-' + hi.toFixed(2) };
    return null;
  }
};
STRATEGIES.zone_bounce.research = 'rejected';
STRATEGIES.london_breakout.group = '1 Gold · research candidate (pattern found, demo to confirm)';
STRATEGIES.london_breakout.sortKey = 100;

const { scoreConfluence } = require('./confluenceEngine');
STRATEGIES.ultimate_confluence = {
  name: 'Ultimate Confluence Bot (172 Patterns + MTF)',
  blurb: 'Runs all 8 deterministic pattern modules (Harmonic, Classical, Candlestick, SMC, S/R, Elliott/Wyckoff, Indicators, Tick-Volume/Liquidity) with weighted confluence gating, structural SL/TP, and self-calibrating pattern performance.',
  candleOnly: true,
  warmup: 45,
  group: '1 Gold · research candidate (pattern found, demo to confirm)',
  sortKey: 90,
  candleSignal(candles, ctx = {}) {
    const conf = scoreConfluence(candles, {
      symbol: ctx.symbol || 'frxXAUUSD',
      detection: ctx.detection || null,
      patternPerformance: ctx.patternPerformance || null,
      multiTimeframe: ctx.multiTimeframe || null,
      minScore: ctx.minScore,
      minCategories: ctx.minCategories,
      minRR: ctx.minRR,
    });
    if (conf.verdict !== 'BUY' && conf.verdict !== 'SELL') return null;
    const stopDistance = Math.abs(conf.entryPrice - conf.stopLoss);
    if (!(stopDistance > 0)) return null;
    return {
      type: conf.verdict === 'BUY' ? 'MULTUP' : 'MULTDOWN',
      stopDistance,
      rr: conf.riskReward,
      atr: conf.atr,
      confluence: conf,
      detection: conf.detection,
      reason: `Confluence ${conf.verdict} (${conf.netScore} pts across ${conf.agreeingCategories.join(', ')}, R:R ${conf.riskReward})`,
    };
  },
};

for (const id of ['zone_bounce', 'trend_follow', 'mean_reversion', 'donchian_breakout']) STRATEGIES[id].group = '2 Quantgent strategies (no edge found yet)';
STRATEGIES.digit_differ.group = '5 Synthetic · digit bots (random market, negative odds)';

const { RULES } = require('./botRules');
for (const [key, r] of Object.entries(RULES)) {
  STRATEGIES['bot_' + key] = {
    name: 'Bot rule · ' + r.title, botRule: key, tickOnly: !!r.tickOnly,
    blurb: 'Entry rule rewritten from the Deriv bot repositories (stake and martingale recovery removed). Backtest: no edge on Volatility 10/25 Rise/Fall (research/reports/SYNTHETIC_REPORT.md).',
    warmup: Math.max(r.warmup, 10), duration: r.duration, durationUnit: 't',
    group: '3 Rewritten bot rules (no edge found)',
    signal(prices, ctx = {}) {
      if (prices.length < this.warmup) return null;
      const side = r.rule(prices, ctx);
      return side ? { type: side, reason: 'Bot rule ' + key + ': ' + r.title } : null;
    }
  };
}

// Every runnable, non-risky bot from the Deriv bot repositories, run by its own logic (xmlBot.js).
Object.assign(STRATEGIES, require('./xmlBot').strategies());

function listStrategies() {
  return Object.entries(STRATEGIES).sort(([, a], [, b]) => (a.group || '').localeCompare(b.group || '') || (b.sortKey ?? 0) - (a.sortKey ?? 0)).map(([id, s]) => ({ id, name: s.name, blurb: s.blurb, warmup: s.warmup, demoOnly: !!s.demoOnly,
    duration: s.duration, durationUnit: s.durationUnit, kind: s.xmlBot ? 'bot' : s.botRule ? 'rule' : 'core', group: s.group || null, research: s.research || null, retired: !!s.retired, replay: s.replay || null, source: s.source || null, modes: s.candleOnly ? ['multiplier'] : s.tickOnly ? ['risefall'] : ['risefall', 'multiplier'] }));
}
module.exports = { STRATEGIES, listStrategies, sma, lastDigit };
