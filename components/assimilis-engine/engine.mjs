#!/usr/bin/env node
// Assimilis engine: one front door for assimilation. See PLAN.md.
//   node engine.mjs assimilate <git URL | folder | npm:<name> | pypi:<name> | file> [--name x] [--mine]
//   node engine.mjs copy-site <url> [--out dir]
//   node engine.mjs status
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { classify, fetchGit, digestFolder, reportMd } from './lib/digest.mjs';
import { copySite } from './lib/sitecopy.mjs';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const REPORTS = process.env.ASSIMILIS_REPORTS || path.join(REPO, 'digestion', 'reports');
const QUARANTINE = process.env.ASSIMILIS_QUARANTINE || path.join(os.homedir(), '.local', 'state', 'assimilis-engine', 'quarantine');
const slug = (s) => String(s).toLowerCase().replace(/\.git$/, '').replace(/^.*\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';

function log(entry) {
  fs.mkdirSync(REPORTS, { recursive: true });
  fs.appendFileSync(path.join(REPORTS, 'engine-log.jsonl'), JSON.stringify(entry) + '\n');
}

export async function assimilate(target, { name, mine = false } = {}) {
  const kind = classify(target);
  if (kind === 'website') return copy(target, {});
  if (kind === 'binary') {
    const rea = process.env.REA_BIN;
    const r = { name: name || path.basename(target), source: target, kind, at: new Date().toISOString(),
      stage: rea ? 'REA analysis run' : 'needs REA on the server',
      next: rea ? null : `Run on the server: assimilis engine status, then REA static analysis of ${target} (never executed).` };
    if (rea) r.rea = execFileSync(rea, ['analyze', target], { timeout: 600000 }).toString().slice(0, 20000);
    log({ ...r, rea: undefined });
    return r;
  }
  let dir = target, pin;
  const id = slug(name || target.replace(/^(npm|pypi):/, ''));
  if (kind === 'git') { dir = path.join(QUARANTINE, id + '-' + Date.now()); pin = 'git:' + fetchGit(target, dir); }
  if (kind === 'npm' || kind === 'pypi') {
    dir = path.join(QUARANTINE, id + '-' + Date.now());
    fs.mkdirSync(dir, { recursive: true });
    const pkg = target.slice(kind.length + 1);
    // Download only: npm pack and pip download never run install scripts.
    if (kind === 'npm') execFileSync('npm', ['pack', pkg, '--silent', '--pack-destination', dir], { timeout: 300000 });
    else execFileSync('python3', ['-m', 'pip', 'download', '--no-deps', '--no-binary', ':all:', '-d', dir, pkg], { timeout: 300000 });
    const archive = fs.readdirSync(dir).find((f) => /\.(tgz|tar\.gz)$/.test(f));
    if (archive) execFileSync('tar', ['-xzf', path.join(dir, archive), '-C', dir]);
    pin = kind + ':' + (archive || pkg);
  }
  const r = digestFolder(dir, { source: target, pin, name: name || id, mine });
  fs.mkdirSync(REPORTS, { recursive: true });
  fs.writeFileSync(path.join(REPORTS, `assimilation-${slug(r.name)}.json`), JSON.stringify(r, null, 2) + '\n');
  fs.writeFileSync(path.join(REPORTS, `assimilation-${slug(r.name)}.md`), reportMd(r));
  log({ name: r.name, source: r.source, pin: r.pin, stage: r.stage, licence: r.licence.spdx, verdict: r.licence.verdict, risk: r.scan.risk, at: r.at, quarantine: dir });
  return r;
}

export async function copy(url, { out } = {}) {
  const r = await copySite(url);
  const dir = out || path.join(REPORTS, 'sitecopy', slug(new URL(r.url).hostname));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'brand.json'), JSON.stringify(r.brand, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'structure.json'), JSON.stringify(r.structure, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'DESIGN.md'), r.designMd);
  fs.writeFileSync(path.join(dir, 'rebuild.html'), r.rebuildHtml);
  log({ kind: 'website', source: r.url, stage: 'captured and rebuilt (owned, placeholder copy)', out: dir, at: r.capturedAt });
  return { ...r, out: dir };
}

function status() {
  const lines = fs.existsSync(path.join(REPORTS, 'engine-log.jsonl')) ? fs.readFileSync(path.join(REPORTS, 'engine-log.jsonl'), 'utf8').trim().split('\n').filter(Boolean) : [];
  return { reports: REPORTS, quarantine: QUARANTINE, runs: lines.length, latest: lines.slice(-5).map((l) => JSON.parse(l)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const [cmd, target, ...rest] = process.argv.slice(2);
  const flag = (k) => { const i = rest.indexOf('--' + k); return i >= 0 ? (rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : true) : undefined; };
  try {
    if (cmd === 'assimilate' && target) {
      const r = await assimilate(target, { name: flag('name'), mine: !!flag('mine') });
      console.log(r.out ? `Copied the design language of ${r.url} → ${r.out} (rebuild.html, DESIGN.md, brand.json)` : (r.licence ? reportMd(r) : JSON.stringify(r, null, 2)));
    } else if (cmd === 'copy-site' && target) {
      const r = await copy(target, { out: flag('out') });
      console.log(`Captured ${r.brand.colors.length} colours, ${r.brand.fonts.length} fonts, ${r.structure.sections.length} sections → ${r.out}`);
    } else if (cmd === 'status') console.log(JSON.stringify(status(), null, 2));
    else { console.log('Usage: node engine.mjs assimilate <git URL|folder|npm:x|pypi:x|file|website URL> [--name x] [--mine] | copy-site <url> [--out dir] | status'); process.exitCode = 2; }
  } catch (e) { console.error('Engine: ' + e.message); process.exitCode = 1; }
}
