'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const S = require('../modules/quantgent/robustStats');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
function gaussian(rnd) {
  const u = Math.max(rnd(), 1e-12), v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const noise = (n, seed, sd = 1, mean = 0) => { const r = S.mulberry32(seed); return Array.from({ length: n }, () => mean + sd * gaussian(r)); };

test('special functions match published table values', () => {
  close(S.normCdf(1.959963984540054), 0.975, 1e-12, 'Phi(1.96)');
  close(S.normCdf(-3), 0.0013498980316301, 1e-13, 'Phi(-3)');
  close(S.normInv(0.975), 1.959963984540054, 1e-9, 'Phi^-1(0.975)');
  close(S.normInv(1e-6), -4.753424308822899, 1e-7, 'Phi^-1(1e-6)');
  close(S.studentTCdf(2.228138851986, 10), 0.975, 1e-9, 't(10)');
  close(S.studentTCdf(-2.570581835636, 5), 0.025, 1e-9, 't(5)');
  close(S.chiSquareSf(3.841458820694, 1), 0.05, 1e-9, 'chi2(1)');
  close(S.chiSquareSf(18.307038053275, 10), 0.05, 1e-9, 'chi2(10)');
  close(S.lnGamma(10), Math.log(362880), 1e-10, 'lnGamma(10)');
  close(S.betaInc(2, 3, 0.4), 0.5248, 1e-12, 'I_0.4(2,3)');
});

test('the probabilistic Sharpe ratio is 0.5 at the benchmark and grows with evidence', () => {
  const r = noise(400, 3, 1, 0.2), psr = S.probabilisticSharpe(r, S.sharpe(r));
  close(psr.probability, 0.5, 1e-12);
  const short = S.probabilisticSharpe(r.slice(0, 50)), long = S.probabilisticSharpe(r);
  assert.ok(long.probability > 0.9, 'a 0.2 Sharpe over 400 trades is likely positive');
  assert.ok(short.z < long.z, 'more trades, more confidence');
  // hand-computed case: mean 0.1, sd 1, normal moments, n = 101 -> z = 0.1 * 10 / sqrt(1 + 0.5 * 0.01)
  const manual = (0.1 * 10) / Math.sqrt(1 + 0.5 * 0.01);
  close(S.normCdf(manual), 0.8411, 1e-3);
});

test('the luck benchmark matches the published expected maximum of N trials', () => {
  close(S.expectedMaxSharpe(100, 1), 2.5306, 2e-3, 'N = 100');
  close(S.expectedMaxSharpe(1000, 1), 3.2557, 2e-3, 'N = 1000');
  assert.ok(S.expectedMaxSharpe(10, 0.04) < S.expectedMaxSharpe(142, 0.04));
  assert.throws(() => S.expectedMaxSharpe(1, 1));
});

test('deflating the best of many noise strategies removes its apparent edge', () => {
  const trials = Array.from({ length: 142 }, (_, i) => noise(300, 100 + i));
  const sharpes = trials.map(S.sharpe), best = trials[sharpes.indexOf(Math.max(...sharpes))];
  const psr = S.probabilisticSharpe(best), dsr = S.deflatedSharpe(best, { trialSharpes: sharpes });
  assert.ok(psr.probability > 0.95, 'alone, the luckiest noise strategy looks real');
  assert.ok(dsr.probability < 0.6, `deflated, it does not (${dsr.probability})`);
  assert.equal(dsr.trials, 142);
});

test('PBO is near one half for noise and near zero for a real edge', () => {
  const noiseMatrix = Array.from({ length: 320 }, (_, t) => noise(20, 9000 + t));
  const pboNoise = S.probabilityOfOverfitting(noiseMatrix, { blocks: 10 });
  assert.equal(pboNoise.splits, 252);
  assert.ok(pboNoise.probability > 0.3 && pboNoise.probability < 0.75, `noise PBO ${pboNoise.probability}`);
  const edge = noiseMatrix.map((row) => row.map((x, j) => (j === 4 ? x * 0.5 + 0.6 : x)));
  const pboEdge = S.probabilityOfOverfitting(edge, { blocks: 10 });
  assert.ok(pboEdge.probability < 0.05, `edge PBO ${pboEdge.probability}`);
  assert.ok(pboEdge.outOfSampleLossRate < 0.05);
  assert.throws(() => S.probabilityOfOverfitting(noiseMatrix, { blocks: 7 }));
});

test('false discovery and family-wise corrections', () => {
  const bh = S.benjaminiHochberg([0.01, 0.04, 0.03, 0.005], 0.05);
  assert.deepEqual(bh.adjusted.map((x) => Number(x.toFixed(4))), [0.02, 0.04, 0.04, 0.02]);
  assert.deepEqual(bh.rejected, [true, true, true, true]);
  const h = S.holm([0.01, 0.04, 0.03, 0.005], 0.05);
  assert.deepEqual(h.adjusted.map((x) => Number(x.toFixed(4))), [0.03, 0.06, 0.06, 0.02]);
  assert.deepEqual(h.rejected, [true, false, false, true]);
});

test('randomness tests tell noise from structure', () => {
  const coin = S.mulberry32(5), flips = Array.from({ length: 2000 }, () => coin() < 0.5);
  assert.ok(S.runsTest(flips).p > 0.01);
  const alternating = Array.from({ length: 200 }, (_, i) => i % 2 === 0);
  assert.ok(S.runsTest(alternating).p < 1e-10);
  const white = noise(2000, 11);
  assert.ok(S.ljungBox(white, 10).p > 0.01);
  const ar = [0];
  const e = noise(2000, 12);
  for (let i = 1; i < 2000; i++) ar.push(0.6 * ar[i - 1] + e[i]);
  assert.ok(S.ljungBox(ar, 10).p < 1e-6);
  const vrWalk = S.varianceRatio(white, 4), vrRevert = S.varianceRatio(e.map((x, i) => (i ? x - 0.7 * e[i - 1] : x)), 4);
  assert.ok(Math.abs(vrWalk.ratio - 1) < 0.15 && vrWalk.pRobust > 0.01, `walk ${vrWalk.ratio}`);
  assert.ok(vrRevert.ratio < 0.7 && vrRevert.pRobust < 1e-6, `revert ${vrRevert.ratio}`);
  const h = S.hurstExponent(noise(4096, 13)).hurst;
  assert.ok(h > 0.4 && h < 0.65, `Hurst of noise ${h}`);
});

test('drawdown profile and bootstrap interval', () => {
  const d = S.drawdownProfile([10, -20, -30, 15, 40, -5], 100);
  close(d.maxDrawdownPct, (50 / 110) * 100, 1e-9);
  assert.equal(d.maxDrawdown, 50);
  assert.equal(d.longestUnderwaterTrades, 3);
  assert.equal(d.endsUnderwater, true);
  close(d.recoveryFactor, 10 / 50, 1e-12);
  const ci = S.bootstrapMeanCi(noise(500, 21, 1, 0.5), { samples: 1000, seed: 2 });
  assert.ok(ci.low < 0.5 && ci.high > 0.5 && ci.high - ci.low < 0.25);
  assert.deepEqual(S.bootstrapMeanCi([1, 2, 3, 4], { seed: 9 }), S.bootstrapMeanCi([1, 2, 3, 4], { seed: 9 }));
});

test('bad input is refused, not guessed', () => {
  assert.throws(() => S.probabilisticSharpe([1, 2, NaN, 4, 5, 6, 7, 8, 9, 10]));
  assert.throws(() => S.ljungBox([1, 2, 3], 10));
  assert.throws(() => S.drawdownProfile([1], 0));
  assert.throws(() => S.benjaminiHochberg([0.1, NaN]));
});

test('the strategy comparison deflates its winner without changing anything else', () => {
  const { compareStrategies } = require('../modules/quantgent/strategyComparison');
  const r = S.mulberry32(3), prices = [];
  let p = 100;
  for (let i = 0; i < 6000; i++) { p = Math.max(1, p + (r() - 0.5)); prices.push(Number(p.toFixed(2))); }
  const c = compareStrategies({ prices });
  const sel = c.selection;
  assert.ok(sel.compared >= 2);
  assert.ok(c.results.some((x) => x.id === sel.best.id));
  assert.ok(sel.deflatedSharpe.probability <= sel.probabilisticSharpe, 'deflating can only lower the chance');
  assert.equal(sel.overfitting.splits, 70);
  assert.ok(sel.overfitting.probability >= 0 && sel.overfitting.probability <= 1);
  for (const key of ['simulationOnly', 'engineVersion', 'dataset', 'splitIndex', 'ticks', 'assumptions', 'results', 'notes']) assert.ok(key in c);
  assert.equal(c.simulationOnly, true);
});
