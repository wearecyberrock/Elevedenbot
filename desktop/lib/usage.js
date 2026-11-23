// Token usage of this computer's own brain (no server): one line per answer in usage.jsonl, the same numbers the
// World's ledger keeps (today, this month, by model), and the lines not yet sent to the World when it is linked.
const fs = require('fs');

function record(file, row) {
  const i = Math.max(0, Math.round(Number(row.in) || 0)), o = Math.max(0, Math.round(Number(row.out) || 0));
  if (!i && !o) return null;
  const r = { ts: Number(row.ts) || Date.now() / 1000, source: row.source || 'desktop', model: String(row.model || 'unknown').slice(0, 120), provider: String(row.provider || '').slice(0, 60), in: i, out: o };
  try { fs.appendFileSync(file, JSON.stringify(r) + '\n'); } catch (_) {}
  return r;
}
function rows(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return []; }
}
const day = (ts) => { const d = new Date(ts * 1000); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const month = (ts) => { const d = new Date(ts * 1000); return d.getFullYear() + '-' + (d.getMonth() + 1); };
function summary(list, nowMs) {
  const now = (nowMs || Date.now()) / 1000;
  const blank = () => ({ in: 0, out: 0, tokens: 0, cost: 0, calls: 0 });
  const add = (a, r) => { a.in += r.in; a.out += r.out; a.tokens = a.in + a.out; a.calls++; };
  const today = blank(), mon = blank(), models = {};
  let last = '';
  for (const r of list) {
    if (month(r.ts) !== month(now)) continue;
    add(mon, r); add(models[r.model] = models[r.model] || blank(), r);
    if (day(r.ts) === day(now)) add(today, r);
    last = r.model;
  }
  return { today, month: mon, models: Object.entries(models).map(([model, v]) => Object.assign({ model }, v)).sort((a, b) => b.tokens - a.tokens), last_model: last, level: 'ok', notes: [] };
}
module.exports = { record, rows, summary };
