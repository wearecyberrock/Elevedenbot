const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../static/messages.js'),'utf8');
const start=source.indexOf("      if(text.startsWith('/')&&!literalSlash){",source.indexOf('Busy-control slash commands must be intercepted'));
const end=source.indexOf('    const defaultMessageMode=',start);
const block=source.slice(start,end);
for(const args of ['show','hide',''])test('reasoning '+args+' executes immediately while busy',async()=>{
 let called=0;const input={value:'/reasoning '+args};
 const context={text:input.value,literalSlash:false,parseCommand:()=>({name:'reasoning',args}),COMMANDS:[{name:'reasoning',fn:async a=>{assert.equal(a,args);called++;}}],$:()=>input,autoResize:()=>{}};
 await vm.runInNewContext('(async()=>{'+block+'})()',context);
 assert.equal(called,1,'display command must run instead of falling through to queue');assert.equal(input.value,'');
});
test('ordinary slash prompts still follow existing busy routing',async()=>{
 let called=0;const input={value:'/custom prompt'};
 await vm.runInNewContext('(async()=>{'+block+'})()',{text:input.value,literalSlash:false,parseCommand:()=>({name:'custom',args:'prompt'}),COMMANDS:[{name:'custom',fn:()=>called++}],$:()=>input,autoResize:()=>{}});
 assert.equal(called,0);assert.equal(input.value,'/custom prompt');
});
