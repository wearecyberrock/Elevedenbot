// Assimilis Chappa mode: animated title, three sides, honest states, Sekki cases with owner-approved fixes.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const stat=path.resolve(__dirname,'../static');
const CASES=[
 {case_id:'SK-0001',title:'Firewall is off',status:'in_progress',priority:'high',category:'firewall',mitre:[{id:'T1562.004',name:'Disable or Modify System Firewall',tactic:'Defense Evasion'}],
  findings:[{finding_id:'sk-firewall-off',title:'The firewall (UFW) is off',description:'d',severity:'high',status:'new',evidence:{}}],
  triage:{verdict:'unsettled',summary:'The firewall is off, so every public service is reachable.',risk:'Anything listening is exposed.',advice:['Turn it on'],mode:'limited'},timeline:[],
  actions:[{id:7,kind:'enable_firewall',label:'Turn the firewall on (allow SSH, web and expected ports)',commands:[['ufw','allow','22'],['ufw','--force','enable']],status:'proposed',finding_id:'sk-firewall-off',result:null}]},
 {case_id:'SK-0002',title:'Services open to the internet',status:'new',priority:'medium',category:'exposure',mitre:[],
  findings:[{finding_id:'sk-port-631',title:'Port 631 open to the internet (CUPS printing (not needed on a server))',description:'d',severity:'medium',status:'new',evidence:{port:631}}],
  triage:null,timeline:[],actions:[{id:8,kind:'accept_port',label:'Expected: mark port 631 as normal',commands:[],status:'proposed',finding_id:'sk-port-631',result:null}]},
 {case_id:'SK-0003',title:'SSH password guessing',status:'resolved',priority:'medium',category:'bruteforce',mitre:[],findings:[],triage:null,timeline:[],actions:[]}];
