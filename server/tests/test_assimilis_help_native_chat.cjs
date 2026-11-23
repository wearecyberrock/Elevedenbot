// Signed-in help: a movable Chat button and a movable, non-modal window holding the real chat.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const dep=path.resolve(__dirname,'../deployment');
const page_=(body,head='')=>`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assimilis-help.css">${head}<script defer src="/assimilis-help.js"></script></head><body>${body}</body></html>`;
async function fixture({owner=true}={},fn){
 const hits={chat:0,probe:0};
 const server=http.createServer((q,r)=>{
  const u=new URL(q.url,'http://x');
  if(u.pathname==='/assimilis-help.js'){r.setHeader('Content-Type','text/javascript');return r.end(fs.readFileSync(path.join(dep,'help.js')));}
  if(u.pathname==='/assimilis-help.css'){r.setHeader('Content-Type','text/css');return r.end(fs.readFileSync(path.join(dep,'help.css')));}
  if(u.pathname==='/assimilis/static/assimilis-tools.json'){hits.probe++;if(!owner){r.writeHead(302,{Location:'/assimilis-login'});return r.end();}r.setHeader('Content-Type','application/json');return r.end('{"tools":[]}');}
  if(u.pathname==='/assimilis/'){hits.chat++;r.setHeader('Content-Type','text/html');return r.end(page_('<main id="real-chat">Real Assimilis chat</main><textarea id="msg"></textarea>'));}
  r.setHeader('Content-Type','text/html');r.end(page_('<main><h1>Tool</h1><input id="tool-field" value=""></main>'));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage();await page.setViewport({width:1280,height:800});await fn({page,browser,base,hits});}
 finally{await browser.close();await new Promise(r=>server.close(r));}
}
const rect=(page,sel)=>page.$eval(sel,e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};});
async function dragMouse(page,sel,dx,dy){const b=await rect(page,sel);const x=b.x+b.w/2,y=b.y+Math.min(b.h/2,20);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();}
const frameChat=async page=>{const h=await page.waitForSelector('#assimilis-help-frame');for(let i=0;i<50;i++){const f=await h.contentFrame();if(f&&await f.$('#real-chat'))return f;await new Promise(r=>setTimeout(r,100));}throw new Error('chat never loaded in the window');};

test('on a tool page the Chat button floats, drags without opening, and opens the real chat in a window',()=>fixture({},async({page,base,hits})=>{
 await page.goto(base+'/assimilis/quantgent/?token=DO_NOT_FORWARD#PRIVATE');
 await page.waitForSelector('#assimilis-help-open');
 const before=await rect(page,'#assimilis-help-open');
 await dragMouse(page,'#assimilis-help-open',-400,-300);
 const after=await rect(page,'#assimilis-help-open');
 assert.ok(after.x<before.x-300&&after.y<before.y-200,'button moved');
 assert.equal(await page.$eval('#assimilis-help-window',e=>e.hidden),true,'a drag is not a click');
 await page.click('#assimilis-help-open');
 await page.waitForSelector('#assimilis-help-window:not([hidden])');
 assert.equal(await page.$eval('#assimilis-help-frame',e=>e.getAttribute('src')),'/assimilis/','no query, fragment or page values forwarded');
 const chat=await frameChat(page);
 assert.equal(await chat.$('#assimilis-help-open'),null,'no second Chat button inside the window');
 assert.equal(await page.url().includes('/assimilis/quantgent/'),true,'still on the tool');
}));

test('the window is non-modal, movable, keeps the chat loaded when closed and reopened',()=>fixture({},async({page,base,hits})=>{
 await page.goto(base+'/hes');
 await page.click('#assimilis-help-open');await frameChat(page);
 await page.type('#tool-field','still usable');
 assert.equal(await page.$eval('#tool-field',e=>e.value),'still usable','the tool underneath keeps working');
 const w0=await rect(page,'#assimilis-help-window');
 await dragMouse(page,'#assimilis-help-move',-500,-200);
 const w1=await rect(page,'#assimilis-help-window');
 assert.ok(w1.x<w0.x-300&&w1.y<w0.y-100,'window moved '+JSON.stringify({w0,w1}));
 assert.ok(w1.x>=0&&w1.y>=0,'window stays on screen');
 await page.focus('#assimilis-help-move');await page.keyboard.press('ArrowRight');
 assert.ok((await rect(page,'#assimilis-help-window')).x>w1.x,'arrow keys move the window');
 assert.equal(await page.$eval('#assimilis-help-window',e=>getComputedStyle(e).resize),'both','resizable');
 await page.click('#assimilis-help-close');
 assert.equal(await page.$eval('#assimilis-help-window',e=>e.hidden),true);
 await page.click('#assimilis-help-open');await page.waitForSelector('#assimilis-help-window:not([hidden])');
 assert.equal(hits.chat,1,'reopening does not reload the chat');
 await page.keyboard.press('Escape');
 assert.equal(await page.$eval('#assimilis-help-window',e=>e.hidden),true,'Escape closes');
 assert.equal(await page.$eval('#assimilis-help-open',e=>e===document.activeElement),true,'focus returns to the button');
}));

test('the window fits a phone screen',()=>fixture({},async({page,base})=>{
 await page.setViewport({width:390,height:700,isMobile:true,hasTouch:true});
 await page.goto(base+'/wahgwan');
 await page.tap('#assimilis-help-open');await frameChat(page);
 const r=await rect(page,'#assimilis-help-window');
 assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=390&&r.y+r.h<=700,'inside the screen '+JSON.stringify(r));
}));

test('a client or staff browser gets its own workspace in a tab, never the creator chat',()=>fixture({owner:false},async({page,browser,base,hits})=>{
 await page.goto(base+'/wahgwan');
 const popup=new Promise(resolve=>browser.once('targetcreated',resolve));
 await page.click('#assimilis-help-open');
 const p=await(await popup).page();
 await p.waitForFunction(()=>location.pathname==='/assimilis-app');
 assert.equal(hits.probe,1);
 assert.equal(await page.$eval('#assimilis-help-window',e=>e.hidden),true);
 assert.equal(await page.$eval('#assimilis-help-frame',e=>e.getAttribute('src')),null,'creator chat never loaded');
 assert.equal(hits.chat,0);
}));

test('in the native workspace the button sits in the titlebar and still opens the window',()=>fixture({},async({page,base})=>{
 await page.goto(base+'/assimilis/session/abc');
 await page.evaluate(()=>{const t=document.createElement('div');t.className='app-titlebar';t.innerHTML='<div class="as-presence-toolbar"></div>';document.body.prepend(t);});
 await page.waitForSelector('.as-presence-toolbar #assimilis-help.ah-docked');
 await page.click('#assimilis-help-open');await frameChat(page);
 const r=await rect(page,'#assimilis-help-window');
 assert.ok(r.w>=280&&r.h>=280,'window is visible '+JSON.stringify(r));
}));
