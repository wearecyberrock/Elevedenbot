'use strict';
(() => {
 const $ = id => document.getElementById(id);
 const base = '/assimilis-api/v1/';
 let epoch = 0, user = null, accounts = [], bots = [], messages = [], selected = '', botId = '', busy = false;
 const drafts = new Map(), conversationDrafts = new Map();
 const canEdit = () => user && ['developer','admin','client'].includes(user.role);
 const el = (tag, text, className) => {const node = document.createElement(tag); if(text !== undefined) node.textContent = text; if(className) node.className = className; return node;};
 function option(select, value, label) {const node = el('option',label); node.value = value; select.append(node);}
 // autocomplete off everywhere: the API-key box made browsers pour the saved login (SHAKIRCREATOR) into nearby fields.
 function field(form, label, id, type = 'input') {const caption = el('label',label); caption.htmlFor = id; const input = el(type); input.id = id; input.required = true; if(type === 'input') input.maxLength = 160; if(type !== 'select') input.autocomplete = 'off'; input.setAttribute('data-lpignore','true'); form.append(caption,input); return input;}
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
  for(const account of visible) {option(select,account.id,account.label || account.id); card($('account-list'),account.label || account.id,channelName(account.channel) + (account.connection_mode==='qr'?' · Linked phone':'') + ' · ' + (account.connection_status==='connected'?'Connected'+(account.linked_number?' as '+account.linked_number:''):'Not connected'),account.id===selected,()=>changeAccount(account.id));}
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
  renderStudio();
 }
 // Staff selection must name a loaded message or canonical handoff for the selected bot/account.
 let deskConversation='';
 function currentConversation() {
  if($('conversation'))return $('conversation').value.trim();
  return messages.some(m=>m.account_id===selected&&m.bot_id===botId&&m.conversation_id===deskConversation)||teamData?.handoffs?.some(h=>h.account_id===selected&&h.bot_id===botId&&h.conversation_id===deskConversation)?deskConversation:'';
 }
 function renderMessages() {
  if(isLive()){renderLive();renderTeam();return;}
  $('messages').replaceChildren(); $('conversation-list').replaceChildren();
  const conversations=[...new Set(messages.filter(m=>!botId || m.bot_id===botId).map(m=>m.conversation_id).filter(Boolean))];
  const query=($('conversation-search')?.value||'').trim().toLocaleLowerCase();
  const matches=conversations.filter(id=>id.toLocaleLowerCase().includes(query));
  for(const id of matches) card($('conversation-list'),id,'Local records only',id===currentConversation(),()=>{if($('conversation')) changeConversation(id); else {deskConversation=id; renderMessages();}});
  if(conversations.length&&!matches.length) $('conversation-list').append(el('p','No matching local conversation IDs. Search only covers loaded records for this account and selected bot.'));
  if(!conversations.length) $('conversation-list').append(el('p','No local conversations yet. A local conversation ID does not create a customer connection.'));
  const visible=messages.filter(m=>(!botId || m.bot_id===botId) && (!currentConversation() || m.conversation_id===currentConversation()));
  for(const message of visible) {const row=el('article',undefined,message.origin==='inbound'?'message in':'message'); row.append(el('p',message.text || ''),el('small',message.status==='queued_local' ? 'Local queue · Not delivered · No inference' : 'Local record · Status: ' + (message.status || 'unknown') + ' · Delivery not verified')); renderAttachments(row,message); $('messages').append(row);}
  if(!visible.length) {const empty=el('div',undefined,'empty'); empty.append(el('span','↗','empty-mark'),el('h2',selected ? 'Your local conversation starts here' : 'All your channels. One workspace.'),el('p','No live customer transport or inference is connected. Local records will appear here.')); $('messages').append(empty);}
  $('thread-title').textContent=accounts.find(a=>a.id===selected)?.label || 'A quieter place for every conversation';
  document.querySelector('.thread-heading .avatar').textContent=initials(bots.find(b=>b.id===botId)?.label||accounts.find(a=>a.id===selected)?.label||'Wha Gwan');
  $('thread-context').textContent=selected ? (accounts.find(a=>a.id===selected)?.channel || 'Channel') + ' · Not connected · Local records only' : 'Select an account and bot to inspect local records.';
  const channel=accounts.find(a=>a.id===selected)?.channel;$('thread-badge').textContent=channel?channelName(channel)+' · Not connected':'Not connected';
  $('inbox-channel').textContent=channel?channelName(channel):'All channels';
  renderTeam();
 }
 async function loadMessages() {if(!selected) {messages=[]; renderMessages(); return;} const account=selected, generation=epoch; const data=user?.role==='staff' ? (await api('wahgwan/desk')).desk : await api('wahgwan/messages?account_id='+encodeURIComponent(account)); if(generation!==epoch || account!==selected) return; if(!Array.isArray(data.messages)) throw Error('Local messages could not be verified.'); messages=data.messages.filter(m=>m.account_id===account); renderMessages();}
 async function changeAccount(id) {
  saveDraft(); invalidate(); selected=accounts.some(a=>a.id===id)?id:''; botId=''; busy=false; messages=[]; $('error').textContent='';
  resetLive();
  if($('conversation-search'))$('conversation-search').value='';
  renderAccounts(); renderBots(); restoreDraft(); renderMessages();
  renderSetup();loadBotConfig();
  try {await Promise.all([isLive()?loadLive():loadMessages(),loadConnection(),loadLink()]);} catch(error) {report(error);}
 }
 function changeBot(id) {saveDraft(); invalidate(); busy=false; botId=bots.some(b=>b.id===id&&b.account_id===selected)?id:''; renderBots(); restoreDraft(); renderMessages(); renderSetup();loadConnection();loadMessages().catch(report);loadBotConfig();}
 const attachmentText={pending:'downloading',failed:'could not be downloaded',unsupported:'unsupported type, not read'};
 function renderAttachments(row,message) {
  if(message.unsupported_type)row.append(el('small',' · Unsupported '+message.unsupported_type+' message, content not read','attachment'));
  (message.attachments||[]).forEach((attachment,index)=>{
   const label=(attachment.kind||'Attachment')+' · ';
   if(attachment.status==='stored'){const link=el('a',label+'download');link.className='attachment';link.href=base+'wahgwan/messages/'+encodeURIComponent(message.id)+'/attachments/'+index;link.setAttribute('download','');row.append(link);}
   else if(attachment.status in attachmentText)row.append(el('small',label+attachmentText[attachment.status],'attachment'));
  });
 }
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
  function modes() {mode.replaceChildren(); const choices=channel.value==='gmail'?[['oauth','OAuth required']]:channel.value==='whatsapp'?[['qr','Linked phone (scan a QR code)'],['cloud','WhatsApp Cloud API']]:[['native','Native (not connected)'],['api','API (not connected)']]; for(const [value,title] of choices) option(mode,value,title); help.textContent=channel.value==='gmail'?'OAuth required. Metadata only; Gmail is not connected.':channel.value==='whatsapp'?'Linked phone: after saving, open Phones & mailboxes and scan the QR code with WhatsApp on that phone.':'Not connected. Provider setup is not available here.';}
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
 function invalidate() {epoch++; teamRevision++; teamBusy=false; clearSecrets(); for (const controller of pending) controller.abort(); pending.clear();}
 function closeSession(preserveOAuth=false) {
  invalidate(); if(!preserveOAuth)sessionStorage.removeItem('wahgwan.oauth.context'); user=null; accounts=[];bots=[];messages=[];selected='';botId='';busy=false;drafts.clear();conversationDrafts.clear();
  teamData=null; teamMembers=[]; $('team-panel')?.remove(); resetLive();
  $('workspace').hidden=true; delete document.body.dataset.ready;
  for(const id of ['account-list','bot-list','conversation-list','messages','account-setup','bot-setup','composer-slot','connection-setup','studio','handoff-list','channel-cards','wizard','system','settings-slot','customers-slot','handoff-bar','bot-config-slot']) $(id)?.replaceChildren();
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
 // Staged routes answer 404 until deployment switches them on: hide that part, never raise an error.
 const off=new Set();
 const offText='Not switched on for this server yet.';
 function staged(error,feature){if(error?.status!==404)return false;off.add(feature);applyNav();applyFeatures();return true;}
 function applyFeatures(){
  if(off.has('customers')&&$('customers-panel'))$('customers-panel').hidden=true;
  if(off.has('team')&&$('team-panel'))$('team-panel').hidden=true;
  if(off.has('policy')&&$('workspace-controls')){$('workspace-controls').replaceChildren(el('h2','Workspace sending controls'),el('p','Sending controls: '+offText,'muted'));}
  if(off.has('botConfig'))renderBotConfig();
 }
 // Menu per role; the server still enforces every route.
 const roleViews={staff:['inbox','handoffs'],client:['agent','inbox','handoffs','customers','bots','phones','channels','settings']};
 roleViews.admin=roleViews.developer=[...roleViews.client,'system'];
 const featureViews={customers:'customers',team:'handoffs',agent:'agent'};
 function allowedViews(){return (roleViews[user?.role]||['inbox']).filter(view=>!Object.entries(featureViews).some(([feature,name])=>name===view&&off.has(feature)));}
 function applyNav(){const allowed=allowedViews();for(const button of document.querySelectorAll('#nav [data-view]'))button.hidden=!allowed.includes(button.dataset.view);if(!allowed.includes(document.body.dataset.view))show('inbox');}
 function show(view){
  if(!allowedViews().includes(view))view='inbox';
  document.body.dataset.view=view;
  for(const button of document.querySelectorAll('#nav [data-view]'))button.setAttribute('aria-current',button.dataset.view===view?'page':'false');
  if(view==='channels'){channelsGeneration=-1;renderChannels();}
  if(view==='settings')renderWizard();
  if(view==='handoffs')renderHandoffList();
  if(view==='bots')renderStudio();
  if(view==='system')loadSystem();
  if(view==='phones')loadLink();
  if(view==='agent')loadAgent(true);
 }
 $('nav').addEventListener('click',event=>{const button=event.target.closest('button[data-view]');if(button&&!button.hidden)show(button.dataset.view);});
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
    let desk=null;
    try{desk=(await api('wahgwan/desk')).desk;}catch(error){if(error.status!==404)throw error;off.add('team');}
    if(desk&&(!Array.isArray(desk.bots)||!Array.isArray(desk.accounts)||!Array.isArray(desk.messages)))throw Error('Staff desk could not be verified.');
    teamData=desk;accounts=desk?.accounts||[];bots=desk?.bots||[];buildEditor();
    $('account-setup').replaceChildren();$('bot-setup').replaceChildren();$('composer-slot').replaceChildren();
    $('staff-notice').hidden=false;$('staff-notice').textContent=desk?'Assigned bots only. Read, handoff and assigned human-reply controls; no connector setup or bot changes. Refresh team access to check revocation.':'Your team desk: '+offText+' No bot access is confirmed.';
    renderAccounts();renderBots();updateQueue();
   }
   buildTeam();renderTeam();if(canEdit()){buildCustomers();loadCustomers();}
   $('readiness').textContent = status.status.transports_active ? status.status.transports_active + ' linked phone(s) connected. AI replies run on each client’s own key.' : 'No phone connected yet. Link a phone below to start receiving messages.';
   const limits=status.status.capacity || {};
   const names={max_accounts:'Account slots',max_bots:'Bot slots',max_pending:'Local pending records',max_payload_bytes:'Bytes per local envelope'};
   const summary=Object.entries(names).map(([key,label])=>label+': '+(Number.isInteger(limits[key])?limits[key]:'unknown')).join(' · ');
   const capacity=el('p','Configured local limits, not connected phones or delivery throughput. '+summary+'.','muted'); $('readiness').after(capacity);
   $('workspace').hidden = false; applyNav(); applyFeatures(); show('inbox'); document.body.dataset.ready = 'true';
  } catch(error) {report(error);}
 }
 // Team state is an explicitly refreshed canonical snapshot, not a live subscription.
 let teamData=null,teamBusy=false,teamRevision=0,teamMembers=[];
 // One request identity per composed reply: retries and double clicks stay idempotent server-side.
 const reply={lane:'',request:'',recipient:'',text:''};
 function buildTeam() {
  const panel=el('section');panel.id='team-panel';panel.append(el('h2','Team & human handoff'));
  const status=el('p','Refresh team access to load canonical grants and handoffs.','muted');status.id='team-status';status.setAttribute('role','status');panel.append(status);
  const refresh=el('button','Refresh team access');refresh.id='refresh-team';refresh.type='button';refresh.onclick=()=>runTeam();panel.append(refresh);
  const controls=el('div');controls.id='team-controls';panel.append(controls);$('handoff-bar').append(panel);
  const config=el('section');config.id='bot-config';$('bot-config-slot').append(config);
 }
 // Owner-only customer directory; facts are verified or owner-checked, never inferred.
 let customerData=null,customerKey='',customerBusy=false;
 const customerId=c=>c.account_id+'\n'+c.conversation_id;
 function buildCustomers() {
  const panel=el('section');panel.id='customers-panel';panel.append(el('h2','Customers'));
  const search=field(panel,'Search customers by number, name or message','customer-search');search.type='search';search.required=false;search.autocomplete='off';
  let timer=0;search.oninput=()=>{clearTimeout(timer);timer=setTimeout(loadCustomers,250);};
  const list=el('div',undefined,'list');list.id='customer-list';const detail=el('div');detail.id='customer-detail';
  const exports=el('p','Exports: ','muted');
  for(const [id,label,path]of [['export-json','Full export (JSON)','wahgwan/export'],['export-csv','Customer ledger (CSV)','wahgwan/customers.csv']]){const link=el('a',label);link.id=id;link.href=base+path;link.setAttribute('download','');exports.append(link,' ');}
  const controls=el('div');controls.id='workspace-controls';
  panel.append(list,detail,exports);$('customers-slot').append(panel);$('settings-slot').append(controls);
  loadPolicy();
 }
 let policyBusy=false;
 async function loadPolicy() {
  const generation=epoch;
  try{const {policy}=await api('wahgwan/policy');if(generation!==epoch)return;renderPolicy(policy);}catch(error){if(!staged(error,'policy'))report(error);}
 }
 function renderPolicy(policy) {
  const box=$('workspace-controls');if(!box)return;box.replaceChildren();box.append(el('h2','Workspace sending controls'));
  if(policy.global_kill)box.append(el('p','All sending is stopped platform-wide by the operator.','notice'));
  const pauseLabel=el('label');const pause=el('input');pause.type='checkbox';pause.id='workspace-paused';pause.checked=policy.paused;pauseLabel.append(pause,' Pause all sending for this workspace');box.append(pauseLabel);
  const keep=field(box,'Keep conversations for','retention-days','select');keep.required=false;
  for(const [value,label]of [['','Until deleted'],['30','30 days'],['90','90 days'],['365','1 year'],['1095','3 years']])option(keep,value,label);
  keep.value=policy.retention_days?String(policy.retention_days):'';
  const save=el('button','Save sending controls');save.id='save-policy';save.type='button';save.disabled=policyBusy;
  save.onclick=()=>policyAction('policy',{paused:pause.checked,retention_days:keep.value?Number(keep.value):null});
  const purge=el('button','Remove expired conversations now');purge.id='purge-retention';purge.type='button';purge.disabled=policyBusy||!policy.retention_days;
  purge.onclick=()=>policyAction('policy/purge',{});
  box.append(save,purge,el('p','WhatsApp only allows free-form replies within 24 hours of the customer\u2019s last message. Conversations with an uncertain send are kept until you confirm it.','muted'));
 }
 async function policyAction(path,body) {
  if(policyBusy)return;const generation=epoch;policyBusy=true;
  try{await api('wahgwan/'+path,'POST',body);}catch(error){report(error);}
  finally{if(generation===epoch){policyBusy=false;await loadPolicy();if(path==='policy/purge')await loadCustomers();}}
 }
 async function loadCustomers() {
  const generation=epoch,query=$('customer-search')?.value.trim()||'';
  try{
   const data=await api('wahgwan/customers?limit=50&query='+encodeURIComponent(query));
   if(generation!==epoch||(($('customer-search')?.value.trim()||'')!==query))return;
   if(!Array.isArray(data.customers))throw Error('Customer list could not be verified.');
   customerData=data;renderCustomers();
  }catch(error){if(!staged(error,'customers'))report(error);}
 }
 function renderCustomers() {
  const list=$('customer-list'),detail=$('customer-detail');if(!list)return;list.replaceChildren();detail.replaceChildren();
  const rows=customerData?.customers||[];
  if(!rows.length){list.append(el('p','No customers yet. Customers appear after verified inbound messages.','muted'));return;}
  for(const c of rows)card(list,c.name||c.address,[c.name?c.address:null,c.stage,c.message_count+' messages'].filter(Boolean).join(' · '),customerId(c)===customerKey,()=>{customerKey=customerId(c);renderCustomers();});
  if(customerData.total>rows.length)list.append(el('p','Showing '+rows.length+' of '+customerData.total+'. Search to narrow down.','muted'));
  const c=rows.find(r=>customerId(r)===customerKey);if(!c)return;
  detail.append(el('h2',c.address));
  detail.append(el('p','First seen '+new Date(c.first_seen*1000).toLocaleString()+' · '+(c.corrected_by?'Details checked by '+c.corrected_by:'No checked details yet'),'muted'));
  const name=field(detail,'Name (checked by you)','customer-name');name.required=false;name.maxLength=120;name.value=c.name||'';
  const stage=field(detail,'Stage','customer-stage','select');stage.required=false;
  for(const [value,label]of [['','Not set'],['new','New'],['interested','Interested'],['won','Won'],['lost','Lost'],['support','Support']])option(stage,value,label);stage.value=c.stage||'';
  const notes=field(detail,'Notes','customer-notes','textarea');notes.required=false;notes.maxLength=2000;notes.value=c.notes||'';
  const save=el('button','Save customer details');save.id='save-customer';save.type='button';save.disabled=customerBusy;
  save.onclick=()=>customerAction('customers/correct',{account_id:c.account_id,conversation_id:c.conversation_id,notes:notes.value,name:name.value.trim()||null,stage:stage.value||null});
  detail.append(save);
  const confirm=field(detail,'To delete, type '+c.address,'delete-confirm');confirm.required=false;confirm.autocomplete='off';
  const remove=el('button','Delete this customer\u2019s local records');remove.id='delete-customer';remove.type='button';remove.disabled=customerBusy;
  remove.onclick=()=>{if(confirm.value.trim()===c.address)customerAction('customers/delete',{account_id:c.account_id,conversation_id:c.conversation_id,confirm:confirm.value.trim()});};
  detail.append(remove,el('p','Deletes records in this workspace only. Copies on the customer\u2019s phone, at WhatsApp/Meta and in earlier backups are not affected. Uncertain sends must be confirmed first.','muted'));
 }
 async function customerAction(path,body) {
  if(customerBusy)return;const generation=epoch;customerBusy=true;renderCustomers();
  try{await api('wahgwan/'+path,'POST',body);if(generation!==epoch)return;if(path.endsWith('delete'))customerKey='';}
  catch(error){report(error);}
  finally{if(generation===epoch){customerBusy=false;await loadCustomers();}}
 }
 // Owner-only bot policy. Edits are revision-checked; drafts never go live until approved.
 let botConfig=null,configBusy=false,configNotice='';
 const reasonText={bot_disabled:'Bot is switched off',provider_not_selected:'No AI provider selected',provider_credential_missing:'Your key for this provider is not saved',account_not_connected:'Account is not connected',contained_runtime_unavailable:'Customer AI runtime is not available yet'};
 async function loadBotConfig(notice='') {
  botConfig=null;configNotice=notice;renderBotConfig();
  if(!canEdit()||!botId||off.has('botConfig'))return;
  const generation=epoch,target=botId;
  try{
   const path='wahgwan/bots/'+encodeURIComponent(target)+'/';
   const [{bot},{capability},{versions},{deliveries},keys]=await Promise.all([api(path+'config'),api(path+'capability'),api(path+'versions'),api('wahgwan/deliveries'),api('credentials').catch(()=>({credentials:null}))]);
   if(generation!==epoch||target!==botId)return;
   if(bot?.id!==target||!Array.isArray(capability?.reasons)||!Array.isArray(versions)||!Array.isArray(deliveries))throw Error('Bot settings could not be verified. Reselect the bot.');
   botConfig={bot,capability,versions,keys:Array.isArray(keys.credentials)?keys.credentials.map(k=>k.provider):null,deliveries:deliveries.filter(d=>d.bot_id===target).slice(-20).reverse()};renderBotConfig();
  }catch(error){if(!staged(error,'botConfig'))report(error);}
 }
 async function saveBotConfig(action,body) {
  if(configBusy||!botConfig)return;
  const generation=epoch,target=botId;configBusy=true;renderBotConfig();let notice='';
  try{
   const result=await api(action.startsWith('deliveries/')?'wahgwan/'+action:'wahgwan/bots/'+encodeURIComponent(target)+'/'+action,'POST',body);
   if(generation!==epoch)return;
   if(action==='clone'){const data=await api('wahgwan/bots');if(generation!==epoch)return;if(Array.isArray(data.bots))bots=data.bots;renderBots();notice='Duplicated as '+result.bot.label+' · switched off until you enable it.';}
  }catch(error){report(error);}
  finally{if(generation===epoch){configBusy=false;await loadBotConfig(notice);}}
 }
 function renderBotConfig() {
  const panel=$('bot-config');if(!panel)return;panel.replaceChildren();
  if(!canEdit()||!botId)return;
  panel.append(el('h2','Bot settings & playbook'));
  if(off.has('botConfig')){panel.append(el('p','Bot settings and playbook versions: '+offText,'muted'));return;}
  const status=el('p',botConfig?configNotice:'Loading bot settings…','muted');status.id='config-status';status.setAttribute('role','status');panel.append(status);
  if(!botConfig)return;
  const {bot,capability,versions}=botConfig,revision=bot.revision,disabled=configBusy;
  // Grouped, collapsible sections; which ones you closed is remembered in this browser only.
  const closed=(()=>{try{return JSON.parse(localStorage.getItem('wahgwan.closedSections')||'[]');}catch{return [];}})();
  const section=title=>{const box=el('details',undefined,'settings-section');box.open=!closed.includes(title);box.append(el('summary',title));
   box.ontoggle=()=>{const now=new Set(closed);box.open?now.delete(title):now.add(title);try{localStorage.setItem('wahgwan.closedSections',JSON.stringify([...now]));}catch{}};
   panel.append(box);return box;};
  let target=panel;
  target=section('Status & playbook');
  const ready=el('p',capability.ready?'Ready':'Not ready: '+capability.reasons.map(r=>reasonText[r]||r).join(' · '),'notice');ready.id='bot-readiness';target.append(ready);
  target.append(el('p','Live playbook: version '+bot.approved_version+(bot.playbook_version!==bot.approved_version?' · Draft version '+bot.playbook_version+' waiting for approval':''),'muted'));
  const text=field(target,'Playbook draft (saved as a new version, not live until approved)','playbook-draft','textarea');text.maxLength=65536;text.required=false;text.value=bot.playbook;
  const save=el('button','Save as new draft');save.id='save-playbook';save.type='button';save.disabled=disabled;
  save.onclick=()=>saveBotConfig('playbook',{revision,playbook:text.value});target.append(save);
  if(bot.playbook_version!==bot.approved_version){const approve=el('button','Approve draft v'+bot.playbook_version);approve.id='approve-playbook';approve.type='button';approve.disabled=disabled;approve.onclick=()=>saveBotConfig('approve',{revision,version:bot.playbook_version});target.append(approve);}
  const older=versions.filter(v=>v.version!==bot.approved_version);
  if(older.length){
   const pick=field(target,'Restore an earlier version','restore-version','select');pick.required=false;
   for(const v of older)option(pick,String(v.version),'Version '+v.version);
   const restore=el('button','Make this version live');restore.id='restore-playbook';restore.type='button';restore.disabled=disabled;
   restore.onclick=()=>saveBotConfig('approve',{revision,version:Number(pick.value)});target.append(restore);
  }
  target=section('AI provider, keys & fallbacks');
  const provider=field(target,'AI provider (uses your own saved key)','bot-provider','select');provider.required=false;
  for(const [value,label]of [['','None'],['openai','OpenAI'],['anthropic','Anthropic'],['openrouter','OpenRouter'],['gemini','Gemini']])option(provider,value,label);
  provider.value=bot.provider||'';
  const model=field(target,'Model name','bot-model');model.required=false;model.maxLength=128;model.value=bot.model||'';model.placeholder='for example gpt-4.1-mini, claude-haiku-4-5 or gemini-2.5-flash';
  if(botConfig.keys){
   const saved=botConfig.keys;
   const keyStatus=el('p',saved.length?'Saved keys: '+saved.join(', ')+'. Keys are encrypted and never shown again.':'No AI key saved yet. The bot cannot answer until you save one.','muted');keyStatus.id='key-status';target.append(keyStatus);
   const key=field(target,'Your API key for the provider above (replaces any saved one)','bot-key');key.type='password';key.required=false;key.autocomplete='new-password';key.name='provider-api-key';key.spellcheck=false;key.maxLength=8192;
   const saveKey=el('button','Save key');saveKey.id='save-key';saveKey.type='button';saveKey.disabled=disabled;
   saveKey.onclick=async()=>{const value=key.value.trim(),name=provider.value;key.value='';if(!value||!name){report(Error('Choose the provider, then paste its key.'));return;}
    configBusy=true;renderBotConfig();try{await api('credentials/'+encodeURIComponent(name),'POST',{key:value,label:'Wha Gwan'});}catch(error){report(error);}finally{configBusy=false;await loadBotConfig('Key saved for '+name+'.');}};
   target.append(saveKey);
  }
  // Fallbacks run in order through Hermes when the main provider fails, each with your own saved key.
  const fallbackFields=[0,1].map(index=>{
   const current=(bot.fallbacks||[])[index]||{};
   const fp=field(target,'Fallback '+(index+1)+' provider','bot-fallback-provider-'+index,'select');fp.required=false;
   for(const [value,label]of [['','None'],['openai','OpenAI'],['anthropic','Anthropic'],['openrouter','OpenRouter'],['gemini','Gemini']])option(fp,value,label);fp.value=current.provider||'';
   const fm=field(target,'Fallback '+(index+1)+' model','bot-fallback-model-'+index);fm.required=false;fm.maxLength=128;fm.value=current.model||'';
   return [fp,fm];
  });
  target=section('Follow-ups, hunt & replies');
  const followUp=field(target,'Follow up quiet leads after this many minutes (0 = off; hunt mode follows up sooner, twice)','bot-follow-up');followUp.type='number';followUp.min='0';followUp.max='1440';followUp.required=false;followUp.value=String(bot.follow_up_minutes||0);
  const testNumbers=field(target,'Testing: reply only to these numbers (one per line, +country code; empty = everyone)','bot-test-numbers','textarea');testNumbers.required=false;testNumbers.value=(bot.reply_only_to||[]).join('\n');
  const autoLabel=el('label');const auto=el('input');auto.type='checkbox';auto.id='bot-auto-reply';auto.checked=bot.auto_reply!==false;autoLabel.append(auto,' Send AI replies automatically (off: each reply waits for your approval)');target.append(autoLabel);
  const huntText=field(target,'Hunt mode playbook (used in chats where Hunt is on; empty = built-in closer style)','bot-hunt','textarea');huntText.required=false;huntText.maxLength=20000;huntText.value=bot.hunt_playbook||'';
  target=section('Budget, holding message & on/off');
  const daily=field(target,'Daily allowance (USD, limit only; spend tracking not connected)','bot-daily');daily.type='number';daily.min='0';daily.step='0.01';daily.value=String(bot.daily_allowance_usd);
  const task=field(target,'Per-task allowance (USD)','bot-task');task.type='number';task.min='0';task.step='0.01';task.value=String(bot.task_allowance_usd);
  const holdLabel=el('label');const hold=el('input');hold.type='checkbox';hold.id='bot-hold';hold.checked=bot.hold_enabled;holdLabel.append(hold,' Send a holding message while customers wait for staff');target.append(holdLabel);
  const holdMinutes=field(target,'Minutes between holding messages','bot-hold-minutes');holdMinutes.type='number';holdMinutes.min='1';holdMinutes.max='1440';holdMinutes.value=String(bot.hold_minutes);
  const holdText=field(target,'Holding message wording ({ref} = reference; empty = built-in message)','bot-hold-text','textarea');holdText.required=false;holdText.maxLength=1000;holdText.value=bot.hold_text||'';
  const enabledLabel=el('label');const enabled=el('input');enabled.type='checkbox';enabled.id='bot-enabled';enabled.checked=bot.enabled;enabledLabel.append(enabled,' Bot switched on (off stops unsent AI replies)');target.append(enabledLabel);
  const settings=el('button','Save settings');settings.id='save-settings';settings.type='button';settings.disabled=disabled;
  settings.onclick=()=>saveBotConfig('settings',{revision,provider:provider.value||null,model:model.value.trim(),enabled:enabled.checked,daily_allowance_usd:Number(daily.value),task_allowance_usd:Number(task.value),hold_enabled:hold.checked,hold_minutes:Number(holdMinutes.value),hold_text:holdText.value.trim()||null,auto_reply:auto.checked,hunt_playbook:huntText.value,
   fallbacks:fallbackFields.filter(([fp,fm])=>fp.value&&fm.value.trim()).map(([fp,fm])=>({provider:fp.value,model:fm.value.trim()})),
   follow_up_minutes:Math.max(0,Math.min(1440,Number(followUp.value)||0)),
   reply_only_to:testNumbers.value.split(/\s+/).map(n=>n.trim()).filter(Boolean)});
  const bar=el('div',undefined,'save-bar');bar.append(settings,el('span','Saves every section above.','muted'));panel.append(bar);
  target=section('Duplicate this bot');
  const cloneLabel=field(target,'Duplicate as (new bot name)','clone-label');cloneLabel.required=false;
  const cloneAccount=field(target,'Duplicate onto account','clone-account','select');cloneAccount.required=false;
  for(const account of accounts)option(cloneAccount,account.id,account.label||account.id);cloneAccount.value=selected;
  const clone=el('button','Duplicate live version');clone.id='clone-bot';clone.type='button';clone.disabled=disabled;
  clone.onclick=()=>{if(cloneLabel.value.trim())saveBotConfig('clone',{label:cloneLabel.value.trim(),account_id:cloneAccount.value});};target.append(clone);
  target.append(el('p','Duplicates copy the live playbook and settings only: no keys, chats, staff access or drafts.','muted'));
  target=section('Recent sends');
  renderDeliveries(target,botConfig.deliveries,disabled);
 }
 const deliveryText={pending_approval:'Waiting for approval',approved:'Approved · not sent yet',leased:'Preparing to send',sending:'Sending',provider_accepted:'Accepted by provider · not yet confirmed delivered',sent:'Sent',delivered:'Delivered',read:'Read',failed:'Failed · not delivered',cancelled:'Cancelled · not sent',delivery_unknown:'Outcome unknown · check with the customer',confirmed_delivered:'You confirmed the customer received it',confirmed_not_delivered:'You confirmed it did not arrive'};
 function renderDeliveries(panel,deliveries,disabled) {
  panel.append(el('h2','Recent sends'));
  const list=el('div');list.id='delivery-list';panel.append(list);
  if(!deliveries.length){list.append(el('p','No sends recorded for this bot.','muted'));return;}
  for(const delivery of deliveries){
   const row=el('article',undefined,'message');row.dataset.status=delivery.status;
   row.append(el('p',delivery.text||''),el('small',(delivery.origin==='human'?'Staff reply':delivery.origin==='hold'?'Holding message':'AI reply')+' · '+(deliveryText[delivery.status]||'Unknown status')));
   if(delivery.status==='delivery_unknown')for(const [delivered,label]of [[true,'Customer got it'],[false,'Customer did not get it']]){
    const button=el('button',label);button.type='button';button.disabled=disabled;button.className='confirm-delivery';button.dataset.delivered=String(delivered);
    button.onclick=()=>saveBotConfig('deliveries/'+encodeURIComponent(delivery.id)+'/confirm',{delivered});row.append(button);
   }
   list.append(row);
  }
  panel.append(el('p','Uncertain sends are never retried automatically. Confirming one unblocks the conversation; it does not resend.','muted'));
 }
 function renderTeam() {
  renderHandoffList();
  if(!$('team-controls'))return;
  const controls=$('team-controls');controls.replaceChildren();
  if(!botId){controls.append(el('p','Select a bot to manage its team and handoffs.'));return;}
  if(user?.role==='client') {
   // Same-business staff from the server; ids are never typed or taken from the browser.
   const input=field(controls,'Staff member (same business only)','staff-user-id','select');input.required=false;
   option(input,'',teamMembers.length?'Choose a staff member':'No enrolled staff loaded · refresh team access');
   for(const member of teamMembers)option(input,member.id,member.display_name+(member.enabled?'':' · Disabled (remove only)'));
   controls.append(el('p','Staff must first enroll through the private account invitation flow. This does not create users or change roles.','muted'));
   for(const [id,label,enabled]of [['grant-staff','Grant bot access',true],['revoke-staff','Remove bot access',false]]){
    const button=el('button',label);button.id=id;button.type='button';button.disabled=teamBusy;
    button.onclick=()=>{const user_id=input.value.trim();if(user_id)runTeam('staff-grants',{bot_id:botId,user_id,enabled});};controls.append(button);
   }
   const grants=(teamData?.grants||[]).filter(g=>g.bot_id===botId);
   controls.append(el('p',grants.length?'Granted staff IDs: '+grants.map(g=>g.user_id).join(', '):'No loaded staff grants for this bot.','muted'));
  }
  const conversation=currentConversation();
  if(!conversation){controls.append(el('p','Choose or enter a conversation ID for handoff controls.'));return;}
  const handoff=teamData?.handoffs?.find(h=>h.bot_id===botId&&h.conversation_id===conversation);
  const waited=handoff&&Number.isInteger(handoff.wait_seconds)?' · '+waitText(handoff):'';
  const status=el('p',handoff?handoff.status+' · '+(handoff.ai_paused?'AI paused':'Future AI admission allowed')+(handoff.assignee_id?' · Staff: '+handoff.assignee_id:'')+waited+' (as of last refresh)':'No handoff loaded. Refresh before changing state.','notice');status.id='handoff-status';controls.append(status);
  if(handoff)controls.append(el('p',handoff.reason+' · '+new Date(handoff.updated_at*1000).toLocaleString(),'muted'));
  const reason=field(controls,'Reason for handoff change','handoff-reason');reason.maxLength=512;reason.autocomplete='off';
  const actions=handoff?.ai_paused?[["claim","Claim for myself"],["resolve","Resolve · future work only"]]:[['open','Needs human · pause AI']];
  for(const [action,label]of actions){
   if(action==='claim'&&(user?.role!=='staff'||handoff?.assignee_id))continue;
   if(action==='resolve'&&user?.role==='staff'&&handoff?.assignee_id!==user.id)continue;
   const button=el('button',label);button.id=action+'-handoff';button.type='button';button.disabled=teamBusy||!teamData;
   button.onclick=()=>{if(reason.value.trim())runTeam('handoffs',{bot_id:botId,conversation_id:conversation,action,version:handoff?.version||0,reason:reason.value.trim()});};controls.append(button);
  }
  if(handoff?.ai_paused&&user?.role==='client'){
   const assignee=field(controls,'Assign to staff account ID (bot access required)','assign-staff-id');assignee.required=false;assignee.autocomplete='off';
   const button=el('button','Assign · cancels unsent replies');button.id='assign-handoff';button.type='button';button.disabled=teamBusy||!teamData;
   button.onclick=()=>{const assignee_id=assignee.value.trim();if(reason.value.trim()&&assignee_id)runTeam('handoffs',{bot_id:botId,conversation_id:conversation,action:'assign',version:handoff.version,reason:reason.value.trim(),assignee_id});};controls.append(button);
  }
  if(handoff?.ai_paused&&(user?.role==='staff'?handoff.assignee_id===user.id:!handoff.assignee_id))renderReply(controls,conversation,handoff.customer);
  controls.append(el('p','Handoff cancels unstarted lane work; started sends remain uncertain. Resolve cancels replies not yet sending, waits for one being sent, and never replays held work.','muted'));
 }
 function renderReply(controls,conversation,customer) {
  const lane=botId+'\n'+conversation;
  if(reply.lane!==lane)Object.assign(reply,{lane,request:'',recipient:'',text:''});
  // A provider-verified sender is fixed server-side; the field is only for unverified lanes.
  const recipient=customer?null:field(controls,'Customer address (fixed for this conversation)','reply-recipient');
  if(customer){const fixed=el('p','Replying to verified customer '+customer,'muted');fixed.id='reply-customer';controls.append(fixed);}
  else{recipient.autocomplete='off';recipient.value=reply.recipient;recipient.oninput=()=>{reply.recipient=recipient.value;reply.request='';};}
  const text=field(controls,'Human reply','reply-text','textarea');text.maxLength=4096;text.value=reply.text;
  // Editing after a failed attempt is a different reply and needs a new identity.
  text.oninput=()=>{reply.text=text.value;reply.request='';};
  const button=el('button','Approve & queue reply');button.id='send-reply';button.type='button';button.disabled=teamBusy||!teamData;
  button.onclick=()=>{
   if((!customer&&!reply.recipient.trim())||!reply.text.trim())return;
   if(!reply.request)reply.request=crypto.randomUUID();
   const sent={...reply};
   runTeam('handoff-replies',{bot_id:botId,conversation_id:conversation,request_id:sent.request,...(customer?{}:{recipient:sent.recipient.trim()}),text:sent.text},
    ()=>{if(reply.request===sent.request)Object.assign(reply,{request:'',text:''});});
  };
  controls.append(button,el('p','Queued for a verified connector; not a delivery confirmation. Reassignment or revoked access before sending cancels it.','muted'));
 }
 async function runTeam(action,body,done) {
  if(teamBusy)return;
  const generation=epoch,revision=++teamRevision;teamBusy=true;
  const current=()=>generation===epoch&&revision===teamRevision&&!!user;
  $('team-status').dataset.loaded='false';$('team-status').textContent='Checking canonical team access…';renderTeam();$('refresh-team').disabled=true;
  try {
   if(action){await api('wahgwan/'+action,'POST',body);if(!current())return;done?.();}
   const [{desk},memberData]=await Promise.all([api('wahgwan/desk'),user.role==='client'?api('wahgwan/team-members'):Promise.resolve({members:[]})]);if(!current())return;
   if(!desk||!['bots','accounts','messages','grants','handoffs'].every(k=>Array.isArray(desk[k])))throw Error('Team state could not be verified. Refresh before retrying.');
   if(!Array.isArray(memberData.members)||!memberData.members.every(m=>typeof m.id==='string'&&typeof m.display_name==='string'&&typeof m.enabled==='boolean'))throw Error('Staff list could not be verified. Refresh before retrying.');
   teamData=desk;teamMembers=memberData.members;
   if(user.role==='staff'){
    saveDraft();accounts=desk.accounts;bots=desk.bots;
    if(!accounts.some(a=>a.id===selected))selected='';
    if(!bots.some(b=>b.id===botId))botId='';
    messages=desk.messages.filter(m=>m.account_id===selected);renderAccounts();renderBots();restoreDraft();renderMessages();
   }
   $('team-status').textContent='Canonical team snapshot verified · Not a live subscription or delivery confirmation.';
   $('team-status').dataset.loaded='true';
  }catch(error){if(current()&&error.name!=='AbortError'){
   teamData=null;teamMembers=[];
   if(error.status===404){off.add('team');$('team-status').textContent='Team desk and handoffs: '+offText;applyNav();applyFeatures();renderHandoffList();return;}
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
  if(!$('connection-status')||setupBusy||currentAccount()?.connection_mode==='qr') return;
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
  if(account.channel==='whatsapp'&&account.connection_mode==='qr'){box.open=true;box.querySelector('summary').textContent='Link this phone · '+(account.label||'WhatsApp');status.remove();renderLinkCard(box);return;}
  if(!((account.channel==='whatsapp'&&account.connection_mode==='cloud')||(account.channel==='gmail'&&account.connection_mode==='oauth'))) {setupStatus('Setup unavailable for this channel/mode. Other transports are not provisioned.');return;}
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
 // Studio: every bot as a card; opening one selects its phone or mailbox and loads its settings.
 async function openBot(bot){if(selected!==bot.account_id)await changeAccount(bot.account_id);if(botId!==bot.id)changeBot(bot.id);}
 function renderStudio(){
  const box=$('studio');if(!box)return;box.replaceChildren();
  if(!canEdit())return;
  if(!bots.length){box.append(el('p','No bots yet. Choose a phone or mailbox in the inbox, then add a bot below.','muted'));return;}
  for(const bot of bots){
   const account=accounts.find(a=>a.id===bot.account_id),article=el('article');article.setAttribute('aria-current',String(bot.id===botId));
   const header=el('header'),avatar=el('span',initials(bot.label||bot.id),'avatar');avatar.setAttribute('aria-hidden','true');
   header.append(avatar,el('span',bot.id===botId?'Selected':'',bot.id===botId?'tag live':'tag'));
   const open=el('button',bot.id===botId?'Settings below':'Open settings');open.type='button';open.className='open-bot';open.onclick=()=>openBot(bot).catch(report);
   article.append(header,el('h3',bot.label||bot.id),el('p',(account?.label||'Unknown account')+' · '+channelName(account?.channel),'muted'),open);box.append(article);
  }
 }
 function waitText(h){return Number.isInteger(h.wait_seconds)?(h.first_reply_at?'First reply after ':h.status==='resolved'?'Wait ended after ':'Waiting ')+Math.floor(h.wait_seconds/60)+' min'+(h.overdue?' · Overdue':''):'';}
 async function openHandoff(h){
  const bot=bots.find(b=>b.id===h.bot_id);if(!bot)return;
  await openBot(bot);
  if($('conversation'))changeConversation(h.conversation_id);else{deskConversation=h.conversation_id;renderMessages();}
  show('inbox');
 }
 function renderHandoffList(){
  const list=$('handoff-list');if(!list)return;
  const filter=$('handoff-filter')?.value||'active';list.replaceChildren();
  if(off.has('team')){list.append(el('p','Handoffs: '+offText,'muted'));return;}
  if(!teamData){list.append(el('p','Refresh to load the handoffs your account can see.','muted'));return;}
  const select=field(list,'Handoff view','handoff-filter','select');select.required=false;
  option(select,'active','Needs human');option(select,'resolved','Resolved archive');select.value=filter;select.onchange=renderHandoffList;
  const rows=(teamData.handoffs||[]).filter(h=>filter==='resolved'?h.status==='resolved':h.ai_paused);
  if(!rows.length){list.append(el('p',filter==='resolved'?'No resolved handoffs in the loaded team snapshot.':'No conversations are waiting for a person.','muted'));return;}
  for(const h of rows)card(list,h.conversation_id,[h.status,bots.find(b=>b.id===h.bot_id)?.label,h.assignee_id?'Staff: '+h.assignee_id:'Unassigned',waitText(h)].filter(Boolean).join(' · '),false,()=>openHandoff(h).catch(report));
 }
 $('refresh-handoffs').addEventListener('click',()=>runTeam());
 // Channel catalogue. Only WhatsApp and Gmail have connectors; the rest never claim one.
 const channelCatalog=[['whatsapp','WhatsApp',true],['gmail','Gmail',true],['telegram','Telegram'],['discord','Discord'],['slack','Slack'],['signal','Signal'],['matrix','Matrix'],['teams','Microsoft Teams'],['webchat','Web chat']];
 function channelName(id){return channelCatalog.find(c=>c[0]===id)?.[1]||id||'Channel';}
 // The server's adapter registry when that route is on; otherwise the same truthful built-in list.
 let serverChannels=null,channelsGeneration=-1;
 async function loadChannels(){
  if(channelsGeneration===epoch||off.has('channels'))return;
  const generation=epoch;
  try{const {channels}=await api('wahgwan/channels');if(generation!==epoch)return;
   if(!Array.isArray(channels)||!channels.every(c=>typeof c.id==='string'&&typeof c.name==='string'&&['live','coming_soon'].includes(c.status)))throw Error('Channel list could not be verified.');
   serverChannels=channels;channelsGeneration=generation;renderChannels();}
  catch(error){if(!staged(error,'channels'))report(error);}
 }
 function renderChannels(){
  const box=$('channel-cards');if(!box)return;box.replaceChildren();
  loadChannels();
  const catalog=serverChannels?serverChannels.map(c=>[c.id,c.name,c.status==='live']):channelCatalog;
  for(const [id,name,live]of catalog){
   const article=el('article',undefined,live?'':'soon'),header=el('header');header.append(el('h3',name),el('span',live?'Available':'Coming soon',live?'tag live':'tag'));article.append(header);
   if(live){
    const count=accounts.filter(a=>a.channel===id).length,noun=id==='gmail'?(count===1?'mailbox':'mailboxes'):(count===1?'phone':'phones');
    article.append(el('p',count+' '+noun+' in your workspace','muted'),el('p',id==='gmail'?'Connect with Google sign-in (OAuth). Your password is never asked for.':'Connect with the WhatsApp Cloud API through private setup.','muted'));
    if(canEdit()){const setup=el('button','Set up '+name);setup.type='button';setup.onclick=()=>show('phones');article.append(setup);}
   }else article.append(el('p','Not built yet. Nothing is received or sent on this channel.','muted'));
   box.append(article);
  }
 }
 function renderWizard(){
  const list=$('wizard');if(!list)return;list.replaceChildren();
  if(!canEdit())return;
  const steps=[['Add a phone or mailbox','Create the WhatsApp number or Gmail address this workspace answers on.',accounts.length>0,'phones'],
   ['Connect it with private setup','Type the provider details into private setup yourself. They are never shown again.',false,'phones'],
   ['Create a bot','A bot answers on one phone or mailbox with your playbook.',bots.length>0,'bots'],
   ['Review and approve the playbook','Drafts never go live until you approve a version.',false,'bots'],
   ['Choose sending controls','Pause sending or set how long conversations are kept, below.',false,null]];
  for(const [title,text,done,view]of steps){
   const item=el('li');item.dataset.done=String(done);const body=el('div');body.append(el('h3',title),el('p',text,'muted'));item.append(body);
   if(view){const go=el('button',done?'Review':'Open');go.type='button';go.onclick=()=>show(view);item.append(go);}else item.append(el('span',''));
   list.append(item);
  }
 }
 // System overview: server-side aggregates across clients, never message text.
 let systemGeneration=-1;
 async function loadSystem(){
  const box=$('system');if(!box||!['developer','admin'].includes(user?.role))return;
  if(off.has('system')){box.replaceChildren(el('h2','Wha Gwan System'),el('p','System overview: '+offText,'muted'));return;}
  if(systemGeneration===epoch)return;
  const generation=epoch;box.replaceChildren(el('h2','Wha Gwan System'),el('p','Loading the system overview…','muted'));
  try{const {system}=await api('wahgwan/system');if(generation!==epoch)return;systemGeneration=generation;renderSystem(system);}
  catch(error){if(staged(error,'system'))loadSystem();else{box.replaceChildren(el('h2','Wha Gwan System'));report(error);}}
 }
 // System requests sent from the owner's WhatsApp self chat wait here for approval.
 async function loadRequests(){
  const box=$('owner-requests');if(!box)return;const generation=epoch;
  try{const {requests}=await api('wahgwan/owner-requests');if(generation!==epoch)return;renderRequests(requests);}
  catch(error){if(error.status===404){box.replaceChildren();return;}report(error);}
 }
 function renderRequests(requests){
  const box=$('owner-requests');box.replaceChildren(el('h2','Requests from your WhatsApp'));
  const waiting=requests.filter(r=>r.status==='waiting');
  box.append(el('p',waiting.length?'These change systems, so they wait for you. Approving lets your agents (Hermes, then agy, then Claude) carry it out and report back in your self chat.':'Nothing waiting. Requests that would change systems appear here.','muted'));
  for(const r of requests.slice(0,10)){
   const row=el('article',undefined,'request');row.dataset.status=r.status;
   row.append(el('p',r.text),el('small',(r.status==='waiting'?'Waiting':r.status==='approved'?'Approved':'Declined')+' · '+new Date(r.created_at*1000).toLocaleString(),'muted'));
   if(r.status==='waiting')for(const [approve,label]of [[true,'Approve and run'],[false,'Decline']]){
    const button=el('button',label);button.type='button';button.className=approve?'approve-request':'decline-request';
    button.onclick=async()=>{button.disabled=true;try{await api('wahgwan/owner-requests/'+encodeURIComponent(r.id),'POST',{approve});}catch(error){report(error);}await loadRequests();};row.append(button);
   }
   box.append(row);
  }
 }
 function bars(title,rows,key,{bad=false,format=v=>String(v)}={}){
  const figure=el('figure');figure.append(el('figcaption',title));
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 300 120');svg.setAttribute('role','img');
  const values=rows.map(r=>Number.isFinite(r[key])?r[key]:0),max=Math.max(1,...values),width=300/Math.max(1,rows.length);
  svg.setAttribute('aria-label',title+': '+rows.map(r=>r.day+' '+(Number.isFinite(r[key])?format(r[key]):'none')).join(', '));
  rows.forEach((r,i)=>{const h=Math.round(values[i]/max*92),rect=document.createElementNS(ns,'rect');rect.setAttribute('x',String(i*width+2));rect.setAttribute('y',String(100-h));rect.setAttribute('width',String(Math.max(2,width-4)));rect.setAttribute('height',String(h));rect.setAttribute('class',bad?'bar bad':'bar');svg.append(rect);
   const label=document.createElementNS(ns,'text');label.setAttribute('x',String(i*width+2));label.setAttribute('y','114');label.setAttribute('class','axis');label.textContent=String(r.day).slice(5);svg.append(label);});
  figure.append(svg);return figure;
 }
 function renderSystem(system){
  const box=$('system');box.replaceChildren();
  const head=el('div',undefined,'pane-heading');head.append(el('h2','Wha Gwan System'),el('span','All clients · totals only','tag'));box.append(head);
  box.append(el('p','Totals and health per client. Message text is never shown here; opening a client’s chats needs their grant or a support request.','muted'));
  const totals=system?.totals||{},metrics=el('div',undefined,'metrics');metrics.id='system-totals';
  for(const [key,label]of [['tenants','clients'],['accounts','phones & mailboxes'],['bots','bots'],['handoffs_waiting','handoffs waiting'],['handoffs_overdue','overdue'],['sends_failed','failed sends'],['sends_uncertain','uncertain sends']]){
   const tile=el('div');tile.append(el('strong',String(Number.isInteger(totals[key])?totals[key]:0)),el('span',label,'muted'));metrics.append(tile);
  }
  box.append(metrics);
  const daily=Array.isArray(system?.daily)?system.daily:[],charts=el('div',undefined,'charts');charts.id='system-charts';
  charts.append(bars('Messages per day',daily,'messages'),bars('Handoffs per day',daily,'handoffs'),bars('Sends accepted by the provider',daily,'sends_sent'),bars('Failed sends',daily,'sends_failed',{bad:true}),
   bars('First human response (minutes)',daily.map(r=>({...r,first_response_minutes:Number.isFinite(r.first_response_seconds)?Math.round(r.first_response_seconds/60):null})),'first_response_minutes'));
  box.append(charts);
  const wrap=el('div',undefined,'table-wrap'),table=el('table');table.id='system-tenants';
  const headRow=el('tr');for(const label of ['Client','Phones & mailboxes','Connected','Bots','Live playbook versions','Handoffs waiting','Failed / uncertain sends'])headRow.append(el('th',label));
  const thead=el('thead');thead.append(headRow);const tbody=el('tbody');
  for(const t of Array.isArray(system?.tenants)?system.tenants:[]){
   const row=el('tr');for(const value of [t.label||t.tenant_id,t.accounts,t.connected,t.bots,(t.playbook_versions||[]).map(v=>'v'+v).join(', ')||'none',t.handoffs_waiting,(t.sends_failed||0)+' / '+(t.sends_uncertain||0)])row.append(el('td',String(value??0)));
   tbody.append(row);
  }
  table.append(thead,tbody);wrap.append(table);box.append(wrap);
  if(!tbody.children.length)box.append(el('p','No client workspaces yet.','muted'));
  const requests=el('section');requests.id='owner-requests';box.prepend(requests);loadRequests();
  const policy=el('section');policy.id='agent-policy';requests.after(policy);loadAgentPolicy(policy);
  if(user?.role==='developer'){const google=el('section');google.id='google-setup';policy.after(google);loadGoogleSetup(google);}
 }
 // Creator only: the Google OAuth client behind every workspace's Connect Google.
 async function loadGoogleSetup(box){
  try{const {client}=await api('assimilis/agent/google-client');box.replaceChildren(el('h2','Google setup'));
   box.append(el('p',client.configured?'Google is set up. Client ID: '+client.client_id:'Not set up yet. Clients cannot connect Google until this is done.',client.configured?'':'muted'));
   const steps=el('ol',undefined,'setup-steps');
   for(const step of ['Open console.cloud.google.com, sign in with the Google account that should own Assimilis, and create a project (for example “Assimilis”).',
    'APIs & Services → Library: enable Gmail API, Google Calendar API, Google Drive API, Google Docs API, Google Sheets API and Google Slides API.',
    'Google Auth Platform → Branding: app name “Assimilis”, your support email, home page '+client.origin+'/assimilis-privacy, privacy policy '+client.origin+'/assimilis-privacy, authorised domain elevedenbot.tech.',
    'Audience: User type External. Publish the app (In production), so tokens do not expire every 7 days.',
    'Clients → Create client → Web application. Authorised JavaScript origin and redirect URI are below. Create, then paste the client ID and secret here.'])steps.append(el('li',step));
   box.append(steps);
   for(const [label,value] of [['Authorised JavaScript origin',client.origin],['Authorised redirect URI',client.redirect_uri]]){
    const row=el('p',undefined,'copy-row');const code=el('code',value);const copy=el('button','Copy');copy.type='button';
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(value);copy.textContent='Copied';}catch{copy.textContent='Select and copy';}};
    row.append(el('strong',label+': '),code,copy);box.append(row);
   }
   const form=el('form');form.id='google-client-form';
   const id=field(form,'Client ID','google-client-id');id.maxLength=200;id.placeholder='…apps.googleusercontent.com';
   const secret=field(form,'Client secret (saved once, never shown again)','google-client-secret');secret.type='password';secret.autocomplete='new-password';secret.maxLength=100;
   const save=el('button',client.configured?'Replace Google client':'Save Google client','primary');save.type='submit';form.append(save);
   form.onsubmit=async event=>{event.preventDefault();try{await api('assimilis/agent/google-client','POST',{client_id:id.value.trim(),client_secret:secret.value.trim()});secret.value='';await loadGoogleSetup(box);}catch(error){secret.value='';report(error);}};
   box.append(form);
   if(client.configured){const remove=el('button','Remove Google client');remove.type='button';remove.onclick=async()=>{if(!confirm('Remove the Google client? Clients will not be able to connect Google until it is set up again.'))return;try{await api('assimilis/agent/google-client','DELETE',{});await loadGoogleSetup(box);}catch(error){report(error);}};box.append(remove);}
  }catch(error){if(error.status!==404)report(error);}
 }


 // ---- Assimilis: the workspace's own agent (run by AssimilisParallel). ----
 let agentMessages=[],agentCursor=0,agentWaiting=false,agentSettings=null,agentTimer=0;
 async function loadAgent(full=false){
  if(!canEdit()||off.has('agent'))return;
  const generation=epoch;
  try{
   if(full){agentMessages=[];agentCursor=0;const {settings}=await api('assimilis/agent/settings');if(generation!==epoch)return;agentSettings=settings;renderAgentSettings();loadSchedules();loadToolKeys();renderMcp();}
   const {messages}=await api('assimilis/agent/messages?after='+agentCursor);if(generation!==epoch)return;
   if(messages.length){agentMessages.push(...messages);agentCursor=messages[messages.length-1].seq;}
   agentWaiting=agentMessages.length>0&&agentMessages[agentMessages.length-1].role==='user';
   renderAgent();
  }catch(error){if(staged(error,'agent')){applyNav();return;}report(error);}
  clearTimeout(agentTimer);if(agentWaiting&&document.body.dataset.view==='agent')agentTimer=setTimeout(()=>loadAgent(),2500);
 }
 function renderAgent(){
  const log=$('agent-log');if(!log)return;
  const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<80;log.replaceChildren();
  if(!agentMessages.length)log.append(el('div','Say hello. For example: “Make a spreadsheet of these expenses”, “Write a proposal for…”, or “Summarise this PDF”.','agent-empty'));
  for(const m of agentMessages){
   const row=el('article',undefined,'message '+(m.role==='user'?'out human':'in'));row.append(el('span',m.role==='user'?'You':'Assimilis','who'),el('p',m.text));
   for(const name of m.files||[]){const a=el('a','⬇ '+name,'attachment');a.href=base+'assimilis/agent/files/'+encodeURIComponent(name);a.setAttribute('download',name);row.append(a);}
   row.append(el('small',clock(m.at)+(m.source==='whatsapp'?' · WhatsApp':'')));log.append(row);
  }
  if(agentWaiting)log.append(el('div','Assimilis is working on it…','agent-thinking'));
  if(atBottom||agentWaiting)log.scrollTop=log.scrollHeight;
  $('agent-send').disabled=agentWaiting;
  const ready=agentSettings&&agentSettings.enabled&&agentSettings.provider&&agentSettings.model;
  $('agent-note').textContent=!agentSettings?'':!agentSettings.enabled?'Assimilis is switched off for this workspace by an administrator.':!ready?'Choose a provider and model below, and save your API key in Bots, to start.':'Runs on your own key. Tools: '+agentSettings.toolsets.join(', ')+'.';
 }
 function renderAgentSettings(){
  const box=$('agent-settings-body');if(!box||!agentSettings)return;box.replaceChildren();
  if(!(agentSettings.provider&&agentSettings.model))$('agent-settings').open=true;  // nothing works until this is set
  const provider=field(box,'Provider (uses your saved key)','agent-provider','select');provider.required=false;
  for(const [v,l]of [['','None'],['openai','OpenAI'],['anthropic','Anthropic'],['openrouter','OpenRouter'],['gemini','Gemini']])option(provider,v,l);provider.value=agentSettings.provider||'';
  const model=field(box,'Model','agent-model');model.required=false;model.value=agentSettings.model||'';model.placeholder='for example gpt-4.1, claude-sonnet-4-5, gemini-3.5-flash';
  const fb=[0,1].map(i=>{const c=(agentSettings.fallbacks||[])[i]||{};const fp=field(box,'Fallback '+(i+1)+' provider','agent-fb-provider-'+i,'select');fp.required=false;
   for(const [v,l]of [['','None'],['openai','OpenAI'],['anthropic','Anthropic'],['openrouter','OpenRouter'],['gemini','Gemini']])option(fp,v,l);fp.value=c.provider||'';
   const fm=field(box,'Fallback '+(i+1)+' model','agent-fb-model-'+i);fm.required=false;fm.value=c.model||'';return [fp,fm];});
  const save=el('button','Save');save.type='button';save.id='agent-save';
  save.onclick=async()=>{try{const {settings}=await api('assimilis/agent/settings','POST',{provider:provider.value||null,model:model.value.trim(),
   fallbacks:fb.filter(([p,m])=>p.value&&m.value.trim()).map(([p,m])=>({provider:p.value,model:m.value.trim()}))});agentSettings=settings;renderAgentSettings();renderAgent();}catch(error){report(error);}};
  box.append(save,el('p','Keys are saved once in Bots → your API key, and are never shown again.','muted'));
  const google=el('section',undefined,'google-card');google.id='agent-google';$('agent-google-body').replaceChildren(google);loadGoogle();
 }
 // Tools and keys: a saved key switches that Hermes tool or skill on for this person's Assimilis.
 async function loadToolKeys(){
  const box=$('agent-tools-body');if(!box)return;
  try{const {tool_keys}=await api('assimilis/agent/tool-keys');box.replaceChildren(el('p','Save a key and Assimilis can use that service straight away. Keys are encrypted, used only inside your own sandbox, and never shown again.','muted'));
   const list=el('div',undefined,'tool-list');list.id='tool-list';
   for(const tool of tool_keys){
    const row=el('article',undefined,'tool-row');row.dataset.tool=tool.name;
    const info=el('div');info.append(el('strong',tool.label),el('small',' '+tool.use,'muted'));
    if(tool.url){const link=el('a','Get a key');link.href=tool.url;link.target='_blank';link.rel='noopener noreferrer';info.append(' · ',link);}
    row.append(info);
    if(tool.saved){
     const off=el('button','Remove');off.type='button';off.onclick=async()=>{try{await api('assimilis/agent/tool-keys/'+encodeURIComponent(tool.name),'DELETE',{});loadToolKeys();}catch(error){report(error);}};
     row.append(el('span','Saved','tag'),off);
    }else{
     const input=el('input');input.type='password';input.autocomplete='new-password';input.maxLength=8192;input.placeholder=tool.name;input.setAttribute('aria-label',tool.label+' key');input.setAttribute('data-lpignore','true');
     const save=el('button','Save');save.type='button';save.onclick=async()=>{const key=input.value.trim();if(!key)return;try{await api('assimilis/agent/tool-keys','POST',{name:tool.name,key});input.value='';loadToolKeys();}catch(error){input.value='';report(error);}};
     row.append(input,save);
    }
    list.append(row);
   }
   box.append(list);
   const custom=el('form');custom.id='tool-custom';
   const name=field(custom,'Key for your own MCP server (name starts with MCP_)','tool-custom-name');name.placeholder='MCP_NOTES';name.pattern='MCP_[A-Z0-9_]{1,40}';
   const value=field(custom,'Value','tool-custom-value');value.type='password';value.autocomplete='new-password';
   const add=el('button','Save key');add.type='submit';custom.append(add);
   custom.onsubmit=async event=>{event.preventDefault();try{await api('assimilis/agent/tool-keys','POST',{name:name.value.trim(),key:value.value.trim()});value.value='';name.value='';loadToolKeys();}catch(error){value.value='';report(error);}};
   box.append(custom);
  }catch(error){if(error.status!==404)report(error);}
 }
 // MCP servers: online (https) servers, or npm packages run with npx inside the sandbox.
 function renderMcp(){
  const box=$('agent-mcp-body');if(!box||!agentSettings)return;
  const servers=Object.assign({},agentSettings.mcp_servers||{});
  box.replaceChildren(el('p','Add MCP servers to give Assimilis new tools. An online server is an https address; a package is an npm name such as @modelcontextprotocol/server-everything. Use ${MCP_NAME} in a header for a key saved in Tools and keys.','muted'));
  if(!(agentSettings.toolsets||[]).includes('mcp'))box.append(el('p','MCP is switched off for this workspace by an administrator.','muted'));
  const list=el('div',undefined,'schedule-list');list.id='mcp-list';
  const save=async next=>{try{const {settings}=await api('assimilis/agent/settings','POST',{mcp_servers:next});agentSettings=settings;renderMcp();}catch(error){report(error);}};
  for(const [name,server] of Object.entries(servers)){
   const row=el('article',undefined,'schedule');row.append(el('strong',name),el('p',server.url||('npm '+server.npm+' '+(server.args||[]).join(' ')),'muted'));
   const del=el('button','Remove');del.type='button';del.className='delete-schedule';del.onclick=()=>{const next=Object.assign({},servers);delete next[name];save(next);};
   row.append(del);list.append(row);
  }
  if(!Object.keys(servers).length)list.append(el('p','No MCP servers yet.','muted'));
  box.append(list);
  const form=el('form');form.id='mcp-form';
  const name=field(form,'Name','mcp-name');name.pattern='[a-z0-9][a-z0-9_-]{0,31}';name.placeholder='notes';
  const kind=field(form,'Type','mcp-kind','select');option(kind,'url','Online server (https)');option(kind,'npm','npm package');
  const target=field(form,'Address or package','mcp-target');target.maxLength=500;
  const extra=field(form,'Header (optional, for example Authorization: Bearer ${MCP_NOTES})','mcp-extra');extra.required=false;extra.maxLength=520;
  kind.onchange=()=>{form.querySelector('label[for=mcp-extra]').textContent=kind.value==='url'?'Header (optional, for example Authorization: Bearer ${MCP_NOTES})':'Arguments (optional, separated by spaces)';};
  const add=el('button','Add MCP server','primary');add.type='submit';form.append(add);
  form.onsubmit=event=>{event.preventDefault();const next=Object.assign({},servers);let server;
   if(kind.value==='url'){server={url:target.value.trim()};const h=extra.value.trim();if(h){const i=h.indexOf(':');if(i<1)return report(Error('Write the header as Name: value'));server.headers={[h.slice(0,i).trim()]:h.slice(i+1).trim()};}}
   else{server={npm:target.value.trim()};const a=extra.value.trim();if(a)server.args=a.split(/\s+/);}
   next[name.value.trim()]=server;save(next);};
  box.append(form);
 }
 // Schedules: at a set time, ask Assimilis something, or send a WhatsApp message to someone in your chats.
 const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
 async function loadSchedules(){
  const box=$('agent-schedules-body');if(!box)return;
  try{const {schedules}=await api('assimilis/agent/schedules');renderSchedules(box,schedules);}catch(error){if(error.status!==404)report(error);}
 }
 function renderSchedules(box,schedules){
  box.replaceChildren();
  const list=el('div',undefined,'schedule-list');list.id='schedule-list';
  for(const item of schedules){
   const when=item.when.type==='daily'?'Every day at '+item.when.time:item.when.type==='weekly'?'Every '+weekdays[item.when.weekday]+' at '+item.when.time:'Once on '+item.when.date+' at '+item.when.time;
   const row=el('article',undefined,'schedule');row.append(el('strong',when),el('p',item.kind==='agent'?'Ask Assimilis: '+item.prompt:'Send to '+item.to+': '+item.text),
    el('small',item.enabled&&item.next_run?'Next: '+new Date(item.next_run*1000).toLocaleString():'Finished','muted'));
   const del=el('button','Delete');del.type='button';del.className='delete-schedule';del.onclick=async()=>{try{await api('assimilis/agent/schedules/'+encodeURIComponent(item.id)+'/delete','POST',{});loadSchedules();}catch(error){report(error);}};
   row.append(del);list.append(row);
  }
  if(!schedules.length)list.append(el('p','No schedules yet. For example: every weekday at 09:00, “Email me a summary of yesterday’s sales”.','muted'));
  box.append(list);
  const form=el('form');form.id='schedule-form';
  const kind=field(form,'What','schedule-kind','select');option(kind,'agent','Ask Assimilis to do something');option(kind,'message','Send a WhatsApp message');
  const repeat=field(form,'When','schedule-repeat','select');option(repeat,'daily','Every day');option(repeat,'weekly','Every week');option(repeat,'once','Once');
  const weekday=field(form,'Weekday','schedule-weekday','select');weekdays.forEach((d,i)=>option(weekday,String(i),d));weekday.required=false;
  const date=field(form,'Date','schedule-date');date.type='date';date.required=false;
  const at=field(form,'Time (your local time)','schedule-time');at.type='time';at.value='09:00';
  const prompt=field(form,'What should Assimilis do?','schedule-prompt','textarea');prompt.maxLength=4000;
  const to=field(form,'Send to (someone already in your chats, +country code)','schedule-to');to.required=false;to.inputMode='tel';
  const text=field(form,'Message','schedule-text','textarea');text.required=false;text.maxLength=4096;
  const whatsappLabel=el('label');const whatsapp=el('input');whatsapp.type='checkbox';whatsapp.id='schedule-whatsapp';whatsappLabel.append(whatsapp,' Also send the result to my WhatsApp');form.append(whatsappLabel);
  const sync=()=>{const agent=kind.value==='agent';for(const [node,show]of [[prompt,agent],[to,!agent],[text,!agent],[whatsapp,agent],[weekday,repeat.value==='weekly'],[date,repeat.value==='once']]){node.closest('form')&&(node.hidden=!show);const label=form.querySelector('label[for='+node.id+']')||node.parentElement;if(label&&label!==form)label.hidden=!show;}prompt.required=agent;};
  kind.onchange=sync;repeat.onchange=sync;sync();
  const add=el('button','Add schedule','primary');add.type='submit';form.append(add);
  form.onsubmit=async event=>{event.preventDefault();
   const when={type:repeat.value,time:at.value};if(repeat.value==='weekly')when.weekday=Number(weekday.value);if(repeat.value==='once')when.date=date.value;
   const body=kind.value==='agent'?{kind:'agent',when,prompt:prompt.value.trim(),deliver:whatsapp.checked?['chat','whatsapp']:['chat']}:{kind:'message',when,to:to.value.trim(),text:text.value.trim()};
   body.offset_minutes=-new Date().getTimezoneOffset();
   try{await api('assimilis/agent/schedules','POST',body);loadSchedules();}catch(error){report(error);}};
  box.append(form);
 }
 async function loadGoogle(){
  const box=$('agent-google');if(!box)return;
  try{const {google}=await api('assimilis/agent/google');box.replaceChildren();
   if(!google.configured){box.append(el('p','Google is not set up on this server yet. Ask your administrator.','muted'));return;}
   const names={files:'Docs, Sheets and Slides that Assimilis makes',documents:'all your Docs, Sheets and Slides',gmail:'Gmail (read and send)',calendar:'Calendar'};
   box.append(el('p',google.connected?'Connected. Assimilis can use: '+(google.parts.length?google.parts.map(p=>names[p]).join(', '):'your Google files')+'.':'Choose what Assimilis may use in your Google account. You can change it later.','muted'));
   const choices=el('fieldset',undefined,'google-parts');choices.append(el('legend',google.connected?'Change access':'Access'));
   const always=el('label');const base=el('input');base.type='checkbox';base.checked=true;base.disabled=true;always.append(base,' '+names.files+' (always)');choices.append(always);
   for(const part of ['documents','gmail','calendar']){const label=el('label');const box2=el('input');box2.type='checkbox';box2.dataset.part=part;box2.checked=google.parts.includes(part);label.append(box2,' '+names[part]);choices.append(label);}
   choices.append(el('p','Gmail, Calendar and all-documents access show a Google “unverified app” screen until Google verifies Assimilis: choose Advanced, then continue.','muted'));
   box.append(choices);
   const button=el('button',google.connected?'Update access':'Connect Google','primary');button.type='button';button.id='agent-google-button';
   button.onclick=async()=>{try{
    const parts=['files',...[...choices.querySelectorAll('input[data-part]:checked')].map(i=>i.dataset.part)];
    const {authorization_url}=await api('assimilis/agent/google/start','POST',{parts});const url=new URL(authorization_url);
    if(url.origin!=='https://accounts.google.com')throw Error('Unexpected sign-in address.');
    sessionStorage.setItem('wahgwan.oauth.context',JSON.stringify({flow:'assimilis-google',principal_id:user.id}));oauthDeparture=true;location.assign(url.href);
   }catch(error){report(error);}};
   box.append(button);
   if(google.connected){const off=el('button','Disconnect Google');off.type='button';off.id='agent-google-disconnect';off.onclick=async()=>{try{await api('assimilis/agent/google/disconnect','POST',{});loadGoogle();}catch(error){report(error);}};box.append(off);}
  }catch(error){if(error.status!==404)report(error);}
 }
 $('agent-form')?.addEventListener('submit',async event=>{
  event.preventDefault();const text=$('agent-text').value.trim();if(!text||agentWaiting)return;
  try{await api('assimilis/agent/messages','POST',{text});$('agent-text').value='';await loadAgent();}
  catch(error){if(error.status===400){$('agent-note').textContent='Assimilis needs a provider and model here, and your API key for that provider saved in Bots. Nothing was sent.';$('agent-settings').open=true;}
   else if(error.status===403)$('agent-note').textContent='Assimilis is switched off for this workspace by an administrator.';else report(error);}
 });
 $('agent-text')?.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('agent-form').requestSubmit();}});
 // Creators and admins: which tools each workspace's agent may use.
 const agentTools=['web','browser','file','code_execution','terminal','vision','image_gen','video_gen','tts','stt','skills','todo','memory','session_search','cronjob','mcp','connections'];  // same as hub AGENT_TOOLSETS
 async function loadAgentPolicy(box){
  try{const {workspaces}=await api('assimilis/agent/workspaces');box.replaceChildren(el('h2','Client agents'),el('p','Tools each workspace’s Assimilis may use. Every agent runs in its own locked-down sandbox and can never change this server.','muted'));
   for(const w of workspaces){
    const card=el('article',undefined,'policy-card');const name=JSON.parse(w.scope);card.append(el('h3',(name[0]==='business'?name[1]:'Personal workspace')+(w.enabled?'':' · switched off')));
    const grid=el('div',undefined,'policy-tools');
    for(const tool of agentTools){const label=el('label');const box2=el('input');box2.type='checkbox';box2.checked=w.toolsets.includes(tool);box2.dataset.tool=tool;label.append(box2,' '+tool);grid.append(label);}
    const on=el('label');const onBox=el('input');onBox.type='checkbox';onBox.checked=w.enabled;on.append(onBox,' Agent switched on');
    const save=el('button','Save tools');save.type='button';save.onclick=async()=>{try{await api('assimilis/agent/settings?scope='+encodeURIComponent(w.scope),'POST',{enabled:onBox.checked,toolsets:[...grid.querySelectorAll('input:checked')].map(i=>i.dataset.tool)});await loadAgentPolicy(box);}catch(error){report(error);}};
    card.append(grid,on,save);box.append(card);
   }}catch(error){if(error.status!==404)report(error);}
 }
 // ---- Live chat for linked phones: server chat list, two-sided bubbles, live refresh. ----
 const LIVE_POLL=3000;
 let menuOpen=false;
 document.addEventListener('click',event=>{if(menuOpen&&!event.target.closest('.menu-wrap')){menuOpen=false;const l=$('live-menu-list');if(l){l.hidden=true;$('live-menu')?.setAttribute('aria-expanded','false');}}});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuOpen){menuOpen=false;const l=$('live-menu-list');if(l){l.hidden=true;$('live-menu')?.focus();}}});
 let liveChats=null,liveChat=null,liveConversation='',liveBusy=false,liveTimer=0,liveSignature='',linkState=null,linkBusy=false,profileOpen=false;
 const currentAccount=()=>accounts.find(a=>a.id===selected);
 function isLive(){const a=currentAccount();return !!(a&&canEdit()&&a.channel==='whatsapp'&&a.connection_mode==='qr'&&!off.has('live'));}
 function resetLive(){liveChats=null;liveChat=null;liveConversation='';liveSignature='';linkState=null;profileOpen=false;document.body.dataset.live=String(false);
  const search=$('conversation-search');if(search){search.placeholder='';search.labels[0].textContent='Search loaded conversation IDs';}$('live-actions')?.remove();$('live-composer')?.remove();$('profile-panel')?.remove();$('new-messages')?.remove();}
 function clock(at){if(!Number.isFinite(at))return '';const d=new Date(at*1000),now=new Date();return d.toDateString()===now.toDateString()?d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([], {day:'numeric',month:'short'});}
 function day(at){const d=new Date(at*1000),today=new Date(),yesterday=new Date(Date.now()-864e5);return d.toDateString()===today.toDateString()?'Today':d.toDateString()===yesterday.toDateString()?'Yesterday':d.toLocaleDateString([], {weekday:'long',day:'numeric',month:'long'});}
 const chatTitle=c=>c.name||c.address||c.conversation_id.replace(/^wa:/,'');
 const ticks={provider_accepted:'sent',sent:'sent',delivered:'delivered',read:'read',confirmed_delivered:'delivered'};
 const pendingText={pending_approval:'Waiting for your approval',approved:'Sending…',leased:'Sending…',sending:'Sending…',failed:'Not sent',cancelled:'Not sent',delivery_unknown:'Not sure it arrived',confirmed_not_delivered:'Did not arrive'};
 const originText={ai:'AI',human:'You',phone:'From the phone',hold:'Holding message',bot:'Queued',agent:'Assimilis (scheduled or agent)',followup:'Follow-up'};
 async function loadLive(){
  if(!isLive())return;
  const account=selected,generation=epoch,conversation=liveConversation;
  try{
   const [{chats},chatData]=await Promise.all([api('wahgwan/chats?account_id='+encodeURIComponent(account)),
    conversation?api('wahgwan/chat?account_id='+encodeURIComponent(account)+'&conversation_id='+encodeURIComponent(conversation)):Promise.resolve(null)]);
   if(generation!==epoch||account!==selected||conversation!==liveConversation)return;
   if(!Array.isArray(chats))throw Error('Chats could not be verified.');
   liveChats=chats;if(chatData)liveChat=chatData.chat;
   if(!botId){const bot=bots.find(b=>b.account_id===selected);if(bot){botId=bot.id;renderBots();loadBotConfig();}}
   renderLive();
  }catch(error){if(staged(error,'live')){renderMessages();return;}report(error);}
 }
 function schedule(){clearTimeout(liveTimer);liveTimer=setTimeout(async()=>{if(user&&document.visibilityState==='visible'){if(isLive()&&!liveBusy)await loadLive();if(linkWatched())await loadLink();}schedule();},LIVE_POLL);}
 function openChat(conversation){if(conversation===liveConversation)return;liveConversation=conversation;liveChat=null;liveSignature='';profileOpen=profileOpen&&!!conversation;document.body.dataset.chat=conversation?'open':'list';renderLive();loadLive();}
 function renderLive(){
  document.body.dataset.live='true';document.body.dataset.chat=liveConversation?'open':'list';
  const search=$('conversation-search');if(search){search.placeholder='Search name, number or message';search.labels[0].textContent='Search chats';}
  const list=$('conversation-list');list.replaceChildren();
  const query=($('conversation-search')?.value||'').trim().toLocaleLowerCase();
  const rows=(liveChats||[]).filter(c=>!query||[c.name,c.address,c.last_text,c.country].some(v=>String(v||'').toLocaleLowerCase().includes(query)));
  for(const chat of rows){
   const button=el('button',undefined,'chat-row');button.type='button';button.setAttribute('aria-current',String(chat.conversation_id===liveConversation));button.dataset.conversation=chat.conversation_id;
   const avatar=el('span',initials(chat.name||'')!=='?'?initials(chat.name):(chat.address||'').slice(-2),'avatar');avatar.setAttribute('aria-hidden','true');
   const top=el('span',undefined,'row-top');top.append(el('span',chatTitle(chat),'title'),el('span',clock(chat.last_at),'time'));
   const bottom=el('span',undefined,'row-bottom');bottom.append(el('span',(chat.last_origin==='inbound'?'':(originText[chat.last_origin]||'')+': ')+(chat.last_text||'Media message'),'preview'));
   const badges=el('span',undefined,'badges');if(chat.ai_paused)badges.append(el('span','Human','badge human'));if(chat.hunt)badges.append(el('span','Hunt','badge hunt'));bottom.append(badges);
   button.append(avatar,top,bottom);button.onclick=()=>openChat(chat.conversation_id);list.append(button);
  }
  if(liveChats&&!liveChats.length)list.append(el('p','No chats yet. Messages appear here as soon as customers write to this phone.'));
  else if(liveChats&&!rows.length)list.append(el('p','No chats match your search.'));
  else if(!liveChats)list.append(el('p','Loading chats…'));
  // Composer and profile first: they change the message area's size, and the scroll position depends on it.
  renderLiveHeader();renderLiveComposer();renderProfile();renderLiveMessages();
 }
 function renderLiveHeader(){
  const account=currentAccount(),chat=liveChats?.find(c=>c.conversation_id===liveConversation);
  $('thread-title').textContent=chat?chatTitle(chat):(account?.label||'Wha Gwan');
  document.querySelector('.thread-heading .avatar').textContent=chat?initials(chat.name||'')!=='?'?initials(chat.name):(chat.address||'').slice(-2):initials(account?.label||'W');
  $('thread-context').textContent=chat?[chat.address,chat.country].filter(Boolean).join(' · '):linkSummary();
  $('thread-badge').textContent=linkState?.state==='connected'?'Linked':'Not linked';$('thread-badge').className=linkState?.state==='connected'?'tag live':'tag warn';
  let actions=$('live-actions');
  if(!actions){actions=el('div',undefined,'live-actions');actions.id='live-actions';$('thread-badge').before(actions);}
  actions.replaceChildren();
  const back=el('button','← Chats','back');back.type='button';back.onclick=()=>openChat('');actions.append(back);
  if(!chat||!liveChat)return;
  const paused=!!liveChat.handoff?.ai_paused;
  const ai=el('button',paused?'AI off · turn on':'AI on · pause',paused?'switch off':'switch on');ai.type='button';ai.id='live-ai';ai.disabled=liveBusy;ai.title=paused?'A person is handling this chat. Turn AI back on for new messages.':'Pause AI and handle this chat yourself.';
  ai.onclick=()=>liveAction(()=>handoff(paused?'resolve':'open',paused?'AI turned back on from Wha Gwan':'Owner took over in Wha Gwan'));
  const hunt=el('button',liveChat.profile.hunt?'Hunt on':'Hunt off',liveChat.profile.hunt?'switch hunt on':'switch');hunt.type='button';hunt.id='live-hunt';hunt.disabled=liveBusy;hunt.title='Hunt mode: the AI actively moves this lead toward a sale.';
  hunt.onclick=()=>liveAction(()=>api('wahgwan/hunt','POST',{account_id:selected,conversation_id:liveConversation,on:!liveChat.profile.hunt}));
  const profile=el('button','Profile','switch');profile.type='button';profile.id='live-profile';profile.setAttribute('aria-pressed',String(profileOpen));profile.onclick=()=>{profileOpen=!profileOpen;renderLive();};
  const team=el('button','Team','switch');team.type='button';team.id='live-team';team.setAttribute('aria-pressed',String(document.body.dataset.team==='open'));team.onclick=()=>{document.body.dataset.team=document.body.dataset.team==='open'?'closed':'open';renderLiveHeader();};
  // AI stays one tap away; the rest sit in a dropdown menu.
  const more=el('button','','menu-button');more.type='button';more.id='live-menu';more.setAttribute('aria-label','Chat options');more.setAttribute('aria-haspopup','menu');
  const list=el('div',undefined,'menu');list.id='live-menu-list';list.setAttribute('role','menu');list.hidden=!menuOpen;more.setAttribute('aria-expanded',String(menuOpen));
  for(const item of [hunt,profile,team]){item.setAttribute('role','menuitem');item.addEventListener('click',()=>{menuOpen=false;});list.append(item);}
  more.onclick=event=>{event.stopPropagation();menuOpen=!menuOpen;list.hidden=!menuOpen;more.setAttribute('aria-expanded',String(menuOpen));};
  const wrap=el('div',undefined,'menu-wrap');wrap.append(more,list);
  actions.append(ai,wrap);
 }
 function renderLiveMessages(){
  const box=$('messages');
  if(!liveConversation||!liveChat){
   box.replaceChildren();const empty=el('div',undefined,'empty');empty.append(el('span','','empty-mark'),el('h2',liveConversation?'Loading chat…':'Choose a chat'),el('p',linkSummary()));box.append(empty);liveSignature='';return;
  }
  const signature=JSON.stringify(liveChat.messages.map(m=>[m.id,m.delivery]));
  if(signature===liveSignature)return;
  const atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80||!liveSignature;
  const before=liveSignature?JSON.parse(liveSignature).length:0;liveSignature=signature;
  box.replaceChildren();let lastDay='';
  for(const m of liveChat.messages){
   const label=Number.isFinite(m.at)?day(m.at):'';
   if(label&&label!==lastDay){box.append(el('div',label,'day'));lastDay=label;}
   const row=el('article',undefined,m.origin==='inbound'?'message in':'message out '+m.origin);row.dataset.origin=m.origin;
   if(m.origin!=='inbound')row.append(el('span',originText[m.origin]||'','who'));
   row.append(el('p',m.text||(m.unsupported_type?'Media message · not shown yet':'')));
   const meta=el('small',clock(m.at));
   if(m.origin!=='inbound'&&m.delivery){let state;if(ticks[m.delivery]){state=el('span','','tick '+ticks[m.delivery]);state.setAttribute('role','img');state.setAttribute('aria-label',ticks[m.delivery]);}else state=el('span',' · '+(pendingText[m.delivery]||m.delivery),'pending '+m.delivery);meta.append(' ',state);}
   row.append(meta);
   if(m.delivery==='delivery_unknown'&&m.operation_id)for(const [delivered,text]of [[true,'They got it'],[false,'They did not']]){const b=el('button',text,'confirm-delivery');b.type='button';b.onclick=()=>liveAction(()=>api('wahgwan/deliveries/'+encodeURIComponent(m.operation_id)+'/confirm','POST',{delivered}));row.append(b);}
   box.append(row);
  }
  if(atBottom){box.scrollTop=box.scrollHeight;$('new-messages')?.remove();}
  else if(liveChat.messages.length>before&&!$('new-messages')){const pill=el('button','New messages ↓','new-messages');pill.id='new-messages';pill.type='button';pill.onclick=()=>{box.scrollTop=box.scrollHeight;pill.remove();};box.parentElement.append(pill);}
 }
 {const box=$('messages');box.addEventListener('scroll',()=>{if(box.scrollHeight-box.scrollTop-box.clientHeight<80)$('new-messages')?.remove();});}
 function renderLiveComposer(){
  let form=$('live-composer');
  if(!liveConversation||!liveChat){form?.remove();return;}
  if(!form){
   form=el('form',undefined,'live-composer');form.id='live-composer';
   const text=el('textarea');text.id='live-text';text.rows=1;text.autocomplete='off';text.maxLength=4096;text.placeholder='Type a message';text.setAttribute('aria-label','Message');
   text.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();form.requestSubmit();}});
   text.addEventListener('input',()=>{text.style.height='auto';text.style.height=Math.min(text.scrollHeight,140)+'px';});
   const send=el('button','Send');send.id='live-send';send.type='submit';
   const note=el('p','','muted');note.id='live-note';
   form.append(text,send,note);$('composer-slot').before(form);
   form.onsubmit=async event=>{event.preventDefault();const value=text.value.trim();if(!value||liveBusy)return;
    const request=form.dataset.request||crypto.randomUUID();form.dataset.request=request;
    const ok=await liveAction(async()=>{if(!liveChat.handoff?.ai_paused)await handoff('open','Owner replied from Wha Gwan');
     const fresh=(await api('wahgwan/chat?account_id='+encodeURIComponent(selected)+'&conversation_id='+encodeURIComponent(liveConversation))).chat;
     await api('wahgwan/handoff-replies','POST',{bot_id:fresh.bot_id,conversation_id:liveConversation,request_id:request,text:value});});
    if(ok){text.value='';text.style.height='auto';delete form.dataset.request;}};
  }
  $('live-send').disabled=liveBusy;
  $('live-note').textContent=liveChat.handoff?.ai_paused?'AI is paused here: you are handling this chat.':'Sending a message pauses AI in this chat until you turn it back on.';
 }
 async function handoff(action,reason){
  const chat=liveChat;
  if(!chat?.bot_id)throw Error('This phone has no bot yet. Add one in Bots.');
  await api('wahgwan/handoffs','POST',{bot_id:chat.bot_id,conversation_id:liveConversation,action,version:chat.handoff?.version||0,reason});
 }
 async function liveAction(run){
  if(liveBusy)return false;liveBusy=true;renderLiveHeader();$('error').textContent='';const generation=epoch;
  try{await run();return true;}catch(error){report(error);return false;}
  finally{if(generation===epoch){liveBusy=false;liveSignature='';await loadLive();}}
 }
 const profileFields=[['name','Name'],['country','Country'],['experience_level','Experience'],['budget_tier','Budget'],['communication_style','Personality type'],['interest','Interested in'],['stage','Stage']];
 function renderProfile(){
  let panel=$('profile-panel');document.body.dataset.profile=String(profileOpen&&!!liveChat);
  if(!profileOpen||!liveChat){panel?.remove();return;}
  if(!panel){panel=el('aside',undefined,'profile-panel');panel.id='profile-panel';document.querySelector('.thread').append(panel);}
  panel.replaceChildren();const head=el('div',undefined,'pane-heading');const close=el('button','Close');close.type='button';close.onclick=()=>{profileOpen=false;renderLive();};head.append(el('h2','Customer profile'),close);panel.append(head);
  const p=liveChat.profile,list=el('dl');
  for(const [key,label]of profileFields){list.append(el('dt',label),el('dd',p[key]||'Unknown',p[key]?'':'muted'));}
  panel.append(list,el('p','Filled in from what the customer said and their number. Nothing is guessed from tone or name.','muted'));
  // What the AI carries into every reply, so it never repeats itself or re-asks.
  const memory=p.memory||{};
  if(memory.summary||(memory.answered||[]).length){
   const box=el('section',undefined,'memory');box.id='profile-memory';box.append(el('h3','What Assimilis remembers'));
   if(memory.summary)box.append(el('p',memory.summary));
   const facts=el('dl');for(const [label,value]of [['Stage',memory.stage],['Next step',memory.next_step]])if(value)facts.append(el('dt',label),el('dd',value));box.append(facts);
   if((memory.answered||[]).length){const ul=el('ul');for(const a of memory.answered)ul.append(el('li',a));box.append(el('p','Already answered (never asked again):','muted'),ul);}
   panel.append(box);
  }
  const form=el('form');form.id='profile-form';
  const name=field(form,'Correct name','profile-name');name.required=false;name.value=p.checked.includes('name')?p.name:'';name.placeholder=p.name||'';
  const stage=field(form,'Stage','profile-stage','select');stage.required=false;for(const [v,l]of [['','Not set'],['new','New'],['interested','Interested'],['won','Won'],['lost','Lost'],['support','Support']])option(stage,v,l);stage.value=p.stage||'';
  const notes=field(form,'Notes','profile-notes','textarea');notes.required=false;notes.maxLength=2000;notes.value=p.notes||'';
  const save=el('button','Save');save.type='submit';form.append(save);panel.append(form);
  form.onsubmit=event=>{event.preventDefault();liveAction(()=>api('wahgwan/customers/correct','POST',{account_id:selected,conversation_id:liveConversation,name:name.value.trim()||null,stage:stage.value||null,notes:notes.value}));};
 }
 // ---- Linking a phone by QR. ----
 const linkText={off:'Not linked. Press “Link this phone” and scan the QR code.',starting:'Starting WhatsApp…',waiting_for_scan:'Scan the QR code with this phone.',connected:'Linked',disconnected:'Disconnected. Reconnecting…',failed:'Linking failed.'};
 function linkSummary(){if(!linkState)return 'Checking the phone link…';if(linkState.state==='connected')return 'Linked as '+(linkState.number||'this phone')+(linkState.detail?' · '+linkState.detail:'');return (linkText[linkState.state]||linkState.state)+(linkState.detail&&linkState.state!=='connected'?' '+linkState.detail:'');}
 const linkWatched=()=>currentAccount()?.connection_mode==='qr'&&canEdit()&&(document.body.dataset.view==='phones'||isLive());
 async function loadLink(){
  const account=currentAccount();if(!account||account.connection_mode!=='qr'||!canEdit()||off.has('link'))return;
  const generation=epoch,id=selected;
  try{const {link}=await api('wahgwan/link/'+encodeURIComponent(id));if(generation!==epoch||id!==selected)return;linkState=link;renderLinkCard();if(isLive())renderLiveHeader();}
  catch(error){if(staged(error,'link')){renderLinkCard();return;}report(error);}
 }
 function renderLinkCard(box=$('private-setup')){
  if(!box||currentAccount()?.connection_mode!=='qr')return;
  let card=$('link-card');if(!card){card=el('div',undefined,'link-card');card.id='link-card';box.append(card);}
  card.replaceChildren();
  if(off.has('link')){card.append(el('p','Phone linking: '+offText,'notice'));return;}
  const status=el('p',linkSummary(),'notice');status.id='link-status';status.dataset.state=linkState?.state||'';card.append(status);
  if(linkState&&linkState.service==='offline'&&linkState.enabled)card.append(el('p','The link service is not running on the server yet. Linking starts as soon as it is.','muted'));
  if(linkState?.qr){const img=el('img');img.id='link-qr';img.src=linkState.qr;img.alt='WhatsApp QR code for linking this phone';img.width=264;img.height=264;card.append(img,el('p','On the phone: WhatsApp → Settings → Linked devices → Link a device, then point the camera at this code. It refreshes by itself.','muted'));}
  const actions=el('div',undefined,'link-actions');
  const run=action=>async()=>{if(linkBusy)return;linkBusy=true;renderLinkCard();try{const {link}=await api('wahgwan/link/'+encodeURIComponent(selected),'POST',{action});linkState=link;}catch(error){report(error);}finally{linkBusy=false;renderLinkCard();}};
  if(!linkState?.enabled){const start=el('button','Link this phone','primary');start.id='link-start';start.type='button';start.disabled=linkBusy||!linkState;start.onclick=run('start');actions.append(start);}
  else{const stop=el('button','Stop');stop.id='link-stop';stop.type='button';stop.disabled=linkBusy;stop.onclick=run('stop');actions.append(stop);}
  const unlink=el('button','Unlink and forget this phone');unlink.id='link-unlink';unlink.type='button';unlink.disabled=linkBusy||!linkState?.enabled;unlink.onclick=()=>{if(confirm('Unlink this phone? You will need to scan a new QR code to link it again.'))run('unlink')();};
  actions.append(unlink);card.append(actions);
 }
 schedule();
 initialize();
})();
