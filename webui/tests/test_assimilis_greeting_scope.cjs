const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('shared native greeting never assumes a client is the creator',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
  const page=await browser.newPage();
  await page.setContent('<!doctype html><html><body><header class="app-titlebar"></header><main class="main"><section class="messages-shell"><div id="messages"></div></section><h1 data-i18n="empty_title"></h1></main><textarea id="msg">Private draft</textarea><button id="btnSend">Send</button></body></html>');
  await page.addScriptTag({content:fs.readFileSync(path.resolve(__dirname,'../static/assimilis-presence.js'),'utf8')});
  assert.equal(await page.$eval('#assimilisGreeting',e=>e.textContent),'Welcome back.');
  assert.equal(await page.$eval('[id="assimilisGreeting"]',e=>e.textContent.includes('Shakir')),false);
  assert.equal(await page.$eval('h1',e=>e.textContent),'What are we working on?');
  assert.equal(await page.$eval('#msg',e=>e.value),'Private draft');
 }finally{await browser.close();}
});
