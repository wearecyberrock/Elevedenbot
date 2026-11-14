// Assimilation pipeline for code: classify -> ingest/triage -> deconstruct -> adapter plan -> quarantine plan.
// Reads files only; never runs the target. Licence and security scan come from the Consumer (ANANSI).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ANANSI = new URL('../../../ElevEden%20Platform/anansi/lib/', import.meta.url);
const { detectLicense, licenseVerdict } = await import(new URL('license.mjs', ANANSI));
const { scan } = await import(new URL('scan.mjs', ANANSI));
const { loadConfig } = await import(new URL('util.mjs', ANANSI));

const TEXT = /\.(m?[jt]sx?|cjs|py|rs|go|rb|java|kt|swift|c|cc|cpp|h|hpp|cs|php|sh|ps1|lua|json|ya?ml|toml|md|txt|html|css|scss|sql|xml|ini|cfg)$/i;
const LANG = { js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', py: 'Python', rs: 'Rust',
  go: 'Go', rb: 'Ruby', java: 'Java', kt: 'Kotlin', swift: 'Swift', c: 'C', cc: 'C++', cpp: 'C++', cs: 'C#', php: 'PHP', sh: 'Shell', lua: 'Lua' };
const SKIP = /(^|\/)(node_modules|\.git|dist|build|out|target|vendor|\.venv|venv|__pycache__|\.next|coverage)(\/|$)/;

export function classify(target) {
  if (/^https?:\/\/(www\.)?(github|gitlab|codeberg)\.(com|org)\/[^/]+\/[^/]+/i.test(target) || /\.git$/i.test(target)) return 'git';
  if (/^https?:\/\//i.test(target)) return 'website';
  if (/^npm:/.test(target)) return 'npm';
  if (/^pypi:/.test(target)) return 'pypi';
  if (fs.existsSync(target)) return fs.statSync(target).isDirectory() ? 'folder' : 'binary';
  throw new Error('Unknown target: give a git URL, a website URL, npm:<name>, pypi:<name>, a folder or a file');
}

function walk(root, max = 4000) {
  const out = [];
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (out.length >= max) return;
      const abs = path.join(dir, e.name), rel = path.relative(root, abs).split(path.sep).join('/');
      if (SKIP.test(rel) || e.isSymbolicLink()) continue;
      if (e.isDirectory()) visit(abs);
      else if (e.isFile()) out.push({ abs, rel, size: fs.statSync(abs).size });
    }
  };
  visit(root);
  return out;
}

function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

