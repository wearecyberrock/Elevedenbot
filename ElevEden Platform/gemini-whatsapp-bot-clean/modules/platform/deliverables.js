'use strict';
const crypto=require('crypto');
const {assert}=require('./contracts');
const table=Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=data=>{let c=0xffffffff;for(const byte of data)c=table[(c^byte)&255]^(c>>>8);return(c^0xffffffff)>>>0;};
function deliverables(runtime,actor,jobId) {
  const job=runtime.getJob(actor,jobId),steps=job.output?.steps||job.results||(job.output?{[job.step||'result']:job.output}:{}),files=[],seen=new Set();
  for(const [step,result] of Object.entries(steps))for(const artifact of result.artifacts||[]) {
    if(seen.has(artifact.id))continue;seen.add(artifact.id);
    const {meta}=runtime.artifacts.read(artifact.id);assert(meta.tenant===job.tenant,'artifact_scope','Package artifact belongs to another business.',403);
    files.push({...meta,step,role:result.role||'worker',download:'/api/platform/artifacts/'+meta.id,preview:['image/png','image/jpeg','image/webp','audio/mpeg','audio/wav','audio/ogg','audio/mp4','video/mp4','video/webm'].includes(meta.mime)?'/api/platform/artifacts/'+meta.id+'/preview':null});
  }
  assert(files.length<=64 && files.reduce((n,f)=>n+f.size,0)<=128*1024*1024,'package_size','Package exceeds 64 files or 128 MB. Download files separately.',413);
  const participants=Object.entries(steps).map(([step,r])=>({step,role:r.role||'worker',provider:r.provider||null,adapter:r.adapter||runtime.registry.providers.get(r.provider)?.adapter||null,model:r.model||null}));
  return {jobId:job.id,skillId:job.skillId||null,status:job.status,releaseEligible:job.status==='completed',review:job.review||{approved:null,summary:'No final review requested.'},estimatedCostUsd:job.estimatedCostUsd,participants,distinctModels:[...new Set(participants.filter(p=>p.model).map(p=>p.adapter+':'+p.model))].length,files,mediaReviewRequired:files.some(f=>f.mime.startsWith('image/')||f.mime.startsWith('audio/')||f.mime.startsWith('video/'))};
}
async function* packageZip(runtime,actor,jobId) {
  const manifest=deliverables(runtime,actor,jobId),job=runtime.getJob(actor,jobId),central=[];let offset=0;
  const entries=[{name:'manifest.json',data:Buffer.from(JSON.stringify(manifest,null,2))},{name:'result.txt',data:Buffer.from(job.output?.text||job.error?.message||'Task has no final output.')}];
  for(const [index,[step,r]] of Object.entries(job.output?.steps||job.results||(job.output?{[job.step||'result']:job.output}:{})).entries())entries.push({name:'steps/'+String(index+1).padStart(2,'0')+'-'+step.replace(/[^A-Za-z0-9_.-]/g,'_')+'/result.txt',data:Buffer.from(r.text||JSON.stringify(r.data)||'')});
  for(const [i,file] of manifest.files.entries())entries.push({name:'files/'+String(i+1).padStart(2,'0')+'-'+file.name,artifactId:file.id});
  assert(entries.length<=130,'package_size','Too many package entries.',413);
  for(const entry of entries) {
    const data=entry.artifactId?runtime.artifacts.read(entry.artifactId).data:entry.data,name=Buffer.from(entry.name),crc=crc32(data),header=Buffer.alloc(30),record=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50,0);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800,6);header.writeUInt32LE(crc,14);header.writeUInt32LE(data.length,18);header.writeUInt32LE(data.length,22);header.writeUInt16LE(name.length,26);
    record.writeUInt32LE(0x02014b50,0);record.writeUInt16LE(20,4);record.writeUInt16LE(20,6);record.writeUInt16LE(0x800,8);record.writeUInt32LE(crc,16);record.writeUInt32LE(data.length,20);record.writeUInt32LE(data.length,24);record.writeUInt16LE(name.length,28);record.writeUInt32LE(offset,42);central.push(record,name);
    yield header;yield name;yield data;offset+=header.length+name.length+data.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);yield directory;yield end;
}
module.exports={deliverables,packageZip,crc32};
