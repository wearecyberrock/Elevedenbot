import http from 'node:http';
import {readFileSync,mkdirSync,writeFileSync,renameSync,appendFileSync,readdirSync,openSync,fsyncSync,closeSync,unlinkSync} from 'node:fs';
import {timingSafeEqual,randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const slug=v=>{if(typeof v!=='string'||!/^([a-z0-9][a-z0-9-]{0,62})$/.test(v))fail(400,'Invalid identifier');return v;};
const text=(v,max=40000)=>{if(typeof v!=='string'||v.length>max)fail(400,'Invalid text');return v;};
export const digest=v=>createHash('sha256').update(v).digest('hex');
function atomic(file,value){
 const tmp=file+'.'+randomUUID()+'.tmp';let fd;
 try{fd=openSync(tmp,'wx',0o600);writeFileSync(fd,JSON.stringify(value,null,2));fsyncSync(fd);closeSync(fd);fd=undefined;renameSync(tmp,file);const d=openSync(join(file,'..'),'r');try{fsyncSync(d);}finally{closeSync(d);}}
 finally{if(fd!==undefined)closeSync(fd);try{unlinkSync(tmp);}catch{}}
}
export function createService({stateDir,tokenFile}){
 mkdirSync(join(stateDir,'bots'),{recursive:true,mode:0o700});
 const botFile=id=>join(stateDir,'bots',slug(id),'bot.json');
 const load=id=>{try{return JSON.parse(readFileSync(botFile(id),'utf8'));}catch(e){if(e.status)throw e;if(e.code==='ENOENT')fail(404,'Bot not found');throw e;}};
 const save=(bot,event)=>{
  const audit={event,at:new Date().toISOString(),actor:'authenticated-owner-operator',botId:bot.config.id};
  bot.audit=[...(bot.audit||[]),audit];
  atomic(botFile(bot.config.id),bot);
  appendFileSync(join(stateDir,'audit.log'),JSON.stringify(audit)+'\n',{mode:0o600});
 };
 return http.createServer(async(req,res)=>{
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
  if(req.method==='GET' && req.url==='/health')return send(200,{product:'Assimilis',component:'Wha Gwan',transport:'not-configured'});
  let token;try{token=readFileSync(tokenFile,'utf8').trim();if(!token)throw Error();}catch{return send(503,{error:'Sidecar token unavailable'});}
  const actual=Buffer.from(String(req.headers['x-hermes-sidecar-token']||'')),expected=Buffer.from(token);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(401,{error:'Unauthorized'});
  try{
   let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>65536)fail(413,'Body too large');chunks.push(c);}
   let body={};if(size){try{body=JSON.parse(Buffer.concat(chunks));}catch{fail(400,'Invalid JSON');}if(!body||Array.isArray(body)||typeof body!=='object')fail(400,'Expected object');}
   const parts=new URL(req.url,'http://localhost').pathname.split('/').filter(Boolean).map(x=>decodeURIComponent(x));
   if(parts[0]==='bots'&&parts.length===1){
    if(req.method==='GET')return send(200,{bots:readdirSync(join(stateDir,'bots'),{withFileTypes:true}).filter(d=>d.isDirectory()&&/^[a-z0-9-]+$/.test(d.name)).map(d=>{const b=load(d.name);return {id:b.config.id,label:b.config.label,paused:b.paused,transport:'not-configured'};})});
    if(req.method==='POST'){
     const id=slug(body.id),label=text(body.label,100),playbook=text(body.playbook??'');if(!label.trim())fail(400,'Label required');
     try{mkdirSync(join(stateDir,'bots',id),{mode:0o700});}catch(e){if(e.code==='EEXIST')fail(409,'Bot exists');throw e;}
     const bot={config:{id,label,playbook},paused:true,conversations:{},handoffs:{},proposals:[],versions:[{version:1,at:new Date().toISOString(),hash:digest(playbook),text:playbook,baseline:true}]};
     save(bot,'bot.create');return send(201,bot);
    }
   }
   if(parts[0]==='bots'&&parts[1]){
    const b=load(parts[1]);if(parts.length===2&&req.method==='GET')return send(200,b);
   }
   send(404,{error:'Not found'});
  }catch(e){send(e.status||500,{error:e.status?e.message:'Internal error'});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const stateDir=process.env.WAHGWAN_STATE_DIR||'/root/.local/state/assimilis/wahgwan';
 const tokenFile=process.env.HERMES_EXT_SIDECAR_TOKEN_FILE||'/root/.local/state/assimilis-webui/sidecar-auth/wahgwan.token';
 createService({stateDir,tokenFile}).listen(Number(process.env.PORT||8791),'127.0.0.1',()=>console.log('Assimilis Wha Gwan listening on loopback; WhatsApp transport disabled'));
}
