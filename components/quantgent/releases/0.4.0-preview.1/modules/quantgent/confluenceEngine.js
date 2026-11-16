'use strict';

/**
 * Weighted Confluence Scoring Engine (Deriv Gold Ultimate Bot v2.0)
 *
 * Combines all 8 deterministic pattern detector categories + Multi-Timeframe (MTF)
 * trend alignment + self-calibrating PatternPerformance weights + structural SL/TP
 * and Risk/Reward gating to produce BUY / SELL / WAIT verdicts.
 *
 * Also evaluates opposing CHoCH early-exit conditions for open multiplier trades.
 */

const { detectAllPatterns, PATTERN_CATEGORIES } = require('./patterns');
const { emaSeries, normCandles } = require('./patterns/shared');

const CATEGORY_WEIGHTS = {
  harmonic: 1.5,
  smc: 1.4,
  support_resistance: 1.3,
  classical: 1.2,
  mtf: 1.2,
  candlestick: 1.0,
  elliott_wyckoff: 1.0,
  indicator: 0.9,
  volume_liquidity: 0.8,
};

function resampleCandles(candles, factor) {
  if (!Array.isArray(candles) || candles.length < factor * 5) return [];
  const out = [];
  for (let i = 0; i + factor <= candles.length; i += factor) {
    const slice = candles.slice(i, i + factor);
    out.push({
      time: slice[0].time,
      open: slice[0].open,
      high: Math.max(...slice.map((c) => c.high)),
      low: Math.min(...slice.map((c) => c.low)),
      close: slice.at(-1).close,
      volume: slice.reduce((s, c) => s + (c.volume || 0), 0),
      tickVolume: slice.reduce((s, c) => s + (c.tickVolume || 0), 0) || null,
    });
  }
  return out;
}

function scoreTimeframeBias(candles) {
  if (!candles || candles.length < 25) return 'neutral';
  const closes = candles.map((c) => c.close);
  const ema20 = emaSeries(closes, 20).at(-1);
  const ema50 = emaSeries(closes, Math.min(50, closes.length)).at(-1);
  const last = closes.at(-1);
  const prev = closes[Math.max(0, closes.length - 6)];
  if (ema20 !== null && ema50 !== null) {
    if (last > ema20 && ema20 > ema50 && last >= prev) return 'bullish';
    if (last < ema20 && ema20 < ema50 && last <= prev) return 'bearish';
  }
  if (last > prev * 1.001) return 'bullish';
  if (last < prev * 0.999) return 'bearish';
  return 'neutral';
}

function evaluateMTF(candles, options = {}) {
  const mtf = options.multiTimeframe;
  const details = {};
  let source = 'native';

  if (mtf && typeof mtf === 'object' && Object.keys(mtf).length >= 2) {
    for (const [tf, series] of Object.entries(mtf)) {
      details[tf] = scoreTimeframeBias(normCandles(series));
    }
  } else {
    source = 'resampled';
    details['base'] = scoreTimeframeBias(candles);
    const htf4 = resampleCandles(candles, 4);
    const htf12 = resampleCandles(candles, 12);
    if (htf4.length >= 20) details['htf_4x'] = scoreTimeframeBias(htf4);
    if (htf12.length >= 20) details['htf_12x'] = scoreTimeframeBias(htf12);
  }

  let bullCount = 0;
  let bearCount = 0;
  for (const dir of Object.values(details)) {
    if (dir === 'bullish') bullCount++;
    else if (dir === 'bearish') bearCount++;
  }
  const total = Object.keys(details).length || 1;
  const direction = bullCount > bearCount ? 'bullish' : bearCount > bullCount ? 'bearish' : 'neutral';
  const alignmentRatio = Math.max(bullCount, bearCount) / total;
  return { source, details, direction, bullCount, bearCount, alignmentRatio };
}

