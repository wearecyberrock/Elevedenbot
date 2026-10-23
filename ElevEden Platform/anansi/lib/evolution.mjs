// Evolution: keep consumed things up to date without losing local changes. Checks upstream with ls-remote (nothing
// downloaded), re-consumes a newer version into quarantine for a fresh scan, and logs every change in evolution.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ws, readJson, walk, sha256, today } from './util.mjs';

// @skill evolution.check: Which installed items have a newer upstream commit? Uses git ls-remote, so nothing is downloaded. | uses: install.registry
export function check(cfg) {
  const reg = readJson(ws(cfg, 'registry.json'), { consumed: [] }), out = [];
  for (const e of reg.consumed.filter((x) => x.status === 'installed' && /^(https?:\/\/|git@)/.test(x.source))) {
    try {
      const head = execFileSync('git', ['ls-remote', e.source, 'HEAD'], { encoding: 'utf8', timeout: 20000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).split(/\s/)[0];
      out.push({ name: e.name, from: e.sha, to: head, behind: !!head && head !== e.sha });
    } catch (err) { out.push({ name: e.name, error: String(err.message).split('\n')[0] }); }
  }
  return out;
}

// @skill evolution.diff: What an update changes: files changed/added/removed against what's installed, licence and risk before -> after. | uses: install.registry
export function diff(cfg, name, report) {
  const prev = readJson(ws(cfg, 'registry.json'), { consumed: [] }).consumed.find((e) => e.name === name && e.status === 'installed');
  if (!prev) return null;
  const plan = readJson(ws(cfg, 'staging', name, 'plan.json')), d = { changed: 0, added: 0, removed: 0 };
  for (const i of prev.installed) {
    const op = plan?.ops.find((o) => o.to === i.path), staged = op && ws(cfg, 'staging', name, op.from);
    if (!staged || !fs.existsSync(staged)) { d.removed += Object.keys(i.hashes).length; continue; }
    const now = Object.fromEntries((fs.statSync(staged).isDirectory() ? walk(staged) : [{ rel: path.basename(staged), abs: staged }]).map((f) => [f.rel, sha256(f.abs)]));
    for (const [f, h] of Object.entries(now)) if (!(f in i.hashes)) d.added++; else if (i.hashes[f] !== h) d.changed++;
    for (const f of Object.keys(i.hashes)) if (!(f in now)) d.removed++;
  }
  const notes = [`Update ${prev.sha ? prev.sha.slice(0, 7) : 'local'} -> ${report.sha ? report.sha.slice(0, 7) : 'local'}: ${d.changed} files changed, ${d.added} added, ${d.removed} removed; risk ${prev.risk} -> ${report.risk.score}; licence ${prev.license} -> ${report.license.spdx}.`];
  if (prev.license !== report.license.spdx) notes.push(`LICENCE CHANGED from ${prev.license} to ${report.license.spdx}: read the new terms before approving.`);
  return { ...d, prev, notes };
}

// @skill evolution.log: One line per change in evolution.md (added, updated, retired), with who approved it and where the old version went.
export function log(cfg, { action, name, from, to, risk, prevRisk, license, by, old }) {
  const f = ws(cfg, 'evolution.md');
  if (!fs.existsSync(f)) fs.writeFileSync(f, '# evolution\n\nThe genome\'s changelog: every skill, tool or code the harness gained, updated or retired. Old versions go to the trash, so each line is a rollback point.\n\n');
  fs.appendFileSync(f, `- ${today()} **${action}** ${name}: ${from ? from.slice(0, 7) + ' -> ' : ''}${to ? to.slice(0, 7) : 'local'}${prevRisk != null ? `, risk ${prevRisk} -> ${risk}` : risk != null ? `, risk ${risk}` : ''}${license ? `, ${license}` : ''}${by ? `, by ${by}` : ''}${old?.length ? `. Old version: ${old.join(', ')}` : ''}\n`);
}

// @skill evolution.overlay: Local changes to a consumed skill live in anansi/overlays/<skill>.md and are re-applied on every install, so updates never wipe them.
export function applyOverlay(cfg, installedDir) {
  const ov = ws(cfg, 'anansi', 'overlays', `${path.basename(installedDir)}.md`), skill = path.join(installedDir, 'SKILL.md');
  if (!fs.existsSync(ov) || !fs.existsSync(skill)) return false;
  fs.appendFileSync(skill, `\n\n## Local additions (overlay: anansi/overlays/${path.basename(ov)}, kept across updates)\n\n${fs.readFileSync(ov, 'utf8').trim()}\n`);
  return true;
}
