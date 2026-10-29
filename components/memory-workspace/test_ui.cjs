'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('hub reads scoped actual notes and coordination, handles absent snapshot',async()=>{
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.value='';}
  append(...xs){this.children.push(...xs);}replaceChildren(...xs){this.children=xs;}
  setAttribute(){}addEventListener(){}showModal(){}focus(){}close(){}remove(){}
  querySelectorAll(tag){return flatten(this).filter(n=>n.tag===tag);}
 }
 const flatten=n=>[n,...n.children.flatMap(flatten)],body=new Element('body'),requests=[];
 const files={'.assimilis-memory/index.json':JSON.stringify({version:1,producer:'assimilis-memory',notes:[{path:'.assimilis-memory/notes/a.md'}]}),'.assimilis-system-map/graph.json':JSON.stringify({nodes:[]}),'.assimilis-memory/notes/a.md':'ACTUAL WORKSPACE TEXT','.assimilis-memory/coordination.json':JSON.stringify({version:1,producer:'assimilis-memory',captured_at:'fixture',tasks:[{id:'T-001',status:'review',priority:'normal',owner:'assimilis'}]})};
 const context={window:{},S:{session:{session_id:'owner-fixture'}},document:{baseURI:'http://localhost/',body,createElement:tag=>new Element(tag)},URL,URLSearchParams,setInterval:()=>1,clearInterval:()=>{},fetch:async url=>{requests.push(String(url));const content=files[url.searchParams.get('path')];return {status:content===undefined?404:200,ok:content!==undefined,json:async()=>({content})};}};
 vm.runInNewContext(fs.readFileSync('/opt/assimilis/webui/static/assimilis-memory.js','utf8'),context);
 context.window.AssimilisMemory.open();
 const click=view=>flatten(body).find(n=>n.dataset.memoryView===view).onclick();
 const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
 click('notes');await settle();assert.ok(flatten(body).some(n=>n.textContent==='ACTUAL WORKSPACE TEXT'));
 const input=flatten(body).find(n=>n.tag==='input');input.value='absent';input.oninput();assert.ok(!flatten(body).some(n=>n.textContent==='ACTUAL WORKSPACE TEXT'));
 click('coordination');await settle();assert.ok(flatten(body).some(n=>n.textContent.includes('T-001 · review')));
 assert.ok(requests.every(u=>new URL(u).searchParams.get('session_id')==='owner-fixture'));
 delete files['.assimilis-memory/coordination.json'];click('coordination');await settle();assert.ok(flatten(body).some(n=>n.textContent.includes('No scoped Coordination snapshot')));
});
