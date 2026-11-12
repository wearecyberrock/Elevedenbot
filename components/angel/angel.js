#!/usr/bin/env node
'use strict';
/**
 * Angel command line. Every agent uses this to read and update the shared task board.
 *   node angel/angel.js check <you>                          what's mine, what's open, what to do next
 *   node angel/angel.js plan <you> [file.json]               manager: create + assign many tasks at once (JSON on stdin if no file)
 *   node angel/angel.js add <you> "title" [--detail ""] [--priority high] [--role Builder] [--for agent] [--after T-001,T-002] [--files a.js,b/c.js]
 *   node angel/angel.js remember <you> "a fact every agent should keep"   |   memory
 *   node angel/angel.js claim|note|review|done|block|release <you> <task> ["text"]
 *   node angel/angel.js handoff <you> <task> <to-agent> "note"
 *   node angel/angel.js approve|reject <you> <task> ["text"]  reviewer checks someone else's work
 *   node angel/angel.js agent <id> [--name X] [--role Y] [--device Z]
 *   node angel/angel.js status [--json]    |    export    |    dashboard
 */
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

if (process.argv[2] === "sync") { require("./cloudsync").sync().then((r) => console.log("Cloud sync: " + (r.error || r.applied + " update(s) applied from GitHub"))); return; }
const argv = process.argv.slice(2);
const flags = {}, pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { const k = argv[i].slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'; flags[k] = v; }
  else pos.push(argv[i]);
}
const [cmd, who, a2, a3, a4] = pos;
const CLI = 'node angel/angel.js';
const line = (t) => '  ' + t.id + ' [' + (t.status === 'open' && t.handoffTo ? 'for ' + t.handoffTo : t.status) + (t.kind === 'goal' ? ', GOAL FROM USER' : '') + (t.priority === 'high' ? ', HIGH' : '') + '] ' + t.title + (t.roleNeeded ? ' (needs: ' + t.roleNeeded + ')' : '') + (t.files && t.files.length ? '  files: ' + t.files.join(', ') : '');
const need = (v, what) => { if (!v) throw new Error('Missing ' + what + '. Run: ' + CLI + ' help'); return v; };

function printCheck(r, me) {
  const out = [];
  out.push('ANGEL · ' + r.agent.name + ' (' + me + ') · role: ' + r.agent.role, '');
  out.push('Your tasks (' + r.mine.length + '):'); if (!r.mine.length) out.push('  none');
  for (const t of r.mine) { out.push(line(t)); const last = (t.history || []).filter((h) => h.action !== 'created').at(-1); if (last) out.push('      last: ' + last.by + ' ' + last.action + (last.text ? ' - ' + last.text : '')); }
  out.push('', 'Open tasks you can claim (' + r.open.length + '):'); if (!r.open.length) out.push('  none');
  for (const t of r.open.slice(0, 10)) { out.push(line(t)); if (t.detail) out.push('      ' + t.detail.split('\n')[0].slice(0, 160)); }
  if (r.toReview.length) { out.push('', 'Waiting for review (check the work, then approve or reject):'); for (const t of r.toReview) out.push(line(t) + ' - by ' + t.owner); }
  if (r.waiting.length) { out.push('', 'Waiting on other tasks (' + r.waiting.length + '): ' + r.waiting.map((t) => t.id).join(', ')); }
  if (r.memory.length) { out.push('', 'Shared memory (latest, from every agent):'); for (const m of r.memory) out.push('  - ' + m.text + '  [' + m.by + ']'); }
  out.push('', 'Other agents:'); for (const o of r.others) out.push('  ' + o.name + ' - ' + o.role + (o.task ? ' (on ' + o.task + ')' : ' (free)'));
  out.push('', 'Next:');
  if (r.mine.some((t) => t.status === 'claimed')) out.push('  Keep working your claimed task. When done: ' + CLI + ' review ' + me + ' <task> "what you did"');
  else if (r.open[0] && r.open[0].kind === 'goal') out.push('  The user sent a goal. Claim it (' + CLI + ' claim ' + me + ' ' + r.open[0].id + '), write a better plan, then run: ' + CLI + ' plan ' + me + ' plan.json');
  else if (r.open[0]) out.push('  ' + CLI + ' claim ' + me + ' ' + r.open[0].id);
  else out.push('  Nothing to claim. Tell the user, or ask the manager agent for work.');
  return out.join('\n');
}

