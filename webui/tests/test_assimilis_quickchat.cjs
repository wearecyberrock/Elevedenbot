const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '..');
const evidence = '/opt/assimilis/reports';
async function fixture(run) {
 const browser = await puppeteer.launch({headless:true, executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
 const page = await browser.newPage(); await page.setViewport({width:1280,height:800});
 await page.setRequestInterception(true);
 const calls = []; let release;
 page.on('request', async r => {
  const u=new URL(r.url()); if(u.hostname!=='quickchat.test') return r.abort();
  const files={'/assimilis-app':'app.html','/assimilis-app.js':'app.js','/assimilis-app.css':'app.css'};
  const shared={'/assimilis-shell.css':'style.css','/assimilis-brand.css':'assimilis.css'};
  if(shared[u.pathname])return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(root,'static',shared[u.pathname]))});
  if(files[u.pathname]) return r.respond({status:200,contentType:u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(root,'deployment',files[u.pathname]))});
  calls.push({url:u.pathname+u.search,method:r.method(),body:r.postData()});
  let data={};
  if(u.pathname.endsWith('/me')) data={user:{id:'fixture',username:'Fixture',role:'client'}};
  else if(u.pathname.endsWith('/settings')) data={settings:{enabled:true,provider:'fixture',model:'fixture'}};
  else if(u.pathname.endsWith('/integrations')) data={integrations:[]};
  else if(u.pathname.endsWith('/google')) data={google:{configured:true,connected:false,parts:[]}};
  else if(u.pathname.endsWith('/chatgpt')) data={chatgpt:{connected:false}};
  else if(u.pathname.endsWith('/tool-keys')) data={tool_keys:[]};
  else if(u.pathname.endsWith('/messages') && r.method()==='POST') await new Promise(resolve=>{release=resolve;});
  else if(u.pathname.endsWith('/messages')) data={messages:[]};
  return r.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto('https://quickchat.test/assimilis-app'); await page.waitForFunction(()=>document.body.dataset.ready==='true');
 await run(page,browser,calls,()=>release?.());
 } finally {await browser.close();}
}
test('floating chat moves the existing composer, preserves draft, restores focus and fits mobile',()=>fixture(async page=>{
 await page.type('#agent-text','Unsent draft');
 for(const width of [1280,390,320]) {
  await page.setViewport({width,height:700});
  await page.screenshot({path:`${evidence}/quickchat-before-${width}.png`});
  assert.ok(await page.$('#quick-chat-open'),'Quick chat entry exists');
  if(width<=640)await page.click('#dashboard-menu');
  await page.click('#nav [data-view="connect"]'); await page.click('#quick-chat-open');
  assert.equal(await page.$eval('#quick-chat-dialog',e=>e.open),true);
  assert.equal(await page.$eval('#agent-text',e=>e.value),'Unsent draft');
  assert.equal(await page.$eval('#agent-text',e=>e===document.activeElement),true);
  assert.equal(await page.$eval('#quick-chat-dialog',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);
  await page.screenshot({path:`${evidence}/quickchat-after-${width}.png`});
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#quick-chat-open',e=>e===document.activeElement),true);
  assert.equal(await page.$eval('#agent-text',e=>e.value),'Unsent draft');
 }
}));
module.exports={fixture};
