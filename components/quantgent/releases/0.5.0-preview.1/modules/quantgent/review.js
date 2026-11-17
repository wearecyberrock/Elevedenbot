'use strict';
/**
 * Professional review: a deterministic, numbers-first review of the trading session, written the way a
 * risk desk would. It is code, not AI: every sentence comes from the stats below. The AI review
 * (Assimilis, /api/assimilis/quantgent/ai-review) receives this packet to explain it; it never decides.
 */
const { gates } = require('./researchGates');

function wilson(w, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = w / n, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, m - h), Math.min(1, m + h)];
}
function bootstrapMean(xs, seed = 11, n = 1000) {
  if (xs.length < 2) return [NaN, NaN];
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const means = [];
  for (let b = 0; b < n; b++) { let t = 0; for (let i = 0; i < xs.length; i++) t += xs[Math.floor(rnd() * xs.length)]; means.push(t / xs.length); }
  means.sort((a, b) => a - b);
  return [means[Math.floor(0.025 * n)], means[Math.floor(0.975 * n)]];
}
const r2 = x => Math.round(x * 100) / 100, pct = x => (x * 100).toFixed(1) + '%';

function build(status, { research = gates(), trades: allTrades = null } = {}) {
  const t = status?.trading;
  const out = { generatedAt: new Date().toISOString(), kind: 'professional-review', session: null, performance: null, risk: null, research, verdict: [], text: '' };
  if (!t) { out.verdict.push('No trading session has run yet. Start a demo session to collect evidence.'); out.text = out.verdict.join('\n'); return out; }
  const trades = Array.isArray(allTrades) ? allTrades : (t.recentTrades || []).slice().reverse(), pnl = trades.map(x => x.profit), n = pnl.length;
  const wins = pnl.filter(x => x > 0).length, losses = pnl.filter(x => x < 0).length;
  const avgWin = wins ? pnl.filter(x => x > 0).reduce((a, b) => a + b, 0) / wins : 0, avgLoss = losses ? -pnl.filter(x => x < 0).reduce((a, b) => a + b, 0) / losses : 0;
  const breakEven = avgWin + avgLoss > 0 ? avgLoss / (avgWin + avgLoss) : null;
  let peak = 0, cum = 0, maxDd = 0; for (const x of pnl) { cum += x; peak = Math.max(peak, cum); maxDd = Math.max(maxDd, peak - cum); }
  const ci = bootstrapMean(pnl), wr = wilson(wins, wins + losses);
  out.session = { strategy: t.strategy, symbol: t.symbol, contract: t.contract, account: t.account?.isVirtual === false ? 'REAL' : 'DEMO', running: t.running, granularity: t.granularity };
  out.performance = { trades: n, wins, losses, winRate: n ? wins / n : null, winRate95: wr, netProfit: r2(cum), expectancy: n ? r2(cum / n) : null, expectancy95: ci.map(r2),
    avgWin: r2(avgWin), avgLoss: r2(avgLoss), payoffRatio: avgLoss ? r2(avgWin / avgLoss) : null, breakEvenWinRate: breakEven, maxDrawdown: r2(maxDd), stats: t.stats };
  out.risk = { limits: t.risk, killSwitch: !!t.risk?.killSwitch, coolingOff: !!t.risk?.coolingOff, remainingLossBudget: t.risk?.remainingLossBudget };
  const v = out.verdict, gold = research?.gold, syn = research?.synthetic;
  v.push(`Session: ${t.strategy?.name} on ${t.symbol} (${t.contract === 'multiplier' ? 'Multipliers on ' + Math.round((t.granularity || 0) / 60) + '-minute candles' : 'Rise/Fall on ticks'}), ${out.session.account} account.`);
  if (!n) v.push('No settled trades yet: nothing to judge.');
  else {
    v.push(`${n} settled trades: ${wins} wins, ${losses} losses, win rate ${pct(wins / n)} (95% range ${pct(wr[0])}-${pct(wr[1])}). Net ${r2(cum)}, average ${r2(cum / n)} a trade (95% range ${r2(ci[0])} to ${r2(ci[1])}).`);
    if (breakEven !== null) v.push(`Average win ${r2(avgWin)} vs average loss ${r2(avgLoss)}: break-even needs a ${pct(breakEven)} win rate.`);
    v.push(`Worst peak-to-trough fall in this sample: ${r2(maxDd)}.`);
    if (n < 30) v.push('Fewer than 30 trades: the ranges above are too wide to call this a winning or losing strategy.');
    else if (ci[0] > 0) v.push('The 95% range of the average trade is above zero in this sample. That is a first sign, not proof: it needs to hold out of sample and on the next demo period.');
    else if (ci[1] < 0) v.push('The 95% range of the average trade is below zero: the strategy is losing money with confidence. Stop it or change it.');
    else v.push('The 95% range includes zero: no evidence of an edge either way yet.');
  }
  if (out.risk.killSwitch) v.push('The kill switch is ON: no new entries until it is cleared.');
  if (out.risk.coolingOff) v.push('Cooling off after consecutive losses (a risk rule, not a judgement on the strategy).');
  if (t.contract === 'multiplier' && gold) v.push('Research: ' + gold.summary);
  if (t.contract !== 'multiplier' && syn) v.push('Research: ' + syn.summary);
  v.push(out.session.account === 'REAL'
    ? 'Real money: keep the stake and daily loss caps small; the research has not shown an edge.'
    : 'Recommendation: keep this on demo. Real money only after the research gates and the demo evidence agree, and you approve it.');
  out.text = v.join('\n');
  return out;
}

module.exports = { build, wilson, bootstrapMean };
