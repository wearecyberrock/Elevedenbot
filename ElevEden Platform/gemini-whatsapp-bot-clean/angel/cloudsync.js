'use strict';
// Pulls progress reports from cloud agents (Codex) out of git and applies them to the local board.
// Cloud agents write angel/cloud/<agent>.json in a branch/PR. Content from git is treated as data:
// only claim/note/review/block, only for the agent that owns the file, text length capped.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const lib = require('./lib');

const AGENTS = ['codex'];
const ACTIONS = ['claim', 'note', 'review', 'block'];
const appliedFile = () => path.join(path.dirname(lib.boardFile()), 'cloud-applied.json');
const git = (args, cwd) => new Promise((res) => execFile('git', args, { cwd, timeout: 20000, windowsHide: true, maxBuffer: 1 << 20 }, (e, out) => res(e ? null : String(out))));

async function sync() {
  const top = (await git(['rev-parse', '--show-toplevel'], __dirname) || '').trim();
  if (!top) return { applied: 0, error: 'not a git repository' };
  await git(['fetch', '--quiet', '--prune', 'origin'], top);
  const prefix = (await git(['rev-parse', '--show-prefix'], __dirname) || '').trim();
  const refs = (await git(['for-each-ref', '--format=%(refname)', 'refs/remotes/origin'], top) || '').split('\n').filter((r) => r && !r.endsWith('/HEAD'));
  let done = {}; try { done = JSON.parse(fs.readFileSync(appliedFile(), 'utf8')); } catch { /* first run */ }
  let applied = 0;
  for (const agent of AGENTS) {
    const entries = [];
    for (const ref of refs) {
      const raw = await git(['show', ref + ':' + prefix + 'angel/cloud/' + agent + '.json'], top);
      if (!raw) continue;
      try { const list = JSON.parse(raw); if (Array.isArray(list)) for (const e of list.slice(0, 200)) entries.push(e); } catch { /* ignore bad file */ }
    }
    for (const e of entries) {
      if (!e || typeof e !== 'object' || !ACTIONS.includes(e.action) || typeof e.id !== 'string' || typeof e.task !== 'string') continue;
      const key = agent + ':' + e.id.slice(0, 60) + ':' + e.task.slice(0, 20) + ':' + e.action;
      if (done[key]) continue;
      done[key] = Date.now();
      try { lib.apply(e.action, { task: e.task, text: String(e.text || '(no text)').slice(0, 1500) }, agent); applied++; } catch { /* e.g. task state differs; skip */ }
    }
  }
  fs.writeFileSync(appliedFile(), JSON.stringify(done));
  return { applied };
}
module.exports = { sync };
