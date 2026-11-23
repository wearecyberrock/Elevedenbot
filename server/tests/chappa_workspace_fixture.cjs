'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),readline=require('node:readline'),{spawn}=require('node:child_process');
let chromium;
try{({chromium}=require('playwright'));}catch{({chromium}=require('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const staticRoot=path.resolve(__dirname,'../static');
const vendorRoot=process.env.CHAPPA_XTERM_VENDOR||path.resolve(__dirname,'../../ElevEden Platform/gemini-whatsapp-bot-clean/modules/chappa-bot/public/vendor');
const caseId='11111111-1111-4111-8111-111111111111';
const secondId='22222222-2222-4222-8222-222222222222';
async function fixture(run,{width=1440,height=900,light=false,chatFailure=false,secondCase=false,chatDelay=0,toolbox=false}={}){
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'chappa-browser-'));
 const worker=spawn(process.env.CHAPPA_TEST_PYTHON||'python3',['-u',path.join(__dirname,'chappa_pty_fixture.py'),scratch],{env:{PATH:process.env.PATH,HOME:scratch,SHELL:'/bin/bash',HERMES_HOME:scratch,HERMES_WEBUI_STATE_DIR:scratch,LANG:'C.UTF-8'},stdio:['pipe','pipe','pipe']});
 const pending=new Map(),backlog=new Map(),clients=new Map(),calls=[];let requestId=0,workerErrors='';worker.stderr.on('data',d=>workerErrors+=d);
 const rl=readline.createInterface({input:worker.stdout});rl.on('line',line=>{const d=JSON.parse(line);if(d.request){const handler=pending.get(d.request);pending.delete(d.request);if(d.error)handler.reject(Error(d.error));else handler.resolve(d);return;}if(d.event){const entries=backlog.get(d.session)||[];entries.push(d);backlog.set(d.session,entries);for(const res of clients.get(d.session)||[])res.write(sse(d.event,d.data,d.seq));}});
 const command=(action,body)=>new Promise((resolve,reject)=>{const id=++requestId;pending.set(id,{resolve,reject});worker.stdin.write(JSON.stringify({id,action,body})+'\n');});
 const cases=[{id:caseId,title:'Owned infrastructure',purpose:'business',permission:'Synthetic owned fixture for browser verification.',targets:[{kind:'domain',value:'example.org'}],createdAt:'2026-11-05T12:00:00Z',allowPhotos:true}];
 if(secondCase)cases.push({id:secondId,title:'Second investigation',purpose:'self',permission:'Synthetic second case for isolation verification.',targets:[{kind:'person',value:'fixture_user'}],createdAt:'2026-11-05T13:00:00Z'});
 const jobs=[{id:'fixture-run',caseId,status:'completed',toolId:'nose',target:{kind:'domain',value:'example.org'},createdAt:'2026-11-05T12:01:00Z',result:{summary:'Synthetic public infrastructure evidence.',sources:[{id:'source',name:'Fixture source',status:'completed',url:'https://example.org'}],findings:[{classification:'candidate',summary:'Synthetic finding',value:'fixture.example.org'}],entities:[{id:'entity',type:'domain',canonicalValue:'fixture.example.org',sourceId:'source'},{id:'photo',type:'file',canonicalValue:'fixture.jpg',geo:{lat:18,lon:-77,sourceId:'source',approximate:false}}]}}];
 const sessions=new Map();let sessionCount=0;
 const server=http.createServer(async(req,res)=>{
  try{const p=new URL(req.url,'http://fixture').pathname;let body;
   if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;body=JSON.parse(raw||'{}');}
   calls.push({path:p,method:req.method,body});
   const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
   if(p.startsWith('/api/terminal/')){
    const action=p.split('/').pop();
    if(action==='output'){const sid=new URL(req.url,'http://fixture').searchParams.get('session_id');res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});res.write(': connected\n\n');const subscribers=clients.get(sid)||new Set();subscribers.add(res);clients.set(sid,subscribers);for(const d of backlog.get(sid)||[])res.write(sse(d.event,d.data,d.seq));req.on('close',()=>subscribers.delete(res));return;}
    await command(action,body);return json({ok:true,session_id:body.session_id});
   }
   if(p==='/api/session/new'){const session_id='fixture-session-'+(++sessionCount);sessions.set(session_id,{session_id,messages:[]});return json({session:sessions.get(session_id)});}
   if(p==='/api/session'){const sid=new URL(req.url,'http://fixture').searchParams.get('session_id');return sessions.has(sid)?json({session:sessions.get(sid)}):json({error:'Session not found'},404);}
   if(p==='/api/chat/start'){if(chatFailure)return json({error:'Synthetic provider unavailable'},503);sessions.get(body.session_id).messages.push({role:'user',content:body.message});sessions.get(body.session_id).active_stream_id='fixture-stream-'+body.session_id;return json({stream_id:'fixture-stream-'+body.session_id});}
   if(p==='/api/chat/stream'){res.writeHead(200,{'Content-Type':'text/event-stream'});res.write(': connected\n\n');const timer=setTimeout(()=>{const stream=new URL(req.url,'http://fixture').searchParams.get('stream_id'),session=sessions.get(stream.replace('fixture-stream-',''));if(session){session.active_stream_id=null;session.messages.push({role:'assistant',content:'Assimilis fixture response. Your saved evidence remains available.'});}res.write(sse('token',{text:'Assimilis fixture response. '}));res.write(sse('token',{text:'Your saved evidence remains available.'}));res.write(sse('done',{answer:'Assimilis fixture response. Your saved evidence remains available.'}));res.end();},chatDelay);req.on('close',()=>clearTimeout(timer));return;}
   if(p==='/api/chat/cancel')return json({ok:true,cancelled:true});
   if(p.startsWith('/api/assimilis/chappa/nose')){
    const action=p.split('/').pop();
    if(req.method==='GET')return json({ok:true,available:true,cases,jobs,...(toolbox?{toolbox:{available:true}}:{}),catalog:require('../../organelle/chappa/osint/lib/catalog-status.cjs').inventory([{id:'subfinder',available:true,version:'fixture',license:'MIT'}]).map(r=>toolbox?{...r,...require('../../organelle/chappa/osint/lib/toolbox-catalog.json').find(m=>m.key===r.key),toolboxInstalled:false,manualMenuAvailable:true}:r),tools:[{id:'nose',name:'Nose',available:true,description:'Built-in public-source lookups',targetTypes:['auto','domain'],version:'1',license:'Owner code'},{id:'subfinder',name:'Subfinder',available:true,description:'Passive domain discovery',targetTypes:['domain'],version:'fixture',license:'MIT'},{id:'sherlock',name:'Sherlock',available:false,description:'Username discovery',targetTypes:['person'],reason:'Fixture runtime unavailable'}],capabilities:[{id:'domain',name:'Domain infrastructure',description:'Public domain references.',available:true},{id:'email',name:'Email references',available:true},{id:'file',name:'Photo metadata',available:true}]});
    if(action==='report')return json({ok:true,result:{scans:jobs.filter(j=>j.caseId===body.caseId)}});
    if(action==='case'){const c={id:secondId,title:body.title,purpose:body.purpose,permission:body.permission,targets:body.targets.map(t=>({kind:t.type,value:t.target})),allowPhotos:body.allowPhotos,createdAt:new Date().toISOString()};cases.push(c);return json({ok:true,result:c});}
    if(action==='revoke'){cases.find(c=>c.id===body.caseId).revokedAt=new Date().toISOString();return json({ok:true,result:{}});}
    if(action==='upload')return json({ok:true,result:{id:'fixture-upload'}});
    return json({ok:true,result:{id:'new-run'}});
   }
   if(p.startsWith('/vendor/'))return file(res,path.join(vendorRoot,p.slice(8)));
   if(p.startsWith('/static/')){const f=path.resolve(staticRoot,p.slice(8));if(!f.startsWith(staticRoot+path.sep))return res.writeHead(403).end();return file(res,f);}
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><html class="'+(light?'':'dark')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/style.css"><link rel="stylesheet" href="/static/assimilis.css"><link rel="stylesheet" href="/static/assimilis-chappa.css"><link rel="stylesheet" href="/static/assimilis-redeye.css"><link rel="stylesheet" href="/vendor/xterm.css"></head><body><button id="open">Open Chappa</button><script src="/vendor/xterm.js"></script><script src="/vendor/addon-fit.js"></script><script src="/static/assimilis-chappa-globe.js"></script><script src="/static/assimilis-chappa-osint.js"></script><script src="/static/assimilis-chappa.js"></script></body></html>');
  }catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHAPPA_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.evaluate(()=>AssimilisChappa.open(document.querySelector('#open')));await page.waitForSelector('.as-chappa-ready');await page.click('[data-side=osint]');await page.waitForFunction(()=>document.querySelector('[data-case-select]')?.value);await page.selectOption('[data-case-select]',caseId);await run(page,{calls,cases,jobs,sessions,workerErrors,caseId,secondId});if(errors.length)throw Error(errors.join('\n'));}
 finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));worker.stdin.end();await new Promise(r=>{worker.once('exit',r);setTimeout(()=>{worker.kill();r();},2000).unref();});rl.close();fs.rmSync(scratch,{recursive:true,force:true});}
}
function sse(event,data,seq){return (seq?'id: '+seq+'\n':'')+'event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n';}
function file(res,file){if(!fs.existsSync(file))return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'application/octet-stream');res.end(fs.readFileSync(file));}
module.exports={fixture,caseId,secondId};
