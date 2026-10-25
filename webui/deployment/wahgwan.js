'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const base = '/assimilis-api/v1/';
 let epoch = 0, user = null, accounts = [], bots = [], messages = [], selected = '', botId = '', busy = false;
 const drafts = new Map(), conversationDrafts = new Map();
 const canEdit = () => user && ['developer','admin','client'].includes(user.role);
 const el = (tag, text, className) => {const node = document.createElement(tag); if(text !== undefined) node.textContent = text; if(className) node.className = className; return node;};
 function option(select, value, label) {const node = el('option',label); node.value = value; select.append(node);}
 function field(form, label, id, type = 'input') {const caption = el('label',label); caption.htmlFor = id; const input = el(type); input.id = id; input.required = true; if(type === 'input') input.maxLength = 160; form.append(caption,input); return input;}
 function details(target, title) {const box=el('details'), form=el('form'); box.append(el('summary',title),form); $(target).append(box); return form;}
 function saveDraft() {if($('draft') && selected) {const value={conversation:$('conversation').value,text:$('draft').value}; drafts.set(JSON.stringify([selected,botId]),value); conversationDrafts.set(JSON.stringify([selected,botId,value.conversation]),value.text);}}
 function changeConversation(id) {saveDraft(); invalidate(); busy=false; $('conversation').value=id; $('draft').value=conversationDrafts.get(JSON.stringify([selected,botId,id])) || ''; saveDraft();updateQueue();renderMessages();renderSetup();loadConnection();}
 function restoreDraft() {if(!$('draft')) return; const draft=drafts.get(JSON.stringify([selected,botId])); $('conversation').value=draft?.conversation || ''; $('draft').value=draft?.text || ''; updateQueue();}
 function updateQueue() {if(!$('queue')) return; $('queue').disabled = !canEdit() || busy || !selected || !bots.some(b=>b.id===botId&&b.account_id===selected) || !$('conversation').value.trim() || !$('draft').value.trim(); if($('bot-form')) $('bot-form').querySelector('button').disabled = !selected || busy; if($('account-form')) $('account-form').querySelector('button').disabled=busy;}
 function initials(label) {return label.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]||'').join('').toLocaleUpperCase()||'?';}
 function card(target, title, subtitle, active, action, avatar=false) {const button=el('button'); button.type='button'; button.setAttribute('aria-current',String(active)); if(avatar){const image=el('span',initials(title),'avatar');image.setAttribute('aria-hidden','true');button.append(image);} button.append(el('span',title,'title'),el('span',subtitle,'muted')); button.addEventListener('click',action); target.append(button);}
 function renderAccounts() {
  const select=$('account-select'); select.replaceChildren(); option(select,'','Choose an account'); $('account-list').replaceChildren();
  const filter=$('channel-filter'),channel=filter?.value;
  if(filter){filter.replaceChildren();option(filter,'','All channels');for(const name of [...new Set(accounts.map(a=>a.channel))].sort())option(filter,name,name);filter.value=channel||'';}
  const visible=accounts.filter(account=>!channel||account.channel===channel);
  for(const account of visible) {option(select,account.id,account.label || account.id); card($('account-list'),account.label || account.id,(account.channel || 'Channel') + ' · Not connected',account.id===selected,()=>changeAccount(account.id));}
  select.value=selected;
  if(!accounts.length) $('account-list').append(el('p','No accounts in your server-scoped workspace. Add metadata to get started.'));
  else if(!visible.length) $('account-list').append(el('p','No accounts for this channel in your workspace.'));
 }
 function renderBots() {
  $('bot-list').replaceChildren(); if($('bot-select')) {$('bot-select').replaceChildren(); option($('bot-select'),'','Choose a bot');}
  const scoped=bots.filter(b=>b.account_id===selected);
  for(const bot of scoped) {if($('bot-select')) option($('bot-select'),bot.id,bot.label || bot.id); card($('bot-list'),bot.label || bot.id,'Bot metadata · Runtime unavailable',bot.id===botId,()=>changeBot(bot.id),true);}
  if($('bot-select')) $('bot-select').value=botId;
  if(!scoped.length) $('bot-list').append(el('p',selected ? 'No bot metadata for this account.' : 'Choose an account to view its bots.'));
  renderBotSettings();
 }
 let metadataBusy=false;
 function renderBotSettings() {
  $('bot-settings')?.remove();
  const bot=bots.find(b=>b.id===botId&&b.account_id===selected);
  if(!canEdit()||!bot)return;
  const box=el('details');box.id='bot-settings';box.append(el('summary','Bot metadata · versions & clean copy'));
  const status=el('p','Metadata only. No runtime starts or provider changes. Settle pending local/send work before editing.','muted');status.id='bot-metadata-status';status.setAttribute('role','status');box.append(status);
  const form=el('form');form.id='edit-bot-form';
  const label=field(form,'Reviewed bot label','edit-bot-label'),playbook=field(form,'Reviewed instructions · no credentials','edit-bot-playbook','textarea');
  label.value=bot.label;playbook.value=bot.playbook;playbook.maxLength=65536;playbook.required=false;
  const save=el('button','Save reviewed metadata');save.type='submit';save.id='save-bot-edit';form.append(save);box.append(form);
  const history=el('button','Load checked version history');history.id='load-bot-versions';history.type='button';box.append(history);
  const versions=el('div');versions.id='bot-version-list';box.append(versions);
  const cloneForm=el('form'),cloneLabel=field(cloneForm,'New clean copy label','clone-label');
  const clone=el('button','Create clean disconnected copy');clone.id='clone-bot';clone.type='submit';cloneForm.append(clone);box.append(cloneForm);
  box.append(el('p','A clean copy gets a new disconnected account. Credentials, conversations, grants and handoffs are never copied. History selection only fills the review form; Save is required.','muted'));
  $('bot-setup').append(box);
  const run=async(action,body)=>{
   if(metadataBusy)return;const generation=epoch,id=bot.id;metadataBusy=true;
   const current=()=>generation===epoch&&id===botId&&!!user;
   for(const button of box.querySelectorAll('button'))button.disabled=true;
   status.textContent='Checking metadata…';
   try {
    const result=await api('wahgwan/'+action,'POST',body);if(!current())return;
    if(action==='bot-versions'){
     if(!Array.isArray(result.versions)||!result.versions.every(v=>v.id===id&&Number.isInteger(v.version)&&typeof v.playbook==='string'&&typeof v.label==='string'))throw Error('Version history not verified.');
     versions.replaceChildren();for(const version of result.versions){const button=el('button','Review version '+version.version);button.type='button';button.onclick=()=>{label.value=version.label;playbook.value=version.playbook;status.textContent='Version '+version.version+' loaded for review only. Save explicitly to make a new metadata version.';};versions.append(button);}status.textContent='Checked version history verified. No active runtime changes.';
    }else{
     const [accountData,botData]=await Promise.all([api('wahgwan/accounts'),api('wahgwan/bots')]);if(!current())return;
     const saved=botData.bots?.find(b=>b.id===result.bot?.id);
     if(!saved||!Array.isArray(accountData.accounts)||!accountData.accounts.some(a=>a.id===saved.account_id)||saved.label!==result.bot.label||saved.playbook!==result.bot.playbook||saved.version!==result.bot.version)throw Error('Metadata write not verified. Refresh before retrying.');
     accounts=accountData.accounts;bots=botData.bots;
     if(action==='bot-clone'){
      const navigation=changeAccount(saved.account_id),navigationEpoch=epoch;
      await navigation;if(!user||navigationEpoch!==epoch||selected!==saved.account_id)return;
      changeBot(saved.id);
     }else renderBots();
     $('bot-settings').open=true;$('bot-metadata-status').textContent='Metadata version '+saved.version+' verified · Not connected; no runtime started.';
    }
   }catch(error){if(current()&&error.name!=='AbortError')status.textContent='Metadata change/read not confirmed. Refresh before retrying. '+error.message;}
   finally{if(current()){metadataBusy=false;for(const button of box.querySelectorAll('button'))button.disabled=false;}}
  };
  form.onsubmit=event=>{event.preventDefault();if(form.reportValidity())run('bot-edit',{bot_id:bot.id,version:bot.version||1,label:label.value.trim(),playbook:playbook.value});};
  cloneForm.onsubmit=event=>{event.preventDefault();if(cloneForm.reportValidity())run('bot-clone',{bot_id:bot.id,label:cloneLabel.value.trim()});};
  history.onclick=()=>run('bot-versions',{bot_id:bot.id});
 }
 function renderMessages() {
  $('messages').replaceChildren(); $('conversation-list').replaceChildren();
  const conversations=[...new Set(messages.filter(m=>!botId || m.bot_id===botId).map(m=>m.conversation_id).filter(Boolean))];
  const query=($('conversation-search')?.value||'').trim().toLocaleLowerCase();
  const matches=conversations.filter(id=>id.toLocaleLowerCase().includes(query));
  for(const id of matches) card($('conversation-list'),id,'Local records only',id===$('conversation')?.value,()=>{if($('conversation')) changeConversation(id);});
  if(conversations.length&&!matches.length) $('conversation-list').append(el('p','No matching local conversation IDs. Search only covers loaded records for this account and selected bot.'));
  if(!conversations.length) $('conversation-list').append(el('p','No local conversations yet. A local conversation ID does not create a customer connection.'));
  const visible=messages.filter(m=>(!botId || m.bot_id===botId) && (!$('conversation')?.value || m.conversation_id===$('conversation').value));
  for(const message of visible) {const row=el('article',undefined,'message'); row.append(el('p',message.text || ''),el('small',message.status==='queued_local' ? 'Local queue · Not delivered · No inference' : 'Local record · Status: ' + (message.status || 'unknown') + ' · Delivery not verified')); $('messages').append(row);}
  if(!visible.length) {const empty=el('div',undefined,'empty'); empty.append(el('span','↗','empty-mark'),el('h2',selected ? 'Your local conversation starts here' : 'All your channels. One workspace.'),el('p','No live customer transport or inference is connected. Local records will appear here.')); $('messages').append(empty);}
  $('thread-title').textContent=accounts.find(a=>a.id===selected)?.label || 'A quieter place for every conversation';
  document.querySelector('.thread-heading .avatar').textContent=initials(bots.find(b=>b.id===botId)?.label||accounts.find(a=>a.id===selected)?.label||'Wha Gwan');
  $('thread-context').textContent=selected ? (accounts.find(a=>a.id===selected)?.channel || 'Channel') + ' · Not connected · Local records only' : 'Select an account and bot to inspect local records.';
  renderTeam();
 }
 async function loadMessages() {if(!selected) {messages=[]; renderMessages(); return;} const account=selected, generation=epoch; const data=user?.role==='staff' ? (await api('wahgwan/desk')).desk : await api('wahgwan/messages?account_id='+encodeURIComponent(account)); if(generation!==epoch || account!==selected) return; if(!Array.isArray(data.messages)) throw Error('Local messages could not be verified.'); messages=data.messages.filter(m=>m.account_id===account); renderMessages();}
 async function changeAccount(id) {
  saveDraft(); invalidate(); selected=accounts.some(a=>a.id===id)?id:''; botId=''; busy=false; messages=[]; $('error').textContent='';
  if($('conversation-search'))$('conversation-search').value='';
  renderAccounts(); renderBots(); restoreDraft(); renderMessages();
  renderSetup();
  try {await Promise.all([loadMessages(),loadConnection()]);} catch(error) {report(error);}
 }
 function changeBot(id) {saveDraft(); invalidate(); busy=false; botId=bots.some(b=>b.id===id&&b.account_id===selected)?id:''; renderBots(); restoreDraft(); renderMessages(); renderSetup();loadConnection();loadMessages().catch(report);}
 function buildEditor() {
  const filters=el('div'),channelFilter=field(filters,'Filter owned accounts by channel','channel-filter','select');
  channelFilter.required=false;option(channelFilter,'','All channels');
  for(const channel of [...new Set(accounts.map(a=>a.channel))].sort())option(channelFilter,channel,channel);
  $('account-select').labels[0].before(filters);
  channelFilter.onchange=()=>changeAccount('');
  const searchBox=el('div'),search=field(searchBox,'Search loaded conversation IDs','conversation-search');
  search.type='search';search.required=false;search.autocomplete='off';search.oninput=renderMessages;
  $('conversation-list').before(searchBox);
  const accountForm=details('account-setup','+ Add account metadata'); accountForm.id='account-form';
  const label=field(accountForm,'Account / phone label','account-label');
  const channel=field(accountForm,'Channel','channel','select');
  for(const [value,title] of [['whatsapp','WhatsApp'],['gmail','Gmail'],['telegram','Telegram'],['discord','Discord'],['slack','Slack'],['email','Email'],['signal','Signal'],['matrix','Matrix'],['teams','Teams'],['webchat','Web chat']]) option(channel,value,title);
  const mode=field(accountForm,'Connection mode (metadata only)','connection-mode','select');
  const help=el('p',undefined,'muted'); help.id='connection-help'; accountForm.append(help);
  function modes() {mode.replaceChildren(); const choices=channel.value==='gmail'?[['oauth','OAuth required']]:channel.value==='whatsapp'?[['cloud','WhatsApp Cloud API'],['qr','QR linked device (not provisioned)']]:[['native','Native (not connected)'],['api','API (not connected)']]; for(const [value,title] of choices) option(mode,value,title); help.textContent=channel.value==='gmail'?'OAuth required. Metadata only; Gmail is not connected.':channel.value==='whatsapp'?'Not connected. Cloud and QR are metadata options only; no QR session is generated.':'Not connected. Provider setup is not available here.';}
  channel.addEventListener('change',modes); modes();
  accountForm.append(el('p','Metadata only. Do not enter passwords, API keys or provider credentials.','muted'),el('button','Save account metadata')); accountForm.lastChild.type='submit';
  accountForm.addEventListener('submit',async event=>{event.preventDefault(); if(!canEdit() || busy || !accountForm.reportValidity()) return; const generation=epoch; busy=true; accountForm.lastChild.disabled=true; $('error').textContent=''; try {const {account}=await api('wahgwan/accounts','POST',{label:label.value.trim(),channel:channel.value,connection_mode:mode.value}); const data=await api('wahgwan/accounts'); if(generation!==epoch) return; if(!Array.isArray(data.accounts) || !data.accounts.some(a=>a.id===account?.id)) throw Error('Saved account was not verified. Refresh before retrying.'); accounts=data.accounts; label.value=''; await changeAccount(account.id);} catch(error){report(error);} finally {if(generation===epoch || !busy) {busy=false;accountForm.lastChild.disabled=false;updateQueue();}}});
  const botForm=details('bot-setup','+ Add bot metadata'); botForm.id='bot-form';
  const botLabel=field(botForm,'Bot label','bot-label'),playbook=field(botForm,'Playbook (instructions only, no inference)','playbook','textarea'); playbook.maxLength=10000;
  botForm.append(el('p','Saved configuration does not start an agent or customer runtime.','muted'),el('button','Save bot metadata'));botForm.lastChild.type='submit';
  botForm.addEventListener('submit',async event=>{event.preventDefault(); if(!canEdit() || busy || !selected || !botForm.reportValidity()) return; const generation=epoch; busy=true;updateQueue(); $('error').textContent=''; try {const {bot}=await api('wahgwan/bots','POST',{label:botLabel.value.trim(),account_id:selected,playbook:playbook.value.trim()}); const data=await api('wahgwan/bots'); if(generation!==epoch) return; if(!Array.isArray(data.bots) || !data.bots.some(b=>b.id===bot?.id&&b.account_id===selected)) throw Error('Saved bot was not verified. Refresh before retrying.'); bots=data.bots; botLabel.value='';playbook.value='';changeBot(bot.id);} catch(error){report(error);} finally {if(generation===epoch){busy=false;updateQueue();}}});
  const composer=el('form',undefined,'composer'); composer.id='composer';
  composer.append(el('p','Local queue example only. No customer delivery or inference.'));
  const context=el('div',undefined,'context'); const botBox=el('div'),conversationBox=el('div');
  const botSelect=field(botBox,'Selected bot','bot-select','select'),conversation=field(conversationBox,'Local conversation ID','conversation');context.append(botBox,conversationBox);composer.append(context);
  const row=el('div',undefined,'compose-row'),draftBox=el('div'); draftBox.style.flex='1'; const draft=field(draftBox,'Unsent local message','draft','textarea');draft.maxLength=10000;
  const queue=el('button','Queue locally');queue.type='submit';queue.id='queue';queue.disabled=true;row.append(draftBox,queue);composer.append(row);$('composer-slot').append(composer);
  botSelect.addEventListener('change',()=>changeBot(botSelect.value));
  conversation.addEventListener('input',()=>{if(busy){invalidate();busy=false;renderSetup();loadConnection();}saveDraft();updateQueue();});
  draft.addEventListener('input',()=>{saveDraft();updateQueue();});
  conversation.addEventListener('change',renderMessages);
  composer.addEventListener('submit',async event=>{event.preventDefault();updateQueue();if(queue.disabled) return;const generation=epoch, text=draft.value; const payload={account_id:selected,bot_id:botId,conversation_id:conversation.value.trim(),event_id:crypto.randomUUID(),text:text.trim()}; busy=true;updateQueue();$('error').textContent='';try {await api('wahgwan/messages','POST',payload); await loadMessages();if(generation!==epoch)return;if(!messages.some(m=>m.event_id===payload.event_id&&m.status==='queued_local')) throw Error('Queue write not verified. Refresh before retrying; no delivery is confirmed.');if(draft.value===text) draft.value='';saveDraft();}catch(error){report(error);}finally{if(generation===epoch){busy=false;updateQueue();}}});
 }
 $('account-select').addEventListener('change',event=>changeAccount(event.target.value));
 const pending = new Set();
 function invalidate() {
  epoch++;
  if(metadataBusy){
   for(const button of document.querySelectorAll('#bot-settings button'))button.disabled=false;
   if($('bot-metadata-status'))$('bot-metadata-status').textContent='Context changed. Previous metadata change/read not confirmed; refresh before retrying.';
  }
  metadataBusy=false;teamRevision++;teamBusy=false;
  if($('refresh-team'))$('refresh-team').disabled=false;
  clearSecrets();for(const controller of pending)controller.abort();pending.clear();
 }
 function closeSession(preserveOAuth=false) {
  invalidate(); if(!preserveOAuth)sessionStorage.removeItem('wahgwan.oauth.context'); user=null; accounts=[];bots=[];messages=[];selected='';botId='';busy=false;drafts.clear();conversationDrafts.clear();
  teamData=null; teamMembers=[]; $('team-panel')?.remove();
  $('workspace').hidden=true; delete document.body.dataset.ready;
  for(const id of ['account-list','bot-list','conversation-list','messages','account-setup','bot-setup','composer-slot','connection-setup']) $(id)?.replaceChildren();
  $('account-select').replaceChildren(); $('identity').textContent='Session closed in this view.';
  if($('conversation-search'))$('conversation-search').value='';
  if($('channel-filter')){$('channel-filter').replaceChildren();$('channel-filter').disabled=true;}
 }
 window.addEventListener('pagehide',()=>closeSession(oauthDeparture));
 window.addEventListener('pageshow',event=>{if(event.persisted) location.reload();});
 async function api(path, method = 'GET', body) {
  const controller = new AbortController(), generation = epoch;
  pending.add(controller);
  try {
   const response = await fetch(base + path, {method, credentials:'same-origin', cache:'no-store', signal:controller.signal, headers:{'Content-Type':'application/json'}, ...(body === undefined ? {} : {body:JSON.stringify(body)})});
   if (generation !== epoch) throw new DOMException('Stale request', 'AbortError');
   if (response.status === 401) {closeSession(); location.replace('/assimilis-login'); throw new DOMException('Signed out','AbortError');}
   if(path.includes('/connection') || /\/(credentials|verify|disconnect|oauth\/start)$/.test(path)) {
    if(!response.ok) throw Object.assign(Error([404,503].includes(response.status) ? 'Private setup unavailable on this server. No connection was confirmed.' : 'Setup request not confirmed. Refresh status before any retry.'),{status:response.status});
   }
   const data = response.status === 204 ? {} : await response.json();
   if (generation !== epoch) throw new DOMException('Stale request','AbortError');
   if (!response.ok) throw Object.assign(Error((response.status === 429 ? 'Configured local capacity reached. ' : response.status === 409 ? 'Local event conflict. Refresh before retrying. ' : '') + (typeof data.error === 'string' ? data.error : 'Request failed (' + response.status + ').')),{status:response.status});
   return data;
  } finally {pending.delete(controller);}
 }
 function report(error) {if(error.name !== 'AbortError') $('error').textContent = error.message || 'Request unavailable. Reload to try again.';}
 $('logout').addEventListener('click', async () => {
  closeSession(); $('identity').textContent = 'Signing out…';
  $('logout').disabled = true;
  try {await api('logout','POST',{}); location.replace('/assimilis-login');}
  catch(error) {report(error); $('identity').textContent = 'Sign out not confirmed. Retry or reload to verify your session.'; $('logout').disabled = false;}
 });
 async function initialize() {
  try {
   const data = await api('me'); user = data.user;
   if (!user || !['developer','admin','client','staff'].includes(user.role) || typeof user.username !== 'string' || user.enabled !== true) throw Error('Active workspace identity could not be verified.');
   $('identity').textContent = user.username + ' · ' + user.role + ' · Scope: ' + (user.tenant_id || 'Personal workspace (server-scoped)');
   const status = await api('wahgwan/status');
   if (!status.status) throw Error('Readiness response could not be verified.');
   if(canEdit()) {
    const [accountData,botData] = await Promise.all([api('wahgwan/accounts'),api('wahgwan/bots')]);
    if(!Array.isArray(accountData.accounts)||!Array.isArray(botData.bots)) throw Error('Workspace response could not be verified.');
    accounts=accountData.accounts; bots=botData.bots; buildEditor(); renderAccounts(); renderBots(); updateQueue();
   } else {
    let desk;
    try {desk=(await api('wahgwan/desk')).desk;}catch(error){if(![404,503].includes(error.status))throw error;}
    if(!desk){
     $('staff-notice').hidden=false;$('staff-notice').textContent='Readiness only: team desk is not enabled on this server. No bot access is confirmed.';$('account-select').disabled=true;
    }else{
    if(!desk||!Array.isArray(desk.bots)||!Array.isArray(desk.accounts)||!Array.isArray(desk.messages))throw Error('Staff desk could not be verified.');
    teamData=desk;accounts=desk.accounts;bots=desk.bots;buildEditor();
    $('account-setup').replaceChildren();$('bot-setup').replaceChildren();
    $('staff-notice').hidden=false;$('staff-notice').textContent='Assigned bots only. Read and handoff controls; no connector setup, bot changes or customer sends. Refresh team access to check revocation.';
    renderAccounts();renderBots();updateQueue();
    }
   }
   buildTeam();renderTeam();
   $('readiness').textContent = 'Not connected · ' + status.status.transports_active + ' active transports. Customer runtime: ' + (status.status.customer_runtime_available ? 'reported available; local queue only here.' : 'unavailable.');
   const limits=status.status.capacity || {};
   const names={max_accounts:'Account slots',max_bots:'Bot slots',max_pending:'Local pending records',max_payload_bytes:'Bytes per local envelope'};
   const summary=Object.entries(names).map(([key,label])=>label+': '+(Number.isInteger(limits[key])?limits[key]:'unknown')).join(' · ');
   const capacity=el('p','Configured local limits, not connected phones or delivery throughput. '+summary+'.','muted'); $('readiness').after(capacity);
   $('workspace').hidden = false; document.body.dataset.ready = 'true';
  } catch(error) {report(error);}
 }
 // Team state is an explicitly refreshed canonical snapshot, not a live subscription.
 let teamData=null,teamBusy=false,teamRevision=0,teamMembers=[];
 function buildTeam() {
  const panel=el('section');panel.id='team-panel';panel.append(el('h2','Team & human handoff'));
  const status=el('p','Refresh team access to load canonical grants and handoffs.','muted');status.id='team-status';status.setAttribute('role','status');panel.append(status);
  const refresh=el('button','Refresh team access');refresh.id='refresh-team';refresh.type='button';refresh.onclick=()=>runTeam();panel.append(refresh);
  const controls=el('div');controls.id='team-controls';panel.append(controls);$('bot-setup').after(panel);
 }
 function renderTeam() {
  if(!$('team-controls'))return;
  const controls=$('team-controls');controls.replaceChildren();
  if(!botId){controls.append(el('p','Select a bot to manage its team and handoffs.'));return;}
  if(user?.role==='client') {
   const input=field(controls,'Staff member · this business only','staff-user-id','select');input.required=false;
   option(input,'','Choose enrolled staff');
   for(const member of teamMembers)option(input,member.id,member.display_name+(member.enabled?'':' · Disabled (remove only)'));
   controls.append(el('p','Staff must first enroll through the private account invitation flow. This does not create users or change roles.','muted'));
   for(const [id,label,enabled]of [['grant-staff','Grant bot access',true],['revoke-staff','Remove bot access',false]]){
    const button=el('button',label);button.id=id;button.type='button';button.disabled=teamBusy;
    button.onclick=()=>{const user_id=input.value.trim();if(user_id)runTeam('staff-grants',{bot_id:botId,user_id,enabled});};controls.append(button);
   }
   const grants=(teamData?.grants||[]).filter(g=>g.bot_id===botId);
   controls.append(el('p',grants.length?'Granted staff IDs: '+grants.map(g=>g.user_id).join(', '):'No loaded staff grants for this bot.','muted'));
  }
  const conversation=$('conversation')?.value.trim();
  if(!conversation){controls.append(el('p','Choose or enter a conversation ID for handoff controls.'));return;}
  const handoff=teamData?.handoffs?.find(h=>h.bot_id===botId&&h.conversation_id===conversation);
  const status=el('p',handoff?handoff.status+' · '+(handoff.ai_paused?'AI paused':'Future AI admission allowed')+(handoff.assignee_id?' · Staff: '+handoff.assignee_id:''):'No handoff loaded. Refresh before changing state.','notice');status.id='handoff-status';controls.append(status);
  if(handoff)controls.append(el('p',handoff.reason+' · '+new Date(handoff.updated_at*1000).toLocaleString(),'muted'));
  if(handoff){const timer=el('p',(handoff.ai_paused?'Waiting: ':'Resolved after: ')+handoff.wait_seconds+' seconds'+(handoff.overdue?' · Overdue (8 minutes)':'')+' · Refresh snapshot; no confirmed staff delivery is recorded.','muted');timer.id='handoff-timer';controls.append(timer);}
  const reason=field(controls,'Reason for handoff change','handoff-reason');reason.maxLength=512;reason.autocomplete='off';
  if(handoff?.ai_paused&&user?.role==='client'){
   const assign=el('button','Assign / reassign selected staff');assign.type='button';assign.id='assign-handoff';assign.disabled=teamBusy;
   assign.onclick=()=>{const assignee_id=$('staff-user-id').value;if(assignee_id&&reason.value.trim())runTeam('handoffs',{bot_id:botId,conversation_id:conversation,action:'assign',assignee_id,version:handoff.version,reason:reason.value.trim()});};controls.append(assign);
  }
  const actions=handoff?.ai_paused?[["claim","Claim for myself"],["resolve","Resolve · future work only"]]:[['open','Needs human · pause AI']];
  for(const [action,label]of actions){
   if(action==='claim'&&(user?.role!=='staff'||handoff?.assignee_id))continue;
   if(action==='resolve'&&user?.role==='staff'&&handoff?.assignee_id!==user.id)continue;
   const button=el('button',label);button.id=action+'-handoff';button.type='button';button.disabled=teamBusy||!teamData;
   button.onclick=()=>{if(reason.value.trim())runTeam('handoffs',{bot_id:botId,conversation_id:conversation,action,version:handoff?.version||0,reason:reason.value.trim()});};controls.append(button);
  }
  controls.append(el('p','Handoff cancels unstarted lane work; started sends remain uncertain. Resolve never replays held work. No human reply is sent by these controls.','muted'));
  const audit=el('details');audit.id='team-audit';audit.append(el('summary','Recent scoped handoff audit'));
  for(const entry of (teamData?.audit||[]).filter(a=>a.bot_id===botId&&a.conversation_id===conversation))audit.append(el('p',entry.event+' · '+new Date(entry.at*1000).toLocaleString()+' · Actor: '+entry.actor_id,'muted'));
  controls.append(audit);
 }
 async function runTeam(action,body) {
  if(teamBusy)return;
  const generation=epoch,revision=++teamRevision;teamBusy=true;
  const current=()=>generation===epoch&&revision===teamRevision&&!!user;
  $('team-status').dataset.loaded='false';$('team-status').textContent='Checking canonical team access…';renderTeam();$('refresh-team').disabled=true;
  try {
   if(action){await api('wahgwan/'+action,'POST',body);if(!current())return;}
   const [deskData,memberData]=await Promise.all([api('wahgwan/desk'),user.role==='client'?api('wahgwan/team-members'):Promise.resolve({members:[]})]);if(!current())return;
   const {desk}=deskData;
   if(!desk||!['bots','accounts','messages','grants','handoffs'].every(k=>Array.isArray(desk[k])))throw Error('Team state could not be verified. Refresh before retrying.');
   if(!Array.isArray(memberData.members)||!memberData.members.every(m=>typeof m.id==='string'&&typeof m.display_name==='string'&&typeof m.enabled==='boolean'))throw Error('Staff membership could not be verified.');
   teamMembers=memberData.members;
   teamData=desk;
   if(user.role==='staff'){
    saveDraft();accounts=desk.accounts;bots=desk.bots;
    if(!accounts.some(a=>a.id===selected))selected='';
    if(!bots.some(b=>b.id===botId)){botId='';drafts.clear();conversationDrafts.clear();}
    messages=desk.messages.filter(m=>m.account_id===selected);renderAccounts();renderBots();restoreDraft();renderMessages();
   }
   $('team-status').textContent='Canonical team snapshot verified · Not a live subscription or delivery confirmation.';
   $('team-status').dataset.loaded='true';
  }catch(error){if(current()&&error.name!=='AbortError'){
   teamData=null;
   if(user.role==='staff'){accounts=[];bots=[];messages=[];selected='';botId='';drafts.clear();conversationDrafts.clear();renderAccounts();renderBots();restoreDraft();renderMessages();}
   $('team-status').textContent='Team change/read not confirmed. Refresh access before retrying. '+error.message;
  }}finally{if(current()){teamBusy=false;$('refresh-team').disabled=false;renderTeam();}}
 }
 // Setup uses only safe metadata; no secret values are read back or persisted in the browser.
 let setupBusy=false, oauthDeparture=false, setupRevision=0;
 const setupPath=(id,action)=>'wahgwan/accounts/'+encodeURIComponent(id)+'/'+action;
 function clearSecrets() {for(const input of document.querySelectorAll('#connection-setup input')) input.value='';}
 function setupStatus(text,loaded=true) {if(!$('connection-status')) return; $('connection-status').textContent=text; $('connection-status').dataset.loaded=String(loaded);}
 function connection(data) {
  const value=data?.connection, account=accounts.find(a=>a.id===selected);
  if(!value || typeof value.configured!=='boolean' || value.channel!==account?.channel || !['configured','disconnected'].includes(value.status)) throw Error('Connection metadata could not be verified. Refresh status before retrying.');
  return value;
 }
 function showConnection(value) {for(const button of $('connection-setup').querySelectorAll('button'))button.disabled=setupBusy;setupStatus(value.configured?'Saved configuration · Account identity not verified in this view · No active messaging or listener.':'No saved configuration · Not connected.');$('connection-status').dataset.configured=String(value.configured); $('verify-connection') && ($('verify-connection').disabled=setupBusy||!value.configured);}
 async function loadConnection() {
  if(!$('connection-status')||setupBusy) return;
  const id=selected,generation=epoch,revision=++setupRevision;
  const current=()=>generation===epoch&&id===selected&&revision===setupRevision;
  setupStatus('Checking private setup…',false);
  try {const data=await api(setupPath(id,'connection'));if(current())showConnection(connection(data));}
  catch(error){if(current()&&error.name!=='AbortError') {setupStatus(error.message);for(const button of $('connection-setup').querySelectorAll('button')) if(button.id!=='refresh-connection')button.disabled=true;}}
 }
 function renderSetup() {
  const wasOpen=$('private-setup')?.open===true&&$('private-setup').dataset.accountId===selected;
  $('connection-setup').replaceChildren();setupBusy=false;setupRevision++;
  const account=accounts.find(a=>a.id===selected);
  if(!canEdit()||!account) return;
  const box=el('details');box.id='private-setup';box.dataset.accountId=selected;box.open=wasOpen;box.append(el('summary','Private setup · '+(account.label||account.channel)));$('connection-setup').append(box);
  const status=el('p','', 'notice');status.id='connection-status';status.setAttribute('role','status');box.append(status);
  if(!((account.channel==='whatsapp'&&account.connection_mode==='cloud')||(account.channel==='gmail'&&account.connection_mode==='oauth'))) {setupStatus('Setup unavailable for this channel/mode. QR pairing and other transports are not provisioned.');return;}
  box.append(el('p','Saved is not verified, listening or connected. Setup never starts messaging.','muted'));
  const refresh=el('button','Refresh safe status');refresh.type='button';refresh.id='refresh-connection';refresh.onclick=()=>{if(!setupBusy)loadConnection();};box.append(refresh);
  const run=async(action,body,complete)=>{
   if(setupBusy) return;const id=selected,generation=epoch,revision=++setupRevision;setupBusy=true;
   // A mutation supersedes every earlier read, including same-account refreshes.
   // Its readback and finalizer own the controls until completion or context exit.
   const current=()=>generation===epoch&&id===selected&&revision===setupRevision;
   for(const button of box.querySelectorAll('button'))button.disabled=true;
   try {const data=await api(setupPath(id,action),'POST',body);if(!current())return;
    if(action==='credentials'||action==='disconnect') {connection(data);const read=await api(setupPath(id,'connection'));if(!current())return;const value=connection(read);if(value.configured!==(action==='credentials'))throw Error('Setup change not verified. Refresh before retrying.');showConnection(value);}
    if(complete)complete(data);
   }catch(error){if(current()&&error.name!=='AbortError')setupStatus(error.message+' No automatic retry was made.');}
   finally {if(current()){clearSecrets();setupBusy=false;for(const button of box.querySelectorAll('button'))button.disabled=false;if($('verify-connection'))$('verify-connection').disabled=$('connection-status').dataset.configured!=='true';}}
  };
  if(account.channel==='whatsapp') {
   const form=el('form');form.autocomplete='off';form.id='cloud-credentials';box.append(form);
   for(const [id,label,key,limit,optional]of [['access-token','Access token','access_token',16384],['phone-number-id','Phone number ID','phone_number_id',32],['graph-version','Explicit Graph version (for example v23.0)','graph_version',16],['app-secret','Optional webhook app secret','app_secret',1024,true],['verify-token','Optional webhook verify token','verify_token',256,true]]){
    const input=field(form,label,id);input.name=key;input.maxLength=limit;input.required=!optional;input.autocomplete='off';input.spellcheck=false;
    if(['access_token','app_secret','verify_token'].includes(key))input.type='password';
    if(key==='phone_number_id'){input.pattern='[0-9]{1,32}';input.inputMode='numeric';}
    if(key==='graph_version')input.pattern='v[1-9][0-9]{0,2}\\.[0-9]{1,2}';
   }
   const save=el('button','Save private configuration');save.id='save-credentials';save.type='submit';form.append(save);
   form.onsubmit=event=>{event.preventDefault();if(!form.reportValidity())return;const credential={};for(const input of form.querySelectorAll('input'))if(input.value)credential[input.name]=input.value;clearSecrets();run('credentials',{credential});};
   const verify=el('button','Verify account identity');verify.type='button';verify.id='verify-connection';verify.disabled=true;verify.onclick=()=>run('verify',{},data=>{if(data.verification?.status!=='verified')throw Error('Account identity verification not confirmed.');setupStatus('Account identity verified for this request · No active messaging; not listening or connected.');});box.append(verify);
  } else {
   box.append(el('p','Gmail authorization leaves this page for Google after your explicit click. No mailbox passwords are collected.','muted'));
   const oauth=el('button','Authorize Gmail with Google');oauth.type='button';oauth.id='start-oauth';box.append(oauth);
   oauth.onclick=()=>run('oauth/start',{},data=>{
    const raw=data.oauth?.authorization_url,url=new URL(raw);
    if(typeof raw!=='string'||url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.username||url.password||url.hash||url.port||!Number.isFinite(data.oauth.expires_at)||data.oauth.expires_at*1000<=Date.now())throw Error('Unsafe or expired authorization target refused. Restart setup.');
    const redirect=new URL(url.searchParams.get('redirect_uri'));
    if(redirect.origin!==location.origin||redirect.pathname!=='/wahgwan-oauth-callback'||redirect.search||redirect.hash)throw Error('Callback is not deployed for this origin. Restart setup after operator configuration.');
    if(typeof user.id!=='string'||!user.id)throw Error('Canonical principal missing. Restart setup.');
    sessionStorage.setItem('wahgwan.oauth.context',JSON.stringify({principal_id:user.id,account_id:selected}));
    oauthDeparture=true;
    location.assign(url.href);
   });
  }
  const disconnect=el('button','Remove local credentials');disconnect.type='button';disconnect.id='disconnect-connection';disconnect.onclick=()=>run('disconnect',{},()=>{sessionStorage.removeItem('wahgwan.oauth.context');setupStatus('Local credentials removed · Not connected. This is not provider revocation; revoke access separately with the provider if needed.');});box.append(disconnect);
 }
 initialize();
})();
