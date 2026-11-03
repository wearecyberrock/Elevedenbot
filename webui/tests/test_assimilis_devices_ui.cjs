// Assimilis Notes Devices panel: pair phones and laptops from the signed-in page; a pair link never approves by itself.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const STATIC=path.resolve(__dirname,'../static');
const SERVER='DOT2HNR-53T5DYP-M7TDLEA-XGDRXIG-VZX4RQR-S4B2JDT-NTQJ5HG-ZF2BWA6',LAPTOP='CW3KE6E-VPKNYV4-PQUSQ2C-MSWXKWY-JMNC7JL-PKWSESR-OVRIGII-RITLTAE',PHONE='5GIUTHO-5VX3IJE-JWU45RR-RFUOZBZ-CUAGSBN-FQ2JDQ2-GVDLTKG-XJVLSAW';

async function setup({available=true}={}){
 const state={two_way:false,devices:[{id:PHONE,name:'phone',connected:true,completion:0,folder:'notSharing',words:'Connected, but it has not accepted the “Assimilis notes” folder yet',protected:true}],pending:[]};
 const posts=[];
 const view=()=>({available:true,server_id:SERVER,folder:{id:'assimilis-notes',type:state.two_way?'sendreceive':'sendonly'},two_way:state.two_way,devices:state.devices,pending:state.pending,offered_incoming:0,warning:''});
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x');let body='';for await(const c of req)body+=c;
  const send=(code,obj,type,extra)=>{res.writeHead(code,{'Content-Type':type||'application/json',...(extra||{})});res.end(typeof obj==='string'||Buffer.isBuffer(obj)?obj:JSON.stringify(obj));};
  if(url.pathname==='/api/assimilis/devices')return send(200,available?view():{available:false,error:'Device sync is not set up on this account',devices:[]});
  if(url.pathname.startsWith('/api/assimilis/devices/')){const d=JSON.parse(body||'{}');posts.push([url.pathname,d]);
   if(url.pathname.endsWith('/approve')){if(d.device_id==='typo')return send(400,{error:'That device ID has a typo (its check letters do not match)'});state.devices.push({id:d.device_id,name:d.name,connected:false,completion:0,folder:'unknown',words:'Offline (Syncthing is not running on it, or it has no connection)',protected:true});return send(200,view());}
   if(url.pathname.endsWith('/remove')){state.devices=state.devices.filter(x=>x.id!==d.device_id);return send(200,view());}
   if(url.pathname.endsWith('/two-way')){state.two_way=true;return send(200,view());}}
  if(url.pathname==='/api/assimilis/notes/index')return send(200,{account:'acct-one',root:'assimilis-memory',truncated:false,files:[]});
  if(url.pathname==='/notes')return send(200,fs.readFileSync(path.join(STATIC,'notes.html'),'utf8').replaceAll('__WEBUI_VERSION__','t1'),'text/html',{'X-Assimilis-Notes':'1'});
  if(url.pathname.startsWith('/static/')){const f=path.join(STATIC,url.pathname.slice(8));if(fs.existsSync(f))return send(200,fs.readFileSync(f),f.endsWith('.css')?'text/css':f.endsWith('.js')?'application/javascript':'application/octet-stream');}
  if(url.pathname==='/sw.js')return send(404,'no','text/plain');
  send(404,{});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port+'/';
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage();await page.setViewport({width:390,height:844});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {page,posts,state,origin,errors,close:async()=>{await browser.close();server.close();}};
}
const until=(p,fn)=>p.waitForFunction(fn,{timeout:10000});

test('devices panel lists devices in plain words, pairs by ID and explains protected sync',async()=>{const x=await setup();try{const p=x.page;
 await p.goto(x.origin+'notes');await until(p,()=>!document.querySelector('[data-notes-devices]').hidden);
 await p.click('[data-notes-devices]');await until(p,()=>document.querySelector('[data-devices-server]').textContent.length>10);
 assert.equal(await p.$eval('[data-devices-server]',e=>e.textContent),SERVER);
 assert.match(await p.$eval('[data-devices-list]',e=>e.textContent),/phone.*has not accepted the “Assimilis notes” folder yet · receiving only until it has everything/);
 assert.match(await p.$eval('[data-devices-mode]',e=>e.textContent),/Protected: the server only sends notes/);
 await p.type('[data-devices-id]','typo');await p.click('[data-devices-form] button[type=submit]');
 await until(p,()=>document.querySelector('[data-devices-status]').textContent.includes('typo'));
 await p.$eval('[data-devices-id]',e=>e.value='');await p.type('[data-devices-id]',LAPTOP);await p.type('[data-devices-name]','laptop');
 await p.click('[data-devices-form] button[type=submit]');await until(p,()=>document.querySelector('[data-devices-status]').textContent.startsWith('Paired.'));
 assert.deepEqual(x.posts.at(-1),['/api/assimilis/devices/approve',{device_id:LAPTOP,name:'laptop'}]);
 assert.match(await p.$eval(`[data-devices-item="${LAPTOP}"]`,e=>e.textContent),/laptop.*Offline/);
 p.once('dialog',d=>d.accept());await p.click(`[data-devices-item="${PHONE}"] button`);await p.waitForFunction(id=>!document.querySelector(`[data-devices-item="${id}"]`),{timeout:10000},PHONE);
 assert.deepEqual(x.posts.at(-1),['/api/assimilis/devices/remove',{device_id:PHONE}]);
 p.once('dialog',d=>d.dismiss());await p.click('[data-devices-mode] button');assert.equal(x.posts.at(-1)[0],'/api/assimilis/devices/remove','saying no keeps protection');
 p.once('dialog',d=>d.accept());await p.click('[data-devices-mode] button');await until(p,()=>document.querySelector('[data-devices-mode]').textContent.startsWith('Two-way sync is on'));
 assert.deepEqual(x.errors,[]);
}finally{await x.close();}});

test('a pair link fills the form and asks, but never pairs by itself',async()=>{const x=await setup();try{const p=x.page;
 await p.goto(x.origin+'notes?pair='+LAPTOP+'&name=laptop');await until(p,()=>document.querySelector('[data-notes-devices-dialog]').open);
 assert.match(await p.$eval('[data-devices-ask]',e=>e.textContent),/A device asked to pair: “laptop” \(CW3KE6E…\)\. Press Pair only if this is your own/);
 assert.equal(await p.$eval('[data-devices-id]',e=>e.value),LAPTOP);
 await new Promise(r=>setTimeout(r,500));assert.deepEqual(x.posts,[],'nothing is approved without pressing Pair');
 await p.click('[data-devices-form] button[type=submit]');await until(p,()=>document.querySelector('[data-devices-status]').textContent.startsWith('Paired.'));
 assert.equal(new URL(await p.url()).searchParams.has('pair'),false,'the link is cleared so a reload does not ask again');
}finally{await x.close();}});

test('accounts without device sync never see the Devices button',async()=>{const x=await setup({available:false});try{const p=x.page;
 await p.goto(x.origin+'notes?pair='+LAPTOP);await new Promise(r=>setTimeout(r,800));
 assert.equal(await p.$eval('[data-notes-devices]',e=>e.hidden),true);assert.equal(await p.$eval('[data-notes-devices-dialog]',e=>e.open),false);assert.deepEqual(x.posts,[]);
}finally{await x.close();}});
