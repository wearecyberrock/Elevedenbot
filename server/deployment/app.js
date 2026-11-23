'use strict';
// Assimilis dashboard: each person's own Assimilis agent and everything it connects to.
(() => {
 const $ = id => document.getElementById(id);
 const base = '/assimilis-api/v1/';
 let user = null, settings = null, messages = [], cursor = 0, waiting = false, timer = 0;
 function el(tag, text, cls) {const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node;}
 function option(select, value, label) {const node = el('option', label); node.value = value; select.append(node);}
 function field(form, label, id, type = 'input') {
  const caption = el('label', label); caption.htmlFor = id; const input = el(type); input.id = id;
  if (type !== 'select') {input.autocomplete = 'off'; input.setAttribute('data-lpignore', 'true');}
  form.append(caption, input); return input;
 }
 function button(text, cls) {const b = el('button', text, cls); b.type = 'button'; return b;}
 async function api(path, method = 'GET', body) {
  const response = await fetch(base + path, {method, credentials: 'same-origin', cache: 'no-store', headers: {'Content-Type': 'application/json', 'X-Assimilis-Session': 'account'},
   ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  if (response.status === 401) {location.replace('/assimilis-login'); throw Error('Please sign in again.');}
  let data = {}; try {data = await response.json();} catch {}
  if (!response.ok) {const error = Error(typeof data.error === 'string' ? data.error : 'Request failed (' + response.status + ').'); error.status = response.status; throw error;}
  return data;
 }
 function fileDownload(name, cls) {
  const b = button(name, cls); b.dataset.filename = name;
  b.onclick = async () => {
   b.disabled = true;
   try {
    const response = await fetch(base + 'assimilis/agent/files/' + encodeURIComponent(name), {credentials:'same-origin',cache:'no-store',headers:{'X-Assimilis-Session':'account'}});
    if (response.status === 401) {location.replace('/assimilis-login'); throw Error('Please sign in again.');}
    if (!response.ok) throw Error('File download failed (' + response.status + ').');
    const url = URL.createObjectURL(await response.blob());
    const a = el('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
   } catch (error) {report(error);} finally {b.disabled = false;}
  };
  return b;
 }
 function report(error) {$('error').textContent = error?.message || String(error); setTimeout(() => {$('error').textContent = '';}, 8000);}

 // ---- Navigation ----
 const loaders = {chat: () => loadChat(true), connect: loadConnect, tools: loadTools, mcp: renderMcp, schedules: loadSchedules, payments: renderPayments, model: renderModel, settings: () => {}};
 const menu = $('dashboard-menu');
 function closeMenu() {document.body.classList.remove('menu-open'); menu.setAttribute('aria-expanded', 'false'); $('dashboard-dismiss').hidden = true;}
 menu.onclick = () => {const open = !document.body.classList.contains('menu-open'); document.body.classList.toggle('menu-open', open); menu.setAttribute('aria-expanded', String(open)); $('dashboard-dismiss').hidden = !open;};
 $('dashboard-dismiss').onclick = closeMenu;
 document.addEventListener('keydown', event => {if (event.key === 'Escape') closeMenu();});
 $('dashboard-refresh').onclick = () => loadChat(true);
 $('dashboard-conversation').onclick = () => show('chat');
 $('dashboard-model').onclick = () => show('model');
 $('dashboard-mcp').onclick = () => show('mcp');
 $('dashboard-settings-actions').onclick = event => {const b = event.target.closest('[data-view]'); if (b) show(b.dataset.view);};
 $('dashboard-signout').onclick = async () => {try {await api('logout', 'POST', {}); location.replace('/assimilis-login');} catch (error) {report(error);}};
 function closeFiles() {document.body.classList.remove('files-open'); $('dashboard-files').setAttribute('aria-expanded', 'false');}
 $('dashboard-files').onclick = () => {const open = !document.body.classList.contains('files-open'); document.body.classList.toggle('files-open', open); $('dashboard-files').setAttribute('aria-expanded', String(open));};
 $('workspace-close').onclick = closeFiles;
 $('conversation-search').addEventListener('input', () => {if (document.body.dataset.view !== 'chat') show('chat', {keepNavigation:true}); else renderChat();});
 function show(view, {keepNavigation = false} = {}) {
  if (!loaders[view]) view = 'chat';
  document.body.dataset.view = view;
  for (const b of document.querySelectorAll('#nav [data-view]')) {if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');}
  try {sessionStorage.setItem('assimilis.view', view); history.replaceState(null, '', '#' + view);} catch {}
  if (!keepNavigation) closeMenu();
  Promise.resolve(loaders[view]()).catch(report);
 }
 $('nav').addEventListener('click', event => {const b = event.target.closest('[data-view]'); if (b) show(b.dataset.view);});

 // ---- Chat ----
 async function loadChat(full = false) {
  try {
   if (full) {messages = []; cursor = 0;}
   const data = await api('assimilis/agent/messages?after=' + cursor);
   if (data.messages.length) {messages.push(...data.messages); cursor = data.messages[data.messages.length - 1].seq;}
   waiting = messages.length > 0 && messages[messages.length - 1].role === 'user';
   renderChat();
  } catch (error) {report(error);}
  clearTimeout(timer); if (waiting && document.body.dataset.view === 'chat') timer = setTimeout(() => loadChat(), 2500);
 }
 const MEMORY_LABELS = {retrieval: 'Retrieving', compacting: 'Compacting', merging: 'Merging', verification: 'Verifying', assimilating: 'Assimilating', thinking: 'Thinking', forgetting: 'Forgetting'};
 function memorySteps(steps, extra = '') {
  const box = el('details', undefined, 'memory-steps ' + extra);
  const stages = [...new Set(steps.map(step => MEMORY_LABELS[step.stage] || step.stage))];
  const summary = el('summary'); summary.append(el('span', 'Memory', 'memory-steps-title'), ' ' + stages.join(' · '));
  const list = el('ol');
  for (const step of steps) {const item = el('li'); item.dataset.stage = step.stage; item.append(el('strong', MEMORY_LABELS[step.stage] || step.stage), ' ' + step.message); list.append(item);}
  const link = el('a', 'Open memory ↗'); link.href = '/wahgwan#memory'; link.target = '_blank'; link.rel = 'noopener';
  box.append(summary, list, link);
  return box;
 }
 function renderChat() {
  const log = $('agent-log'); const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80; log.replaceChildren();
  if (!messages.length) {
   const hello = el('div', undefined, 'empty'); hello.append(el('strong', 'Try:'));
   for (const idea of ['Make a spreadsheet of my spending from Gmail receipts this month', 'Write a one-page proposal as a Word document', 'Make a 5-slide presentation about my business',
     'Draw a diagram of how my sales process works', 'Create a flyer image for Saturday’s class', 'Read this PDF and summarise it', 'Every Monday at 9:00, email me last week’s sales summary']) {
    const chip = button(idea, 'chip'); chip.onclick = () => {$('agent-text').value = idea; $('agent-text').focus();}; hello.append(chip);
   }
   log.append(hello);
  }
  const query = $('conversation-search').value.trim().toLocaleLowerCase();
  const visible = messages.filter(m => !query || String(m.text).toLocaleLowerCase().includes(query));
  if (query && !visible.length) log.append(el('p', 'No matching messages.', 'muted'));
  for (const m of visible) {
   const bubble = el('div', undefined, 'message ' + (m.role === 'user' ? 'out' : 'in'));
   if (m.role !== 'user' && (m.memory || []).length) bubble.append(memorySteps(m.memory));
   bubble.append(el('div', m.text, 'text'));
   for (const name of m.files || []) bubble.append(fileDownload(name, 'file'));
   log.append(bubble);
   // What the memory did for this question, shown in the thinking area under it.
   if (m.role === 'user' && (m.memory || []).some(step => step.stage === 'assimilating' || step.stage === 'compacting')) log.append(memorySteps(m.memory, 'thinking-memory'));
  }
  const files = $('workspace-files'); files.replaceChildren();
  for (const name of new Set(messages.flatMap(m => m.files || []))) files.append(fileDownload(name, 'workspace-file'));
  if (!files.childElementCount) files.append(el('p', 'No files yet. Ask Assimilis to create a document, spreadsheet or presentation.', 'muted'));
  $('conversation-preview').textContent = messages.length ? String(messages[messages.length - 1].text).slice(0, 80) : 'Your ongoing conversation';
  if (waiting) log.append(el('div', 'Assimilis is working on it…', 'thinking'));
  if (atBottom || waiting) log.scrollTop = log.scrollHeight;
  $('agent-send').disabled = waiting;
  const ready = settings && settings.enabled && settings.provider && settings.model;
  $('agent-note').textContent = user && user.role === 'developer' ? 'Your owner agent, same as your WhatsApp: commands and code changes wait for your approval in Wha Gwan → Requests.'
   : !settings ? '' : !settings.enabled ? 'Assimilis is switched off for this workspace by an administrator.'
   : !ready ? 'First choose an AI model: AI model → sign in with ChatGPT or save an API key.' : 'Runs on ' + (settings.provider === 'chatgpt' ? 'your ChatGPT subscription' : 'your own ' + settings.provider + ' key') + ' · ' + settings.model;
 }
 $('agent-form').addEventListener('submit', async event => {
  event.preventDefault(); const text = $('agent-text').value.trim(); if (!text || waiting) return;
  try {await api('assimilis/agent/messages', 'POST', {text}); $('agent-text').value = ''; await loadChat();}
  catch (error) {
   if (error.status === 400) $('agent-note').textContent = 'Choose an AI model first (AI model). Nothing was sent.';
   else if (error.status === 403) $('agent-note').textContent = 'Assimilis is switched off for this workspace by an administrator.';
   else report(error);
  }
 });
 $('agent-text').addEventListener('keydown', event => {if (event.key === 'Enter' && !event.shiftKey) {event.preventDefault(); $('agent-form').requestSubmit();}});

 // ---- Connect: ChatGPT, Google, Google Bridge, and the full integrations map ----
 const STATE = {live: 'Live', ready: 'Ready', admin: 'Admin', planned: 'Planned'};
 async function loadConnect() {
  renderChatGPT(); renderGoogle(); renderBridge(); renderClawLink();
  try {
   const {integrations} = await api('assimilis/agent/integrations');
   const box = $('integrations'); box.replaceChildren();
   const groups = [...new Set(integrations.map(i => i.group))];
   for (const group of groups) {
    const section = el('section', undefined, 'group'); section.append(el('h2', group));
    const grid = el('div', undefined, 'tiles');
    for (const item of integrations.filter(i => i.group === group)) {
     const tile = el('article', undefined, 'tile'); tile.dataset.integration = item.id;
     const head = el('div', undefined, 'tile-head'); head.append(el('strong', item.name), el('span', STATE[item.state], 'badge ' + item.state)); tile.append(head);
     const how = {key: 'Save its key in Tools and keys.', bridge: 'Set up below in Google Bridge.', model: 'Save its API key in AI model.', google: 'Use Connect Google above.',
      chatgpt: 'Use Sign in with ChatGPT above.', clawlink: 'Use Connect ClawLink below.', connection: item.state === 'admin' ? 'Ask your administrator to switch on app connections.' : 'Ask Assimilis: “connect my ' + item.name.split(' ')[0] + '” and open the link it gives you.',
      payments: 'Add your links in Payments.', whatsapp: 'Link a phone in Wha Gwan.', builtin: 'Built in.', planned: ''}[item.how];
     if (item.note) tile.append(el('p', item.note, 'muted')); if (how && item.state !== 'live') tile.append(el('p', how, 'hint'));
     grid.append(tile);
    }
    section.append(grid); box.append(section);
   }
  } catch (error) {report(error);}
 }
 async function renderChatGPT() {
  const card = $('chatgpt-card'); card.replaceChildren(el('h2', 'ChatGPT subscription'));
  try {
   const {chatgpt} = await api('assimilis/agent/chatgpt');
   card.append(el('p', chatgpt.connected ? 'Connected. Choose “ChatGPT (your subscription)” in AI model.' : chatgpt.waiting ? 'Waiting for you to finish signing in…' : 'Use your ChatGPT Plus or Pro plan as Assimilis’s brain. No API key needed.', 'muted'));
   const go = button(chatgpt.connected ? 'Disconnect ChatGPT' : 'Sign in with ChatGPT', chatgpt.connected ? '' : 'primary'); go.id = 'chatgpt-button';
   go.onclick = async () => {try {
    if (chatgpt.connected) {await api('assimilis/agent/chatgpt/disconnect', 'POST', {}); return renderChatGPT();}
    go.disabled = true; go.textContent = 'Starting…';
    const {chatgpt: started} = await api('assimilis/agent/chatgpt/start', 'POST', {});
    $('code-url').textContent = started.url; $('code-url').href = started.url; $('code-value').textContent = started.user_code; $('code-dialog').showModal(); renderChatGPT();
   } catch (error) {report(error); renderChatGPT();}};
   card.append(go);
  } catch (error) {card.append(el('p', error.status === 404 ? 'Not available.' : 'Assimilis is offline right now.', 'muted'));}
 }
 async function renderClawLink(link) {
  const card = $('clawlink-card'); card.replaceChildren(el('h2', 'ClawLink: 1,000+ apps'));
  try {
   const {clawlink} = await api('assimilis/agent/clawlink');
   if (clawlink.connected) {
    card.append(el('p', 'Connected. Add apps (Slack, Notion, Stripe, HubSpot, …) on your ClawLink dashboard, or ask Assimilis: “connect my Slack”.', 'ok'));
    const dash = el('a', 'Open ClawLink dashboard'); dash.href = 'https://claw-link.dev/dashboard'; dash.target = '_blank'; dash.rel = 'noopener';
    const off = button('Disconnect ClawLink'); off.onclick = async () => {try {await api('assimilis/agent/clawlink/disconnect', 'POST', {}); renderClawLink();} catch (error) {report(error);}};
    card.append(dash, ' ', off); return;
   }
   card.append(el('p', 'Lets Assimilis use your own apps through your ClawLink account. ClawLink keeps the app logins; you need an account at claw-link.dev (7-day free trial, then from US$6 a month).', 'muted'));
   if (link) {
    const open = el('a', 'Open the approval link'); open.href = link; open.target = '_blank'; open.rel = 'noopener'; open.id = 'clawlink-link'; open.className = 'code-line';
    const done = button('I approved it', 'primary'); done.id = 'clawlink-finish';
    done.onclick = async () => {try {
     done.disabled = true; const {clawlink: result} = await api('assimilis/agent/clawlink/finish', 'POST', {});
     if (result.connected) return renderClawLink();
     report(Error(result.error || 'Not approved yet.')); done.disabled = false;
    } catch (error) {report(error); done.disabled = false;}};
    card.append(el('p', '1. Open the link and approve (sign in to ClawLink if asked). 2. Come back and press I approved it.', 'hint'), open, ' ', done); return;
   }
   const go = button('Connect ClawLink', 'primary'); go.id = 'clawlink-begin';
   go.onclick = async () => {try {
    go.disabled = true; go.textContent = 'Starting…';
    const {clawlink: started} = await api('assimilis/agent/clawlink/begin', 'POST', {});
    renderClawLink(started.url);
   } catch (error) {report(error); renderClawLink();}};
   card.append(go);
  } catch (error) {card.append(el('p', error.status === 404 ? 'Not available.' : 'Assimilis is offline right now.', 'muted'));}
 }
 $('code-close').onclick = () => $('code-dialog').close();
 async function renderGoogle() {
  const card = $('google-card'); card.replaceChildren(el('h2', 'Google sign-in'));
  try {
   const {google} = await api('assimilis/agent/google');
   if (!google.configured) {card.append(el('p', 'Your administrator has not set up Google sign-in yet. Google Bridge below works without it.', 'muted')); return;}
   const names = {files: 'Docs, Sheets and Slides Assimilis makes', documents: 'all your Docs, Sheets and Slides', gmail: 'Gmail (read and send)', calendar: 'Calendar'};
   card.append(el('p', google.connected ? 'Connected: ' + (google.parts.map(p => names[p]).join(', ') || 'your Google files') + '.' : 'Choose what Assimilis may use.', 'muted'));
   const parts = el('div', undefined, 'checks');
   for (const part of ['documents', 'gmail', 'calendar']) {const l = el('label'); const c = el('input'); c.type = 'checkbox'; c.dataset.part = part; c.checked = google.parts.includes(part); l.append(c, ' ' + names[part]); parts.append(l);}
   card.append(parts, el('p', 'Gmail and Calendar show Google’s “unverified app” screen: choose Advanced, then continue.', 'hint'));
   const go = button(google.connected ? 'Update access' : 'Connect Google', 'primary'); go.id = 'google-button';
   go.onclick = async () => {try {
    const chosen = ['files', ...[...parts.querySelectorAll('input:checked')].map(i => i.dataset.part)];
    const {authorization_url} = await api('assimilis/agent/google/start', 'POST', {parts: chosen}); const url = new URL(authorization_url);
    if (url.origin !== 'https://accounts.google.com') throw Error('Unexpected sign-in address.');
    sessionStorage.setItem('wahgwan.oauth.context', JSON.stringify({flow: 'assimilis-google', principal_id: user.id})); location.assign(url.href);
   } catch (error) {report(error);}};
   card.append(go);
   if (google.connected) {const off = button('Disconnect'); off.onclick = async () => {try {await api('assimilis/agent/google/disconnect', 'POST', {}); renderGoogle();} catch (error) {report(error);}}; card.append(off);}
  } catch (error) {card.append(el('p', 'Assimilis is offline right now.', 'muted'));}
 }
 // Made once per page load, so showing the card again never changes a secret already copied into a script.
 const bridgeSecret = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
 function scriptSecret(text) {
  // Accepts the bare secret or the whole `const SECRET = '…';` line from Apps Script.
  const value = (text.match(/['"]([^'"]*)['"]/)?.[1] ?? text).trim();
  if (value && value.length < 24) throw Error('That secret is too short: copy all the text between the quotes on the SECRET line.');
  return value;
 }
 async function renderBridge() {
  const card = $('bridge-card'); card.replaceChildren(el('h2', 'Google Bridge: Gmail, Sheets, Docs, Slides, Drive and Calendar'));
  card.append(el('p', 'A small script in your own Google account that only your Assimilis can call. No Google review and no limits on users: it runs as you.', 'muted'));
  let saved = new Set(); try {saved = new Set((await api('assimilis/agent/tool-keys')).tool_keys.filter(k => k.saved).map(k => k.name));} catch {}
  if (saved.has('GOOGLE_BRIDGE_URL') && saved.has('GOOGLE_BRIDGE_TOKEN')) {
   card.append(el('p', 'Connected. Try: “Make a Google Sheet of my spending from Gmail receipts this month.”', 'ok'));
   const change = el('form'); change.id = 'bridge-change';
   change.append(el('p', 'Changed something in Apps Script? Save only what changed: the rest stays as it is.', 'muted'));
   const url = field(change, 'New Web app URL (optional)', 'bridge-new-url'); url.placeholder = 'https://script.google.com/macros/s/…/exec'; url.pattern = 'https://script\\.google\\.com/.+';
   const secret = field(change, 'Secret from your script (optional): the text between the quotes on the SECRET line', 'bridge-secret');
   const save = el('button', 'Save', 'primary'); save.type = 'submit'; change.append(save);
   change.onsubmit = async event => {event.preventDefault(); try {
    const keys = {GOOGLE_BRIDGE_URL: url.value.trim(), GOOGLE_BRIDGE_TOKEN: scriptSecret(secret.value)};
    if (!keys.GOOGLE_BRIDGE_URL && !keys.GOOGLE_BRIDGE_TOKEN) throw Error('Paste a new URL, the secret from your script, or both.');
    for (const [name, key] of Object.entries(keys)) if (key) await api('assimilis/agent/tool-keys', 'POST', {name, key});
    renderBridge();
   } catch (error) {report(error);}};
   const off = button('Disconnect Google Bridge'); off.onclick = async () => {try {for (const k of ['GOOGLE_BRIDGE_URL', 'GOOGLE_BRIDGE_TOKEN']) await api('assimilis/agent/tool-keys/' + k, 'DELETE', {}); renderBridge();} catch (error) {report(error);}};
   card.append(change, off); return;
  }
  const secret = bridgeSecret;
  const steps = el('ol', undefined, 'steps');
  for (const step of ['Open script.google.com while signed in to your Google account and press New project.', 'Delete what is there, press Copy script below, and paste it in. Press Save.',
   'Press Deploy → New deployment → type Web app. Execute as: Me. Who has access: Anyone. Press Deploy and allow access (choose Advanced → Go to project if Google warns you: it is your own script).',
   'Copy the Web app URL (it ends in /exec), paste it below and press Connect.']) steps.append(el('li', step));
  card.append(steps);
  const copy = button('Copy script', 'primary'); copy.id = 'bridge-copy';
  copy.onclick = async () => {try {const code = (await (await fetch('/assimilis-google-bridge.gs', {cache: 'no-store'})).text()).replace('PASTE-YOUR-SECRET-HERE', secret);
   await navigator.clipboard.writeText(code); copy.textContent = 'Copied: now paste it in Apps Script';} catch {copy.textContent = 'Copy failed: open the script link below';}};
  const raw = el('a', 'View script'); raw.href = '/assimilis-google-bridge.gs'; raw.target = '_blank'; raw.rel = 'noopener';
  card.append(copy, ' ', raw, el('p', 'Your secret is already inside the copied script. If you view it instead, replace PASTE-YOUR-SECRET-HERE with: ' + secret, 'hint code-line'));
  const form = el('form'); form.id = 'bridge-form';
  const url = field(form, 'Web app URL', 'bridge-url'); url.placeholder = 'https://script.google.com/macros/s/…/exec'; url.required = true; url.pattern = 'https://script\\.google\\.com/.+';
  const own = field(form, 'Script already set up? Paste its secret here instead (optional)', 'bridge-own-secret');
  const go = el('button', 'Connect', 'primary'); go.type = 'submit'; form.append(go);
  form.onsubmit = async event => {event.preventDefault(); try {
   const token = scriptSecret(own.value) || secret;
   await api('assimilis/agent/tool-keys', 'POST', {name: 'GOOGLE_BRIDGE_URL', key: url.value.trim()});
   await api('assimilis/agent/tool-keys', 'POST', {name: 'GOOGLE_BRIDGE_TOKEN', key: token}); renderBridge();
  } catch (error) {report(error);}};
  card.append(form);
 }

 // ---- Tools and keys ----
 async function loadTools() {
  const box = $('tools');
  try {
   const {tool_keys} = await api('assimilis/agent/tool-keys'); box.replaceChildren();
   const list = el('div', undefined, 'rows'); list.id = 'tool-list';
   for (const tool of tool_keys.filter(t => !t.name.startsWith('GOOGLE_BRIDGE'))) {
    const row = el('article', undefined, 'row'); row.dataset.tool = tool.name;
    const info = el('div'); info.append(el('strong', tool.label), el('small', ' ' + tool.use, 'muted'));
    if (tool.url) {const a = el('a', 'Get a key'); a.href = tool.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; info.append(' · ', a);}
    row.append(info);
    if (tool.saved) {const off = button('Remove'); off.onclick = async () => {try {await api('assimilis/agent/tool-keys/' + encodeURIComponent(tool.name), 'DELETE', {}); loadTools();} catch (error) {report(error);}}; row.append(el('span', 'Saved', 'badge live'), off);}
    else {
     const input = el('input'); input.type = 'password'; input.autocomplete = 'new-password'; input.placeholder = tool.name; input.setAttribute('aria-label', tool.label + ' key'); input.setAttribute('data-lpignore', 'true');
     const save = button('Save'); save.onclick = async () => {const key = input.value.trim(); if (!key) return; try {await api('assimilis/agent/tool-keys', 'POST', {name: tool.name, key}); input.value = ''; loadTools();} catch (error) {input.value = ''; report(error);}};
     row.append(input, save);
    }
    list.append(row);
   }
   box.append(list);
   const custom = el('form', undefined, 'inline-form'); custom.id = 'tool-custom';
   const name = field(custom, 'Key for your own MCP server (name starts with MCP_)', 'tool-custom-name'); name.placeholder = 'MCP_NOTES'; name.pattern = 'MCP_[A-Z0-9_]{1,40}'; name.required = true;
   const value = field(custom, 'Value', 'tool-custom-value'); value.type = 'password'; value.autocomplete = 'new-password'; value.required = true;
   const add = el('button', 'Save key'); add.type = 'submit'; custom.append(add);
   custom.onsubmit = async event => {event.preventDefault(); try {await api('assimilis/agent/tool-keys', 'POST', {name: name.value.trim(), key: value.value.trim()}); value.value = ''; name.value = ''; loadTools();} catch (error) {value.value = ''; report(error);}};
   box.append(custom);
  } catch (error) {report(error);}
 }

 // ---- MCP servers ----
 async function saveSettings(change) {const data = await api('assimilis/agent/settings', 'POST', change); settings = data.settings; return settings;}
 function renderMcp() {
  const box = $('mcp'); if (!settings) return; box.replaceChildren();
  const servers = Object.assign({}, settings.mcp_servers || {});
  if (!(settings.toolsets || []).includes('mcp')) box.append(el('p', 'MCP is switched off for this workspace by an administrator.', 'hint'));
  const list = el('div', undefined, 'rows'); list.id = 'mcp-list';
  const save = async next => {try {await saveSettings({mcp_servers: next}); renderMcp();} catch (error) {report(error);}};
  for (const [name, server] of Object.entries(servers)) {
   const row = el('article', undefined, 'row'); row.append(el('div', undefined)); row.firstChild.append(el('strong', name), el('small', ' ' + (server.url || 'npm ' + server.npm + ' ' + (server.args || []).join(' ')), 'muted'));
   const del = button('Remove'); del.onclick = () => {const next = Object.assign({}, servers); delete next[name]; save(next);}; row.append(del); list.append(row);
  }
  if (!Object.keys(servers).length) list.append(el('p', 'No MCP servers yet. Examples: an online server from your tools provider, or the npm package @modelcontextprotocol/server-everything to try it.', 'muted'));
  box.append(list);
  const form = el('form', undefined, 'inline-form'); form.id = 'mcp-form';
  const name = field(form, 'Name', 'mcp-name'); name.pattern = '[a-z0-9][a-z0-9_-]{0,31}'; name.placeholder = 'notes'; name.required = true;
  const kind = field(form, 'Type', 'mcp-kind', 'select'); option(kind, 'url', 'Online server (https)'); option(kind, 'npm', 'npm package');
  const target = field(form, 'Address or package', 'mcp-target'); target.required = true;
  const extra = field(form, 'Header (optional, e.g. Authorization: Bearer ${MCP_NOTES})', 'mcp-extra');
  kind.onchange = () => {form.querySelector('label[for=mcp-extra]').textContent = kind.value === 'url' ? 'Header (optional, e.g. Authorization: Bearer ${MCP_NOTES})' : 'Arguments (optional, separated by spaces)';};
  const add = el('button', 'Add MCP server', 'primary'); add.type = 'submit'; form.append(add);
  form.onsubmit = event => {event.preventDefault(); const next = Object.assign({}, servers); let server;
   if (kind.value === 'url') {server = {url: target.value.trim()}; const h = extra.value.trim(); if (h) {const i = h.indexOf(':'); if (i < 1) return report(Error('Write the header as Name: value')); server.headers = {[h.slice(0, i).trim()]: h.slice(i + 1).trim()};}}
   else {server = {npm: target.value.trim()}; const a = extra.value.trim(); if (a) server.args = a.split(/\s+/);}
   next[name.value.trim()] = server; save(next);};
  box.append(form);
 }

 // ---- Schedules ----
 const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
 async function loadSchedules() {
  const box = $('schedules');
  try {
   const {schedules} = await api('assimilis/agent/schedules'); box.replaceChildren();
   const list = el('div', undefined, 'rows'); list.id = 'schedule-list';
   for (const item of schedules) {
    const when = item.when.type === 'daily' ? 'Every day at ' + item.when.time : item.when.type === 'weekly' ? 'Every ' + weekdays[item.when.weekday] + ' at ' + item.when.time : 'Once on ' + item.when.date + ' at ' + item.when.time;
    const row = el('article', undefined, 'row'); const info = el('div'); info.append(el('strong', when), el('small', ' ' + (item.kind === 'agent' ? 'Ask Assimilis: ' + item.prompt : 'Send to ' + item.to + ': ' + item.text), 'muted'),
     el('small', ' · ' + (item.enabled && item.next_run ? 'Next: ' + new Date(item.next_run * 1000).toLocaleString() : 'Finished'), 'muted'));
    const del = button('Delete'); del.className = 'delete-schedule'; del.onclick = async () => {try {await api('assimilis/agent/schedules/' + encodeURIComponent(item.id) + '/delete', 'POST', {}); loadSchedules();} catch (error) {report(error);}};
    row.append(info, del); list.append(row);
   }
   if (!schedules.length) list.append(el('p', 'No schedules yet. For example: every weekday at 09:00, “Email me a summary of yesterday’s sales”.', 'muted'));
   box.append(list);
   const form = el('form', undefined, 'inline-form'); form.id = 'schedule-form';
   const kind = field(form, 'What', 'schedule-kind', 'select'); option(kind, 'agent', 'Ask Assimilis to do something'); option(kind, 'message', 'Send a WhatsApp message');
   const repeat = field(form, 'When', 'schedule-repeat', 'select'); option(repeat, 'daily', 'Every day'); option(repeat, 'weekly', 'Every week'); option(repeat, 'once', 'Once');
   const weekday = field(form, 'Weekday', 'schedule-weekday', 'select'); weekdays.forEach((d, i) => option(weekday, String(i), d));
   const date = field(form, 'Date', 'schedule-date'); date.type = 'date';
   const at = field(form, 'Time (your local time)', 'schedule-time'); at.type = 'time'; at.value = '09:00'; at.required = true;
   const prompt = field(form, 'What should Assimilis do?', 'schedule-prompt', 'textarea'); prompt.maxLength = 4000;
   const to = field(form, 'Send to (someone already in your chats, +country code)', 'schedule-to'); to.inputMode = 'tel';
   const text = field(form, 'Message', 'schedule-text', 'textarea'); text.maxLength = 4096;
   const wl = el('label'); const whatsapp = el('input'); whatsapp.type = 'checkbox'; whatsapp.id = 'schedule-whatsapp'; wl.append(whatsapp, ' Also send the result to my WhatsApp'); form.append(wl);
   const sync = () => {const agent = kind.value === 'agent';
    for (const [node, visible] of [[prompt, agent], [to, !agent], [text, !agent], [whatsapp, agent], [weekday, repeat.value === 'weekly'], [date, repeat.value === 'once']]) {
     node.hidden = !visible; const label = form.querySelector('label[for=' + node.id + ']') || node.parentElement; if (label && label !== form) label.hidden = !visible;}
    prompt.required = agent; to.required = !agent; text.required = !agent; date.required = repeat.value === 'once';};
   kind.onchange = sync; repeat.onchange = sync; sync();
   const add = el('button', 'Add schedule', 'primary'); add.type = 'submit'; form.append(add);
   form.onsubmit = async event => {event.preventDefault();
    const when = {type: repeat.value, time: at.value}; if (repeat.value === 'weekly') when.weekday = Number(weekday.value); if (repeat.value === 'once') when.date = date.value;
    const body = kind.value === 'agent' ? {kind: 'agent', when, prompt: prompt.value.trim(), deliver: whatsapp.checked ? ['chat', 'whatsapp'] : ['chat']} : {kind: 'message', when, to: to.value.trim(), text: text.value.trim()};
    body.offset_minutes = -new Date().getTimezoneOffset();
    try {await api('assimilis/agent/schedules', 'POST', body); loadSchedules();} catch (error) {report(error);}};
   box.append(form);
  } catch (error) {report(error);}
 }

 // ---- Payments ----
 let paymentMethods = {wipay: 'WiPay (cards, Caribbean)', lynk: 'Lynk (Jamaica)', paypal: 'PayPal', stripe: 'Stripe payment link', fygaro: 'Fygaro', bank: 'Bank transfer', cash: 'Cash or in person', other: 'Other'};
 function renderPayments() {
  const box = $('payments'); if (!settings) return; box.replaceChildren();
  const options = [...(settings.payments || [])];
  const list = el('div', undefined, 'rows'); list.id = 'payment-list';
  const save = async next => {try {await saveSettings({payments: next}); renderPayments();} catch (error) {report(error);}};
  options.forEach((o, i) => {
   const row = el('article', undefined, 'row'); const info = el('div'); info.append(el('strong', o.label), el('small', ' ' + [o.link, o.details].filter(Boolean).join(' · '), 'muted'));
   const del = button('Remove'); del.onclick = () => save(options.filter((_, j) => j !== i)); row.append(info, del); list.append(row);
  });
  if (!options.length) list.append(el('p', 'No payment options yet. In Jamaica, WiPay takes cards, Lynk is the most used wallet, and PayPal covers buyers abroad.', 'muted'));
  box.append(list);
  const form = el('form', undefined, 'inline-form'); form.id = 'payment-form';
  const method = field(form, 'Method', 'payment-method', 'select'); for (const [k, v] of Object.entries(paymentMethods)) option(method, k, v);
  const label = field(form, 'Name customers see (optional)', 'payment-label'); label.maxLength = 60;
  const link = field(form, 'Payment link (https://…)', 'payment-link'); link.placeholder = 'https://…';
  const details = field(form, 'Or instructions (e.g. Lynk handle, bank account)', 'payment-details', 'textarea'); details.maxLength = 400;
  const add = el('button', 'Add payment option', 'primary'); add.type = 'submit'; form.append(add);
  form.onsubmit = event => {event.preventDefault(); save([...options, {method: method.value, label: label.value.trim() || paymentMethods[method.value], link: link.value.trim(), details: details.value.trim()}]);};
  box.append(form);
 }

 // ---- AI model ----
 const PROVIDERS = [['chatgpt', 'ChatGPT (your subscription)'], ['openai', 'OpenAI'], ['anthropic', 'Anthropic (Claude)'], ['gemini', 'Google Gemini'], ['openrouter', 'OpenRouter']];
 const SUGGEST = {chatgpt: 'gpt-6.1-sol', openai: 'gpt-4.1-mini', anthropic: 'claude-sonnet-5-5', gemini: 'gemini-3.5-flash', openrouter: 'openai/gpt-4.1-mini'};
 async function renderModel() {
  const box = $('model'); if (!settings) return; box.replaceChildren();
  let saved = []; try {saved = (await api('credentials')).credentials.map(c => c.provider);} catch {}
  const form = el('form', undefined, 'inline-form'); form.id = 'model-form';
  const provider = field(form, 'Provider', 'agent-provider', 'select'); option(provider, '', 'Choose…'); for (const [v, l] of PROVIDERS) option(provider, v, l + (v !== 'chatgpt' && saved.includes(v) ? ' · key saved' : '')); provider.value = settings.provider || '';
  const model = field(form, 'Model', 'agent-model'); model.value = settings.model || ''; model.placeholder = 'for example ' + (SUGGEST[provider.value] || 'gpt-4.1-mini');
  provider.onchange = () => {model.placeholder = 'for example ' + (SUGGEST[provider.value] || ''); if (!model.value) model.value = SUGGEST[provider.value] || '';};
  const fb = [0, 1].map(i => {const c = (settings.fallbacks || [])[i] || {}; const p = field(form, 'Backup ' + (i + 1) + ' provider (optional)', 'agent-fb-provider-' + i, 'select'); option(p, '', 'None');
   for (const [v, l] of PROVIDERS) option(p, v, l); p.value = c.provider || ''; const m = field(form, 'Backup ' + (i + 1) + ' model', 'agent-fb-model-' + i); m.value = c.model || ''; return [p, m];});
  const save = el('button', 'Save', 'primary'); save.type = 'submit'; save.id = 'agent-save'; form.append(save);
  form.onsubmit = async event => {event.preventDefault(); try {
   await saveSettings({provider: provider.value || null, model: model.value.trim(), fallbacks: fb.filter(([p, m]) => p.value && m.value.trim()).map(([p, m]) => ({provider: p.value, model: m.value.trim()}))});
   $('agent-note').textContent = ''; renderModel(); renderChat();
  } catch (error) {report(error);}};
  box.append(form, el('h2', 'API keys'));
  // Keys live in Wha Gwan (AI model), where each provider can hold several labelled keys.
  const keys = el('div', undefined, 'rows'); keys.id = 'model-keys';
  for (const [v, l] of PROVIDERS.slice(1)) {
   const row = el('article', undefined, 'row'); row.append(el('strong', l), el('span', saved.includes(v) ? 'Key in use' : 'No key', 'badge' + (saved.includes(v) ? ' live' : '')));
   keys.append(row);
  }
  const manage = el('a', 'Manage keys in Wha Gwan →', 'primary-link'); manage.id = 'model-keys-link'; manage.href = '/wahgwan#ai';
  box.append(keys, manage, el('p', 'Add several keys per provider, label them and switch which one is in use. ChatGPT needs no key: sign in under Connect.', 'muted'));
 }

 // ---- Quick chat: move one live composer; never clone handlers ----
 const chatContent = $('chat-content'), quickDialog = $('quick-chat-dialog');
 $('quick-chat-open').onclick = () => {
  $('quick-chat-slot').append(chatContent); quickDialog.showModal(); $('agent-text').focus();
  loadChat();
 };
 $('quick-chat-close').onclick = () => quickDialog.close();
 quickDialog.addEventListener('close', () => {$('chat-home').append(chatContent); $('quick-chat-open').focus();});
 quickDialog.addEventListener('click', event => {
  const r = quickDialog.getBoundingClientRect();
  if (event.target === quickDialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) quickDialog.close();
 });

 // ---- Start ----
 (async () => {
  try {
   const data = await api('me'); user = data.user;
   if (!user || !['developer', 'admin', 'client'].includes(user.role)) {location.replace('/wahgwan'); return;}
   $('who').textContent = user.username + (user.tenant_id ? ' · ' + user.tenant_id : '');
   $('account-status').textContent = user.status || user.role;
   $('dashboard-account').textContent = user.username;
   $('dashboard-role').textContent = user.status || user.role;
   $('dashboard-tenant').textContent = user.tenant_id || 'Personal workspace';
   $('dashboard-scope').textContent = user.tenant_id ? 'Business · ' + user.tenant_id : 'Private workspace';
   $('creator-link').hidden = user.role !== 'developer';
   // HES link only when the server confirms HES for this account (403 = refused role, 404 = not switched on).
   api('hes/status').then(() => {$('hes-link').hidden = false;}, () => {});
   settings =(await api('assimilis/agent/settings')).settings;
   try {const {payment_methods} = await api('assimilis/agent/integrations'); if (payment_methods) paymentMethods = payment_methods;} catch {}
   document.body.dataset.ready = 'true';
   let view = location.hash.slice(1); if (!loaders[view]) {view = 'chat'; try {view = sessionStorage.getItem('assimilis.view') || 'chat';} catch {}}
   show(view);
  } catch (error) {report(error); document.body.dataset.ready = 'true';}
 })();
})();
