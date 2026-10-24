import http from 'node:http';
import {pathToFileURL} from 'node:url';
// AccessService normalizes the built-in owner to an enabled admin with no tenant assignments.
// Managed administrators always have tenant assignments; no customer roles are admitted.
export async function authorize(headers,{resolveActor}={}){
 const host=headers.host;
 if(!['elevedenbot.tech','www.elevedenbot.tech'].includes(host))return {status:403};
 const unsafe=!['GET','HEAD','OPTIONS'].includes(headers['x-original-method']||'GET');
 const topLevelNavigation=!unsafe&&['GET','HEAD'].includes(headers['x-original-method']||'GET')&&headers['sec-fetch-mode']==='navigate'&&headers['sec-fetch-dest']==='document';
 if((headers['sec-fetch-site']==='cross-site'&&!topLevelNavigation)||(headers.origin&&headers.origin!==`https://${host}`)||(unsafe&&!headers.origin))return {status:403};
 try{
  const actor=await (resolveActor||(async()=>{
   const r=await fetch('http://127.0.0.1:3000/api/auth/me',{headers:{cookie:headers.cookie||''},redirect:'manual',signal:AbortSignal.timeout(3000)});
   if(r.status===401||r.status===302)return null;
   if(r.status!==200)throw Error('Identity service unavailable');
   return r.json();
  }))();
  if(!actor)return {status:401};
  if(actor.enabled===false||actor.role!=='admin'||!Array.isArray(actor.instances)||actor.instances.length||!/^[-_a-zA-Z0-9]{2,48}$/.test(actor.username||''))return {status:403};
  return {status:204,username:actor.username};
 }catch{return {status:503};}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 http.createServer(async(req,res)=>{
  if(req.url!=='/auth'){res.writeHead(404).end();return;}
  const r=await authorize(req.headers);
  res.writeHead(r.status,{'Cache-Control':'no-store',...(r.username?{'X-Assimilis-Owner':r.username}:{})});res.end();
 }).listen(8792,'127.0.0.1',()=>console.log('Assimilis owner-session gate on loopback:8792'));
}
