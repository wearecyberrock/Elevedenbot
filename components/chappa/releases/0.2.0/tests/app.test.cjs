'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Chappa}=require('../app.cjs');
const {createServer}=require('../server.cjs');
test('Unix service requires a case and exports its persisted authorization',async()=>{
 const dir=root(),socket=path.join(dir,'http.sock'),app=new Chappa({root:path.join(dir,'state')});const server=createServer(app);
 await new Promise(r=>server.listen(socket,r));const http=require('node:http');
 const call=(route,data)=>new Promise((resolve,reject)=>{const req=http.request({socketPath:socket,path:route,method:'POST',headers:{'Content-Type':'application/json'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(body)}));});req.on('error',reject);req.end(JSON.stringify(data));});
 try{assert.equal((await call('/scan',{target:'no-case'})).status,404);
  const c=(await call('/case',permission)).data.result;
  const saved=await call('/report',{caseId:c.id});assert.equal(saved.status,200);assert.equal(saved.data.result.authorization.id,c.id);
 }finally{app.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
});
const root=()=>fs.mkdtempSync(path.join(os.tmpdir(),'chappa-'));
const permission={title:'Owned test asset',purpose:'self',permission:'I own this asset and authorize this public-source investigation.',targets:[{target:'+18765550123',type:'phone'}]};
const pause=()=>new Promise(r=>setTimeout(r,15));
test('A failed job persistence cannot leave a later executable queue entry',()=>{
 const dir=root(),app=new Chappa({root:dir,executor:async()=>({})});
 try{const c=app.createCase(permission);const persist=app.nose.persist.bind(app.nose);app.nose.persist=()=>{throw new Error('fixture disk failure');};
 assert.throws(()=>app.start({caseId:c.id,...permission.targets[0]}),/disk failure/);assert.equal(app.nose.jobs.size,0);
 let writes=0;app.nose.persist=job=>{if(++writes===2)throw new Error('fixture disk failure');persist(job);};
 assert.throws(()=>app.start({caseId:c.id,...permission.targets[0]}),/disk failure/);assert.equal(app.nose.jobs.size,0);
 }finally{app.nose.jobs.clear();app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('A case cannot silently exceed its 100-scan export boundary',()=>{
 const dir=root(),app=new Chappa({root:dir,executor:async()=>({})});
 try{const c=app.createCase(permission);for(let i=0;i<100;i++)app.nose.jobs.set(String(i),{caseId:c.id,status:'completed'});
 app.nose.start=()=>{throw new Error('execution attempted');};
 assert.throws(()=>app.start({caseId:c.id,...permission.targets[0]}),/limit/i);
 app.nose.jobs.delete('99');assert.throws(()=>app.batch({caseId:c.id,targets:[permission.targets[0],permission.targets[0]]}),/limit/i);
 }finally{app.nose.jobs.clear();app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('Real fixed scanner normalizes a scoped phone without invented geography',async()=>{
 const dir=root();const app=new Chappa({root:dir});
 try{const c=app.createCase(permission);const job=app.start({caseId:c.id,...permission.targets[0]});
  for(let i=0;i<150&&['queued','running'].includes(app.job(job.id).status);i++)await pause();
  const done=app.job(job.id);assert.equal(done.status,'completed',JSON.stringify(done.errors));
  assert.ok(done.result.findings.length);assert.equal(done.result.entities.some(e=>e.geo),false);
 }finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('No authorization case, no lookup; exact scope and revocation enforced',async()=>{
 const dir=root();let ran=0;const app=new Chappa({root:dir,executor:async()=>{ran++;return {exitCode:0,stdout:JSON.stringify({target:'+18765550123',type:'phone',normalized:'+18765550123',sources:[{module:'phone',name:'Number syntax',status:'completed'}]}),stderr:''};}});
 try{
  assert.throws(()=>app.start({target:'+18765550123',type:'phone'}),/case/i);
  assert.throws(()=>app.createCase({...permission,permission:''}),/permission/i);
  const c=app.createCase(permission);assert.ok(c.id);
  assert.throws(()=>app.start({caseId:c.id,target:'another-name',type:'person'}),/scope/i);
  const job=app.start({caseId:c.id,target:'+18765550123',type:'phone'});
  for(let i=0;i<100&&['queued','running'].includes(app.job(job.id).status);i++)await pause();
  assert.equal(app.job(job.id).status,'completed');assert.equal(ran,1);
  assert.equal(app.report(c.id).authorization.permission,permission.permission);
  assert.equal(app.report(c.id).scans.length,1);
  app.revoke(c.id);assert.throws(()=>app.start({caseId:c.id,target:'+18765550123',type:'phone'}),/revoked/i);
 }finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('Explicit external tools survive single and batch dispatch; unknown tools cannot widen case scope',()=>{
 const dir=root(),seen=[],app=new Chappa({root:dir,executor:async job=>{seen.push(job.toolId);return {};}});
 try{
  const c=app.createCase({...permission,targets:[{target:'fixture_subject',type:'person'}]});
  const before=JSON.stringify(app.getCase(c.id).targets);
  assert.throws(()=>app.investigate({caseId:c.id,target:'never_recorded',toolId:'shell'}),/Unknown OSINT tool/);
  assert.equal(JSON.stringify(app.getCase(c.id).targets),before);
  const one=app.investigate({caseId:c.id,target:'fixture_subject',toolId:'sherlock',type:'person'});
  assert.equal(one.scan.toolId,'sherlock');assert.equal(one.scan.toolVersion,'0.16.2');
  const batch=app.investigateMany({caseId:c.id,targets:['fixture_alpha','fixture_beta'],toolId:'sherlock',type:'person'});
  assert.ok(batch.scans.every(j=>j.toolId==='sherlock'));
  assert.throws(()=>app.investigate({caseId:c.id,target:'person@example.com',toolId:'subfinder',type:'email'}),/supports domain/);
  assert.ok(app.overview().tools.some(t=>t.id==='sherlock'&&t.available));
 }finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('Selected lookup modules apply to every batch target and reject invalid modules before scope changes',()=>{
 const dir=root(),app=new Chappa({root:dir,executor:async()=>({})});
 try{
  const c=app.createCase({...permission,targets:[{target:'fixture_user',type:'person'}]});
  const selected=app.investigateMany({caseId:c.id,type:'darkweb',targets:['fixture_alpha','fixture_beta']});
  assert.deepEqual(selected.detected.map(t=>t.type),['darkweb','darkweb']);
  assert.ok(selected.scans.every(j=>j.target.kind==='darkweb'));
  const before=JSON.stringify(app.getCase(c.id).targets);
  assert.throws(()=>app.investigateMany({caseId:c.id,type:'shell',targets:['never_recorded']}),/Unsupported target type/);
  assert.equal(JSON.stringify(app.getCase(c.id).targets),before);
  assert.throws(()=>app.investigateMany({caseId:c.id,type:'email',targets:['valid@example.test','not-an-email']}),/valid email/);
  assert.equal(JSON.stringify(app.getCase(c.id).targets),before);
 }finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('Fused investigate auto-detects, records the target under the case authorization, and fans out',()=>{
 const dir=root(),app=new Chappa({root:dir,executor:async()=>({})});
 try{
  const c=app.createCase(permission);
  const one=app.investigate({caseId:c.id,target:'jdoe_handle'});
  assert.equal(one.detected,'person','a bare handle is detected as a username');
  assert.ok(one.scan&&one.scan.id,'a scan is started');
  assert.ok(app.getCase(c.id).targets.some(t=>t.kind==='person'&&t.value==='jdoe_handle'),'the typed target is recorded in scope');
  const atHandle=app.investigate({caseId:c.id,target:'@agentshak.exe',toolId:'sherlock',type:'auto'});
  assert.equal(atHandle.detected,'person','@agentshak.exe is detected as a person username, not a domain');
  assert.equal(atHandle.target,'agentshak.exe','leading @ is normalized for Sherlock and Nose');
  // a spreadsheet/paste of mixed targets, with a blank and a duplicate, is deduped and detected per row
  const many=app.investigateMany({caseId:c.id,targets:['acme-corp.example','', 'ACME-CORP.EXAMPLE','+18765550999']});
  assert.deepEqual(many.detected.map(d=>d.type).sort(),['domain','phone'],'each row is auto-detected, duplicates and blanks dropped');
  assert.equal(many.scans.length,2,'one scan per distinct target');
  // file paths are refused; revocation blocks further lookups
  assert.throws(()=>app.investigate({caseId:c.id,target:'/etc/passwd',type:'file'}),/username, email, domain/);
  app.revoke(c.id);
  assert.throws(()=>app.investigate({caseId:c.id,target:'later'}),/revoked/i);
 }finally{app.close();fs.rmSync(dir,{recursive:true,force:true});}
});
