"use strict";
// Original implementations of standard indicators. Callers supply only observed prices.
const ready = (xs, n) =>
  Array.isArray(xs) &&
  Number.isInteger(n) &&
  n > 0 &&
  xs.length >= n &&
  xs.every(Number.isFinite);
function sma(xs, n) {
  return ready(xs, n) ? xs.slice(-n).reduce((a, b) => a + b, 0) / n : null;
}
function ema(xs, n) {
  if (!ready(xs, n)) return null;
  let value = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const alpha = 2 / (n + 1);
  for (let i = n; i < xs.length; i++) value += alpha * (xs[i] - value);
  return value;
}
function rsi(xs, n = 14) {
  if (!ready(xs, n + 1)) return null;
  let gain = 0,
    loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = xs[i] - xs[i - 1];
    gain += Math.max(0, d) / n;
    loss += Math.max(0, -d) / n;
  }
  for (let i = n + 1; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1];
    gain = (gain * (n - 1) + Math.max(0, d)) / n;
    loss = (loss * (n - 1) + Math.max(0, -d)) / n;
  }
  return loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
}
function bollinger(xs, n = 20, deviations = 2) {
  const middle = sma(xs, n);
  if (middle === null || !Number.isFinite(deviations) || deviations <= 0)
    return null;
  const sd = Math.sqrt(
    xs.slice(-n).reduce((a, x) => a + (x - middle) ** 2, 0) / n,
  );
  return {
    middle,
    upper: middle + deviations * sd,
    lower: middle - deviations * sd,
    sd,
  };
}
// Kaufman efficiency: absolute displacement / total path length. 0 = chop, 1 = trend.
function efficiencyRatio(xs, n = 20) {
  if (!ready(xs, n + 1)) return null;
  const recent = xs.slice(-n - 1);
  let path = 0;
  for (let i = 1; i < recent.length; i++)
    path += Math.abs(recent[i] - recent[i - 1]);
  return path ? Math.abs(recent.at(-1) - recent[0]) / path : 0;
}
function lastDigit(price, pipSize = 2) {
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(pipSize) ||
    pipSize < 0 ||
    pipSize > 8
  )
    return null;
  return Number(price.toFixed(pipSize).slice(-1));
}
module.exports = { sma, ema, rsi, bollinger, efficiencyRatio, lastDigit };