/** Fetch a git repo (read-only, shallow) into the quarantine folder. git only copies files; nothing is run. */
export function fetchGit(url, into) {
  fs.mkdirSync(path.dirname(into), { recursive: true });
  execFileSync('git', ['clone', '--depth', '1', '--quiet', url, into], { env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0' }, timeout: 600000 });
  return execFileSync('git', ['-C', into, 'rev-parse', 'HEAD']).toString().trim();
}

function folderHash(files) {
  const h = crypto.createHash('sha256');
  for (const f of [...files].sort((a, b) => a.rel.localeCompare(b.rel))) h.update(f.rel + '\0' + f.size + '\n');
  return h.digest('hex').slice(0, 16);
}

/** Entry points and the Assimilis socket each fits. */
export function deconstruct(root, files) {
  const has = (re) => files.some((f) => re.test(f.rel));
  const pkg = readJson(path.join(root, 'package.json'));
  const entries = [], sockets = new Set();
  if (pkg) {
    if (pkg.main) entries.push({ kind: 'node-main', at: pkg.main });
    if (pkg.bin) for (const [k, v] of Object.entries(typeof pkg.bin === 'string' ? { [pkg.name]: pkg.bin } : pkg.bin)) entries.push({ kind: 'cli', name: k, at: v });
    if (pkg.exports) entries.push({ kind: 'node-exports', at: typeof pkg.exports === 'string' ? pkg.exports : Object.keys(pkg.exports).slice(0, 6).join(', ') });
  }
  const py = fs.existsSync(path.join(root, 'pyproject.toml')) ? fs.readFileSync(path.join(root, 'pyproject.toml'), 'utf8') : '';
  for (const m of py.matchAll(/^\s*([\w-]+)\s*=\s*"([\w.:]+)"/gm)) if (/\[project\.scripts\]/.test(py)) entries.push({ kind: 'python-script', name: m[1], at: m[2] });
  if (has(/(^|\/)server\.json$/) || /modelcontextprotocol|@modelcontextprotocol\/sdk|fastmcp|mcp\.server/.test(JSON.stringify(pkg || {}) + py)) { sockets.add('Tool (MCP server)'); entries.push({ kind: 'mcp-server' }); }
  if (has(/(^|\/)SKILL\.md$/)) { sockets.add('Tool (agent skill)'); entries.push({ kind: 'skills', count: files.filter((f) => /(^|\/)SKILL\.md$/.test(f.rel)).length }); }
  if (has(/(^|\/)Dockerfile$/) || has(/docker-compose\.ya?ml$/)) { sockets.add('Service'); entries.push({ kind: 'container' }); }
  if (has(/src-tauri\/tauri\.conf\.json$/) || /electron/.test(JSON.stringify(pkg?.devDependencies || {}) + JSON.stringify(pkg?.dependencies || {}))) { sockets.add('UI app (desktop)'); entries.push({ kind: 'desktop-app' }); }
  if (has(/(^|\/)(index\.html|vite\.config\.[jt]s|next\.config\.[jm]?js)$/)) sockets.add('UI app (web)');
  const deps = { ...(pkg?.dependencies || {}) }, words = JSON.stringify(deps) + py;
  if (/whatsapp|baileys|telegram|discord|slack|twilio|smtp|imap/i.test(words)) sockets.add('Channel (messaging)');
  if (/sqlite|postgres|redis|chroma|qdrant|lancedb|faiss|vector|embedding/i.test(words)) sockets.add('Memory');
  if (/langchain|langgraph|crewai|autogen|planner|agent/i.test(words)) sockets.add('Planner (agent)');
  if (pkg?.bin || /\[project\.scripts\]/.test(py)) sockets.add('Tool (command line)');
  if (!sockets.size) sockets.add('Library (code to adapt)');
  return { entries, sockets: [...sockets], dependencies: Object.keys(deps).slice(0, 40), pythonDependencies: (py.match(/^\s*"([A-Za-z0-9_.-]+)/gm) || []).map((s) => s.replace(/[\s"]/g, '')).slice(0, 40) };
}

/** Which Assimilis contract it lands in, and how to test it in quarantine. */
export function adapterPlan(dec, licence) {
  const s = dec.sockets.join(' ');
  const contract = /MCP/.test(s) ? 'MCP server registered with Hermes (Consumer: consumed/mcp)' :
    /skill/.test(s) ? 'Hermes skill(s) through the Consumer (skills/consumed)' :
    /Channel/.test(s) ? 'Wha Gwan channel adapter (organelle/channels), behind the link service' :
    /desktop/.test(s) ? 'Component with its own CI builds (components/<name>), talking to Assimilis over the authenticated API' :
    /UI app \(web\)/.test(s) ? 'Object World app: socket-activated service behind the owner gate (like Assimilis Design)' :
    /Service/.test(s) ? 'Socket-activated systemd service on loopback behind the owner gate' :
    /command line/.test(s) ? 'Separate CLI tool the agent calls (no code merged into the kernel)' : 'Organelle: adapter module with an error boundary';
  const quarantine = [
    'Copy into a sandbox user with no credentials and a loopback-only network (IPAddressDeny=any, IPAddressAllow=localhost).',
    dec.dependencies.length ? 'npm ci --ignore-scripts, then review install scripts before allowing them.' : null,
    dec.pythonDependencies.length ? 'python -m venv .venv && .venv/bin/pip install --no-deps -e . (then review each dependency).' : null,
    'Run its own test suite inside the sandbox and record pass/fail.',
    'Write contract tests against the Assimilis socket it will use, plus error-boundary tests (foreign exceptions must not crash the caller).',
  ].filter(Boolean);
  return { contract, quarantine, shadow: 'Owner step: duplicate real inputs to the candidate and compare with the current organelle.',
    fusion: 'Owner step: approve promotion at a safe boundary; keep the old part as rollback; auto-rollback on regression.',
    copyleft: licence.verdict === 'review' ? 'Copyleft or unrecognised licence: keep it a separate program, or get owner review before copying code in.' : null };
}

export function digestFolder(root, { source, pin, name, mine = false } = {}) {
  const files = walk(root);
  const cfg = loadConfig(process.env.CONSUMER_HOME || path.join(root, '.assimilis-consumer-none'));
  const pkg = readJson(path.join(root, 'package.json'));
  const lic = detectLicense(root, pkg?.license);
  const dec = deconstruct(root, files);
  const kind = dec.sockets.some((x) => /MCP/.test(x)) ? 'mcp' : dec.sockets.some((x) => /command line/.test(x)) ? 'cli' : 'code';
  let [verdict, why] = licenseVerdict(lic.spdx, kind, cfg, mine);
  // Licence gate (owner, 2026-11-14): strong copyleft code is never copied into Assimilis, which is sold under its own
  // licence. Run it unmodified as a separate program, or clean-room it: write down what it does and build it ourselves.
  if (!mine && /^(AGPL|GPL|SSPL|EUPL|OSL|RPL|CPAL)/i.test(String(lic.spdx || '')) && !['cli', 'mcp'].includes(kind)) {
    verdict = 'block';
    why = `${lic.spdx} is strong copyleft: its code can never be copied into Assimilis. Clean-room it (describe what it does, never read its code while building) or run it unmodified as a separate program.`;
  }
  const scanned = scan(files.filter((f) => TEXT.test(f.rel) && f.size < 400000).map((f) => ({ rel: f.rel, text: fs.readFileSync(f.abs, 'utf8') }))
    .concat(files.filter((f) => !TEXT.test(f.rel)).map((f) => ({ rel: f.rel, text: null }))));
  const langs = {};
  for (const f of files) { const l = LANG[f.rel.split('.').pop().toLowerCase()]; if (l) langs[l] = (langs[l] || 0) + 1; }
  const licence = { spdx: lic.spdx, from: lic.from, verdict, why };
  const blockers = [];
  if (verdict === 'block') blockers.push('Licence: ' + why);
  if (scanned.findings.some((f) => f.sev === 'critical')) blockers.push('Security scan has critical findings: read them before going further.');
  if (files.length >= 4000) blockers.push('Scan incomplete: more than 4000 files; triage a sub-folder.');
  return { name: name || path.basename(root), source: source || root, pin: pin || 'content:' + folderHash(files), at: new Date().toISOString(),
    stage: blockers.length ? 'blocked at triage' : 'adapter planned (awaiting quarantine run)', files: files.length,
    bytes: files.reduce((a, f) => a + f.size, 0), languages: Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 6),
    licence, scan: { risk: scanned.score, findings: scanned.findings.slice(0, 12).map((f) => ({ id: f.id, sev: f.sev, msg: f.msg, count: f.count, where: f.where.slice(0, 2) })) },
    deconstruct: dec, adapter: adapterPlan(dec, licence), blockers };
}

