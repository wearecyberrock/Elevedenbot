// Shared helpers: config, workspace paths, safe file walking, hashing, trash (nothing is ever deleted outright).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache', '.idea', '.vscode']);
export const EXEC_EXT = /\.(exe|dll|so|dylib|bin|jar|class|pyc|o|a|lib|node|wasm|scr|msi|com|bat|cmd|ps1|vbs)$/i;
const expand = (p) => path.resolve(p.replace(/^~(?=$|[\\/])/, os.homedir()));

// Licence policy. "separate" licences are fine when the agent only runs the thing as its own program.
export const LICENSES = {
  allow: ['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Unlicense', 'CC0-1.0', 'Zlib', 'Python-2.0', 'CC-BY-4.0'],
  separate: ['MPL-2.0', 'LGPL-2.1', 'LGPL-3.0', 'GPL-2.0', 'GPL-3.0'],
  review: ['AGPL-3.0', 'EPL-2.0', 'CC-BY-SA-4.0'],
};

// @skill util.config: Settings: agent home (HERMES_HOME), install targets, size limit, licence policy.
export function loadConfig(home = process.env.CONSUMER_HOME || ROOT) { // CONSUMER_HOME: a separate workspace (tests, a second agent)
  const f = path.join(home, 'consumer.config.json');
  const c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const hermes = expand(process.env.HERMES_HOME || c.hermesHome || '~/.hermes');
  const targets = { skills: '{hermes}/skills/consumed', plugins: '{hermes}/plugins', mcp: '{hermes}/consumed/mcp', snippets: '{hermes}/consumed/mcp-snippets', vendor: '{home}/vendor', ...c.targets };
  for (const k in targets) targets[k] = expand(targets[k].replace('{hermes}', hermes).replace('{home}', home));
  return { home, hermes, targets, skillsDirs: c.skillsDirs?.map(expand), prices: c.prices || {}, survive: c.survive || {}, maxIntakeMB: c.maxIntakeMB || 200, licenses: { ...LICENSES, ...c.licenses } };
}

export const ws = (cfg, ...p) => path.join(cfg.home, ...p);
export const readJson = (f, d = null) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
export const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n'); };
export const slug = (s) => String(s).toLowerCase().replace(/\.git$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';
export const today = () => new Date().toISOString().slice(0, 10);

// @skill util.walk: Every file under a folder, skipping dependency/VCS folders. Never follows symlinks.
export function walk(dir, max = 20000) {
  const out = [], stack = [''];
  while (stack.length && out.length < max) {
    const rel = stack.pop();
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) stack.push(r); }
      else if (e.isFile()) out.push({ rel: r, abs: path.join(dir, r), size: fs.statSync(path.join(dir, r)).size });
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

// Text content of a file, or null for binaries and anything over 1 MB.
export function readText(abs, size) {
  if (size > 1 << 20) return null;
  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString('utf8').replace(/^﻿/, '');
}

export function sha256(abs) { return crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex'); }

// @skill util.copy-clean: Copy a tree for staging: leaves out VCS/dependency folders, .env files and executables.
export function copyClean(from, to) {
  fs.cpSync(from, to, { recursive: true, filter: (src) => {
    const b = path.basename(src);
    if (SKIP_DIRS.has(b) || /^\.env(\..*)?$/.test(b)) return false;
    return fs.lstatSync(src).isDirectory() || (!EXEC_EXT.test(b) && !fs.lstatSync(src).isSymbolicLink());
  } });
}

// @skill util.trash: Move something into the Consumer's trash instead of deleting it.
export function toTrash(cfg, p, label = path.basename(p)) {
  if (!fs.existsSync(p)) return null;
  const dest = ws(cfg, 'trash', `${new Date().toISOString().replace(/[:.]/g, '-')}-${slug(label)}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try { fs.renameSync(p, dest); } catch { fs.cpSync(p, dest, { recursive: true }); fs.rmSync(p, { recursive: true, force: true }); } // across drives: copy, then remove the original
  return dest;
}

// @skill util.frontmatter: Top-level key: value pairs of a markdown file's YAML frontmatter.
export function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/);
  if (!m) return { data: {}, head: null, body: text };
  const data = {};
  for (const line of m[1].split(/\r?\n/)) { const k = line.match(/^([A-Za-z_][\w-]*):[ \t]*(.*)$/); if (k) data[k[1]] = k[2].replace(/^["']|["']$/g, '').trim(); }
  return { data, head: m[1], body: text.slice(m[0].length) };
}
