// Intake: bring a git repo, folder or single file into quarantine. It is copied, never installed or run.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ws, slug, toTrash, writeJson, SKIP_DIRS } from './util.mjs';

const isGit = (s) => /^(https?:\/\/|git@|ssh:\/\/)/.test(s);

// @skill intake.github-meta: GitHub facts (size, licence, description) before cloning, so a huge repo is refused up front. | see: inspect.run
async function githubMeta(url) {
  const m = url.match(/github\.com[/:]([^/]+)\/([^/#?]+?)(\.git)?([#?/]|$)/);
  if (!m) return null;
  try {
    const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, { headers: { 'User-Agent': 'the-consumer' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    return { owner: m[1], repo: m[2], sizeMB: +(j.size / 1024).toFixed(1), license: j.license?.spdx_id, description: j.description, homepage: j.html_url, stars: j.stargazers_count, archived: j.archived, pushedAt: j.pushed_at };
  } catch { return null; }
}

// @skill intake.fetch: Shallow clone (no submodules, symlinks or password prompts) or copy into quarantine; nothing is run. | uses: intake.github-meta, util.trash
export async function intake(src, cfg, { name } = {}) {
  const [url, ref] = src.split('#');
  const n = slug(name || path.basename(url.replace(/[\\/]+$/, '')).replace(/\.(git|md)$/i, ''));
  const qdir = ws(cfg, 'quarantine', n), dir = path.join(qdir, 'src');
  if (fs.existsSync(qdir)) toTrash(cfg, qdir, `quarantine-${n}`);
  fs.mkdirSync(qdir, { recursive: true });
  const meta = { name: n, source: url, ref: ref || null, sha: null, github: null, at: new Date().toISOString() };
  if (isGit(url)) {
    meta.github = await githubMeta(url);
    if (meta.github?.sizeMB > cfg.maxIntakeMB) throw new Error(`${n} is ${meta.github.sizeMB} MB, over the ${cfg.maxIntakeMB} MB limit (maxIntakeMB in consumer.config.json)`);
    // shallow, no submodules, no symlinks, never prompts for a password
    const args = ['-c', 'core.symlinks=false', '-c', 'protocol.file.allow=never', 'clone', '--depth', '1', '--no-recurse-submodules', '--quiet', ...(ref ? ['--branch', ref] : []), url, dir];
    execFileSync('git', args, { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    meta.sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } else {
    const from = path.resolve(url);
    if (!fs.existsSync(from)) throw new Error(`Not found: ${from}`);
    meta.source = from;
    if (fs.statSync(from).isDirectory()) fs.cpSync(from, dir, { recursive: true, filter: (s) => !SKIP_DIRS.has(path.basename(s)) && !fs.lstatSync(s).isSymbolicLink() });
    else { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(from, path.join(dir, /\.md$/i.test(from) ? 'SKILL.md' : path.basename(from))); } // a lone .md is treated as a skill
  }
  writeJson(path.join(qdir, 'intake.json'), meta);
  return meta;
}