export function reportMd(r) {
  return [`# Assimilation: ${r.name}`, '', `Source: ${r.source}  `, `Pinned: ${r.pin}  `, `Stage: **${r.stage}**  `, `Checked: ${r.at}`, '',
    '## Triage', `- ${r.files} files, ${(r.bytes / 1e6).toFixed(1)} MB; languages: ${r.languages.map(([l, n]) => `${l} (${n})`).join(', ') || 'none found'}`,
    `- Licence: ${r.licence.spdx} (from ${r.licence.from || 'nowhere'}): **${r.licence.verdict}**. ${r.licence.why}`,
    `- Security and prompt-injection scan: risk ${r.scan.risk}/100${r.scan.findings.length ? '' : ', no findings'}`,
    ...r.scan.findings.map((f) => `  - ${f.sev}: ${f.msg} (${f.count}x, e.g. ${f.where[0]?.at || '-'})`), '',
    '## Deconstruct', `- Fits: ${r.deconstruct.sockets.join(', ')}`, ...r.deconstruct.entries.map((e) => `- Entry: ${e.kind}${e.name ? ' ' + e.name : ''}${e.at ? ' → ' + e.at : ''}`),
    r.deconstruct.dependencies.length ? `- Node dependencies: ${r.deconstruct.dependencies.join(', ')}` : null, '',
    '## Adapter plan', `- Lands as: ${r.adapter.contract}`, r.adapter.copyleft ? `- ${r.adapter.copyleft}` : null, '',
    '## Quarantine (next)', ...r.adapter.quarantine.map((q, i) => `${i + 1}. ${q}`), '', '## Shadow and fusion (owner steps)', `- ${r.adapter.shadow}`, `- ${r.adapter.fusion}`, '',
    r.blockers.length ? '## Blockers\n' + r.blockers.map((b) => `- ${b}`).join('\n') : '## Blockers\nNone at triage. A passing scan is not proof the code is harmless.'].filter((x) => x !== null).join('\n') + '\n';
}
