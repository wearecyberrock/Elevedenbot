// Carmic's launcher: what the page gives the editor's frame (window.AssimilisCarmic).
//
// Assimilis V2 (2026-11-23): V1's test read /opt/assimilis/webui/static/assimilis-carmic.js, a launcher file that was
// only ever on the old server and is in no branch of this repository; since 2026-11-21 the launcher is the World's own
// code (static/assimilis-notes.js, "Carmic Studio: native workspace wrapper"). This runs that block as it is written
// (cut out of the script, nothing rewritten) and checks the same things: a callable launcher that hands the editor
// its lease, refuses a frame that is not Carmic's, and never reads or writes the chat draft.
//   node --test server/tests/test_assimilis_carmic.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','static','assimilis-notes.js'),'utf8');
const from=source.indexOf('// ---- Carmic Studio: native workspace wrapper');
const endMark='window.AssimilisCarmic = Object.freeze({ claimEditor: carmicClaimEditor, prepareClose: carmicPrepareClose });';
const to=source.indexOf(endMark,from);
const block=source.slice(from,to+endMark.length);

function world(){
  const frames={};
  const ctx={window:{},conv:{sessionId:'s'},draftReads:0,
    document:{getElementById:(id)=>{if(id==='msg'){ctx.draftReads+=1;return {value:'Preserved draft'};}return frames[id]||null;}},
    frames,AbortController};
  ctx.activeConversation=()=>ctx.conv;ctx.conversationObjects=()=>[ctx.conv];
  // The lease itself is made by carmicInit (covered in tests/test_world_carmic_lease.py); here it is set directly.
  vm.runInNewContext(block+'\nthis.setLease=(l)=>{carmicLease=l;};this.lease=()=>carmicLease;',ctx);
  return ctx;
}
const lease=(objId,sid)=>({objId,sid,generation:1,abort:new AbortController(),revoked:false});

test('the launcher block is found in the World script',()=>{
  assert.ok(from>0&&to>from,'the Carmic Studio block is in static/assimilis-notes.js');
});
test('launcher exports callable claimEditor and prepareClose without touching the draft',async()=>{
  const ctx=world();
  assert.equal(typeof ctx.window.AssimilisCarmic.claimEditor,'function');
  assert.equal(typeof ctx.window.AssimilisCarmic.prepareClose,'function');
  assert.ok(Object.isFrozen(ctx.window.AssimilisCarmic));
  assert.equal(await ctx.window.AssimilisCarmic.prepareClose(),true,'nothing open: closing is allowed');
  assert.equal(ctx.draftReads,0);
});
test('only Carmic\'s own frame, in the leased session, gets the editor lease',()=>{
  const ctx=world(),frame={contentWindow:{}};
  assert.throws(()=>ctx.window.AssimilisCarmic.claimEditor(frame.contentWindow,'s'),/Open Carmic through its owner workspace tool/);
  ctx.frames['carmic-frame-X']=frame;ctx.setLease(lease('X','s'));
  assert.throws(()=>ctx.window.AssimilisCarmic.claimEditor({},'s'),/Open Carmic through its owner workspace tool/);
  assert.throws(()=>ctx.window.AssimilisCarmic.claimEditor(frame.contentWindow,'other'),/Open Carmic through its owner workspace tool/);
  const handle=ctx.window.AssimilisCarmic.claimEditor(frame.contentWindow,'s');
  assert.equal(handle.generation,1);assert.equal(handle.signal.aborted,false);handle.check();
  ctx.conv.sessionId='away';
  assert.throws(()=>handle.check(),/Workspace session changed/);
  assert.equal(handle.signal.aborted,true);
  ctx.conv.sessionId='s';
  assert.throws(()=>handle.check(),/Editor lease revoked/,'a revoked lease stays revoked');
  assert.equal(ctx.draftReads,0);
});
test('closing waits for the editor\'s confirmed save, then revokes the lease',async()=>{
  const ctx=world();let finish;
  const frame={contentWindow:{CarmicEditor:{prepareClose:()=>new Promise((r)=>{finish=r;})}}};
  ctx.frames['carmic-frame-X']=frame;ctx.setLease(lease('X','s'));
  const handle=ctx.window.AssimilisCarmic.claimEditor(frame.contentWindow,'s');
  let closed=false;const closing=ctx.window.AssimilisCarmic.prepareClose().then((v)=>{closed=v;});
  await Promise.resolve();assert.equal(closed,false);assert.equal(handle.signal.aborted,false);
  finish();await closing;
  assert.equal(closed,true);assert.equal(handle.signal.aborted,true);assert.equal(ctx.lease(),null);
  frame.contentWindow.CarmicEditor={prepareClose:async()=>{throw Error('save rejected');}};
  ctx.setLease(lease('X','s'));
  await assert.rejects(ctx.window.AssimilisCarmic.prepareClose(),/save rejected/);
  assert.notEqual(ctx.lease(),null,'a save that failed keeps the editor open');
});
