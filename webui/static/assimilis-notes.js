/* Assimilis Notes page: school notes that work offline. Everything you type is kept on this device at once
   (AssimilisNotesSync) and uploads when there is a connection; the line at the top always says which. */
(()=>{'use strict';
 const S=window.AssimilisNotesSync,core=window.AssimilisNotesCore,BASE=document.baseURI;
 const $=sel=>document.querySelector(sel);
 const app=$('.nt-app'),stateEl=$('[data-notes-state]'),banner=$('[data-notes-banner]'),tree=$('[data-notes-tree]'),search=$('[data-notes-search]');
 const editor=$('[data-notes-editor]'),preview=$('[data-notes-preview]'),titleEl=$('[data-notes-title]'),noteState=$('[data-notes-notestate]');
 const backlinks=$('[data-notes-backlinks]'),insert=$('[data-notes-insert]'),picker=$('[data-notes-file]'),syncBtn=$('[data-notes-sync]');
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const title=p=>p.replace(/\.md$/i,'');
 const store={get:k=>{try{return localStorage.getItem('assimilis-notes:'+k);}catch{return null;}},set:(k,v)=>{try{localStorage.setItem('assimilis-notes:'+k,v);}catch{}}};
 let acct=null,notes=new Map(),files=[],selected=null,saveTimer=null,syncTimer=null,last={},syncing=false;
 const urls=new Map();
 const OFFLINE_TEXT='You are offline: notes only. Chat comes back when you are online.';

 // ---- the line at the top: offline / waiting / all saved, in words
 async function showState(){
  const left=await S.pending(acct).catch(()=>0),offline=navigator.onLine===false||last.offline;
  let text,tone='';
  if(syncing)text='Syncing…';
  else if(!acct)text=offline?'Offline. Connect once to bring your notes to this device.':last.signin?'Sign in to Assimilis to bring your notes here.':'Opening…';
  else if(offline){text='Offline · saved on this device'+(left?' · '+left+' waiting to upload':'');tone='warn';}
  else if(last.signin){text='Sign in to upload · '+left+' waiting · saved on this device';tone='warn';}
  else if(last.error){text='Could not sync ('+last.error+'). Saved on this device; trying again soon.';tone='warn';}
  else if(left)text='Saved on this device · '+left+' waiting to upload';
  else{const at=await S.lastSynced(acct).catch(()=>null);text='All saved'+(at?' · synced '+new Date(at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'');tone='ok';}
  stateEl.textContent=text;stateEl.dataset.tone=tone;syncBtn.disabled=syncing||offline;
  $('[data-notes-new-form] button').disabled=!acct;
 }

 // ---- list
 async function reload(){
  notes=new Map(acct?(await S.notes(acct)).map(n=>[n.path,n]):[]);files=acct?(await S.files(acct)).map(f=>f.path):[];
  drawTree();
  if(selected&&!notes.has(selected)){selected=null;showNote();}
  else if(selected&&document.activeElement!==editor&&editor.value!==notes.get(selected).content){const at=editor.selectionStart;editor.value=notes.get(selected).content;editor.selectionStart=editor.selectionEnd=Math.min(at,editor.value.length);render();}
  showState();
 }
 function drawTree(){
  tree.replaceChildren();const q=search.value.trim().toLowerCase();const folders=new Map([['',tree]]);
  for(const [path,n] of [...notes].sort((a,b)=>a[0].localeCompare(b[0]))){
   if(q&&!(path+'\n'+n.content).toLowerCase().includes(q))continue;
   const parts=title(path).split('/');let key='',parent=tree;
   for(const part of parts.slice(0,-1)){key+=(key?'/':'')+part;if(!folders.has(key)){const d=el('details');d.open=!!q||store.get('open:'+key)!=='0';d.ontoggle=()=>store.set('open:'+key,d.open?'1':'0');d.append(el('summary',part));const holder=el('div');d.append(holder);parent.append(d);folders.set(key,holder);}parent=folders.get(key);}
   const b=el('button',parts.at(-1));b.type='button';b.dataset.notesNote=path;b.setAttribute('aria-current',String(path===selected));b.onclick=()=>select(path);
   if(n.conflict)b.append(el('span','⚠','nt-dot'));else if(n.dirty)b.append(el('span','●','nt-dot'));
   if(n.dirty)b.title='Waiting to upload';if(n.conflict)b.title='A copy kept because the note changed in two places';
   parent.append(b);
  }
  if(!tree.children.length)tree.append(el('p',q?'No matching notes.':acct?'No notes yet. Make your first one above.':'Your notes appear here after the first sync.'));
 }

 // ---- one note
 const titles=()=>new Map([...notes.keys()].map(p=>[p,title(p)]));
 function blobUrl(path){
  if(!urls.has(path))urls.set(path,S.blob(BASE,acct,path).then(b=>b?URL.createObjectURL(b):null));
  return urls.get(path);
 }
 const hooks={linkAttr:'notesLink',
  onLink:link=>{const dest=core.resolve(link,selected,titles());if(dest)select(dest);else noteState.textContent='No note called '+link.split('|')[0]+' yet.';},
  embed:link=>{const f=core.resolveFile(link,files);if(f)return core.embedNode(f,blobUrl(f));const n=core.resolve(link,selected,titles());if(!n)return null;const b=el('button','↪ '+title(n).split('/').pop(),'as-vault-wikilink');b.type='button';b.onclick=()=>select(n);return b;}};
 function render(){core.render(preview,editor.value,hooks);}
 function showNote(){
  const n=selected&&notes.get(selected);
  titleEl.textContent=n?title(selected):'Choose a note';editor.disabled=!n;insert.disabled=!n;
  editor.value=n?n.content:'';render();
  noteState.textContent=n?(n.conflict?'This is a copy kept because the note was changed in two places. Merge what you need into the original.':''):'';
  backlinks.replaceChildren();
  if(n){const here=[];for(const [p,o] of notes){if(p!==selected&&core.wikiLinks(o.content).some(l=>core.resolve(l,p,titles())===selected))here.push(p);}
   if(here.length){backlinks.append(el('h3','Linked here'));for(const p of here){const b=el('button',title(p).split('/').pop());b.type='button';b.onclick=()=>select(p);backlinks.append(b);}}}
  tree.querySelectorAll('[data-notes-note]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.notesNote===selected)));
 }
 async function select(path){
  await flush();selected=path;store.set('last:'+acct,path);app.dataset.pane='note';showNote();
  if(matchMedia('(max-width: 760px)').matches)editor.focus({preventScroll:true});
 }

 // ---- saving: on the device at once, uploaded soon after
 async function flush(){
  if(!saveTimer)return;clearTimeout(saveTimer);saveTimer=null;
  if(!selected||!acct)return;const n=await S.save(acct,selected,editor.value);notes.set(selected,n);
  const btn=tree.querySelector(`[data-notes-note="${CSS.escape(selected)}"]`);if(btn&&n.dirty&&!btn.querySelector('.nt-dot'))btn.append(el('span','●','nt-dot'));
  showState();soon();
 }
 editor.addEventListener('input',()=>{render();clearTimeout(saveTimer);saveTimer=setTimeout(flush,500);});
 editor.addEventListener('blur',()=>flush());
 window.addEventListener('pagehide',()=>{flush();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else sync();});
 function soon(){
  clearTimeout(syncTimer);syncTimer=setTimeout(sync,2500);
  navigator.serviceWorker?.ready.then(r=>r.sync&&r.sync.register('assimilis-notes')).catch(()=>{});
 }
 async function sync(){
  if(syncing)return;await flush();syncing=true;showState();
  const before=selected;let res;
  try{res=await S.sync(BASE);}finally{syncing=false;}
  last=res||{};
  if(res.account&&res.account!==acct){acct=res.account;selected=selected||store.get('last:'+acct);}
  const moved=(res.conflicts||[]).find(c=>c.path===before);if(moved)selected=moved.saved_as;
  if(res.offline){banner.hidden=false;banner.dataset.kind='offline';banner.textContent=OFFLINE_TEXT;}
  else if(banner.dataset.kind==='offline'){banner.hidden=true;banner.dataset.kind='';}
  if(res.conflicts&&res.conflicts.length){banner.hidden=false;banner.dataset.kind='conflict';banner.textContent=res.conflicts.map(c=>'“'+title(c.path)+'” was also changed somewhere else. Yours is kept as “'+title(c.saved_as)+'”.').join(' ')+' Nothing was lost; merge them when you can.';}
  await reload();if(moved||(selected&&!editor.value&&notes.has(selected)))showNote();
 }

 // ---- new notes, files, views
 $('[data-notes-new-form]').addEventListener('submit',async e=>{
  e.preventDefault();if(!acct)return;const input=$('[data-notes-new-name]');const name=input.value.trim().replace(/\.md$/i,'');
  if(!name||/[\\/\x00-\x1f<>:"|?*]/.test(name)||name.startsWith('.')){noteState.textContent='Use a name without slashes or special characters.';return;}
  const folder=selected&&selected.includes('/')?selected.slice(0,selected.lastIndexOf('/')+1):'';const path=folder+name+'.md';
  if(!notes.has(path)){notes.set(path,await S.save(acct,path,'# '+name+'\n\n'));soon();}
  input.value='';drawTree();select(path);
 });
 insert.addEventListener('click',()=>picker.click());
 picker.addEventListener('change',async()=>{
  const list=[...picker.files];picker.value='';if(!list.length||!selected||!acct)return;await flush();
  const names=[];for(const f of list)names.push(await S.attach(acct,f,selected));
  files=(await S.files(acct)).map(f=>f.path);
  const text=names.map(n=>'![['+n+']]').join('\n'),at=editor.selectionStart??editor.value.length,pad=at&&editor.value[at-1]!=='\n'?'\n':'';
  editor.setRangeText(pad+text+'\n',at,editor.selectionEnd??at,'end');render();clearTimeout(saveTimer);saveTimer=1;await flush();
  noteState.textContent='Added '+names.join(', ')+(navigator.onLine===false?'. It uploads when you are back online.':'.');
 });
 function setMode(m){app.dataset.mode=m;store.set('mode',m);document.querySelectorAll('[data-notes-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.notesMode===m)));}
 document.querySelectorAll('[data-notes-mode]').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.notesMode)));
 setMode(store.get('mode')||(matchMedia('(max-width: 760px)').matches?'edit':'split'));
 $('[data-notes-show-list]').addEventListener('click',()=>{flush();app.dataset.pane='list';});
 search.addEventListener('input',drawTree);
 syncBtn.addEventListener('click',()=>sync());
 window.addEventListener('online',()=>{last.offline=false;sync();});
 window.addEventListener('offline',()=>showState());
 navigator.serviceWorker?.addEventListener('message',e=>{if(e.data&&e.data.type==='assimilis-notes-synced')reload();});
 setInterval(()=>{if(!document.hidden&&navigator.onLine!==false)sync();},60000);
 if(new URLSearchParams(location.search).get('offline')==='1'||navigator.onLine===false){banner.hidden=false;banner.dataset.kind='offline';banner.textContent=OFFLINE_TEXT;}
 if('serviceWorker' in navigator){const v=document.querySelector('meta[name=assimilis-version]')?.content;if(v&&!v.startsWith('__'))navigator.serviceWorker.register('sw.js?v='+v).catch(()=>{});}

 // ---- devices: pair phones and laptops (Syncthing) from here; only the owner's server has this
 const dev={btn:$('[data-notes-devices]'),dlg:$('[data-notes-devices-dialog]'),list:$('[data-devices-list]'),pending:$('[data-devices-pending]'),
  pendingWrap:$('[data-devices-pending-wrap]'),server:$('[data-devices-server]'),mode:$('[data-devices-mode]'),warning:$('[data-devices-warning]'),
  form:$('[data-devices-form]'),id:$('[data-devices-id]'),name:$('[data-devices-name]'),ask:$('[data-devices-ask]'),status:$('[data-devices-status]'),timer:null};
 async function devCall(path,body){
  const r=await fetch(new URL('api/assimilis/devices'+path,BASE),body?{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{credentials:'same-origin',cache:'no-store'});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'The server answered '+r.status);return d;
 }
 function devDraw(d){
  dev.server.textContent=d.server_id||'';dev.warning.hidden=!d.warning;dev.warning.textContent=d.warning||'';
  dev.mode.textContent=d.two_way?'Two-way sync is on: edits on any device reach the others.':'Protected: the server only sends notes until every new device has them all.';
  if(!d.two_way){const b=el('button','Turn two-way on now');b.type='button';b.onclick=async()=>{if(!confirm('Turn two-way sync on now? Files a device offers will then come into your vault. Only do this if every device uses its own new “Assimilis notes” folder.'))return;try{devDraw(await devCall('/two-way',{}));}catch(e){dev.status.textContent=e.message;}};dev.mode.append(' ',b);}
  dev.list.replaceChildren();
  for(const x of d.devices||[]){const li=el('li');li.dataset.devicesItem=x.id;li.append(el('b',x.name),el('code',x.id.slice(0,7)+'…'));
   const rm=el('button','Remove');rm.type='button';rm.onclick=async()=>{if(!confirm('Stop syncing with “'+x.name+'”? Its own copy of the notes stays on it.'))return;try{devDraw(await devCall('/remove',{device_id:x.id}));}catch(e){dev.status.textContent=e.message;}};
   li.append(rm,el('span',x.words+(x.protected?' · receiving only until it has everything':'')));dev.list.append(li);}
  if(!(d.devices||[]).length)dev.list.append(el('li','No devices yet.'));
  dev.pendingWrap.hidden=!(d.pending||[]).length;dev.pending.replaceChildren();
  for(const x of d.pending||[]){const li=el('li');li.append(el('b',x.name),el('code',x.id.slice(0,7)+'…'));const ok=el('button','Approve');ok.type='button';ok.onclick=()=>{dev.id.value=x.id;dev.name.value=x.name;dev.name.focus();dev.status.textContent='Check the name, then press Pair.';};li.append(ok);dev.pending.append(li);}
 }
 async function devRefresh(){try{devDraw(await devCall(''));}catch(e){dev.status.textContent=navigator.onLine===false?'Connect to the internet to manage devices.':e.message;}}
 async function devOpen(){dev.status.textContent='';if(!dev.dlg.open)dev.dlg.showModal();await devRefresh();clearInterval(dev.timer);dev.timer=setInterval(()=>{if(dev.dlg.open)devRefresh();else clearInterval(dev.timer);},10000);}
 dev.btn.addEventListener('click',devOpen);
 $('[data-devices-close]').addEventListener('click',()=>dev.dlg.close());
 $('[data-devices-copy]').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(dev.server.textContent);dev.status.textContent='Server ID copied.';}catch{dev.status.textContent='Select the ID and copy it.';}});
 dev.form.addEventListener('submit',async e=>{
  e.preventDefault();const id=dev.id.value.trim();if(!id){dev.status.textContent='Paste the device ID from Syncthing on that device.';return;}
  dev.status.textContent='Pairing…';
  try{devDraw(await devCall('/approve',{device_id:id,name:dev.name.value.trim()||'device'}));dev.id.value='';dev.name.value='';dev.ask.hidden=true;
   dev.status.textContent='Paired. On that device, accept the “Assimilis notes” folder into a new, empty folder named Assimilis notes.';
   const u=new URL(location.href);if(u.searchParams.has('pair')){u.searchParams.delete('pair');u.searchParams.delete('name');history.replaceState(null,'',u);}}
  catch(err){dev.status.textContent=err.message;}
 });
 // Only the owner's server has device sync; the button shows where it does. A pair link fills the form, never approves by itself.
 (async()=>{
  if(navigator.onLine===false)return;
  try{const d=await devCall('');if(!d.available)return;dev.btn.hidden=false;
   const q=new URLSearchParams(location.search),pid=q.get('pair');
   if(pid){dev.id.value=pid;dev.name.value=(q.get('name')||'').slice(0,40);dev.ask.hidden=false;dev.ask.textContent='A device asked to pair: “'+(dev.name.value||'device')+'” ('+pid.slice(0,7)+'…). Press Pair only if this is your own phone or laptop.';devOpen();}
  }catch{}
 })();

 (async()=>{
  try{acct=await S.account(BASE);}catch(e){stateEl.textContent='This browser cannot keep notes offline ('+e.message+').';return;}
  if(acct)selected=store.get('last:'+acct);
  await reload();if(selected&&notes.has(selected)){app.dataset.pane=matchMedia('(max-width: 760px)').matches?'list':'note';showNote();}
  sync();
 })();
})();
