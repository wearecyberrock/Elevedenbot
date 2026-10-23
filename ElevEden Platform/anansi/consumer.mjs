#!/usr/bin/env node
// The Consumer: a harness that absorbs open-source tools, skills and code into a Hermes-style agent.
// consume (intake -> inspect -> adapt -> propose) | approve (owner only) | list | show | verify | remove
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { loadConfig, ws, readJson, writeJson } from './lib/util.mjs';
import { intake } from './lib/intake.mjs';
import { inspect } from './lib/inspect.mjs';
import { adapt, propose } from './lib/adapt.mjs';
import { approve, remove, verify, registry } from './lib/install.mjs';
import { build } from './lib/dna.mjs';
import { open, recall, record, need, sleep, markDuplicates, slice } from './lib/anansi.mjs';
import { check, diff } from './lib/evolution.mjs';
import { addUser, setPassword, linkCode, claim, whois, grant, revoke, listUsers, canWrite } from './lib/users.mjs';
import { addTrace, report, rate } from './lib/observe.mjs';
import { add as trigAdd, tick, event as trigEvent, next as trigNext, done as trigDone, predict, writeMd as trigMd } from './lib/triggers.mjs';
import { rollover, read as ramRead, identity } from './lib/ram.mjs';
import { level, checkpoint, auto as autoCheckpoint, heartbeat, end, scan, wip, setStop, template } from './lib/survive.mjs';

const C = process.stdout.isTTY ? { red: '\x1b[31m', yellow: '\x1b[33m', green: '\x1b[32m', dim: '\x1b[2m', off: '\x1b[0m' } : { red: '', yellow: '', green: '', dim: '', off: '' };
const paint = (v) => `${C[v] || ''}${v.toUpperCase()}${C.off}`;
const [cmd, ...rest] = process.argv.slice(2);
const flags = {}, pos = [];
for (let i = 0; i < rest.length; i++) { const a = rest[i]; if (a.startsWith('--')) { const k = a.slice(2); flags[k] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true; } else pos.push(a); }
const list = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
const cfg = loadConfig();

const HELP = `The Consumer: absorb open-source tools, skills and code into your agent, safely.

  node consumer.mjs consume <git-url[#ref] | folder | file.md> [--name n] [--as skill|mcp|cli|hermes-plugin|code]
                            [--only skillA,skillB] [--paths src/a,src/b] [--mine]
      Quarantine it, inspect it (licence + static security scan, 0-100 risk), adapt it to Hermes, write a proposal.
      --mine: your own work (skips the licence gate, never the security scan).
  node consumer.mjs show <name>        the report and proposal
  node consumer.mjs approve <name> [--override "reason"]   owner only, at a real terminal: installs it
  node consumer.mjs list               installed + waiting for approval
  node consumer.mjs verify             have installed files changed since approval?
  node consumer.mjs remove <name>      uninstall (moved to the Consumer's trash, not deleted)
  node consumer.mjs dna                rebuild harnessDNA.md (skill -> code -> links) and check every link

ANANSI memory (what the agent calls):
  node consumer.mjs recall "<task>"    the few lines to read: surface hit, past case, group shortlist or full search + need gate
  node consumer.mjs record "<task>" --used a,b [--fail] [--tokens n]   after a task: learn from it
  node consumer.mjs read <skill> "<task>"   only the parts of a long skill that fit the task
  node consumer.mjs need "<capability>"  reuse / wake / extend / consume / create (the duplicate gate)
  node consumer.mjs sleep              consolidate: merge, learn combos, archive, re-rank, rebuild skillmaster.md + groups + DNA
  node consumer.mjs user add|passwd|link|list|whois|claim ...   users (each gets private memory; add --user <name> to the commands above)
  node consumer.mjs bridge grant <from> <to> r|rw [--groups a,b] | revoke <from> <to> | list   share memory between users
  node consumer.mjs observe [rate "<request>" --group g]   money, waste, what works; rate a request before sending
  node consumer.mjs triggers add|tick|event|next|done|predict|list   schedules, events, watchers -> job queue
  node consumer.mjs ram rollover|read|show <session>   instant page switch (messages JSON on stdin), open old steps
  node consumer.mjs survive level|checkpoint|auto|heartbeat|end|scan|wip|stop|start|template   handoffs, resume, kill switch
  node consumer.mjs evolve check | update <name>   newer upstream versions (ls-remote only) / re-consume one for a fresh scan
      --force on consume keeps skills the duplicate gate would leave out.

Agent home: ${cfg.hermes}  (set HERMES_HOME or consumer.config.json to change)`;

