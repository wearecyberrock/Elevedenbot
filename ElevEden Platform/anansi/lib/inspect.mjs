// Inspect: work out what the intake is, whether its licence allows reuse, and how risky it looks. Writes report.json + report.md.
import fs from 'node:fs';
import path from 'node:path';
import { ws, walk, readText, readJson, writeJson, frontmatter, slug } from './util.mjs';
import { detectLicense, licenseVerdict } from './license.mjs';
import { scan } from './scan.mjs';

const KINDS = ['hermes-plugin', 'skill', 'mcp', 'cli', 'code'];
const toml = (t, key, section) => { const s = section ? t.split(new RegExp(`^\\[${section.replace('.', '\\.')}\\]`, 'm'))[1]?.split(/^\[/m)[0] : t; return s?.match(new RegExp(`^${key}\\s*=\\s*["']([^"']+)`, 'm'))?.[1]; };

// @skill inspect.package: What a package declares: name, version, commands it installs, language, MCP or not.
function packageInfo(dir, files) {
  const has = (f) => files.find((x) => x.rel === f);
  const pj = has('package.json') && readJson(path.join(dir, 'package.json'), {});
  if (pj) {
    const deps = { ...pj.dependencies, ...pj.devDependencies, ...pj.peerDependencies };
    const bin = typeof pj.bin === 'string' ? (pj.name || '').split('/').pop() : Object.keys(pj.bin || {})[0];
    return { lang: 'node', name: pj.name, version: pj.version, private: !!pj.private, bin, main: pj.main || (typeof pj.bin === 'string' ? pj.bin : pj.bin?.[bin]), description: pj.description, license: pj.license, author: pj.author?.name || pj.author,
      mcp: !!deps['@modelcontextprotocol/sdk'] || /(^|[-/@])mcp([-/]|$)/i.test(pj.name || '') || (pj.keywords || []).includes('mcp') };
  }
  const py = has('pyproject.toml') && fs.readFileSync(path.join(dir, 'pyproject.toml'), 'utf8');
  if (py) {
    const scripts = py.split(/^\[(project\.scripts|tool\.poetry\.scripts)\]/m)[2]?.split(/^\[/m)[0] || '';
    return { lang: 'python', name: toml(py, 'name', 'project') || toml(py, 'name', 'tool.poetry'), version: toml(py, 'version', 'project') || toml(py, 'version', 'tool.poetry'),
      bin: scripts.match(/^\s*["']?([\w.-]+)["']?\s*=/m)?.[1], description: toml(py, 'description', 'project'), license: toml(py, 'license', 'project') || py.match(/^license\s*=\s*\{\s*text\s*=\s*["']([^"']+)/m)?.[1],
      mcp: /["'](mcp|fastmcp)([\[>=<~! ][^"']*)?["']/i.test(py) };
  }
  const gm = has('go.mod') && fs.readFileSync(path.join(dir, 'go.mod'), 'utf8').match(/^module\s+(\S+)/m)?.[1];
  if (gm) return { lang: 'go', name: gm, bin: gm.split('/').pop(), main: files.some((f) => /(^|\/)main\.go$/.test(f.rel)) };
  const cg = has('Cargo.toml') && fs.readFileSync(path.join(dir, 'Cargo.toml'), 'utf8');
  if (cg) return { lang: 'rust', name: toml(cg, 'name', 'package'), version: toml(cg, 'version', 'package'), bin: toml(cg, 'name', 'package'), main: files.some((f) => f.rel === 'src/main.rs'), license: toml(cg, 'license', 'package'), description: toml(cg, 'description', 'package') };
  return null;
}

// @skill inspect.env: Environment variables the code reads. Names only: values belong in the agent's .env, set by the owner.
function envVars(files) {
  const out = new Set(), res = [/process\.env\.([A-Z][A-Z0-9_]{2,})/g, /process\.env\[['"]([A-Z][A-Z0-9_]{2,})/g, /os\.(?:environ(?:\.get)?\s*[\[(]|getenv\()\s*['"]([A-Z][A-Z0-9_]{2,})/g, /os\.Getenv\("([A-Z][A-Z0-9_]{2,})/g, /env::var\("([A-Z][A-Z0-9_]{2,})/g];
  for (const f of files) if (f.text && !/(^|\/)(tests?|__tests__|examples?)\//.test(f.rel)) for (const re of res) for (const m of f.text.matchAll(re)) out.add(m[1]);
  for (const v of ['NODE_ENV', 'HOME', 'PATH', 'DEBUG', 'CI', 'PORT', 'USER', 'TERM', 'SHELL', 'PWD', 'TMPDIR', 'LOG_LEVEL']) out.delete(v);
  return [...out].sort();
}

// @skill inspect.run: Kind, licence per unit, security scan and verdict (green, yellow, red); writes report.json + report.md. | uses: util.walk, util.frontmatter, inspect.package, inspect.env, license.detect, license.verdict, scan.run, inspect.report
export function inspect(name, cfg, { as, only, mine } = {}) {
  const qdir = ws(cfg, 'quarantine', name), dir = path.join(qdir, 'src'), meta = readJson(path.join(qdir, 'intake.json'));
  if (!meta) throw new Error(`Nothing called "${name}" in quarantine. Run consume first.`);
  const files = walk(dir).map((f) => ({ ...f, text: readText(f.abs, f.size) }));
  const pkg = packageInfo(dir, files);

  // Skills: every SKILL.md, each with its own licence (collections often mix licences)
  let skills = files.filter((f) => /(^|\/)SKILL\.md$/i.test(f.rel) && f.text).map((f) => {
    const fm = frontmatter(f.text).data, sdir = path.dirname(f.abs);
    return { name: slug(fm.name || path.basename(path.dirname(f.rel)) || name), dir: path.dirname(f.rel) === '.' ? '' : path.dirname(f.rel), description: fm.description || '', license: detectLicense(sdir, fm.license) };
  });
  if (only?.length) skills = skills.filter((s) => only.includes(s.name));

  const kinds = [];
  if (files.some((f) => /(^|\/)plugin\.ya?ml$/.test(f.rel))) kinds.push('hermes-plugin');
  if (skills.length) kinds.push('skill');
  if (pkg?.mcp) kinds.push('mcp');
  if (pkg?.bin || pkg?.main === true) kinds.push('cli');
  kinds.push('code');
  const kind = as && KINDS.includes(as) ? as : kinds[0];

  const repoLic = detectLicense(dir, pkg?.license || meta.github?.license);
  const rank = { ok: 0, review: 1, block: 2 }, worst = (us) => us.reduce((a, b) => (rank[b.verdict] > rank[a.verdict] ? b : a), us[0] || { spdx: 'NONE', verdict: 'block', why: 'Nothing selected.' });
  const judge = (lic, sec) => (lic.verdict === 'block' || sec.score >= 60 ? 'red' : lic.verdict === 'review' || sec.score >= 25 || sec.findings.some((h) => h.sev === 'critical') ? 'yellow' : 'green');
  const under = (d) => (f) => !d || f.rel === d || f.rel.startsWith(d + '/');

  // A skill collection is judged skill by skill (own licence, own scan): red skills are left out, the rest go ahead
  for (const s of skills) {
    if (s.license.spdx === 'NONE') s.license = { ...repoLic, from: repoLic.from && `repo ${repoLic.from}` };
    [s.license.verdict, s.license.why] = licenseVerdict(s.license.spdx, 'skill', cfg, mine);
    const sec = scan(files.filter(under(s.dir)));
    Object.assign(s, { risk: sec.score, findings: sec.findings.slice(0, 3).map((h) => `${h.sev}: ${h.msg} (${h.where[0]?.at || ''})`), verdict: judge(s.license, sec) });
  }
  const kept = skills.filter((s) => s.verdict !== 'red'), judged = kept.length ? kept : skills;
  let lic;
  if (kind === 'skill') lic = worst(judged.map((s) => s.license));
  else { lic = { ...repoLic }; [lic.verdict, lic.why] = licenseVerdict(lic.spdx, kind, cfg, mine); }

  // Scan only what would be installed when it's a skill collection; everything otherwise
  const inScope = kind === 'skill' ? files.filter((f) => judged.some((s) => under(s.dir)(f))) : files;
  const sec = scan(inScope);
  if (kind === 'hermes-plugin') { sec.findings.unshift({ id: 'in-process', sev: 'medium', msg: 'A plugin runs inside the agent itself, with all of its access', count: 1, where: [] }); sec.score = Math.min(100, sec.score + 10); }
  if (meta.github?.archived) sec.findings.push({ id: 'archived', sev: 'low', msg: 'The repo is archived (no more fixes upstream)', count: 1, where: [] });
  const verdict = judge(lic, sec);
  const report = { name, source: meta.source, sha: meta.sha, ref: meta.ref, github: meta.github, kind, kinds, mine: !!mine, package: pkg, skills, license: lic, env: envVars(inScope),
    risk: sec, verdict, files: inScope.length, sizeKB: Math.round(inScope.reduce((s, f) => s + f.size, 0) / 1024), at: new Date().toISOString() };
  writeJson(path.join(qdir, 'report.json'), report);
  fs.writeFileSync(path.join(qdir, 'report.md'), reportMd(report));
  return report;
}

// @skill inspect.report: The human-readable inspection report.
export function reportMd(r) {
  const src = r.sha ? `${r.source} @ ${r.sha.slice(0, 7)}` : r.source;
  return [`# Inspection: ${r.name}`, '', `- **Source:** ${src}`, `- **Kind:** ${r.kind}${r.kinds.length > 2 ? ` (also: ${r.kinds.filter((k) => k !== r.kind && k !== 'code').join(', ')})` : ''}`,
    `- **Licence:** ${r.license.spdx} (${r.license.from || 'not found'}): **${r.license.verdict}**. ${r.license.why}`,
    `- **Risk:** ${r.risk.score}/100, verdict **${r.verdict.toUpperCase()}**`, `- **Size:** ${r.files} files, ${r.sizeKB} KB`,
    r.env.length ? `- **Needs env vars:** ${r.env.join(', ')} (set them in the agent's .env yourself)` : null,
    r.github ? `- **GitHub:** ${r.github.stars ?? '?'} stars, last push ${r.github.pushedAt?.slice(0, 10) || '?'}${r.github.archived ? ', archived' : ''}` : null,
    r.skills.length ? `\n## Skills (${r.skills.length})\n` + r.skills.map((s) => `- **${s.name}**: ${s.verdict}, risk ${s.risk}, ${s.license.spdx} (${s.license.verdict}). ${s.description.slice(0, 110)}`).join('\n') : null,
    '\n## Findings', r.risk.findings.length ? r.risk.findings.map((h) => `- **${h.sev}** ${h.msg} (${h.count}x)` + h.where.map((w) => `\n  - \`${w.at}\`${w.line ? `: \`${w.line.replace(/`/g, "'")}\`` : ''}`).join('')).join('\n') : '- None.',
    '', '_Static scan only: nothing from this intake was run. A clean scan lowers the risk; it does not prove the code is safe._', ''].filter((l) => l !== null).join('\n');
}
