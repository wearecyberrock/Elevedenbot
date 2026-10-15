'use strict';
// Real shell, Quantgent sign-up and app controls; local fixtures, no broker or AI calls.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const puppeteer = require('puppeteer');
const { startFixture } = require('./test_quantgent_workstation');
const { AccessService } = require('../modules/access/accessService');
const root = path.resolve(__dirname, '..');
(async () => {
 const fixture = await startFixture();
 const access = new AccessService({file:path.join(fixture.root,'users.json'),env:{DASHBOARD_USER:'hud-admin',DASHBOARD_PASS:'fixture-password'}});
 access.install(fixture.app);
 fixture.app.get('/api/business',(req,res)=>res.json({actor:access.public(req.actor),businesses:[]}));
 fixture.app.get('/api/platform/catalogue',(req,res)=>res.json({bots:[{id:'quantgent',name:'Quantgent',tenant:'quantgent',owner_view:'/quantgent/trader',enabled:true,accessible:true}],tools:[]}));
 fixture.app.get('/chappa/',(req,res)=>res.send('<!doctype html><title>Chappa</title><main><h1>Chappa test workspace</h1><label>Command<input id="command"></label><a href="/studio">Studio</a><a href="/hub">Home</a><a href="/downloads/test.zip" download>Download</a></main><script src="/eden/core.js"></script><script>const host=document.createElement("div");document.body.append(host);EdenCore.create(host);</script>'));
 fixture.app.use(express.static(path.join(root,'public')));
 const browser = await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try {
  const page = await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Desktop size. At the 800x600 default the HUD is taller than the window, so focusing a field scrolls the page and the fixed top bar can cover the next click.
  await page.setViewport({width:1280,height:900});
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(fixture.base)?r.continue():r.respond({status:200,body:''}));
  await page.goto(fixture.base+'/login');
  await page.evaluate(async()=>fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'hud-admin',password:'fixture-password'})}));
  await page.goto(fixture.base+'/hub');
  await page.waitForFunction(()=>!!window.EdenWorkspace&&!!window.EdenConsole);
  await page.evaluate(()=>{window.savedCanvas=document.querySelector('#core canvas');window.savedDocument=document;});
  const stable=async()=>assert.equal(await page.evaluate(()=>document===window.savedDocument&&document.querySelector('#core canvas')===window.savedCanvas&&document.querySelectorAll('canvas.eden-core-canvas').length===1),true);
  const appFrame=()=>page.frames().find(f=>f.parentFrame()===page.mainFrame());
  // The app frame can finish a second load right after its first selector appears; retry the action on the fresh frame.
  const inFrame=async(method,...args)=>{for(let i=0;;i++){try{return await appFrame()[method](...args);}catch(e){if(i>=4||!/context|document|detached|navigation/i.test(e.message))throw e;await new Promise(r=>setTimeout(r,250));}}};
  await page.click('.app-toolkit summary');await page.click('.app-nav a[href="/studio"]');
  await page.waitForFunction(()=>location.pathname==='/studio');
  await appFrame().waitForSelector('#newBtn');await stable();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.hud-presence .jarvis-core')).opacity==='0.25'); // dimmed once the tool has loaded
  await page.click('.app-toolkit summary');await page.click('.app-nav a[href="/quantgent/"]');
  await page.waitForFunction(()=>location.pathname.startsWith('/quantgent'));
  // Workstation uses its own sign-in, not the platform identity.
  await page.evaluate(()=>window.EdenWorkspace.navigate('/quantgent/trader'));
  await appFrame().waitForSelector('#authForm');
  await page.waitForFunction(()=>document.body.dataset.hudState==='signin');
  await stable();
  const quantDoc=await appFrame().evaluate(()=>{window.savedAppDocument=document;return document.querySelectorAll('canvas.eden-core-canvas').length;});assert.equal(quantDoc,0);
  // The sign-in card slides in over the core; type only once it has settled.
  await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().iterations===Infinity));
  await appFrame().click('#tabSignup');await appFrame().type('#email','hud@test.com');await appFrame().type('#password','fixture-password123');await appFrame().click('#authGo');
  await appFrame().waitForSelector('#desk:not([hidden])');
  await page.waitForFunction(()=>document.body.dataset.hudState==='app');
  assert.equal(await appFrame().evaluate(()=>document===window.savedAppDocument),true);await stable();
  // App controls stay functional without a second Eden core.
  await appFrame().click('[data-view=connections]');await appFrame().waitForSelector('#view-connections:not([hidden])');
  await page.evaluate(()=>window.EdenWorkspace.navigate('/chappa/'));
  await appFrame().waitForSelector('#command');await stable();
  assert.equal(await appFrame().$$('canvas.eden-core-canvas').then(x=>x.length),0);
  // Let the panel finish sliding in, otherwise a click can land on the HUD link that is passing over the page.
  await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().iterations===Infinity));
  await inFrame('focus','#command');await page.waitForFunction(()=>document.querySelector('#core').dataset.paused==='true');
  await inFrame('click','h1');await page.waitForFunction(()=>document.querySelector('#core').dataset.paused==='false');
  await inFrame('focus','#command');await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');await page.waitForSelector('.edc-panel:not([hidden])');
  await page.keyboard.press('Escape');await page.waitForSelector('.edc-panel[hidden]');await page.keyboard.press('Escape');
  await page.waitForFunction(()=>location.pathname==='/hub');await stable();
  // Browser history moves between panels without replacing the parent document.
  await page.evaluate(()=>window.EdenWorkspace.navigate('/studio'));await appFrame().waitForSelector('#newBtn');
  await page.evaluate(()=>window.EdenWorkspace.navigate('/chappa/'));await appFrame().waitForSelector('#command');
  await page.goBack();await page.waitForFunction(()=>location.pathname==='/studio');await appFrame().waitForSelector('#newBtn');await stable();
  await page.click('.hud-presence');await page.waitForFunction(()=>location.pathname==='/hub');
  // Back Home the core is drawn at its full home size, not the small size it had during the slide back (needed a reload before).
  await page.waitForFunction(()=>{const h=document.querySelector('#core'),c=h.querySelector('canvas');return h.clientWidth>200&&Math.abs(parseFloat(c.style.width)-Math.min(h.clientWidth,h.clientHeight||h.clientWidth))<2;},{timeout:5000});
  assert.equal(await page.$eval('.page',e=>e.hidden),false);
  // Reduced motion, disabled core, and mobile panels retain all navigation controls.
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setViewport({width:390,height:844});await page.evaluate(()=>window.EdenWorkspace.navigate('/chappa/'));await appFrame().waitForSelector('#command');
  await page.click('.hud-power');assert.equal(await page.$eval('#core canvas',e=>e.hidden),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.$eval('.hud-surface',e=>e.getAnimations().every(a=>a.effect.getTiming().duration<=450)),true);
  await appFrame().click('a[href="/studio"]');await page.waitForFunction(()=>location.pathname==='/studio');await appFrame().waitForSelector('#newBtn');await stable();
  await page.click('.hud-presence');await page.waitForFunction(()=>location.pathname==='/hub');await page.evaluate(()=>window.EdenWorkspace.navigate('/chappa/'));await appFrame().waitForSelector('#command');
  await page.click('.hud-power');assert.equal(await page.$eval('#core canvas',e=>e.hidden),false);
  await page.evaluate(()=>window.EdenWorkspace.navigate('/studio'));await appFrame().waitForSelector('#newBtn');
  fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.screenshot({path:path.join(root,'work/eden-hud-mobile.png')});
  await page.setViewport({width:1440,height:1000});await page.screenshot({path:path.join(root,'work/eden-hud-desktop.png')});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  await page.click('.hud-presence');
  // Navigation system (docs/NAVIGATION.md): one way to each place.
  await page.waitForFunction(()=>location.pathname==='/hub');
  await page.evaluate(()=>window.EdenWorkspace.navigate('/studio'));await appFrame().waitForSelector('#newBtn');
  assert.equal(await page.$('.hud-home'),null,'no extra Home button in the tool header');
  assert.equal(await appFrame().evaluate(()=>document.documentElement.classList.contains('in-eden')),true,'pages know they are inside Eden');
  // Focus: the app fills the whole window, the top bar steps away and the core sits small in the top-right corner.
  await page.click('.hud-wide');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.app-top')).display==='none');
  await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect.getTiming().iterations===Infinity));
  const geo=await page.evaluate(()=>{const s=document.querySelector('.hud-surface').getBoundingClientRect(),p=document.querySelector('.hud-presence').getBoundingClientRect();return {top:Math.round(s.top),h:Math.round(s.height),vh:innerHeight,w:Math.round(s.width),vw:innerWidth,px:Math.round(p.right),py:Math.round(p.top),pw:Math.round(p.width)};});
  assert(geo.top<=1&&Math.abs(geo.h-geo.vh)<=2&&geo.w>=geo.vw-20,'focus fills the window '+JSON.stringify(geo));
  assert(geo.px>geo.vw-80&&geo.py<20&&geo.pw<=60,'core sits small in the top-right corner '+JSON.stringify(geo));
  await page.keyboard.press('Escape'); // Esc leaves focus first; the app stays open
  await page.waitForFunction(()=>document.body.dataset.hudWide==='false'&&location.pathname==='/studio');
  // One theme switch: the open app follows it immediately.
  const themeBefore=await appFrame().evaluate(()=>document.documentElement.dataset.theme);
  await page.click('.app-theme');
  await page.waitForFunction(b=>document.querySelector('iframe[data-eden-app]').contentDocument.documentElement.dataset.theme!==b,{},themeBefore);
  await page.click('.app-theme');
  // A reload or direct link comes back as /hub?open=<path> and reopens the app inside Eden.
  await page.goto(fixture.base+'/hub?open='+encodeURIComponent('/studio'));
  await page.waitForFunction(()=>location.pathname==='/studio'&&!!document.querySelector('.hud-surface:not([hidden])'),{timeout:15000});await appFrame().waitForSelector('#newBtn');
  // Opening an app page directly goes through Home (browser automation normally stays standalone; pretend to be a person).
  await page.evaluateOnNewDocument(()=>Object.defineProperty(navigator,'webdriver',{get:()=>false}));
  await page.goto(fixture.base+'/studio');
  await page.waitForFunction(()=>location.pathname==='/studio'&&!!window.EdenWorkspace&&!!document.querySelector('.hud-surface:not([hidden])'),{timeout:15000});await appFrame().waitForSelector('#newBtn');
  await page.click('.hud-presence');await page.waitForFunction(()=>location.pathname==='/hub');
  // A missing 2D renderer must leave every app control usable.
  await page.evaluateOnNewDocument(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});
  await page.reload();await page.waitForFunction(()=>!!window.EdenWorkspace);
  await page.evaluate(()=>window.EdenWorkspace.navigate('/studio'));await appFrame().waitForSelector('#newBtn');
  assert.equal(await page.$eval('#core',e=>e.dataset.coreUnavailable),'true');
  assert.deepEqual(errors,[]);
  console.log('PASS: single persistent HUD canvas, Quantgent sign-in without reload, working app controls, history, Home/Esc/Ctrl K, typing pause, mobile, reduced motion, low power, full-window focus, theme follow-through and reopen-after-reload.');
 } finally {
  await browser.close();fixture.server.closeAllConnections();await new Promise(r=>fixture.server.close(r));fs.rmSync(fixture.root,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
