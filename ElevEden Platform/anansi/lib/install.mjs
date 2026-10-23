// Approve / remove / verify. Only approve writes into the agent, and only after the owner types the name.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ws, readJson, writeJson, walk, sha256, toTrash, today } from './util.mjs';
import { log, applyOverlay } from './evolution.mjs';

const regFile = (cfg) => ws(cfg, 'registry.json');
// @skill install.registry: registry.json: everything consumed, where it went, its hashes and who approved it.
export const registry = (cfg) => readJson(regFile(cfg), { consumed: [] });
const hashes = (p) => Object.fromEntries((fs.statSync(p).isDirectory() ? walk(p) : [{ rel: path.basename(p), abs: p }]).map((f) => [f.rel, sha256(f.abs)]));

// @skill install.approve: Install after the owner types the name: copy, hash, registry, CONSUMED.md credits. | uses: util.trash, install.registry
export async function approve(name, cfg, { confirm, override } = {}) {
  const r = readJson(ws(cfg, 'quarantine', name, 'report.json')), plan = readJson(ws(cfg, 'staging', name, 'plan.json'));
  if (!r || !plan) throw new Error(`No proposal for ${name}.`);
  if (r.verdict === 'red' && !override) throw new Error(`${name} is RED (${r.license.verdict === 'block' ? r.license.why : `risk ${r.risk.score}/100`}). Approving needs --override "<reason>".`);
  if (!plan.ops.length) throw new Error('The plan installs nothing.');
  const typed = await confirm(`Install ${name} (${r.kind}, ${r.verdict}, risk ${r.risk.score}/100) into:\n${plan.ops.map((o) => '  ' + o.to).join('\n')}\nType the name "${name}" to approve: `);
  if (String(typed).trim() !== name) throw new Error('Not approved: the typed name did not match.');

  const installed = [], replaced = [];
  for (const o of plan.ops) {
    const old = toTrash(cfg, o.to, `replaced-${path.basename(o.to)}`); if (old) replaced.push(old);
    fs.mkdirSync(path.dirname(o.to), { recursive: true });
    fs.cpSync(ws(cfg, 'staging', name, o.from), o.to, { recursive: true });
    if (o.from.startsWith('skills/')) applyOverlay(cfg, o.to); // the owner's local additions survive updates
    installed.push({ path: o.to, what: o.what, hashes: hashes(o.to) });
  }
  const reg = registry(cfg), prev = reg.consumed.find((e) => e.name === name && e.status === 'installed'), by = os.userInfo().username;
  reg.consumed = reg.consumed.filter((e) => e.name !== name || e.status === 'removed');
  reg.consumed.push({ name, kind: r.kind, source: r.source, sha: r.sha, license: r.license.spdx, risk: r.risk.score, verdict: r.verdict, override: override || undefined,
    approvedBy: by, approvedAt: new Date().toISOString(), status: 'installed', installed, after: plan.after });
  writeJson(regFile(cfg), reg);
  log(cfg, { action: prev ? 'updated' : 'added', name, from: prev?.sha, to: r.sha, risk: r.risk.score, prevRisk: prev?.risk, license: r.license.spdx, by, old: replaced });
  const credits = ws(cfg, 'CONSUMED.md');
  if (!fs.existsSync(credits)) fs.writeFileSync(credits, '# Consumed\n\nOpen-source work absorbed into the agent, with where it came from. Keep each licence file with its copy.\n\n| Name | Kind | Source | Commit | Licence | Risk | Date |\n|---|---|---|---|---|---|---|\n');
  fs.appendFileSync(credits, `| ${name} | ${r.kind} | ${r.source} | ${r.sha ? r.sha.slice(0, 7) : 'local'} | ${r.license.spdx} | ${r.risk.score} | ${today()} |\n`);
  const pf = ws(cfg, 'proposals', `${name}.md`);
  if (fs.existsSync(pf)) { fs.mkdirSync(ws(cfg, 'proposals', 'approved'), { recursive: true }); fs.renameSync(pf, ws(cfg, 'proposals', 'approved', `${name}-${today()}.md`)); }
  return { installed, replaced, after: plan.after };
}

// @skill install.remove: Uninstall = move the installed files to the trash and mark the registry. | uses: util.trash, install.registry
export function remove(name, cfg) {
  const reg = registry(cfg), e = reg.consumed.find((x) => x.name === name && x.status === 'installed');
  if (!e) throw new Error(`${name} is not installed.`);
  const moved = e.installed.map((i) => toTrash(cfg, i.path, `removed-${name}`)).filter(Boolean);
  e.status = 'removed'; e.removedAt = new Date().toISOString();
  writeJson(regFile(cfg), reg);
  log(cfg, { action: 'retired', name, to: e.sha, license: e.license, by: os.userInfo().username, old: moved });
  return moved;
}

// @skill install.verify: Did anything installed change since approval (by hand, by the agent, or by something worse)? | uses: install.registry
export function verify(cfg) {
  return registry(cfg).consumed.filter((e) => e.status === 'installed').map((e) => {
    const drift = [];
    for (const i of e.installed) {
      if (!fs.existsSync(i.path)) { drift.push(`missing ${i.path}`); continue; }
      const now = hashes(i.path);
      for (const [f, h] of Object.entries(i.hashes)) if (now[f] !== h) drift.push(`${now[f] ? 'changed' : 'missing'} ${path.join(i.path, f)}`);
      for (const f of Object.keys(now)) if (!(f in i.hashes)) drift.push(`added ${path.join(i.path, f)}`);
    }
    return { name: e.name, ok: !drift.length, drift };
  });
}
