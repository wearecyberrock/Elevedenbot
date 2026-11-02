/* Plain Markdown view over native, authenticated workspace file APIs. No new memory authority. */
(()=>{'use strict';
 const ROOT='assimilis-memory',MAX_NOTE=200000,MAX_TOTAL=2000000,MAX_NOTES=300,FACTS='Memory facts';
 let current=null;
 const session=()=>typeof S==='undefined'?null:S.session;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
 const valid=p=>typeof p==='string'&&p.startsWith(ROOT+'/')&&p.length<500&&!/[\\\x00-\x1f]/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!x.startsWith('.'));
 const title=p=>p.slice(ROOT.length+1).replace(/\.md$/i,'');
 function close(force=false){const c=current;if(!c)return true;if(!force&&c.dirty&&!confirm('Discard the unsaved note changes?'))return false;current=null;clearInterval(c.timer);window.removeEventListener('beforeunload',c.unload);c.pop.close();c.pop.remove();c.anchor?.focus?.();return true;}
 function open(anchor){
  if(current){current.pop.focus();return;}
  const captured=session(),sid=captured?.session_id,workspace=captured?.workspace;
  const pop=el('dialog',undefined,'as-vault');pop.setAttribute('aria-labelledby','asVaultTitle');
  const c={pop,anchor:anchor||document.activeElement,dirty:false,timer:null,unload:e=>{if(c.dirty){e.preventDefault();e.returnValue='';}}};current=c;
  const alive=()=>current===c&&session()===captured&&session()?.session_id===sid&&session()?.workspace===workspace;
  const header=el('header'),heading=el('h2','Memory vault');heading.id='asVaultTitle';
  const done=button('Close',()=>close()),refresh=button('Refresh',()=>{if(busy||loading)return;if(!c.dirty||confirm('Discard changes and reload the vault?'))load();});
  const notesLink=el('a','Open Notes (works offline)','as-vault-notes-link');notesLink.href='notes';notesLink.target='_blank';notesLink.rel='noopener';notesLink.dataset.vaultNotes='';
  header.append(heading,notesLink,refresh,done);
  const intro=el('p','Your workspace notes. Edit here or ask Assimilis to work on these same Markdown files. Saved facts and recall stay in their existing memory store.','as-vault-intro');
  const toolbar=el('div',undefined,'as-vault-toolbar');
  const search=el('input');search.type='search';search.placeholder='Find a note or phrase';search.setAttribute('aria-label','Search vault');
  const name=el('input');name.placeholder='New note name';name.setAttribute('aria-label','New note name');name.maxLength=100;
  const add=button('New note',()=>newNote());add.dataset.vaultNew='';
  toolbar.append(search,name,add);
  const layout=el('div',undefined,'as-vault-layout'),side=el('aside',undefined,'as-vault-tree');side.setAttribute('aria-label','Vault folders and notes');
  const main=el('section',undefined,'as-vault-main'),bar=el('div',undefined,'as-vault-notehead'),noteTitle=el('h3','Choose a note');
  const save=button('Save note',()=>saveNote());save.dataset.vaultSave='';save.disabled=true;
  const picker=el('input');picker.type='file';picker.multiple=true;picker.hidden=true;picker.dataset.vaultFileInput='';
  const insert=button('Insert file',()=>picker.click());insert.dataset.vaultInsert='';insert.disabled=true;insert.title='Add a picture, PDF or document to this note';
  picker.onchange=()=>{const list=[...picker.files];picker.value='';insertFiles(list);};
  bar.append(noteTitle,insert,picker,save);
  const modes=el('nav',undefined,'as-vault-modes');modes.setAttribute('aria-label','Note view');
  const panes=el('div',undefined,'as-vault-panes'),editor=el('textarea');editor.dataset.vaultEditor='';editor.setAttribute('aria-label','Markdown note');editor.disabled=true;editor.spellcheck=true;
  const preview=el('article',undefined,'as-vault-preview');preview.dataset.vaultPreview='';preview.setAttribute('aria-label','Note preview');
  const backlinks=el('section',undefined,'as-vault-backlinks');backlinks.dataset.vaultBacklinks='';
  const status=el('p','Loading notes…','as-vault-status');status.dataset.vaultStatus='';status.setAttribute('role','status');
  const help=el('details',undefined,'as-vault-help');help.append(el('summary','Using Obsidian and Assimilis'),el('p','This edits the assimilis-memory folder in the selected session workspace. It does not run the proprietary Obsidian app or its plugins in your browser. Open that same folder in Obsidian on a device with access to it; a VPS path is not automatically a folder on your phone. Ask Assimilis to edit the selected note with the button below; review the draft before sending.'));
  const ask=button('Ask Assimilis about this note',()=>{if(!alive()||!selected)return;const composer=document.getElementById('msg');if(!composer){status.textContent='Open the main chat first.';return;}if(c.dirty){status.textContent='Save your note before asking Assimilis to read it.';return;}composer.value+=(composer.value?'\n\n':'')+'Please read the workspace Markdown note '+JSON.stringify(selected)+'. My request: ';composer.dispatchEvent(new Event('input',{bubbles:true}));close();composer.focus();});ask.dataset.vaultAsk='';help.append(ask);
  main.append(bar,modes,panes,backlinks);panes.append(editor,preview);layout.append(side,main);pop.append(header,intro,toolbar,layout,status,help);document.body.append(pop);
  let notes=new Map(),files=new Set(),selected=null,original='',fresh=false,epoch=0,busy=false,loading=false,virtual=new Set();
  for(const [mode,label] of [['split','Split'],['edit','Write'],['preview','Read']]){const b=button(label,()=>setMode(mode));b.dataset.vaultMode=mode;modes.append(b);}
  function setMode(mode){pop.dataset.mode=mode;modes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vaultMode===mode)));}
  setMode(matchMedia('(max-width: 700px)').matches?'edit':'split');
  function update(){const fact=virtual.has(selected);refresh.disabled=busy||loading;c.dirty=!fact&&(fresh||editor.value!==original);save.disabled=busy||loading||!selected||!c.dirty||fact;editor.disabled=busy||loading||!selected;editor.readOnly=fact;save.textContent=fact?'Read-only fact':busy?'Saving…':'Save note';insert.disabled=busy||loading||!selected||fact;}
  // Insert file: the file goes into assimilis-memory/attachments/ (nothing replaced) and ![[name]] goes in at the cursor.
  async function insertFiles(list){
   if(!alive()||busy||loading||!selected||virtual.has(selected)||!list.length)return;
   busy=true;update();const added=[];
   try{
    for(const f of list){
     status.textContent='Adding '+f.name+'…';
     const u=new URL('api/assimilis/notes/attach',document.baseURI);u.search=new URLSearchParams({session_id:sid,name:f.name});
     const r=await fetch(u,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:f});
     const d=await r.json().catch(()=>({}));if(!alive())return;
     if(!r.ok||!d.ok)throw Error(d.error||'Could not add '+f.name+' ('+r.status+').');
     files.add(ROOT+'/'+d.path);if(d.text_note)notes.set(ROOT+'/'+d.text_note,'');added.push(d.name);
    }
   }catch(e){if(alive())status.textContent=e.message;}
   finally{if(alive()){busy=false;
    if(added.length){const text=added.map(n=>'![['+n+']]').join('\n');const at=editor.selectionStart??editor.value.length;const pad=at&&editor.value[at-1]!=='\n'?'\n':'';editor.setRangeText(pad+text+'\n',at,editor.selectionEnd??at,'end');update();render();tree();status.textContent='Added '+added.join(', ')+'. Save the note to keep it.';}
    else update();}}
  }
  // Kept Assimilis memory facts as read-only notes you can link to: [[their title]]. Only the owner's main chat
  // can reach them; elsewhere the folder is simply absent. They change on the Memory page, not here.
  async function loadFacts(t){
   try{
    const r=await fetch(new URL('api/assimilis/memory-facts',document.baseURI),{credentials:'same-origin',cache:'no-store'});if(!r.ok)return 0;
    const d=await r.json();if(!alive()||t!==epoch||!d.available||!Array.isArray(d.facts))return 0;
    const used=new Set();let n=0;
    for(const f of d.facts.slice(0,200)){
     if(typeof f.content!=='string'||!f.content.trim())continue;
     let name=f.content.trim().replace(/[\\/\x00-\x1f<>:"|?*#^[\]]+/g,' ').replace(/\s+/g,' ').replace(/^[.\s]+/,'').slice(0,60).trim()||'Fact';
     let unique=name,i=2;while(used.has(unique.toLowerCase()))unique=name+' ('+(i++)+')';used.add(unique.toLowerCase());
     const path=ROOT+'/'+FACTS+'/'+unique+'.md';
     const tags=Array.isArray(f.tags)&&f.tags.length?'Tags: '+f.tags.map(x=>'#'+x).join(' ')+'\n\n':'';
     notes.set(path,'# '+f.content.trim()+'\n\n'+(f.why?'Why: '+f.why+'\n\n':'')+tags+(f.learned?'Learned by your agent':'Kept')+(f.updated_at?' · '+String(f.updated_at).slice(0,10):'')+'\n\nThis is an Assimilis memory fact. Change or forget it on the Memory page.');
     virtual.add(path);n++;
    }
    return n;
   }catch{return 0;}
  }
  async function request(route,path,body){
   if(!alive())throw Error('Workspace changed. Reopen the vault.');
   const url=new URL('api/'+route,document.baseURI);const opts={credentials:'same-origin',cache:'no-store'};
   if(body){opts.method='POST';opts.headers={'Content-Type':'application/json'};opts.body=JSON.stringify({...body,session_id:sid,path});}
   else url.search=new URLSearchParams({session_id:sid,path});
   const r=await fetch(url,opts);if(!alive())throw Error('Workspace changed. Reopen the vault.');
   const d=await r.json();if(!alive())throw Error('Workspace changed. Reopen the vault.');
   if(!r.ok||d.error)throw Object.assign(Error(typeof d.error==='string'?d.error:'File request failed ('+r.status+').'),{status:r.status});return d;
  }
  async function read(path){if(!valid(path)||!path.toLowerCase().endsWith('.md'))throw Error('Invalid note path.');const d=await request('file',path);if(d.truncated||typeof d.content!=='string'||d.content.length>MAX_NOTE)throw Error('Note is too large for this editor (200,000 characters).');return d.content;}
  const core=window.AssimilisNotesCore;
  const titles=()=>new Map([...notes.keys()].map(p=>[p,title(p)]));
  function resolve(link,source=selected){return core.resolve(link,source,titles());}
  const fileUrl=p=>{const u=new URL('api/assimilis/notes/file',document.baseURI);u.search=new URLSearchParams({session_id:sid,path:p.slice(ROOT.length+1)});return u.href;};
  const hooks={linkAttr:'vaultLink',
   onLink:link=>{const dest=resolve(link);if(dest)select(dest);else status.textContent='Linked note not found, or the name is ambiguous: '+link;},
   embed:link=>{const f=core.resolveFile(link,[...files]);if(f)return core.embedNode(f,fileUrl(f));const note=resolve(link);if(!note)return null;const b=button('↪ '+title(note).split('/').pop(),()=>select(note));b.className='as-vault-wikilink';b.dataset.vaultLink=link;return b;}};
  function render(){core.render(preview,editor.value,hooks);}
  const wikiLinks=core.wikiLinks;
  function back(){backlinks.replaceChildren(el('h4','Linked here'));let count=0;for(const [p,text] of notes){if(p===selected)continue;if(wikiLinks(text).some(link=>resolve(link,p)===selected)){backlinks.append(button(title(p),()=>select(p)));count++;}}if(!count)backlinks.append(el('p','No backlinks in the loaded vault.'));}
  function tree(){side.replaceChildren();const q=search.value.toLowerCase();const folders=new Map([['',side]]);for(const [path,text] of [...notes].sort((a,b)=>a[0].localeCompare(b[0]))){if(q&&!(path+'\n'+text).toLowerCase().includes(q))continue;const parts=title(path).split('/');let key='',parent=side;for(const part of parts.slice(0,-1)){key+=(key?'/':'')+part;if(!folders.has(key)){const d=el('details');d.open=true;d.append(el('summary',part));const holder=el('div');d.append(holder);parent.append(d);folders.set(key,holder);}parent=folders.get(key);}const b=button(parts.at(-1),()=>select(path));b.dataset.vaultNote=path;b.setAttribute('aria-current',String(path===selected));parent.append(b);}if(!side.children.length)side.append(el('p',q?'No matching notes.':'No notes yet. Create your first note above.'));}
  async function select(path){if(!alive()||busy||loading)return;if(c.dirty&&!confirm('Discard changes to the current note?'))return;
   if(virtual.has(path)){++epoch;selected=path;fresh=false;original=notes.get(path);editor.value=original;noteTitle.textContent=title(path);render();back();tree();update();status.textContent='Memory fact (read-only). Change or forget it on the Memory page; link to it from your notes with [['+title(path).split('/').pop()+']].';return;}
   const t=++epoch;loading=true;update();status.textContent='Opening note…';try{const text=await read(path);if(!alive()||t!==epoch)return;selected=path;fresh=false;original=text;editor.value=text;notes.set(path,text);noteTitle.textContent=title(path);render();back();tree();status.textContent='Plain Markdown · '+path;}catch(e){if(alive()&&t===epoch)status.textContent=e.message;}finally{if(alive()&&t===epoch){loading=false;update();}}}
  async function load(){if(!alive()||busy)return;const t=++epoch;loading=true;selected=null;fresh=false;editor.value='';original='';notes=new Map();files=new Set();virtual=new Set();side.replaceChildren();preview.replaceChildren();backlinks.replaceChildren();noteTitle.textContent='Choose a note';update();status.textContent='Loading notes…';try{if(!sid)throw Error('Select a workspace session first.');const pending=[ROOT];let folders=0,total=0;while(pending.length){const folder=pending.shift();if(++folders>100)throw Error('Vault exceeds the 100-folder display limit.');let d;try{d=await request('list',folder);}catch(e){if(folder===ROOT&&e.status===404)break;throw e;}if(!Array.isArray(d.entries)||d.entries.length>2000)throw Error('Invalid or oversized folder listing.');for(const e of d.entries){if(!valid(e.path)||e.is_symlink||e.target_outside_workspace)continue;if(e.is_dir){pending.push(e.path);continue;}if(!e.path.toLowerCase().endsWith('.md')){if(files.size<2000)files.add(e.path);continue;}if(notes.size>=MAX_NOTES)throw Error('Vault exceeds the 300-note display limit.');const text=await read(e.path);if(!alive()||t!==epoch)return;total+=text.length;if(total>MAX_TOTAL)throw Error('Vault exceeds the 2-million-character display limit.');notes.set(e.path,text);}}if(alive()&&t===epoch){const files=notes.size,facts=await loadFacts(t);if(!alive()||t!==epoch)return;tree();preview.replaceChildren(el('p','Select a note to read or write.'));backlinks.replaceChildren();noteTitle.textContent='Choose a note';status.textContent=files+' notes'+(facts?' · '+facts+' memory facts (read-only)':'')+' · current session workspace only';}}catch(e){if(alive()&&t===epoch){notes.clear();side.replaceChildren();status.textContent=e.message;}}finally{if(alive()&&t===epoch){loading=false;update();}}}
  function newNote(){if(!alive()||busy||loading)return;if(c.dirty&&!confirm('Discard changes to the current note?'))return;const n=name.value.trim().replace(/\.md$/i,'');if(!n||/[\\/\x00-\x1f<>:"|?*]/.test(n)||n.startsWith('.')||n.length>100){status.textContent='Use a note name of 1–100 characters, without slashes or special filename characters.';return;}const path=ROOT+'/'+n+'.md';if(notes.has(path)){status.textContent='That note already exists. Choose it from the list.';return;}++epoch;selected=path;fresh=true;original='';editor.value='# '+n+'\n';noteTitle.textContent=n;name.value='';render();back();update();status.textContent='New draft. Nothing is created until you save.';editor.focus();}
  async function saveNote(){if(!alive()||busy||loading||!selected||!c.dirty||virtual.has(selected))return;const path=selected,content=editor.value,wasNew=fresh;if(content.length>MAX_NOTE){status.textContent='Note exceeds the 200,000-character limit.';return;}busy=true;update();status.textContent='Checking file before save…';try{if(!wasNew){const latest=await read(path);if(latest!==original)throw Error('Conflict: this file changed outside the editor. Copy your draft before refreshing; nothing was overwritten.');}else{try{await read(path);throw Error('Conflict: that note now exists. Nothing was overwritten.');}catch(e){if(e.status!==404)throw e;}try{await request('list',ROOT);}catch(e){if(e.status!==404)throw e;await request('file/create-dir',ROOT,{});}}await request(wasNew?'file/create':'file/save',path,{content});const verified=await read(path);if(verified!==content)throw Error('Save could not be verified. Keep your draft and refresh carefully.');if(!alive())return;original=content;fresh=false;notes.set(path,content);tree();back();status.textContent='Saved and verified · '+path;}catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;update();}}}
  editor.oninput=()=>{update();render();status.textContent=c.dirty?'Unsaved changes.':'No changes.';};search.oninput=tree;
  pop.addEventListener('cancel',e=>{e.preventDefault();close();});pop.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();saveNote();}});
  c.timer=setInterval(()=>{if(!alive())close(true);},100);window.addEventListener('beforeunload',c.unload);pop.showModal();load();search.focus();
 }
 window.AssimilisVault=Object.freeze({open,close});
})();
