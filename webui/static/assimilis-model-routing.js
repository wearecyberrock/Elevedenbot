/* Shared native view. All data comes from this runtime's authenticated API. */
(()=>{'use strict';let current=null;
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
function close(){if(!current)return;const state=current;current=null;state.controller.abort();state.dialog.close();state.dialog.remove();if(state.anchor?.isConnected)state.anchor.focus();}
function open(anchor){
 if(current){current.dialog.focus();return;}
 const dialog=node('dialog');dialog.id='assimilisModelRouting';dialog.className='as-model-routing';dialog.setAttribute('aria-labelledby','asRoutingTitle');
 const title=node('h2','Models & routing');title.id='asRoutingTitle';const done=node('button','Close');done.type='button';done.dataset.routingClose='';done.onclick=close;
 const header=node('header');header.append(title,done);
 const notice=node('p','Loading this workspace’s saved routing…');notice.setAttribute('role','status');
 const body=node('section');body.className='as-routing-rows';
 dialog.append(header,notice,body);document.body.append(dialog);
 const state={dialog,anchor:anchor||document.activeElement,controller:new AbortController()};current=state;
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();done.focus();
 const label=value=>typeof value==='string'&&value?value:'Not configured';
 function row(title,route){const card=node('article'),h=node('h3',title),model=node('code',label(route?.model)),provider=node('p','Provider: '+label(route?.provider));card.append(h,model,provider);if(route?.source==='inherit_primary')card.append(node('small','Inherits the primary route'));if(Number.isInteger(route?.max_output_tokens))card.append(node('small','Output cap: '+route.max_output_tokens+' tokens'));body.append(card);}
 fetch(new URL('api/model-routing',document.baseURI),{credentials:'same-origin',cache:'no-store',signal:state.controller.signal})
 .then(r=>{if(!r.ok)throw Error('Unable to read this workspace’s routing (HTTP '+r.status+').');return r.json();})
 .then(data=>{
  if(current!==state)return;
  if(data.scope!=='current_runtime_profile'||data.state!=='saved_configuration')throw Error('Routing scope could not be verified.');
  notice.textContent='Saved configuration for this workspace/profile only. Existing running agents may retain earlier settings. Listed models are not a promise of available credits or tested task quality.';
  row('Primary agent',data.primary);row('Default subagents — not coding-only',data.delegation);
  for(const [i,route] of (data.fallbacks||[]).entries())row('Fallback '+(i+1),route);
  for(const [key,title] of Object.entries({compression:'Conversation compression',title_generation:'Conversation titles',review:'On-demand review',vision:'Image analysis',background_review:'Automatic background review',approval:'Security approval assessment'}))row(title,data.auxiliary?.[key]);
  for(const alias of data.aliases||[])row('Manual alias: '+alias.name,alias);
  dialog.dataset.routingReady='true';
 }).catch(error=>{if(current===state&&error.name!=='AbortError'){body.replaceChildren();notice.textContent=error.message||'Routing unavailable.';}});
}
window.AssimilisModelRouting=Object.freeze({open,close});
})();
