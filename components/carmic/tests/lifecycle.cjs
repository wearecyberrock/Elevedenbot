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
// The save deadline (found 2026-11-21: a save that landed after it wiped the error while the editor went on refusing).
const tick=ms=>new Promise(r=>setTimeout(r,ms));
test('a save that lands after its deadline is accepted, and saving works again',async()=>{
 const {createLifecycle}=await mod;const gate=barrier(),writes=[],errors=[];let said=0;
 const life=createLifecycle({write:async(p,s)=>{writes.push(s);if(writes.length===1)await gate.promise;},deadlineMs:40,sliceMs:10,debounceMs:5,onError:e=>errors.push(e.message),onSaved:()=>said++});
 await assert.rejects(life.save('a',{n:1}),/Save deadline exceeded/);
 // Still in flight: every way of saving refuses, says why, and nothing says "Saved".
 assert.equal(life.paused,true);assert.equal(said,0);assert.match(life.error.message,/Save deadline exceeded/);
 assert.throws(()=>life.save('a',{n:2}),/Save deadline exceeded/);assert.throws(()=>life.changed('a',{n:3}),/Save deadline exceeded/);
 await assert.rejects(life.flush(),/Save deadline exceeded/);await assert.rejects(life.exclusive('edit',async()=>{}),/Save deadline exceeded/);
 assert.equal(life.dirty,true);assert.equal(writes.length,1,'no second write starts while the first is in flight');
 gate.resolve();await tick(0);
 // It landed: saving is open, the error is gone, and the change made meanwhile is saved without being asked again.
 assert.equal(life.paused,false);assert.equal(life.error,null);assert.equal(said,1);assert.equal(life.dirty,true);
 await tick(30);await life.flush();
 assert.deepEqual(writes,[{n:1},{n:3}]);assert.equal(life.dirty,false);assert.equal(said,2);
 await life.save('a',{n:4});assert.deepEqual(writes.at(-1),{n:4});assert.equal(life.dirty,false);
 assert.ok(errors.length>=1&&errors.every(m=>/Save deadline exceeded/.test(m)));
});
test('a save queued behind an overdue one is kept and written once it lands',async()=>{
 const {createLifecycle}=await mod;const gate=barrier(),writes=[];
 const life=createLifecycle({write:async(p,s)=>{writes.push(s);if(writes.length===1)await gate.promise;},deadlineMs:40,sliceMs:10,debounceMs:5});
 const one=life.save('a',{n:1}),two=life.save('a',{n:2});
 await assert.rejects(one,/Save deadline exceeded/);await assert.rejects(two,/Save deadline exceeded/);
 assert.equal(writes.length,1);gate.resolve();await tick(30);await life.flush();
 assert.deepEqual(writes,[{n:1},{n:2}]);assert.equal(life.dirty,false);
});
test('a save that fails after its deadline shows its own error, and a retry works',async()=>{
 const {createLifecycle}=await mod;const gate=barrier(),errors=[];let calls=0,said=0;
 const life=createLifecycle({write:async()=>{if(++calls===1){await gate.promise;throw Error('readback mismatch');}},deadlineMs:40,sliceMs:10,onError:e=>errors.push(e.message),onSaved:()=>said++});
 await assert.rejects(life.save('a',{}),/Save deadline exceeded/);
 gate.resolve();await tick(0);
 assert.equal(life.paused,false);assert.match(life.error.message,/readback mismatch/);assert.equal(errors.at(-1),'readback mismatch');
 assert.equal(life.dirty,true);assert.equal(said,0);await assert.rejects(life.flush(),/readback mismatch/);
 await life.save('a',{});await life.flush();assert.equal(life.dirty,false);assert.equal(life.error,null);assert.equal(said,1);
});
test('a save that never lands keeps refusing and keeps its message',async()=>{
 const {createLifecycle}=await mod;let said=0;
 const life=createLifecycle({write:()=>new Promise(()=>{}),deadlineMs:20,sliceMs:10,onSaved:()=>said++});
 await assert.rejects(life.save('a',{}),/Save deadline exceeded/);await tick(60);
 assert.equal(life.paused,true);assert.match(life.error.message,/reopen the editor/);assert.equal(life.dirty,true);assert.equal(said,0);
 assert.throws(()=>life.save('a',{}),/Save deadline exceeded/);
});
// A clock the test moves by hand. advance() is a page that could not run for that long: every timer already due
// fires once when it wakes, and a timer set while waking counts from the new time.
function clock(){
 let now=0,seq=0;const due=new Map();
 return {timers:{setTimeout(fn,ms){due.set(++seq,{at:now+ms,fn});return seq;},clearTimeout(id){due.delete(id);}},
  async advance(ms){now+=ms;for(const [id,t] of [...due])if(t.at<=now&&due.has(id)){due.delete(id);t.fn();}for(let i=0;i<20;i++)await Promise.resolve();}};
}
test('time the page was blocked does not use up the deadline; time it could run does',async()=>{
 const {createLifecycle}=await mod;const c=clock(),gate=barrier();
 const life=createLifecycle({write:()=>gate.promise,deadlineMs:15000,timers:c.timers});
 let result='pending';const one=life.save('a',{}).then(()=>result='saved',e=>result=e.message);
 await c.advance(100);await c.advance(18000); // the page is blocked for 18 seconds, as when the first text layer was drawn
 assert.equal(result,'pending');assert.equal(life.paused,false);
 gate.resolve();await one;assert.equal(result,'saved');assert.equal(life.dirty,false);
 const never=createLifecycle({write:()=>new Promise(()=>{}),deadlineMs:15000,timers:c.timers});
 let second='pending';never.save('a',{}).then(()=>second='saved',e=>second=e.message);
 await c.advance(0); // the write has started
 for(let i=0;i<14;i++)await c.advance(1000);
 assert.equal(second,'pending');await c.advance(1000);assert.match(second,/Save deadline exceeded/);assert.equal(never.paused,true);
});
