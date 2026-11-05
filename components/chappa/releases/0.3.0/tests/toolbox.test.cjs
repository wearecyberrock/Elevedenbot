'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Chappa}=require('../app.cjs');
test('Owner toolbox metadata is distinct from reviewed automatic adapters',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'box-metadata-')),app=new Chappa({root:dir});
 try{const out=app.overview();assert.equal(out.limits.concurrency,4);assert.ok(out.toolbox);const r=out.catalog.find(r=>r.key==='information_gathering.Masscan');assert.equal(r.risk,'high');assert.match(r.requirements,/Server|server|mode|documentation/);assert.equal(r.ready,false);assert.ok(Object.hasOwn(r,'toolboxInstalled'));assert.equal(typeof r.sourceStatus,'string');}finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('Six single-target jobs run with a maximum of four independent processes',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'box-parallel-'));let active=0,peak=0;
 const app=new Chappa({root:dir,executor:async job=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,50));active--;return {exitCode:0,stderr:'',stdout:JSON.stringify({type:'phone',target:job.target.value,normalized:job.target.value,sources:[{module:'phone',name:'Synthetic format fixture',status:'completed'}]})};}});
 try{const c=app.createCase({title:'Parallel fixture',purpose:'self',permission:'Synthetic phone format fixture; no network requests.',targets:[{target:'+12025550101',type:'phone'}]});app.investigateMany({caseId:c.id,targets:['+12025550101','+12025550102','+12025550103','+12025550104','+12025550105','+12025550106'],type:'phone'});
 for(let i=0;i<100&&app.report(c.id).scans.some(j=>['queued','running'].includes(j.status));i++)await new Promise(r=>setTimeout(r,15));
 assert.equal(peak,4);assert.equal(app.report(c.id).scans.length,6);assert.ok(app.report(c.id).scans.every(j=>j.status==='completed'));}finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});
