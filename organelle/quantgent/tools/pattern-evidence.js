#!/usr/bin/env node
'use strict';
// Offline: run the pattern event study on the recorded gold candles in research/data and write
// research/reports/pattern_evidence.json, PATTERN_EVIDENCE.md and one SVG plot per timeframe.
// No network, no broker, no trades. Usage: node tools/pattern-evidence.js
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { eventStudy, forestSvg, forestRows } = require('../modules/quantgent/patternEvidence');

const ROOT = path.join(__dirname, '..'), DATA = path.join(ROOT, 'research', 'data'), OUT = path.join(ROOT, 'research', 'reports');
const SETS = [
  { file: 'frxXAUUSD_3600.csv.gz', label: 'Gold H1', key: 'H1', plotHorizon: 6 },
  { file: 'frxXAUUSD_14400.csv.gz', label: 'Gold H4', key: 'H4', plotHorizon: 6 },
];

function readCandles(file) {
  const lines = zlib.gunzipSync(fs.readFileSync(path.join(DATA, file))).toString('utf8').trim().split(/\r?\n/);
  const head = lines[0].split(',').map((h) => h.trim());
  const col = (k) => head.indexOf(k);
  return lines.slice(1).map((l) => {
    const v = l.split(',');
    return { time: Number(v[col('t')]), open: Number(v[col('o')]), high: Number(v[col('h')]), low: Number(v[col('l')]), close: Number(v[col('c')]) };
  });
}
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
const f = (x, d = 3) => (x === null || x === undefined ? '·' : Number(x).toFixed(d));

const report = { generated: new Date().toISOString().slice(0, 10), sets: {} };
const md = [
  '# Pattern evidence (offline event study)',
  '',
  'Made by `node tools/pattern-evidence.js` from the recorded public candles in `research/data/` (no network).',
  'Method: `modules/quantgent/patternEvidence.js`. Read-only: nothing here changes a strategy, a weight or a gate.',
  '',
];
for (const s of SETS) {
  const candles = readCandles(s.file);
  const t0 = Date.now();
  const study = eventStudy(candles, { symbol: s.label, bootstrapSamples: 1000 });
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  // The committed report keeps what the Desk shows; rerun this script for every cell.
  const held = study.patterns.flatMap((p) => Object.entries(p.byHorizon).filter(([, c]) => c.verdict === 'held_out_of_sample')
    .map(([h, c]) => ({ name: p.name, direction: p.direction, horizon: Number(h), discovery: c.discovery.mean, holdout: c.holdout.mean, n: c.holdout.n })));
  report.sets[s.key] = {
    label: s.label, bars: study.bars, from: study.from, to: study.to, splitTime: study.splitTime, window: study.window,
    horizons: study.horizons, fdr: study.fdr, hasVolume: study.hasVolume, summary: study.summary, method: study.method,
    plotHorizon: s.plotHorizon, heldOut: held,
    backdated: study.patterns.filter((p) => p.medianLagBars > 0).map((p) => ({ name: p.name, direction: p.direction, medianLagBars: p.medianLagBars, events: p.events })),
    forest: Object.fromEntries(study.horizons.map((h) => [h, forestRows(study, h, { limit: 40 })])),
    forestTotal: Object.fromEntries(study.horizons.map((h) => [h, forestRows(study, h).length])),
  };
  fs.writeFileSync(path.join(OUT, `pattern_evidence_${s.key}.svg`), forestSvg(study, s.plotHorizon) + '\n');
  const u = study.summary;
  md.push(
    `## ${s.label}: ${study.bars} bars, ${day(study.from)} to ${day(study.to)} (hold-out from ${day(study.splitTime)})`,
    '',
    `* ${u.events} first confirmations from ${u.patterns} pattern and direction pairs (${seconds} s).`,
    `* ${u.tested} pattern and horizon pairs had ${20}+ separate events to test; ${u.discoveries} survived Benjamini–Hochberg at q = ${study.fdr}; ` +
      `**${u.heldOut} held out of sample**, ${u.failedHoldOut} failed the hold-out.`,
    `* Volume in the data: ${study.hasVolume ? 'yes' : '**none**, so the volume detectors ran on zeros (flagged)'}.`,
    `* Plot: \`pattern_evidence_${s.key}.svg\` (${s.plotHorizon} bars ahead).`,
    '',
    `| Pattern | Dir | Events | Mean excess, ${s.plotHorizon} bars (ATR) | 95% interval | Hit rate | q (discovery) | Verdict |`,
    '|---|---|---|---|---|---|---|---|',
  );
  for (const r of forestRows(study, s.plotHorizon, { limit: 25 })) {
    const c = study.patterns.find((p) => p.name === r.name && p.direction === r.direction).byHorizon[s.plotHorizon];
    md.push(`| ${r.name}${r.flags.length ? ' (no volume)' : ''} | ${r.direction === 'bullish' ? '▲' : '▼'} | ${r.n} | ${f(r.mean)} | ${f(r.low)} to ${f(r.high)} | ${f(c.all.hitRate * 100, 0)}% | ${f(r.q)} | ${r.verdict.replace(/_/g, ' ')} |`);
  }
  const late = report.sets[s.key].backdated;
  md.push('', held.length ? '**Held out of sample:** ' + held.map((x) => `${x.name} ${x.direction} at ${x.horizon} bars (discovery ${f(x.discovery)}, hold-out ${f(x.holdout)} ATR, n ${x.n})`).join('; ') + '.' : '**Nothing held out of sample** at any horizon.', '');
  if (late.length) md.push('**Confirmed late:** ' + late.map((x) => `${x.name} ${x.direction} (stamped ${x.medianLagBars} bar${x.medianLagBars === 1 ? "" : "s"} before it could be seen)`).join(', ') + '. Markers drawn at their confirmation time appear earlier than they were knowable.', '');
}
md.push(
  '## How to read this',
  '',
  '* Excess is the move after the pattern minus the move after any bar, so a rising market alone earns nothing.',
  '* These are gross moves; a trade also pays the spread. "Held out" means the sign agreed on bars the test never saw.',
  '* It is still history: it supports a demo test, not a live stake. Promotion stays with the gates and Shakir.',
  '',
);
const round = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(4)) : v);
fs.writeFileSync(path.join(OUT, 'pattern_evidence.json'), JSON.stringify(report, round) + '\n');
fs.writeFileSync(path.join(OUT, 'PATTERN_EVIDENCE.md'), md.join('\n'));
for (const [k, st] of Object.entries(report.sets)) console.log(k, JSON.stringify(st.summary));
