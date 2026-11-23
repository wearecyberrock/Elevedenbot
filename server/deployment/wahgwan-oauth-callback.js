'use strict';
(() => {
 // Read only into memory; scrub the URL before any API requests or other assets.
 let code='',state='',valid=false,context=null;
 const controller=new AbortController();
 try {
  const query=new URLSearchParams(location.search);
  code=query.get('code')||'';state=query.get('state')||'';
  valid=query.getAll('code').length===1&&query.getAll('state').length===1&&!query.has('error')&&code.length>0&&code.length<=8192&&/^[A-Za-z0-9_-]{43}$/.test(state);
  history.replaceState(null,'',location.pathname);
  const raw=sessionStorage.getItem('wahgwan.oauth.context');
  sessionStorage.removeItem('wahgwan.oauth.context');
  context=JSON.parse(raw);
  // Assimilis Google sign-in (Gmail, Calendar, Drive, Docs, Sheets, Slides for the workspace's agent).
  if(context&&context.flow==='assimilis-google')valid=valid&&Object.keys(context).sort().join(',')==='flow,principal_id'&&typeof context.principal_id==='string';
  else valid=valid&&context&&Object.keys(context).sort().join(',')==='account_id,principal_id'&&typeof context.principal_id==='string'&&context.principal_id.length>0&&typeof context.account_id==='string'&&context.account_id.length>0&&context.account_id.length<=256;
 } catch {valid=false;try{history.replaceState(null,'',location.pathname);sessionStorage.removeItem('wahgwan.oauth.context');}catch{}}
 window.addEventListener('pagehide',()=>{controller.abort();code='';state='';context=null;});
 async function api(path,body) {
  const response=await fetch('/assimilis-api/v1/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok)throw Error('Authorization unavailable');
  return response.json();
 }
 async function complete() {
  const status=document.getElementById('callback-status');
  try {
   if(!valid||!context)throw Error('Missing context');
   const {user}=await api('me');
   if(!user||user.id!==context.principal_id||user.enabled!==true||!['developer','admin','client'].includes(user.role))throw Error('Changed identity');
   if(context.flow==='assimilis-google'){
    const result=await api('assimilis/agent/google/finish',{code,state});code='';state='';
    if(result.google?.connected!==true)throw Error('Not connected');
    status.textContent='Google is connected to your Assimilis. You can close this page and ask Assimilis to work with your Gmail, Calendar, Drive, Docs, Sheets and Slides.';
    return;
   }
   const path='wahgwan/accounts/'+encodeURIComponent(context.account_id)+'/';
   const result=await api(path+'oauth/complete',{code,state});code='';state='';
   if(result.verification?.status!=='verified'||result.connection?.configured!==true||result.connection?.channel!=='gmail')throw Error('Unverified result');
   const read=await api(path+'connection');
   if(read.connection?.configured!==true||read.connection?.channel!=='gmail')throw Error('Readback unavailable');
   status.textContent='Account identity verified for this authorization. Saved configuration read back. No active messaging or listener was started.';
  }catch{if(!controller.signal.aborted)status.textContent='Authorization not confirmed. Restart private setup from Wha Gwan after checking your login. No automatic exchange retry was made.';}
  finally{code='';state='';context=null;valid=false;}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',complete,{once:true});else complete();
})();
