'use strict';
/**
 * Structure engine for candle markets (gold first). A JS port of research/structure.py and the
 * confluence part of research/features.py, so the live bot and the research use the same rules.
 * Candles: {time|t, open|o, high|h, low|l, close|c}. Nothing here looks ahead: a swing exists only
 * from the candle where the reversal confirmed it.
 */
const norm = c => ({ t: c.t ?? c.time, o: +(c.o ?? c.open), h: +(c.h ?? c.high), l: +(c.l ?? c.low), c: +(c.c ?? c.close) });

function atr(candles, period = 14) {
  const out = new Array(candles.length).fill(null); let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i], prev = i ? candles[i - 1].c : c.c;
    const tr = Math.max(c.h - c.l, Math.abs(c.h - prev), Math.abs(c.l - prev));
    if (i < period) { sum += tr; if (i + 1 === period) out[i] = sum / period; }
    else out[i] = (out[i - 1] * (period - 1) + tr) / period;
  }
  return out;
}

function swings(candles, k = 2, period = 14) {
  const a = atr(candles, period), out = [];
  let dir = 0, ext = null;
  for (let i = 0; i < candles.length; i++) {
    if (a[i] === null) continue;
    if (ext === null) { ext = i; dir = 1; continue; }
    const c = candles[i], move = k * a[i];
    if (dir === 1) {
      if (c.h >= candles[ext].h) ext = i;
      else if (candles[ext].h - c.l >= move) { out.push({ kind: 'high', index: ext, price: candles[ext].h, confirmedAt: i }); ext = i; dir = -1; }
    } else {
      if (c.l <= candles[ext].l) ext = i;
      else if (c.h - candles[ext].l >= move) { out.push({ kind: 'low', index: ext, price: candles[ext].l, confirmedAt: i }); ext = i; dir = 1; }
    }
  }
  return out;
}

function zones(swingList, atrValue, width = 0.5, minTouches = 2) {
  if (!(atrValue > 0)) return [];
  const pts = [...swingList].sort((x, y) => x.price - y.price), clusters = [];
  for (const s of pts) {
    const last = clusters.at(-1);
    if (last && s.price - last.at(-1).price <= width * atrValue) last.push(s); else clusters.push([s]);
  }
  return clusters.filter(cl => cl.length >= minTouches).map(cl => {
    const prices = cl.map(s => s.price), highs = cl.filter(s => s.kind === 'high').length;
    return { low: Math.min(...prices), high: Math.max(...prices), touches: cl.length,
      role: highs > cl.length / 2 ? 'resistance' : highs < cl.length / 2 ? 'support' : 'flip',
      lastIndex: Math.max(...cl.map(s => s.index)), knownAt: Math.max(...cl.map(s => s.confirmedAt)) };
  }).sort((a, b) => b.touches - a.touches || b.lastIndex - a.lastIndex);
}

function trendline(swingList, kind = 'low', last = 4, tolerance = null) {
  const pts = swingList.filter(s => s.kind === kind).slice(-last);
  if (pts.length < 2) return null;
  const xs = pts.map(s => s.index), ys = pts.map(s => s.price), n = pts.length;
  const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0); if (!sxx) return null;
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx, icpt = my - slope * mx;
  const ssTot = ys.reduce((a, y) => a + (y - my) ** 2, 0), ssRes = ys.reduce((a, y, i) => a + (y - (icpt + slope * xs[i])) ** 2, 0);
  const tol = tolerance ?? ((Math.max(...ys) - Math.min(...ys)) * 0.05 || 1e-9);
  return { kind, slope, intercept: icpt, r2: ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot),
    touches: xs.filter((x, i) => Math.abs(ys[i] - (icpt + slope * x)) <= tol).length };
}

