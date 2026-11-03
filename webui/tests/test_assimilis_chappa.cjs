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
async function fixture({reduced=false,sekki={available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:'2026-11-04T02:00:00+00:00',engine:true,cases:CASES,tools_mode:'limited'},width=1280}={},fn){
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

test('Blue shows Sekki cases with MITRE, triage and fixes, and writes nothing on its own',()=>fixture({},async(page,calls)=>{
 await open(page);
 await page.click('.as-chappa-blue');
 await page.waitForSelector('.as-sekki-case');
 const text=await page.$eval('.as-chappa-detail',e=>e.textContent);
 assert.match(text,/built on the Vigil SOC engine/);
 assert.match(text,/2 open cases/);
 assert.match(text,/SK-0001 \u00b7 Firewall is off/);
 assert.match(text,/T1562\.004 Disable or Modify System Firewall \(Defense Evasion\)/);
 assert.match(text,/Assimilis triage: unsettled/);
 assert.match(text,/Waiting for Assimilis triage/);
 assert.match(text,/WhatsApp only for urgent findings/);
 assert.match(text,/Security\/Sekki\/Baseline/);
 assert.equal(await page.$$eval('.as-sekki-closed .as-sekki-case',e=>e.length),1,'resolved cases fold away');
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki GET'));
 assert.ok(!calls.some(c=>/ POST/.test(c)),'nothing is written until the owner acts');
 await page.click('.as-chappa-back');
 assert.equal(await page.$('.as-chappa-detail'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'blue','focus returns to the card');
}));

test('Approve shows the exact commands and posts only after the owner confirms',()=>fixture({},async(page,calls)=>{
 await open(page);await page.click('.as-chappa-blue');await page.waitForSelector('[data-action="7"]');
 const dialogs=[];let answer=false;
 page.on('dialog',d=>{dialogs.push(d.message());answer?d.accept():d.dismiss();});
 await page.click('[data-action="7"]');
 assert.match(dialogs[0],/ufw allow 22\nufw --force enable/);
 assert.ok(!calls.some(c=>/ POST/.test(c)),'cancel sends nothing');
 answer=true;await page.click('[data-action="7"]');
 await page.waitForFunction(()=>true);await new Promise(r=>setTimeout(r,300));
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/apply POST {"action_id":7}'));
}));

test('The tools switch asks before full tools and posts the mode',()=>fixture({},async(page,calls)=>{
 await open(page);await page.click('.as-chappa-blue');await page.waitForSelector('.as-sekki-mode');
 assert.deepEqual(await page.$$eval('.as-sekki-mode',es=>es.map(e=>[e.textContent,e.getAttribute('aria-pressed')])),[['Limited','true'],['Full tools','false']]);
 const dialogs=[];page.on('dialog',d=>{dialogs.push(d.message());d.accept();});
 await page.click('.as-sekki-mode:nth-of-type(2)');
 await new Promise(r=>setTimeout(r,300));
 assert.match(dialogs[0],/Hermes still asks before risky commands/);
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki/mode POST {"mode":"full"}'));
}));

test('Blue falls back to the plain check when the engine is missing',()=>fixture({sekki:{available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:null,engine:false,cases:[],tools_mode:'limited'}},async page=>{
 await open(page);await page.click('.as-chappa-blue');
 await page.waitForFunction(()=>/engine is not installed/.test(document.querySelector('.as-chappa-detail').textContent));
 assert.match(await page.$eval('.as-chappa-findings',e=>e.textContent),/UFW/);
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
