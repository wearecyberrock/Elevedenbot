// Assimilis Notes (SilverBullet behind the owner gate): maths drawn, money left alone, Obsidian callouts, the
// Assimilis dark look, only the owner gets in, SilverBullet's proxy/shell/runtime closed, and a note written
// while the server is down reaching the vault once it is back. Runs the pinned binary and a throwaway nginx.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),net=require('node:net'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const HERE=path.resolve(__dirname,'../deployment/assimilis-notes');
const BIN=process.env.ASSIMILIS_NOTES_BIN||'/opt/assimilis-notes/bin/silverbullet';
const skip=fs.existsSync(BIN)?false:'SilverBullet binary not installed (run deployment/assimilis-notes/install.sh or set ASSIMILIS_NOTES_BIN)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const get=(url,opts={})=>new Promise((res,rej)=>{const q=http.request(url,opts,r=>{let b='';r.on('data',c=>b+=c);r.on('end',()=>res({status:r.statusCode,headers:r.headers,body:b}));});q.on('error',rej);q.end(opts.body||'');});

function makeSpace(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assimilis-notes-'));
 fs.cpSync(path.join(HERE,'space/_assimilis'),path.join(dir,'_assimilis'),{recursive:true});
 fs.writeFileSync(path.join(dir,'Assimilis.md'),'# Assimilis\n\nHome.\n');
 fs.mkdirSync(path.join(dir,'school/maths'),{recursive:true});
 fs.writeFileSync(path.join(dir,'school/maths/Algebra.md'),'# Algebra\n\nExpand $x^2+2x+1 = (x+1)^2$ and count $\\binom{10}{3}$.\n\nMoney: it cost $20 and $30 total.\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n\n> [!IMPORTANT] Exam tip\n> Substitute the values.\n\n> [!warning] Careful\n> Never divide by zero.\n');
 fs.writeFileSync(path.join(dir,'school/Spike.md'),'# Spike\n\nfirst line\n');
 fs.mkdirSync(path.join(dir,'.obsidian'));fs.writeFileSync(path.join(dir,'.obsidian/workspace.md'),'hidden\n');
 fs.mkdirSync(path.join(dir,'copilot'));fs.writeFileSync(path.join(dir,'copilot/chat.md'),'hidden\n');
 return dir;
}
async function startNotes(space,port){
 const proc=spawn(path.join(HERE,'run.sh'),[],{env:{...process.env,ASSIMILIS_NOTES_BIN:BIN,ASSIMILIS_NOTES_VAULT:space,ASSIMILIS_NOTES_PORT:String(port)},stdio:'ignore'});
 for(let i=0;i<50;i++){try{if((await get(`http://127.0.0.1:${port}/assimilis/notes/`)).status===200)return proc;}catch{}await sleep(200);}
 proc.kill();throw new Error('Assimilis Notes did not start');
}
async function browser(){return puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});}
const editorText=p=>p.evaluate(()=>document.querySelector('.cm-content')?.innerText||'');