/** Structure and confluence at the last closed candle (the same definitions as research/features.py). */
function analyse(rawCandles, { swingK = 2, near = 1, minTouches = 3, r2 = 0.7, room = 2, maxSwings = 40 } = {}) {
  const candles = rawCandles.map(norm), i = candles.length - 1;
  if (i < 30) return null;
  const a = atr(candles)[i]; if (!(a > 0)) return null;
  const known = swings(candles, swingK).filter(s => s.confirmedAt <= i).slice(-maxSwings);
  const close = candles[i].c, zs = zones(known, a);
  const support = zs.filter(z => z.low < close).sort((x, y) => y.high - x.high)[0] || null;
  const resistance = zs.filter(z => z.high > close).sort((x, y) => x.low - y.low)[0] || null;
  const dSup = support ? Math.max(0, close - support.high) / a : null, dRes = resistance ? Math.max(0, resistance.low - close) / a : null;
  const lines = { low: trendline(known, 'low', 4, 0.5 * a), high: trendline(known, 'high', 4, 0.5 * a) };
  const tlDist = k => lines[k] ? (close - (lines[k].intercept + lines[k].slope * i)) / a : null;
  const rets = candles.slice(-21).map((c, j, arr) => j ? Math.log(c.c / arr[j - 1].c) : null).slice(1);
  const mean = rets.reduce((x, y) => x + y, 0) / rets.length, sd = Math.sqrt(rets.reduce((x, y) => x + (y - mean) ** 2, 0) / (rets.length - 1));
  const mom20 = sd ? Math.log(close / candles[i - 20].c) / (sd * Math.sqrt(20)) : null;
  const side = (dNear, touches, dFar, tl, sign) => [
    dNear !== null && dNear <= near,
    dNear !== null && dNear <= 2 * near && touches >= minTouches,
    !!tl && tl.r2 >= r2 && sign * tl.slope > 0 && Math.abs(tlDist(sign > 0 ? 'low' : 'high')) <= near,
    dFar === null || dFar >= room,
    mom20 !== null && sign * mom20 <= -1].filter(Boolean).length;
  return { close, atr: a, support, resistance, dSupport: dSup, dResistance: dRes, mom20,
    trendLow: lines.low, trendHigh: lines.high,
    confLong: side(dSup, support?.touches || 0, dRes, lines.low, 1),
    confShort: side(dRes, resistance?.touches || 0, dSup, lines.high, -1) };
}

/** Drawing objects for the chart: zones as price bands, swing trendlines as segments, recent swings. */
function overlay(rawCandles, opts = {}) {
  const candles = rawCandles.map(norm), a = analyse(rawCandles, opts);
  if (!a) return null;
  const i = candles.length - 1, at = k => candles[Math.max(0, Math.min(i, k))].t;
  const known = swings(candles).filter(s => s.confirmedAt <= i).slice(-40);
  const segment = tl => tl && { from: { time: at(i - 60), value: tl.intercept + tl.slope * (i - 60) }, to: { time: at(i), value: tl.intercept + tl.slope * i }, r2: tl.r2, slope: tl.slope };
  return { atr: a.atr, close: a.close, confLong: a.confLong, confShort: a.confShort, mom20: a.mom20,
    zones: zones(known, a.atr).slice(0, 6).map(z => ({ low: z.low, high: z.high, touches: z.touches, role: z.role })),
    support: a.support && { low: a.support.low, high: a.support.high, touches: a.support.touches, distanceAtr: a.dSupport },
    resistance: a.resistance && { low: a.resistance.low, high: a.resistance.high, touches: a.resistance.touches, distanceAtr: a.dResistance },
    trendLow: segment(a.trendLow), trendHigh: segment(a.trendHigh),
    swings: known.slice(-12).map(s => ({ time: at(s.index), price: s.price, kind: s.kind })), explanation: explain(a) };
}

/** Plain English: what the structure says right now (no prediction, no advice). */
function explain(a) {
  if (!a) return 'Not enough closed candles yet to read structure.';
  const f = (x, d = 2) => Number(x).toFixed(d), parts = [];
  parts.push('Price ' + f(a.close) + ', average range (ATR) ' + f(a.atr) + '.');
  if (a.support) parts.push('Nearest support zone ' + f(a.support.low) + '-' + f(a.support.high) + ' (' + a.support.touches + ' touches), ' + (a.dSupport === 0 ? 'price is inside it' : f(a.dSupport, 1) + ' ATR below price') + '.');
  else parts.push('No support zone below price yet.');
  if (a.resistance) parts.push('Nearest resistance zone ' + f(a.resistance.low) + '-' + f(a.resistance.high) + ' (' + a.resistance.touches + ' touches), ' + (a.dResistance === 0 ? 'price is inside it' : f(a.dResistance, 1) + ' ATR above price') + '.');
  else parts.push('No resistance zone above price yet.');
  if (a.trendLow) parts.push('Swing-low trendline is ' + (a.trendLow.slope > 0 ? 'rising' : 'falling') + ' (fit R² ' + f(a.trendLow.r2) + ').');
  if (a.mom20 !== null) parts.push('20-candle momentum is ' + (Math.abs(a.mom20) < 1 ? 'ordinary' : a.mom20 > 0 ? 'stretched up' : 'stretched down') + ' (z ' + f(a.mom20, 1) + ').');
  parts.push('Confluence: long ' + a.confLong + '/5, short ' + a.confShort + '/5. The zone bounce needs at least 2 and price within 1 ATR of the zone.');
  return parts.join(' ');
}

module.exports = { atr, swings, zones, trendline, analyse, norm, overlay, explain };
