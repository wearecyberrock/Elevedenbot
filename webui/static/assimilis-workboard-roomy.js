/* Assimilis Workboard: a same-tab workspace, not a second application or queue. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const text=(key,fallback)=>typeof window.t==='function'&&window.t(key)!==key?window.t(key):fallback;
 function init(){
  const main=$('mainKanban'),shell=main?.closest('.layout'),preview=$('kanbanTaskPreview');
  if(!main||!shell||!preview||$('asWorkboardNav'))return;
  const reduced=window.matchMedia('(prefers-reduced-motion:reduce)');
  let animation=null;
  const cancel=()=>{if(animation){animation.cancel();animation=null;}};
  const enter=target=>{cancel();if(reduced.matches||!window.Motion?.animate)return;try{animation=window.Motion.animate(target,{opacity:[0.65,1],y:[6,0]},{duration:0.18,ease:'easeOut'});}catch(_){/* Motion is optional; content stays fully usable. */}};
  reduced.addEventListener('change',cancel);
  const nav=document.createElement('button');nav.id='asWorkboardNav';nav.type='button';nav.className='as-workboard-button';nav.textContent=text('workboard_navigation','Navigation');nav.setAttribute('aria-expanded','false');
  nav.onclick=()=>{if(window.matchMedia('(max-width:640px)').matches){$('btnHamburger')?.click();return;}const open=shell.classList.toggle('as-workboard-nav-open');nav.setAttribute('aria-expanded',String(open));};
  main.querySelector('.main-view-actions').prepend(nav);
  // Secondary tools stay available without presenting a control-room on entry.
  const filters=$('asWorkboardOptions')?.querySelector('.kanban-filter-stack');
  if(filters)for(const id of ['btnKanbanCreateBoard','btnKanbanViewToggle']){const b=$(id);if(b)filters.append(b);}
  function disclosure(id,label){const d=document.createElement('details');d.id=id;d.className='as-workboard-disclosure';const s=document.createElement('summary');s.textContent=label;d.append(s);return d;}
  function detail(){
   main.classList.toggle('as-workboard-detail-open',!preview.hidden&&getComputedStyle(preview).display!=='none'&&!!preview.firstElementChild);
   if(!preview.firstElementChild||$('asWorkboardActivity'))return;
   const actions=preview.querySelector('.kanban-status-actions');
   if(actions){const d=disclosure('asWorkboardStatus',text('workboard_change_stage','Change stage'));actions.before(d);d.append(actions);}
   const grid=preview.querySelector('.kanban-detail-grid');
   if(grid){const d=disclosure('asWorkboardActivity',text('workboard_activity','Activity & dependencies'));grid.before(d);d.append(grid);}
   preview.tabIndex=-1;preview.setAttribute('aria-label',text('workboard_details','Work item details'));
   // Native controls and rendered/escaped content are retained, never cloned.
   preview.scrollTop=0;
   if(getComputedStyle(main).display!=='none'){main.scrollTop=0;enter(preview);}
  }
  new MutationObserver(detail).observe(preview,{childList:true,attributes:true,attributeFilter:['style','hidden','class']});
  let active=false;
  function sync(){const next=main.parentElement.classList.contains('showing-kanban');if(next===active)return;active=next;shell.classList.remove('as-workboard-nav-open');nav.setAttribute('aria-expanded','false');if(next)enter(main);else cancel();}
  new MutationObserver(sync).observe(main.parentElement,{attributes:true,attributeFilter:['class']});
  preview.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.target.matches('input,textarea,select'))return;const open=event.target.closest('details[open]');if(open){open.open=false;open.querySelector('summary').focus();event.stopPropagation();}});
  detail();sync();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
