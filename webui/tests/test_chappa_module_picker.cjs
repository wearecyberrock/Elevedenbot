'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'../static');
const caseId='11111111-1111-4111-8111-111111111111';
async function fixture(run,tools){
 const posts=[];
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://fixture').pathname;
  if(p.startsWith('/api/assimilis/chappa/nose')){
   res.setHeader('Content-Type','application/json');
   if(req.method==='POST'){
    let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{const body=JSON.parse(raw);posts.push({action:p.split('/').pop(),body});res.end(JSON.stringify(p.endsWith('/report')?{ok:true,result:{scans:[]}}:{ok:false,error:'Isolated fixture: no lookup executed.'}));});return;
   }
   res.end(JSON.stringify({ok:true,available:true,tools,cases:[{id:caseId,title:'Module selector fixture',purpose:'self',permission:'Synthetic owned test fixture only.',targets:[],createdAt:'2026-11-04T00:00:00Z',revokedAt:null}],jobs:[],capabilities:[{id:'darkweb',name:'Indexed references',available:true,description:'Search references only; no verified incidents.'},{id:'email',name:'Email references',available:true,description:'Public references, not mailbox verification.'},{id:'file',name:'Photo EXIF',available:true},{id:'blocked',name:'Unreviewed external program',available:false,description:'Not approved.'}]}));return;
  }
  if(p.startsWith('/static/')){const f=path.resolve(root,p.slice(8));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)){res.writeHead(404).end();return;}res.setHeader('Content-Type',f.endsWith('.css')?'text/css':f.endsWith('.js')?'text/javascript':'application/octet-stream');res.end(fs.readFileSync(f));return;}
  res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><style>body{margin:0}#host{height:100dvh}</style><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/static/assimilis-chappa.css"><link rel="stylesheet" href="/static/assimilis-redeye.css"></head><body><main id="host" class="as-chappa"></main><script src="/static/assimilis-chappa.js"></script><script src="/static/assimilis-chappa-osint.js"></script><script>AssimilisChappaOSINT.mount(document.querySelector("#host"))</script></body></html>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage();await page.setViewport({width:414,height:896});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForSelector('[data-case-select] option[value="'+caseId+'"]');await run(page,posts);assert.deepEqual(errors,[]);}finally{await browser.close();await new Promise(r=>server.close(r));}
}
test('Built-in module selector sends the same explicit module in single and batch requests, without execution on selection',async()=>{
 await fixture(async(page,posts)=>{
  await page.waitForSelector('[data-lookup-module] option[value=darkweb]');
  assert.equal(await page.$('[data-lookup-module] option[value=file]'),null,'file analysis stays in authorized uploads');
  assert.equal(await page.$('[data-lookup-module] option[value=blocked]'),null,'unavailable external tools are not runnable');
  await page.select('[data-lookup-module]','darkweb');
  assert.match(await page.$eval('[data-module-help]',n=>n.textContent),/Search references only/);
  assert.equal(posts.filter(p=>p.action!=='report').length,0);
  await page.type('[data-fuse-target]','fixture_subject');await page.click('[data-fuse-run]');
  await page.waitForFunction(()=>document.querySelector('.os-status').textContent.includes('Isolated fixture'));
  assert.deepEqual(posts.find(p=>p.action==='investigate').body,{caseId,target:'fixture_subject',type:'darkweb',toolId:'nose'});
  await page.click('.gre-fuse-many>summary');await page.type('[data-fuse-list]','fixture_one\nfixture_two');await page.click('[data-fuse-run-all]');
  await new Promise(r=>setTimeout(r,100));
  assert.deepEqual(posts.find(p=>p.action==='investigateMany').body,{caseId,targets:['fixture_one','fixture_two'],type:'darkweb',toolId:'nose'});
  assert.equal(await page.$eval('[data-lookup-module]',n=>n.value),'darkweb');
  assert.equal(await page.$$eval('[data-tool-id]',es=>es.map(e=>e.dataset.toolId)).then(x=>x.join(',')),'nose','older overview is Nose only');
 });
});
const tools=[{id:'nose',name:'Nose',description:'Built-in public references',available:true,targetTypes:['auto','person','domain','email'],version:'built-in',license:'Local'},{id:'subfinder',name:'Subfinder',description:'Passive subdomain discovery',available:true,targetTypes:['domain'],version:'fixture-version',license:'MIT',category:'Infrastructure'},{id:'sherlock',name:'Sherlock',description:'Username discovery',available:false,targetTypes:['person'],reason:'Adapter not approved'}];
test('Changing tools keeps keyboard focus on selection and supported target type through filtering',async()=>{
 await fixture(async(page)=>{
  await page.click('[data-testid=tool-drawer-trigger]');
  await page.waitForFunction(()=>document.querySelector('.gre-tool-browser').getBoundingClientRect().x>=-1);
  await page.focus('[data-tool-id=subfinder]');await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.toolId),'subfinder');
  await page.select('[data-tool-target-type]','domain');await page.type('[data-tool-search]','discovery');
  assert.equal(await page.$eval('[data-tool-target-type]',n=>n.value),'domain');
 },tools);
});
test('CSV imports only the declared target column and previews a deduplicated batch without running',async()=>{
 await fixture(async(page,posts)=>{
  await page.click('.gre-fuse-many>summary');
  await page.$eval('[data-fuse-csv]',input=>{const dt=new DataTransfer();dt.items.add(new File(['target,notes\nalpha.example,"owned, written permission"\nbeta.example,owned\nalpha.example,duplicate'], 'targets.csv',{type:'text/csv'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>document.querySelector('[data-fuse-list]').value.includes('alpha.example'));
  assert.equal(await page.$eval('[data-fuse-list]',n=>n.value),'alpha.example\nbeta.example');
  assert.deepEqual(await page.$$eval('[data-batch-preview] li',es=>es.map(e=>e.textContent)),['alpha.example','beta.example']);
  assert.equal(posts.filter(p=>p.action!=='report').length,0);
 });
});
test('Real tools browser filters metadata, disables unavailable tools and retains selection for single and batch',async()=>{
 await fixture(async(page,posts)=>{
  await page.waitForSelector('[data-tool-id=subfinder]',{timeout:3000});
  assert.equal(await page.$eval('[data-tool-id=sherlock]',n=>n.disabled),true);
  assert.match(await page.$eval('[data-tool-list]',n=>n.textContent),/Adapter not approved/);
  await page.click('[data-testid=tool-drawer-trigger]');
  await page.waitForFunction(()=>document.querySelector('.gre-tool-browser').getBoundingClientRect().x>=-1);
  await page.type('[data-tool-search]','subdomain');
  assert.equal(await page.$('[data-tool-id=nose]'),null);
  await page.click('[data-tool-id=subfinder]');
  await page.keyboard.press('Escape');
  assert.match(await page.$eval('[data-tool-inspector]',n=>n.textContent),/fixture-version.*MIT/s);
  assert.equal(await page.$eval('[data-lookup-module]',n=>n.closest('label').hidden),true);
  assert.equal(posts.filter(p=>p.action!=='report').length,0);
  await page.type('[data-fuse-target]','owned.example');await page.click('[data-fuse-run]');
  await page.waitForFunction(()=>document.querySelector('.os-status').textContent.includes('Isolated fixture'));
  assert.deepEqual(posts.find(p=>p.action==='investigate').body,{caseId,target:'owned.example',type:'domain',toolId:'subfinder'});
  await page.click('.gre-fuse-many>summary');await page.type('[data-fuse-list]','one.example\ntwo.example');await page.click('[data-fuse-run-all]');
  await new Promise(r=>setTimeout(r,100));
  assert.deepEqual(posts.find(p=>p.action==='investigateMany').body,{caseId,targets:['one.example','two.example'],type:'domain',toolId:'subfinder'});
  assert.equal(await page.$eval('[data-tool-id=subfinder]',n=>n.getAttribute('aria-pressed')),'true');
 },tools);
});
test('Hybrid composer supports cmd: direct tool execution, natural-language AI target extraction and comma-separated batch popup',async()=>{
 await fixture(async(page,posts)=>{
  await page.type('[data-fuse-target]','cmd: subfinder direct.example');
  assert.equal(await page.$eval('[data-input-mode-badge]',n=>n.dataset.mode),'cmd');
  await page.click('[data-fuse-run]');
  await new Promise(r=>setTimeout(r,80));
  assert.deepEqual(posts.find(p=>p.action==='investigate').body,{caseId,target:'direct.example',type:'domain',toolId:'subfinder'});
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().right<=innerWidth+1,{timeout:3000});
  await page.click('button[title="Close Visual Inspector (Esc)"]');
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().left>=innerWidth-1);
  await page.$eval('[data-fuse-target]',n=>{n.value='';n.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.type('[data-fuse-target]','scan shakirrussel21@gmail.com, @agentshak.exe using nose');
  assert.equal(await page.$eval('[data-input-mode-badge]',n=>n.dataset.mode),'ai');
  await page.click('[data-fuse-run]');
  await new Promise(r=>setTimeout(r,80));
  assert.deepEqual(posts.find(p=>p.action==='investigateMany').body,{caseId,targets:['shakirrussel21@gmail.com','@agentshak.exe'],type:'auto',toolId:'nose'});
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().right<=innerWidth+1,{timeout:3000});
  await page.click('button[title="Close Visual Inspector (Esc)"]');
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().left>=innerWidth-1);
  await page.click('.gre-fuse-many>summary');
  await page.type('[data-fuse-list]','first.example, second.example, first.example');
  assert.deepEqual(await page.$$eval('[data-batch-preview] li',es=>es.map(e=>e.textContent)),['first.example','second.example']);
 },tools);
});
test('Full 219-tool HackingTool TUI catalog, Chappa-loaded Assimilis Chat and Relationships Entity Graph operate end-to-end',async()=>{
 await fixture(async(page,posts)=>{
  assert.equal(await page.$$eval('[data-catalog-tool]',es=>es.length),219,'all 219 Z4nzu/hackingtool v2 TUI tools are loaded in the left sidebar');
  await page.click('[data-testid=tool-drawer-trigger]');
  await page.waitForFunction(()=>document.querySelector('.gre-tool-browser').getBoundingClientRect().x>=-1);
  await page.click('[data-catalog-tool="information_gathering.Subfinder"]');
  await page.click('.gre-tool-browser .gre-batch-modal-head button');
  if(!await page.$eval('.gre-intel-panel',n=>n.classList.contains('open')))await page.click('[data-testid=inspector-toggle]');
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().right<=innerWidth+1,{timeout:3000});
  assert.match(await page.$eval('[data-terminal-screen]',n=>n.textContent),/Subfinder.*projectdiscovery\/subfinder/s);
  assert.match(await page.$eval('[data-assimilis-chat-panel]',n=>n.textContent),/chappa-osint \+ hackingtool \(219\)/);
  await page.type('[data-ai-chat-input]','Which HackingTool modules should I chain next?');
  await page.click('[data-ai-chat-send]');
  await page.waitForFunction(()=>document.querySelectorAll('.gre-ai-msg-user').length>=1,{timeout:3000});
  assert.match(await page.$eval('[data-assimilis-chat-panel]',n=>n.textContent),/HackingTool/i);
  await page.click('[data-gre-tab=graph]');
  assert.equal(await page.$eval('[data-gre-tab=graph]',n=>n.getAttribute('aria-selected')),'true');
  assert.ok(await page.$('.gre-graph-svg circle'),'Relationships tab renders the SVG entity connection graph');
 },tools);
});
