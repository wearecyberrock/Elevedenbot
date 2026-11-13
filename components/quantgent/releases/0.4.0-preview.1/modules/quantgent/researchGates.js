'use strict';
/**
 * Read the research layer's recorded results (research/reports/*.json, written by research/research.py)
 * so the trading service shows them and can gate on them. Pure file reads; missing files mean "no evidence".
 */
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(__dirname, '..', '..', 'research', 'reports');

function readJson(file) { try { return JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')); } catch { return null; } }

function gates(dir = DIR) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };
  const gold = read('gold.json'), synth = read('synthetic.json');
  const goldRuns = [];
  for (const [tf, t] of Object.entries(gold?.timeframes || {}))
    for (const [label, r] of Object.entries(t.runs || {}))
      goldRuns.push({ timeframe: tf, variant: label, trades: r.matched?.summary?.n || 0,
        expectancy: r.matched?.summary?.expectancy ?? null, ci: r.matched?.summary?.expectancy_ci ?? null,
        passed: r.gates_matched?.passed === true, reasons: r.gates_matched?.reasons || [] });
  const synthRows = Object.values(synth?.symbols || {}).flatMap(s => s.strategies || []);
  const bestP = synthRows.length ? Math.min(...synthRows.map(r => r.p_holm ?? 1)) : null;
  return {
    gold: { evidence: !!gold, passed: goldRuns.some(r => r.passed), runs: goldRuns,
      summary: !gold ? 'No gold research recorded.' : goldRuns.some(r => r.passed) ? 'A gold setup passed the research gates; it still needs the demo run.'
        : 'No gold setup has passed the research gates (' + goldRuns.length + ' walk-forward runs). Demo only.' },
    synthetic: { evidence: !!synth, bestHolmP: bestP, rules: synthRows.length,
      summary: !synth ? 'No synthetic research recorded.' : 'Bot-repo rules on Volatility 10/25 Rise/Fall: smallest Holm-adjusted p = ' + (bestP ?? 1).toFixed(2) + ' (no edge).' },
  };
}
module.exports = { gates, readJson, DIR };
