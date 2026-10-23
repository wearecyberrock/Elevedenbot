// Observability, triggers, RAM (+ identity) and survive. Offline: node --test test/parts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'consumer-parts-'));
process.env.HERMES_HOME = path.join(home, 'hermes');
const { loadConfig } = await import('../lib/util.mjs');
const O = await import('../lib/observe.mjs'), Tr = await import('../lib/triggers.mjs'), R = await import('../lib/ram.mjs'), S = await import('../lib/survive.mjs'), A = await import('../lib/anansi.mjs');
const cfg = { ...loadConfig(home), prices: { 'model-x': [3, 15] } };
const at = (d, h, m) => new Date(2026, 9, d, h, m).toISOString(); // October 2026; the 19th is a Monday

test('observe: features, money, rephrase = silent failure, what works, rating, report', () => {
  assert.deepEqual([O.features('cut interview.mp4 to 30 seconds').names_file, O.features('cut interview.mp4 to 30 seconds').has_number, O.features('fix it').short], [true, true, true]);
  assert.equal(O.price(cfg, 'model-x', 1000, 1000), 0.018);
  const a = O.addTrace(cfg, { user: 'u1', in: 'summarise my unread email', group: 'email', ok: true, tokIn: 900, tokOut: 100, at: at(19, 8, 0) });
  const b = O.addTrace(cfg, { user: 'u1', in: 'summarise all my unread email please', group: 'email', ok: true, tokIn: 900, tokOut: 100, at: at(19, 8, 4) });
  assert.equal(b.rephraseOf, a.id);
  for (let i = 0; i < 8; i++) O.addTrace(cfg, { user: 'u2', in: `cut clip${i}.mp4 to ${20 + i} seconds for the client`, group: 'media', ok: true, tokIn: 900, tokOut: 100, model: 'model-x', at: at(20, 9, i * 20) });
  for (let i = 0; i < 8; i++) O.addTrace(cfg, { user: 'u2', in: ['trim it', 'make that shorter', 'cut the boring bit', 'edit my video', 'fix the ending', 'remove pauses', 'tighten this', 'speed it up'][i], group: 'media', ok: i % 2 === 0, tokIn: 1800, tokOut: 200, model: 'model-x', at: at(21, 9, i * 20) });
  const an = O.analyse(O.traces(cfg, 'u2')), tip = an.tips.find((t) => t.f === 'names_file');
  assert.ok(tip && tip.kind === 'do' && /100% vs 50%/.test(tip.text) && /50% fewer tokens/.test(tip.text), JSON.stringify(an.tips));
  assert.ok(an.waste > 0.2 && an.cost > 0);
  const good = O.rate(cfg, 'u2', 'cut clip9.mp4 to 30 seconds', 'media'), bad = O.rate(cfg, 'u2', 'trim it', 'media');
  assert.ok(good.score > bad.score && /names the exact file/.test(bad.tip), JSON.stringify({ good, bad }));
  O.report(cfg, 'u2'); assert.match(fs.readFileSync(path.join(home, 'anansi', 'users', 'u2', 'observe.md'), 'utf8'), /What works[\s\S]*names the exact file/);
});

test('triggers: schedules, budget, quiet-hour digest, cheap event gate, debounce, chains, predicted habits', () => {
  const mon = new Date(2026, 9, 19, 8, 5), sat = new Date(2026, 9, 24, 8, 5);
  assert.equal(Tr.due('weekdays 08:00', mon), true); assert.equal(Tr.due('weekdays 08:00', mon, new Date(2026, 9, 19, 8, 1).toISOString()), false);
  assert.equal(Tr.due('weekdays 08:00', sat), false); assert.equal(Tr.due('every 15m', mon, new Date(mon - 16 * 60e3).toISOString()), true);
  Tr.add(cfg, { id: 'inbox', user: 'u1', task: 'Summarise the inbox', when: 'daily 08:00', runsPerDay: 1 });
  assert.equal(Tr.tick(cfg, mon).length, 1); assert.equal(Tr.tick(cfg, new Date(2026, 9, 19, 9, 0)).length, 0); // done today
  assert.equal(Tr.next(cfg, mon).trigger, 'inbox');
  Tr.add(cfg, { id: 'alerts', user: 'u1', task: 'Triage this alert', match: { source: 'vigil', all: 'login', minScore: 70 }, quiet: '22:00-07:00', then: ['notify'] });
  Tr.add(cfg, { id: 'notify', user: 'u1', task: 'Ask the owner to approve the response', match: { source: 'never' }, output: 'approve' });
  const night = new Date(2026, 9, 19, 23, 0);
  assert.equal(Tr.event(cfg, { source: 'gmail', text: 'login alert', score: 90 }, night).length, 0);
  assert.equal(Tr.event(cfg, { source: 'vigil', text: 'odd login from new country', score: 40 }, night).length, 0);
  const [j] = Tr.event(cfg, { source: 'vigil', text: 'odd login from new country', score: 85 }, night);
  assert.ok(j.deferred); assert.equal(Tr.event(cfg, { source: 'vigil', text: 'odd login again', score: 90 }, new Date(night.getTime() + 60e3)).length, 0); // debounced
  assert.equal(Tr.next(cfg, new Date(2026, 9, 19, 23, 30)), null); // still quiet
  const digest = Tr.next(cfg, new Date(2026, 9, 20, 7, 30));
  assert.ok(digest.digest && /Triage this alert/.test(digest.task));
  assert.equal(Tr.done(cfg, j, { summary: 'real attack, block the IP' })[0].trigger, 'notify');
  for (const d of [19, 20, 21]) O.addTrace(cfg, { user: 'u3', in: 'summarise my unread email', group: 'email', ok: true, at: at(d, 8, 10 + d - 19) });
  const [p] = Tr.predict(cfg, 'u3'); assert.equal(p.when, 'weekdays 08:01'); assert.match(p.evidence, /3 times on 3 days/);
});

