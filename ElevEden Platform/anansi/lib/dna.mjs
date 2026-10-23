// harnessDNA: the map of every skill in the harness -> the code that runs it -> its links. Built from tags in the code
// (`// @skill id: summary | uses: a, b | else: x | see: y` above a function), so moving code can't break the map.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, ws, readJson, writeJson } from './util.mjs';
import { RULES } from './scan.mjs';

const SOURCES = ['consumer.mjs', 'lib', 'hermes-plugin/anansi/__init__.py'];
const LINKS = ['uses', 'else', 'parts', 'see'];
const DECL = /^(export\s+)?(async\s+)?(function\s+(\w+)|const\s+(\w+)|let\s+(\w+)|class\s+(\w+))|cmd === '(\w+)'|^def\s+(\w+)/; // JS, CLI branches, Python
const COMMENT = /^\s*(\/\/|#|$)/;
// Hermes parts ANANSI builds on instead of rebuilding (see ANANSI.md, "Build on Hermes").
const HERMES = [
  ['hermes.skill-usage', 'tools/skill_usage.py', 'Per-skill usage counts and lifecycle (active, stale, archived, pinned): the ranking signals'],
  ['hermes.curator', 'agent/curator.py', 'Idle-time skill maintenance (pin, archive, consolidate; never deletes): part of sleep'],
  ['hermes.skills-guard', 'tools/skills_guard.py', 'Regex scan + trust policy for hub skills: second scanner beside scan.run'],
  ['hermes.skill-ledger', 'tools/skill_ledger.py', 'Audit log and rollback of every skill edit'],
  ['hermes.learning-graph', 'agent/learning_graph.py', 'Skills and memory as linked nodes (related_skills)'],
];

const files = () => SOURCES.flatMap((s) => { const p = path.join(ROOT, s); return fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => f.endsWith('.mjs')).map((f) => `${s}/${f}`) : [s]; });
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 12);