function scoreConfluence(rawCandles, options = {}) {
  const candles = normCandles(rawCandles);
  const detection = options.detection || detectAllPatterns(candles, options);
  const perf = options.patternPerformance || null;
  const minScore = Number.isFinite(options.minScore) ? options.minScore : 3.2;
  const minCategories = Number.isFinite(options.minCategories) ? options.minCategories : 3;
  const minRR = Number.isFinite(options.minRR) ? options.minRR : 1.5;

  const mtf = evaluateMTF(candles, options);

  const bullCats = new Set();
  const bearCats = new Set();
  const categoryBreakdown = Object.fromEntries(
    PATTERN_CATEGORIES.map((c) => [c, { bullish: 0, bearish: 0, count: 0 }])
  );
  categoryBreakdown.mtf = { bullish: 0, bearish: 0, count: Object.keys(mtf.details).length };

  let bullScore = 0;
  let bearScore = 0;
  const contributors = [];

  for (const p of detection.patterns || []) {
    if (p.status === 'failed' || p.direction === 'neutral') continue;
    const baseW = CATEGORY_WEIGHTS[p.category] ?? 1.0;
    const dynW = perf && typeof perf.getWeight === 'function'
      ? perf.getWeight(p.name, p.category)
      : 1.0;
    const statusMult = p.status === 'confirmed' ? 1.0 : p.status === 'playing_out' ? 0.85 : 0.45;
    const contrib = baseW * dynW * (p.confidence || 0.65) * statusMult;

    if (p.direction === 'bullish') {
      bullScore += contrib;
      bullCats.add(p.category);
      if (categoryBreakdown[p.category]) {
        categoryBreakdown[p.category].bullish += contrib;
        categoryBreakdown[p.category].count += 1;
      }
    } else if (p.direction === 'bearish') {
      bearScore += contrib;
      bearCats.add(p.category);
      if (categoryBreakdown[p.category]) {
        categoryBreakdown[p.category].bearish += contrib;
        categoryBreakdown[p.category].count += 1;
      }
    }
    contributors.push({
      id: p.id,
      category: p.category,
      name: p.name,
      direction: p.direction,
      status: p.status,
      confidence: p.confidence,
      dynamicWeight: Number(dynW.toFixed(3)),
      score: Number(contrib.toFixed(3)),
    });
  }

  // Add MTF alignment contribution
  if (mtf.direction === 'bullish') {
    const mtfScore = CATEGORY_WEIGHTS.mtf * mtf.alignmentRatio;
    bullScore += mtfScore;
    if (mtf.alignmentRatio >= 0.66) bullCats.add('mtf');
    categoryBreakdown.mtf.bullish = mtfScore;
  } else if (mtf.direction === 'bearish') {
    const mtfScore = CATEGORY_WEIGHTS.mtf * mtf.alignmentRatio;
    bearScore += mtfScore;
    if (mtf.alignmentRatio >= 0.66) bearCats.add('mtf');
    categoryBreakdown.mtf.bearish = mtfScore;
  }

  const dominantSide = bullScore >= bearScore ? 'BUY' : 'SELL';
  const dominantDir = dominantSide === 'BUY' ? 'bullish' : 'bearish';
  const rawDominant = Math.max(bullScore, bearScore);
  const opposing = Math.min(bullScore, bearScore);
  const conflictPenalty = opposing * 0.45;
  const netScore = Math.max(0, rawDominant - conflictPenalty);
  const agreeingCategories = dominantSide === 'BUY' ? Array.from(bullCats) : Array.from(bearCats);

  // Structural SL & TP from ATR + pattern invalidation/targets
  const price = detection.price || candles.at(-1)?.close || 0;
  const atr = detection.atr || (price > 0 ? price * 0.002 : 1);

  const matching = (detection.patterns || []).filter(
    (p) => p.direction === dominantDir && p.status !== 'failed'
  );
  let sl = dominantSide === 'BUY' ? price - 1.6 * atr : price + 1.6 * atr;
  let tp = dominantSide === 'BUY' ? price + 2.8 * atr : price - 2.8 * atr;

  if (price > 0 && matching.length) {
    const invCandidates = matching
      .map((p) => p.invalidationPrice)
      .filter((v) => Number.isFinite(v) && (dominantSide === 'BUY' ? v < price : v > price));
    if (invCandidates.length) {
      const avgInv = invCandidates.reduce((s, v) => s + v, 0) / invCandidates.length;
      const dist = Math.abs(price - avgInv);
      if (dist >= 0.6 * atr && dist <= 3.5 * atr) sl = avgInv;
    }
    const tgtCandidates = matching
      .map((p) => p.targetPrice)
      .filter((v) => Number.isFinite(v) && (dominantSide === 'BUY' ? v > price : v < price));
    if (tgtCandidates.length) {
      const bestTgt = dominantSide === 'BUY'
        ? Math.max(...tgtCandidates)
        : Math.min(...tgtCandidates);
      const dist = Math.abs(bestTgt - price);
      if (dist >= 1.2 * atr && dist <= 6.0 * atr) tp = bestTgt;
    }
  }

  const risk = Math.abs(price - sl);
  const reward = Math.abs(tp - price);
  const rr = risk > 0 ? reward / risk : 0;

  let verdict = 'WAIT';
  const blockers = [];
  if (netScore < minScore) blockers.push(`score ${netScore.toFixed(2)} < ${minScore}`);
  if (agreeingCategories.length < minCategories) blockers.push(`categories ${agreeingCategories.length} < ${minCategories}`);
  if (rr < minRR) blockers.push(`R:R ${rr.toFixed(2)} < ${minRR}`);
  if (opposing > rawDominant * 0.72) blockers.push('high directional conflict');

  if (blockers.length === 0 && price > 0) {
    verdict = dominantSide;
  }

  const confidencePct = Math.round(Math.min(98, Math.max(15, (netScore / (minScore * 2.2)) * 100)));

  return {
    verdict,
    side: verdict === 'BUY' ? 'UP' : verdict === 'SELL' ? 'DOWN' : null,
    dominantSide,
    bullScore: Number(bullScore.toFixed(3)),
    bearScore: Number(bearScore.toFixed(3)),
    conflictPenalty: Number(conflictPenalty.toFixed(3)),
    netScore: Number(netScore.toFixed(3)),
    minScore,
    agreeingCategories,
    minCategories,
    confidencePct,
    price,
    atr,
    entryPrice: price,
    stopLoss: Number(sl.toFixed(4)),
    takeProfit: Number(tp.toFixed(4)),
    riskReward: Number(rr.toFixed(2)),
    minRR,
    blockers,
    mtf,
    categoryBreakdown,
    contributors: contributors.sort((a, b) => b.score - a.score).slice(0, 20),
    detection,
  };
}

