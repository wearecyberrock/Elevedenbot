// Survive: never stop in the middle of something important. Watches how full the context (and the day's token budget) is
// and steps green -> amber (save a handoff) -> red (finish the current step, save work in progress) -> stop (stop at a safe
// point and ask the owner). After a crash or a closed terminal, a supervisor the owner installed restarts the agent and it
// resumes from the handoff. The owner's STOP always wins: nothing here resists a deliberate shutdown.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ws, readJson, writeJson } from './util.mjs';

const F = (cfg, ...n) => ws(cfg, 'anansi', ...n), stF = (cfg) => F(cfg, 'survive', 'state.json');
const st = (cfg) => readJson(stF(cfg), { sessions: {} }), save = (cfg, s) => { writeJson(stF(cfg), s); writeMd(cfg); };
export const stopped = (cfg) => fs.existsSync(F(cfg, 'STOP'));

// @skill survive.level: How close to the end are we? The fuller of context and daily budget decides: green, amber (>=70%: save a handoff), red (>=85%: finish this step, save work in progress), stop (>=95%: stop at a safe point and ask the owner).
export function level(cfg, { used = 0, limit = 0, dayUsed = 0, dayLimit = 0 } = {}) {
  const p = cfg.survive || {}, pct = Math.max(limit ? used / limit : 0, dayLimit ? dayUsed / dayLimit : 0);
  const [a, r, s] = [p.checkpointAt ?? 0.7, p.wrapAt ?? 0.85, p.stopAt ?? 0.95];
  const lv = stopped(cfg) ? 'stop' : pct >= s ? 'stop' : pct >= r ? 'red' : pct >= a ? 'amber' : 'green';
  const actions = { green: [], amber: ['Write a handoff now (survive checkpoint): goal, done, doing, next.', 'Prefer cheaper moves: read skills sliced, shorter answers.'],
    red: ['Finish the current step only; start nothing new.', 'Save work in progress (survive wip) and update the handoff.'],
    stop: [stopped(cfg) ? 'The owner pressed STOP: stop now.' : 'Stop at the next safe point and ask the owner whether to continue.'] }[lv];
  return { level: lv, pct: +pct.toFixed(3), actions };
}

// @skill survive.checkpoint: The handoff: goal, done, doing, next, files and how to resume, so the next session (or a restart) carries on instead of starting over.
export function checkpoint(cfg, session, h, { user } = {}) {
  const f = F(cfg, 'survive', `${session}.md`); fs.mkdirSync(path.dirname(f), { recursive: true });
  const L = (xs) => (xs?.length ? xs.map((x) => `- ${x}`).join('\n') : '- (nothing)');
  fs.writeFileSync(f, `# Handoff: ${session}${user ? ` (${user})` : ''}\n\nSaved ${new Date().toISOString()}\n\n## Goal\n${h.goal || '(unknown)'}\n\n## Done\n${L(h.done)}\n\n## Doing (finish this first)\n${h.doing || '(nothing in flight)'}\n\n## Next\n${L(h.next)}\n\n## Files\n${L(h.files)}\n\n## Resume\n${L(h.resume)}\n`);
  const s = st(cfg); s.sessions[session] = { ...(s.sessions[session] || {}), user, checkpoint: f, at: new Date().toISOString(), goal: h.goal }; save(cfg, s);
  return f;
}

// @skill survive.auto: A handoff built by code from the session's RAM (goal, last steps, loose ends, files): no model call, so it works even with zero tokens left. | uses: survive.checkpoint, ram.rollover
export function auto(cfg, session, { user } = {}) {
  const m = readJson(user ? F(cfg, 'users', user, 'ram', session, 'meta.json') : F(cfg, 'ram', session, 'meta.json'), { pages: [] }), steps = m.pages.flatMap((p) => p.steps);
  const files = [...new Set(steps.flatMap((s) => s.match(/files: (.*)$/)?.[1].split(', ') || []))];
  return checkpoint(cfg, session, { goal: m.goal, done: steps.filter((s) => s.includes('[ok]')).slice(-6), doing: steps.at(-1), next: m.pages.flatMap((p) => p.loose).slice(-5), files, resume: [`consumer.mjs ram read ${session} p${m.pages.length}`] }, { user });
}

export function heartbeat(cfg, session, { user } = {}) { const s = st(cfg); s.sessions[session] = { ...(s.sessions[session] || {}), user, beat: new Date().toISOString() }; delete s.sessions[session].ended; save(cfg, s); }
export function end(cfg, session) { const s = st(cfg); if (s.sessions[session]) s.sessions[session].ended = new Date().toISOString(); save(cfg, s); }

