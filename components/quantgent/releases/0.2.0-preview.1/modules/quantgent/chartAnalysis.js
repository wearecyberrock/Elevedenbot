"use strict";
const { ema, rsi, bollinger } = require("./indicators");
function validateCandles(rows) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 5000)
    throw new Error("Supply 2–5,000 OHLCV candles.");
  let previous = 0;
  return rows.map((c) => {
    const out = Object.fromEntries(
      ["time", "open", "high", "low", "close", "volume"].map((k) => [
        k,
        Number(c[k] ?? (k === "volume" ? 0 : NaN)),
      ]),
    );
    if (
      !Object.values(out).every(Number.isFinite) ||
      !Number.isInteger(out.time) ||
      out.time <= previous ||
      out.open <= 0 ||
      out.low <= 0 ||
      out.close <= 0 ||
      out.high < Math.max(out.open, out.close, out.low) ||
      out.low > Math.min(out.open, out.close) ||
      out.volume < 0
    )
      throw new Error(
        "Candles need increasing UTC-second timestamps and valid positive OHLC prices.",
      );
    previous = out.time;
    return out;
  });
}
function atr(candles, period = 14) {
  if (candles.length < period + 1) return null;
  let value = 0;
  for (let i = 1; i < candles.length; i++) {
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close),
    );
    if (i <= period) value += tr / period;
    else value = (value * (period - 1) + tr) / period;
  }
  return value;
}
function pivots(candles, width = 3) {
  const result = [];
  for (let i = width; i < candles.length - width; i++) {
    const left = candles.slice(i - width, i),
      right = candles.slice(i + 1, i + width + 1);
    // Select the final point of an equal-price plateau; a completely flat run is not a swing.
    if (
      left.every((c) => c.high <= candles[i].high) &&
      right.every((c) => c.high < candles[i].high)
    )
      result.push({
        kind: "high",
        index: i,
        time: candles[i].time,
        price: candles[i].high,
        confirmedAt: candles[i + width].time,
      });
    if (
      left.every((c) => c.low >= candles[i].low) &&
      right.every((c) => c.low > candles[i].low)
    )
      result.push({
        kind: "low",
        index: i,
        time: candles[i].time,
        price: candles[i].low,
        confirmedAt: candles[i + width].time,
      });
  }
  return result;
}
function regression(candles) {
  const xs = candles.slice(-60),
    n = xs.length,
    meanX = (n - 1) / 2,
    meanY = xs.reduce((a, c) => a + c.close, 0) / n;
  let numerator = 0,
    denominator = 0;
  xs.forEach((c, i) => {
    numerator += (i - meanX) * (c.close - meanY);
    denominator += (i - meanX) ** 2;
  });
  const slope = denominator ? numerator / denominator : 0,
    intercept = meanY - slope * meanX;
  const sd = Math.sqrt(
    xs.reduce((a, c, i) => a + (c.close - (intercept + slope * i)) ** 2, 0) /
      Math.max(1, n - 2),
  );
  return {
    slope,
    residualSd: sd,
    start: { time: xs[0].time, value: intercept },
    end: { time: xs.at(-1).time, value: intercept + slope * (n - 1) },
  };
}
function analyzeCandles(input) {
  const candles = validateCandles(input),
    closes = candles.map((c) => c.close),
    volatility = atr(candles),
    swings = pivots(candles),
    latest = candles.at(-1);
  const tolerance = Math.max(
      (volatility || latest.close * 0.005) * 0.5,
      latest.close * 0.0001,
    ),
    clusters = [];
  for (const p of swings.slice(-80)) {
    let level = clusters.find((x) => Math.abs(x.price - p.price) <= tolerance);
    if (level) {
      level.price =
        (level.price * level.touches + p.price) / (level.touches + 1);
      level.touches++;
      level.lastTouch = p.time;
    } else clusters.push({ price: p.price, touches: 1, lastTouch: p.time });
  }
  const levels = clusters
    .sort((a, b) => b.touches - a.touches || b.lastTouch - a.lastTouch)
    .slice(0, 8)
    .map((l) => ({
      ...l,
      side: l.price > latest.close ? "resistance" : "support",
      lower: l.price - tolerance / 2,
      upper: l.price + tolerance / 2,
    }));
  const last = swings.at(-1),
    opposite = last
      ? [...swings]
          .reverse()
          .find((p) => p.kind !== last.kind && p.index < last.index)
      : null;
  const fibonacci =
    last && opposite
      ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((r) => ({
          ratio: r,
          price: last.price + (opposite.price - last.price) * r,
        }))
      : [];
  const channel = regression(candles),
    totalVolume = candles.reduce((a, c) => a + c.volume, 0);
  return {
    candles: candles.length,
    asOf: latest.time,
    lastClose: latest.close,
    atr14: volatility,
    rsi14: rsi(closes),
    ema20: ema(closes, 20),
    ema50: ema(closes, 50),
    bollinger: bollinger(closes),
    vwap: totalVolume
      ? candles.reduce(
          (a, c) => a + ((c.high + c.low + c.close) / 3) * c.volume,
          0,
        ) / totalVolume
      : null,
    levels,
    pivots: swings.slice(-30),
    fibonacci,
    channel,
    trend:
      channel.slope > 0 ? "rising" : channel.slope < 0 ? "falling" : "flat",
    notes: [
      "Pivots require three later closed candles for confirmation; their historical position is not an earlier signal.",
      "Bands, trend channels and Fibonacci are descriptive geometry, not a forecast or probability of profit.",
      "ATR describes candle volatility; a binary contract has a fixed stake at risk, not a conventional stop-loss.",
    ],
  };
}
module.exports = { validateCandles, atr, pivots, regression, analyzeCandles };
