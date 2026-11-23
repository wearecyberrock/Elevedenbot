'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '..');
const evidence = process.env.DASHBOARD_EVIDENCE || '/root/.hermes/cache/scratch/client-dashboard';
async function fixture(run, {long=false}={}) {
 fs.mkdirSync(evidence,{recursive:true});
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  const page=await browser.newPage(); await page.setViewport({width:1440,height:900});
  const calls=[],errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{
   const u=new URL(r.url()); if(u.hostname!=='dashboard.test') return r.abort();
   const files={'/assimilis-app':'deployment/app.html','/assimilis-app.css':'deployment/app.css','/assimilis-app.js':'deployment/app.js','/assimilis-shell.css':'static/style.css','/assimilis-brand.css':'static/assimilis.css'};
   if(files[u.pathname])return r.respond({status:200,contentType:u.pathname.endsWith('.css')?'text/css':u.pathname.endsWith('.js')?'text/javascript':'text/html',body:fs.readFileSync(path.join(root,files[u.pathname]))});
   calls.push({path:u.pathname,method:r.method(),body:r.postData(),headers:r.headers()});
   let data={};
   if(u.pathname.endsWith('/me'))data={user:{id:'client-a',username:'Client A',role:'client',status:'Client',tenant_id:'business-a'}};
   else if(u.pathname.endsWith('/settings'))data={settings:{enabled:true,provider:'openai',model:'fixture-model'}};
   else if(u.pathname.endsWith('/integrations'))data={integrations:[]};
   else if(u.pathname.endsWith('/messages'))data={messages:Array.from({length:long?80:2},(_,i)=>({seq:i+1,role:i%2?'assistant':'user',text:(i%2?'Answer ':'Question ')+i+' '+ 'Private fixture. '.repeat(long?40:1),files:i===1?['proposal.docx']:[]}))};
   else if(u.pathname.endsWith('/tool-keys'))data={tool_keys:[]};
   else if(u.pathname.endsWith('/credentials'))data={credentials:[]};
   else if(u.pathname.endsWith('/google'))data={google:{configured:false,connected:false,parts:[]}};
   else if(u.pathname.endsWith('/chatgpt'))data={chatgpt:{connected:false}};
   else if(u.pathname.endsWith('/notes/memory'))data={notes:[{name:'preference',content:'Fixture-only private note'}]};
   else if(u.pathname.endsWith('/notes/skills'))data={notes:[{name:'draft-guide',content:'Unapproved fixture skill'}]};
   else if(u.pathname.endsWith('/schedules'))data={schedules:[]};
   else if(u.pathname.endsWith('/hes/status'))return r.respond({status:404,contentType:'application/json',body:'{}'});
   return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto('https://dashboard.test/assimilis-app'); await page.waitForFunction(()=>document.body.dataset.ready==='true');
  await run(page,calls); assert.deepEqual(errors,[]);
 }finally{await browser.close();}
}
test('client shares owner dashboard style assets and three-panel chrome without owner scripts',()=>fixture(async(page,calls)=>{
 const shell=await page.evaluate(()=>({styles:[...document.querySelectorAll('link[rel=stylesheet]')].map(e=>new URL(e.href).pathname),title:!!document.querySelector('.app-titlebar'),rail:!!document.querySelector('.rail .as-nav-scroll'),sidebar:!!document.querySelector('.sidebar'),workspace:!!document.querySelector('#workspace-panel'),scripts:[...document.scripts].map(e=>e.src)}));
 assert.ok(shell.styles.includes('/assimilis-shell.css'),'reuse owner style.css');
 assert.ok(shell.styles.includes('/assimilis-brand.css'),'reuse owner brand CSS');
 assert.ok(shell.title&&shell.rail&&shell.sidebar&&shell.workspace,'same dashboard chrome');
 assert.ok(shell.scripts.every(s=>!s.includes('/assimilis/static/')&&!s.endsWith('/assimilis.js')));
 assert.equal(await page.$eval('#who',e=>e.textContent),'Client A · business-a');
 assert.equal(await page.$eval('#creator-link',e=>e.hidden),true);
 await page.waitForSelector('#workspace-files button');
 assert.equal(await page.$eval('#workspace-files button',e=>e.dataset.filename),'proposal.docx');
 assert.ok(calls.every(c=>c.path.startsWith('/assimilis-api/v1/')));
 await page.screenshot({path:path.join(evidence,'desktop.png')});
}));
test('long conversations scroll internally and composer and settings stay reachable on desktop and mobile',()=>fixture(async page=>{
 for(const [width,height] of [[1440,900],[1024,600],[390,700],[320,568]]){
  await page.setViewport({width,height});
  const bounds=await page.evaluate(()=>{const r=document.querySelector('#agent-text').getBoundingClientRect(),log=document.querySelector('#agent-log');return {inside:r.top>=0&&r.bottom<=innerHeight,scroll:log.scrollHeight>log.clientHeight,overflow:document.documentElement.scrollWidth>innerWidth,body:document.body.scrollHeight>innerHeight+1};});
  assert.equal(bounds.inside,true,JSON.stringify({width,bounds}));assert.equal(bounds.scroll,true);assert.equal(bounds.overflow,false);assert.equal(bounds.body,false);
  await page.screenshot({path:path.join(evidence,`chat-${width}.png`)});
  if(width<=640){await page.click('#dashboard-menu');assert.equal(await page.$eval('#dashboard-menu',e=>e.getAttribute('aria-expanded')),'true');}
  await page.click('#dashboard-settings'); await page.waitForFunction(()=>document.body.dataset.view==='settings');
  assert.equal(await page.$eval('#dashboard-account',e=>e.textContent),'Client A');
  assert.ok(await page.$('#dashboard-settings-actions [data-view="model"]'),'settings page links to the AI model');
  if(width<=640) await page.click('#dashboard-menu');
  await page.click('#nav [data-view="chat"]');
 }
},{long:true}));
test('unsupported native Memory and Skills panels stay explicitly disabled without calling staged APIs',()=>fixture(async(page,calls)=>{
 for (const view of ['memory','skills']) assert.equal(await page.$eval('#nav [data-view="'+view+'"]',e=>e.disabled),true);
 assert.ok(!calls.some(c=>c.path.includes('/notes/')));
}));
test('client API and file downloads explicitly select the account session',()=>fixture(async(page,calls)=>{
 await page.waitForSelector('#workspace-files button');
 await page.click('#workspace-files button');
 await page.waitForFunction(()=>document.querySelector('#workspace-files button').disabled===false);
 assert.ok(calls.some(c=>c.path.endsWith('/files/proposal.docx')));
 assert.ok(calls.every(c=>c.headers['x-assimilis-session']==='account'));
}));
test('mobile conversation search stays open while typing from another panel',()=>fixture(async page=>{
 await page.setViewport({width:390,height:700});
 await page.click('#dashboard-menu');await page.click('#nav [data-view="tools"]');
 await page.click('#dashboard-menu');
 assert.equal(await page.$eval('#conversation-search',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&getComputedStyle(e).visibility==='visible';}),true);
 await page.type('#conversation-search','Question');
 assert.equal(await page.$eval('#conversation-search',e=>e.value),'Question');
 assert.equal(await page.$eval('#dashboard-menu',e=>e.getAttribute('aria-expanded')),'true');
 assert.equal(await page.$eval('body',e=>e.dataset.view),'chat');
}));
module.exports={fixture};
