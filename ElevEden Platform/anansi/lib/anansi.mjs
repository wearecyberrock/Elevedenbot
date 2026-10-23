// ANANSI: layered, plastic skill memory. Code does the searching, so the model only reads the few lines it needs.
// L0 surface (hot list) -> L1 relation memory (past cases) -> L2 groups (topic + loadout) -> L3 reference (everything).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ws, readJson, writeJson, frontmatter, slug, today } from './util.mjs';
import { listUsers, userDir, bridgesTo } from './users.mjs';

export const T = { good: 0.3, ok: 0.12, dup: 0.5, extend: 0.25, caseHit: 0.5, caseMerge: 0.6 }; // thresholds (calibrated in bench/)
const STOP = new Set('a an the and or of to in on for with from by at as is are be it its this that these those my your our me i you we us can could how what when where which who do does did use using into via then than make get set want need please some any all new one just also will would should about up out over so if not no yes thing things'.split(' '));
const stem = (w) => { if (w.length <= 4) return w; let s = w.replace(/ies$/, 'y').replace(/(ing|ed)$/, '').replace(/s$/, ''); if (s !== w) s = s.replace(/(.)\1$/, '$1'); return s.length > 2 ? s : w; };
export const words = (t) => String(t || '').toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
export const tokens = (t) => Math.ceil(String(t || '').length / 4); // estimate: ~4 characters per token
const list = (v) => (v ? String(v).replace(/^\[|\]$/g, '').split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : []);
const jac = (a, b) => { let i = 0; for (const w of a) if (b.has(w)) i++; return i / (a.size + b.size - i || 1); };
const line = (n) => `- ${n.id}: ${(n.summary || '').replace(/\s+/g, ' ').slice(0, 110)}`;

// @skill anansi.index: TF-IDF cosine search over skill text (name and triggers weigh most). No extra software, no model calls.
export function makeIndex(docs) {
  const df = new Map(), N = docs.length || 1;
  for (const d of docs) for (const w of new Set(d.terms)) df.set(w, (df.get(w) || 0) + 1);
  const vec = (terms) => { const tf = new Map(); for (const w of terms) if (df.has(w)) tf.set(w, (tf.get(w) || 0) + 1); const v = new Map(); let n = 0; for (const [w, c] of tf) { const x = (1 + Math.log(c)) * Math.log(1 + N / df.get(w)); v.set(w, x); n += x * x; } return { v, n: Math.sqrt(n) || 1 }; };
  const dv = docs.map((d) => ({ id: d.id, ...vec(d.terms) }));
  const cos = (a, b) => { let s = 0; for (const [w, x] of a.v) { const y = b.v.get(w); if (y) s += x * y; } return s / (a.n * b.n); };
  const rank = (q, k, skip) => dv.filter((d) => !skip?.(d.id)).map((d) => ({ id: d.id, sim: +cos(q, d).toFixed(3) })).filter((h) => h.sim > 0).sort((a, b) => b.sim - a.sim).slice(0, k);
  return { search: (text, k = 5, skip) => rank(vec(words(text)), k, skip), searchTerms: (terms, k = 5, skip) => rank(vec(terms), k, skip) };
}

// One node from a SKILL.md (Hermes skills and ANANSI's own nodes share the format).
function nodeFrom(file, text, group) {
  const fm = frontmatter(text), d = fm.data, folder = path.basename(path.dirname(file));
  const tags = list(fm.head?.match(/tags:\s*\[([^\]]*)\]/)?.[1]), heads = text.split('\n').filter((l) => /^#{1,3} /.test(l)).join(' ');
  const n = { id: slug(d.name || folder), folder, kind: d.kind || 'skill', group: d.group || group, summary: d.description || d.summary || '', when: list(d.when), tags,
    file, lines: text.split('\n').length, tok: tokens(text), trust: d.trust || 'reviewed', scope: d.scope || 'shared',
    uses: list(d.uses), else: list(d.else), parts: list(d.parts), see: [...list(d.see), ...list(d.related_skills)] };
  const name = words(n.id.replace(/-/g, ' ')), w = words(n.when.join(' ')), s = words(n.summary);
  n.terms = [...name, ...name, ...name, ...w, ...w, ...s, ...s, ...words(tags.join(' ')), ...words(heads)];
  return n;
}

