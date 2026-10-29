const {test}=require('node:test');
const assert=require('node:assert/strict');
const mod=import('../build/src/lifecycle.mjs');
test('failed explicit save remains dirty and visible until verified retry',async()=>{
 const {createLifecycle}=await mod;let fail=true;const errors=[];
 const life=createLifecycle({write:async()=>{if(fail)throw Error('readback mismatch');},onError:e=>errors.push(e.message)});
 await assert.rejects(life.save('a',{}),/readback/);assert.equal(life.dirty,true);await assert.rejects(life.flush(),/readback/);
 fail=false;await life.save('a',{});await life.flush();assert.equal(life.dirty,false);assert.deepEqual(errors,['readback mismatch']);
});
const barrier=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
test('queued saves capture project and deep scene at request time; writes serialize',async()=>{
 const {createLifecycle}=await mod;const gate=barrier(),started=barrier(),writes=[];
 const life=createLifecycle({write:async(p,s)=>{writes.push([p,s]);if(writes.length===1){started.resolve();await gate.promise;}},deadlineMs:200});
 const scene={layers:[{x:1}]};life.changed('a',scene);const one=life.save('a',scene);await started.promise;
 scene.layers[0].x=2;life.changed('a',scene);const two=life.save('a',scene);scene.layers[0].x=99;
 assert.equal(life.dirty,true);assert.equal(writes.length,1);gate.resolve();await Promise.all([one,two]);
 assert.deepEqual(writes,[['a',{layers:[{x:1}]}],['a',{layers:[{x:2}]}]]);assert.equal(life.dirty,false);
});
