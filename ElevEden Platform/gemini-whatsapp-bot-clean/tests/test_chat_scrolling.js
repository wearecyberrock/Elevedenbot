'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
(async () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n') + fs.readFileSync(path.join(root, 'public/eden/wa-theme.css'), 'utf8');
  const render = html.slice(html.indexOf('const lastCount = {}, pendingNew = {};'), html.indexOf('/* ---------- right-click chat details'));
  const browser = await puppeteer.launch({executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome', headless:true, args:['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, ''));
    const splitMarkup = await page.$eval('.split', node => node.outerHTML);
    for (const [width,height] of [[1440,844], [390,844], [390,480]]) {
      await page.setViewport({width, height});
      await page.setContent(`<html class="wa"><head><style>${css}</style></head><body data-workspace="burmonte">${splitMarkup}</body></html>`);
      await page.$eval('#people', e=>e.innerHTML='<button class="person">Contact</button>'.repeat(80));
      await page.evaluate(code => {
        window.$ = id => document.getElementById(id);
        window.el = (tag, cls, text) => {const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
        window.selected='fixture'; window.histories={fixture:Array.from({length:150},(_,i)=>({role:i%2?'model':'user',text:'Synthetic test message '+i}))};
        window.msgAt=()=>0; window.cleanText=h=>h.text; window.blank=(a,b)=>el('p','',a+b);
        window.dayKey=()=>''; window.dayLabel=()=>''; window.fmtClock=()=>'';
        window.eval(code+'\nwindow.renderThread=renderThread;');
        renderThread(true);
      }, render);
      const metrics = await page.evaluate(() => {
        const t=$('thread'),p=$('people'),s=document.querySelector('.sendbox');
        return {overflow:getComputedStyle(t).overflowY,height:t.clientHeight,scroll:t.scrollHeight,atLatest:t.scrollHeight-t.clientHeight-t.scrollTop<3,composer:s.getBoundingClientRect().bottom,peopleScroll:p.scrollHeight>p.clientHeight,documentHeight:document.documentElement.scrollHeight};
      });
      assert.match(metrics.overflow,/auto|scroll/,'thread must scroll internally');
      assert(metrics.scroll>metrics.height,'long history must overflow thread');
      assert(metrics.atLatest,'opening chat must show latest message');
      assert(metrics.composer<=height, 'composer stays within viewport');
      assert(metrics.peopleScroll, 'contacts scroll independently');
      assert(metrics.documentHeight<=height, 'history must not expand page');
      await page.evaluate(()=>{const t=$('thread');t.scrollTop=200;t.dispatchEvent(new Event('scroll'));});
      assert(await page.$('.newpill'),'reading older messages exposes jump-to-latest even without new replies');
      await page.evaluate(()=>{window.before=$('thread').scrollTop;histories.fixture.push({role:'model',text:'New reply while reading'});renderThread();});
      assert(await page.evaluate(()=>Math.abs($('thread').scrollTop-before)<3),'new reply must preserve reading position');
      assert(await page.$('.newpill'),'new reply exposes jump-to-latest');
      await page.click('.newpill');
      await page.waitForFunction(()=>{const t=document.getElementById('thread');return t.scrollHeight-t.clientHeight-t.scrollTop<3;});
      await page.evaluate(()=>{histories.fixture.push({role:'model',text:'Follow this reply'});renderThread();});
      assert(await page.evaluate(()=>{const t=$('thread');return t.scrollHeight-t.clientHeight-t.scrollTop<3;}),'new replies follow when already at latest');
      console.log(`PASS Wahgwan ${width}px bounded scroll, composer, latest, reading preservation, jump and follow`);
      let imageRequest;
      await page.setRequestInterception(true);
      const holdImage = request => {if(request.url().startsWith('https://fixtures.invalid/delayed.svg'))imageRequest=request;else request.continue();};
      page.on('request',holdImage);
      await page.evaluate(key=>{histories.fixture[1].image='https://fixtures.invalid/delayed.svg?size='+key;renderThread(true);$('thread').scrollTop=500;$('thread').dispatchEvent(new Event('scroll'));},width+'x'+height);
      await page.waitForFunction(()=>!!document.querySelector('#thread img'));
      const anchorBefore=await page.evaluate(()=>{const t=$('thread'),edge=t.getBoundingClientRect().top;const e=[...t.querySelectorAll('.msg')].find(m=>m.getBoundingClientRect().bottom>edge);return {text:e.textContent,offset:e.getBoundingClientRect().top-edge};});
      if(!imageRequest) await new Promise(resolve=>page.once('request',resolve));
      await imageRequest.respond({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="1000"></svg>'});
      await page.waitForFunction(()=>document.querySelector('#thread img').complete);
      const anchorAfter=await page.evaluate(()=>{const t=$('thread'),edge=t.getBoundingClientRect().top;const e=[...t.querySelectorAll('.msg')].find(m=>m.getBoundingClientRect().bottom>edge);return {text:e.textContent,offset:e.getBoundingClientRect().top-edge};});
      assert.equal(anchorAfter.text,anchorBefore.text,'delayed media must not change the message being read');
      assert(Math.abs(anchorAfter.offset-anchorBefore.offset)<3,'delayed media preserves message-relative offset');
      page.off('request',holdImage);await page.setRequestInterception(false);
      console.log(`PASS Wahgwan ${width}x${height} delayed-image reading anchor`);
      await page.evaluate(()=>renderThread(true));
      await page.focus('#thread');
      await page.keyboard.press('PageUp');
      await page.waitForFunction(()=>{const t=$('thread');return t.scrollHeight-t.clientHeight-t.scrollTop>80;});
      assert(await page.$('.newpill'),'keyboard-only scrolling exposes latest control');
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
