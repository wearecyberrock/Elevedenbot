'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('Wha Gwan navigation keeps icons and labels inside nonshrinking touch targets',async()=>{
 const b=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const p=await b.newPage();await p.setRequestInterception(true);p.on('request',r=>r.abort());
 const root=path.join(__dirname,'../deployment');const html=fs.readFileSync(path.join(root,'wahgwan.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,'');
 await p.setContent(html);await p.addStyleTag({content:fs.readFileSync(path.join(root,'wahgwan.css'),'utf8')});await p.evaluate(()=>{document.querySelector('#workspace').hidden=false;document.querySelector('[data-view=system]').hidden=false;document.querySelector('#assimilis-link').hidden=false;});
 for(const [width,height] of [[1024,500],[1440,640],[390,700],[320,568],[760,500]]){
  await p.setViewport({width,height});const failures=await p.evaluate(()=>{const errors=[];for(const e of [...document.querySelectorAll('#nav>button,#nav>.nav-link')].filter(e=>!e.hidden)){const box=e.getBoundingClientRect(),icon=e.querySelector('.icon').getBoundingClientRect(),text=e.lastElementChild.getBoundingClientRect();if(icon.height<31.9||icon.bottom>text.top+.5||text.bottom>box.bottom+.5||text.right>box.right+.5||text.left<box.left-.5||box.height<44)errors.push({label:e.textContent.trim(),box:box.toJSON(),icon:icon.toJSON(),text:text.toJSON()});}return errors;});
  await p.screenshot({path:path.join(process.env.ASSIMILIS_EVIDENCE||'/root/.hermes/cache/scratch',`wahgwan-nav-${process.env.EVIDENCE_PHASE||'after'}-${width}.png`)});assert.deepEqual(failures,[],`${width}x${height} navigation overlap`);
  await p.$eval('[data-view=system]',e=>e.scrollIntoView({block:'nearest',inline:'nearest'}));assert.ok(await p.$eval('[data-view=system]',e=>{const b=e.getBoundingClientRect(),n=e.parentElement.getBoundingClientRect();return b.top>=n.top-.5&&b.bottom<=n.bottom+.5&&b.left>=n.left-.5&&b.right<=n.right+.5;}),`System remains scroll-reachable at ${width}: ${JSON.stringify(await p.$eval('[data-view=system]',e=>({button:e.getBoundingClientRect().toJSON(),nav:e.parentElement.getBoundingClientRect().toJSON(),scroll:e.parentElement.scrollTop})))}`);
 }
 }finally{await b.close();}
});
