// Observability: one trace per task (who, what was asked, which skills, tokens, money, did it work), and what it learns
// from them: waste, cost per topic, and which kinds of request work best for which kind of result, from your own history.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ws, readJson } from './util.mjs';
import { words } from './anansi.mjs';

// What a request looks like. Each one is a yes/no the analysis can learn from.
const FEATURES = {
  names_file: [/[\w-]+\.(mp4|mov|wav|mp3|png|jpe?g|gif|pdf|docx?|xlsx?|csv|pptx?|js|ts|py|md|json|ya?ml|html)\b|[\\/][\w.-]+[\\/]/i, 'names the exact file or path'],
  has_number: [/\b\d+(\.\d+)?\s*(s|sec|secs|seconds|min|mins|minutes|%|px|k|mb|gb|x|times|items|words|lines|pages|slides)\b/i, 'gives a number (length, size, count)'],
  has_limit: [/\b(under|at most|max|at least|only|exactly|before|no more than|without|must|never)\b/i, 'states a limit or rule'],
  has_example: [/\b(e\.g\.|for example|like this|such as|example:|similar to)|```/i, 'shows an example'],
  has_goal: [/\b(so that|because|in order to|for (the|my|our|a) (client|boss|team|partner|audience|meeting|post|video))\b/i, 'says why or who it is for'],
  question: [/\?\s*$/, 'is a question'],
  short: [(t) => words(t).length <= 4, 'is very short (4 words or fewer)'],
  long: [(t) => words(t).length > 40, 'is long (over 40 words)'],
};
export const features = (t) => Object.fromEntries(Object.entries(FEATURES).map(([k, [m]]) => [k, typeof m === 'function' ? m(String(t)) : m.test(String(t))]));
const file = (cfg, user) => (user ? ws(cfg, 'anansi', 'users', user, 'traces.jsonl') : ws(cfg, 'anansi', 'traces.jsonl'));
export const traces = (cfg, user) => (fs.existsSync(file(cfg, user)) ? fs.readFileSync(file(cfg, user), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const jac = (a, b) => { const A = new Set(words(a)), B = new Set(words(b)); let i = 0; for (const w of A) if (B.has(w)) i++; return i / (A.size + B.size - i || 1); };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

// @skill observe.price: Money for a call from the price table in consumer.config.json (prices: { model: [input $/M tokens, output $/M] }). Unknown model = tokens only.
export function price(cfg, model, tokIn = 0, tokOut = 0) {
  const p = cfg.prices?.[model] || Object.entries(cfg.prices || {}).find(([k]) => model && model.includes(k))?.[1];
  return p ? +((tokIn * p[0] + tokOut * p[1]) / 1e6).toFixed(5) : null;
}

// @skill observe.trace: Add one trace. If the same person asks nearly the same thing again within 10 minutes, the earlier one is marked as a silent failure (they had to rephrase). | uses: observe.price
export function addTrace(cfg, t) {
  const prev = traces(cfg, t.user).slice(-15).reverse().find((p) => Date.parse(t.at || Date.now()) - Date.parse(p.at) < 10 * 60e3 && p.in !== t.in && jac(p.in, t.in) >= 0.5);
  const tr = { id: 't-' + crypto.randomBytes(4).toString('hex'), at: new Date().toISOString(), ...t, in: String(t.in).slice(0, 160), f: features(t.in), cost: t.cost ?? price(cfg, t.model, t.tokIn, t.tokOut), rephraseOf: prev?.id };
  fs.mkdirSync(path.dirname(file(cfg, t.user)), { recursive: true });
  fs.appendFileSync(file(cfg, t.user), JSON.stringify(tr) + '\n');
  return tr;
}

// @skill observe.analyse: Totals, money, waste, and per topic: which request features go with more success or fewer tokens (needs 4+ examples each way). | uses: observe.trace
export function analyse(ts) {
  const failedIds = new Set(ts.map((t) => t.rephraseOf).filter(Boolean)), good = (t) => t.ok !== false && !failedIds.has(t.id), tok = (t) => (t.tokIn || 0) + (t.tokOut || 0);
  const groups = [...new Set(ts.map((t) => t.group || 'general'))].map((g) => {
    const gs = ts.filter((t) => (t.group || 'general') === g), med = median(gs.map(tok)), ok = gs.filter(good).length / (gs.length || 1);
    const lifts = Object.keys(FEATURES).map((f) => {
      const yes = gs.filter((t) => t.f?.[f]), no = gs.filter((t) => !t.f?.[f]);
      if (yes.length < 4 || no.length < 4) return null;
      const okY = yes.filter(good).length / yes.length, okN = no.filter(good).length / no.length, tY = median(yes.map(tok)), tN = median(no.map(tok));
      return { f, desc: FEATURES[f][1], okWith: okY, okWithout: okN, tokWith: tY, tokWithout: tN, n: [yes.length, no.length] };
    }).filter(Boolean);
    return { group: g, n: gs.length, ok, medianTok: med, cost: +gs.reduce((s, t) => s + (t.cost || 0), 0).toFixed(4), lifts };
  });
  const tips = groups.flatMap((g) => g.lifts.flatMap((l) => {
    const dOk = l.okWith - l.okWithout, dTok = l.tokWithout ? 1 - l.tokWith / l.tokWithout : 0;
    if (dOk >= 0.15 || (dOk >= -0.05 && dTok >= 0.2)) return [{ group: g.group, kind: 'do', f: l.f, text: `In ${g.group}, requests that ${l.desc} worked ${Math.round(l.okWith * 100)}% vs ${Math.round(l.okWithout * 100)}%${dTok >= 0.1 ? ` and used ${Math.round(dTok * 100)}% fewer tokens` : ''} (${l.n[0]} vs ${l.n[1]} tasks).`, gain: dOk + dTok / 2 }];
    if (dOk <= -0.15) return [{ group: g.group, kind: 'avoid', f: l.f, text: `In ${g.group}, requests that ${l.desc} worked only ${Math.round(l.okWith * 100)}% vs ${Math.round(l.okWithout * 100)}%.`, gain: -dOk }];
    return [];
  })).sort((a, b) => b.gain - a.gain);
  const all = ts.map(tok).reduce((a, b) => a + b, 0), waste = ts.filter((t) => !good(t)).map(tok).reduce((a, b) => a + b, 0);
  const eff = (t) => { const g = groups.find((x) => x.group === (t.group || 'general')); return good(t) ? Math.round(100 * Math.min(1, (g.medianTok || 1) / (tok(t) || 1))) : 0; };
  return { n: ts.length, tokens: all, cost: +ts.reduce((s, t) => s + (t.cost || 0), 0).toFixed(4), ok: ts.filter(good).length / (ts.length || 1), waste: all ? waste / all : 0, rephrased: failedIds.size, groups, tips,
    worst: ts.map((t) => ({ in: t.in, group: t.group, eff: eff(t), tok: tok(t) })).sort((a, b) => a.eff - b.eff || b.tok - a.tok).slice(0, 5) };
}

// @skill observe.rate: Rate a request before it is sent (0-100) from what has worked in that topic, with the one tip that would help most. | uses: observe.analyse
export function rate(cfg, user, text, group) {
  const a = analyse(traces(cfg, user)), g = a.groups.find((x) => x.group === group) || { ok: a.ok, lifts: [] }, f = features(text);
  let score = 50 + 30 * (g.ok - 0.5); const missing = [];
  for (const l of g.lifts) { const d = l.okWith - l.okWithout; if (f[l.f]) score += 40 * d; else if (d >= 0.15) missing.push({ l, d }); }
  missing.sort((x, y) => y.d - x.d);
  return { score: Math.max(0, Math.min(100, Math.round(score))), tip: missing[0] ? `Try a request that ${missing[0].l.desc} (+${Math.round(missing[0].d * 100)}% success in ${group})` : null, basedOn: g.n || 0 };
}

// @skill observe.report: observe.md: money and tokens, success, waste, cost per topic, the input-to-output map (what works) and the least efficient requests. | uses: observe.analyse
export function report(cfg, user) {
  const a = analyse(traces(cfg, user)), pct = (x) => `${Math.round(x * 100)}%`, f = user ? ws(cfg, 'anansi', 'users', user, 'observe.md') : ws(cfg, 'anansi', 'observe.md');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `# observe${user ? ` (${user})` : ''} (generated by \`consumer.mjs observe\`)

- **Tasks:** ${a.n}, **tokens:** ${a.tokens.toLocaleString()}, **money:** ${a.cost ? '$' + a.cost : 'add prices to consumer.config.json'}
- **Worked:** ${pct(a.ok)} (rephrased within 10 minutes counts as not working: ${a.rephrased})
- **Waste:** ${pct(a.waste)} of tokens went to tasks that did not work

## Cost by topic
| Topic | Tasks | Worked | Typical tokens | Money |
|---|---|---|---|---|
${a.groups.sort((x, y) => y.n - x.n).map((g) => `| ${g.group} | ${g.n} | ${pct(g.ok)} | ${g.medianTok} | ${g.cost || '-'} |`).join('\n')}

## What works (input -> output, learned from your own requests)
${a.tips.map((t) => `- ${t.kind === 'do' ? 'Do' : 'Avoid'}: ${t.text}`).join('\n') || '- Not enough history yet (needs 4+ tasks with and without each pattern in a topic).'}

## Least efficient requests (0 = did not work, 100 = worked at or under the typical cost)
${a.worst.map((w) => `- ${w.eff}/100, ${w.tok} tokens, ${w.group || 'general'}: "${w.in}"`).join('\n') || '- none'}
`);
  return a;
}
