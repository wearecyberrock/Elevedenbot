const assert=require('node:assert/strict');
module.exports=async function runtimeRegressions(page,frame){
 const flush=await frame.evaluate(async()=>{
  const original=CarmicEditor.scene(),project=CarmicEditor.state().project;
  const input=document.querySelector('#inspector textarea');input.value='Pending edit must survive a project load';input.onchange();
  const wasDirty=CarmicEditor.state().dirty;await CarmicEditor.prepareClose();await CarmicEditor.load(project);
  const saved=CarmicEditor.scene().skill;await CarmicEditor.updateScene(original);return{wasDirty,saved,dirty:CarmicEditor.state().dirty};
 });
 assert.equal(flush.wasDirty,true);assert.equal(flush.saved,'Pending edit must survive a project load');assert.equal(flush.dirty,false);
 const valid=await frame.evaluate(async()=>{
  const original=CarmicEditor.scene(),next=structuredClone(original);
  next.layers.push({id:'test-snow',name:'Particles',type:'particles',shape:'flake',size:[6,14],count:4,keys:[]});
  next.layers.push({id:'test-path',name:'Path',type:'group',path:{pts:[0,0,60,40],t:[0,Math.min(1,next.duration)]},keys:[]});
  await CarmicEditor.updateScene(next);await CarmicEditor.save();await CarmicEditor.load(CarmicEditor.state().project);
  const result=CarmicEditor.scene().layers.slice(-2);await CarmicEditor.updateScene(original);return result;
 });
 assert.deepEqual(valid[0].size,[6,14]);assert.deepEqual(valid[1].path.t,[0,1]);
 const failure=await frame.evaluate(async()=>{
  const Original=window.VideoEncoder,before=CarmicEditor.state();let closed=false,error='';
  window.VideoEncoder=class {configure(){throw Error('injected configure failure');}close(){closed=true;}};
  try{await CarmicEditor.exportMp4();}catch(e){error=e.message;}finally{window.VideoEncoder=Original;}
  const after=CarmicEditor.state();await CarmicEditor.save();return{before,after,closed,error};
 });
 assert.match(failure.error,/injected configure failure/);assert.equal(failure.closed,true);assert.equal(failure.after.busy,null);assert.equal(failure.after.output,false);assert.equal(failure.after.time,failure.before.time);
 const resized=await frame.evaluate(async()=>{
  const Original=window.VideoEncoder;let configured,observed;
  window.VideoEncoder=class {encodeQueueSize=0;configure(c){configured=[c.width,c.height];}encode(){const canvas=document.querySelector('#view canvas');window.dispatchEvent(new Event('resize'));observed=[canvas.width,canvas.height];throw Error('resize test stop');}close(){}};
  try{await CarmicEditor.exportMp4();}catch(e){}finally{window.VideoEncoder=Original;}
  return{configured,observed,state:CarmicEditor.state()};
 });
 assert.deepEqual(resized.observed,resized.configured,'resize must not replace export dimensions with editor dimensions');assert.equal(resized.state.busy,null);
 const exclusive=await frame.evaluate(async()=>{
  const Original=window.VideoEncoder;let release,start;const ready=new Promise(r=>start=r),gate=new Promise(r=>release=r);
  window.VideoEncoder=class {encodeQueueSize=0;configure(){}encode(){}flush(){start();return gate;}close(){}};
  const job=CarmicEditor.exportMp4().catch(e=>e.message);await ready;
  let switched='';try{await CarmicEditor.load('must-not-open');}catch(e){switched=e.message;}
  const closing=await parent.AssimilisCarmic.close();
  release();const exported=await job;window.VideoEncoder=Original;await CarmicEditor.save();
  return{switched,closing,after:CarmicEditor.state(),jobResult:exported};
 });
 assert.match(exclusive.switched,/busy/i);assert.equal(exclusive.closing,false);assert.equal(exclusive.after.output,false);assert.equal(exclusive.after.busy,null);
 console.log('PASS runtime regressions: particles/path roundtrip, encoder failure cleanup, project/export exclusion, close refusal while busy');
};
