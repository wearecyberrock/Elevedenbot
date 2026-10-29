/* Owner-only Carmic adapter. Same-origin editor code is trusted, not tenant-isolated. */
(() => {
  'use strict';
  let current = null, serial = 0;
  const session = () => typeof S !== 'undefined' ? S.session : null;
  const sessionId = () => session()?.session_id || null;
  const el = (tag, text) => {const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  function dispose(state) {
    if(state.revoked)return;
    state.revoked=true;state.abort.abort();clearInterval(state.timer);
    if(current===state)current=null;
    state.pop.close();state.pop.remove();state.opener?.focus?.();
  }
  function check(state) {
    if(state.revoked || current!==state || session()!==state.session || sessionId()!==state.sid) {
      dispose(state);throw Error('Editor lease revoked. Reopen Carmic in the selected chat.');
    }
  }
  async function close() {
    const state=current;if(!state)return true;if(state.closing)return false;
    try{check(state);}catch(_){return true;}
    if(state.importing){state.note.textContent='Image import is still running. Wait for completion before closing.';return false;}
    state.closing=true;state.done.disabled=true;state.imp.disabled=true;
    try {
      const editor=state.frame.contentWindow?.CarmicEditor;
      if(editor && typeof editor.prepareClose!=='function')throw Error('Editor cannot confirm saved state; close is blocked.');
      if(editor)await editor.prepareClose();
      check(state);dispose(state);return true;
    } catch(error) {
      if(!state.revoked)state.note.textContent='Cannot close yet: '+error.message+' Your editor remains open.';
      return false;
    } finally {
      state.closing=false;if(!state.revoked){state.done.disabled=false;state.imp.disabled=!state.items.length;}
    }
  }
  function claimEditor(frameWindow,sid) {
    const state=current;
    if(!state || frameWindow!==state.frame.contentWindow || sid!==state.sid)throw Error('Open Carmic through its owner workspace tool.');
    check(state);
    return Object.freeze({generation:state.generation,signal:state.abort.signal,check:()=>check(state)});
  }
  function open(anchor,options={}) {
    if(current){current.pop.focus();return current.pop;}
    const captured=session(),sid=sessionId();if(!sid)throw Error('Select a chat before opening Carmic.');
    const project=options.project||'integration-proof';
    if(!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/.test(project))throw Error('Invalid project');
    const pop=el('dialog');pop.className='as-carmic';pop.setAttribute('aria-label','Carmic motion editor');
    const head=el('header'),title=el('strong','Carmic · private workspace'),select=el('select'),imp=el('button','Import selected Library image'),done=el('button','Close'),note=el('span','Loading editor…'),frame=el('iframe');
    frame.title='Carmic editor';select.setAttribute('aria-label','Approved published image');imp.disabled=true;imp.type=done.type='button';
    head.append(title,select,imp,done);pop.append(head,note,frame);document.body.append(pop);
    const state={pop,frame,opener:anchor||document.activeElement,session:captured,sid,generation:++serial,abort:new AbortController(),revoked:false,closing:false,importing:false,items:[],done,imp,note,timer:null};
    current=state;const fence=()=>check(state);
    done.onclick=()=>{close();};pop.addEventListener('cancel',e=>{e.preventDefault();close();});
    state.timer=setInterval(()=>{try{fence();}catch(_){}},100);
    const url=new URL('static/carmic/index.html',document.baseURI);url.search=new URLSearchParams({session_id:sid,p:project});frame.src=url;
    const checked=async fn=>{fence();const value=await fn();fence();return value;};
    const read=async(path,raw=false)=>{
      const u=new URL(raw?'api/file/raw':'api/file',document.baseURI);u.search=new URLSearchParams({session_id:sid,path});
      const r=await checked(()=>fetch(u,{credentials:'same-origin',cache:'no-store',signal:state.abort.signal}));
      if(!r.ok)throw Error('Native file read failed: '+r.status);
      if(raw)return r;
      const body=await checked(()=>r.json());const data=JSON.parse(body.content);fence();return data;
    };
    read('.assimilis-library/index.json').then(index=>{
      fence();state.items=(index.items||[]).filter(i=>['image/png','image/jpeg','image/webp'].includes(i.mime)&&typeof i.id==='string'&&/^\.assimilis-library\/assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(png|jpg|jpeg|webp)$/.test(i.path)).slice(0,500);
      for(const item of state.items){const option=el('option',item.title||item.filename);option.value=item.id;select.append(option);}
      imp.disabled=!state.items.length;note.textContent='Select a published image you approve to import. Saves and outputs stay in this chat’s workspace.';
    }).catch(error=>{if(!state.revoked)note.textContent=error.message+' (Library may be empty).';});
    imp.onclick=async()=>{
      if(state.importing||state.closing)return;state.importing=true;imp.disabled=true;
      try {
        fence();const item=state.items.find(i=>i.id===select.value);if(!item)throw Error('Select a published image');
        const fresh=await read('.assimilis-library/index.json');
        if(!fresh.items?.some(i=>i.id===item.id&&i.path===item.path&&i.sha256===item.sha256))throw Error('Library selection changed');
        const response=await read(item.path,true),blob=await checked(()=>response.blob());
        if(blob.size>25*1024*1024)throw Error('Image exceeds 25 MiB');
        const bytes=await checked(()=>blob.arrayBuffer());const digest=await checked(()=>crypto.subtle.digest('SHA-256',bytes));
        const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
        if(hash!==item.sha256)throw Error('Published image checksum mismatch');
        fence();const editor=frame.contentWindow.CarmicEditor;if(!editor)throw Error('Editor still loading');
        await editor.importImage(new frame.contentWindow.Blob([bytes],{type:item.mime}),'library-'+item.id.replace(/[^a-zA-Z0-9_-]/g,'_'));
        fence();note.textContent='Imported and saved selected Library image.';
      } catch(error) {if(!state.revoked)note.textContent=error.message;}
      finally{state.importing=false;if(!state.revoked)imp.disabled=!state.items.length;}
    };
    pop.showModal();done.focus();return pop;
  }
  window.AssimilisCarmic=Object.freeze({open,close,sessionId,claimEditor});
})();
