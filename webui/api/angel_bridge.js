#!/usr/bin/env node
'use strict';
// Assimilis Memory's Coordination tab -> Angel (components/angel), through Angel's own code so its rules apply.
//   node angel_bridge.js '{"op":"view"}'            the board (agents, tasks, shared memory, log)
//   node angel_bridge.js '{"op":"goal","args":{"text":"..."}}'   and add, remember, approve, reject
// Everything the owner does here is done as "you", the board's owner. Prints one JSON line.
const path = require('path');
const lib = require(path.join(__dirname, '..', '..', 'components', 'angel', 'lib.js'));
const ALLOWED = new Set(['goal', 'add', 'remember', 'approve', 'reject']);
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
try {
  const req = JSON.parse(process.argv[2] || '{}');
  const a = req.args && typeof req.args === 'object' ? req.args : {};
  if (req.op === 'view') {
    const b = lib.view();
    out({ ok: true, board: { updatedAt: b.updatedAt, agents: b.agents, tasks: b.tasks, memory: b.memory, log: (b.log || []).slice(0, 60) } });
  } else if (ALLOWED.has(req.op)) {
    const pick = { goal: ['text'], add: ['title', 'detail', 'priority', 'for'], remember: ['text'], approve: ['task', 'text'], reject: ['task', 'text'] }[req.op];
    const args = {};
    for (const k of pick) if (typeof a[k] === 'string' && a[k]) args[k] = a[k];
    const r = lib.apply(req.op, args, 'you');
    out({ ok: true, result: r && r.id ? { id: r.id, title: r.title, status: r.status } : { ok: true } });
  } else {
    out({ ok: false, error: 'Unknown action' });
  }
} catch (e) {
  out({ ok: false, error: String((e && e.message) || e).slice(0, 300) });
}
