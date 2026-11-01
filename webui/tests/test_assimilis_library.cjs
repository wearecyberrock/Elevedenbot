const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname,'..');
test('Library shows published images, previews and real download links without losing the draft', async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1']});
 try {
  const page=await browser.newPage();
  const downloads=fs.mkdtempSync('/root/.hermes/cache/scratch/library-download-');
  const cdp=await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  const items=[{id:'fixture-panel',title:'NO TRANSPORT',filename:'panel.png',path:'.assimilis-library/assets/panel.png',mime:'image/png'}];
  const png=fs.readFileSync('/root/workspace/text-panels/01-no-transport.png');
  page.on('request',r=>{
   const u=new URL(r.url());
   if(u.hostname!=='library.test')return r.abort();
   if(u.pathname==='/assimilis/')return r.respond({status:200,contentType:'text/html',body:'<html class="dark"><head><link rel="stylesheet" href="/assimilis/static/style.css"><link rel="stylesheet" href="/assimilis/static/assimilis.css"><link rel="stylesheet" href="/assimilis/static/assimilis-library.css"></head><body><div class="layout"><nav class="rail"><div class="as-nav-scroll"></div></nav><aside class="sidebar mobile-open"><div class="sidebar-nav"><div class="as-nav-scroll"></div></div></aside><textarea id="msg">Unsent creative draft</textarea></div></body></html>'});
   if(u.pathname==='/assimilis/api/file'){
    if(u.searchParams.get('session_id')!=='fixture-session') return r.respond({status:400,body:'missing session'});
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({content:JSON.stringify({version:1,items:[...items,{id:'bad',title:'Must not load',filename:'evil.png',path:'../../private.png',mime:'image/png'}]})})});
   }
   if(u.pathname==='/assimilis/api/file/raw')return r.respond({status:200,contentType:'image/png',body:png});
   if(u.pathname.startsWith('/assimilis/static/')){
    const f=path.join(root,'static',path.basename(u.pathname));
    if(fs.existsSync(f))return r.respond({status:200,contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(f)});
   }
   r.respond({status:404,body:''});
  });
  await page.goto('http://library.test/assimilis/');
  await page.evaluate(()=>window.S={workspace:'/root/workspace',activeProfile:'default',session:{session_id:'fixture-session'}});
  // Before implementation the production script is absent: this must fail RED.
  assert.ok(fs.existsSync(path.join(root,'static/assimilis-library.js')),'Library implementation missing');
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'static/assimilis-library.js'),'utf8')});
  for(const width of [1280,390]){
   await page.setViewport({width,height:780});
   const nav=width>640?'.rail':'.sidebar-nav';
   await page.click(nav+' [data-open-library]');
   await page.waitForSelector('.as-library-card img');
   assert.equal(await page.$eval('.as-library-card h3',e=>e.textContent),'NO TRANSPORT');
   assert.ok(await page.$eval('.as-library-card img',e=>e.complete&&e.naturalWidth>0));
   const href=await page.$eval('.as-library-card a[download]',e=>e.href);
   assert.ok(href.startsWith('http://library.test/assimilis/api/file/raw?'));
   assert.equal(new URL(href).searchParams.get('path'),items[0].path);
   assert.equal(await page.$$eval('.as-library-card',cards=>cards.length),1,'Unsafe paths must not appear');
   if(width===1280){
    await page.click('.as-library-card a[download]');
    const file=path.join(downloads,'panel.png');
    for(let i=0;i<60&&!fs.existsSync(file);i++)await new Promise(r=>setTimeout(r,50));
    assert.ok(fs.existsSync(file),'Click must save a real file');
    assert.deepEqual(fs.readFileSync(file),png,'Downloaded bytes must match the image');
   }
   await page.click('[data-library-preview]');
   assert.ok(await page.$eval('.as-library-preview img',e=>e.complete&&e.naturalWidth>0));
   assert.ok(await page.$eval('#assimilisLibrary',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}));
   await page.screenshot({path:`/root/.hermes/cache/scratch/library-${width}.png`});
   await page.keyboard.press('Escape');
   assert.equal(await page.$('#assimilisLibrary'),null);
   assert.equal(await page.$eval('#msg',e=>e.value),'Unsent creative draft');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('Library is a full page with group tabs, adds any file and writes a linked memory-vault note', async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1']});
 try {
  const page=await browser.newPage();await page.setViewport({width:1280,height:800});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  let index={version:1,items:[{id:'logo',title:'Logo',filename:'logo.png',path:'.assimilis-library/assets/logo.png',mime:'image/png',group:'Burmonte'}]};
  let saved=null;
  const png=fs.readFileSync('/root/workspace/text-panels/01-no-transport.png');
  page.on('request',r=>{
   const u=new URL(r.url());
   if(u.hostname!=='library.test')return r.abort();
   if(u.pathname==='/assimilis/')return r.respond({status:200,contentType:'text/html',body:'<html class="dark"><head><link rel="stylesheet" href="/assimilis/static/style.css"><link rel="stylesheet" href="/assimilis/static/assimilis.css"><link rel="stylesheet" href="/assimilis/static/assimilis-library.css"></head><body><div class="layout"><nav class="rail"><div class="as-nav-scroll"></div></nav><aside class="sidebar mobile-open"><div class="sidebar-nav"><div class="as-nav-scroll"></div></div></aside><textarea id="msg">Unsent creative draft</textarea></div></body></html>'});
   if(u.pathname==='/assimilis/api/file'&&u.searchParams.get('path')==='.assimilis-library/index.json')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({content:JSON.stringify(index)})});
   if(u.pathname==='/assimilis/api/file')return r.respond({status:404,body:'{}'});
   if(u.pathname==='/assimilis/api/file/raw')return r.respond({status:200,contentType:'image/png',body:png});
   if(u.pathname==='/assimilis/api/file/save'){saved=JSON.parse(r.postData());index=JSON.parse(saved.content);return r.respond({status:200,contentType:'application/json',body:'{"ok":true}'});}
   if(u.pathname.startsWith('/assimilis/static/')){
    const f=path.join(root,'static',path.basename(u.pathname));
    if(fs.existsSync(f))return r.respond({status:200,contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(f)});
   }
   r.respond({status:404,body:''});
  });
  await page.goto('http://library.test/assimilis/');
  await page.evaluate(()=>window.S={workspace:'/root/workspace',activeProfile:'default',session:{session_id:'fixture-session'}});
  // Multipart bodies are invisible to request interception: record uploads inside the page instead.
  await page.evaluate(()=>{window.__uploads=[];const real=window.fetch;window.fetch=async(url,opts={})=>{
   if(String(url).includes('api/workspace/upload')){const f=opts.body.get('file');window.__uploads.push({name:f.name,dir:opts.body.get('path'),session:opts.body.get('session_id'),body:await f.text()});
    return new Response(JSON.stringify({filename:f.name,mime:f.type}),{status:200,headers:{'Content-Type':'application/json'}});}
   return real(url,opts);};});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'static/assimilis-library.js'),'utf8')});
  await page.click('.rail [data-open-library]');
  await page.waitForSelector('.as-library-card');
  assert.ok(await page.$eval('#assimilisLibrary',e=>{const r=e.getBoundingClientRect();return r.width>=innerWidth-1&&r.height>=innerHeight-1;}),'the Library fills the screen like a page');
  assert.deepEqual(await page.$$eval('[data-library-tab]',ts=>ts.map(t=>t.textContent)),['Home','Images','Audio & video','Documents','Skills','Burmonte']);
  await page.select('[data-library-group]','Burmonte');
  const input=await page.$('[data-library-file]');
  const file=path.join(fs.mkdtempSync('/tmp/library-upload-'),'Price list 2026.pdf');fs.writeFileSync(file,'%PDF-1.4 fixture');
  await input.uploadFile(file);
  await page.waitForFunction(()=>document.querySelectorAll('.as-library-card').length===2,{timeout:5000}).catch(async()=>{throw new Error('status: '+await page.$eval('.as-library-status',s=>s.textContent));});
  const uploads=await page.evaluate(()=>window.__uploads);
  assert.equal(uploads[0].dir,'.assimilis-library/assets');assert.equal(uploads[0].session,'fixture-session');
  assert.equal(uploads[0].name,'Price-list-2026.pdf','names are made safe for the Library index');
  assert.equal(saved.path,'.assimilis-library/index.json');
  const added=index.items.at(-1);
  assert.equal((added.title),'Price list 2026');assert.equal(added.group,'Burmonte');assert.equal(added.path,'.assimilis-library/assets/Price-list-2026.pdf');
  const note=uploads.find(u=>u.dir==='assimilis-memory/library');
  assert.ok(note,'a note lands in the memory vault');assert.equal(note.name,'Price-list-2026.md');
  assert.match(note.body,/\[\[Design Library\]\]/);assert.match(note.body,/\[\[Burmonte\]\]/);assert.match(note.body,/type: library-file/);
  await page.click('[data-library-tab="documents"]');
  assert.deepEqual(await page.$$eval('.as-library-card h3',h=>h.map(e=>e.textContent)),['Price list 2026']);
  await page.click('[data-library-tab="images"]');
  assert.deepEqual(await page.$$eval('.as-library-card h3',h=>h.map(e=>e.textContent)),['Logo']);
  // A skill bundle goes to its own folder in a Skills group, ready to be assimilated.
  const skill=path.join(path.dirname(file),'scrolcraft.skill');fs.writeFileSync(skill,'PK fixture');
  await page.click('[data-library-tab="home"]');
  await (await page.$('[data-library-file]')).uploadFile(skill);
  await page.waitForFunction(()=>document.querySelectorAll('.as-library-card').length===3,{timeout:5000});
  const sent=await page.evaluate(()=>window.__uploads);
  assert.deepEqual(sent.filter(u=>u.dir.startsWith('.assimilis-library/skills')).map(u=>[u.dir,u.name]),[['.assimilis-library/skills/scrolcraft','scrolcraft.zip']]);
  const entry=index.items.at(-1);
  assert.deepEqual([entry.kind,entry.group,entry.path,entry.title],['skill','Skills','.assimilis-library/skills/scrolcraft','scrolcraft']);
  await page.click('[data-library-tab="skills"]');
  assert.deepEqual(await page.$$eval('.as-library-card h3',h=>h.map(e=>e.textContent)),['scrolcraft']);
  assert.equal(await page.$('.as-library-card a[download]'),null,'a skill folder has no single file to download');
  // A whole folder keeps its structure and becomes a group; audio and video play in place.
  const folder=path.join(path.dirname(file),'Shoot 1');fs.mkdirSync(path.join(folder,'raw'),{recursive:true});
  fs.writeFileSync(path.join(folder,'intro.mp3'),'ID3 fixture');fs.writeFileSync(path.join(folder,'raw','clip.mp4'),'mp4 fixture');
  await page.click('[data-library-tab="home"]');
  assert.equal(await page.$eval('[data-library-folder]',i=>i.webkitdirectory),true,'Add folder picks whole folders');
  // Headless Chrome cannot pick a folder, so give the files their folder paths as the folder picker would.
  await page.select('[data-library-group]','');
  // Swap in a fresh file input so only the folder-path upload below runs.
  await page.$eval('[data-library-file]',input=>{const twin=input.cloneNode();twin.id='folder-twin';twin.removeAttribute('data-library-file');input.after(twin);});
  await (await page.$('#folder-twin')).uploadFile(path.join(folder,'intro.mp3'),path.join(folder,'raw','clip.mp4'));
  await page.$eval('#folder-twin',twin=>{const target=document.querySelector('[data-library-folder]');Object.defineProperty(target,'files',{value:twin.files,configurable:true});});
  await page.$eval('[data-library-folder]',input=>{for(const f of input.files)Object.defineProperty(f,'webkitRelativePath',{value:f.name==='intro.mp3'?'Shoot 1/intro.mp3':'Shoot 1/raw/clip.mp4'});input.dispatchEvent(new Event('change'));});
  for(let i=0;i<100&&index.items.filter(x=>x.group==='Shoot 1').length<2;i++)await new Promise(r=>setTimeout(r,50));
  // Home shows the folder as one tile; its files stay inside it, with a path back.
  await page.waitForSelector('[data-library-open-folder="Shoot-1"]',{timeout:5000});
  const folderItems=index.items.filter(i=>i.group==='Shoot 1');
  assert.deepEqual(folderItems.map(i=>i.path).sort(),['.assimilis-library/assets/Shoot-1/intro.mp3','.assimilis-library/assets/Shoot-1/raw/clip.mp4']);
  assert.equal(await page.$$eval('.as-library-card',c=>c.length),3,'folder files are not mixed into Home');
  assert.ok(await page.$('[data-library-tab="folder:Shoot-1"]'),'each folder is listed in the sidebar');
  await page.click('[data-library-open-folder="Shoot-1"]');
  assert.deepEqual(await page.$$eval('.as-library-crumbs button, .as-library-crumbs [aria-current]',c=>c.map(e=>e.textContent)),['Home','Shoot-1']);
  assert.equal(await page.$$eval('.as-library-card audio',m=>m.length),1);
  await page.click('[data-library-open-folder="Shoot-1/raw"]');
  assert.equal(await page.$$eval('.as-library-card video',m=>m.length),1);
  await page.click('.as-library-crumbs button');
  assert.ok(await page.$('[data-library-open-folder="Shoot-1"]'),'the path leads back Home');
  await page.type('[aria-label="Search Library"]','clip');
  assert.match(await page.$eval('.as-library-card .as-library-filename',e=>e.textContent),/in Shoot-1\/raw/,'search reaches into folders and says where');
  await page.$eval('[aria-label="Search Library"]',e=>{e.value='';e.dispatchEvent(new Event('input'));});
  await page.click('[data-library-tab="media"]');
  assert.equal(await page.$$eval('.as-library-card audio, .as-library-card video',m=>m.length),2);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