const REQUESTS=[{id:2,text:'Who signed in over SSH today?',source:'whatsapp',mode:'full',model:'gpt-6.1-sol',status:'done',answer:'Only you.',created_at:'2026-11-03T23:40:00',finished_at:'2026-11-03T23:41:00'}];
const ABILITIES=[{id:'watch_tls',name:'Certificate watch',group:'sensors',desc:'Read own TLS',live:true,on:true},{id:'feeds',name:'External feeds',group:'intel',desc:'Optional',live:false,on:false,needs:'Not connected'}];
const LIVE={abilities:ABILITIES,available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:'2026-11-04T02:00:00+00:00',engine:true,cases:CASES,tools_mode:'limited',control_until:null,model:{name:'gpt-6.1-sol',provider:'openai-codex'},schedule:['02:00','12:00','17:00'],requests:REQUESTS};
async function fixture({reduced=false,sekki=LIVE,width=1280,shell=false,light=false,nose=null}={},fn){
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:800});
  if(reduced)await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const calls=[];await page.setRequestInterception(true);
  page.on('request',r=>{const u=new URL(r.url());calls.push(u.pathname+' '+r.method()+(r.postData()?' '+r.postData():''));
   if(nose&&['blob:','data:'].includes(u.protocol))return r.continue();
   if(nose&&u.origin!=='https://chappa.test')return r.abort();
   if(nose?.boundaryFailure&&u.pathname.endsWith('/countries.json'))return r.respond({status:503,body:'Fixture boundary failure'});
   if(nose&&u.pathname.startsWith('/assimilis/static/')){const file=path.resolve(stat,u.pathname.slice('/assimilis/static/'.length));if(!file.startsWith(stat+path.sep)||!fs.existsSync(file))return r.respond({status:404,body:''});return r.respond({status:200,contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream',body:fs.readFileSync(file)});}
   if(nose&&u.pathname.startsWith('/assimilis/api/assimilis/chappa/nose'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify(u.pathname.endsWith('/report')?{ok:true,result:{scans:nose.jobs}}:nose)});
   if(u.pathname.endsWith('/style.css')||u.pathname.endsWith('/assimilis.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(stat,path.basename(u.pathname)))});
   if(r.method()==='POST'&&u.pathname.startsWith('/assimilis/api/assimilis/chappa/sekki/'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,tools_mode:'full'})});
   if(u.pathname.endsWith('/assimilis-chappa.js'))return r.respond({status:200,contentType:'text/javascript',body:fs.readFileSync(path.join(stat,'assimilis-chappa.js'))});
   if(u.pathname.endsWith('/assimilis-chappa.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(stat,'assimilis-chappa.css'))});
   if(u.pathname.endsWith('/assimilis-redeye.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(stat,'assimilis-redeye.css'))});
   if(u.pathname==='/assimilis/api/assimilis/chappa/sekki')return r.respond({status:200,contentType:'application/json',body:JSON.stringify(sekki)});
   return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><base href="/assimilis/"><link rel="stylesheet" href="static/assimilis-chappa.css"><link rel="stylesheet" href="static/assimilis-redeye.css">'+(nose?'<script src="static/assimilis-chappa-globe.js"></script><script src="static/assimilis-chappa-osint.js"></script>':'')+'<script src="static/assimilis-chappa.js"></script></head><body><button id="opener">Tools</button><textarea id="msg">Preserved draft</textarea></body></html>'});});
  await page.goto('https://chappa.test/assimilis/');
  if(shell)await page.evaluate(async light=>{
   document.documentElement.classList.toggle('dark',!light);
   for(const name of ['style.css','assimilis.css'])await new Promise((resolve,reject)=>{
    const link=document.createElement('link');link.rel='stylesheet';link.href='static/'+name;link.onload=resolve;link.onerror=reject;document.head.insertBefore(link,document.head.querySelector('link[href*="chappa.css"]'));
   });
  },light);
  await fn(page,calls);
 }finally{await browser.close();}
}
const open=async page=>{await page.focus('#opener');await page.evaluate(()=>AssimilisChappa.open(document.getElementById('opener')));await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});};

const MAP_CASE={id:'map-fixture',title:'Synthetic map fixture',purpose:'self',permission:'Synthetic authorized display data only',createdAt:'2026-11-04T12:00:00Z',targets:[]};
const mapEntity=(id,lat,lon,sourceId='source')=>({id,type:'file',geo:{lat,lon,sourceId,approximate:false}});
const MAP_JOB={id:'map-job',caseId:MAP_CASE.id,status:'completed',createdAt:MAP_CASE.createdAt,target:{kind:'file',value:'fixture.jpg'},result:{summary:'Synthetic fixture',findings:[],sources:[{id:'source',status:'completed'}],entities:[mapEntity('valid',18,-77),mapEntity('invalid',91,0),mapEntity('unverified',0,0,'missing')]}};
const mapData=jobs=>({ok:true,available:true,cases:[MAP_CASE],jobs});
const openMap=async page=>{await open(page);await page.click('.as-chappa-card[data-side=osint]');await page.waitForFunction(()=>document.querySelector('[data-case-select]')?.value==='map-fixture');await page.click('[data-open-globe]');await page.waitForSelector('[data-globe-ready=true]',{timeout:30000});};

test('Map legend and globe count only finite in-range evidence from completed sources',()=>fixture({reduced:true,nose:mapData([MAP_JOB])},async(page,calls)=>{
 await openMap(page);
 assert.equal(await page.$eval('.gre-map-legend>strong',e=>e.textContent),'1 evidence-backed location');
 assert.equal(await page.$eval('[data-globe-ready]',e=>e.dataset.pinCount),'1');
 assert.match(await page.$eval('.gre-map-head',e=>e.textContent),/Offline.*No live tracking/s);
 assert.equal(calls.some(c=>/\/(scan|investigate|investigateMany|batch) POST/.test(c)),false);
}));

test('Map credits remain visible and keyboard controls operate the actual offline globe on phone',()=>fixture({reduced:true,width:390,nose:mapData([MAP_JOB])},async(page,calls)=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await openMap(page);
 assert.equal(await page.$eval('.gre-globe-credits',e=>getComputedStyle(e).display==='none'),false,'Cesium attribution is not suppressed');
 assert.match(await page.$eval('.os-viewer',e=>e.innerText),/CesiumJS.*Natural Earth/s);
 await page.focus('[data-map-zoom=in]');await page.keyboard.press('Enter');
 await page.focus('[data-map-reset]');await page.keyboard.press('Enter');
 await page.focus('.gre-location summary');await page.keyboard.press('Enter');
 assert.match(await page.$eval('.gre-location',e=>e.innerText),/18.0000, -77.0000.*Editable file claim/);
 assert.equal(await page.$eval('.gre-panel:not([hidden])',e=>e.scrollWidth<=e.clientWidth+1),true);
 assert.equal(await page.$$eval('.gre-map-controls button',es=>es.every(e=>e.getBoundingClientRect().height>=44)),true);
 await page.focus('[data-gre-tab=map]');await page.keyboard.press('Home');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.greTab),'investigate');
 assert.equal(await page.$('.os-globe'),null,'leaving Explore disposes the globe');
 assert.equal(calls.some(c=>/\/(scan|investigate|investigateMany|batch) POST/.test(c)),false);
 assert.deepEqual(errors,[]);
}));

test('Empty maps explain missing evidence and keep Operate primary without lookups on open',()=>fixture({reduced:true,width:375,nose:mapData([])},async(page,calls)=>{
 await openMap(page);
 assert.deepEqual(await page.$$eval('.gre-tabs button',es=>es.map(e=>e.textContent)),['Investigate','Evidence','God’s Eye','Case access']);
 assert.equal(await page.$eval('[data-globe-ready]',e=>e.dataset.pinCount),'0');
 assert.match(await page.$eval('.gre-map-legend',e=>e.textContent),/No saved lookups.*Return to Investigate/s);
 assert.equal(posts(calls).every(c=>c.includes('/report POST')),true,'only existing saved-report reads use POST');
 await page.keyboard.press('Escape');assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
}));

test('Boundary failure keeps the evidence list and attribution, then Refresh recovers without a lookup',()=>{
 const nose=mapData([MAP_JOB]);nose.boundaryFailure=true;
 return fixture({reduced:true,nose},async(page,calls)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await open(page);await page.click('.as-chappa-card[data-side=osint]');await page.waitForFunction(()=>document.querySelector('[data-case-select]')?.value==='map-fixture');await page.click('[data-open-globe]');
  await page.waitForFunction(()=>/3D view unavailable/.test(document.querySelector('[data-globe-status]')?.textContent));
  assert.equal(await page.$('.os-globe'),null);
  assert.match(await page.$eval('.os-viewer',e=>e.innerText),/Results and JSON export remain available.*CesiumJS.*Natural Earth/s);
  assert.equal(await page.$eval('.gre-map-legend>strong',e=>e.textContent),'1 evidence-backed location');
  nose.boundaryFailure=false;await page.click('.gre-map-head button');await page.waitForSelector('[data-globe-ready=true]',{timeout:30000});
  assert.equal(await page.$eval('[data-globe-ready]',e=>e.dataset.pinCount),'1');
  assert.equal(posts(calls).every(c=>c.includes('/report POST')),true);assert.deepEqual(errors,[]);
 });
});

test('Chappa mode decodes its title, then shows OSINT, Blue and Red with honest states',()=>fixture({},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 const early=await page.$eval('.as-chappa-word',e=>e.textContent);
 await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 assert.equal(await page.$eval('.as-chappa-title',e=>e.getAttribute('aria-label')),'Chappa mode','screen readers get the words, not the noise');
 assert.notEqual(early,'CHAPPA MODE','the title animates in');
 const cards=await page.$$eval('.as-chappa-card',es=>es.map(e=>({side:e.dataset.side,name:e.querySelector('.as-chappa-name').textContent,state:e.querySelector('.as-chappa-state').textContent,button:e.tagName==='BUTTON'})));
 assert.deepEqual(cards,[
  {side:'osint',name:'God’s Red Eye',state:'live',button:true},
  {side:'blue',name:'Sekki',state:'live',button:true},
  {side:'red',name:'Malgent',state:'not made yet',button:true}]);
 assert.equal(await page.$eval('.as-chappa-red',e=>e.getAttribute('aria-disabled')),'true');
 assert.equal(await page.$eval('.as-chappa-blue .as-chappa-line',e=>/Vigil/.test(e.textContent)),true,'Sekki is the Vigil SOC agent');
 assert.equal(await page.$eval('.as-chappa-osint .as-chappa-line',e=>/Nose/.test(e.textContent)&&/God’s Eye map/.test(e.textContent)),true);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'osint','focus lands on the first side');
}));

