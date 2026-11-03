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
const LIVE={available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:'2026-11-04T02:00:00+00:00',engine:true,cases:CASES,tools_mode:'limited',control_until:null,model:{name:'gpt-6.1-sol',provider:'openai-codex'},schedule:['02:00','12:00','17:00'],requests:REQUESTS};
async function fixture({reduced=false,sekki=LIVE,width=1280}={},fn){
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:800});
  if(reduced)await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const calls=[];await page.setRequestInterception(true);
  page.on('request',r=>{const u=new URL(r.url());calls.push(u.pathname+' '+r.method()+(r.postData()?' '+r.postData():''));
   if(r.method()==='POST'&&u.pathname.startsWith('/assimilis/api/assimilis/chappa/sekki/'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({ok:true,tools_mode:'full'})});
   if(u.pathname.endsWith('/assimilis-chappa.js'))return r.respond({status:200,contentType:'text/javascript',body:fs.readFileSync(path.join(stat,'assimilis-chappa.js'))});
   if(u.pathname.endsWith('/assimilis-chappa.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(stat,'assimilis-chappa.css'))});
   if(u.pathname==='/assimilis/api/assimilis/chappa/sekki')return r.respond({status:200,contentType:'application/json',body:JSON.stringify(sekki)});
   return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><head><base href="/assimilis/"><link rel="stylesheet" href="static/assimilis-chappa.css"><script src="static/assimilis-chappa.js"></script></head><body><button id="opener">Tools</button><textarea id="msg">Preserved draft</textarea></body></html>'});});
  await page.goto('https://chappa.test/assimilis/');
  await fn(page,calls);
 }finally{await browser.close();}
}
const open=async page=>{await page.focus('#opener');await page.evaluate(()=>AssimilisChappa.open(document.getElementById('opener')));await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});};

test('Chappa mode decodes its title, then shows OSINT, Blue and Red with honest states',()=>fixture({},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 const early=await page.$eval('.as-chappa-word',e=>e.textContent);
 await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 assert.equal(await page.$eval('.as-chappa-title',e=>e.getAttribute('aria-label')),'Chappa mode','screen readers get the words, not the noise');
 assert.notEqual(early,'CHAPPA MODE','the title animates in');
 const cards=await page.$$eval('.as-chappa-card',es=>es.map(e=>({side:e.dataset.side,name:e.querySelector('.as-chappa-name').textContent,state:e.querySelector('.as-chappa-state').textContent,button:e.tagName==='BUTTON'})));
 assert.deepEqual(cards,[
  {side:'osint',name:'God’s Red Eye',state:'moving in',button:true},
  {side:'blue',name:'Sekki',state:'live',button:true},
  {side:'red',name:'Malgent',state:'not made yet',button:false}]);
 assert.equal(await page.$eval('.as-chappa-red',e=>e.getAttribute('aria-disabled')),'true');
 assert.equal(await page.$eval('.as-chappa-blue .as-chappa-line',e=>/Vigil/.test(e.textContent)),true,'Sekki is the Vigil SOC agent');
 assert.equal(await page.$eval('.as-chappa-osint .as-chappa-line',e=>/Nose/.test(e.textContent)&&/God’s Eye map/.test(e.textContent)),true);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'osint','focus lands on the first side');
}));

test('Malgent cannot be opened',()=>fixture({},async page=>{
 await open(page);
 await page.click('.as-chappa-red');
 assert.equal(await page.$('.as-chappa-detail'),null);
 assert.equal(await page.$eval('.as-chappa-stage',e=>e.hidden),false);
}));

const blue=async page=>{await open(page);await page.click('.as-chappa-blue');await page.waitForSelector('.sk-strip');};
const posts=calls=>calls.filter(c=>/ POST/.test(c));
const tick=()=>new Promise(r=>setTimeout(r,250));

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
 await page.type('.sk-confirm .sk-input','test box');await page.click('.sk-confirm .sk-btn-danger');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/dismiss POST {"case_id":"SK-0001","reason":"test box"}'));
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

test('Check times are edited in local time and saved as UTC',()=>fixture({},async(page,calls)=>{
 await page.emulateTimezone('America/Jamaica');
 await blue(page);await page.click('.sk-tab[data-tab=settings]');
 assert.match(await page.$eval('.sk-times',e=>e.textContent),/9:00\s?PM.*02:00 UTC/);
 await page.click('.sk-time .sk-x');
 await page.$eval('.sk-timeinput',e=>{e.value='06:30';});
 await page.click('.sk-actions .sk-btn:not(.sk-btn-primary)');
 await page.click('.sk-actions .sk-btn-primary');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/schedule POST {"times":["12:00","17:00","11:30"]}'),JSON.stringify(posts(calls)));
}));

test('Ask Sekki sends the request, shows the mode it runs in and the activity feed',()=>fixture({},async(page,calls)=>{
 await blue(page);await page.click('.sk-tab[data-tab=ask]');
 assert.match(await page.$eval('.sk-askform',e=>e.textContent),/Runs in Limited/);
 assert.match(await page.$eval('.sk-feed',e=>e.textContent),/WhatsApp.*Full tools.*gpt-6\.1-sol[\s\S]*Who signed in over SSH today\?[\s\S]*Only you\./);
 await page.type('.sk-askform textarea','Is CUPS needed?');await page.click('.sk-askform .sk-btn-primary');await tick();
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/ask POST {"text":"Is CUPS needed?"}'));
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

test('OSINT explains God’s Red Eye is Nose plus the God’s Eye map and is not running yet',()=>fixture({},async page=>{
 await open(page);await page.click('.as-chappa-osint');
 const text=await page.$eval('.as-chappa-detail',e=>e.textContent);
 assert.match(text,/Nose/);assert.match(text,/God’s Eye map/);assert.match(text,/Not running yet/);assert.match(text,/No case, no lookup/);
}));

test('Escape and Exit leave Chappa mode, keep the draft and return focus',()=>fixture({},async page=>{
 await open(page);await page.keyboard.press('Escape');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'opener');
 await open(page);await page.click('.as-chappa-exit');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
}));

test('reduced motion shows the title at once; phones stack the three sides without sideways scroll',()=>fixture({reduced:true,width:390},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 await page.waitForSelector('.as-chappa.as-chappa-ready');
 const xs=await page.$$eval('.as-chappa-card',es=>es.map(e=>Math.round(e.getBoundingClientRect().x)));
 assert.equal(new Set(xs).size,1,'one column');
 assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth),true);
}));
