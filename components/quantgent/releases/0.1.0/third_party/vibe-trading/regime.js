"use strict";
// Adapted from HKUDS/Vibe-Trading at d7f1b9e22b42c10197497a8e2cac4f0e2cc9ca1e.
// Copyright (c) 2026 Vibe-Trading Contributors. MIT; full licence in ./LICENSE.
// See SOURCE.json and reference.py for the exact upstream functions.
function detectRegimes(
  density,
  {
    smoothWindow = 5,
    enterThreshold = 0.65,
    exitThreshold = 0.45,
    initialFused = false,
  } = {},
) {
  if (
    !Array.isArray(density) ||
    density.length > 10000 ||
    !Number.isInteger(smoothWindow) ||
    smoothWindow < 1 ||
    smoothWindow > 1000 ||
    ![enterThreshold, exitThreshold].every(Number.isFinite) ||
    exitThreshold >= enterThreshold
  )
    throw new Error("Invalid regime parameters.");
  let fused = !!initialFused;
  return density.map((value, i) => {
    if (value !== null && !Number.isFinite(value))
      throw new Error("Density must contain finite values or null.");
    const window = density
      .slice(Math.max(0, i - smoothWindow + 1), i + 1)
      .filter(Number.isFinite);
    const smoothed = window.length
      ? window.reduce((a, b) => a + b, 0) / window.length
      : null;
    if (smoothed !== null) {
      if (!fused && smoothed >= enterThreshold) fused = true;
      else if (fused && smoothed <= exitThreshold) fused = false;
    }
    return { density: value, smoothed, fused: Number(fused) };
  });
}
function pathMetrics(pnls, initialCapital, barsPerYear = 1) {
  if (
    !Array.isArray(pnls) ||
    pnls.length > 10000 ||
    pnls.some((v) => !Number.isFinite(v)) ||
    !Number.isFinite(initialCapital) ||
    initialCapital <= 0 ||
    !Number.isFinite(barsPerYear) ||
    barsPerYear <= 0
  )
    throw new Error("Invalid equity path.");
  const equity = [initialCapital],
    returns = [];
  let peak = initialCapital,
    maxDd = 0,
    totalPnl = 0;
  for (const pnl of pnls) {
    const previous = equity.at(-1);
    totalPnl += pnl;
    const next = initialCapital + totalPnl;
    equity.push(next);
    returns.push(previous !== 0 ? (next - previous) / previous : 0);
    peak = Math.max(peak, next);
    maxDd = Math.min(maxDd, (next - peak) / (peak > 0 ? peak : 1));
  }
  if (!returns.length) returns.push(0);
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length,
    std = Math.sqrt(
      returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length,
    );
  return {
    sharpe: (mean / (std + 1e-10)) * Math.sqrt(barsPerYear),
    max_dd: maxDd,
  };
}
module.exports = { detectRegimes, pathMetrics };
