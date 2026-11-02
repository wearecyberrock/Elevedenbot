const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'..');
test('Main chat shows Assimilis memory while the agent thinks and turns remember blocks into a Memory note',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1']});
 try{
  const page=await browser.newPage();await page.setViewport({width:390,height:800});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{
   const u=new URL(r.url());
   if(u.hostname!=='chat.test')return r.abort();
   if(u.pathname==='/assimilis/')return r.respond({status:200,contentType:'text/html',body:'<html class="dark"><head><link rel="stylesheet" href="static/style.css"><link rel="stylesheet" href="static/assimilis-thinking.css"><script>window.S={session:{session_id:"s1"}}</script><script src="static/assimilis-thinking.js"></script></head><body><div id="msgInner"><div id="liveAssistantTurn"><div class="assistant-segment">Working…</div></div></div></body></html>'});
   if(u.pathname.startsWith('/assimilis/static/')){
    const f=path.join(root,'static',path.basename(u.pathname));
    if(fs.existsSync(f))return r.respond({status:200,contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(f)});
   }
   return r.respond({status:404,body:''});
  });
  await page.goto('https://chat.test/assimilis/');
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('assimilis:memory',{detail:{session_id:'s1',count:3}})));
  const strip=await page.$eval('#liveAssistantTurn > .as-memory-live',n=>({text:n.textContent,href:n.querySelector('a').getAttribute('href'),role:n.getAttribute('role')}));
  assert.match(strip.text,/Memory.*Retrieving · Compacting · Assimilating.*used 3 remembered facts/);
  assert.equal(strip.href,'/wahgwan#memory');assert.equal(strip.role,'status');
  // Notes recalled from the vault are named apart from kept facts.
  for(const [detail,expect] of [[{count:1,notes:2},'used 1 remembered fact and 2 notes'],[{count:0,notes:1},'used 1 note']]){
   await page.evaluate(d=>window.dispatchEvent(new CustomEvent('assimilis:memory',{detail:{session_id:'s1',...d}})),detail);
   assert.match(await page.$eval('#liveAssistantTurn > .as-memory-live .as-memory-live-detail',n=>n.textContent),new RegExp('^'+expect+'$'));
  }
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('assimilis:memory',{detail:{session_id:'s1',count:3}})));
  // The chat re-renders the live turn while streaming: the strip comes back.
  await page.evaluate(()=>{document.getElementById('liveAssistantTurn').innerHTML='<div class="assistant-segment">More…</div>';});
  await page.waitForSelector('#liveAssistantTurn > .as-memory-live',{timeout:2000});
  // Another session's event is not shown here (the bridge already filters, the add-on keys by session).
  await page.evaluate(()=>{window.S.session.session_id='s2';});
  await new Promise(r=>setTimeout(r,3600));
  await page.evaluate(()=>{document.getElementById('liveAssistantTurn').innerHTML='';window.S.session.session_id='s1';});
  await new Promise(r=>setTimeout(r,500));
  assert.equal(await page.$('#liveAssistantTurn > .as-memory-live'),null,'the strip belongs to one live turn only');
  // A settled reply with a remember block (as the markdown renderer writes it).
  await page.evaluate(()=>{const m=document.createElement('div');m.className='msg-body';
   m.innerHTML='<p>Done.</p><div class="pre-header">remember</div><pre><code class="language-remember">Invoices go out in JMD #always #billing\nwhy: clients pay locally\n- We open at 9 #hours\nx</code></pre>';
   document.getElementById('msgInner').append(m);});
  await page.waitForSelector('.as-remember-note');
  const note=await page.$eval('.as-remember-note',n=>({items:[...n.querySelectorAll('li')].map(li=>li.textContent),always:!!n.querySelector('.as-remember-tag.always'),link:n.querySelector('a').getAttribute('href')}));
  assert.deepEqual(note.items,['Invoices go out in JMD #always #billingWhy: clients pay locally','We open at 9 #hours'],'a why: line is the reason for the fact above, not a fact');
  assert.equal(note.always,true);assert.equal(note.link,'/wahgwan#memory');
  const hidden=await page.$$eval('.as-remember-src',ns=>ns.map(n=>getComputedStyle(n).display));
  assert.deepEqual(hidden,['none','none'],'the raw block and its header are hidden');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no sideways scroll on a phone');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