test('notes draw maths, leave money alone, label Obsidian callouts and stay dark',{skip,timeout:90000},async()=>{
 const space=makeSpace(),port=await freePort(),proc=await startNotes(space,port),b=await browser();
 try{const p=await b.newPage();await p.setViewport({width:1200,height:860});await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:'light'}]);
  await p.goto(`http://127.0.0.1:${port}/assimilis/notes/school/maths/Algebra`,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>document.querySelectorAll('.cm-content .katex').length>=3&&document.querySelectorAll('.as-callout').length===2,{timeout:45000});
  await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark'&&getComputedStyle(document.querySelector('#sb-root')).backgroundColor==='rgb(7, 4, 10)',{timeout:20000}).catch(()=>{});
  const r=await p.evaluate(()=>{
   const money=[...document.querySelectorAll('.cm-line')].find(l=>l.textContent.includes('Money'));
   return {theme:document.documentElement.dataset.theme,bg:getComputedStyle(document.querySelector('#sb-root')).backgroundColor,
    money:money.textContent,moneyMaths:money.querySelectorAll('.katex').length,
    block:document.querySelectorAll('.cm-content .katex-display').length,
    callouts:[...document.querySelectorAll('.as-callout')].map(e=>[e.className,e.textContent])};});
  assert.equal(r.theme,'dark','dark even when the device prefers light');
  assert.equal(r.bg,'rgb(7, 4, 10)');
  assert.match(r.money,/it cost \$20 and \$30 total/);assert.equal(r.moneyMaths,0,'money is not maths');
  assert.equal(r.block,1,'the $$ block is drawn as display maths');
  assert.deepEqual(r.callouts,[['as-callout as-callout-key','Important'],['as-callout as-callout-warn','Warning']]);
  await p.waitForFunction(()=>[...document.querySelectorAll('button[title], button[aria-label]')].some(b=>/^Devices/.test(b.title||b.getAttribute('aria-label'))),{timeout:20000});
  const buttons=await p.evaluate(()=>[...document.querySelectorAll('button[title], button[aria-label]')].map(b=>b.title||b.getAttribute('aria-label')));
  for(const want of [/^Devices/,/^Live map/,/^Assimilis chat/])assert.ok(buttons.some(b=>want.test(b)),'top-bar button '+want);
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});

test('only the owner gets in through nginx, and the proxy, shell and runtime stay closed',{skip,timeout:60000},async()=>{
 const space=makeSpace(),sbPort=await freePort(),authPort=await freePort(),webPort=await freePort();
 const proc=await startNotes(space,sbPort);
 const auth=http.createServer((req,res)=>{const ok=/(^|;\s*)owner=1/.test(req.headers.cookie||'');res.writeHead(ok?200:401,ok?{'X-Assimilis-Owner':'shakir'}:{});res.end();});
 await new Promise(r=>auth.listen(authPort,'127.0.0.1',r));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assimilis-notes-nginx-'));
 const snippet=fs.readFileSync(path.join(HERE,'nginx-notes.conf'),'utf8').replace('127.0.0.1:8797','127.0.0.1:'+sbPort).replaceAll('/opt/assimilis/webui/static/',path.resolve(__dirname,'../static')+'/');
 assert.notEqual(snippet,fs.readFileSync(path.join(HERE,'nginx-notes.conf'),'utf8'),'the snippet proxies to 127.0.0.1:8797');
 fs.writeFileSync(path.join(dir,'notes.conf'),snippet);
 fs.writeFileSync(path.join(dir,'nginx.conf'),`user root; daemon off; pid ${dir}/nginx.pid; error_log ${dir}/error.log;
events {}
http { access_log off; client_body_temp_path ${dir}/b; proxy_temp_path ${dir}/p; fastcgi_temp_path ${dir}/f; uwsgi_temp_path ${dir}/u; scgi_temp_path ${dir}/s;
 server { listen 127.0.0.1:${webPort};
  location = /_assimilis_owner_check { internal; proxy_pass http://127.0.0.1:${authPort}/auth; proxy_pass_request_body off; proxy_set_header Content-Length ""; proxy_set_header Cookie $http_cookie; }
  location @assimilis_signin { return 302 /assimilis-login; }
  location @assimilis_access_denied { return 302 /assimilis-access; }
  include ${dir}/notes.conf;
 } }`);
 execFileSync('/usr/sbin/nginx',['-t','-q','-c',path.join(dir,'nginx.conf')]);
 const ng=spawn('/usr/sbin/nginx',['-c',path.join(dir,'nginx.conf')],{stdio:'ignore'});
 try{for(let i=0;i<30;i++){try{await get(`http://127.0.0.1:${webPort}/assimilis/notes`);break;}catch{await sleep(100);}}
  const W=`http://127.0.0.1:${webPort}`,owner={headers:{Cookie:'owner=1'}};
  let r=await get(W+'/assimilis/notes/');assert.equal(r.status,302);assert.equal(r.headers.location.replace(/^https?:\/\/[^/]+/,''),'/assimilis-login','signed-out visitors go to sign-in');
  r=await get(W+'/assimilis/notes');assert.equal(r.status,302);assert.match(r.headers.location,/\/assimilis\/notes\/$/);
  r=await get(W+'/assimilis/notes?pair=ABC1234&name=phone');assert.equal(r.status,302);assert.match(r.headers.location,/\/assimilis\/devices\?pair=ABC1234&name=phone$/,'an old pair link goes to the Devices page');
  r=await get(W+'/assimilis/notes/',owner);assert.equal(r.status,200);assert.match(r.body,/<base href="\/assimilis\/notes\/"/);
  r=await get(W+'/assimilis/notes/.client/manifest.json',owner);assert.equal(JSON.parse(r.body).name,'Assimilis Notes');assert.equal(JSON.parse(r.body).theme_color,'#07040a');
  const icon=await new Promise(res=>http.get(W+'/assimilis/notes/.client/logo-dock.png',r=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>res(Buffer.concat(c)));}));
  assert.ok(icon.equals(fs.readFileSync(path.resolve(__dirname,'../static/assimilis-app-512.png'))),'the home-screen icon is the Assimilis icon');
  r=await get(W+'/assimilis/notes/.fs/school/Spike.md',owner);assert.equal(r.status,200);assert.match(r.body,/first line/);
  for(const [method,url] of [['GET','/assimilis/notes/.proxy/127.0.0.1:'+authPort+'/auth'],['POST','/assimilis/notes/.shell'],['POST','/assimilis/notes/.runtime/lua']]){
   r=await get(W+url,{...owner,method,body:'{"cmd":"id","args":[]}'});assert.equal(r.status,403,url+' is closed at nginx');}
  r=await get(`http://127.0.0.1:${sbPort}/assimilis/notes/.shell`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"cmd":"id","args":[]}'});
  assert.ok(r.status>=400,'the shell is off inside SilverBullet too ('+r.status+')');assert.doesNotMatch(r.body,/uid=/);
  r=await get(`http://127.0.0.1:${sbPort}/assimilis/notes/.fs`,{headers:{'X-Sync-Mode':'true'}});
  const names=JSON.parse(r.body).map(f=>f.name);
  assert.ok(names.includes('school/Spike.md')&&names.includes('_assimilis/Maths.md'));
  assert.deepEqual(names.filter(n=>n.startsWith('.obsidian')||n.startsWith('copilot/')),[],'Obsidian settings and plugin caches stay hidden');
 }finally{ng.kill('SIGQUIT');auth.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});fs.rmSync(dir,{recursive:true,force:true});}
});

