const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../static/messages.js'),'utf8');
const prefix=src.slice(src.indexOf('async function send(){'),src.indexOf('  _sendInProgress = true;',src.indexOf('async function send(){')))+'}\nsend';
for(const locked of [true,false])test('display command bypasses inflight lock '+locked,async()=>{
 let calls=0,queued=0;const input={value:'/reasoning show'};
 const c={_sendInProgress:locked,_sendInProgressSid:'owner',_normalizeGoalContinuationId:()=>'',_composerTextWithPendingSelections:()=>input.value,_chatPayloadModelState:()=>({}),S:{session:{session_id:'owner'},pendingFiles:[]},parseCommand:()=>({name:'reasoning',args:'show'}),COMMANDS:[{name:'reasoning',fn:async()=>calls++}],$:()=>input,autoResize:()=>{},queueSessionMessage:()=>queued++,_clearComposerAfterQueuedSelectionSend:()=>{},renderTray:()=>{},updateQueueBadge:()=>{},showToast:()=>{}};
 await vm.runInNewContext(prefix,c)();assert.equal(calls,1);assert.equal(queued,0);assert.equal(input.value,'');assert.equal(c._sendInProgress,locked);
});
