const {test}=require('node:test');const assert=require('node:assert/strict');
test('built-in particle ranges and path timing arrays round-trip, but keyframe times stay numeric',async()=>{
 const {validate}=await import('../adapter.mjs');const scene={duration:2,fps:12,format:'proof',camera:{keys:[]},layers:[{id:'snow',type:'particles',size:[6,14],keys:[]},{id:'path',type:'group',path:{pts:[0,0,100,100],t:[0,2]},keys:[{t:0,x:0},{t:2,x:100}]}]};
 assert.equal(validate(scene),scene);
 assert.throws(()=>validate({...scene,layers:[{id:'bad',type:'text',size:[6,14]}]}));
 assert.throws(()=>validate({...scene,layers:[{id:'bad',keys:[{t:[0,2]}]}]}));
 assert.throws(()=>validate({...scene,layers:[{id:'bad',path:{t:[0,'x']}}]}));
});
test('a session invalidated while consuming a response body cannot complete a read',async()=>{
 const {bridge}=await import('../adapter.mjs');let alive=true;
 const f=bridge({sid:'s',base:'https://example.test/assimilis/',fence:()=>{if(!alive)throw Error('revoked');},nativeFetch:async()=>({ok:true,status:200,json:async()=>{alive=false;return{content:'[]'};}}),parse:JSON.parse,stringify:JSON.stringify,newScene:()=>({})});
 await assert.rejects(f('/api/list'),/revoked/);
});
test('a raw asset body invalidated during decoding is rejected',async()=>{
 const {bridge}=await import('../adapter.mjs');let alive=true;
 const f=bridge({sid:'s',base:'https://example.test/assimilis/',fence:()=>{if(!alive)throw Error('revoked');},nativeFetch:async()=>({ok:true,status:200,blob:async()=>{alive=false;return new Blob(['bytes']);}}),parse:JSON.parse,stringify:JSON.stringify,newScene:()=>({})});
 const r=await f('/projects/demo/assets/panel.png');await assert.rejects(r.blob(),/revoked/);
});