test('Malgent cannot be opened',()=>fixture({},async page=>{
 await open(page);
 await page.click('.as-chappa-red');
 assert.equal(await page.$('.as-chappa-detail'),null,'locked attack opens no side');
 assert.equal(await page.$eval('.as-chappa-stage',e=>e.hidden),false,'the choose-a-side stage stays');
 assert.equal(await page.$eval('.as-chappa',e=>e.classList.contains('as-chappa-inside')),false,'still on the entrance, not inside a side');
}));

const blue=async page=>{await open(page);await page.click('.as-chappa-blue');await page.waitForSelector('.sk-strip');};
const posts=calls=>calls.filter(c=>/ POST/.test(c));
const tick=()=>new Promise(r=>setTimeout(r,250));

test('Crowded queues retain row content height and scroll instead of overlapping',async()=>{
 for(const width of [1440,768,390])await fixture({width,shell:true,reduced:true,sekki:{...LIVE,cases:Array.from({length:18},(_,i)=>({...CASES[0],case_id:'SK-LAYOUT-'+i,title:'Repeated SSH password guessing from multiple remote addresses requiring investigation'}))}},async(page,calls)=>{
  await page.setViewport({width,height:600});await blue(page);
  const result=await page.evaluate(()=>{
   const queue=document.querySelector('.sk-queue');
   const rows=[...queue.querySelectorAll(':scope > .sk-row')];
   return {scrolls:queue.scrollHeight>queue.clientHeight,contained:rows.every(row=>{
    const box=row.getBoundingClientRect();
    return [...row.children].every(child=>{const r=child.getBoundingClientRect();return r.top>=box.top-1&&r.bottom<=box.bottom+1;});
   }),separate:rows.every((row,i)=>!i||row.getBoundingClientRect().top>=rows[i-1].getBoundingClientRect().bottom-1)};
  });
  assert.equal(result.contained,true,'all three row lines stay inside their own button');
  assert.equal(result.separate,true,'adjacent rows never overlap');
  assert.equal(result.scrolls,true,'long queue scrolls rather than compressing rows');
  assert.deepEqual(posts(calls),[]);
 });
});