/**
 * Evaluate early-exit condition if an opposing CHoCH triggers while a multiplier trade is open.
 */
function checkEarlyExit(candles, activeDirection, options = {}) {
  if (!candles || candles.length < 30 || !activeDirection) {
    return { shouldExit: false, reason: null, choch: null };
  }
  const normalizedSide = activeDirection === 'UP' || activeDirection === 'BUY' ? 'bullish' : 'bearish';
  const detection = options.detection || detectAllPatterns(candles, options);
  const choch = detection.latestChoch || (detection.patterns || []).find(
    (p) => p.category === 'smc' && p.name.startsWith('CHoCH') && p.status === 'confirmed'
  );
  if (!choch) return { shouldExit: false, reason: null, choch: null };
  const chochDir = choch.direction;
  if (
    (normalizedSide === 'bullish' && chochDir === 'bearish') ||
    (normalizedSide === 'bearish' && chochDir === 'bullish')
  ) {
    return {
      shouldExit: true,
      reason: `Opposing ${chochDir} CHoCH detected against active ${normalizedSide} trade`,
      choch,
    };
  }
  return { shouldExit: false, reason: null, choch };
}

module.exports = {
  CATEGORY_WEIGHTS,
  resampleCandles,
  evaluateMTF,
  scoreConfluence,
  checkEarlyExit,
};
