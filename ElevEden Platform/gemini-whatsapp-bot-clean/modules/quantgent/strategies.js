'use strict';
/**
 * Quantgent trading strategies. Each strategy reads the recent tick history and returns a
 * signal: null (do nothing) or { type, duration, durationUnit, barrier?, reason }.
 *
 * Honesty: these are simple, transparent rules — not secret or "guaranteed". On Deriv's
 * synthetic indices (random-number markets) they manage entries and discipline; they do not
 * promise an edge. Every strategy says, in plain words, what it does.
 */

// --- small helpers over a rolling array of prices ---
const sma = (a, n) => a.length < n ? null : a.slice(-n).reduce((s, x) => s + x, 0) / n;
const lastDigit = (price, pip = 2) => Number(String(Math.round(price * 10 ** pip)).slice(-1));

const STRATEGIES = {
  trend_follow: {
    name: 'Trend Follow',
    blurb: 'Buys Rise when the short average crosses above the long average, Fall when it crosses below. A classic moving-average cross.',
    warmup: 25,
    duration: 5, durationUnit: 't',
    signal(prices) {
      const fastPrev = sma(prices.slice(0, -1), 5), slowPrev = sma(prices.slice(0, -1), 20);
      const fast = sma(prices, 5), slow = sma(prices, 20);
      if (fast == null || slow == null || fastPrev == null || slowPrev == null) return null;
      if (fastPrev <= slowPrev && fast > slow) return { type: 'CALL', reason: 'Short average crossed above long' };
      if (fastPrev >= slowPrev && fast < slow) return { type: 'PUT', reason: 'Short average crossed below long' };
      return null;
    }
  },

  mean_reversion: {
    name: 'Mean Reversion',
    blurb: 'When price stretches far from its recent average, bets it snaps back: Rise if far below, Fall if far above.',
    warmup: 25,
    duration: 5, durationUnit: 't',
    signal(prices) {
      const avg = sma(prices, 20); if (avg == null) return null;
      const recent = prices.slice(-20);
      const sd = Math.sqrt(recent.reduce((s, x) => s + (x - avg) ** 2, 0) / recent.length);
      if (sd === 0) return null;
      const z = (prices.at(-1) - avg) / sd;
      if (z <= -2) return { type: 'CALL', reason: 'Price stretched ' + z.toFixed(1) + ' SD below average' };
      if (z >= 2) return { type: 'PUT', reason: 'Price stretched ' + z.toFixed(1) + ' SD above average' };
      return null;
    }
  },

  digit_differ: {
    name: 'Even/Odd Follow',
    blurb: 'Watches the last digit of the price. After a run of the same parity, bets it continues one more tick. Short, fast trades.',
    warmup: 6,
    duration: 1, durationUnit: 't',
    signal(prices) {
      if (prices.length < 4) return null;
      const digits = prices.slice(-4).map(p => lastDigit(p));
      const parity = digits.map(d => d % 2);
      if (parity.every(p => p === 0)) return { type: 'DIGITEVEN', reason: 'Four even digits in a row' };
      if (parity.every(p => p === 1)) return { type: 'DIGITODD', reason: 'Four odd digits in a row' };
      return null;
    }
  }
};

function listStrategies() {
  return Object.entries(STRATEGIES).map(([id, s]) => ({ id, name: s.name, blurb: s.blurb, duration: s.duration, durationUnit: s.durationUnit }));
}

module.exports = { STRATEGIES, listStrategies, sma, lastDigit };
