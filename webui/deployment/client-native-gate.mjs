import http from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const run=promisify(execFile);
const HOST='elevedenbot.tech', PREFIX='/assimilis-client/';
const cookiePattern=/^__Host-assimilis_account=[A-Za-z0-9_-]{1,256}$/;
function lower(headers={}){return Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]));}
function accountCookie(headers){const p=String(lower(headers).cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-assimilis_account='));return p.length===1&&cookiePattern.test(p[0])?p[0]:null;}
export async function resolveClientActor(headers,{url='http://127.0.0.1:8793/v1/me'}={}){
 const cookie=accountCookie(headers);if(!cookie)return null;
 return new Promise((resolve,reject)=>{
  const q=http.request(url,{headers:{Host:HOST,Cookie:cookie,'X-Assimilis-Session':'account'},signal:AbortSignal.timeout(3000)},r=>{
   if(r.statusCode===401){r.resume();resolve(null);return;}
   if(r.statusCode!==200){r.resume();reject(Error('identity unavailable'));return;}
   let text='';r.setEncoding('utf8');r.on('data',c=>{text+=c;if(text.length>16384)r.destroy(Error('identity too large'));});r.on('error',reject);
   r.on('end',()=>{try{resolve(JSON.parse(text).user||null);}catch{reject(Error('invalid identity'));}});
  });q.on('error',reject);q.end();
 });
}
function eligible(a){return a&&typeof a.id==='string'&&a.id.length>0&&a.id.length<=256&&a.enabled===true&&['client','admin','staff','developer'].includes(a.role);}
export function requestPolicy(req,allowPlatform=false){
 const h=lower(req.headers);if(![HOST,'www.'+HOST].includes(h.host))return 403;
 const unsafe=!['GET','HEAD','OPTIONS'].includes(req.method);
 if(h.origin&&h.origin!=='https://'+h.host)return 403;
 if(unsafe&&!h.origin)return 403;
 if(h['sec-fetch-site']==='cross-site'&&!(req.method==='GET'&&h['sec-fetch-mode']==='navigate'&&h['sec-fetch-dest']==='document'))return 403;
 let pathname;try{pathname=decodeURIComponent(new URL(req.url,'https://'+HOST).pathname);}catch{return 400;}
 if(pathname.split('/').some(s=>s==='..'||s==='.')||/[\\\u0000-\u001f]/.test(pathname))return 400;
 // Platform upgrades and host gateway lifecycle never belong to a client.
 if(!allowPlatform&&unsafe&&/^\/api\/(?:updates?|gateway)(?:\/|$)/.test(pathname.toLowerCase()))return 403;
 return 200;
}
async function ensureNativeWorker(id){
 const {stdout}=await run('/usr/bin/python3',['/opt/assimilis/controlplane/native_workspace.py','ensure',id],{timeout:60000,maxBuffer:16384,env:{PATH:'/usr/sbin:/usr/bin:/sbin:/bin',HOME:'/root',PYTHONDONTWRITEBYTECODE:'1'}});
 const socket=JSON.parse(stdout).socket;
 if(typeof socket!=='string'||!socket.startsWith('/run/assimilis-native-')||!socket.endsWith('.sock'))throw Error('invalid worker socket');
 return socket;
}
function upstreamHeaders(req,actor){
 const h=lower(req.headers),out={};const connectionTokens=String(h.connection||'').toLowerCase().split(',').map(s=>s.trim());
 for(const [k,v] of Object.entries(h)){
  if(['host','cookie','authorization','remote-user','proxy-authorization','connection','keep-alive','transfer-encoding','te','trailer','upgrade'].includes(k)||connectionTokens.includes(k)||k.startsWith('x-forwarded-')||k.startsWith('x-assimilis-')||k.startsWith('x-hermes-')&&k!=='x-hermes-csrf-token')continue;
  out[k]=v;
 }
 return {...out,host:HOST,'x-assimilis-client':actor.id,'x-forwarded-proto':'https','x-forwarded-prefix':PREFIX.slice(0,-1)};
}
function reply(res,status,error){if(res.destroyed||res.writableEnded)return;if(res.headersSent){res.destroy();return;}res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error}));}
function monitor(headers,actor,resolveActor,recheckMs,onRevoke){
 let checking=false,stopped=false;
 const timer=setInterval(async()=>{if(checking||stopped)return;checking=true;try{const a=await resolveActor(headers);if(!eligible(a)||a.id!==actor.id||a.role!==actor.role)onRevoke();}catch{onRevoke();}finally{checking=false;}},recheckMs);timer.unref();
 return ()=>{stopped=true;clearInterval(timer);};
}
export function createBroker({resolveActor=resolveClientActor,ensureWorker=ensureNativeWorker,recheckMs=2000,headerTimeoutMs=15000,bootstrapNativeSession=true}={}){
 const starts=new Map(),jars=new Map();
 function jarFor(actor,headers,socketPath){
  const key=actor.id+'\0'+createHash('sha256').update(accountCookie(headers)||'fixture').digest('hex');
  let jar=jars.get(key);if(!jar||jar.socketPath!==socketPath){jar={socketPath,cookies:new Map(),pending:null};jars.set(key,jar);}
  jar.used=Date.now();for(const [k,v] of jars)if(v.used<Date.now()-28800000)jars.delete(k);
  return jar;
 }
 function captureCookies(jar,headers){for(const cookie of headers['set-cookie']||[]){const match=/^(hermes_session|hermes_profile)=([^;\r\n]*)/.exec(cookie);if(match&&match[2].length<=4096){if(match[2])jar.cookies.set(match[1],match[2]);else jar.cookies.delete(match[1]);}}}
 function nativeHeaders(req,actor,jar){const out=upstreamHeaders(req,actor);if(jar.cookies.size)out.cookie=[...jar.cookies].map(([k,v])=>k+'='+v).join('; ');return out;}
 async function prepareJar(jar,actor){
  if(!bootstrapNativeSession||jar.cookies.has('hermes_session'))return;
  if(!jar.pending)jar.pending=new Promise((resolve,reject)=>{
   const q=http.request({socketPath:jar.socketPath,path:'/api/auth/status',headers:upstreamHeaders({headers:{}},actor),signal:AbortSignal.timeout(headerTimeoutMs)},r=>{
    captureCookies(jar,r.headers);let size=0;r.on('data',c=>{size+=c.length;if(size>32768)r.destroy(Error('native auth response too large'));});r.on('error',reject);r.on('end',()=>r.statusCode===200&&jar.cookies.has('hermes_session')?resolve():reject(Error('native authentication unavailable')));
   });q.on('error',reject);q.end();
  }).finally(()=>{jar.pending=null;});
  await jar.pending;
 }
 async function worker(id){if(!starts.has(id))starts.set(id,Promise.resolve().then(()=>ensureWorker(id)).finally(()=>starts.delete(id)));return starts.get(id);}
 const server=http.createServer(async(req,res)=>{
  let disconnected=false;req.on('aborted',()=>{disconnected=true;});res.on('close',()=>{disconnected=true;});
  const policy=requestPolicy(req,true);if(policy!==200){reply(res,policy,'client_policy_denied');return;}
  let actor;try{actor=await resolveActor(req.headers);}catch{reply(res,503,'identity_unavailable');return;}
  if(!actor){if(req.url==='/'||req.url.startsWith('/session/')){res.writeHead(302,{Location:'/assimilis-login','Cache-Control':'no-store'});res.end();}else reply(res,401,'authentication_required');return;}
  if(!eligible(actor)){reply(res,403,'client_workspace_required');return;}
  const authorityPath=new URL(req.url,'https://'+HOST).pathname;
  if(actor.role!=='developer'&&!['GET','HEAD','OPTIONS'].includes(req.method)&&/^\/api\/(?:updates?|gateway)(?:\/|$)/i.test(decodeURIComponent(authorityPath))){reply(res,403,'developer_authority_required');return;}
  if(req.url==='/api/auth/logout'&&req.method==='POST'){
   const cookie=accountCookie(req.headers);if(!cookie){reply(res,401,'authentication_required');return;}
   const logout=http.request('http://127.0.0.1:8793/v1/logout',{method:'POST',headers:{Host:HOST,Cookie:cookie,Origin:'https://'+HOST,'X-Assimilis-Session':'account','Content-Type':'application/json','Content-Length':'2'},signal:AbortSignal.timeout(5000)},r=>{res.writeHead(r.statusCode,{'Content-Type':'application/json','Cache-Control':'no-store',...(r.headers['set-cookie']?{'Set-Cookie':r.headers['set-cookie']}:{})});r.pipe(res);});logout.on('error',()=>reply(res,503,'logout_unavailable'));logout.end('{}');req.resume();return;
  }
  let socketPath;try{socketPath=await worker(actor.id);}catch{reply(res,503,'isolated_workspace_unavailable');return;}
  if(disconnected||req.destroyed)return;
  const jar=jarFor(actor,req.headers,socketPath);
  try{await prepareJar(jar,actor);}catch{reply(res,503,'native_session_unavailable');return;}
  let fresh;try{fresh=await resolveActor(req.headers);}catch{reply(res,503,'identity_unavailable');return;}
  if(disconnected||req.destroyed)return;
  if(!fresh){reply(res,401,'authentication_required');return;}
  if(!eligible(fresh)||fresh.id!==actor.id||fresh.role!==actor.role){reply(res,403,'client_workspace_required');return;}
  const up=http.request({socketPath,path:req.url,method:req.method,headers:nativeHeaders(req,fresh,jar)});
  let stop=()=>{};let deadline;
  const terminate=()=>{up.destroy();res.destroy();stop();clearTimeout(deadline);};
  stop=monitor(req.headers,fresh,resolveActor,recheckMs,terminate);
  deadline=setTimeout(()=>{reply(res,504,'workspace_header_timeout');up.destroy();stop();},headerTimeoutMs);deadline.unref();
  up.on('response',r=>{
   captureCookies(jar,r.headers);clearTimeout(deadline);
   const headers={...r.headers,'cache-control':'no-store'};delete headers['set-cookie'];delete headers['connection'];
   if(typeof headers.location==='string'&&headers.location.startsWith('/')&&!headers.location.startsWith(PREFIX))headers.location=PREFIX+headers.location.slice(1);
   res.writeHead(r.statusCode,headers);r.pipe(res);r.on('error',terminate);r.on('end',stop);
  });
  up.on('error',()=>{stop();clearTimeout(deadline);reply(res,502,'isolated_workspace_unavailable');});
  res.on('close',()=>{stop();clearTimeout(deadline);up.destroy();});req.on('aborted',terminate);
  let size=0;req.on('data',c=>{size+=c.length;if(size>52*1024*1024){terminate();}});req.pipe(up);
 });
 server.on('upgrade',async(req,client,head)=>{
  let closed=false,q,upstream,deadline,stop=()=>{};
  const prelude=[head];let pendingBytes=head.length;
  const terminate=()=>{if(closed)return;closed=true;stop();clearTimeout(deadline);q?.destroy();upstream?.destroy();client.destroy();};
  const earlyData=c=>{pendingBytes+=c.length;if(pendingBytes>65536){terminate();return;}prelude.push(c);};
  client.on('close',terminate);client.on('end',terminate);client.on('error',terminate);client.on('data',earlyData);client.resume();
  if(pendingBytes>65536){terminate();return;}
  const deny=status=>{if(closed||client.destroyed)return;closed=true;stop();clearTimeout(deadline);q?.destroy();upstream?.destroy();client.end(`HTTP/1.1 ${status} Denied\r\nConnection: close\r\n\r\n`);};
  if(requestPolicy(req)!==200||lower(req.headers).origin!=='https://'+lower(req.headers).host){deny(403);return;}
  let actor,socketPath,jar;
  try{
   actor=await resolveActor(req.headers);if(closed)return;if(!eligible(actor)){deny(actor?403:401);return;}
   socketPath=await worker(actor.id);if(closed)return;
   jar=jarFor(actor,req.headers,socketPath);await prepareJar(jar,actor);if(closed)return;
   const fresh=await resolveActor(req.headers);if(closed)return;
   if(!eligible(fresh)||fresh.id!==actor.id||fresh.role!==actor.role){deny(fresh?403:401);return;}
   actor=fresh;
  }catch{deny(503);return;}
  q=http.request({socketPath,path:req.url,headers:{...nativeHeaders(req,actor,jar),connection:'Upgrade',upgrade:'websocket'}});
  // Check access while headers are pending, not only after a successful upgrade.
  stop=monitor(req.headers,actor,resolveActor,recheckMs,terminate);
  deadline=setTimeout(()=>{deny(504);},headerTimeoutMs);deadline.unref();
  q.on('upgrade',(r,s,uphead)=>{
   upstream=s;clearTimeout(deadline);if(closed){s.destroy();return;}
   client.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(r.headers).filter(([k])=>k!=='set-cookie').map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n');
   client.pause();client.removeListener('data',earlyData);
   for(const chunk of prelude)if(chunk.length)upstream.write(chunk);if(uphead.length)client.write(uphead);
   client.pipe(upstream).pipe(client);upstream.on('close',terminate);upstream.on('error',terminate);
  });q.on('response',r=>{r.resume();deny(r.statusCode);});q.on('error',()=>{if(!closed)deny(502);});q.end();
 });
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){createBroker().listen(8794,'127.0.0.1',()=>console.log('Isolated native client WebUI broker on loopback:8794'));}
