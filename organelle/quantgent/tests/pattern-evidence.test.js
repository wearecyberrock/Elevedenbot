'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { eventStudy, forestSvg, forestRows, thin } = require('../modules/quantgent/patternEvidence');
const { mulberry32 } = require('../modules/quantgent/robustStats');

// A random walk of hourly candles, with a planted edge: after every bar whose index is a multiple of 17 the next
// six bars drift up. A fake detector reports "Planted" exactly there, and "Coin" on random bars.
function market(n = 1600, seed = 4) {
  const rnd = mulberry32(seed), candles = [];
  let price = 100;
  for (let i = 0; i < n; i++) {
    const drift = i % 17 >= 1 && i % 17 <= 6 ? 0.35 : 0;
    const open = price, close = Math.max(1, open + drift + (rnd() - 0.5) * 1.2);
    candles.push({ time: 1e9 + i * 3600, open, high: Math.max(open, close) + rnd() * 0.3, low: Math.min(open, close) - rnd() * 0.3, close });
    price = close;
  }
  return candles;
}
function fakeDetector(seen) {
  const coin = mulberry32(99);
  return (window) => {
    const last = window.at(-1), i = Math.round((last.time - 1e9) / 3600);
    seen.max = Math.max(seen.max ?? -Infinity, last.time);
    seen.calls = (seen.calls || 0) + 1;
    const patterns = [];
    if (i % 17 === 0) patterns.push({ id: 'p' + i, name: 'Planted', category: 'test', direction: 'bullish', status: 'confirmed', confirmedAt: last.time });
    if (coin() < 0.08) patterns.push({ id: 'c' + i, name: 'Coin', category: 'test', direction: coin() < 0.5 ? 'bullish' : 'bearish', status: 'confirmed', confirmedAt: last.time });
    if (i % 50 === 0) patterns.push({ id: 'd' + i, name: 'Doji', category: 'test', direction: 'neutral', status: 'confirmed', confirmedAt: last.time });
    patterns.push({ id: 'f' + i, name: 'Forming', category: 'test', direction: 'bullish', status: 'forming' });
    return { patterns };
  };
}

test('a planted edge is found and holds out of sample; a coin flip is not', () => {
  const seen = {}, candles = market();
  const study = eventStudy(candles, { detect: fakeDetector(seen), horizons: [1, 6], window: 100, bootstrapSamples: 300 });
  const planted = study.patterns.find((p) => p.name === 'Planted');
  assert.equal(planted.byHorizon[6].verdict, 'held_out_of_sample');
  assert.ok(planted.byHorizon[6].all.mean > 0.5);
  assert.equal(planted.medianLagBars, 0);
  for (const p of study.patterns.filter((x) => x.name === 'Coin'))
    for (const c of Object.values(p.byHorizon)) assert.notEqual(c.verdict, 'held_out_of_sample');
  assert.ok(!study.patterns.some((p) => p.name === 'Forming'), 'forming patterns are not events');
  assert.ok(study.neutralSkipped.Doji > 0, 'neutral patterns are counted, not tested');
  assert.ok(study.summary.tested >= 2);
});

test('the detector never sees a bar after the one it is judged on', () => {
  const seen = {}, candles = market(900);
  const calls = [];
  const detect = fakeDetector(seen);
  eventStudy(candles, {
    window: 100, horizons: [3], bootstrapSamples: 100,
    detect: (w, o) => { calls.push(w.at(-1).time); return detect(w, o); },
  });
  assert.equal(seen.max, candles.at(-2).time, 'the last call ends one bar before the data ends (its entry is the next open)');
  assert.deepEqual(calls, [...calls].sort((a, b) => a - b), 'strictly walk-forward');
  assert.equal(new Set(calls).size, calls.length);
});

test('overlapping events are thinned and bad input refused', () => {
  const ev = [0, 1, 2, 6, 7, 12].map((bar) => ({ bar }));
  assert.deepEqual(thin(ev, 6).map((e) => e.bar), [0, 6, 12]);
  assert.throws(() => eventStudy(market(200), { detect: () => ({ patterns: [] }) }), /clean candles/);
  assert.throws(() => eventStudy(market(), { horizons: [0] }), /Horizons/);
  assert.throws(() => eventStudy(market(), { holdoutFraction: 0.9 }), /hold-out/);
});

test('the real detectors run walk-forward on candles, with no volume flagged', () => {
  const study = eventStudy(market(700, 8), { window: 200, horizons: [3], bootstrapSamples: 100, symbol: 'TEST' });
  assert.equal(study.hasVolume, false);
  assert.ok(study.summary.events > 0, 'the detectors reported confirmations');
  for (const p of study.patterns.filter((x) => x.category === 'volume_liquidity')) assert.ok(p.flags.includes('no_volume_in_data'));
});

test('the pattern plot is a safe, labelled SVG', () => {
  const seen = {}, study = eventStudy(market(), { detect: fakeDetector(seen), horizons: [6], window: 100, bootstrapSamples: 300 });
  study.patterns[0].name = '<script>alert(1)</script>"x';
  const svg = forestSvg(study, 6);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 900 \d+"[^>]*role="img"[^>]*aria-label="/);
  assert.ok(!/<script/i.test(svg) && !/ on\w+=/i.test(svg), 'nothing runnable');
  assert.ok(svg.includes('&lt;script&gt;'), 'names are escaped');
  assert.ok(svg.includes('#3d8c6e'), 'a held-out pattern is drawn in Assimilis green');
  const rows = forestRows(study, 6);
  assert.deepEqual(rows.map((r) => r.mean), [...rows.map((r) => r.mean)].sort((a, b) => b - a));
  assert.match(forestSvg({ ...study, patterns: [] }, 6), /No pattern had 10 or more/);
});

test('a capped pattern list keeps the worst as well as the best', () => {
  const mk = (name, mean) => ({ name, direction: 'bullish', flags: [], byHorizon: { 6: { all: { n: 20, mean, ci: { low: mean - 1, high: mean + 1 } }, discovery: {}, verdict: 'no_evidence' } } });
  const study = { patterns: [1, 2, 3, 4, 5, 6].map((m) => mk('P' + m, m - 3.5)) };
  assert.deepEqual(forestRows(study, 6, { limit: 4 }).map((r) => r.name), ['P6', 'P5', 'P2', 'P1']);
  assert.match(forestSvg(study, 6, { limit: 4 }), /The 4 best and worst of 6 patterns/);
  assert.match(forestSvg(study, 6), /All 6 patterns/);
});
