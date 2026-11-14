import http from 'node:http';
import {pathToFileURL} from 'node:url';

// Native http.request preserves the exact Host boundary. Node fetch may silently
// replace Host with the loopback URL host; that fails the canonical API policy.
export async function resolveCanonicalActor(headers,{url='http://127.0.0.1:8793/v1/me',timeout=3000}={}){
 // Prime reads the creator cookie. Sessions from before it existed sit in the
 // account cookie; that is used only when no creator cookie is present.
 const parts=(headers.cookie||'').split(';').map(part=>part.trim());
 let session,cookies;
 for(session of ['creator','account']){
  cookies=parts.filter(part=>part.startsWith(`__Host-assimilis_${session}=`));
  if(cookies.length)break;
 }
 if(cookies.length!==1||!new RegExp(`^__Host-assimilis_${session}=[A-Za-z0-9_-]{1,256}$`).test(cookies[0]))return null;
 return new Promise((resolve,reject)=>{
  const request=http.request(url,{method:'GET',headers:{Host:'elevedenbot.tech',Cookie:cookies[0],'X-Assimilis-Session':session},signal:AbortSignal.timeout(timeout)},response=>{
   if(response.statusCode===401){response.resume();resolve(null);return;}
   if(response.statusCode!==200){response.resume();reject(Error('Identity service unavailable'));return;}
   let body='';
   response.setEncoding('utf8');
   response.on('data',chunk=>{body+=chunk;if(body.length>16384)response.destroy(Error('Identity response too large'));});
   response.on('error',reject);
   response.on('end',()=>{try{resolve(JSON.parse(body).user||null);}catch{reject(Error('Invalid identity response'));}});
  });
  request.on('error',reject);request.end();
 });
}
// Immutable creator ID/role binding is enforced by the backend on every session.
export async function authorize(headers,{resolveActor,report=()=>{}}={}){
 const deny=(status,reason)=>{report(reason);return {status};};
 const host=headers.host;
 if(!['elevedenbot.tech','www.elevedenbot.tech','code.elevedenbot.tech'].includes(host))return deny(403,'host_denied');
 const unsafe=!['GET','HEAD','OPTIONS'].includes(headers['x-original-method']||'GET');
 const topLevelNavigation=!unsafe&&['GET','HEAD'].includes(headers['x-original-method']||'GET')&&headers['sec-fetch-mode']==='navigate'&&headers['sec-fetch-dest']==='document';
 if(headers['sec-fetch-site']==='cross-site'&&!topLevelNavigation)return deny(403,'cross_site_denied');
 if((headers.origin&&headers.origin!==`https://${host}`)||(unsafe&&!headers.origin))return deny(403,'origin_denied');
 try{
  const actor=await (resolveActor?resolveActor():resolveCanonicalActor(headers));
  if(!actor)return deny(401,'sign_in_required');
  if(actor.enabled!==true||actor.role!=='developer'||actor.username!=='SHAKIRCREATOR')return deny(403,'creator_required');
  return {status:204,username:actor.username};
 }catch{return deny(503,'identity_unavailable');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const lastReport=new Map();
 http.createServer(async(req,res)=>{
  if(req.url!=='/auth'){res.writeHead(404).end();return;}
  const r=await authorize(req.headers,{report:reason=>{
   // Fixed reason codes only: never log cookies, identity, URLs or Origin values.
   const now=Date.now();if(now-(lastReport.get(reason)||0)>=30000){lastReport.set(reason,now);console.warn('Assimilis owner gate denied:',reason);}
  }});
  res.writeHead(r.status,{'Cache-Control':'no-store',...(r.username?{'X-Assimilis-Owner':r.username}:{})});res.end();
 }).listen(8792,'127.0.0.1',()=>console.log('Assimilis owner-session gate on loopback:8792'));
}
