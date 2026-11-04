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
function listStrategies() { return Object.entries(STRATEGIES).map(([id, s]) => ({ id, name: s.name, blurb: s.blurb, warmup: s.warmup, demoOnly: !!s.demoOnly, duration: s.duration, durationUnit: s.durationUnit })); }
module.exports = { STRATEGIES, listStrategies, sma, lastDigit };
