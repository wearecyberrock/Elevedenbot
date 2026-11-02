// Assimilis Notes offline: sync down, write offline, upload on reconnect, keep both on a clash, attachments
// added offline, and the installed app opening Notes from the service worker with the server gone.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const STATIC=path.resolve(__dirname,'../static');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const MIME={'.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.html':'text/html'};

async function setup(){
 const vault=new Map([['school/COMP2190/Week 3.md',Buffer.from('# Week 3\nTCP handshake\n')],['attachments/board.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64')]]);
 const saves=[],attaches=[];const sockets=new Set();let down=false;
 const server=http.createServer(async(req,res)=>{
  if(down&&req.url.includes('/api/'))return req.socket.destroy();// airplane mode for the page and its service worker
  const url=new URL(req.url,'http://x');const send=(code,body,type,extra)=>{res.writeHead(code,{'Content-Type':type||'application/json','Cache-Control':'no-store',...(extra||{})});res.end(body);};
  let body=Buffer.alloc(0);for await(const c of req)body=Buffer.concat([body,c]);
  if(url.pathname==='/api/assimilis/notes/index')return send(200,JSON.stringify({account:'acct-one',root:'assimilis-memory',truncated:false,files:[...vault].map(([p,b])=>({path:p,size:b.length,mtime:1,sha256:sha(b),kind:p.endsWith('.md')?'note':'file',conflict:/ copy\)\.md$/.test(p)}))}));
  if(url.pathname==='/api/assimilis/notes/file'){const b=vault.get(url.searchParams.get('path'));return b?send(200,b,url.searchParams.get('path').endsWith('.md')?'text/markdown':'image/png',{'X-Content-SHA256':sha(b)}):send(404,'{}');}
  if(url.pathname==='/api/assimilis/notes/save'){const d=JSON.parse(body);saves.push(d);const cur=vault.get(d.path);
   if(cur&&sha(cur)!==d.base_sha256&&sha(cur)!==sha(d.content)){const copy=d.path.replace(/\.md$/,' ('+d.device+' copy).md');vault.set(copy,Buffer.from(d.content));return send(200,JSON.stringify({ok:true,path:copy,sha256:sha(d.content),conflict:true,conflict_with:d.path}));}
   vault.set(d.path,Buffer.from(d.content));return send(200,JSON.stringify({ok:true,path:d.path,sha256:sha(d.content),conflict:false}));}
  if(url.pathname==='/api/assimilis/notes/attach'){let name=url.searchParams.get('name');if(vault.has('attachments/'+name))name=name.replace(/(\.\w+)$/,' 2$1');vault.set('attachments/'+name,body);attaches.push(name);return send(200,JSON.stringify({ok:true,path:'attachments/'+name,name,size:body.length,sha256:sha(body)}));}
  if(url.pathname==='/notes')return send(200,fs.readFileSync(path.join(STATIC,'notes.html'),'utf8').replaceAll('__WEBUI_VERSION__','t1'),'text/html',{'X-Assimilis-Notes':'1'});
  if(url.pathname==='/sw.js')return send(200,fs.readFileSync(path.join(STATIC,'sw.js'),'utf8').replaceAll('__WEBUI_VERSION__','t1'),'application/javascript');
  if(url.pathname==='/manifest.json')return send(200,fs.readFileSync(path.join(STATIC,'manifest.json')),'application/json');
  if(url.pathname.startsWith('/static/')){const f=path.join(STATIC,url.pathname.slice(8));if(f.startsWith(STATIC)&&fs.existsSync(f)&&fs.statSync(f).isFile())return send(200,fs.readFileSync(f),MIME[path.extname(f)]||'application/octet-stream');return send(404,'missing','text/plain');}
  if(url.pathname==='/')return send(200,'<!doctype html><title>Chat</title><p id=chat>Chat</p>','text/html');
  send(404,'{}');
 });
 server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port+'/';
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage();await page.setViewport({width:1280,height:800});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {vault,saves,attaches,page,browser,origin,errors,offline:async v=>{down=v;await page.setOfflineMode(v);await page.evaluate(e=>window.dispatchEvent(new Event(e)),v?'offline':'online');},
  stopServer:async()=>{for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));},
  close:async()=>{await browser.close();for(const s of sockets)s.destroy();server.close();}};
}
const state=p=>p.$eval('[data-notes-state]',e=>e.textContent);
const until=(p,fn,arg)=>p.waitForFunction(fn,{timeout:15000},arg);

