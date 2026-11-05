'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Chappa}=require('../app.cjs');
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'chappa-jobs-'));
const pause=()=>new Promise(r=>setTimeout(r,15));
test('Runtime catalog distinguishes ready adapters from missing and unchecked executables',()=>{
 const dir=temp(),app=new Chappa({root:dir});
 try{const out=app.overview();assert.equal(out.catalog.length,219);const t=out.catalog.find(t=>t.key==='information_gathering.Subfinder');assert.equal(t.installed,true);assert.equal(t.ready,true);assert.equal(t.adapterId,'subfinder');assert.equal(t.batchMode,'per-target-process');assert.equal(t.version,'2.17.0');assert.ok(out.catalog.every(t=>typeof t.description==='string'&&typeof t.reason==='string'));assert.equal(out.catalog.find(t=>t.key==='information_gathering.NMAP').ready,false);}finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('Batch uses separate jobs with bounded concurrency, target-specific output and cancellation',async()=>{
 const dir=temp(),seen=[];let active=0,peak=0;
 const app=new Chappa({root:dir,executor:async(job,{signal,onProgress})=>{
  seen.push(job.target.value);active++;peak=Math.max(peak,active);onProgress({stream:'stdout',chunk:'Only '+job.target.value+'\n',bytes:20});
  await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,50);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('Cancelled'));},{once:true});});active--;
  return {exitCode:0,stdout:JSON.stringify({type:'phone',target:job.target.value,normalized:job.target.value,sources:[{module:'phone',name:'fixture syntax',status:'completed'}]}),stderr:'',rawStdout:'Only '+job.target.value+'\n'};
 }});
 try{const c=app.createCase({title:'Batch fixture',purpose:'self',permission:'Synthetic owned phone syntax test, no network access.',targets:[{target:'+18763290001',type:'phone'}]});
 const b=app.investigateMany({caseId:c.id,targets:['+18763290001','+18763290002','+18763290001'],type:'phone'});
 assert.equal(b.scans.length,2);assert.ok(b.batchId);assert.ok(b.scans.every(j=>j.batchId===b.batchId));assert.equal(new Set(b.scans.map(j=>j.id)).size,2);
 for(let i=0;i<150&&app.report(c.id).scans.some(j=>['queued','running'].includes(j.status));i++)await pause();
 const runs=app.report(c.id).scans;assert.equal(peak,2);assert.equal(seen.length,2);assert.ok(runs.every(j=>j.status==='completed'&&j.terminalOutput.stdout==='Only '+j.target.value+'\n'&&j.terminalOutput.exitCode===0));
 const second=app.investigateMany({caseId:c.id,targets:['+18763290003','+18763290004'],type:'phone'});app.cancel(second.scans[1].id);assert.equal(app.job(second.scans[1].id).status,'cancelled');assert.equal(seen.includes('+18763290004'),false);
 }finally{app.close();await pause();fs.rmSync(dir,{recursive:true,force:true});}
});