test('Case search and severity filters narrow the queue without writing security state',()=>fixture({reduced:true},async(page,calls)=>{
 await blue(page);
 assert.ok(await page.$('#sk-case-search'),'case search is available');
 await page.type('#sk-case-search','631');
 assert.deepEqual(await page.$$eval('.sk-queue > .sk-row',es=>es.filter(e=>!e.hidden).map(e=>e.dataset.case)),['SK-0002']);
 assert.match(await page.$eval('.sk-inspect',e=>e.textContent),/Services open to the internet/);
 await page.select('#sk-severity-filter','high');
 assert.equal(await page.$eval('.sk-search-empty',e=>e.hidden),false);
 assert.equal(await page.$('.sk-inspect .sk-ihead'),null,'a filtered-out case is not shown as a match');
 await page.click('[data-clear-case-filters]');
 assert.equal(await page.$eval('#sk-case-search',e=>e.value),'');
 assert.equal(await page.$eval('#sk-severity-filter',e=>e.value),'all');
 assert.equal(await page.$$eval('.sk-queue > .sk-row',es=>es.filter(e=>!e.hidden).length),2);
 assert.deepEqual(posts(calls),[]);
}));

test('SOC workspace keeps status compact and the two investigation columns independently scrollable',()=>fixture({reduced:true,width:1440},async(page,calls)=>{
 await blue(page);
 const layout=await page.evaluate(()=>{
  const rect=s=>document.querySelector(s).getBoundingClientRect();
  const strip=rect('.sk-strip'),queue=rect('.sk-queue'),inspect=rect('.sk-inspect');
  return {stripHeight:strip.height,queueTop:queue.top,inspectTop:inspect.top,
   queueBottom:queue.bottom,inspectBottom:inspect.bottom,
   queueScroll:getComputedStyle(document.querySelector('.sk-queue')).overflowY,
   inspectScroll:getComputedStyle(document.querySelector('.sk-inspect')).overflowY};
 });
 assert.ok(layout.stripHeight<=112,'status does not displace investigation content');
 assert.equal(layout.queueTop,layout.inspectTop,'columns share a top edge');
 assert.ok(layout.inspectBottom<=800,'inspector stays inside the viewport');
 assert.equal(layout.queueScroll,'auto');assert.equal(layout.inspectScroll,'auto');
 assert.deepEqual(posts(calls),[]);
}));

test('Phone case selection focuses the newly mounted investigation header',()=>fixture({reduced:true,width:375},async(page,calls)=>{
 await blue(page);await page.click('[data-case="SK-0002"]');
 assert.equal(await page.evaluate(()=>document.activeElement.className),'sk-ihead');
 assert.match(await page.$eval('.sk-ihead',e=>e.textContent),/Services open to the internet/);
 assert.deepEqual(posts(calls),[]);
}));

test('The mode bar moves between sides without passing back through the landing',()=>fixture({reduced:true,width:1280},async(page,calls)=>{
 await blue(page);
 assert.equal(await page.$eval('.as-chappa-switchbtn.as-chappa-blue',e=>e.getAttribute('aria-selected')),'true','the open side is marked');
 assert.equal(await page.$eval('.as-chappa-switchbtn.as-chappa-red',e=>e.disabled),true,'Malgent stays locked in the bar too');
 assert.ok(await page.$('.as-chappa-switchbtn.as-chappa-blue .as-mark'),'each side carries its own logo');
 await page.click('.as-chappa-switchbtn.as-chappa-osint');
 await page.waitForSelector('.as-chappa-detail.as-chappa-osint');
 assert.equal(await page.$('.sk-console'),null,'the previous side is torn down');
 assert.equal(await page.$eval('.as-chappa-stage',e=>e.hidden),true,'the landing is not revisited on the way');
 assert.equal(await page.$eval('.as-chappa-switchbtn.as-chappa-osint',e=>e.getAttribute('aria-selected')),'true');
 assert.equal(await page.$$eval('.as-chappa-nav',e=>e.length),1,'one bar, reused');
 assert.deepEqual(posts(calls),[],'navigating writes nothing');
}));

