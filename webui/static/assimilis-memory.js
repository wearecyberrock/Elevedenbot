/* One owner entry; reuse native stores and workflows, never copy or merge private state. */
(()=>{'use strict';let current=null;
 const getSession=()=>typeof S!=='undefined'?S.session:null;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 function close(){if(!current)return;const s=current;current=null;clearInterval(s.timer);s.pop.close();s.pop.remove();s.anchor?.focus?.();}
 function open(anchor){
  if(current){current.pop.focus();return;}
  const captured=getSession(),capturedId=captured?.session_id||null,pop=node('dialog',null,'as-memory');pop.setAttribute('aria-labelledby','asMemoryTitle');
  const title=node('h2','Assimilis Memory');title.id='asMemoryTitle';
  const header=node('header'),done=node('button','Close');done.type='button';done.onclick=close;header.append(title,done);
  const intro=node('p','One place for knowledge, system understanding and coordination. Existing data and approval boundaries stay intact.','as-memory-intro');
  const nav=node('nav',null,'as-memory-tabs');nav.setAttribute('aria-label','Assimilis Memory sections');
  const body=node('section',null,'as-memory-body'),notice=node('p',null,'as-memory-status');notice.setAttribute('role','status');
  const state={pop,session:captured,anchor:anchor||document.activeElement,timer:null};current=state;
  const alive=()=>current===state&&getSession()===captured&&getSession()?.session_id===capturedId;
  async function native(panel){
   if(!alive()){close();return;}
   if(!['memory','kanban','todos','tasks'].includes(panel))return;
   try{
    if(typeof window.switchPanel!=='function')throw Error('Native workspace navigation is unavailable. Refresh the page.');
    const accepted=await window.switchPanel(panel);
    if(!alive())return;
    if(accepted===false){notice.textContent='Finish or discard the open native settings edit first. Nothing was changed here.';return;}
    close();
   }catch(error){if(alive())notice.textContent=error.message;}
  }
  function card(title,text,label,action,key){
   const c=node('article',null,'as-memory-card'),h=node('h3',title),p=node('p',text),b=node('button',label);b.type='button';b.onclick=action;if(key)b.dataset.memoryNative=key;c.append(h,p,b);body.append(c);return b;
  }
  let generation=0;
  async function file(path){
   if(!alive())throw Error('Workspace changed. Reopen Memory.');
   const url=new URL('api/file',document.baseURI);url.search=new URLSearchParams({session_id:capturedId||'',path});
   const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});
   if(!alive())throw Error('Workspace changed. Reopen Memory.');
   if(r.status===404)return null;if(!r.ok)throw Error('Native file read failed (HTTP '+r.status+').');
   const d=await r.json();if(d.truncated||typeof d.content!=='string'||d.content.length>2000000)throw Error('File exceeds native read bounds.');return d.content;
  }
  async function scoped(view,token){
   const valid=()=>alive()&&generation===token;
   const holder=node('div',null,'as-memory-results');body.append(holder);
   try{
    if(!capturedId)throw Error('Select an owner workspace session first.');
    if(view==='coordination'){
     const raw=await file('.assimilis-memory/coordination.json');if(!valid())return;
     if(raw===null){holder.append(node('p','No scoped Coordination snapshot. Ask the owner to run the documented memory_workspace.py snapshot command for this workspace. No board was created.'));return;}
     const d=JSON.parse(raw);if(d.version!==1||d.producer!=='assimilis-memory'||!Array.isArray(d.tasks)||d.tasks.length>1000)throw Error('Invalid scoped Coordination snapshot.');
     holder.append(node('p','Read-only snapshot: '+d.captured_at+'. Refresh requires an explicit owner snapshot; this is not live activity.'));
     for(const t of d.tasks){if(!/^T-\d{3,6}$/.test(t.id)||!['open','claimed','blocked','review','done'].includes(t.status))continue;holder.append(node('p',`${t.id} · ${t.status} · ${t.priority} · ${t.owner||t.handoffTo||'unassigned'}`));}
     if(!d.tasks.length)holder.append(node('p','The canonical board snapshot contains no tasks.'));
    }else{
     holder.append(node('p','Loading current workspace Markdown…'));
     const raw=await file('.assimilis-memory/index.json');if(!valid())return;
     let paths=[];
     if(raw){const d=JSON.parse(raw);if(d.version!==1||d.producer!=='assimilis-memory'||!Array.isArray(d.notes))throw Error('Invalid note manifest.');paths=d.notes.map(n=>n.path);}
     const graph=await file('.assimilis-system-map/graph.json');if(!valid())return;
     if(graph){const d=JSON.parse(graph);paths.push(...(d.nodes||[]).map(n=>n.path));}
     paths=[...new Set(paths)].filter(p=>typeof p==='string'&&/^\.(assimilis-system-map|assimilis-memory)\/notes\/.+\.md$/.test(p)&&!p.includes('\\')&&!p.split('/').some(x=>!x||x==='.'||x==='..'));
     if(paths.length>1000)throw Error('Too many workspace notes.');
     const notes=[];let total=0;
     for(let i=0;i<paths.length;i+=8){const batch=await Promise.all(paths.slice(i,i+8).map(async path=>({path,content:await file(path)})));if(!valid())return;for(const n of batch){if(n.content===null)continue;total+=n.content.length;if(total>8000000)throw Error('Workspace notes exceed display bounds.');notes.push(n);}}
     holder.replaceChildren();const search=node('input');search.type='search';search.placeholder='Search actual workspace notes';search.setAttribute('aria-label','Search workspace Markdown');const list=node('div');holder.append(search,list);
     const render=()=>{list.replaceChildren();const q=search.value.toLowerCase();for(const n of notes.filter(n=>(n.path+'\n'+n.content).toLowerCase().includes(q))){const details=node('details'),summary=node('summary',n.path);details.append(summary,node('pre',n.content,'as-memory-source'));list.append(details);}if(!notes.length)list.append(node('p','No indexed workspace notes. Ask the owner to run reindex after adding explicit Markdown notes. No global memories are imported.'));};search.oninput=render;render();
    }
   }catch(e){if(valid())holder.replaceChildren(node('p',e.message));}
  }
  function draw(view){
   if(!alive()){close();return;}++generation;body.replaceChildren();notice.textContent='';
   nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.memoryView===view)));
   if(view==='map'){
    const live=card('Live map','Every part of Assimilis on this server, checked every 5 seconds: what is running, what is working right now, what flows between them and which devices have your notes.','Open live map',()=>{location.href=new URL('live-map',document.baseURI).href;});live.dataset.memoryLive='';
    const b=card('System map','The Obsidian-derived component notes and their connections. Search GUI, services, tools, engines and skills. Health is unknown without current probe evidence.','Open system map',()=>{if(!alive())return;const map=window.AssimilisSystemMap;if(!map){notice.textContent='System map adapter is unavailable. Refresh the page.';return;}close();map.open(anchor);});b.dataset.memoryMap='';
    body.append(node('p','The live map shows what is running now. The system map is the written notes about each part.','as-memory-note'));
   }else if(view==='notes'){
    const vault=card('Memory vault','Read and edit the Markdown notes in this workspace, follow links, and ask Assimilis to work on the same files. Obsidian stays compatible; saved facts are not migrated.','Open note workspace',()=>{if(!alive())return;if(!window.AssimilisVault){notice.textContent='The vault editor is unavailable. Refresh the page.';return;}close();window.AssimilisVault.open(anchor);});vault.dataset.memoryVault='';
    card('Native memory settings','Global Hermes memory settings are separate from the workspace Markdown displayed below. No profile history is imported.','Open saved memory',()=>native('memory'),'memory');
    scoped('notes',generation);
   }else{
    body.append(node('h3','Coordination · canonical Angel board'));
    scoped('coordination',generation);
    card('Separate Workboard','Workboard is a separate store, not the Coordination authority. No Angel records are migrated into it.','Open Workboard',()=>native('kanban'),'kanban');
    card('Current work','The current session’s task list remains separate from scheduled jobs and persistent task-board records.','Open current task list',()=>native('todos'),'todos');
    card('Scheduled work','Use the existing scheduler and its existing permissions rather than another Angel timer. Opening this does not run a job.','Open schedules',()=>native('tasks'),'tasks');
    body.append(node('p','Local Angel claims use a file lock, not fenced leases. Reviews and proposal approvals are different: this adapter never deploys or approves code proposals. Snapshot metadata excludes task titles, details, logs, messages and shared memory.','as-memory-note'));
   }
  }
  for(const [id,label]of [['map','System map'],['notes','Notes & recall'],['coordination','Coordination']]){const b=node('button',label);b.type='button';b.dataset.memoryView=id;b.onclick=()=>draw(id);nav.append(b);}
  pop.append(header,intro,nav,body,notice);document.body.append(pop);pop.addEventListener('cancel',e=>{e.preventDefault();close();});
  state.timer=setInterval(()=>{if(!alive())close();},100);draw('map');pop.showModal();done.focus();
 }
 window.AssimilisMemory=Object.freeze({open,close});
})();