test('ram: instant lossless page switch, readable old steps, tree of pages; identity switches only on topic change', () => {
  const sys = { role: 'system', content: 'You are Eden.' }, msgs = [sys];
  for (let i = 1; i <= 8; i++) msgs.push({ role: 'user', content: `step ${i}: edit scene${i}.js and TODO check ${i}` }, { role: 'assistant', content: '', tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'terminal', arguments: '{}' } }] }, { role: 'tool', tool_call_id: `c${i}`, content: i === 3 ? 'Error: test failed' : 'ok '.repeat(200) }, { role: 'assistant', content: `done ${i}` });
  const r = R.rollover(cfg, 'sess1', msgs, { keep: 6 });
  assert.ok(r.rolled && r.ms < 200 && r.tokensAfter < r.tokensBefore / 2, JSON.stringify({ ms: r.ms, a: r.tokensAfter, b: r.tokensBefore }));
  assert.equal(r.messages[0].role, 'system'); assert.equal(r.messages[1].role, 'user'); assert.match(r.messages[1].content, /\[ANANSI RAM, page 2\] Goal: step 1/);
  assert.match(r.messages[1].content, /s3: step 3: edit scene3\.js .*-> terminal \[error\]/);
  for (let i = 2; i < r.messages.length; i++) if (r.messages[i].role === 'tool') assert.ok(r.messages[i - 1].tool_calls, 'tool result kept with its call');
  assert.equal(R.read(cfg, 'sess1', 'p1#s2')[0].content, 'step 2: edit scene2.js and TODO check 2'); // word for word
  const r2 = R.rollover(cfg, 'sess1', [...r.messages, ...msgs.slice(1, 13)], { keep: 4 });
  assert.equal(r2.page, 2); assert.match(r2.messages[1].content, /- p1:[\s\S]*- p2:/);
  const skills = path.join(home, 'skills');
  for (const [g, n, d] of [['media', 'video-cutter', 'Cut silent gaps from a talking head video'], ['email', 'inbox-triage', 'Sort the email inbox and flag replies']]) { fs.mkdirSync(path.join(skills, g, n), { recursive: true }); fs.writeFileSync(path.join(skills, g, n, 'SKILL.md'), `---\nname: ${n}\ndescription: ${d}\n---\n`); }
  const ctx = A.open(cfg, { skillsDirs: [skills] }), i1 = R.identity(ctx, 'cut the silent gaps in my video', '');
  assert.ok(i1.changed && i1.group === 'media' && /Role:/.test(i1.block));
  assert.equal(R.identity(ctx, 'now cut the silent gaps in the second video', 'media').block, ''); // same topic: 0 tokens
  assert.ok(R.identity(ctx, 'sort my email inbox', 'media').changed);
});

test('survive: levels, handoffs, resume after a crash, STOP wins, work saved without touching files', () => {
  assert.deepEqual(['green', 'amber', 'red', 'stop'], [0.5, 0.75, 0.9, 0.96].map((u) => S.level(cfg, { used: u * 1000, limit: 1000 }).level));
  assert.equal(S.level(cfg, { dayUsed: 90, dayLimit: 100 }).level, 'red'); // the daily budget counts too
  const f = S.checkpoint(cfg, 's9', { goal: 'Ship the parser', done: ['tests written'], doing: 'fix edge case', next: ['docs'] }, { user: 'u1' });
  assert.match(fs.readFileSync(f, 'utf8'), /## Doing \(finish this first\)\nfix edge case/);
  assert.match(fs.readFileSync(S.auto(cfg, 'sess1'), 'utf8'), /Goal\nstep 1/); // built from RAM by code
  S.heartbeat(cfg, 's9', { user: 'u1' });
  assert.equal(S.scan(cfg, { now: Date.now() + 60e3 }).length, 0); // still alive
  S.setStop(cfg, true, 'test'); assert.equal(S.scan(cfg, { now: Date.now() + 30 * 60e3 }).length, 0); assert.equal(S.level(cfg, {}).level, 'stop');
  assert.equal(Tr.tick(cfg, new Date(2026, 9, 26, 8, 5)).length, 0); // triggers blocked too
  S.setStop(cfg, false);
  const [job] = S.scan(cfg, { now: Date.now() + 30 * 60e3 });
  assert.match(job.task, /Resume the interrupted session s9[\s\S]*Goal: Ship the parser/);
  const repo = path.join(home, 'repo'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
  fs.mkdirSync(repo); git('init', '-q'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n'); git('add', 'a.txt'); git('commit', '-qm', 'base');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'one\ntwo (unfinished)\n');
  const w = S.wip(cfg, repo, 's9');
  assert.ok(w.saved); assert.equal(git('show', `${w.ref}:a.txt`), 'one\ntwo (unfinished)');
  assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'one\ntwo (unfinished)\n'); assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), branch); assert.equal(git('stash', 'list'), '');
  const unit = fs.readFileSync(S.template(cfg), 'utf8');
  assert.match(unit, /^Restart=on-failure$/m); assert.match(unit, /^ExecStartPre=.*test ! -f .*STOP/m);
});
