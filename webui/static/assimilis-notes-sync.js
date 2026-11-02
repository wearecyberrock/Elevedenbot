/* Assimilis Notes on this device: an IndexedDB copy of the account's vault that works offline and uploads
   when it connects. Runs in the Notes page and in the service worker (Background Sync), so no DOM here.
   Rules: every note's text is kept; attachments are kept once opened or added; a save names the server
   version it was written against, and the server keeps a changed note plus our copy (never overwrites).
   One store per account (the server's account key), remembered per app address for offline starts. */
(function(g){'use strict';
 const DB='assimilis-notes',VERSION=1;
 let dbp=null,running=null;
 function req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
 function open(){
  if(!dbp)dbp=new Promise((ok,no)=>{const r=indexedDB.open(DB,VERSION);
   r.onupgradeneeded=()=>{const d=r.result;
    if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta');
    for(const s of ['notes','blobs','files'])if(!d.objectStoreNames.contains(s)){const o=d.createObjectStore(s,{keyPath:['account','path']});o.createIndex('account','account');}
    if(!d.objectStoreNames.contains('outbox')){const o=d.createObjectStore('outbox',{keyPath:'id',autoIncrement:true});o.createIndex('account','account');}};
   r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();dbp=null;};ok(d);};r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('Close other Notes tabs and try again.'));});
  return dbp;
 }
 async function tx(stores,mode,fn){const d=await open();const t=d.transaction(stores,mode);const out=await fn(...[].concat(stores).map(s=>t.objectStore(s)));await new Promise((ok,no)=>{t.oncomplete=ok;t.onerror=()=>no(t.error);t.onabort=()=>no(t.error||Error('aborted'));});return out;}
 const get=(store,key)=>tx(store,'readonly',s=>req(s.get(key)));
 const put=(store,val)=>tx(store,'readwrite',s=>req(s.put(val)));
 const del=(store,key)=>tx(store,'readwrite',s=>req(s.delete(key)));
 const all=(store,account)=>tx(store,'readonly',s=>req(s.index('account').getAll(account)));
 async function sha256(data){const buf=typeof data==='string'?new TextEncoder().encode(data):await data.arrayBuffer();const h=await crypto.subtle.digest('SHA-256',buf);return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('');}
 const scopeKey=base=>'account:'+new URL(base).pathname.replace(/\/(notes|index\.html)?$/,'/');
 const api=(base,path,params)=>{const u=new URL('api/assimilis/notes/'+path,base);if(params)u.search=new URLSearchParams(params);return u.href;};
 const IMAGE=/\.(png|jpe?g|gif|webp|bmp|avif)$/i;

 async function account(base){return (await get('meta',scopeKey(base)))||null;}
 async function device(){let d=await get('meta','device');if(!d){d=/Android|iPhone|iPad|Mobile/i.test(g.navigator?.userAgent||'')?'phone':'laptop';await tx('meta','readwrite',s=>req(s.put(d,'device')));}return d;}
 async function notes(acct){return acct?all('notes',acct):[];}
 async function files(acct){return acct?all('files',acct):[];}
 async function pending(acct){if(!acct)return 0;const [n,o]=await Promise.all([all('notes',acct),all('outbox',acct)]);return n.filter(x=>x.dirty).length+o.length;}

 // A local edit: kept on the device at once, uploaded by the next sync.
 async function save(acct,path,content){
  const old=await get('notes',[acct,path]);const sha=await sha256(content);
  if(old&&old.sha===sha)return old;
  const note={account:acct,path,content,sha,base:old?old.base:null,dirty:old?sha!==old.base:true,mtime:Date.now(),conflict:old?.conflict||false};
  await put('notes',note);return note;
 }
 // A picture/PDF added on the device: kept here, uploaded first on the next sync. Returns the name used in ![[…]].
 async function attach(acct,file,notePath){
  const taken=new Set((await files(acct)).map(f=>f.path));const clean=String(file.name||'file').replace(/[\\/\x00-\x1f<>:"|?*]+/g,' ').trim().replace(/^\.+/,'')||'file';
  const dot=clean.lastIndexOf('.'),stem=dot>0?clean.slice(0,dot):clean,ext=dot>0?clean.slice(dot):'';
  let name=clean;for(let n=2;taken.has('attachments/'+name);n++)name=stem+' '+n+ext;
  const path='attachments/'+name;
  await tx(['blobs','files','outbox'],'readwrite',(b,f,o)=>{b.put({account:acct,path,blob:file,mime:file.type||''});f.put({account:acct,path,size:file.size,sha256:null,kind:'file',local:true});o.add({account:acct,path,name,blob:file,note:notePath});});
  return name;
 }
 // A file's bytes: from the device, or fetched (and then kept) when online.
 async function blob(base,acct,path){
  const have=await get('blobs',[acct,path]);if(have)return have.blob;
  try{const r=await fetch(api(base,'file',{path}),{credentials:'same-origin',cache:'no-store'});if(!r.ok)return null;const b=await r.blob();await put('blobs',{account:acct,path,blob:b,mime:b.type,sha256:r.headers.get('X-Content-SHA256')});return b;}catch{return null;}
 }

 async function fetchIndex(base){
  let r;try{r=await fetch(api(base,'index'),{credentials:'same-origin',cache:'no-store',redirect:'manual'});}catch{return {offline:true};}
  if(r.type==='opaqueredirect'||r.status===401||r.status===403||!(r.headers.get('content-type')||'').includes('json'))return {signin:true};
  if(!r.ok)return {error:'The server answered '+r.status};
  return {index:await r.json()};
 }
 async function post(url,body,type){const r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'manual',headers:{'Content-Type':type||'application/json'},body});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw Object.assign(Error(d.error||'Upload failed ('+r.status+')'),{status:r.status});return d;}

 async function syncOnce(base){
  const res={uploaded:0,pulled:0,conflicts:[],renamed:[]};
  const got=await fetchIndex(base);
  if(got.offline)return {...res,offline:true,account:await account(base),pending:await pending(await account(base))};
  if(got.signin)return {...res,signin:true,account:await account(base),pending:await pending(await account(base))};
  if(got.error)return {...res,error:got.error,account:await account(base)};
  const idx=got.index,acct=idx.account,dev=await device();
  await tx('meta','readwrite',s=>req(s.put(acct,scopeKey(base))));
  // 1. Attachments added offline go up first, so notes link to their final names.
  for(const item of await all('outbox',acct)){
   const d=await post(api(base,'attach',{name:item.name}),item.blob,'application/octet-stream');
   await tx(['blobs','files','outbox'],'readwrite',(b,f,o)=>{b.delete([acct,item.path]);f.delete([acct,item.path]);b.put({account:acct,path:d.path,blob:item.blob,mime:item.blob.type||''});f.put({account:acct,path:d.path,size:d.size,sha256:d.sha256,kind:'file'});o.delete(item.id);});
   if(d.name!==item.name&&item.note){const n=await get('notes',[acct,item.note]);if(n){await save(acct,item.note,n.content.split('![['+item.name).join('![['+d.name));res.renamed.push([item.name,d.name]);}}
   res.uploaded++;
  }
  // 2. Notes written here go up, each against the version it started from.
  for(const n of (await all('notes',acct)).filter(x=>x.dirty)){
   const d=await post(api(base,'save'),JSON.stringify({path:n.path,content:n.content,base_sha256:n.base,device:dev}));
   const now=await get('notes',[acct,n.path]);
   if(d.conflict){
    const copy={account:acct,path:d.path,content:now?now.content:n.content,sha:now?now.sha:n.sha,base:d.sha256,dirty:!!now&&now.sha!==d.sha256,mtime:Date.now(),conflict:true};
    await tx('notes','readwrite',s=>{s.put(copy);s.delete([acct,n.path]);});
    res.conflicts.push({path:n.path,saved_as:d.path});
   }else if(now){now.base=d.sha256;now.dirty=now.sha!==d.sha256;await put('notes',now);}
   res.uploaded++;
  }
  // 3. Everything that changed on the server comes down; files are listed and fetched when opened.
  // After uploading, list again: the list from before does not have the notes and copies we just made.
  let idx2=idx;if(res.uploaded){const again=await fetchIndex(base);if(!again.index)return {...res,...again,account:acct,pending:await pending(acct)};idx2=again.index;}
  const local=new Map((await all('notes',acct)).map(n=>[n.path,n])),seen=new Set();
  for(const f of idx2.files){
   seen.add(f.path);
   if(f.kind!=='note'){await put('files',{account:acct,path:f.path,size:f.size,sha256:f.sha256,kind:'file'});const b=await get('blobs',[acct,f.path]);if(b&&b.sha256&&b.sha256!==f.sha256)await del('blobs',[acct,f.path]);continue;}
   const n=local.get(f.path);if(n&&(n.dirty||n.base===f.sha256))continue;
   const r=await fetch(api(base,'file',{path:f.path}),{credentials:'same-origin',cache:'no-store'});if(!r.ok)continue;
   const text=await r.text();const latest=await get('notes',[acct,f.path]);if(latest&&latest.dirty)continue;
   await put('notes',{account:acct,path:f.path,content:text,sha:f.sha256,base:f.sha256,dirty:false,mtime:f.mtime*1000,conflict:f.conflict});res.pulled++;
  }
  // Gone from the server and not changed here: gone here too (never from a shortened list).
  if(!idx2.truncated)for(const n of local.values())if(!seen.has(n.path)&&!n.dirty)await del('notes',[acct,n.path]);
  if(!idx2.truncated)for(const f of await all('files',acct))if(!seen.has(f.path)&&!f.local)await tx(['files','blobs'],'readwrite',(a,b)=>{a.delete([acct,f.path]);b.delete([acct,f.path]);});
  await tx('meta','readwrite',s=>req(s.put(Date.now(),'synced:'+acct)));
  return {...res,ok:true,account:acct,truncated:idx2.truncated,pending:await pending(acct)};
 }
 // One sync at a time per page or worker; callers share the running one.
 // The page and the service worker take turns (Web Locks), so two syncs never race on the same notes.
 function sync(base){
  if(!running){const go=()=>syncOnce(base).catch(e=>({error:e.message,status:e.status}));
   running=(g.navigator?.locks?g.navigator.locks.request('assimilis-notes-sync',go):go()).finally(()=>{running=null;});}
  return running;
 }
 async function lastSynced(acct){return acct?get('meta','synced:'+acct):null;}
 async function clearDevice(){const d=await dbp?.catch(()=>null);if(d)d.close();dbp=null;await new Promise(ok=>{const r=indexedDB.deleteDatabase(DB);r.onsuccess=r.onerror=r.onblocked=()=>ok();});}
 // Sign-out: upload what we can; if something still has not gone up, ask before removing it from this device.
 async function beforeSignOut(base,confirmFn){
  try{await sync(base);}catch{}
  const acct=await account(base).catch(()=>null);const left=await pending(acct).catch(()=>0);
  if(left&&!(await confirmFn(left)))return false;
  await clearDevice();return true;
 }
 g.AssimilisNotesSync=Object.freeze({open,account,device,notes,files,pending,save,attach,blob,sync,lastSynced,clearDevice,beforeSignOut,sha256,IMAGE});
})(typeof self!=='undefined'?self:window);