test('Sekki keeps Assimilis typography and density with the requested blue surface palette',async()=>{
 for(const light of [false,true])await fixture({reduced:true,width:1440,shell:true,light},async(page,calls)=>{
  await blue(page);
  const state=await page.evaluate(()=>{
   const root=getComputedStyle(document.documentElement),console=getComputedStyle(document.querySelector('.sk-console'));
   return {background:console.getPropertyValue('--k-bg').trim(),shellBackground:root.getPropertyValue('--bg').trim(),font:console.fontFamily,toolbar:document.querySelector('.sk-overview').getBoundingClientRect().height,navBar:document.querySelector('.as-chappa-nav').getBoundingClientRect().height,queueTop:document.querySelector('.sk-queue').getBoundingClientRect().top};
  });
  assert.equal(state.background,'#0b0f16','blue-charcoal surfaces are scoped to Sekki');
  assert.ok(state.font.includes('Inter'),'uses the current Assimilis UI font stack');
  assert.ok(state.toolbar<=72,'one slim toolbar replaces the introduction and summary');
  assert.ok(state.navBar<=48,'the Chappa mode bar is navigation, not a banner');
  assert.ok(state.queueTop<=152,'mode bar + toolbar + tabs only; no introduction or summary block');
  assert.deepEqual(posts(calls),[]);
 });
});

test('Phone navigation dedicates the viewport to either cases or investigation and returns focus',()=>fixture({reduced:true,width:375,shell:true},async(page,calls)=>{
 await blue(page);
 assert.equal(await page.$eval('.sk-inspect',e=>getComputedStyle(e).display),'none');
 await page.click('[data-case="SK-0002"]');
 assert.equal(await page.$eval('.sk-queue',e=>getComputedStyle(e).display),'none');
 assert.equal(await page.evaluate(()=>document.activeElement.className),'sk-ihead');
 await page.click('.soc-back-to-queue');
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.case),'SK-0002');
 assert.notEqual(await page.$eval('.sk-queue',e=>getComputedStyle(e).display),'none');
 assert.equal(await page.$eval('.sk-inspect',e=>getComputedStyle(e).display),'none');
 assert.equal(await page.$eval('.sk-overview',e=>e.scrollWidth<=e.clientWidth+1),true);
 assert.deepEqual(posts(calls),[]);
}));

test('Operational details disclose authentic times and model without hiding current access mode',()=>fixture({reduced:true},async(page,calls)=>{
 await blue(page);
 assert.equal(await page.$eval('.soc-status-details',e=>e.open),false);
 assert.match(await page.$eval('.sk-posture',e=>e.innerText),/Limited/);
 await page.click('.soc-status-details>summary');
 assert.match(await page.$eval('.soc-status-details',e=>e.innerText),/Last.*Next.*Model:/s);
 await page.click('.sk-tab[data-tab=activity]');
 assert.equal(await page.$eval('.soc-status-details',e=>e.open),true,'tab changes retain disclosure state');
 assert.deepEqual(posts(calls),[]);
}));

test('Sekki premium workspace stays readable and contained at desktop, tablet and phone widths',async()=>{
 for(const width of [1440,768,375]) await fixture({width,reduced:true},async(page,calls)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await blue(page);
  await page.waitForSelector('.sk-overview');
  assert.equal(await page.$eval('.sk-overview',e=>e.getAttribute('aria-label')),'Security workspace');
  assert.ok(await page.$('.sk-overview #as-chappa-detail-title'),'title belongs to the toolbar, not an introductory block');
  assert.equal(await page.$eval('.sk-tabs',e=>e.getAttribute('role')),'tablist');
  assert.equal(await page.$eval('.sk-pane',e=>e.getAttribute('role')),'tabpanel');
  assert.equal(calls.some(c=>c.includes('fonts.googleapis.com')),false,'no remote font request');
  assert.equal(await page.$eval('.sk-inspect',e=>getComputedStyle(e).boxShadow),'none');
  assert.ok(await page.$eval('.sk-console',e=>parseFloat(getComputedStyle(e).fontSize)>=16));
  for(const tab of ['cases','activity','settings']){
   await page.click('.sk-tab[data-tab='+tab+']');
   assert.equal(await page.$eval('.sk-pane',e=>e.scrollWidth<=e.clientWidth+1),true,tab+' fits at '+width);
   assert.equal(await page.$eval('.sk-console .as-chappa-body',e=>e.scrollWidth<=e.clientWidth+1),true,'body fits');
  }
  assert.equal(await page.$eval('.sk-timeinput',e=>!!e.labels.length),true,'schedule has a visible label');
  assert.deepEqual(posts(calls),[],'styling does not mutate security settings');
  assert.deepEqual(errors,[]);
 });
});

