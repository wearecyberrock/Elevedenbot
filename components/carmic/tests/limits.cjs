// Carmic's limits, export sizes and the long-export upload (plan section 6.1). Runs from the repo or /opt/assimilis:
//   node --test components/carmic/tests/limits.cjs
const {test}=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const scene=(more={})=>({duration:2,fps:12,format:'proof',camera:{keys:[]},layers:[],...more});
test('the limits are one JSON block that the copy in the editor source also carries',async()=>{
  const {LIMITS}=await import('../adapter.mjs');
  const block=text=>JSON.parse(/\/\*CARMIC-LIMITS\*\/([\s\S]*?)\/\*END-CARMIC-LIMITS\*\//.exec(text)[1]);
  assert.deepEqual(block(fs.readFileSync(path.join(__dirname,'../adapter.mjs'),'utf8')),JSON.parse(JSON.stringify(LIMITS)));
  assert.equal(fs.readFileSync(path.join(__dirname,'../build/src/adapter.mjs'),'utf8'),fs.readFileSync(path.join(__dirname,'../adapter.mjs'),'utf8'),'build/src/adapter.mjs is a copy of adapter.mjs');
  assert.deepEqual(require('../render_job.cjs').LIMITS,JSON.parse(JSON.stringify(LIMITS)));
});
test('a scene may be ten minutes, 60 fps, 1,000 layers and several MB, and no more',async()=>{
  const {validate,LIMITS}=await import('../adapter.mjs');
  assert.ok(LIMITS.duration>=600&&LIMITS.fps>=60&&LIMITS.layers>=1000&&LIMITS.sceneChars>=2e6);
  const layers=n=>Array.from({length:n},(_,i)=>({id:'l'+i,type:'group',keys:[]}));
  assert.equal(validate(scene({duration:600,fps:60,format:'vertical',quality:'1080p',layers:layers(1000)})).layers.length,1000);
  assert.throws(()=>validate(scene({duration:600.5})),/exceeds limits \(600s, 60fps, 1000 layers\)/);
  assert.throws(()=>validate(scene({fps:61})),/exceeds limits/);
  assert.throws(()=>validate(scene({fps:29.97})),/exceeds limits/);
  assert.throws(()=>validate(scene({layers:layers(1001)})),/exceeds limits/);
  const keys=n=>Array.from({length:n},(_,i)=>({t:i/1000,x:i}));
  assert.equal(validate(scene({layers:[{id:'a',keys:keys(LIMITS.keys)}]})).layers[0].keys.length,LIMITS.keys);
  assert.throws(()=>validate(scene({layers:[{id:'a',keys:keys(LIMITS.keys+1)}]})),/Too many keys|Array limit/);
  const big=scene({duration:600,fps:60,format:'vertical',layers:Array.from({length:1000},(_,i)=>({id:'l'+i,type:'group',keys:Array.from({length:60},(_,k)=>({t:k*10,x:k*3.25,y:-k*1.5,rot:k}))}))});
  assert.ok(JSON.stringify(big).length>2e6,'the test scene is over 2 MB');assert.equal(validate(big),big);
  assert.throws(()=>validate(scene({layers:[{id:'a',text:'x'.repeat(LIMITS.string+1)}]})),/String limit/);
  assert.throws(()=>validate(scene({skill:Array.from({length:300},()=>'x'.repeat(LIMITS.string))})),/Scene too large/);
});
test('limits can be configured: validate takes another set',async()=>{
  const {validate,LIMITS}=await import('../adapter.mjs');
  assert.throws(()=>validate(scene({duration:30}),{...LIMITS,duration:10}),/exceeds limits \(10s/);
  assert.equal(validate(scene({duration:900}),{...LIMITS,duration:1200}).duration,900);
});
test('formats and export sizes: 9:16, 1:1 and 16:9 at 720p, 1080p, 1440p and 4K; the proof stays 640x360',async()=>{
  const {validate,outputSize,exportPlan,LIMITS}=await import('../adapter.mjs');
  const size=(format,quality)=>outputSize({format,quality}).slice(0,2).join('x');
  assert.deepEqual(['720p','1080p','1440p','4k'].map(q=>size('vertical',q)),['720x1280','1080x1920','1440x2560','2160x3840']);
  assert.deepEqual(['720p','1080p','1440p','4k'].map(q=>size('horizontal',q)),['1280x720','1920x1080','2560x1440','3840x2160']);
  assert.deepEqual(['720p','1080p','1440p','4k'].map(q=>size('square',q)),['720x720','1080x1080','1440x1440','2160x2160']);
  assert.deepEqual(['720p','1080p','4k'].map(q=>size('proof',q)),['640x360','640x360','640x360']);
  assert.equal(size('vertical',undefined),'720x1280','a scene saved before export sizes keeps its size');
  assert.deepEqual(LIMITS.exportFps,[24,30,60]);
  for(const format of ['vertical','square','horizontal'])for(const quality of Object.keys(LIMITS.qualities))for(const fps of LIMITS.exportFps){
    const s=validate(scene({format,quality,fps,duration:10})),p=exportPlan(s);
    assert.equal(p.frames,fps*10);assert.equal(p.reason,'');assert.ok(p.width%2===0&&p.height%2===0,'H.264 needs even sizes');
    assert.ok(p.bitrate>=2e6&&p.bitrate<=80e6);
  }
  const rate=(format,quality,fps)=>exportPlan(scene({format,quality,fps})).bitrate;
  assert.equal(rate('horizontal','1080p',30),9953280);assert.equal(rate('horizontal','1080p',24),9953280);assert.equal(rate('horizontal','1080p',60),14929920);
  assert.ok(rate('horizontal','720p',30)<rate('horizontal','1080p',30)&&rate('horizontal','1080p',30)<rate('horizontal','1440p',30)&&rate('horizontal','1440p',30)<rate('horizontal','4k',30));
  assert.equal(exportPlan(scene({format:'horizontal',quality:'4k',fps:30})).codec,'avc1.640033');
  assert.equal(exportPlan(scene({format:'vertical',quality:'4k',fps:60})).codec,'avc1.640034','4K at 60 fps needs H.264 level 5.2');
  assert.equal(exportPlan(scene()).bitrate,12e6,'the proof keeps its bitrate');
  assert.throws(()=>validate(scene({format:'cinema'})));assert.throws(()=>validate(scene({format:'__proto__'})));assert.throws(()=>validate(scene({format:['vertical']})));
  assert.throws(()=>validate(scene({quality:'8k'})),/quality/);assert.throws(()=>validate(scene({quality:'constructor'})),/quality/);
});
test('an export the browser should not attempt says so, and names the render queue',async()=>{
  const {exportPlan,LIMITS}=await import('../adapter.mjs');
  assert.equal(exportPlan(scene({format:'horizontal',quality:'1080p',fps:30,duration:600})).reason,'','ten minutes of 1080p at 30 fps is inside the browser export');
  const no=exportPlan(scene({format:'horizontal',quality:'4k',fps:60,duration:600})).reason;
  assert.match(no,/server render queue/);assert.match(no,/not built yet/);assert.match(no,/3840×2160/);
  assert.match(exportPlan(scene({format:'horizontal',quality:'720p',fps:24,duration:60}),{...LIMITS,exportBytes:1e6}).reason,/limit is 1 MB/);
});
// A stand-in for the server's piece routes (webui/api/world_carmic_export.py): the same checks, in memory.
function server(map,{chunk=65536,tamper=null,missing=false}={}){
  const jobs=new Map(),seen=[],sha=b=>crypto.createHash('sha256').update(b).digest('hex');
  const nativeFetch=async(url,init={})=>{
    seen.push(url.pathname.replace('/assimilis/',''));
    if(url.pathname.endsWith('/api/file/raw')){const p=url.searchParams.get('path');return map.has(p)?new Response(map.get(p)):new Response('',{status:404});}
    if(url.pathname.endsWith('/api/world/carmic/export')){
      if(missing)return new Response('{"error":"not found"}',{status:404});
      const b=JSON.parse(init.body);assert.equal(b.session_id,'s');
      if(b.op==='new'){assert.equal(b.name,'export.mp4');const id='cexp-'+String(jobs.size).padStart(16,'0');jobs.set(id,{project:b.project,size:b.size,parts:[],hashes:[]});return Response.json({ok:true,id,chunk});}
      const job=jobs.get(b.id);if(!job)return new Response('{"error":"No such export"}',{status:404});
      if(b.op==='cancel'){jobs.delete(b.id);return Response.json({ok:true});}
      const all=Buffer.concat(job.parts),hashes=[];for(let at=0;at<all.length;at+=chunk)hashes.push(sha(all.subarray(at,at+chunk)));
      const digest=sha(Buffer.from(hashes.join('')));if(b.digest!==digest||b.pieces!==hashes.length)return new Response('{"error":"checksum differs"}',{status:400});
      let filename='export.mp4',n=0;while(map.has('carmic-projects/'+job.project+'/'+filename))filename='export-'+(++n)+'.mp4';
      map.set('carmic-projects/'+job.project+'/'+filename,tamper==='saved'?Buffer.concat([all.subarray(1),Buffer.from('x')]):all);jobs.delete(b.id);
      return Response.json({ok:true,filename,bytes:all.length,digest:tamper==='saved'?sha(Buffer.from('other')):digest});
    }
    if(url.pathname.endsWith('/api/world/carmic/export/chunk')){
      assert.equal(url.searchParams.get('session_id'),'s');const job=jobs.get(url.searchParams.get('id')),seq=+url.searchParams.get('seq'),bytes=Buffer.from(init.body);
      if(seq!==job.parts.length)return new Response('{"error":"out of order"}',{status:400});
      if(sha(bytes)!==url.searchParams.get('sha256'))return new Response('{"error":"did not arrive whole"}',{status:400});
      job.parts.push(bytes);return Response.json({ok:true,next:seq+1,bytes:bytes.length,sha256:tamper==='piece'?sha(Buffer.from('other')):sha(bytes)});
    }
    throw Error('unexpected '+url);
  };
  return {nativeFetch,seen,jobs};
}
const bridged=async s=>{const {bridge}=await import('../adapter.mjs');return bridge({sid:'s',base:'https://example.test/assimilis/',fence:()=>{},nativeFetch:s.nativeFetch,parse:JSON.parse,stringify:JSON.stringify,newScene:()=>({})});};
test('a long export goes to the server in ordered pieces and its checksum is compared at the end',async()=>{
  const {LIMITS}=await import('../adapter.mjs');
  const bytes=crypto.randomBytes(LIMITS.pieceUploadOver+70000),map=new Map(),s=server(map),f=await bridged(s),progress=[];
  const r=await f('/api/file/demo/export.mp4',{method:'PUT',body:new Blob([bytes],{type:'video/mp4'}),onProgress:(sent,total)=>progress.push([sent,total])});
  assert.equal(await r.text(),'export.mp4');assert.ok(Buffer.compare(map.get('carmic-projects/demo/export.mp4'),bytes)===0,'the server has the same bytes');
  const pieces=Math.ceil(bytes.length/65536);assert.equal(s.seen.filter(x=>x.endsWith('/export/chunk')).length,pieces);assert.equal(s.seen.filter(x=>x.endsWith('/workspace/upload')).length,0);
  assert.equal(progress.length,pieces);assert.deepEqual(progress.at(-1),[bytes.length,bytes.length]);assert.ok(progress.every((x,i)=>!i||x[0]>progress[i-1][0]),'progress only goes up');
  assert.equal(await(await f('/api/file/demo/export.mp4',{method:'PUT',body:new Blob([bytes])})).text(),'export-1.mp4','a second export never overwrites the first');
});
test('a piece or a saved file that reads back differently fails the export, and the upload is cancelled',async()=>{
  const {LIMITS}=await import('../adapter.mjs');const body=new Blob([crypto.randomBytes(LIMITS.pieceUploadOver+10)]);
  for(const tamper of ['piece','saved']){const s=server(new Map(),{tamper}),f=await bridged(s);await assert.rejects(f('/api/file/demo/export.mp4',{method:'PUT',body}),/readback mismatch/);if(tamper==='piece')assert.equal(s.jobs.size,0,'cancelled');}
});
test('a server that was not restarted for long exports says so; short exports keep the single upload',async()=>{
  const {LIMITS}=await import('../adapter.mjs');
  const s=server(new Map(),{missing:true}),f=await bridged(s);
  await assert.rejects(f('/api/file/demo/export.mp4',{method:'PUT',body:new Blob([crypto.randomBytes(LIMITS.pieceUploadOver+10)])}),/restarted/);
  const map=new Map(),seen=[],small=crypto.randomBytes(4096);
  const g=(await import('../adapter.mjs')).bridge({sid:'s',base:'https://example.test/assimilis/',fence:()=>{},parse:JSON.parse,stringify:JSON.stringify,newScene:()=>({}),nativeFetch:async(url,init)=>{seen.push(url.pathname);if(url.pathname.endsWith('/upload')){map.set('carmic-projects/demo/export.mp4',Buffer.from(await init.body.get('file').arrayBuffer()));return Response.json({filename:'export.mp4',extracted:false});}if(url.pathname.endsWith('/raw'))return new Response(map.get(url.searchParams.get('path')));throw Error('unexpected '+url);}});
  assert.equal(await(await g('/api/file/demo/export.mp4',{method:'PUT',body:new Blob([small])})).text(),'export.mp4');assert.deepEqual(seen.map(x=>x.split('/api/')[1]),['workspace/upload','file/raw']);
  // Only an export takes the piece route: any other large file still meets the single-upload limit.
  await assert.rejects(g('/api/file/demo/assets/big.png',{method:'PUT',body:new Blob([new Uint8Array(LIMITS.uploadBytes+1)])}),/Upload limit/);
  await assert.rejects(g('/api/file/demo/assets/export.mp4',{method:'PUT',body:new Blob([new Uint8Array(LIMITS.uploadBytes+1)])}),/Upload limit/);
});
test('a scene file over the limit is refused before anything is sent',async()=>{
  const {LIMITS}=await import('../adapter.mjs');let calls=0;
  const f=(await import('../adapter.mjs')).bridge({sid:'s',base:'https://example.test/assimilis/',fence:()=>{},nativeFetch:async()=>{calls++;return new Response('',{status:404});},parse:JSON.parse,stringify:()=>'x'.repeat(LIMITS.sceneFileBytes+1),newScene:()=>({})});
  await assert.rejects(f('/api/scene/demo',{method:'PUT',body:JSON.stringify(scene())}),/Scene file too large/);assert.equal(calls,0);
});
