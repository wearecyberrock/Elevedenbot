/* Creator-funded API, subscription and OAuth access. Never reads or displays provider credentials. */
(()=>{'use strict';let current=null,last=null;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const scope=()=>location.pathname.startsWith('/assimilis/')?'creator':(new URLSearchParams(location.search).get('session')==='creator'?'creator':'account');
async function api(path,body){const r=await fetch('/assimilis-shared-api/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Assimilis-Session':scope()},...(body===undefined?{}:{body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(d.error||'Shared access unavailable');return d;}
function injectModels(data){if(!data.granted)return;const sel=document.getElementById('modelSelect');if(!sel)return;let group=sel.querySelector('optgroup[data-creator-shared]');if(!group){group=el('optgroup');group.label='Creator shared (API / subscription)';group.dataset.creatorShared='';sel.append(group);}for(const model of data.models||[]){const value='@custom:creator-shared:'+model;if(![...group.querySelectorAll('option')].some(o=>o.value===value)){const shared=String(model).startsWith('oauth/');const opt=el('option',model+' · '+(shared?'creator subscription':'creator shared API'));opt.value=value;opt.dataset.provider='custom:creator-shared';group.append(opt);}}}
function close(){if(!current)return;const {dialog,anchor}=current;current=null;dialog.close();dialog.remove();if(anchor?.isConnected)anchor.focus();}
function sharedStyles(){
 if(document.getElementById('asSharedStyles'))return;
 const style=el('style');style.id='asSharedStyles';style.textContent=`
 #assimilisSharedModels{box-sizing:border-box;width:min(720px,calc(100vw - 24px));max-width:calc(100vw - 24px);max-height:min(900px,calc(100dvh - 32px));margin:auto;padding:0;overflow:hidden;border:1px solid var(--border,#343439);border-radius:18px;background:var(--bg,#151518);color:var(--text,#f1f1f3);font:14px/1.5 var(--font-ui,system-ui,sans-serif);box-shadow:0 24px 90px #0006}
 #assimilisSharedModels[open]{display:flex;flex-direction:column}
 #assimilisSharedModels::backdrop{background:rgba(8,9,12,.66);backdrop-filter:blur(5px)}
 #assimilisSharedModels *{box-sizing:border-box;min-width:0}
 #assimilisSharedModels [hidden]{display:none!important}
 #assimilisSharedModels .as-shared-header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 24px;border-bottom:1px solid var(--border,#343439);flex-shrink:0}
 #assimilisSharedModels .as-shared-eyebrow{color:var(--muted,#aaaab5);font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;margin:0 0 3px}
 #assimilisSharedModels h2{font:600 22px/1.3 var(--font-ui,system-ui,sans-serif);letter-spacing:-.5px;margin:0}
 #assimilisSharedModels h3{font-size:15px;line-height:1.4;font-weight:600;margin:0}
 #assimilisSharedModels p{margin:0;overflow-wrap:anywhere}
 #assimilisSharedModels button{position:static;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 15px;border:1px solid var(--border,#343439);border-radius:9px;background:var(--surface,#222227);color:var(--text,#f1f1f3);font:500 13px/1.4 var(--font-ui,system-ui,sans-serif);cursor:pointer;white-space:normal;text-align:center;flex-shrink:0}
 #assimilisSharedModels button:hover{background:var(--hover-bg,#303038)}
 #assimilisSharedModels button:disabled{opacity:.5;cursor:not-allowed}
 #assimilisSharedModels button.as-shared-primary{background:var(--accent,#b84b53);border-color:transparent;color:var(--bg,#fff);font-weight:600}
 #assimilisSharedModels button.as-shared-primary:hover{filter:brightness(1.12)}
 #assimilisSharedModels button[data-shared-close]{width:44px;height:44px;padding:0;background:transparent;font-size:24px;font-weight:400}
 #assimilisSharedModels :is(button,input,select,summary):focus-visible{outline:2px solid var(--accent,#d76168);outline-offset:3px}
 #assimilisSharedModels .as-shared-body{padding:24px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;min-height:0;display:grid;gap:20px}
 #assimilisSharedModels .as-shared-footer{display:flex;justify-content:flex-end;align-items:center;gap:16px;padding:14px 24px;border-top:1px solid var(--border,#343439);flex-shrink:0}
 #assimilisSharedModels .as-shared-footer p{flex:1;color:var(--muted,#aaaab5);font-size:12px}
 #assimilisSharedModels .as-shared-help[data-compact]{padding:0;border:0;background:none}
 #assimilisSharedModels .as-shared-body::-webkit-scrollbar{width:6px}
 #assimilisSharedModels .as-shared-body::-webkit-scrollbar-thumb{background:var(--border,#555);border-radius:8px}
 #assimilisSharedModels .as-shared-status:empty{display:none}
 #assimilisSharedModels .as-shared-status{padding:12px;border-radius:8px;background:var(--surface,#222227);overflow-wrap:anywhere}
 #assimilisSharedModels .as-shared-status[data-error]{color:var(--error,#ef9292)}
 #assimilisSharedModels .as-shared-intro{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
 #assimilisSharedModels .as-shared-caption{color:var(--muted,#aaaab5);font-size:13px;line-height:1.55;margin-top:5px}
 #assimilisSharedModels .as-shared-badge{font-size:11px;font-weight:600;white-space:nowrap;border:1px solid var(--border,#343439);border-radius:999px;padding:5px 9px;flex-shrink:0;background:var(--surface,#222227)}
 #assimilisSharedModels .as-shared-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
 #assimilisSharedModels .as-shared-stat{padding:16px;background:var(--surface-subtle,var(--surface,#202024));border:1px solid var(--border,#343439);border-radius:12px}
 #assimilisSharedModels .as-shared-stat strong{display:block;font-size:17px;font-weight:600;line-height:1.35;letter-spacing:-.2px;margin:7px 0 4px;overflow-wrap:anywhere}
 #assimilisSharedModels .as-shared-stat span{display:block;font-size:12px;color:var(--muted,#aaaab5)}
 #assimilisSharedModels .as-shared-section{display:grid;gap:14px;border-top:1px solid var(--border,#343439);padding-top:20px}
 #assimilisSharedModels form{display:grid;gap:18px;margin:0}
 #assimilisSharedModels .as-shared-field{display:grid;gap:8px;font-size:13px;font-weight:500;margin:0}
 #assimilisSharedModels :is(input:not([type=checkbox]),select:not([multiple])){position:static;display:block;width:100%;max-width:100%;min-height:44px;height:auto;margin:0;padding:11px 12px;border:1px solid var(--border,#343439);border-radius:9px;background:var(--input-bg,#ffffff08);color:var(--text,#f1f1f3);font:400 16px/1.4 var(--font-ui,system-ui,sans-serif);box-shadow:none}
 #assimilisSharedModels .as-shared-switch{display:flex;align-items:center;gap:12px;padding:14px;border:1px solid var(--border,#343439);border-radius:10px;cursor:pointer;font-size:13px;line-height:1.5}
 #assimilisSharedModels input[type=checkbox]{position:static;appearance:auto;display:block;flex:0 0 18px;width:18px;height:18px;min-height:18px;margin:0;padding:0;accent-color:var(--accent,#b84b53)}
 #assimilisSharedModels .as-shared-model-list{max-height:232px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--border,#343439);border-radius:10px}
 #assimilisSharedModels .as-shared-model-group{padding:9px 12px;font-size:11px;font-weight:600;color:var(--muted,#aaaab5);background:var(--surface,#222227);border-bottom:1px solid var(--border,#343439)}
 #assimilisSharedModels .as-shared-model-row{display:flex;align-items:center;gap:12px;min-height:48px;padding:10px 12px;border-bottom:1px solid var(--border,#343439);cursor:pointer;font-size:13px;font-weight:400;line-height:1.45;margin:0}
 #assimilisSharedModels .as-shared-model-row:last-child{border:0}
 #assimilisSharedModels .as-shared-model-row:hover{background:var(--hover-bg,#ffffff08)}
 #assimilisSharedModels .as-shared-model-row span{overflow-wrap:anywhere}
 #assimilisSharedModels .as-shared-model-meta{display:flex;gap:8px;justify-content:space-between;color:var(--muted,#aaaab5);font-size:12px}
 #assimilisSharedModels .as-shared-help{display:grid;gap:10px;padding:15px;border:1px solid var(--border,#343439);border-radius:12px;background:var(--surface-subtle,#ffffff03)}
 #assimilisSharedModels .as-shared-help button{justify-self:start}
 #assimilisSharedModels details{font-size:12px;color:var(--muted,#aaaab5);border-top:1px solid var(--border,#343439);padding-top:16px}
 #assimilisSharedModels summary{cursor:pointer;min-height:36px;line-height:36px;font-weight:500;color:var(--text,#eee)}
 #assimilisSharedModels details p{padding-top:6px;line-height:1.65}
 @media(max-width:480px){#assimilisSharedModels{border-radius:14px;max-height:calc(100dvh - 16px)}#assimilisSharedModels .as-shared-header{padding:14px 16px}#assimilisSharedModels .as-shared-body{padding:16px;gap:18px}#assimilisSharedModels .as-shared-stats{gap:8px}#assimilisSharedModels .as-shared-stat{padding:12px}#assimilisSharedModels .as-shared-stat strong{font-size:15px}#assimilisSharedModels .as-shared-intro{gap:8px}#assimilisSharedModels .as-shared-footer{padding:12px 16px}#assimilisSharedModels .as-shared-footer p{display:none}#assimilisSharedModels .as-shared-footer button{width:100%}}
 `;document.head.append(style);
}
function styled(tag,text,cls){const node=el(tag,text);if(cls)node.className=cls;return node;}
function action(text,primary=false){const b=styled('button',text,primary?'as-shared-primary':'');b.type='button';return b;}
function field(text,input){const label=styled('label',text,'as-shared-field');label.append(input);return label;}
function modelPicker(data,models){
 const box=styled('section',undefined,'as-shared-section');box.append(el('h3','Allowed models'),styled('p','Choose what recipients can use. Search without losing your selections.','as-shared-caption'));
 const search=el('input');search.id='asSharedModelSearch';search.type='search';search.placeholder='Search models or providers';search.setAttribute('aria-label','Search allowed models');
 const meta=styled('div',undefined,'as-shared-model-meta'),count=el('span'),visible=el('span');count.setAttribute('aria-live','polite');meta.append(count,visible);
 const list=styled('div',undefined,'as-shared-model-list'),rows=[];models.hidden=true;models.tabIndex=-1;
 for(const [name,values] of [['Paid API · OpenRouter',data.available_models||[]],['Subscription / OAuth',data.available_subscriptions||[]]]){
  if(!values.length)continue;
  const group=el('optgroup');group.label=name;models.append(group);const heading=styled('div',name,'as-shared-model-group');list.append(heading);const groupRows=[];
  for(const model of values){const opt=el('option',model);opt.value=model;opt.selected=(data.models||[]).includes(model);group.append(opt);
   const row=styled('label',undefined,'as-shared-model-row'),check=el('input');check.type='checkbox';check.checked=opt.selected;row.append(check,el('span',model));list.append(row);const entry={row,check,opt,model};rows.push(entry);groupRows.push(entry);check.onchange=()=>{opt.selected=check.checked;update();};}
  heading._rows=groupRows;
 }
 function update(){count.textContent=models.selectedOptions.length+' selected';}
 models.onchange=()=>{for(const r of rows)r.check.checked=r.opt.selected;update();};
 search.oninput=()=>{const q=search.value.trim().toLowerCase();let n=0;for(const r of rows){r.row.hidden=!r.model.toLowerCase().includes(q);if(!r.row.hidden)n++;}for(const h of list.querySelectorAll('.as-shared-model-group'))h.hidden=h._rows.every(r=>r.row.hidden);visible.textContent=n? n+' available matches':'No matching models';};
 update();search.oninput();if(!rows.length)list.append(styled('p','No shareable models are available yet.','as-shared-caption'));box.append(search,meta,list,models);return box;
}
async function open(anchor){
 if(current)return;sharedStyles();
 const dialog=el('dialog');dialog.id='assimilisSharedModels';dialog.setAttribute('aria-labelledby','asSharedTitle');
 const header=styled('header',undefined,'as-shared-header'),titles=el('div');titles.append(styled('p','Assimilis · Shared inference','as-shared-eyebrow'));const heading=el('h2','Model access');heading.id='asSharedTitle';titles.append(heading);
 const done=action('×');done.dataset.sharedClose='';done.setAttribute('aria-label','Close model access');done.onclick=close;header.append(titles,done);
 const body=styled('div',undefined,'as-shared-body'),status=styled('p','Loading model access…','as-shared-status'),content=el('section');content.style.cssText='display:grid;gap:20px';status.setAttribute('role','status');body.append(status,content);const footer=styled('footer',undefined,'as-shared-footer');footer.hidden=true;dialog.append(header,body,footer);document.body.append(dialog);current={dialog,anchor:anchor||document.activeElement};dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();done.focus();
 function error(err){status.textContent=err.message;status.dataset.error='';status.scrollIntoView({block:'nearest'});}
 async function render(){
  const data=await api('status');if(!current||current.dialog!==dialog)return;last=data;content.replaceChildren();footer.replaceChildren();footer.hidden=true;status.textContent='';delete status.dataset.error;
  const subs=data.available_subscriptions||[];
  const intro=styled('div',undefined,'as-shared-intro'),introText=el('div');introText.append(el('h3',data.is_creator?'Share models, not credentials':'Use models shared with you'),styled('p',data.is_creator?'Choose the models and limits available to recipients.':'Unlock shared access while keeping your own model settings.','as-shared-caption'));intro.append(introText,styled('span',data.is_creator?(data.enabled?'Sharing enabled':'Sharing off'):(data.granted?'Access unlocked':'Access locked'),'as-shared-badge'));content.append(intro);
  const stats=styled('div',undefined,'as-shared-stats');
  function stat(label,value,note){const card=styled('div',undefined,'as-shared-stat');card.append(el('span',label),el('strong',value),el('span',note));stats.append(card);}
  stat('Paid API allowance',Number.isFinite(data.remaining_micros)?'$'+(data.remaining_micros/1e6).toFixed(2)+' left':'Not available','USD · $5 per account / UTC day');
  stat('Subscription / OAuth',data.subscription_unlimited===true?(data.subscription_requests_used||0)+' requests used today':(data.subscription_requests_used||0)+' / '+(data.subscription_daily_limit||0)+' requests',data.subscription_unlimited===true?'Unlimited Assimilis allowance; provider quotas apply.':'Today (UTC) · uses creator plan quota.');content.append(stats);
  const help=styled('p',undefined,'as-shared-caption');help.id='asSharedPasswordHelp';help.setAttribute('role','status');help.textContent=data.is_creator?'You are signed in as the creator. The recipient enters the shared password in their own account. Set the sharing password below.':(data.granted?'Your access is already unlocked. You can enter a password again below.':(data.enabled?'Have a shared-access password? Enter it below to unlock the creator’s models.':'Shared access is not enabled yet. Ask the creator to enable sharing first; you can enter their password here afterwards.'));
  help.hidden=!!(data.is_creator||data.granted);const enter=action('Enter password');enter.id='asSharedEnterPassword';enter.onclick=()=>{const input=content.querySelector('#asSharedUnlockPassword');if(input&&!input.disabled){input.closest('form').hidden=false;input.scrollIntoView({block:'nearest'});input.focus();}else{help.hidden=false;help.tabIndex=-1;help.focus();}};
  const guidance=styled('section',undefined,'as-shared-help');if(help.hidden)guidance.dataset.compact='';guidance.append(help,enter);content.append(guidance);
  if(data.is_creator){
   const form=el('form'),password=el('input');form.id='asSharedConfigureForm';password.type='password';password.autocomplete='new-password';password.minLength=12;password.maxLength=128;password.required=true;password.placeholder='Create a shared-access password';
   const credentials=styled('section',undefined,'as-shared-section');credentials.append(el('h3','Sharing settings'),field('Shared-access password (12–128 characters)',password));
   const models=el('select');models.multiple=true;models.setAttribute('aria-label','Models allowed for shared access');
   const cap=el('input');cap.type='number';cap.min='1';cap.max='1000';cap.value=String(data.subscription_daily_limit||20);
   const enabled=el('input');enabled.type='checkbox';enabled.checked=data.enabled||!data.configured;
   const enabledLabel=styled('label',undefined,'as-shared-switch');enabledLabel.append(enabled,el('span','Enable shared access'));
   const controls=styled('section',undefined,'as-shared-section');controls.append(field('Subscription/OAuth requests per account per day',cap),enabledLabel);
   const note=styled('p',(data.api_configured?'Your OpenRouter API key stays on the server.':'No OpenRouter API key is configured, so paid API sharing cannot run.')+' '+(subs.length?'Subscription usage consumes your own plan quota; tokens stay server-side.':''),'as-shared-caption');
   const save=action('Save password & allowed models',true);save.type='submit';save.setAttribute('form',form.id);form.append(credentials,modelPicker(data,models),controls,note);footer.append(el('p','Only selected models will be shared.'),save);footer.hidden=false;
   form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const raw=password.value,limit=Number(cap.value);password.value='';await api('configure',{password:raw,models:[...models.selectedOptions].map(x=>x.value),enabled:enabled.checked,subscription_daily_limit:limit});await render();}catch(err){error(err);}finally{save.disabled=false;}};content.append(form);
  }else{
   if(!data.configured||!data.enabled)content.append(styled('p','The creator has not enabled shared-model access yet. Your own API settings are unchanged.','as-shared-caption'));
   const form=styled('form',undefined,'as-shared-section'),password=el('input');form.id='asSharedUnlockForm';form.hidden=!!data.granted;password.id='asSharedUnlockPassword';password.disabled=!data.enabled;password.placeholder='Enter shared-access password';password.type='password';password.autocomplete='off';password.required=true;password.minLength=12;password.maxLength=128;
   const unlock=action('Unlock creator models',true);unlock.type='submit';unlock.disabled=!data.enabled;form.append(field('Shared-access password',password));if(data.granted)form.append(unlock);else{unlock.setAttribute('form',form.id);footer.append(el('p','Your own model settings stay unchanged.'),unlock);footer.hidden=false;}
   form.onsubmit=async e=>{e.preventDefault();unlock.disabled=true;try{const raw=password.value;password.value='';await api('unlock',{password:raw});if(document.getElementById('modelSelect')){let tok=(window.__HERMES_CONFIG__&&window.__HERMES_CONFIG__.csrfToken)||'';if(!tok){try{const sr=await fetch(new URL('api/auth/status',document.baseURI),{credentials:'same-origin'});const sd=await sr.json().catch(()=>({}));if(sd&&sd.csrf_token)tok=String(sd.csrf_token);}catch(_){}}const hdrs={'Content-Type':'application/json'};if(tok)hdrs['X-Hermes-CSRF-Token']=tok;await fetch(new URL('api/models/refresh',document.baseURI),{method:'POST',credentials:'same-origin',headers:hdrs,body:JSON.stringify({provider:'custom:creator-shared'})});if(typeof window.populateModelDropdown==='function')await window.populateModelDropdown({force:true});}await render();}catch(err){error(err);}finally{unlock.disabled=false;}};content.append(form);
  }
  if(data.granted&&!data.is_creator){
   injectModels(data);const choice=styled('section',undefined,'as-shared-section');choice.append(el('h3','Ready to chat'),styled('p','Unlocked. Creator-shared models are available in the chat model selector. Your own keys and defaults have not been replaced.','as-shared-caption'));
   const select=el('select');select.setAttribute('aria-label','Shared chat model');for(const m of data.models||[]){const opt=el('option',m);opt.value=m;select.append(opt);}const use=action('Use in current chat',true);use.disabled=!(data.models||[]).length;use.onclick=()=>{injectModels(data);const native=document.getElementById('modelSelect');if(!native){error(Error('Open your chat to select this model.'));return;}native.value='@custom:creator-shared:'+select.value;native.dispatchEvent(new Event('change',{bubbles:true}));if(typeof window.syncModelChip==='function')window.syncModelChip();close();};choice.append(field('Shared chat model',select));content.append(choice);footer.replaceChildren(el('p','Use shared access in this conversation.'),use);footer.hidden=false;
  }
  const details=el('details');details.append(el('summary','Limits & privacy'),el('p','Access lasts up to 8 hours and can be revoked. Paid API allowance is $5 USD per account per UTC day. Subscription usage consumes the creator’s own plan quota; provider limits and account-sharing terms still apply. Sharing grants inference access, not private history, credentials or server authority.'));content.append(details);
 }
 try{await render();}catch(e){error(e);}
}
function attach(){const onboarding=document.getElementById('onboardingNotice');if(onboarding&&!document.getElementById('asSharedOnboardingButton')){const b=el('button','Use creator shared access');b.id='asSharedOnboardingButton';b.type='button';b.onclick=()=>open(b);onboarding.after(b);}const chip=document.getElementById('composerModelChip');if(chip&&!document.getElementById('asSharedChatButton')){const b=el('button','Model access');b.id='asSharedChatButton';b.className='composer-model-chip as-shared-models-button';b.setAttribute('aria-label','Creator-shared model access');b.type='button';b.title='Unlock creator shared API / subscription models';b.onclick=()=>open(b);(document.getElementById('composerModelDropdown')||chip.parentElement).append(b);}const access=document.getElementById('asSharedChatButton'),dropdown=document.getElementById('composerModelDropdown');if(access&&dropdown&&access.parentElement!==dropdown)dropdown.append(access);const mobile=document.getElementById('composerMobileConfigPanel');if(mobile&&!document.getElementById('asSharedMobileButton')){const b=el('button','Model access');b.id='asSharedMobileButton';b.className='composer-mobile-config-action';b.type='button';b.onclick=()=>open(b);mobile.append(b);}const routing=document.getElementById('assimilisModelRouting');if(routing&&!routing.querySelector('[data-shared-entry]')){const b=el('button','Creator shared models / shared key');b.type='button';b.dataset.sharedEntry='';b.onclick=()=>open(b);routing.append(b);}const account=document.querySelector('#profile-card')||document.querySelector('main');if(location.pathname==='/assimilis-account'&&account&&!document.getElementById('asSharedAccountButton')){const b=el('button','Creator shared models');b.type='button';b.id='asSharedAccountButton';b.onclick=()=>open(b);account.prepend(b);}if(last?.granted)injectModels(last);}
window.AssimilisSharedModels=Object.freeze({open,close});new MutationObserver(attach).observe(document.documentElement,{childList:true,subtree:true});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach);else attach();
})();