test('Unreachable Sekki offers a read-only retry',()=>fixture({sekki:null,reduced:true},async(page,calls)=>{
 await blue(page);
 await page.waitForSelector('[data-sk-retry]');
 assert.match(await page.$eval('.sk-pane',e=>e.textContent),/not reachable/);
 const before=calls.filter(c=>c.endsWith('/sekki GET')).length;
 await page.click('[data-sk-retry]');await tick();
 assert.equal(calls.filter(c=>c.endsWith('/sekki GET')).length,before+1);
 assert.deepEqual(posts(calls),[]);
}));

test('Sekki tabs support keyboard navigation and evidence is available without a request',()=>fixture({reduced:true},async(page,calls)=>{
 await blue(page);
 await page.focus('#sk-tab-cases');await page.keyboard.press('ArrowRight');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'sk-tab-activity');
 assert.equal(await page.$eval('.sk-pane',e=>e.getAttribute('aria-labelledby')),'sk-tab-activity');
 await page.keyboard.press('Home');
 await page.click('[data-case="SK-0002"]');
 await page.click('.sk-evidence summary');
 assert.deepEqual(JSON.parse(await page.$eval('.sk-evidence pre',e=>e.textContent)),{port:631});
 assert.deepEqual(posts(calls),[]);
}));

