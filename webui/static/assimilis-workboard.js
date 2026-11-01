/* Presentation adapter for the native work queue. IDs, APIs and authority remain native. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const tr=(key,fallback)=>typeof window.t==='function'&&window.t(key)!==key?window.t(key):fallback;
 const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 function labelButton(button,key,fallback){if(!button)return;const text=tr(key,fallback);button.setAttribute('aria-label',text);const span=node('span','as-workboard-button-label',text);button.append(span);}
 async function navigate(panel){if(typeof window.switchPanel!=='function')return;const changed=await window.switchPanel(panel,{fromRailClick:true});if(changed!==false&&typeof window.closeMobileSidebar==='function')window.closeMobileSidebar();}
 function init(){
  const main=$('mainKanban');if(!main||$('asWorkboardToolbar'))return;
  const header=main.querySelector('.main-view-header'),actions=header.querySelector('.main-view-actions');
  const subtitle=node('p','as-workboard-subtitle',tr('workboard_intro','Plan work, follow progress and review results.'));header.firstElementChild.append(subtitle);
  const back=node('button','as-workboard-button',tr('workboard_back','Back to chat'));back.id='asWorkboardBack';back.type='button';back.onclick=()=>navigate('chat');actions.prepend(back);
  const create=$('kanbanNewTaskBtn');if(create){labelButton(create,'kanban_new_task','New work');create.classList.add('as-workboard-primary');actions.append(create);}
  labelButton($('btnKanbanCreateBoard'),'kanban_new_board','New board');labelButton($('btnKanbanViewToggle'),'kanban_view_consolidated','All agents');
  const toolbar=node('section','as-workboard-toolbar');toolbar.id='asWorkboardToolbar';toolbar.setAttribute('aria-label',tr('workboard_controls','Workboard controls'));
  const search=$('kanbanSearch');if(search){search.setAttribute('aria-label',tr('kanban_search_tasks','Find work'));toolbar.append(search.closest('.sidebar-search'));}
  const stage=node('select');stage.id='asWorkboardStage';stage.setAttribute('aria-label',tr('workboard_stage','Filter by stage'));
  for(const value of ['__active__','', 'triage','todo','scheduled','ready','running','review','blocked','done','archived']){const opt=node('option','',value==='__active__'?tr('workboard_populated','Stages with work'):value?tr('kanban_status_'+value,value):tr('workboard_all_stages','All stages'));opt.value=value;stage.append(opt);}stage.onchange=()=>{if(typeof window.filterKanban==='function')window.filterKanban();};toolbar.append(stage);
  const clear=node('button','as-workboard-button',tr('workboard_reset','Reset'));clear.setAttribute('aria-label',tr('kanban_clear_filters','Clear filters'));clear.type='button';clear.id='asWorkboardClear';clear.onclick=()=>{if(typeof window.clearKanbanFilters==='function')window.clearKanbanFilters();};toolbar.append(clear);
  const options=node('details','as-workboard-options');options.id='asWorkboardOptions';const summary=node('summary');summary.setAttribute('aria-label',tr('workboard_options','Filters & automation'));summary.append(node('span','as-workboard-long',tr('workboard_options','Filters & automation')),node('span','as-workboard-short',tr('workboard_filters_short','Filters')));options.append(summary);
  const filters=document.querySelector('#panelKanban .kanban-filter-stack');if(filters){options.append(filters);const automation=node('div','as-workboard-automation');automation.append(node('p','as-workboard-subtitle',tr('workboard_automation_hint','Preview checks the queue. Start ready work can launch agents and consume your model allowance.')));for(const id of ['btnKanbanPreviewDispatcher','btnKanbanRunDispatcher']){const b=$(id);if(b){labelButton(b,id==='btnKanbanPreviewDispatcher'?'kanban_nudge_dispatcher':'kanban_run_dispatcher',id==='btnKanbanPreviewDispatcher'?'Preview work':'Start ready work');automation.append(b);}}filters.append(automation);}
  toolbar.append(options);header.after(toolbar);
  options.addEventListener('keydown',event=>{if(event.key==='Escape'&&options.open){event.preventDefault();event.stopPropagation();options.open=false;summary.focus();}});
  document.addEventListener('click',event=>{if(options.open&&!options.contains(event.target))options.open=false;});
  // Keep the existing native guard and close the phone drawer only after admission.
  document.querySelectorAll('.sidebar-nav [data-panel="kanban"]').forEach(button=>button.addEventListener('click',event=>{if(!window.matchMedia('(max-width:767px)').matches)return;event.preventDefault();event.stopImmediatePropagation();navigate('kanban').catch(()=>{});},true));
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
