'use strict';
// Angel lives in components/angel; only its lib is required, never server/CLI/cloudsync.
// The board path always comes from ANGEL_BOARD (set by memory_workspace.py), never a guess.
const fs=require('node:fs');
const crypto=require('node:crypto');
const source=require('node:path').join(__dirname,'..','angel','lib.js');
if(!process.env.ANGEL_BOARD)throw Error('ANGEL_BOARD is required');
if(crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex')!=='6e1918733b166882d42aec6a105c9abc2ef1da1bcb5f5bb1ca23b36ab66b6b4f')throw Error('Coordination source changed; review required before reuse');
const lib=require(source);
const allowed=new Set(['add','claim','note','review','done','block','release','handoff']);
const statuses=new Set(['open','claimed','blocked','review','done']);
function task(t){
 if(!/^T-\d{3,6}$/.test(t.id)||!statuses.has(t.status))throw Error('Invalid board task metadata');
 const actor=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{1,23}$/.test(x)?x:null;
 return {id:t.id,status:t.status,priority:['low','normal','high'].includes(t.priority)?t.priority:'normal',owner:actor(t.owner),handoffTo:actor(t.handoffTo)};
}
try{
 const raw=fs.readFileSync(0,'utf8');if(raw.length>16384)throw Error('Request too large');
 const r=JSON.parse(raw);
 if(r.operation){if(!allowed.has(r.operation))throw Error('Operation denied');if(r.operation==='handoff'&&!Object.prototype.hasOwnProperty.call(lib.view().agents,r.arguments?.to))throw Error('Handoff recipient must already exist on the canonical board');process.stdout.write(JSON.stringify(task(lib.apply(r.operation,r.arguments,r.actor))));}
 else {const b=lib.view();if(b.tasks.length>1000)throw Error('Too many tasks');process.stdout.write(JSON.stringify({version:1,producer:'assimilis-memory',authority:'legacy-angel-local',captured_at:new Date().toISOString(),tasks:b.tasks.map(task),semantics:'Local lock-based claims, no fenced leases; task review is not proposal/deployment approval.'}));}
}catch(e){process.stderr.write(String(e.message));process.exitCode=1;}