test('The Sekki console shows posture, the case queue and the inspector, and writes nothing by itself',()=>fixture({},async(page,calls)=>{
 await blue(page);
 const strip=await page.$eval('.sk-strip',e=>e.textContent);
 assert.match(strip,/Open cases\s*2/);assert.match(strip,/1 high/);assert.match(strip,/1 medium/);
 assert.match(strip,/Limited/);assert.match(strip,/Model: gpt-6\.1-sol/);
 assert.deepEqual(await page.$$eval('.sk-queue > .sk-row',es=>es.map(e=>e.dataset.case)),['SK-0001','SK-0002'],'open cases, worst first');
 assert.equal(await page.$$eval('.sk-done .sk-row',e=>e.length),1,'resolved cases fold away');
 const inspect=await page.$eval('.sk-inspect',e=>e.textContent);
 assert.match(inspect,/T1562\.004 Disable or Modify System Firewall/);
 assert.match(inspect,/unsettled/);assert.match(inspect,/The firewall is off, so every public service is reachable\./);
 await page.click('.sk-row[data-case="SK-0002"]');
 assert.match(await page.$eval('.sk-inspect',e=>e.textContent),/Waiting: triage runs after the next check\./);
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki GET'));
 assert.deepEqual(posts(calls),[],'nothing is written until the owner acts');
 assert.equal(await page.$eval('.as-chappa',e=>e.classList.contains('as-chappa-inside')),true,'the title shrinks to a header');
 await page.click('.as-chappa-back');
 assert.equal(await page.$('.as-chappa-detail'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'blue','focus returns to the card');
}));

test('Approve shows the exact commands in the page and posts only after Approve',()=>fixture({},async(page,calls)=>{
 await blue(page);
 await page.click('[data-action="7"]');
 assert.match(await page.$eval('.sk-confirm .sk-cmd',e=>e.textContent),/^ufw allow 22\nufw --force enable$/);
 await page.click('.sk-confirm .sk-btn:not(.sk-btn-primary)');
 assert.equal(await page.$('.sk-confirm'),null);assert.deepEqual(posts(calls),[],'cancel sends nothing');
 await page.click('[data-action="7"]');await page.click('.sk-confirm .sk-btn-primary');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/apply POST {"action_id":7}'));
 assert.match(await page.$eval('.sk-toast',e=>e.textContent),/Done: Turn the firewall on/);
}));

test('Dismiss asks in a red panel with a reason',()=>fixture({},async(page,calls)=>{
 await blue(page);
 await page.click('.sk-btn-ghost');
 assert.equal(await page.$eval('.sk-confirm',e=>e.classList.contains('sk-danger')),true);
 await tick();assert.equal(await page.evaluate(()=>document.activeElement.matches('.sk-confirm .sk-input')),true,'reason entry receives focus, not destructive confirmation');
 await page.type('.sk-confirm .sk-input','test box');await page.click('.sk-confirm .sk-btn-danger');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/dismiss POST {"case_id":"SK-0001","reason":"test box"}'),JSON.stringify(posts(calls)));
}));

test('Full control needs a duration and a red confirmation; Limited switches at once',()=>fixture({},async(page,calls)=>{
 await blue(page);await page.click('.sk-tab[data-tab=settings]');
 assert.deepEqual(await page.$$eval('.sk-segbtn[data-mode]',es=>es.map(e=>[e.dataset.mode,e.getAttribute('aria-checked')])),[['limited','true'],['full','false'],['control','false']]);
 await page.click('.sk-segbtn[data-mode=control]');
 assert.match(await page.$eval('.sk-confirm.sk-danger',e=>e.textContent),/may run any command on this server/);
 assert.deepEqual(posts(calls),[],'nothing until confirmed');
 const hours=await page.$$('.sk-hours .sk-segbtn');await hours[1].click();
 await page.click('.sk-confirm .sk-btn-danger');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/mode POST {"mode":"control","hours":24}'));
 await page.click('.sk-tab[data-tab=settings]');await page.click('.sk-segbtn[data-mode=full]');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/mode POST {"mode":"full"}'));
}));

test('Schedule uses explicit 12-hour times even when browser locale prefers 24 hours',()=>fixture({},async(page,calls)=>{
 await page.emulateTimezone('America/Jamaica');await blue(page);await page.click('.sk-tab[data-tab=settings]');
 assert.match(await page.$eval('.sk-times',e=>e.textContent),/9:00pm/i);
 assert.doesNotMatch(await page.$eval('.sk-times',e=>e.textContent),/17:00|12:00 UTC|02:00 UTC/);
 assert.equal(await page.$eval('.sk-timeinput',e=>e.type),'text');
 await page.$eval('.sk-timeinput',e=>{e.value='8:00pm';});
 await page.click('.sk-actions .sk-btn:not([class*="primary"])');
 await page.click('.sk-actions button[class*="primary"]');await tick();
 assert.ok(posts(calls).some(c=>c.includes('"01:00"')));
}));

test('Check times are edited in local time and saved as UTC',()=>fixture({},async(page,calls)=>{
 await page.emulateTimezone('America/Jamaica');
 await blue(page);await page.click('.sk-tab[data-tab=settings]');
 assert.match(await page.$eval('.sk-times',e=>e.textContent),/9:00pm.*2:00am UTC/);
 await page.click('.sk-time .sk-x');
 await page.$eval('.sk-timeinput',e=>{e.value='6:30am';});
 await page.click('.sk-actions .sk-btn:not(.sk-btn-primary)');
 await page.click('.sk-actions .sk-btn-primary');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/schedule POST {"times":["12:00","17:00","11:30"]}'),JSON.stringify(posts(calls)));
}));

test('Activity hands off to the real Assimilis chat without a second persona, draft loss or an automatic send',()=>fixture({},async(page,calls)=>{
 await page.evaluate(()=>{window.selectedModel='account-model-fixture';window.switchPanel=async p=>{window.selectedPanel=p;return true;};});
 await blue(page);await page.click('.sk-tab[data-tab=activity]');
 assert.equal(await page.$('.sk-askform'),null);
 assert.match(await page.$eval('.sk-feed',e=>e.textContent),/WhatsApp.*Full tools.*gpt-6\.1-sol[\s\S]*Who signed in over SSH today\?[\s\S]*Only you\./);
 await page.click('.sk-use-assimilis');await tick();
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.evaluate(()=>window.selectedPanel),'chat');
 assert.equal(await page.evaluate(()=>window.selectedModel),'account-model-fixture');
 assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'msg');
 assert.deepEqual(posts(calls),[]);
}));

test('Capabilities show implemented switches and keep unavailable integrations disabled',()=>fixture({},async(page,calls)=>{
 await blue(page);await page.click('.sk-tab[data-tab=settings]');
 const state=await page.$eval('[data-ability=watch_tls]',e=>[e.getAttribute('aria-checked'),e.disabled]);
 assert.deepEqual(state,['true',false]);
 assert.equal(await page.$eval('[data-ability=feeds]',e=>e.disabled),true);
 await page.click('[data-ability=watch_tls]');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/ability POST {"id":"watch_tls","on":false}'));
}));