// Passwords and approvals are typed by a person at a real terminal; an agent's tool calls have none.
const needTTY = () => { if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('This needs a person at a real terminal (it asks for a password).'); };
async function ask(q, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => process.stdout.write(s.startsWith(q) ? q : /[\r\n]/.test(s) ? '\n' : ''); // typed characters are not echoed
  try { return await rl.question(q); } finally { rl.close(); }
}

// intake -> inspect -> duplicate gate -> adapt -> proposal (and, for an update, what changed since the installed version)
async function consumeFlow(src, name) {
  const m = await intake(src, cfg, { name });
  let r = inspect(m.name, cfg, { as: flags.as, only: list(flags.only), mine: !!flags.mine });
  if (r.kind === 'skill' && !flags.force) { markDuplicates(r, open(cfg, { user: flags.user }), ws(cfg, 'quarantine', m.name)); writeJson(ws(cfg, 'quarantine', m.name, 'report.json'), r); }
  const plan = await adapt(m.name, cfg, { paths: list(flags.paths) }), d = diff(cfg, m.name, r);
  if (d) { plan.notes.unshift(...d.notes); writeJson(ws(cfg, 'staging', m.name, 'plan.json'), plan); propose(r, plan, cfg); }
  return { r, plan };
}

async function main() {
  if (cmd === 'consume') {
    // @skill cmd.consume: Bring in a git repo, folder or file and take it through quarantine, inspection, the duplicate gate, adaptation and a proposal. | uses: intake.fetch, inspect.run, anansi.dedupe, adapt.run, evolution.diff
    if (!pos[0]) throw new Error('consume needs a git URL, folder or file.');
    const { r, plan } = await consumeFlow(pos[0], flags.name);
    console.log(`\n${r.name}: ${r.kind} from ${r.source}${r.sha ? ' @ ' + r.sha.slice(0, 7) : ''}`);
    console.log(`  Licence  ${r.license.spdx}: ${r.license.verdict}. ${C.dim}${r.license.why}${C.off}`);
    console.log(`  Risk     ${r.risk.score}/100  ${paint(r.verdict)}`);
    for (const h of r.risk.findings.slice(0, 5)) console.log(`   - ${h.sev}: ${h.msg} (${h.count}x)${h.where[0] ? ` ${C.dim}${h.where[0].at}${C.off}` : ''}`);
    if (r.skills.length > 1) console.log(`  Skills   ${r.skills.map((s) => s.name + (s.verdict === 'green' ? '' : ` [${s.verdict} ${s.license.verdict === 'block' ? 'licence' : 'risk ' + s.risk}]`)).join(', ')}`);
    for (const o of plan.ops) console.log(`  Stages   ${o.what} -> ${o.to}`);
    for (const n of plan.notes) console.log(`  Note     ${n}`);
    console.log(`\n  Proposal ${ws(cfg, 'proposals', r.name + '.md')}`);
    console.log(r.verdict === 'red' ? `  Blocked. The owner can still run: node consumer.mjs approve ${r.name} --override "<reason>"` : `  Owner approves with: node consumer.mjs approve ${r.name}`);
  } else if (cmd === 'approve') {
    // The approval gate: a person at a real terminal types the name. Agents run without one, so they can propose but not approve.
    // @skill cmd.approve: Owner approval at a real terminal; agents have none, so they can propose but not approve. | uses: install.approve
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Approval needs the owner at a real terminal. Nothing was installed.');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      const res = await approve(pos[0], cfg, { override: typeof flags.override === 'string' ? flags.override : undefined, confirm: (q) => rl.question(q) });
      console.log(`\nInstalled ${pos[0]}:`); for (const i of res.installed) console.log(`  ${i.path}`);
      if (res.replaced.length) console.log(`Previous version moved to trash: ${res.replaced.join(', ')}`);
      if (res.after.length) { console.log('\nYour part now:'); for (const a of res.after) console.log(`  - ${a}`); }
    } finally { rl.close(); }
  } else if (cmd === 'show') {
    for (const f of [ws(cfg, 'quarantine', pos[0], 'report.md'), ws(cfg, 'proposals', `${pos[0]}.md`)]) if (fs.existsSync(f)) console.log(fs.readFileSync(f, 'utf8'));
  } else if (cmd === 'list') {
    // @skill cmd.list: What is installed and what is waiting for approval. | uses: install.registry
    const reg = registry(cfg).consumed, waiting = fs.existsSync(ws(cfg, 'proposals')) ? fs.readdirSync(ws(cfg, 'proposals')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) : [];
    console.log('Installed:'); for (const e of reg.filter((x) => x.status === 'installed')) console.log(`  ${e.name.padEnd(28)} ${e.kind.padEnd(13)} ${e.license.padEnd(12)} risk ${String(e.risk).padStart(3)}  ${e.approvedAt.slice(0, 10)} by ${e.approvedBy}`);
    console.log('Waiting for approval:'); for (const n of waiting) { const r = readJson(ws(cfg, 'quarantine', n, 'report.json')); console.log(`  ${n.padEnd(28)} ${r ? `${r.kind.padEnd(13)} ${paint(r.verdict)} risk ${r.risk.score}` : ''}`); }
  } else if (cmd === 'verify') {
    // @skill cmd.verify: Have installed files changed since approval? | uses: install.verify
    const res = verify(cfg); if (!res.length) console.log('Nothing installed yet.');
    for (const v of res) console.log(`  ${v.ok ? C.green + 'ok' : C.red + 'CHANGED'}${C.off}  ${v.name}${v.drift.map((d) => `\n      ${d}`).join('')}`);
    if (res.some((v) => !v.ok)) process.exitCode = 2;
  } else if (cmd === 'remove') {
    // @skill cmd.remove: Uninstall into the trash. | uses: install.remove
    for (const m of remove(pos[0], cfg)) console.log(`Moved to trash: ${m}`);
  } else if (cmd === 'recall') {
    // @skill cmd.recall: Print only what the model needs to read for a task (compact on purpose: this output is the token saving). With --prev-group, adds an identity block only when the topic changed. | uses: anansi.open, anansi.recall, ram.identity
    const ctx = open(cfg, { user: flags.user }), r = recall(ctx, pos.join(' ')), id = flags['prev-group'] !== undefined ? identity(ctx, pos.join(' '), flags['prev-group'] === true ? '' : flags['prev-group']) : null;
    if (id?.changed) console.log(`${id.block}\n`);
    console.log(`L${r.layer} ${['surface', 'past case', 'group', 'reference'][r.layer]} | group ${r.group} | load: ${r.loadout.toolsets.join(', ')}${r.loadout.role ? ` | ${r.loadout.role}` : ''}\n${r.shortlist}${r.need ? `\nneed: ${r.need.decision}${r.need.node ? ' ' + r.need.node : ''}${r.need.source ? ' ' + r.need.source : ''}` : ''}`);
  } else if (cmd === 'read') {
    // @skill cmd.read: Read a skill for a task: short skills whole, long ones only the header + best 2 sections. | uses: anansi.open, anansi.slice
    const out = slice(open(cfg, { user: flags.user }), pos[0], pos.slice(1).join(' '));
    if (out == null) throw new Error(`No skill called ${pos[0]}.`);
    console.log(out);
  } else if (cmd === 'record') {
    // @skill cmd.record: After a task, record which skills did it and whether it worked. | uses: anansi.open, anansi.record
    if (!list(flags.used)) throw new Error('record needs --used skillA[,skillB]');
    if (flags.to && !canWrite(cfg, flags.to, flags.user)) throw new Error(`${flags.user || 'nobody'} has no rw bridge to ${flags.to}'s memory.`);
    const ctx = open(cfg, { user: flags.to || flags.user }), tokIn = +flags['tok-in'] || 0, tokOut = +flags['tok-out'] || 0;
    record(ctx, { input: pos.join(' '), chain: list(flags.used), ok: !flags.fail, tok: +flags.tokens || tokIn + tokOut });
    addTrace(cfg, { user: flags.user, in: pos.join(' '), group: ctx.byId.get(list(flags.used)[0])?.group, skills: list(flags.used), ok: !flags.fail, tokIn, tokOut, model: flags.model, ms: +flags.ms || undefined, turns: +flags.turns || undefined });
    console.log('recorded');
  } else if (cmd === 'need') {
    // @skill cmd.need: The duplicate gate on its own: do we already have this, or should we extend, consume or create? | uses: anansi.open, anansi.need
    console.log(JSON.stringify(need(open(cfg, { user: flags.user }), pos.join(' '))));
  } else if (cmd === 'sleep') {
    // @skill cmd.sleep: Consolidate memory and rebuild skillmaster.md, the group indexes and harnessDNA. | uses: anansi.open, anansi.sleep, dna.build
    const rep = sleep(open(cfg, { user: flags.user })); build(cfg);
    console.log(`sleep: merged ${rep.merged} cases, ${rep.candidates.length} new candidate skills, ${rep.archived} cases archived, ${rep.split.length} split candidates. See ${ws(cfg, 'anansi', 'skillmaster.md')}`);
  } else if (cmd === 'evolve') {
    // @skill cmd.evolve: check: which installed items have newer upstream commits; update <name>: re-consume one for a fresh scan + diff. | uses: evolution.check, evolution.diff
    if (pos[0] === 'update') {
      const e = registry(cfg).consumed.find((x) => x.name === pos[1] && x.status === 'installed');
      if (!e) throw new Error(`${pos[1]} is not installed.`);
      const { r, plan } = await consumeFlow(e.source, e.name);
      console.log(`${r.name}: ${paint(r.verdict)} risk ${r.risk.score}\n${plan.notes.map((n) => '  ' + n).join('\n')}\n  Proposal ${ws(cfg, 'proposals', r.name + '.md')}`);
    } else for (const x of check(cfg)) console.log(x.error ? `  ${x.name}: ${x.error}` : `  ${x.name}: ${x.behind ? `${C.yellow}newer upstream${C.off} ${x.from?.slice(0, 7)} -> ${x.to.slice(0, 7)} (evolve update ${x.name})` : 'up to date'}`);
  } else if (cmd === 'observe') {
    // @skill cmd.observe: observe.md (money, waste, what works) or, with rate "<request>" --group g, a 0-100 rating and tip before sending. | uses: observe.report, observe.rate
    if (pos[0] === 'rate') { const x = rate(cfg, flags.user, pos.slice(1).join(' '), flags.group || 'general'); console.log(`${x.score}/100${x.tip ? ` | ${x.tip}` : ''} (from ${x.basedOn} past tasks)`); }
    else { const a = report(cfg, flags.user); console.log(`${a.n} tasks, ${a.tokens} tokens${a.cost ? `, $${a.cost}` : ''}, worked ${Math.round(a.ok * 100)}%, waste ${Math.round(a.waste * 100)}%. Tips: ${a.tips.length}. See observe.md`); }
  } else if (cmd === 'triggers') {
    // @skill cmd.triggers: add | tick | event '<json>' | next | done <job-json> | predict --user u | list. Hermes cron runs "tick" and "next" every minute. | uses: triggers.add, triggers.tick, triggers.event, triggers.next, triggers.done, triggers.predict
    const [sub] = pos;
    if (sub === 'add') console.log(trigAdd(cfg, { user: flags.user, task: flags.task, when: flags.when, watch: flags.watch, match: flags.match ? { all: flags.match, source: flags.source, minScore: flags['min-score'] != null ? +flags['min-score'] : undefined } : undefined, loadout: flags.loadout, output: flags.output || 'notify', quiet: flags.quiet, runsPerDay: +flags['runs-per-day'] || 24, then: list(flags.then) || [] }));
    else if (sub === 'tick') console.log(JSON.stringify(tick(cfg)));
    else if (sub === 'event') console.log(JSON.stringify(trigEvent(cfg, JSON.parse(pos[1]))));
    else if (sub === 'next') { const j = trigNext(cfg); console.log(j ? JSON.stringify(j) : ''); }
    else if (sub === 'done') console.log(JSON.stringify(trigDone(cfg, JSON.parse(pos[1]), { ok: !flags.fail, summary: flags.summary || '' })));
    else if (sub === 'predict') for (const p of predict(cfg, flags.user)) console.log(`suggest: --when "${p.when}" --task "${p.task}"  (${p.evidence})`);
    else { trigMd(cfg); console.log(fs.readFileSync(ws(cfg, 'anansi', 'triggers.md'), 'utf8')); }
  } else if (cmd === 'ram') {
    // @skill cmd.ram: rollover <session> (messages JSON on stdin -> new messages JSON on stdout, instant), read <session> p2#s3, show <session>. | uses: ram.rollover, ram.read
    const [sub, session, ref] = pos;
    if (sub === 'rollover') { const r = rollover(cfg, session, JSON.parse(fs.readFileSync(0, 'utf8')), { keep: +flags.keep || 6, user: flags.user }); console.log(JSON.stringify(r.messages)); console.error(`ram: ${r.rolled ? `page ${r.page} frozen in ${r.ms}ms, ~${r.tokensBefore} -> ~${r.tokensAfter} tokens` : 'nothing to page out'}`); }
    else if (sub === 'read') console.log(JSON.stringify(ramRead(cfg, session, ref, { user: flags.user }), null, 1));
    else console.log(fs.readFileSync(flags.user ? ws(cfg, 'anansi', 'users', flags.user, 'ram', session, 'ram.md') : ws(cfg, 'anansi', 'ram', session, 'ram.md'), 'utf8'));
  } else if (cmd === 'survive') {
    // @skill cmd.survive: level --used n --limit m | checkpoint <session> --goal .. --next a,b | auto <session> | heartbeat/end <session> | scan | wip <repo> <session> [--push] | stop | start | template. | uses: survive.level, survive.checkpoint, survive.auto, survive.scan, survive.wip, survive.stop, survive.template
    const [sub, a, b] = pos;
    if (sub === 'level') { const l = level(cfg, { used: +flags.used, limit: +flags.limit, dayUsed: +flags['day-used'], dayLimit: +flags['day-limit'] }); console.log(`${l.level} ${Math.round(l.pct * 100)}%${l.actions.length ? '\n- ' + l.actions.join('\n- ') : ''}`); }
    else if (sub === 'checkpoint') console.log(checkpoint(cfg, a, { goal: flags.goal, done: list(flags.done), doing: flags.doing, next: list(flags.next), files: list(flags.files), resume: list(flags.resume) }, { user: flags.user }));
    else if (sub === 'auto') console.log(autoCheckpoint(cfg, a, { user: flags.user }));
    else if (sub === 'heartbeat') heartbeat(cfg, a, { user: flags.user });
    else if (sub === 'end') end(cfg, a);
    else if (sub === 'scan') console.log(JSON.stringify(scan(cfg)));
    else if (sub === 'wip') console.log(JSON.stringify(wip(cfg, a, b, { push: !!flags.push })));
    else if (sub === 'stop') { setStop(cfg, true, flags.reason || ''); console.log('STOP is on: triggers, resumes and restarts are blocked.'); }
    else if (sub === 'start') { needTTY(); setStop(cfg, false); console.log('STOP cleared.'); }
    else if (sub === 'template') console.log(`Service file for the owner to install: ${template(cfg)}`);
    else console.log(fs.existsSync(ws(cfg, 'anansi', 'survive.md')) ? fs.readFileSync(ws(cfg, 'anansi', 'survive.md'), 'utf8') : 'No survive state yet.');
  } else if (cmd === 'user') {
    // @skill cmd.user: Users: add, passwd, link (one-time chat code), claim (used by the plugin), whois, list. Passwords are typed at a real terminal only. | uses: users.add, users.verify, users.link, users.claim
    const [sub, name, arg] = pos;
    if (sub === 'claim') console.log(claim(cfg, name, arg)); // claim <code> <platform:sender>
    else if (sub === 'whois') console.log(whois(cfg, name) || '');
    else if (sub === 'list') for (const [n, u] of Object.entries(listUsers(cfg))) console.log(`  ${n.padEnd(16)} ${u.role.padEnd(7)} ${u.channels.join(', ') || '(no chats linked)'}`);
    else {
      needTTY();
      if (sub === 'add') {
        const first = !Object.keys(listUsers(cfg)).length, actor = first ? null : { name: await ask('Owner username (to approve): '), password: await ask('Owner password: ', true) };
        const pw = await ask(`Password for ${name} (10+ characters): `, true); if (pw !== await ask('Again: ', true)) throw new Error('The passwords did not match.');
        console.log(`Added ${name} as ${addUser(cfg, name, pw, { display: flags.display, owner: !!flags.owner, actor }).role}. Profile: ${ws(cfg, 'anansi', 'users', name, 'userid.md')}`);
      } else if (sub === 'passwd') { const old = await ask('Current password: ', true), pw = await ask('New password: ', true); if (pw !== await ask('Again: ', true)) throw new Error('The passwords did not match.'); setPassword(cfg, name, old, pw); console.log('Password changed.'); }
      else if (sub === 'link') console.log(`Send this to the bot within 10 minutes:  /link ${linkCode(cfg, name, await ask(`Password for ${name}: `, true))}`);
      else console.log(HELP);
    }
  } else if (cmd === 'bridge') {
    // @skill cmd.bridge: Share memory between users: grant <from> <to> r|rw [--groups a,b], revoke <from> <to>, list. The sharer types their password. | uses: users.bridge
    const [sub, from, to, perm] = pos;
    if (sub === 'list') console.log(fs.readFileSync(ws(cfg, 'anansi', 'userbridge.md'), 'utf8'));
    else { needTTY(); const pw = await ask(`Password for ${from}: `, true); if (sub === 'grant') grant(cfg, from, pw, to, perm, list(flags.groups) || ['*']); else if (sub === 'revoke') revoke(cfg, from, pw, to); console.log(`Done. See ${ws(cfg, 'anansi', 'userbridge.md')}`); }
  } else if (cmd === 'dna') {
    // @skill cmd.dna: Rebuild harnessDNA.md and check every link. | uses: dna.build
    const { nodes, problems } = build(cfg);
    console.log(`harnessDNA.md: ${nodes.length} nodes (${nodes.filter((n) => n.kind === 'skill').length} tagged in code). ${problems.length ? `${C.red}${problems.length} problems:${C.off}\n  ` + problems.join('\n  ') : `${C.green}All links resolve.${C.off}`}`);
    if (problems.length) process.exitCode = 2;
  } else console.log(HELP);
}
main().catch((e) => { console.error(`${C.red}${e.message}${C.off}`); process.exitCode = 1; });
