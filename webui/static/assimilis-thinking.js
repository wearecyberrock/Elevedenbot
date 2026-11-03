/* Assimilis memory in the main chat: the live turn shows when Assimilis memory was used
   (Retrieving, Compacting, Assimilating), and a ```remember block shows as a Memory note. */
(()=>{'use strict';
 const MEMORY_PAGE='/wahgwan#memory';
 let live=null,timer=null;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 function link(text){const a=node('a',text,'as-memory-link');a.href=MEMORY_PAGE;a.target='_blank';a.rel='noopener';return a;}
 const plural=(n,word)=>n+' '+word+(n===1?'':'s');
 function used(state){
  const parts=[];if(state.count)parts.push(plural(state.count,'remembered fact'));if(state.notes)parts.push(plural(state.notes,'note'));
  return 'used '+(parts.join(' and ')||'1 remembered fact');
 }
 function strip(state){
  const box=node('div',null,'as-memory-live');box.setAttribute('role','status');box.dataset.memorySession=state.sid;
  const stages=node('span',null,'as-memory-live-stages');
  ['Retrieving','Compacting','Assimilating'].forEach((name,i)=>{if(i)stages.append(' \u00B7 ');stages.append(node('span',name,'as-memory-stage'));});
  box.append(node('span',null,'as-memory-live-mark'),node('b','Memory'),stages,
   node('span',used(state),'as-memory-live-detail'),link('See memory \u2192'));
  return box;
 }
 function place(){
  if(!live)return;
  const turn=document.getElementById('liveAssistantTurn');
  const sid=typeof S!=='undefined'&&S.session?S.session.session_id:null;
  if(!turn||sid!==live.sid){if(Date.now()-live.at>3000){live=null;clearInterval(timer);timer=null;}return;}
  live.at=Date.now();
  if(!turn.querySelector(':scope > .as-memory-live'))turn.prepend(strip(live));
 }
 window.addEventListener('assimilis:memory',e=>{
  const d=e.detail||{};
  const notes=Math.max(0,Number(d.notes)||0);
  live={sid:d.session_id,count:Math.max(notes?0:1,Number(d.count)||0),notes,at:Date.now()};
  document.querySelectorAll('#liveAssistantTurn > .as-memory-live').forEach(n=>n.remove());
  place();
  if(!timer)timer=setInterval(place,400);
 });
 // ```remember blocks (Assimilis Memory Language): one fact per line, trailing #tags; a "why:" line is the reason for the fact above.
 function facts(text){
  const out=[];
  for(const line of text.split('\n')){
   let rest=line.trim().replace(/^[-*]\s*/,'');const why=rest.match(/^why\s*:\s*(.*)$/i);
   if(why){if(out.length&&!out[out.length-1].why)out[out.length-1].why=why[1].trim();continue;}
   const tags=[];let m;
   while((m=rest.match(/\s#([a-z0-9-]{1,24})\s*$/))){tags.unshift(m[1]);rest=rest.slice(0,m.index).trimEnd();}
   if(rest.length>=3)out.push({text:rest,tags,why:''});
  }
  return out;
 }
 function note(code){
  code.dataset.asRemember='1';
  const pre=code.closest('pre');if(!pre)return;
  const list=facts(code.textContent||'');if(!list.length)return;
  const card=node('aside',null,'as-remember-note');
  const title=node('p','Memory \u00B7 proposed to remember','as-remember-title');title.prepend(node('span',null,'as-memory-live-mark'));card.append(title);
  const ul=node('ul');
  list.forEach(f=>{const li=node('li',f.text);f.tags.forEach(t=>li.append(' ',node('span','#'+t,'as-remember-tag'+(t==='always'?' always':''))));if(f.why)li.append(node('span','Why: '+f.why,'as-remember-why'));ul.append(li);});
  card.append(ul,node('p','Waiting for you: keep or forget it on the Memory page. ','as-remember-help'));
  card.lastChild.append(link('Open Memory \u2192'));
  const header=pre.previousElementSibling?.classList.contains('pre-header')?pre.previousElementSibling:null;
  [header,pre].forEach(n=>n&&n.classList.add('as-remember-src'));
  pre.after(card);
 }
 function scan(root){(root.querySelectorAll?root:document).querySelectorAll('code.language-remember:not([data-as-remember])').forEach(note);}
 function watch(){
  const inner=document.getElementById('msgInner')||document.body;scan(inner);
  new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)scan(n.matches?.('code.language-remember')?n.parentNode||inner:n);}).observe(inner,{childList:true,subtree:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watch,{once:true});else watch();
})();
