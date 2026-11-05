'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {NoseService}=require('./lib/chappa-bot/nose/service');
const {targetInput}=require('./lib/chappa-bot/nose/schema');
const tools=require('./lib/external-tools.cjs');
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function atomic(file,data){const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600});fs.renameSync(temp,file);}
class Chappa{
 constructor({root=process.env.CHAPPA_STATE_DIR||'/var/lib/assimilis-chappa',executor,concurrency=4}={}){
  this.root=root;fs.mkdirSync(root,{recursive:true,mode:0o700});this.file=path.join(root,'cases.json');
  this.cases=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):[];
  if(!Array.isArray(this.cases))throw new Error('Invalid case store; refusing to replace history.');
  this.nose=new NoseService({root:path.join(root,'nose'),executor,concurrency:Math.max(1,Math.min(4,Number(concurrency)||4)),maxQueued:20,maxPerActor:20,maxRecords:200,maxOutputBytes:131072,
   caseExists:id=>this.cases.some(c=>c.id===id&&!c.revokedAt),
   resolveFile:value=>{const real=fs.realpathSync(value);const uploads=fs.realpathSync(path.join(root,'uploads'))+path.sep;if(!real.startsWith(uploads))throw fail('Invalid uploaded photo.');return real;}});
 }
 save(){atomic(this.file,this.cases);}
 getCase(id){if(!UUID.test(id||''))throw fail('Case not found.',404);const c=this.cases.find(c=>c.id===id);if(!c)throw fail('Case not found.',404);return c;}
 createCase(input={}){
  if(this.cases.length>=500)throw fail('Case storage limit reached.',429);
  if(!['self','business','client_written'].includes(input.purpose))throw fail('Choose an authorization purpose.');
  if(typeof input.title!=='string'||!input.title.trim()||input.title.length>200)throw fail('Enter a case title (up to 200 characters).');
  if(typeof input.permission!=='string'||input.permission.trim().length<20||input.permission.length>2000)throw fail('Record a permission statement or written-permission reference (20–2000 characters).');
  if(!Array.isArray(input.targets)||input.targets.length>20||(!input.targets.length&&input.allowPhotos!==true))throw fail('Record 1–20 exact targets, or authorize photo uploads.');
  const targets=input.targets.map(t=>targetInput(t));if(targets.some(t=>t.kind==='file'))throw fail('Server paths are not accepted. Use case photo uploads.');
  const c={id:crypto.randomUUID(),title:input.title.trim(),purpose:input.purpose,permission:input.permission.trim(),targets,allowPhotos:input.allowPhotos===true,uploads:[],createdAt:new Date().toISOString(),revokedAt:null};
  this.cases.push(c);try{this.save();}catch(e){this.cases.pop();throw e;}return structuredClone(c);
 }
 validate(input={}){
  const c=this.getCase(input.caseId);if(c.revokedAt)throw fail('Authorization was revoked.',403);
  if([...this.nose.jobs.values()].filter(j=>j.caseId===c.id).length>=100)throw fail('Case scan limit reached; export this case and create another scoped case.',429);
  if(input.activeProbes!==undefined&&input.activeProbes!==false)throw fail('Active port probes are not enabled.',403);
  let target;
  if(input.upload_id){const u=c.uploads.find(u=>u.id===input.upload_id);if(!u)throw fail('Photo not found in this case.',404);target={kind:'file',value:path.join(this.root,'uploads',u.id+u.extension)};}
  else{target=targetInput(input);if(target.kind==='file'||!c.targets.some(t=>t.kind===target.kind&&t.value===target.value))throw fail('Target is outside the authorized case scope.',403);}
  const tool=tools.validateTool(input.toolId||'nose',target);
  if(!tools.listTools().find(t=>t.id===tool.id)?.available)throw fail('Selected tool is unavailable or its runtime changed.',503);
  return {caseId:c.id,target:target.value,type:target.kind,toolId:tool.id,toolVersion:tool.version,activeProbes:false};
 }
 start(input){const checked=this.validate(input);const view=this.nose.start('owner',checked);const saved=this.nose.jobs.get(view.id);saved.authorization=structuredClone(this.getCase(checked.caseId));try{this.nose.persist(saved);}catch(error){this.nose.jobs.delete(view.id);throw error;}return this.job(view.id);}
 // Fused one-box investigate: auto-detect the typed target, record it under the case's existing
 // authorization, then fan out across every source for that type. Scope and the permission record stay.
 investigate(input={}){
  const c=this.getCase(input.caseId);if(c.revokedAt)throw fail('Authorization was revoked.',403);
  const t=targetInput({target:input.target,type:input.type||'auto'});
  const tool=tools.validateTool(input.toolId||'nose',t);
  if(!tools.listTools().find(x=>x.id===tool.id)?.available)throw fail('Selected tool is unavailable or its runtime changed.',503);
  if(t.kind==='file')throw fail('Type a username, email, domain, IP or phone number.');
  if(!c.targets.some(x=>x.kind===t.kind&&x.value===t.value)){
   if(c.targets.length>=20)throw fail('This case already holds 20 targets; create another scoped case.',429);
   c.targets.push(t);try{this.save();}catch(e){c.targets.pop();throw e;}
  }
  return {detected:t.kind,target:t.value,scan:this.start({caseId:c.id,target:t.value,type:t.kind,toolId:tool.id})};
 }
 // Fused batch: a pasted list or a parsed spreadsheet of targets. Each is auto-detected, recorded
 // under the case authorization, then fanned out. Reuses batch() limits and queue guards.
 investigateMany(input={}){
  const c=this.getCase(input.caseId);if(c.revokedAt)throw fail('Authorization was revoked.',403);
  const raw=Array.isArray(input.targets)?input.targets:[];
  const seen=new Set(),detected=[];
  for(const s of raw){const value=String(s==null?'':s).trim();if(!value||seen.has(value.toLowerCase()))continue;seen.add(value.toLowerCase());
   const t=targetInput({target:value,type:input.type||'auto'});if(t.kind==='file')throw fail('Remove file paths; list usernames, emails, domains, IPs or phone numbers.');
   const tool=tools.validateTool(input.toolId||'nose',t);if(!tools.listTools().find(x=>x.id===tool.id)?.available)throw fail('Selected tool is unavailable or its runtime changed.',503);
   const key=t.kind+'\u0000'+t.value;if(detected.some(d=>d.key===key))continue;detected.push({key,kind:t.kind,value:t.value});}
  if(!detected.length)throw fail('Add at least one target (one per line, or a spreadsheet column).');
  if(detected.length>20)throw fail('Investigate up to 20 targets at once; split the rest into another run.',429);
  for(const t of detected){if(!c.targets.some(x=>x.kind===t.kind&&x.value===t.value)){
   if(c.targets.length>=20)throw fail('This case already holds 20 targets; create another scoped case.',429);
   c.targets.push({kind:t.kind,value:t.value});}}
  try{this.save();}catch(e){throw e;}
  return {detected:detected.map(t=>({target:t.value,type:t.kind})),...this.batch({caseId:c.id,toolId:input.toolId||'nose',targets:detected.map(t=>({target:t.value,type:t.kind}))})};
 }
 batch(input={}){if(!Array.isArray(input.targets)||!input.targets.length||input.targets.length>20)throw fail('Choose 1–20 targets.');const checked=input.targets.map(t=>({...t,caseId:input.caseId,toolId:input.toolId||'nose',activeProbes:false}));if([...this.nose.jobs.values()].filter(j=>j.caseId===input.caseId).length+checked.length>100)throw fail('Case scan limit reached.',429);checked.forEach(t=>this.validate(t));const pending=[...this.nose.jobs.values()].filter(j=>['queued','running'].includes(j.status)).length;if(pending+checked.length>20||this.nose.jobs.size+checked.length>this.nose.maxRecords)throw fail('Investigation queue/storage limit reached.',429);const batchId=crypto.randomUUID();const scans=checked.map(t=>{const view=this.start(t),job=this.nose.jobs.get(view.id);job.batchId=batchId;job.executionMode='per-target-process';this.nose.persist(job);return this.job(view.id);});return {batchId,executionMode:'per-target-process',concurrency:this.nose.concurrency,scans};}
 upload(input={}){
  const c=this.getCase(input.caseId);if(c.revokedAt||!c.allowPhotos)throw fail('Photo uploads are not authorized for this case.',403);
  if(c.uploads.length>=20)throw fail('Photo limit reached.',429);
  if(typeof input.base64!=='string'||input.base64.length>2800000||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.base64))throw fail('Use a JPEG or PNG up to 2 MB.');
  const bytes=Buffer.from(input.base64,'base64');if(!bytes.length||bytes.length>2000000||bytes.toString('base64')!==input.base64)throw fail('Invalid photo encoding or size.');
  const extension=bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?'.jpg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'.png':null;
  if(!extension)throw fail('Only JPEG and PNG photo signatures are accepted.');
  const folder=path.join(this.root,'uploads');fs.mkdirSync(folder,{recursive:true,mode:0o700});const id=crypto.randomUUID(),file=path.join(folder,id+extension);
  const record={id,extension,name:typeof input.name==='string'?path.basename(input.name).slice(0,120):'uploaded photo',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,at:new Date().toISOString()};
  fs.writeFileSync(file,bytes,{mode:0o600,flag:'wx'});c.uploads.push(record);try{this.save();}catch(e){c.uploads.pop();fs.unlinkSync(file);throw e;}return structuredClone(record);
 }
 job(id){if(!UUID.test(id||''))throw fail('Investigation not found.',404);return this.nose.get('owner',id);}
 cancel(id){this.job(id);return this.nose.cancel('owner',id);}
 revoke(id){const c=this.getCase(id);c.revokedAt=new Date().toISOString();this.save();for(const j of this.nose.list('owner',{caseId:id,limit:100}))if(['queued','running'].includes(j.status))this.nose.cancel('owner',j.id);return structuredClone(c);}
 report(id){const c=this.getCase(id);return {schemaVersion:1,authorization:structuredClone(c),scans:this.nose.list('owner',{caseId:id,limit:100}),exportedAt:new Date().toISOString(),limitations:['Authorization is an owner-recorded declaration/reference, not independent legal verification.','Candidate links and file metadata are not proof of identity or live location.'],attribution:['Nose and Red Eye: Shakir / Assimilis.','CesiumJS: Cesium Contributors, Apache-2.0.','Country boundaries: Natural Earth, public domain.']};}
 overview(){const toolbox=require('./lib/toolbox-status.cjs').read();const runtime=tools.listTools().map(t=>({...t,installed:t.installed??t.available,ready:t.available,batchMode:'per-target-process'}));const metadata=require('./lib/toolbox-catalog.json');const catalog=require('./lib/catalog-status.cjs').inventory(runtime).map(r=>{const m=metadata.find(m=>m.key===r.key)||{},b=toolbox.catalog.find(b=>b.key===r.key);return {...r,kind:m.kind||'tool-or-menu',risk:m.risk||'standard',requirements:m.requirements||'See tool documentation.',hardwareRequired:!!m.hardwareRequired,sourceStatus:m.sourceStatus||'not-verified',toolboxInstalled:b?.installed??null,toolboxSourcePresent:!!b?.sourcePresent,manualMenuAvailable:toolbox.available&&b?.manualMenuAvailable===true,toolboxReason:b?.reason||toolbox.error,workerInstalled:r.installed,installed:r.installed===true||b?.installed===true,defaultParallel:m.defaultParallel||1};});return {available:true,toolbox:{available:toolbox.available,checkedAt:toolbox.checkedAt,error:toolbox.error},tools:runtime,catalog,cases:structuredClone(this.cases),jobs:this.nose.list('owner',{limit:100}),limits:{batch:20,photos:20,photoBytes:2000000,concurrency:this.nose.concurrency},capabilities:require('./lib/chappa-bot/nose/schema').capabilities,activeProbes:false};}
 close(){this.nose.close();}
}
module.exports={Chappa};