function run() {
  switch (cmd) {
    case 'check': { const me = need(who, 'your agent id'); console.log(flags.json ? JSON.stringify(lib.apply('check', {}, me), null, 2) : printCheck(lib.apply('check', {}, me), me)); return; }
    case 'plan': {
      const me = need(who, 'your agent id');
      const raw = a2 ? fs.readFileSync(a2, 'utf8') : fs.readFileSync(0, 'utf8');
      let parsed; try { parsed = JSON.parse(raw); } catch { throw new Error('The plan must be JSON: a list like [{"title":"...","for":"codex","role":"Builder","after":[0]}]'); }
      const made = lib.apply('plan', { tasks: Array.isArray(parsed) ? parsed : parsed.tasks }, me);
      console.log('Plan created: ' + made.length + ' tasks'); for (const t of made) console.log(line(t) + (t.dependsOn.length ? '  after ' + t.dependsOn.join(', ') : ''));
      console.log('\nWorkers pick these up by running: ' + CLI + ' check <their-id>'); return;
    }
    case 'add': { const me = need(who, 'your agent id'); const t = lib.apply('add', { title: need(a2, 'a title'), detail: flags.detail, priority: flags.priority, role: flags.role, for: flags.for, files: flags.files, dependsOn: flags.after ? flags.after.split(',') : [] }, me); console.log('Added ' + t.id + ': ' + t.title); return; }
    case 'claim': case 'note': case 'review': case 'done': case 'block': case 'release': case 'approve': case 'reject': {
      const me = need(who, 'your agent id'); const t = lib.apply(cmd, { task: need(a2, 'a task id like T-001'), text: a3 }, me);
      console.log(t.id + ' is now ' + t.status + (t.owner ? ' (' + t.owner + ')' : '') + '.'); for (const w of t.warnings || []) console.log('WARNING: ' + w); return;
    }
    case 'handoff': { const me = need(who, 'your agent id'); const t = lib.apply('handoff', { task: need(a2, 'a task id'), to: need(a3, 'the agent to hand it to'), text: a4 }, me); console.log(t.id + ' handed to ' + t.handoffTo + '. They will see it when they run check.'); return; }
    case 'remember': { const me = need(who, 'your agent id'); lib.apply('remember', { text: need(a2, 'what to remember') }, me); console.log('Saved to shared memory. Every agent sees it on their next check.'); return; }
    case 'memory': { const b = lib.view(); if (!b.memory.length) console.log('Shared memory is empty.'); for (const m of b.memory) console.log('- ' + m.text + '  [' + m.by + ', ' + new Date(m.at).toLocaleString() + ']'); return; }
    case 'agent': { const id = need(who, 'an agent id'); console.log(JSON.stringify(lib.apply('setAgent', { id, name: flags.name, role: flags.role, device: flags.device }, id), null, 2)); return; }
    case 'status': {
      const b = lib.view();
      if (flags.json) { console.log(JSON.stringify(b, null, 2)); return; }
      console.log('AGENTS'); for (const a of Object.values(b.agents)) console.log('  ' + a.name.padEnd(14) + a.role.padEnd(24) + (a.task || '-').padEnd(8) + a.presence);
      console.log('\nTASKS'); if (!b.tasks.length) console.log('  none'); for (const t of b.tasks) console.log(line(t) + (t.owner ? '  - ' + t.owner : '')); return;
    }
    case 'propose': {
      const me = need(who, 'your agent id');
      const hp = require(require('path').join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'modules', 'platform', 'hermesProposals'));
      const p = hp.propose({
        by: me,
        title: need(a2, 'a proposal title'),
        files: need(flags.files, '--files path1,path2'),
        plan: need(flags.plan || flags.detail || a3, '--plan "what you plan to change and why"'),
        tests: flags.tests || 'npm test',
        gitPush: flags.git === 'true' || flags.push === 'true',
      });
      console.log('Created proposal ' + p.id + (p.taskId ? ' (Angel task ' + p.taskId + ')' : '') + ': ' + p.title + ' — status: ' + p.status + (p.gitPushed ? ' (pushed to Git)' : ''));
      console.log('Wait for the owner to say Yes (approve) in Agent Evolution or Angel Proposals before changing server code.');
      return;
    }
    case 'proposals': {
      const hp = require(require('path').join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'modules', 'platform', 'hermesProposals'));
      const list = hp.list();
      if (!list.length) { console.log('No code change proposals.'); return; }
      for (const p of list) console.log('  ' + p.id + ' [' + p.status + (p.taskId ? ', ' + p.taskId : '') + '] ' + p.title + '  files: ' + p.files.join(', ') + '  - ' + p.by);
      return;
    }
    case 'coaudit': {
      const coAudit = require(require('path').join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'modules', 'platform', 'hermesCoAudit'));
      coAudit.runCrossAudit({ skipFetch: flags['no-fetch'] === 'true' }).then((rep) => {
        if (!rep.ok) process.exitCode = 1;
        if (flags.json) { console.log(JSON.stringify(rep, null, 2)); return; }
        console.log(`HERMES CROSS-AUDIT · Phase: ${rep.phase} (Round ${rep.round}) · Score: ${rep.overallScore}/100 (${rep.overallVerdict})`);
        console.log(`  Antigravity [${rep.antigravityAudit.shortHash}]: ${rep.antigravityAudit.verdict} (${rep.antigravityAudit.score}/100) — ${rep.antigravityAudit.subject}`);
        console.log(`  Codex       [${rep.codexAudit.shortHash}]: ${rep.codexAudit.verdict} (${rep.codexAudit.score}/100) — ${rep.codexAudit.subject} (new push: ${rep.codexNewPushDetected ? 'YES' : 'NO'})`);
        console.log(`  Ledger      : docs/HARDENING_CROSS_AUDIT.md`);
      }).catch((e) => { console.error('Angel coaudit: ' + e.message); process.exitCode = 1; });
      return;
    }
    case 'export': { const f = path.join(path.dirname(lib.boardFile()), 'TASKS.md'); /* next to the board in use (tests use a temp board) */ fs.writeFileSync(f, lib.exportMarkdown()); console.log('Wrote ' + f); return; }
    case 'dashboard': { require('./server').start(); return; }
    default: console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 14).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
  }
}
try { run(); } catch (e) { console.error('Angel: ' + e.message); process.exitCode = 1; }