test('notes sync down, offline edits stay on the device, and upload when the connection is back',async()=>{const x=await setup();try{const p=x.page;
 await p.goto(x.origin+'notes');await until(p,()=>document.querySelector('[data-notes-state]').textContent.startsWith('All saved'));
 await p.click('[data-notes-note="school/COMP2190/Week 3.md"]');assert.equal(await p.$eval('[data-notes-editor]',e=>e.value),'# Week 3\nTCP handshake\n');
 await x.offline(true);
 await p.focus('[data-notes-editor]');await p.keyboard.press('End');await p.keyboard.type('Three-way: SYN, SYN-ACK, ACK');
 await until(p,()=>/Offline · saved on this device · 1 waiting to upload/.test(document.querySelector('[data-notes-state]').textContent));
 assert.equal(x.saves.length,0,'nothing reaches the server while offline');
 assert.equal(await p.$eval('[data-notes-note="school/COMP2190/Week 3.md"] .nt-dot',e=>e.textContent),'●','marked as waiting to upload');
 const kept=await p.evaluate(()=>AssimilisNotesSync.notes('acct-one').then(l=>l.map(n=>[n.path,n.dirty,n.content.endsWith('SYN-ACK, ACK')])));
 assert.deepEqual(kept,[['school/COMP2190/Week 3.md',true,true]],'kept in the device database, so closing the page loses nothing');
 await x.offline(false);
 await until(p,()=>document.querySelector('[data-notes-state]').textContent.startsWith('All saved'));
 assert.match(x.vault.get('school/COMP2190/Week 3.md').toString(),/Three-way: SYN, SYN-ACK, ACK$/);
 assert.equal(x.saves.at(-1).base_sha256,sha('# Week 3\nTCP handshake\n'),'uploaded against the version it was written on');
 assert.deepEqual(x.errors,[]);
}finally{await x.close();}});

test('a note changed on two devices keeps both, and a picture added offline uploads and shows',async()=>{const x=await setup();try{const p=x.page;
 await p.goto(x.origin+'notes');await until(p,()=>document.querySelector('[data-notes-state]').textContent.startsWith('All saved'));
 await p.click('[data-notes-note="school/COMP2190/Week 3.md"]');
 await x.offline(true);
 await p.focus('[data-notes-editor]');await p.keyboard.press('End');await p.keyboard.type('written on the bus');
 const input=await p.$('[data-notes-file]');const tmp=require('node:os').tmpdir()+'/board.png';fs.writeFileSync(tmp,x.vault.get('attachments/board.png'));
 await input.uploadFile(tmp);await until(p,()=>document.querySelector('[data-notes-notestate]').textContent.includes('uploads when you are back online'));
 assert.match(await p.$eval('[data-notes-editor]',e=>e.value),/!\[\[board 2\.png\]\]/,'a free name is picked on the device');
 await until(p,()=>document.querySelector('[data-notes-preview] img')&&document.querySelector('[data-notes-preview] img').src.startsWith('blob:'));
 x.vault.set('school/COMP2190/Week 3.md',Buffer.from('# Week 3\nedited on the laptop\n'));
 await x.offline(false);
 await until(p,()=>!document.querySelector('[data-notes-banner]').hidden&&document.querySelector('[data-notes-banner]').textContent.includes('phone copy')||document.querySelector('[data-notes-banner]').textContent.includes('laptop copy'));
 const copy=[...x.vault.keys()].find(k=>/Week 3 \((phone|laptop) copy\)\.md$/.test(k));
 assert.ok(copy,'your version is kept as a copy');assert.equal(x.vault.get('school/COMP2190/Week 3.md').toString(),'# Week 3\nedited on the laptop\n','the other device\'s edit is untouched');
 assert.match(x.vault.get(copy).toString(),/written on the bus/);assert.deepEqual(x.attaches,['board.png'].map(()=>'board 2.png'));
 assert.match(await p.$eval('[data-notes-banner]',e=>e.textContent),/Nothing was lost/);
 await until(p,()=>document.querySelector('[data-notes-state]').textContent.startsWith('All saved'));
 assert.equal(await p.$eval('[data-notes-title]',e=>e.textContent),copy.replace(/\.md$/,''),'you stay on your own text');
 assert.equal(await p.$eval('[data-notes-note="school/COMP2190/Week 3.md"]',e=>!!e),true);
 assert.deepEqual(x.errors,[]);
}finally{await x.close();}});

test('with the server gone, the installed app opens Notes from the service worker',async()=>{const x=await setup();try{const p=x.page;
 await p.goto(x.origin+'notes');await until(p,()=>document.querySelector('[data-notes-state]').textContent.startsWith('All saved'));
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await until(p,()=>navigator.serviceWorker.controller);
 await until(p,async()=>{const c=await caches.keys();for(const k of c){const cache=await caches.open(k);if(await cache.match('./notes')&&await cache.match('./static/assimilis-notes.js?v=t1'))return true;}return false;});
 await x.stopServer();
 await p.goto(x.origin+'?source=pwa',{waitUntil:'domcontentloaded'});
 await until(p,()=>document.querySelector('[data-notes-note="school/COMP2190/Week 3.md"]'));
 assert.equal(await p.title(),'Assimilis Notes');
 assert.match(await p.$eval('[data-notes-banner]',e=>e.textContent),/offline: notes only/i);
 await p.click('[data-notes-note="school/COMP2190/Week 3.md"]');
 await p.focus('[data-notes-editor]');await p.keyboard.press('End');await p.keyboard.type('typed with no server');
 await until(p,()=>/1 waiting to upload/.test(document.querySelector('[data-notes-state]').textContent));
 await p.goto(x.origin+'session/abc',{waitUntil:'domcontentloaded'});await until(p,()=>location.pathname==='/notes'&&document.querySelector('[data-notes-note]'));
 assert.deepEqual(x.errors.filter(e=>!/Failed to fetch|NetworkError/.test(e)),[]);
}finally{await x.close();}});