function skillFiles(root, depth = 0, out = []) {
  if (!fs.existsSync(root) || depth > 4) return out;
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = path.join(root, e.name);
    if (e.isDirectory()) skillFiles(p, depth + 1, out); else if (e.name === 'SKILL.md' || (depth > 0 && /\.md$/.test(e.name) && e.name !== 'index.md' && root.includes(`${path.sep}groups${path.sep}`))) out.push(p);
  }
  return out;
}

// @skill anansi.open: Load every node (Hermes skills + ANANSI's learned nodes), scores (merged with Hermes's .usage.json), hot list and cases. | uses: anansi.index, util.frontmatter
export function open(cfg, { skillsDirs, dir, user } = {}) {
  if (user && !listUsers(cfg)[user]) throw new Error(`No ANANSI user called ${user}.`);
  const root = ws(cfg, 'anansi'); // shared skills for everyone; scores, cases and learned nodes are per user
  const ctx = { cfg, user: user || null, root, dir: dir || (user ? userDir(cfg, user) : root), skillsDirs: skillsDirs || cfg.skillsDirs || [path.join(cfg.hermes, 'skills')] };
  const seen = new Set(); ctx.nodes = [];
  for (const root of [...ctx.skillsDirs, path.join(ctx.dir, 'memory', 'groups')]) for (const f of skillFiles(root)) {
    const rel = path.relative(root, f).split(path.sep), n = nodeFrom(f, fs.readFileSync(f, 'utf8'), rel.length > 2 ? rel[0] : 'general');
    if (!seen.has(n.id)) { seen.add(n.id); ctx.nodes.push(n); }
  }
  ctx.byId = new Map(ctx.nodes.map((n) => [n.id, n]));
  ctx.scores = readJson(path.join(ctx.dir, 'scores.json'), {});
  for (const root of ctx.skillsDirs) for (const [k, u] of Object.entries(readJson(path.join(root, '.usage.json'), {}) || {})) { // Hermes's own counters
    const s = (ctx.scores[k] ||= { uses: 0, ok: 0, tok: 0 }), last = u.last_used_at || u.last_viewed_at;
    if ((u.use_count || 0) > s.uses) { s.ok += u.use_count - s.uses; s.uses = u.use_count; }
    if (last && (!s.last || last > s.last)) s.last = last;
  }
  ctx.hot = readJson(path.join(ctx.dir, 'hot.json'), []).filter((id) => ctx.byId.has(id));
  const cf = path.join(ctx.dir, 'memory', 'relations.jsonl');
  ctx.cases = fs.existsSync(cf) ? fs.readFileSync(cf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  ctx.loadouts = readJson(path.join(ctx.dir, 'loadouts.json'), null) || readJson(path.join(root, 'loadouts.json'), LOADOUTS);
  ctx.index = makeIndex(ctx.nodes.map((n) => ({ id: n.id, terms: n.terms })));
  ctx.shared = []; // past cases other users bridged to this one (read-only here), limited to the groups they shared
  if (user) for (const b of bridgesTo(cfg, user)) {
    const f = path.join(userDir(cfg, b.from), 'memory', 'relations.jsonl');
    if (fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) { const c = JSON.parse(l), g = ctx.byId.get(c.do[0])?.group; if (b.groups.includes('*') || b.groups.includes(g)) ctx.shared.push({ ...c, from: b.from }); }
  }
  const loose = (g) => g === 'consumed' || g === 'general';
  for (const n of ctx.nodes) if (loose(n.group)) { // consumed skills join the topic group of their nearest neighbour
    const [b] = ctx.index.searchTerms(n.terms, 1, (id) => id === n.id || loose(ctx.byId.get(id).group));
    if (b?.sim >= T.ok) n.group = ctx.byId.get(b.id).group;
  }
  return ctx;
}
const save = (ctx) => {
  writeJson(path.join(ctx.dir, 'scores.json'), ctx.scores);
  fs.mkdirSync(path.join(ctx.dir, 'memory'), { recursive: true });
  fs.writeFileSync(path.join(ctx.dir, 'memory', 'relations.jsonl'), ctx.cases.map((c) => JSON.stringify(c)).join('\n') + (ctx.cases.length ? '\n' : ''));
};

// @skill anansi.score: recent uses (30-day half-life) x success rate / (1 + tokens per use / 1000). Cheap, proven, recent rises.
export function scoreOf(s, now = Date.now()) {
  if (!s?.uses) return 0;
  const age = Math.max(0, (now - Date.parse(s.last || 0)) / 864e5);
  return (s.uses * 0.5 ** (age / 30)) * (((s.ok || 0) + 1) / (s.uses + 2)) / (1 + (s.tok || 0) / s.uses / 1000);
}

// @skill anansi.rank: Re-rank and pick the surface (L0) list: top 35 get in, members stay until they drop past 45, never more than 40. Untrusted nodes never surface. | uses: anansi.score
export function rank(ctx) {
  const now = Date.now(), prev = new Set(ctx.hot);
  const ranked = ctx.nodes.filter((n) => n.kind === 'skill' && n.trust !== 'untrusted').map((n) => ({ id: n.id, score: scoreOf(ctx.scores[n.id], now) })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  ctx.hot = ranked.filter((r, i) => i < 35 || (prev.has(r.id) && i < 45)).slice(0, 40).map((r) => r.id);
  writeJson(path.join(ctx.dir, 'hot.json'), ctx.hot);
  return ranked;
}

export const surface = (ctx) => ctx.hot.map((id) => line(ctx.byId.get(id))).join('\n');
// What actually sits in the prompt: the top 12 names only. The full surface list is checked by code, which costs no tokens.
export const promptSurface = (ctx, n = 12) => (ctx.hot.length ? `Most used skills: ${ctx.hot.slice(0, n).join(', ')}` : '');

// @skill anansi.slice: Read only the parts of a long skill that fit the task: its header plus the 2 best-matching sections. Short skills come back whole.
export function slice(ctx, id, task, { keep = 2 } = {}) {
  const n = ctx.byId.get(id); if (!n) return null;
  const text = fs.readFileSync(n.file, 'utf8');
  if (n.lines <= 80) return text;
  const parts = text.split(/^(?=## )/m), head = parts.shift().split('\n').slice(0, 40).join('\n'), q = new Set(words(task));
  const scored = parts.map((p, i) => ({ p, i, s: [...new Set(words(p))].filter((w) => q.has(w)).length + (/^## .*(quick ?start|usage|setup|prerequisite|when to use|rules)/i.test(p) ? 0.5 : 0) }));
  const best = scored.sort((a, b) => b.s - a.s).slice(0, keep).sort((a, b) => a.i - b.i);
  const rest = parts.map((p) => p.split('\n')[0]).filter((h) => !best.some((b) => b.p.startsWith(h)));
  return `${head}\n${best.map((b) => b.p.trim()).join('\n\n')}\n\n(Other sections, ask for them by name: ${rest.map((h) => h.replace(/^## /, '')).join('; ')})\n`;
}

// @skill anansi.case-find: The most similar past case that worked (word overlap), for replaying its skill chain.
export function findCase(ctx, input) {
  const w = new Set(words(input)); let best = null;
  for (const c of [...ctx.cases, ...(ctx.shared || [])]) { const s = jac(w, new Set(words(c.in))) - (c.from ? 0.05 : 0); if (c.out === 'ok' && s >= T.caseHit && (!best || s > best.s)) best = { c, s }; } // your own cases win ties
  return best;
}

// @skill anansi.record: After a task: bump or add a compact case (input -> skills -> outcome) and update each skill's score. Similar cases merge instead of piling up. | uses: anansi.case-find
export function record(ctx, { input, chain, ok = true, tok = 0 }) {
  const w = new Set(words(input)), now = new Date().toISOString(), same = (a, b) => a.join() === b.join();
  let best = null; for (const c of ctx.cases) { const s = jac(w, new Set(words(c.in))); if (!best || s > best.s) best = { c, s }; }
  if (best && best.s >= T.caseMerge && same(best.c.do, chain)) {
    const c = best.c; c.n++; c.ok += ok ? 1 : 0; c.out = c.ok / c.n >= 0.5 ? 'ok' : 'fail'; c.tok = Math.round((c.tok * (c.n - 1) + tok) / c.n); c.last = now.slice(0, 10);
  } else ctx.cases.push({ id: 'c-' + crypto.createHash('sha1').update(input + now + ctx.cases.length).digest('hex').slice(0, 6), in: input.slice(0, 160), do: chain, out: ok ? 'ok' : 'fail', ok: ok ? 1 : 0, n: 1, tok, last: now.slice(0, 10), like: best && best.s >= 0.3 ? [best.c.id] : [] });
  for (const id of chain) { const s = (ctx.scores[id] ||= { uses: 0, ok: 0, tok: 0 }); s.uses++; s.ok += ok ? 1 : 0; s.tok += Math.round(tok / chain.length); s.last = now; }
  save(ctx);
}

// Loadouts: what a group switches on when the agent morphs into it. Edit anansi/loadouts.json to match your Hermes toolset names.
const LOADOUTS = {
  email: { toolsets: ['terminal', 'web', 'skills'], role: 'Inbox and calendar: summarise, draft, never send without the owner.' },
  productivity: { toolsets: ['file', 'terminal', 'web', 'skills'], role: 'Docs, sheets, slides and notes.' },
  'software-development': { toolsets: ['terminal', 'file', 'code_execution', 'delegation', 'skills'], role: 'Software engineer: read first, small diffs, tests.' },
  security: { toolsets: ['terminal', 'web', 'browser', 'skills'], role: 'SOC analyst: authorised targets only, evidence first.' },
  research: { toolsets: ['web', 'browser', 'file', 'skills'], role: 'Researcher: cite sources.' },
  creative: { toolsets: ['terminal', 'file', 'image_gen', 'vision', 'skills'], role: 'Video and image editor.' },
  media: { toolsets: ['terminal', 'file', 'web', 'skills'], role: 'Media: fetch, cut, transcribe.' },
  mlops: { toolsets: ['terminal', 'file', 'skills'], role: 'ML engineer.' },
  devops: { toolsets: ['terminal', 'file', 'skills'], role: 'Ops: ask before changing servers.' },
  default: { toolsets: ['terminal', 'file', 'web', 'skills'], role: '' },
};

// @skill anansi.recall: Route a task down the layers and stop at the first good-enough answer: surface hit, past case, group shortlist, or the full reference search plus the need gate. Returns only the lines the model has to read. | uses: anansi.index, anansi.case-find, anansi.need | else: anansi.need
export function recall(ctx, input, { k = 5 } = {}) {
  const hits = ctx.index.search(input, 15), L0 = promptSurface(ctx), hot = new Set(ctx.hot);
  const out = (layer, ids, extra = '') => {
    const picks = [...new Set(ids)].filter((id) => ctx.byId.has(id));
    for (const id of [...picks]) { const n = ctx.byId.get(id), s = ctx.scores[id]; if (s?.uses >= 3 && s.ok / s.uses < 0.5) picks.push(...n.else.filter((e) => ctx.byId.has(e))); } // failing -> go one level deeper
    const group = ctx.byId.get(picks[0])?.group || 'default', shortlist = picks.map((id) => line(ctx.byId.get(id))).join('\n') + extra;
    return { layer, picks, group, loadout: ctx.loadouts[group] || ctx.loadouts.default, shortlist, tokens: tokens(L0) + tokens(shortlist), surfaceTokens: tokens(L0) };
  };
  const h0 = hits.find((h) => hot.has(h.id) && h.sim >= T.good);
  if (h0) return out(0, [h0.id]);
  const c = findCase(ctx, input);
  if (c) return { ...out(1, c.c.do, `\n(case ${c.c.id}${c.c.from ? ` shared by ${c.c.from}` : ''}: worked ${c.c.ok}/${c.c.n} times)`), case: c.c.id, from: c.c.from };
  if (hits[0]?.sim >= T.ok) { // group: boost the best group's members, shortlist the top k
    const g = new Map(); for (const h of hits.slice(0, 8)) { const gr = ctx.byId.get(h.id).group; g.set(gr, (g.get(gr) || 0) + h.sim); }
    const top = [...g].sort((a, b) => b[1] - a[1])[0][0];
    return out(2, hits.map((h) => ({ ...h, sim: h.sim + (ctx.byId.get(h.id).group === top ? 0.05 : 0) })).sort((a, b) => b.sim - a.sim).slice(0, k).map((h) => h.id));
  }
  return { ...out(3, hits.slice(0, k * 2).map((h) => h.id)), need: need(ctx, input) };
}

// @skill anansi.need: The duplicate gate: reuse, wake (exists but cold), extend (partial match), consume (a known open-source source fits) or create. | uses: anansi.index
export function need(ctx, text, { skip } = {}) {
  const [best] = ctx.index.search(text, 1, skip);
  if (best?.sim >= T.dup) return { decision: ctx.hot.includes(best.id) ? 'reuse' : 'wake', node: best.id, sim: best.sim };
  if (best?.sim >= T.extend) return { decision: 'extend', node: best.id, sim: best.sim };
  const sources = readJson(path.join(ctx.dir, 'sources.json'), null) || readJson(path.join(ctx.root || ctx.dir, 'sources.json'), []);
  const s = sources.length ? makeIndex(sources.map((x) => ({ id: x.url, terms: words(`${x.name} ${x.summary}`) }))).search(text, 1)[0] : null;
  if (s?.sim >= T.extend) return { decision: 'consume', source: s.id, sim: s.sim };
  return { decision: 'create', closest: best?.id || null, sim: best?.sim || 0 };
}

// @skill anansi.dedupe: Before skills are staged: mark any that duplicate an existing skill (same name = an update, not a duplicate). | uses: anansi.index
export function markDuplicates(report, ctx, qdir) {
  for (const s of report.skills) {
    const f = path.join(qdir, 'src', s.dir, 'SKILL.md');
    if (s.verdict === 'red' || !fs.existsSync(f)) continue;
    const n = nodeFrom(f, fs.readFileSync(f, 'utf8'), 'new'), [best] = ctx.index.searchTerms(n.terms, 1, (id) => id === s.name);
    s.closest = best || null;
    if (best?.sim >= T.dup) s.duplicateOf = best; else if (best?.sim >= T.extend) s.overlaps = best;
  }
  return report.skills.filter((s) => s.duplicateOf);
}

// @skill anansi.sleep: Consolidation: merge near-duplicate cases, turn chains that worked 3+ times into candidate skills, flag long skills to split, archive what's unused for 90 days, re-rank, rebuild group indexes and skillmaster.md. Nothing is deleted. | uses: anansi.rank, anansi.groups, anansi.skillmaster
export function sleep(ctx, { now = Date.now() } = {}) {
  const rep = { merged: 0, candidates: [], split: [], archived: 0 };
  for (let i = 0; i < ctx.cases.length; i++) for (let j = ctx.cases.length - 1; j > i; j--) { // merge near-duplicates into the older case
    const a = ctx.cases[i], b = ctx.cases[j];
    if (a.do.join() === b.do.join() && jac(new Set(words(a.in)), new Set(words(b.in))) >= 0.8) { a.n += b.n; a.ok += b.ok; a.like = [...new Set([...a.like, ...b.like])]; a.last = a.last > b.last ? a.last : b.last; ctx.cases.splice(j, 1); rep.merged++; }
  }
  const chains = new Map(); for (const c of ctx.cases) if (c.do.length >= 2) { const k = c.do.join('+'), x = chains.get(k) || { ok: 0, ins: [] }; x.ok += c.ok; x.ins.push(c.in); chains.set(k, x); }
  for (const [k, x] of chains) if (x.ok >= 3) { // a chain that keeps working becomes a candidate skill (untrusted until the owner promotes it)
    const parts = k.split('+'), id = slug('combo-' + parts.join('-')).slice(0, 60), g = ctx.byId.get(parts[0])?.group || 'general', f = path.join(ctx.dir, 'memory', 'groups', g, `${id}.md`);
    if (fs.existsSync(f)) continue;
    const trig = [...new Set(x.ins.flatMap(words))].slice(0, 8);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `---\nname: ${id}\nkind: skill\ngroup: ${g}\ndescription: ${JSON.stringify(`Learned: ${parts.join(' then ')} (worked ${x.ok} times)`)}\nwhen: [${trig.join(', ')}]\nparts: [${parts.join(', ')}]\ntrust: untrusted\n---\n\nRun ${parts.map((p) => `\`${p}\``).join(', then ')}. Learned from past tasks; the owner sets trust: reviewed to let it surface.\n`);
    rep.candidates.push(id);
  }
  rep.split = ctx.nodes.filter((n) => n.lines > 150).map((n) => n.id);
  const cutoff = new Date(now - 90 * 864e5).toISOString().slice(0, 10), old = ctx.cases.filter((c) => c.last < cutoff);
  if (old.length) { const af = path.join(ctx.dir, 'memory', 'archive', `relations-${today()}.jsonl`); fs.mkdirSync(path.dirname(af), { recursive: true }); fs.appendFileSync(af, old.map((c) => JSON.stringify(c)).join('\n') + '\n'); ctx.cases = ctx.cases.filter((c) => c.last >= cutoff); rep.archived = old.length; }
  save(ctx);
  const ranked = rank(ctx);
  writeGroups(ctx); writeSkillmaster(ctx, ranked, rep);
  if (!fs.existsSync(path.join(ctx.dir, 'loadouts.json'))) writeJson(path.join(ctx.dir, 'loadouts.json'), LOADOUTS);
  writeHermesSnippet(ctx);
  return rep;
}

// @skill anansi.hermes-config: A config snippet (for the owner to paste) that stops Hermes listing every skill in every prompt: only the top 12 and anansi stay listed; recall finds the rest.
export function writeHermesSnippet(ctx) {
  const keep = new Set([...ctx.hot.slice(0, 12), 'anansi']), roots = ctx.skillsDirs.map((d) => path.resolve(d));
  const off = ctx.nodes.filter((n) => n.kind === 'skill' && !keep.has(n.id) && roots.some((r) => path.resolve(n.file).startsWith(r))).map((n) => n.id).sort();
  fs.writeFileSync(path.join(ctx.dir, 'hermes-config-snippet.yaml'), `# Generated by ANANSI sleep (${today()}). Paste under skills: in ${path.join(ctx.cfg.hermes, 'config.yaml')} to stop Hermes
# putting all ${ctx.nodes.length} skills into every prompt. The agent finds the others with \`consumer.mjs recall\` and reads them
# with \`consumer.mjs read\`. Remove the list to go back to normal.
skills:
  disabled:
${off.map((id) => `    - ${id}`).join('\n')}
`);
  return off.length;
}

// @skill anansi.groups: One index.md per topic group: one line per member, best first, with its loadout. Over 50 members = split candidate.
export function writeGroups(ctx) {
  const by = new Map(); for (const n of ctx.nodes) (by.get(n.group) || by.set(n.group, []).get(n.group)).push(n);
  for (const [g, ns] of by) {
    const f = path.join(ctx.dir, 'memory', 'groups', g, 'index.md'), lo = ctx.loadouts[g] || ctx.loadouts.default;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `# ${g} (${ns.length})${ns.length > 50 ? ' - split candidate' : ''}\nLoadout: ${lo.toolsets.join(', ')}${lo.role ? `. ${lo.role}` : ''}\n\n` + ns.sort((a, b) => scoreOf(ctx.scores[b.id]) - scoreOf(ctx.scores[a.id])).map((n) => line(n) + (n.trust === 'untrusted' ? ' [untrusted]' : '')).join('\n') + '\n');
  }
}

// @skill anansi.skillmaster: skillmaster.md: the surface list (generated), the warm list, the gate rules and the stats.
export function writeSkillmaster(ctx, ranked, rep = {}) {
  const warm = ranked.filter((r) => !ctx.hot.includes(r.id)).slice(0, 20);
  fs.writeFileSync(path.join(ctx.dir, 'skillmaster.md'), `# skillmaster (generated by \`node consumer.mjs sleep\`; edit the rules in lib/anansi.mjs)

## Surface (L0): always loaded, best first (${ctx.hot.length}, ~${tokens(surface(ctx))} tokens)
${surface(ctx) || '- (empty until skills get used)'}

## Warm: next in line
${warm.map((r) => line(ctx.byId.get(r.id))).join('\n') || '- (none)'}

## Rules
- Recall goes L0 surface -> L1 past case -> L2 group shortlist -> L3 full search, and stops at the first good-enough layer.
- Need gate (before consuming or creating): similarity >= ${T.dup} reuse (or wake, if cold); >= ${T.extend} extend that skill; a known source fits -> consume; else create (untrusted).
- Score = recent uses (30-day half-life) x success rate / (1 + tokens per use / 1000). Top 35 surface; members stay until past 45; max 40.
- Untrusted nodes never surface until the owner sets trust: reviewed.

## Stats
${ctx.nodes.length} nodes, ${ctx.cases.length} cases, ${ctx.nodes.filter((n) => n.trust === 'untrusted').length} untrusted candidates${rep.candidates?.length ? ` (new: ${rep.candidates.join(', ')})` : ''}${rep.split?.length ? `\nSplit candidates (over 150 lines): ${rep.split.slice(0, 15).join(', ')}${rep.split.length > 15 ? ` and ${rep.split.length - 15} more` : ''}` : ''}
`);
}
