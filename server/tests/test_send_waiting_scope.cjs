'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../static/messages.js'),'utf8');
function harness(text){
  const composer={value:text};
  const ctx=vm.createContext({console,
    document:{addEventListener(){},getElementById(){return null},querySelector(){return null}},
    window:{addEventListener(){}},
    S:{pendingFiles:[]}, $:()=>composer,
    _pendingSelections:[],_flushSelectionBlocksToComposer(){},
    _takeRestoredDraftGoalContinuationId(){return '';},
    _clearStaleBusyStateBeforeSend(){throw new Error('REACHED_SEND_ADMISSION');}
  });
  vm.runInContext(source,ctx);
  vm.runInContext('_clearStaleBusyStateBeforeSend=()=>{throw new Error("REACHED_SEND_ADMISSION")}',ctx);
  return ctx;
}
test('real send reaches admission without a stream-local helper ReferenceError',async()=>{
  const ctx=harness('dashboard send regression');
  await assert.rejects(vm.runInContext('send()',ctx),/REACHED_SEND_ADMISSION/);
  assert.equal(vm.runInContext('_sendInProgress',ctx),false,'send lock is released');
});
test('declared assimilation and ordinary sends choose their waiting word',async()=>{
  const ctx=harness('assimilate(example)');
  await assert.rejects(vm.runInContext('send()',ctx),/REACHED_SEND_ADMISSION/);
  assert.equal(vm.runInContext('_waitingWord()',ctx),'Assimilating…');
  assert.equal(vm.runInContext('_isAssimilationTurn("`assimilate(example)`")',ctx),false);
});