test('a note written while the server is down reaches the vault when it comes back',{skip,timeout:120000},async()=>{
 const space=makeSpace(),port=await freePort(),file=path.join(space,'school/Spike.md');let proc=await startNotes(space,port);const b=await browser();
 try{const p=await b.newPage();await p.setViewport({width:1200,height:800});
  await p.goto(`http://127.0.0.1:${port}/assimilis/notes/school/Spike`,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>(document.querySelector('.cm-content')?.innerText||'').includes('first line'),{timeout:45000});await sleep(4000);
  fs.appendFileSync(file,'from another device\n');
  await p.waitForFunction(()=>document.querySelector('.cm-content').innerText.includes('from another device'),{timeout:30000});
  proc.kill('SIGTERM');await sleep(1500);
  await p.click('.cm-content');await p.keyboard.down('Control');await p.keyboard.press('End');await p.keyboard.up('Control');
  await p.keyboard.type('\nwritten while the server was down');await sleep(2500);
  assert.equal(fs.readFileSync(file,'utf8').includes('written while the server was down'),false,'nothing reached the vault yet');
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>(document.querySelector('.cm-content')?.innerText||'').includes('written while the server was down'),{timeout:30000});
  proc=await startNotes(space,port);let up=false;for(let i=0;i<60&&!up;i++){await sleep(1000);up=fs.readFileSync(file,'utf8').includes('written while the server was down');}
  assert.ok(up,'the offline edit is saved once the server is back');
  assert.match(fs.readFileSync(file,'utf8'),/from another device/,'and the other device\'s line is kept');
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});
