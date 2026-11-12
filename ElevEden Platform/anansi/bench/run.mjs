// Benchmark: ANANSI recall vs Hermes's default "every skill in the prompt" index, on Hermes's own 211 skills.
// Measures input tokens per task (estimate: 4 characters per token) and whether the right skill is among what the
// model is shown. Offline: no model calls, so it measures what goes IN; the model's answers need a live A/B test.
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../lib/util.mjs';
import { open, recall, record, sleep, tokens, markDuplicates, slice, promptSurface, T } from '../lib/anansi.mjs';

// fileURLToPath decodes %20 and Windows drive letters; URL.pathname does neither,
// so the benchmark failed whenever its folder name contained a space.
const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = loadConfig(path.resolve(here, '..')), corpus = path.join(here, 'corpus');
const tasks = JSON.parse(fs.readFileSync(path.join(here, 'tasks.json'), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anansi-bench-'));
let ctx = open(cfg, { skillsDirs: [corpus], dir });
const find = (g) => ctx.nodes.find((n) => n.id === g || n.folder === g);
const missing = tasks.flatMap((t) => t.gold).filter((g) => !find(g));
if (missing.length) throw new Error('gold skills not in corpus: ' + missing.join(', '));
const isGold = (t, id) => t.gold.some((g) => find(g).id === id);

// Hermes's own rendering: every category, every skill with its description, in the system prompt on every turn
const groups = [...new Set(ctx.nodes.map((n) => n.group))].sort();
const hermesIndex = groups.map((g) => `  ${g}:\n` + ctx.nodes.filter((n) => n.group === g).sort((a, b) => a.id.localeCompare(b.id)).map((n) => `    - ${n.id}: ${n.summary}`).join('\n')).join('\n');
const INDEX = tokens(hermesIndex);

// One task through ANANSI. A miss widens to 15 candidates, then falls back to the full index (the cost Hermes pays every time).
function run(t, q) {
  const r = recall(ctx, q), gold = find(t.gold[0]), shown = r.picks;
  let tok = r.tokens, how = `L${r.layer}`;
  const hit1 = isGold(t, shown[0]), hit = shown.some((id) => isGold(t, id));
  if (!hit) {
    const wide = ctx.index.search(q, 15).map((h) => h.id);
    tok += wide.length * 25;
    if (wide.some((id) => isGold(t, id))) how += '+wide'; else { tok += INDEX; how += '+full'; }
  }
  const routing = tok, sliced = tokens(slice(ctx, gold.id, q));
  tok += gold.tok; // the chosen SKILL.md is read whole (Hermes's skill_view)
  record(ctx, { input: q, chain: [gold.id], ok: true, tok: gold.tok });
  return { tok, slicedTok: routing + sliced, routing, base: INDEX + gold.tok, hit1, hit, how, layer: r.layer };
}
const sum = (rs) => {
  const n = rs.length, a = rs.reduce((s, r) => s + r.tok, 0) / n, b = rs.reduce((s, r) => s + r.base, 0) / n, lay = [0, 1, 2, 3].map((l) => rs.filter((r) => r.layer === l).length);
  const s = rs.reduce((x, r) => x + r.slicedTok, 0) / n, rt = rs.reduce((x, r) => x + r.routing, 0) / n;
  return { n, routing: Math.round(rt), routingHermes: INDEX, anansiSliced: Math.round(s), savedSliced: `${Math.round((1 - s / b) * 100)}%`, anansi: Math.round(a), hermes: Math.round(b), saved: `${Math.round((1 - a / b) * 100)}%`, top1: `${Math.round((rs.filter((r) => r.hit1).length / n) * 100)}%`, shown: `${Math.round((rs.filter((r) => r.hit).length / n) * 100)}%`, fullFallback: rs.filter((r) => r.how.endsWith('+full')).length, layers: `L0 ${lay[0]} / L1 ${lay[1]} / L2 ${lay[2]} / L3 ${lay[3]}` };
};

// 1) Cold start: nothing learned yet, original wording
const cold = tasks.map((t) => run(t, t.q));
// 2) Cold start, paraphrased wording (fresh memory): how robust is the word matching?
fs.rmSync(path.join(dir, 'memory'), { recursive: true, force: true }); fs.rmSync(path.join(dir, 'scores.json'), { force: true }); fs.rmSync(path.join(dir, 'hot.json'), { force: true });
ctx = open(cfg, { skillsDirs: [corpus], dir });
const coldPara = tasks.map((t) => run(t, t.q2));
// 3) A month of use: 10 tasks a day, some tasks far more common than others (Zipf), either wording, sleep every night
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const order = tasks.map((t, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
const weights = order.map((_, r) => 1 / (r + 1) ** 1.1), W = weights.reduce((a, b) => a + b, 0);
const pick = () => { let x = rnd() * W; for (let r = 0; r < order.length; r++) { x -= weights[r]; if (x <= 0) return tasks[order[r]]; } return tasks[order[0]]; };
const weeks = [[], [], [], []];
for (let day = 0; day < 28; day++) {
  for (let i = 0; i < 10; i++) { const t = pick(); weeks[Math.floor(day / 7)].push(run(t, rnd() < 0.5 ? t.q : t.q2)); }
  sleep(ctx); ctx = open(cfg, { skillsDirs: [corpus], dir });
}
// 4) Duplicate gate: the 14 Anthropic skills staged earlier, checked against Hermes's 211
let dupes = [];
const q = path.join(cfg.home, 'quarantine', 'skills'), rep = fs.existsSync(path.join(q, 'report.json')) && JSON.parse(fs.readFileSync(path.join(q, 'report.json'), 'utf8'));
if (rep) { rep.skills = rep.skills.filter((s) => s.verdict !== 'red'); markDuplicates(rep, ctx, q); dupes = rep.skills.map((s) => ({ skill: s.name, closest: s.closest?.id, sim: s.closest?.sim, duplicate: !!s.duplicateOf })); }

const res = { skills: ctx.nodes.length, hermesIndexTokens: INDEX, surfaceTokensEnd: tokens(promptSurface(ctx)), thresholds: T,
  cold: sum(cold), coldParaphrased: sum(coldPara), month: weeks.map(sum), dupes, missesCold: cold.map((r, i) => (!r.hit ? tasks[i].q : null)).filter(Boolean), missesPara: coldPara.map((r, i) => (!r.hit ? tasks[i].q2 : null)).filter(Boolean) };
fs.writeFileSync(path.join(here, 'results.json'), JSON.stringify(res, null, 2));
console.log(JSON.stringify({ ...res, dupes: res.dupes.filter((d) => d.sim >= 0.3) }, null, 1));