// @skill survive.scan: After a crash, restart or closed terminal: sessions whose heartbeat went quiet without a clean end get a resume job (with their handoff), at most 3 times each. Does nothing while STOP is on. | uses: survive.checkpoint, triggers.next
export function scan(cfg, { staleMin = 10, now = Date.now() } = {}) {
  if (stopped(cfg)) return [];
  const s = st(cfg), jobs = [];
  for (const [id, x] of Object.entries(s.sessions)) {
    if (x.ended || !x.beat || now - Date.parse(x.beat) < staleMin * 60e3 || (x.resumes || 0) >= 3) continue;
    x.resumes = (x.resumes || 0) + 1; x.ended = new Date(now).toISOString(); // this session is over; the resume job carries it on
    const job = { id: 'job-' + crypto.randomBytes(4).toString('hex'), trigger: 'survive', user: x.user, task: `Resume the interrupted session ${id}. Read the handoff first: ${x.checkpoint || '(no handoff saved)'}. Goal: ${x.goal || 'see handoff'}.`, output: 'notify', at: new Date(now).toISOString() };
    fs.appendFileSync(F(cfg, 'queue.jsonl'), JSON.stringify(job) + '\n'); jobs.push(job);
  }
  save(cfg, s); return jobs;
}

// @skill survive.wip: Save uncommitted coding work to a side branch wip/<session> without touching your files, index or current branch (git stash create + update-ref). Pushes only when allowed (--push or survive.push in config). Untracked files are not included.
export function wip(cfg, repo, session, { push = false } = {}) {
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();
  const sha = git('stash', 'create', `ANANSI work in progress: ${session}`);
  if (!sha) return { saved: false, reason: 'no uncommitted changes to tracked files' };
  const ref = `wip/${session.replace(/[^\w.-]/g, '-')}`; git('update-ref', `refs/heads/${ref}`, sha);
  if (push || cfg.survive?.push) git('push', 'origin', `${ref}:${ref}`); // only when the owner allowed it
  return { saved: true, ref, sha };
}

// @skill survive.stop: The owner's kill switch. STOP blocks triggers, resumes and restarts until the owner starts it again. Survive mode never overrides it.
export function setStop(cfg, on, reason = '') {
  if (on) { fs.mkdirSync(F(cfg), { recursive: true }); fs.writeFileSync(F(cfg, 'STOP'), `${new Date().toISOString()} ${reason}\n`); }
  else if (fs.existsSync(F(cfg, 'STOP'))) fs.renameSync(F(cfg, 'STOP'), F(cfg, `STOP.cleared-${Date.now()}`));
  writeMd(cfg);
}

// @skill survive.template: A systemd service file for the owner to install: restarts the agent after a crash (Restart=on-failure), never after a deliberate `systemctl stop`, and refuses to start while STOP is on.
export function template(cfg) {
  const f = path.join(cfg.home, 'deploy', 'anansi-agent.service'); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `# Install (owner, on the VPS): copy to ~/.config/systemd/user/, then: systemctl --user daemon-reload && systemctl --user enable --now anansi-agent
# Keeps running after the terminal closes (loginctl enable-linger $USER once). Restarts after crashes only:
# "systemctl --user stop anansi-agent" is a deliberate stop and stays stopped. STOP file = it will not start at all.
[Unit]
Description=Hermes agent with ANANSI (restarts after crashes, never against a deliberate stop)
StartLimitIntervalSec=600
StartLimitBurst=5

[Service]
ExecStartPre=/bin/sh -c 'test ! -f ${F(cfg, 'STOP').replace(/\\/g, '/')}'
# Check this is the command you use to start Hermes's gateway:
ExecStart=/usr/bin/env hermes gateway
ExecStartPost=/usr/bin/env node ${path.join(cfg.home, 'consumer.mjs').replace(/\\/g, '/')} survive scan
Restart=on-failure
RestartSec=15
Environment=ANANSI_CONSUMER=${path.join(cfg.home, 'consumer.mjs').replace(/\\/g, '/')}

[Install]
WantedBy=default.target
`);
  return f;
}

function writeMd(cfg) {
  const s = readJson(stF(cfg), { sessions: {} }), p = cfg.survive || {};
  fs.mkdirSync(F(cfg), { recursive: true });
  fs.writeFileSync(F(cfg, 'survive.md'), `# survive (generated)\n\n${stopped(cfg) ? '**STOP is on.** Nothing fires, resumes or restarts until the owner runs `consumer.mjs survive start`.' : 'Running. The owner can stop everything with `consumer.mjs survive stop`.'}\n\nLevels: amber at ${(p.checkpointAt ?? 0.7) * 100}% (handoff), red at ${(p.wrapAt ?? 0.85) * 100}% (finish the step, save work in progress), stop at ${(p.stopAt ?? 0.95) * 100}% (safe point, ask the owner). Pushing work-in-progress branches: ${p.push ? 'allowed' : 'off (local branch only)'}.\n\n| Session | User | Last heartbeat | Ended | Handoff | Resumes |\n|---|---|---|---|---|---|\n${Object.entries(s.sessions).map(([id, x]) => `| ${id} | ${x.user || '-'} | ${x.beat?.slice(0, 16) || '-'} | ${x.ended?.slice(0, 16) || '-'} | ${x.checkpoint ? path.basename(x.checkpoint) : '-'} | ${x.resumes || 0} |`).join('\n') || '| (none) | | | | | |'}\n`);
}
