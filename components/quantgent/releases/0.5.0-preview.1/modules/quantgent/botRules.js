'use strict';
/**
 * Entry rules from the Deriv bot repositories (Free-Dbots, Deriv-Bots-XML, DDBOt), rewritten from
 * scratch. These are the same definitions as research/dbot_strategies.py, which backtests them;
 * see research/reports/BOTS_REPORT.md for which bot each comes from and why every bot's martingale
 * or loss-recovery stake was rejected. Only the entry idea is kept. Stakes always come from the
 * risk engine.
 *
 * Each rule reads a price series (ticks on synthetic markets, closed-candle closes on candle
 * markets) and decides at its LAST element: 'CALL' (up), 'PUT' (down) or null.
 * tickOnly rules need tick data (digits, seconds, 1-minute candles) and are not offered on candles.
 */
const sma = (p, n) => p.map((_, i) => i < n - 1 ? null : p.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n);
function ema(p, n) {
  const out = new Array(p.length).fill(null), k = 2 / (n + 1);
  for (let i = n - 1; i < p.length; i++) out[i] = i === n - 1 ? p.slice(0, n).reduce((a, b) => a + b, 0) / n : p[i] * k + out[i - 1] * (1 - k);
  return out;
}
function emaOf(values, n) {
  const start = values.findIndex(v => v !== null); if (start < 0) return values.map(() => null);
  return [...values.slice(0, start).map(() => null), ...ema(values.slice(start), n)];
}
const wma = (p, n) => p.map((_, i) => i < n - 1 ? null : p.slice(i - n + 1, i + 1).reduce((a, x, j) => a + x * (j + 1), 0) / (n * (n + 1) / 2));
function rsi(p, n = 14) {
  const out = new Array(p.length).fill(null); let gain = 0, loss = 0;
  for (let i = 1; i < p.length; i++) {
    const ch = p[i] - p[i - 1], g = Math.max(ch, 0), l = Math.max(-ch, 0);
    if (i <= n) { gain += g / n; loss += l / n; } else { gain = (gain * (n - 1) + g) / n; loss = (loss * (n - 1) + l) / n; }
    if (i >= n) out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}
function bands(p, n = 20, k = 2) {
  const mid = sma(p, n);
  return p.map((_, i) => { if (mid[i] === null) return null; const w = p.slice(i - n + 1, i + 1), sd = Math.sqrt(w.reduce((a, x) => a + (x - mid[i]) ** 2, 0) / n); return { up: mid[i] + k * sd, mid: mid[i], lo: mid[i] - k * sd }; });
}
function macd(p, f, s, sig) { const a = ema(p, f), b = ema(p, s), line = a.map((x, i) => x === null || b[i] === null ? null : x - b[i]); return [line, emaOf(line, sig)]; }
const lastDigit = (price, pip = 3) => Math.round(price * 10 ** pip) % 10;
const PARITY = { '22222': 'CALL', '11111': 'PUT', '12121': 'CALL', '21212': 'PUT', '22122': 'PUT', '11211': 'CALL', '11122': 'PUT', '22211': 'CALL' };

const at = arr => arr[arr.length - 1];
const R = {
  always_call: { title: 'Buy up every time (control)', duration: 5, warmup: 2, rule: () => 'CALL' },
  always_put: { title: 'Buy down every time (control)', duration: 10, warmup: 2, rule: () => 'PUT' },
  streak3_follow: { title: 'Three moves the same way, follow', duration: 2, warmup: 5, rule: p => {
    const i = p.length - 1, up = [0, 1, 2].every(j => p[i - j] > p[i - j - 1]), dn = [0, 1, 2].every(j => p[i - j] < p[i - j - 1]);
    return up ? 'CALL' : dn ? 'PUT' : null; } },
  streak3_fade: { title: 'Three moves the same way, fade', duration: 5, warmup: 5, rule: p => {
    const r = R.streak3_follow.rule(p); return r === 'CALL' ? 'PUT' : r === 'PUT' ? 'CALL' : null; } },
  extreme_fade: { title: 'Fade a new 20-period high or low', duration: 8, warmup: 21, rule: p => {
    const w = p.slice(-20), x = at(p); return x === Math.max(...w) ? 'PUT' : x === Math.min(...w) ? 'CALL' : null; } },
  lookback10: { title: 'Above where it was 10 periods ago', duration: 3, warmup: 12, rule: p => {
    const a = p[p.length - 11], x = at(p); return a < x ? 'CALL' : a > x ? 'PUT' : null; } },
  sma3_follow: { title: 'Above its 3-period average', duration: 7, warmup: 4, rule: p => { const m = at(sma(p, 3)); return at(p) > m ? 'CALL' : at(p) < m ? 'PUT' : null; } },
  rsi_sma_trend: { title: 'RSI(14) and SMA 30/70 agree', duration: 5, warmup: 75, rule: p => {
    const r = at(rsi(p, 14)), a = at(sma(p, 30)), b = at(sma(p, 70)), x = at(p);
    return r > 65 && x > a && a > b ? 'CALL' : r < 30 && x < a && a < b ? 'PUT' : null; } },
  rsi_sma_sensei: { title: 'RSI(14) and SMA 14/21 agree', duration: 50, warmup: 25, rule: p => {
    const r = at(rsi(p, 14)), a = at(sma(p, 14)), b = at(sma(p, 21)), x = at(p);
    return r > 65 && x > a && a > b ? 'CALL' : r < 30 && x < a && a < b ? 'PUT' : null; } },
  bb_revert: { title: 'Fade the Bollinger bands', duration: 5, warmup: 21, rule: p => { const b = at(bands(p)); return at(p) >= b.up ? 'PUT' : at(p) <= b.lo ? 'CALL' : null; } },
  macd_12_26_9: { title: 'MACD(12,26,9) above signal', duration: 5, warmup: 40, rule: p => { const [l, s] = macd(p, 12, 26, 9); return at(s) === null ? null : at(l) > at(s) ? 'CALL' : at(l) < at(s) ? 'PUT' : null; } },
  macd_3_5_5: { title: 'MACD(3,5,5) above signal', duration: 7, warmup: 12, rule: p => { const [l, s] = macd(p, 3, 5, 5); return at(s) === null ? null : at(l) > at(s) ? 'CALL' : at(l) < at(s) ? 'PUT' : null; } },
  wma_sma_cross: { title: 'WMA(14) crosses SMA(10)', duration: 3, warmup: 16, rule: p => {
    const w = wma(p, 14), s = sma(p, 10), i = p.length - 1;
    return w[i - 1] < s[i - 1] && w[i] > s[i] ? 'CALL' : w[i - 1] > s[i - 1] && w[i] < s[i] ? 'PUT' : null; } },
  tick_majority5: { title: 'Most of the last 5 moves went one way', duration: 5, warmup: 7, rule: p => {
    const i = p.length - 1; let up = 0; for (let j = i - 4; j <= i; j++) if (p[j] > p[j - 1]) up++; return up > 2 ? 'CALL' : up < 3 ? 'PUT' : null; } },
  binogator_reversal: { title: 'Reversal after a three-move run', duration: 10, warmup: 6, rule: p => {
    const i = p.length - 1, [t2, t3, t4, t5] = [p[i - 1], p[i - 2], p[i - 3], p[i - 4]];
    if (t2 < t3 && t3 < t4 && t4 > t5) return p[i] > t3 ? 'CALL' : null;
    if (t2 > t3 && t3 > t4 && t4 < t5) return p[i] < t3 ? 'PUT' : null; return null; } },
  bb_mid_streak: { title: 'Six periods on one side of the Bollinger middle, fade the drift', duration: 1, warmup: 26, rule: p => {
    const mid = at(bands(p)).mid, w = p.slice(-6); if (!(w.every(x => x > mid) || w.every(x => x < mid))) return null;
    return w[0] > w[5] ? 'PUT' : w[0] < w[5] ? 'CALL' : null; } },
  premium_sma_rsi: { title: 'Nested averages and RSI', duration: 7, warmup: 52, rule: p => {
    const [s50, s40, s12, s5, r10, r3] = [at(sma(p, 50)), at(sma(p, 40)), at(sma(p, 12)), at(sma(p, 5)), at(rsi(p, 10)), at(rsi(p, 3))];
    if (s40 > s50) return s5 > s12 ? (r3 > r10 ? 'CALL' : null) : r3 > 85 ? 'PUT' : null;
    if (s40 < s50) return s5 < s12 ? (r3 < r10 ? 'PUT' : null) : r3 < 15 ? 'CALL' : null; return null; } },
  digit_parity: { title: 'Even/odd pattern of the last five digits', duration: 5, warmup: 6, tickOnly: true, rule: (p, ctx) => {
    const code = [0, 1, 2, 3, 4].map(j => lastDigit(p[p.length - 1 - j], ctx?.pipSize ?? 3) % 2 === 0 ? '2' : '1').join(''); return PARITY[code] || null; } },
  clock_rule: { title: 'Second of the minute', duration: 5, warmup: 2, tickOnly: true, rule: (p, ctx) => {
    const s = Math.floor(ctx?.epoch ?? Date.now() / 1000) % 60; return s < 2 ? 'PUT' : s > 28 && s < 32 ? 'CALL' : null; } },
};

module.exports = { RULES: R, sma, ema, rsi, wma, bands, macd, lastDigit };
