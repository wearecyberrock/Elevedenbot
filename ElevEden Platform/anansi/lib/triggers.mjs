// Triggers: start the agent without being asked. Schedules, events (email, Vigil, webhooks) and watchers become jobs in a
// queue that Hermes picks up. Code decides whether an event deserves the model at all (the cheap gate), and every trigger
// has a daily budget, quiet hours (non-urgent work waits for a digest), debounce, and can chain into other triggers.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ws, readJson, writeJson, today } from './util.mjs';
import { words } from './anansi.mjs';
import { traces } from './observe.mjs';

const F = (cfg, n) => ws(cfg, 'anansi', n);
const load = (cfg) => readJson(F(cfg, 'triggers.json'), []), state = (cfg) => readJson(F(cfg, 'triggers-state.json'), { last: {}, fired: {}, taken: [] });
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const hm = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; }, minutes = (d) => d.getHours() * 60 + d.getMinutes();
const inQuiet = (q, d) => { if (!q) return false; const [a, b] = q.split('-').map(hm), m = minutes(d); return a < b ? m >= a && m < b : m >= a || m < b; };

// @skill triggers.due: Is a schedule due? "daily 08:00", "weekdays 08:00", "mon,wed 17:30", "every 15m" or "every 2h".
export function due(when, now, last) {
  const ev = when.match(/^every (\d+)(m|h)$/);
  if (ev) return !last || now - Date.parse(last) >= ev[1] * (ev[2] === 'h' ? 3600e3 : 60e3);
  const [days, at] = when.split(' '), d = DAYS[now.getDay()];
  const dayOk = days === 'daily' || (days === 'weekdays' && !['sat', 'sun'].includes(d)) || days.split(',').includes(d);
  const slot = new Date(now); slot.setHours(...at.split(':').map(Number), 0, 0);
  return dayOk && now >= slot && (!last || Date.parse(last) < slot.getTime());
}

// @skill triggers.add: Define a trigger: who it acts for, when (schedule) or what (event match / watched file), the task, its loadout, budget, quiet hours, output rule and chains.
export function add(cfg, t) {
  if (!t.user || !t.task || !(t.when || t.match || t.watch)) throw new Error('A trigger needs user, task and one of when / match / watch.');
  const all = load(cfg), id = t.id || 'tr-' + crypto.randomBytes(3).toString('hex');
  all.push({ id, output: 'notify', runsPerDay: 24, debounceMin: 10, then: [], ...t }); writeJson(F(cfg, 'triggers.json'), all); writeMd(cfg);
  return id;
}

function enqueue(cfg, st, t, now, extra = '') {
  const day = today(), k = `${t.id}:${day}`;
  if ((st.fired[k] || 0) >= t.runsPerDay) return null; // daily budget used up
  st.fired[k] = (st.fired[k] || 0) + 1; st.last[t.id] = now.toISOString();
  const job = { id: 'job-' + crypto.randomBytes(4).toString('hex'), trigger: t.id, user: t.user, task: t.task + (extra ? `\n\nEvent: ${extra.slice(0, 600)}` : ''), loadout: t.loadout || null,
    output: t.output, deferred: t.output !== 'urgent' && inQuiet(t.quiet, now), at: now.toISOString() };
  fs.appendFileSync(F(cfg, 'queue.jsonl'), JSON.stringify(job) + '\n');
  return job;
}

// @skill triggers.tick: Run every minute (Hermes cron or system cron): fire due schedules and changed watched files into the queue. | uses: triggers.due
export function tick(cfg, now = new Date()) {
  if (fs.existsSync(F(cfg, 'STOP'))) return [];
  const st = state(cfg), jobs = [];
  for (const t of load(cfg).filter((x) => !x.off)) {
    let fire = false, extra = '';
    if (t.when) fire = due(t.when, now, st.last[t.id]);
    else if (t.watch && fs.existsSync(t.watch)) { const m = fs.statSync(t.watch).mtimeMs; fire = st.last[`${t.id}:mtime`] !== undefined && m !== st.last[`${t.id}:mtime`]; st.last[`${t.id}:mtime`] = m; extra = `${t.watch} changed`; }
    if (fire) { const j = enqueue(cfg, st, t, now, extra); if (j) jobs.push(j); }
  }
  writeJson(F(cfg, 'triggers-state.json'), st); return jobs;
}

// @skill triggers.event: An outside event ({source, text, score}) fires matching triggers. The match is plain code (all words present, optional source and minimum score), so most events cost no model call. Debounced. | uses: triggers.add
export function event(cfg, evt, now = new Date()) {
  if (fs.existsSync(F(cfg, 'STOP'))) return [];
  const st = state(cfg), w = new Set(words(evt.text)), jobs = [];
  for (const t of load(cfg).filter((x) => x.match && !x.off)) {
    const m = t.match;
    if (m.source && m.source !== evt.source) continue;
    if (m.all && !words(m.all).every((x) => w.has(x))) continue;
    if (m.minScore != null && !(evt.score >= m.minScore)) continue;
    if (st.last[t.id] && now - Date.parse(st.last[t.id]) < t.debounceMin * 60e3) continue; // same storm, one run
    const j = enqueue(cfg, st, t, now, `${evt.source || 'event'}: ${evt.text}`); if (j) jobs.push(j);
  }
  writeJson(F(cfg, 'triggers-state.json'), st); return jobs;
}

