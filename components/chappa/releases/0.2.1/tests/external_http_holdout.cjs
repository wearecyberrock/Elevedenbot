'use strict';
// Run ONLY inside the restricted PrivateNetwork test unit: real worker + real tool, no provider access.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Chappa}=require('../app.cjs'),{createServer}=require('../server.cjs');
test('Actual Unix HTTP worker dispatches Sherlock single/batch, persists provenance and reports isolated source failure truthfully',async()=>{
 assert.equal(process.env.CHAPPA_OFFLINE_HOLDOUT,'1','Use the approved offline unit wrapper, not a broad Node test glob.');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'chappa-tool-http-')),socket=path.join(root,'http.sock'),app=new Chappa({root:path.join(root,'state')}),server=createServer(app);await new Promise(r=>server.listen(socket,r));
 const call=(route,payload)=>new Promise((resolve,reject)=>{const q=http.request({socketPath:socket,path:route,method:'POST',headers:{'Content-Type':'application/json'}},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>resolve({status:r.statusCode,...JSON.parse(data)}));});q.on('error',reject);q.end(JSON.stringify(payload));});
 const settle=async id=>{for(let i=0;i<200;i++){const j=app.job(id);if(!['queued','running'].includes(j.status))return j;await new Promise(r=>setTimeout(r,20));}throw Error('Tool fixture did not settle');};
 try{
  const c=(await call('/case',{title:'Offline tool HTTP fixture',purpose:'self',permission:'Synthetic fixture only; the owner approved testing with all external networking disabled.',targets:[{target:'fixture_subject',type:'person'}]})).result;
  const one=await call('/investigate',{caseId:c.id,target:'fixture_subject',type:'person',toolId:'sherlock'});assert.equal(one.ok,true);const job=await settle(one.result.scan.id);assert.equal(job.toolId,'sherlock');assert.equal(job.toolVersion,'0.16.2');assert.equal(job.status,'failed');assert.ok(job.result.sources.every(s=>s.status==='failed'));assert.equal(job.result.findings.length,0);
  const batch=await call('/investigateMany',{caseId:c.id,targets:['fixture_alpha','fixture_beta'],type:'person',toolId:'sherlock'});assert.equal(batch.ok,true);for(const scan of batch.result.scans){const j=await settle(scan.id);assert.equal(j.toolId,'sherlock');assert.equal(j.status,'failed');}
  const report=await call('/report',{caseId:c.id});assert.equal(report.result.scans.length,3);assert.ok(report.result.scans.every(j=>j.toolId==='sherlock'));console.log('Actual HTTP tool boundary: single + batch + saved export passed; no provider success or real findings claimed.');
 }finally{app.close();await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});