test('Unknown sensor inputs stay visible and mobile capability controls fit',()=>fixture({width:390,reduced:true,sekki:{...LIVE,cases:[],last_watch:{errors:{ssh:'Source unavailable'}}}},async page=>{
 await blue(page);
 assert.match(await page.$eval('.sk-strip',e=>e.textContent),/unavailable.*ssh/i);
 assert.doesNotMatch(await page.$eval('.sk-strip',e=>e.textContent),/all clear/i);
 await page.click('.sk-tab[data-tab=settings]');
 assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth+1),true);
}));

test('Run check now starts a check',()=>fixture({},async(page,calls)=>{
 await blue(page);await page.click('.sk-checks .sk-btn');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/check POST {}'));
}));

test('Blue falls back to the plain check when the engine is missing',()=>fixture({sekki:{available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:null,engine:false,cases:[],tools_mode:'limited'}},async page=>{
 await open(page);await page.click('.as-chappa-blue');
 await page.waitForFunction(()=>/engine is not installed/.test(document.querySelector('.as-chappa-detail').textContent));
 assert.match(await page.$eval('.sk-findings',e=>e.textContent),/UFW/);
}));

test('Blue says plainly when Sekki is unreachable',()=>fixture({sekki:null},async page=>{
 await open(page);await page.click('.as-chappa-blue');
 await page.waitForFunction(()=>/not reachable/.test(document.querySelector('.as-chappa-detail').textContent));
}));

test('OSINT exposes authorization requirements and distinguishes the infrastructure graph',()=>fixture({},async page=>{
 await open(page);await page.click('.as-chappa-osint');
 const text=await page.$eval('.as-chappa-detail',e=>e.textContent);
 assert.match(text,/Nose/);assert.match(text,/God’s Eye/);assert.match(text,/Authorized investigations/i);assert.match(text,/No case, no lookup/);
 assert.equal(await page.$eval('.sk-open-topology',e=>e.getAttribute('href')),'https://chappa.test/assimilis/live-map');
 assert.equal(await page.$eval('.sk-open-topology',e=>e.rel),'noopener noreferrer');
}));

test('Escape and Exit leave Chappa mode, keep the draft and return focus',()=>fixture({},async page=>{
 await open(page);await page.keyboard.press('Escape');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'opener');
 await open(page);await page.click('.as-chappa-exit');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
}));

test('Manual check completion uses its own result, including failure, rather than waiting on the scheduled report',()=>{
 const state={...LIVE,last_check:null};
 return fixture({sekki:state},async(page,calls)=>{
  await blue(page);await page.click('.sk-checks .sk-btn');await tick();
  state.last_check={at:'2026-11-04T03:00:00',ok:false};
  await page.waitForFunction(()=>/failed|unavailable/i.test(document.querySelector('.sk-toast').textContent),{timeout:6000});
  assert.equal(await page.$eval('.sk-checks .sk-btn',e=>e.disabled),false);
  assert.equal(posts(calls).length,1);
 });
});

test('Workflow analysis requires confirmation and never advertises automatic fixes',()=>fixture({sekki:{...LIVE,abilities:[...ABILITIES,{id:'playbooks',on:true}],playbooks:[{id:'incident-response',name:'Incident Response'}]}},async(page,calls)=>{
 await blue(page);
 assert.equal(await page.$eval('.sk-playbooks',e=>e.open),false,'optional playbooks start collapsed');
 await page.click('.sk-playbooks > summary');
 await page.select('select[aria-label="Investigation playbook"]','incident-response');
 await page.click('button[data-run-playbook]');
 assert.deepEqual(posts(calls),[]);
 assert.match(await page.$eval('.sk-confirm',e=>e.textContent),/analysis.*not.*approval.*fix/is);
 await page.$eval('.sk-confirm button',e=>e.click());await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/playbook POST {"case_id":"SK-0001","playbook":"incident-response"}'));
 assert.match(await page.$eval('.sk-toast',e=>e.textContent),/started/i);
}));

test('reduced motion shows the title at once; phones stack the three cards without sideways scroll',()=>fixture({reduced:true,width:390},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 await page.waitForSelector('.as-chappa.as-chappa-ready');
 assert.equal(await page.$$eval('.as-chappa-grid .as-chappa-card',es=>es.length),3,'all three sides are offered');
 assert.equal(await page.$eval('.as-chappa-grid',e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1,'phone stacks the cards in one column');
 assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth),true,'no sideways scroll');
}));
