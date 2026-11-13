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

const { RULES } = require('./botRules');
for (const [key, r] of Object.entries(RULES)) {
  STRATEGIES['bot_' + key] = {
    name: 'Bot rule · ' + r.title, botRule: key, tickOnly: !!r.tickOnly,
    blurb: 'Entry rule rewritten from the Deriv bot repositories (stake and martingale recovery removed). Backtest: no edge on Volatility 10/25 Rise/Fall (research/reports/SYNTHETIC_REPORT.md).',
    warmup: Math.max(r.warmup, 10), duration: r.duration, durationUnit: 't',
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
  return Object.entries(STRATEGIES).map(([id, s]) => ({ id, name: s.name, blurb: s.blurb, warmup: s.warmup, demoOnly: !!s.demoOnly,
    duration: s.duration, durationUnit: s.durationUnit, kind: s.xmlBot ? 'bot' : s.botRule ? 'rule' : 'core', source: s.source || null, modes: s.candleOnly ? ['multiplier'] : s.tickOnly ? ['risefall'] : ['risefall', 'multiplier'] }));
}
module.exports = { STRATEGIES, listStrategies, sma, lastDigit };