// @skill dna.parse: Read the @skill tags out of one source file; each tag names the declaration under it.
function parse(rel) {
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/), out = [];
  lines.forEach((ln, i) => {
    const m = ln.match(/^\s*(?:\/\/|#) @skill ([\w.-]+):\s*(.*)$/);
    if (!m) return;
    const [summary, ...rest] = m[2].split(' | '), node = { id: m[1], kind: 'skill', summary: summary.trim(), file: rel };
    for (const r of rest) { const [k, v] = r.split(/:\s*/, 2); if (LINKS.includes(k)) node[k] = list(v); }
    let j = i + 1, b = i - 1; while (j < lines.length && COMMENT.test(lines[j])) j++;
    while (b >= 0 && COMMENT.test(lines[b])) b--;
    const c = lines[b]?.match(/cmd === '(\w+)'/), d = lines[j]?.match(DECL); // a command tag sits first inside its branch
    const sym = c ? `cmd:${c[1]}` : d && (d[4] || d[5] || d[6] || d[7] || (d[8] && `cmd:${d[8]}`) || d[9]);
    node.edit = `${rel}#${sym || `line ${j + 1}`}`;
    let k = j + 1; while (k < lines.length && !/^(export |async |function |const |let |class |def )|^\s*(\/\/|#) @skill|cmd === '/.test(lines[k])) k++;
    node.hash = hash(lines.slice(j, k).join('\n')); // pins the exact code this skill runs
    out.push(node);
  });
  return out;
}

// @skill dna.check: Dead links, untagged symbols, duplicate ids and loops in else chains. | uses: dna.parse
export function check(nodes) {
  const ids = new Map(nodes.map((n) => [n.id, n])), problems = [], seen = new Set();
  for (const n of nodes) {
    if (seen.has(n.id)) problems.push(`duplicate id ${n.id}`); seen.add(n.id);
    if (/#line \d+$/.test(n.edit || '')) problems.push(`${n.id}: tag is not above a function or const (${n.edit})`);
    for (const k of LINKS) for (const t of n[k] || []) if (!ids.has(t) && !/^(tool|code|hermes):/.test(t)) problems.push(`${n.id} ${k} -> ${t}: no such node`);
    for (let cur = n, hops = 0; cur?.else?.length; cur = ids.get(cur.else[0]), hops++) if (hops > nodes.length) { problems.push(`${n.id}: else chain loops`); break; }
  }
  return problems;
}

// @skill dna.build: Collect every node (tagged code, scan rules, consumed items, Hermes parts), link both ways, write harnessDNA.md + anansi/index.json. | uses: dna.parse, dna.check
export function build(cfg) {
  const nodes = files().flatMap(parse);
  for (const r of RULES) nodes.push({ id: `scan.rule.${r.id}`, kind: 'rule', summary: `${r.sev}: ${r.msg}`, file: 'lib/scan.mjs', edit: `lib/scan.mjs#RULES.${r.id}` });
  const scanRun = nodes.find((n) => n.id === 'scan.run'); if (scanRun) scanRun.parts = RULES.map((r) => `scan.rule.${r.id}`);
  for (const [id, f, s] of HERMES) nodes.push({ id, kind: 'hermes', summary: s, edit: `ElevEden Platform/eden-agent/${f}` });
  const reg = readJson(ws(cfg, 'registry.json'), { consumed: [] });
  for (const e of reg.consumed.filter((x) => x.status === 'installed')) nodes.push({ id: `consumed.${e.name}`, kind: `consumed ${e.kind}`, summary: `${e.source}${e.sha ? '@' + e.sha.slice(0, 7) : ''} (${e.license}, risk ${e.risk})`, edit: e.installed.map((i) => i.path).join(', '), see: ['adapt.run'] });
  for (const n of nodes) n.usedBy = nodes.filter((o) => LINKS.some((k) => (o[k] || []).includes(n.id))).map((o) => o.id);
  const problems = check(nodes);
  writeJson(ws(cfg, 'anansi', 'index.json'), { built: new Date().toISOString(), nodes, problems });
  fs.writeFileSync(ws(cfg, 'harnessDNA.md'), dnaMd(nodes, problems));
  return { nodes, problems };
}

function dnaMd(nodes, problems) {
  const groups = [...new Set(nodes.map((n) => n.id.split('.')[0]))];
  const job = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('#!')).find((l) => l.startsWith('//') || l.startsWith('"""'))?.replace(/^(\/\/|""")\s*/, '') || '';
  const links = (n) => LINKS.filter((k) => n[k]?.length).map((k) => `${k}: ${n[k].join(', ')}`).concat(n.usedBy?.length ? [`used by: ${n.usedBy.join(', ')}`] : []).join('; ');
  return `# harnessDNA (generated by \`node consumer.mjs dna\`, do not edit)

Every skill of the harness, the exact code that runs it, and how skills link. Read this instead of searching the code:
find the skill, open its \`edit\` location, change that one place, then rebuild. Tags live in the code
(\`// @skill id: summary | uses: a, b | else: x | see: y\`), so this map follows the code when it moves.
\`hash\` pins the code a skill runs; if it changes, the hash changes on the next build.

## Modules
| File | Job |
|---|---|
${files().map((f) => `| ${f} | ${job(f)} |`).join('\n')}

## Flow
consume: intake.fetch (quarantine) -> inspect.run (license.detect + license.verdict + scan.run) -> adapt.run (Hermes-shaped pieces + plan) -> adapt.propose
-> cmd.approve (owner at a terminal) -> install.approve (copy, hash, registry, CONSUMED.md) -> install.verify (drift) / install.remove (to trash)

${groups.map((g) => `## ${g}\n| Skill | What it does | Code | Links | Hash |\n|---|---|---|---|---|\n` + nodes.filter((n) => n.id.split('.')[0] === g).map((n) => `| ${n.id} | ${n.summary.replace(/\|/g, '/')} | \`${n.edit}\` | ${links(n)} | ${n.hash || ''} |`).join('\n')).join('\n\n')}

## Check
${problems.length ? problems.map((p) => `- ${p}`).join('\n') : '- All links resolve, every tag sits on code, no loops.'}
`;
}