// @skill triggers.next: The next job for the agent (urgent and normal first; quiet-hour jobs wait, then come as one digest per user). | uses: triggers.tick
export function next(cfg, now = new Date()) {
  const st = state(cfg), q = fs.existsSync(F(cfg, 'queue.jsonl')) ? fs.readFileSync(F(cfg, 'queue.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const open = q.filter((j) => !st.taken.includes(j.id)), trig = (j) => load(cfg).find((t) => t.id === j.trigger);
  let job = open.find((j) => !j.deferred);
  if (!job) { // quiet hours over: everything deferred for one user becomes a single digest job
    const wait = open.filter((j) => j.deferred && !inQuiet(trig(j)?.quiet, now));
    if (wait.length) { const u = wait[0].user, mine = wait.filter((j) => j.user === u); job = { id: mine.map((j) => j.id).join('+'), user: u, task: `Digest of ${mine.length} things that came in during quiet hours:\n` + mine.map((j) => `- ${j.task.split('\n')[0]}`).join('\n'), output: 'notify', digest: true }; st.taken.push(...mine.map((j) => j.id)); }
  } else st.taken.push(job.id);
  st.taken = st.taken.slice(-2000); writeJson(F(cfg, 'triggers-state.json'), st);
  return job || null;
}

// @skill triggers.done: A job finished. Its trigger's chained triggers fire with the result as their event (e.g. Vigil alert -> triage -> approval request). | uses: triggers.event
export function done(cfg, job, { ok = true, summary = '' } = {}) {
  const t = load(cfg).find((x) => x.id === job.trigger), st = state(cfg), now = new Date(), out = [];
  for (const id of (ok && t?.then) || []) { const c = load(cfg).find((x) => x.id === id); if (c) { const j = enqueue(cfg, st, c, now, `${t.id} finished: ${summary}`); if (j) out.push(j); } }
  writeJson(F(cfg, 'triggers-state.json'), st); return out;
}

// @skill triggers.predict: Notice habits in the traces (the same kind of request at about the same time on 3+ days) and suggest a trigger for it, run 10 minutes early so the answer is ready. Suggestions only: the user decides. | uses: observe.trace
export function predict(cfg, user) {
  const ts = traces(cfg, user), byKey = new Map();
  for (const t of ts) { const k = [...new Set(words(t.in))].sort().slice(0, 4).join(' '), d = new Date(t.at); (byKey.get(k) || byKey.set(k, []).get(k)).push({ t, day: t.at.slice(0, 10), m: minutes(d), wd: d.getDay() }); }
  const out = [];
  for (const [k, xs] of byKey) {
    const days = new Set(xs.map((x) => x.day)); if (days.size < 3) continue;
    const m = Math.round(xs.map((x) => x.m).sort((a, b) => a - b)[Math.floor(xs.length / 2)]);
    if (xs.filter((x) => Math.abs(x.m - m) <= 45).length < 3) continue;
    const at = Math.max(0, m - 10), when = `${xs.every((x) => x.wd > 0 && x.wd < 6) ? 'weekdays' : 'daily'} ${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
    out.push({ user, when, task: xs[xs.length - 1].t.in, evidence: `${xs.length} times on ${days.size} days around ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, key: k });
  }
  return out;
}

export function writeMd(cfg) {
  const st = state(cfg), ts = load(cfg);
  fs.mkdirSync(F(cfg, ''), { recursive: true });
  fs.writeFileSync(F(cfg, 'triggers.md'), `# triggers (generated; add with \`consumer.mjs triggers add\`)\n\n${fs.existsSync(F(cfg, 'STOP')) ? '**STOPPED**: nothing fires until the owner runs `consumer.mjs survive start`.\n\n' : ''}| Id | User | When / on | Task | Output | Budget today | Last |\n|---|---|---|---|---|---|---|\n${ts.map((t) => `| ${t.id}${t.off ? ' (off)' : ''} | ${t.user} | ${t.when || (t.match ? `event${t.match.source ? ' ' + t.match.source : ''}: ${t.match.all || ''}${t.match.minScore != null ? ` score>=${t.match.minScore}` : ''}` : `file ${t.watch}`)}${t.quiet ? ` (quiet ${t.quiet})` : ''} | ${t.task.slice(0, 60)} | ${t.output}${t.then.length ? ` then ${t.then.join(', ')}` : ''} | ${st.fired[`${t.id}:${today()}`] || 0}/${t.runsPerDay} | ${st.last[t.id]?.slice(0, 16) || '-'} |`).join('\n') || '| (none yet) | | | | | | |'}\n`);
}
