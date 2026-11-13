/**
 * Assimilis WebUI brand layer (on hermes-webui, MIT)
 *
 * Implements:
 * - Assimilis brand heading + "agent" submark
 * - Tools menu: assimilated apps, status driven by static/assimilis-tools.json (mirrors ASSIMILATION_QUEUE.md)
 * - Accessible Advanced toggle (click + Enter/Space keyboard support)
 * - Safe non-invasive preservation of native Hermes WebUI behaviors
 */
(function() {
  'use strict';

  // 1. Brand identity
  window._botName = 'Assimilis';

  function applyBrandIdentity() {
    window._botName = 'Assimilis';

    // Document title
    if (!document.title || document.title === 'Hermes' || document.title.includes('Hermes')) {
      document.title = 'Assimilis';
    }

    // Top titlebar
    const titleEl = document.getElementById('appTitlebarTitle');
    if (titleEl && (titleEl.textContent === 'Hermes' || titleEl.textContent === 'Chat' || !titleEl.textContent.trim())) {
      // Only show the product name when no session title is loaded
      const hasActiveSession = typeof S !== 'undefined' && S && S.session && S.session.title;
      if (!hasActiveSession) {
        titleEl.textContent = 'Assimilis';
      }
    }

    // Message input placeholder
    const msg = document.getElementById('msg');
    if (msg && (!msg.placeholder || msg.placeholder.includes('Hermes') || msg.placeholder === 'Message …')) {
      msg.placeholder = 'Message Assimilis…';
    }

    // Sidebar header / logo
    const sidebarH1 = document.querySelector('.sidebar-header h1');
    if (sidebarH1 && (sidebarH1.textContent === 'Hermes' || !sidebarH1.textContent.trim())) {
      sidebarH1.textContent = 'Assimilis';
    }
    const logo = document.querySelector('.sidebar-header .logo');
    if (logo && logo.textContent === 'H') {
      logo.textContent = 'A';
    }
    const topbarTitle = document.getElementById('topbarTitle');
    if (topbarTitle && (topbarTitle.textContent === 'Hermes' || !topbarTitle.textContent.trim())) {
      const hasActiveSession = typeof S !== 'undefined' && S && S.session && S.session.title;
      if (!hasActiveSession) {
        topbarTitle.textContent = 'Assimilis';
      }
    }

    // Ensure submark is present and visible
    let submarkEl = document.getElementById('assimilisSubmark');
    if (!submarkEl && titleEl && titleEl.parentNode) {
      submarkEl = document.createElement('span');
      submarkEl.id = 'assimilisSubmark';
      submarkEl.className = 'app-titlebar-submark';
      submarkEl.textContent = 'agent';
      titleEl.parentNode.insertBefore(submarkEl, titleEl.nextSibling);
    } else if (submarkEl) {
      submarkEl.textContent = 'agent';
      submarkEl.hidden = false;
    }
  }

  // Workspace navigation indexes every native Hermes panel without removing capabilities.
  function initAdvancedControls(){
    const navs=[...document.querySelectorAll('.rail,.sidebar-nav')];
    navs.forEach(n=>n.setAttribute('data-advanced-open','true'));
    let dialog=null,lastAnchor=null;
    const close=()=>{if(dialog){dialog.remove();dialog=null;if(lastAnchor)lastAnchor.focus();}};
    function open(anchor){
      if(dialog){close();return;}lastAnchor=anchor;
      const pop=document.createElement('section');pop.className='as-navigation';pop.setAttribute('role','dialog');pop.setAttribute('aria-modal','true');pop.setAttribute('aria-label','Navigate Assimilis');
      const title=document.createElement('h2');title.textContent='Navigate Assimilis';
      const input=document.createElement('input');input.type='search';input.placeholder='Find chat, sessions, skills, memory, settings…';input.setAttribute('aria-label','Search workspace sections');
      const results=document.createElement('div');results.className='as-navigation-results';
      const entries=[...document.querySelectorAll('.rail [data-panel]')].map(e=>({panel:e.dataset.panel,label:e.getAttribute('aria-label')||e.dataset.panel}));
      const draw=()=>{results.replaceChildren();for(const e of entries.filter(e=>e.label.toLowerCase().includes(input.value.toLowerCase()))){
        const b=document.createElement('button');b.type='button';b.textContent=e.label;b.addEventListener('click',()=>{close();const native=document.querySelector('.rail [data-panel="'+e.panel+'"]');if(native)native.click();});results.appendChild(b);
      }if(!results.children.length)results.textContent='No matching workspace section.';};
      input.addEventListener('input',draw);input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();results.querySelector('button')?.focus();}if(e.key==='Enter')results.querySelector('button')?.click();});draw();
      const back=document.createElement('button');back.type='button';back.textContent='Close navigation · Esc';back.addEventListener('click',close);
      pop.append(title,input,results,back);document.body.appendChild(pop);dialog=pop;input.focus();
      pop.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();close();}
        if(e.key==='Tab'){const controls=[...pop.querySelectorAll('input,button')];if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}}
      });
    }
    document.querySelectorAll('.advanced-toggle').forEach(b=>{
      b.textContent='GO';b.setAttribute('aria-label','Navigate Assimilis');b.setAttribute('aria-haspopup','dialog');b.dataset.tooltip='Navigate · Alt+G';b.addEventListener('click',()=>open(b));
    });
    document.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='g'){e.preventDefault();open(document.querySelector('.advanced-toggle'));}});
  }

  // 3. Wahgwan Tool & Return to Agent Flow
  function initToolNavigation() {
    const returnButtons = document.querySelectorAll('.return-to-agent, [data-return-agent], #btnReturnToAgent');
    returnButtons.forEach(btn => {
      btn.addEventListener('click', function(e) {
        if (typeof window.switchPanel === 'function') {
          e.preventDefault();
          window.switchPanel('chat');
        }
      });
    });

    // If on a tool panel or query param indicates external tool return
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('tool') === 'wahgwan') {
      const returnBar = document.querySelector('.tool-return-bar');
      if (returnBar) returnBar.style.display = 'flex';
    }
  }


  // Tools menu (assimilated apps). Status is data, not decoration: see assimilis-tools.json.
  let toolsPop = null;
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  async function loadTools(){
    try { const r = await fetch('static/assimilis-tools.json', {cache:'no-store'}); if (r.ok) return await r.json(); } catch (e) {}
    return {tools: []};
  }
  function closeTools(){
    if(!toolsPop)return;
    const anchor=toolsPop._anchor;
    toolsPop.remove();toolsPop=null;
    document.querySelectorAll('.as-tools-btn').forEach(b=>b.setAttribute('aria-expanded','false'));
    if(anchor&&anchor.isConnected)anchor.focus();
  }
  async function toggleTools(anchor){
    if(toolsPop){closeTools();return;}
    const data=await loadTools();
    if(toolsPop)return;
    const pop=document.createElement('section');pop.id='assimilisToolsMenu';
    pop.className='as-tools-pop';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Assimilis tools');pop._anchor=anchor;
    const title=document.createElement('h3');title.textContent='Tools of Assimilis';pop.appendChild(title);
    const search=document.createElement('input');search.type='search';search.placeholder='Find a tool…';search.setAttribute('aria-label','Find a tool');pop.appendChild(search);
    const list=document.createElement('div');pop.appendChild(list);
    function render(){
      list.replaceChildren();
      const tools=(data.tools||[]).filter(t=>(t.name+' '+t.desc).toLowerCase().includes(search.value.toLowerCase()));
      for(const t of tools){
        // Registry data cannot select arbitrary globals or script URLs. Native tools use this fixed dispatch table.
        const nativeActions = {
          'system-map': window.AssimilisMemory && (() => window.AssimilisMemory.open()),
          'carmic': window.AssimilisCarmic && (() => window.AssimilisCarmic.open()),
          'chappa': window.AssimilisChappa && (() => window.AssimilisChappa.open()),
          'quantgent-hud': window.AssimilisQuantgentHud && (() => window.AssimilisQuantgentHud.open()),
          'agent-reach': window.AssimilisAgentReach && (() => window.AssimilisAgentReach.open()),
          'uwi': window.AssimilisUwi && (() => window.AssimilisUwi.open())
        };
        const enabled=t.status==='preview'||t.status==='live';
        const action=enabled && Object.prototype.hasOwnProperty.call(nativeActions,t.action) && nativeActions[t.action];
        // Existing external tools remain same-origin, single-segment links only.
        const open=enabled&&!t.action&&typeof t.url==='string'&&/^\/[a-z0-9-]+$/.test(t.url);
        const row=document.createElement(action?'button':open?'a':'div');row.className='as-tool';
        if(action){row.type='button';row.dataset.toolAction=t.action;row.addEventListener('click',()=>{closeTools();action();});}
        else if(open){row.href=t.url;row.target='_blank';row.rel='noopener';row.addEventListener('click',closeTools);}else row.setAttribute('aria-disabled','true');
        row.innerHTML='<span class="as-tool-icon">'+esc(t.icon)+'</span><span><span>'+esc(t.name)+'</span><span class="as-tool-desc">'+esc(t.desc)+'</span></span><span class="as-tool-badge">'+esc(t.label||t.status)+'</span>';
        list.appendChild(row);
      }
      if(!tools.length){const empty=document.createElement('p');empty.textContent='No matching tools.';list.appendChild(empty);}
    }
    search.addEventListener('input',render);render();
    const note=document.createElement('p');note.className='as-attrib';note.textContent='Live tools open in a new tab. Native workspace tools open here; queued tools remain unavailable.';pop.appendChild(note);
    const close=document.createElement('button');close.type='button';close.textContent='Back to Assimilis';close.addEventListener('click',closeTools);pop.appendChild(close);
    pop.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();closeTools();return;}
      if(e.key==='Tab'){
        if(e.shiftKey&&document.activeElement===search){e.preventDefault();close.focus();}
        else if(!e.shiftKey&&document.activeElement===close){e.preventDefault();search.focus();}
      }
    });
    document.body.appendChild(pop);toolsPop=pop;
    anchor.setAttribute('aria-expanded','true');
    const r=anchor.getBoundingClientRect();
    pop.style.left=Math.max(8,Math.min(window.innerWidth-pop.offsetWidth-8,r.right+8))+'px';
    pop.style.top=Math.max(8,Math.min(window.innerHeight-pop.offsetHeight-8,r.top))+'px';
    search.focus();
  }
  document.addEventListener('click',e=>{if(toolsPop&&!toolsPop.contains(e.target)&&!e.target.closest('.as-tools-btn'))closeTools();});

  // Keep the native panel IDs/listeners; only add product navigation.
  function initProductNavigation() {
    const advancedPanels = new Set(['tasks', 'kanban', 'skills', 'memory', 'workspaces', 'profiles', 'todos', 'insights', 'logs']);
    document.querySelectorAll('.rail, .sidebar-nav').forEach(nav => {
      const chat = nav.querySelector('[data-panel="chat"]');
      if (!chat) return;
      chat.setAttribute('data-back-agent', '');
      const tool = document.createElement('button');
      tool.type = 'button';
      tool.className = 'nav-tab as-tools-btn has-tooltip' + (nav.matches('.rail') ? ' rail-btn' : '');
      tool.setAttribute('aria-label', 'Tools — assimilated apps');
      tool.setAttribute('aria-haspopup', 'dialog');
      tool.setAttribute('aria-expanded', 'false');
      tool.dataset.tooltip = 'Tools';
      tool.textContent = nav.matches('.rail') ? 'TL' : 'Tools';
      tool.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleTools(tool); });
      chat.after(tool);

      const mcp=document.createElement('button');
      mcp.type='button';mcp.className='nav-tab has-tooltip'+(nav.matches('.rail')?' rail-btn':'');
      mcp.dataset.mcpEntry='';mcp.setAttribute('aria-label','MCP connections');mcp.dataset.tooltip='MCP connections';
      mcp.addEventListener('click',async()=>{
        if(typeof window.switchPanel==='function'&&await window.switchPanel('settings')===false)return;
        if(typeof window.switchSettingsSection==='function')window.switchSettingsSection('system',{asUser:true});
        if(window.matchMedia('(max-width:767px)').matches&&typeof window.closeMobileSidebar==='function')window.closeMobileSidebar();
        requestAnimationFrame(()=>{const search=document.getElementById('mcpToolSearch');document.getElementById('mcpServerList')?.closest('.settings-field')?.scrollIntoView({block:'start'});search?.focus({preventScroll:true});});
      });
      tool.after(mcp);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'advanced-toggle has-tooltip' + (nav.matches('.rail') ? ' rail-btn' : ' nav-tab');
      toggle.setAttribute('aria-label', 'Advanced tools');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.dataset.tooltip = 'Advanced tools';
      toggle.textContent = '›';
      mcp.after(toggle);
      nav.querySelectorAll('[data-panel]').forEach(btn => {
        if (advancedPanels.has(btn.dataset.panel)) btn.classList.add('nav-tab-advanced');
      });
    });
  }

  function accountPortalURL() {
    const scope = location.pathname === '/assimilis' || location.pathname.startsWith('/assimilis/') ? 'creator' : 'account';
    return '/assimilis-account?session=' + scope;
  }

  // Navigation in groups (Scrollcraft "app chrome": the rail is the real map of the product).
  // One visible name per destination, one icon each, labels on one line. Native buttons are moved,
  // never cloned, so their handlers survive; native tab ordering is re-grouped after it runs.
  const NAV_GROUPS = [
    ['', ['.advanced-toggle']],
    ['Work', ['chat', 'tasks', 'kanban', 'todos']],
    ['Create', ['[data-open-library]', 'skills', '.as-tools-btn']],
    ['Knowledge', ['memory', 'workspaces', 'insights', 'logs']],
    ['Set up', ['profiles', '[data-mcp-entry]']],
  ];
  const NAV_LABELS = {chat: 'Chat', tasks: 'Tasks', kanban: 'Workboard', todos: 'Todos', skills: 'Skills', memory: 'Memory',
    workspaces: 'Spaces', profiles: 'Agents', insights: 'Insights', logs: 'Logs', settings: 'Settings'};
  const NAV_ICONS = {
    find: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    tools: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    mcp: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
    account: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.5 18.5a6.5 6.5 0 0 1 11 0"/>',
  };
  // Opens in a new tab (the arrow glyph is missing from some monospace fonts, so it is drawn).
  const EXTERNAL = '<svg class="as-ext" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
  function navIcon(name) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NAV_ICONS[name] + '</svg>';
  }
  function navItem(scroll, key) {
    return scroll.querySelector(':scope > ' + (/^[.[]/.test(key) ? key : '[data-panel="' + key + '"]'));
  }
  function navVisible(node) {
    return !node.hidden && node.getAttribute('aria-hidden') !== 'true' && getComputedStyle(node).display !== 'none';
  }
  function syncNavGroups(scroll) {
    for (const head of scroll.querySelectorAll(':scope > .as-nav-group')) {
      let shown = false;
      for (let n = head.nextElementSibling; n && !n.classList.contains('as-nav-group'); n = n.nextElementSibling) shown = shown || navVisible(n);
      if (head.hidden === shown) head.hidden = !shown;
    }
  }
  function arrangeNav(scroll) {
    scroll.querySelectorAll(':scope > .as-nav-group').forEach(h => h.remove());
    const placed = new Set();
    const heading = text => { const h = document.createElement('p'); h.className = 'as-nav-group'; h.textContent = text; h.setAttribute('aria-hidden', 'true'); scroll.appendChild(h); };
    for (const [title, keys] of NAV_GROUPS) {
      const items = keys.map(k => navItem(scroll, k)).filter(Boolean);
      if (!items.length) continue;
      if (title) heading(title);
      items.forEach(item => { scroll.appendChild(item); placed.add(item); });
    }
    const rest = [...scroll.children].filter(n => !placed.has(n) && !n.classList.contains('as-nav-group'));
    if (rest.length) { heading('More'); rest.forEach(n => scroll.appendChild(n)); }
    syncNavGroups(scroll);
  }

  function initScrollableNavigation() {
    document.querySelectorAll('.rail, .sidebar-nav').forEach(nav => {
      const settings = nav.querySelector('[data-panel="settings"]');
      if (!settings) return;
      const scroll = document.createElement('div');
      scroll.className = 'as-nav-scroll';
      nav.prepend(scroll);
      const collect = () => {
        const nodes = [...nav.children].filter(n => n !== scroll && n !== settings && !n.hasAttribute('data-account-portal') && !n.hasAttribute('data-dashboard-link') && !n.classList.contains('rail-spacer'));
        nodes.forEach(n => scroll.appendChild(n));
        // Installation is a persistent footer action, not a navigation destination.
        const install = nav.querySelector('[data-dashboard-link]');
        if (install && nav.lastElementChild !== install) nav.appendChild(install);
        arrangeNav(scroll);
      };
      collect();
      // Native tab ordering can move existing controls back to the outer nav; hidden tabs hide their group heading.
      new MutationObserver(collect).observe(nav, {childList:true});
      new MutationObserver(records => {
        if (records.some(r => !r.target.classList.contains('as-nav-group'))) syncNavGroups(scroll);
      }).observe(scroll, {subtree:true, attributes:true, attributeFilter:['hidden', 'style', 'class', 'aria-hidden']});
      const edge = () => {
        scroll.classList.toggle('as-nav-overflow', scroll.scrollHeight > scroll.clientHeight + 2);
        scroll.classList.toggle('as-nav-end', scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2);
      };
      scroll.addEventListener('scroll', edge, {passive: true});
      if (window.ResizeObserver) new ResizeObserver(edge).observe(scroll);
      edge();
    });
  }

  // Settings opens on an overview: who is signed in, shortcuts, and (on a phone) every section.
  const SETTINGS_SECTIONS = [
    ['conversation', 'Conversation', 'Export, share or clear the open chat'],
    ['appearance', 'Appearance', 'Theme, skin, font size and layout'],
    ['preferences', 'Preferences', 'Default model and new-chat behaviour'],
    ['providers', 'Providers', 'AI providers Hermes can use'],
    ['plugins', 'Plugins', 'Installed Hermes plugins'],
    ['extensions', 'Extensions', 'Add-ons for this app'],
    ['system', 'System', 'Password, MCP servers and server controls'],
    ['help', 'Help', 'Documentation and support'],
  ];
  function initAccountMenu() {
    const main = document.querySelector('#mainSettings .settings-main');
    const menu = document.querySelector('#settingsMenu .settings-menu-items');
    if (!main) return;
    const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
    const pane = el('div', null, 'settings-pane as-settings-home'); pane.id = 'settingsPaneOverview';
    const entry = el('button', null, 'side-menu-item as-settings-home-item'); entry.type = 'button'; entry.dataset.asSettings = 'overview';
    entry.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NAV_ICONS.account + '</svg><span>Overview</span>';
    if (menu) menu.prepend(entry);
    main.prepend(pane);
    const back = el('button', 'All settings', 'as-settings-back'); back.type = 'button'; back.setAttribute('aria-label', 'Back to all settings');
    main.prepend(back);
    const native = window.switchSettingsSection;
    const leave = () => { pane.classList.remove('active'); entry.classList.remove('active'); main.classList.remove('as-on-overview'); };
    // Native code re-applies its remembered section with no options while Settings opens and loads;
    // people's choices (menu, search, these rows) pass options. During those first seconds an
    // option-less call keeps the overview; later ones (the quota chip) open their section.
    let openedAt = 0;
    if (typeof native === 'function') window.switchSettingsSection = function (name, opts) {
      const stay = !opts && main.classList.contains('as-on-overview') && Date.now() - openedAt < 4000;
      leave();
      const result = native.apply(this, arguments);
      if (stay) show(false);
      return result;
    };
    function show(fromMenu) {
      main.querySelectorAll('.settings-pane').forEach(p => p.classList.toggle('active', p === pane));
      menu?.querySelectorAll('.side-menu-item').forEach(b => b.classList.toggle('active', b === entry));
      main.classList.add('as-on-overview'); main.scrollTop = 0;
      if (!pane.childElementCount) build();
      refresh();
      if (fromMenu && window.matchMedia('(max-width:767px)').matches && typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
    }
    entry.addEventListener('click', () => show(true));
    back.addEventListener('click', () => show(false));
    function row(list, title, detail, onClick, href, action) {
      const item = el(href ? 'a' : 'button', null, 'as-settings-row');
      if (href) { item.href = href; item.target = '_blank'; item.rel = 'noopener'; } else { item.type = 'button'; item.addEventListener('click', onClick); }
      const name = el('span', title, 'as-settings-row-title'); if (href) name.insertAdjacentHTML('beforeend', EXTERNAL);
      item.append(name, el('span', detail, 'as-settings-row-detail'));
      if (action) item.dataset.accountAction = action;
      list.appendChild(item);
    }
    function build() {
      const head = el('header', null, 'as-settings-head');
      head.append(el('h2', 'Settings'), el('p', 'Your account, the things you change most, and every section of this app.', 'muted'));
      const account = el('section', null, 'as-settings-group'); account.id = 'assimilisAccountMenu'; account.setAttribute('aria-labelledby', 'asAccountTitle');
      const title = el('h3', 'Your account'); title.id = 'asAccountTitle';
      const facts = el('dl', null, 'as-settings-facts');
      for (const [term, key] of [['Signed in as', 'user'], ['Sign-in', 'auth'], ['Agent in use', 'profile']]) {
        const dt = el('dt', term); const dd = el('dd', key === 'user' ? 'Loading…' : 'Unavailable'); dd.dataset['account' + key[0].toUpperCase() + key.slice(1)] = '';
        if (key === 'user') dd.setAttribute('aria-live', 'polite');
        facts.append(dt, dd);
      }
      const accountLink = el('a', 'Account & invitations', 'as-settings-primary'); accountLink.insertAdjacentHTML('beforeend', EXTERNAL); accountLink.href = accountPortalURL(); accountLink.target = '_blank'; accountLink.rel = 'noopener'; accountLink.dataset.accountAction = 'account';
      account.append(title, facts, accountLink);
      const shortcuts = el('section', null, 'as-settings-group'); shortcuts.append(el('h3', 'Shortcuts'));
      const list = el('div', null, 'as-settings-list');
      row(list, 'Models & routing', 'Which model answers, and the fallbacks', () => { if (window.AssimilisModelRouting) window.AssimilisModelRouting.open(entry); }, null, 'model-routing');
      row(list, 'Agents', 'Separate agent setups (agent profiles)', () => document.querySelector('.rail [data-panel="profiles"], .sidebar-nav [data-panel="profiles"]')?.click(), null, 'profiles');
      row(list, 'MCP servers', 'Connect tools over MCP', () => document.querySelector('[data-mcp-entry]')?.click(), null, 'mcp');
      row(list, 'AI keys', 'Keys for each provider, in Wha Gwan', null, '/wahgwan#ai', 'keys');
      shortcuts.appendChild(list);
      const all = el('section', null, 'as-settings-group as-settings-all'); all.append(el('h3', 'All settings'));
      const sections = el('div', null, 'as-settings-list');
      for (const [key, name, detail] of SETTINGS_SECTIONS) {
        const tab = document.querySelector('#settingsMenu [data-settings-section="' + key + '"]');
        if (!tab || tab.style.display === 'none' || typeof window.switchSettingsSection !== 'function') continue;
        row(sections, name, detail, () => window.switchSettingsSection(key, {asUser: true}));
      }
      all.appendChild(sections);
      pane.append(head, account, shortcuts, all);
    }
    function refresh() {
      const profile = typeof S !== 'undefined' && S && (S.activeProfile || S.session?.profile);
      const agent = pane.querySelector('[data-account-profile]'); if (agent) agent.textContent = typeof profile === 'string' && profile ? profile : 'default';
      fetch(new URL('api/auth/status', document.baseURI), {cache:'no-store', credentials:'same-origin'})
        .then(r => { if (!r.ok) throw new Error('Identity unavailable'); return r.json(); })
        .then(data => {
          pane.querySelector('[data-account-user]').textContent = data.logged_in === true
            ? (typeof data.user === 'string' && data.user.trim() ? data.user : 'Account unavailable') : 'Not signed in';
          pane.querySelector('[data-account-auth]').textContent = data.logged_in === true && data.auth_type === 'trusted' ? 'Assimilis account' : 'Not signed in';
        }).catch(() => { pane.querySelector('[data-account-user]').textContent = 'Account unavailable'; });
    }
    document.querySelectorAll('.rail [data-panel="settings"], .sidebar-nav [data-panel="settings"]').forEach(button => {
      button.setAttribute('aria-label', 'Settings');
      button.dataset.tooltip = 'Settings';
      const accountTab = document.createElement('a');
      accountTab.href = accountPortalURL();
      accountTab.target = '_blank'; accountTab.rel = 'noopener';
      accountTab.className = button.className.replace(/\bactive\b/, '') + ' as-account-tab';
      accountTab.dataset.accountPortal = '';
      accountTab.setAttribute('aria-label', 'Account (opens a new tab)');
      accountTab.innerHTML = navIcon('account') + '<span class="as-nav-label">Account</span>' + EXTERNAL;
      button.after(accountTab);
    });
    // Opening Settings from the navigation lands on the overview, after the native panel switch has
    // applied its remembered section (switchPanel is async). Deep links (MCP servers) pass no flag.
    const nativePanel = window.switchPanel;
    if (typeof nativePanel === 'function') {
      window.switchPanel = async function (name, opts) {
        const result = await nativePanel.apply(this, arguments);
        if (name === 'settings' && opts && opts.fromRailClick && result !== false) { openedAt = Date.now(); show(false); }
        return result;
      };
    }
  }

  function initNavigationLabels() {
    document.querySelectorAll('.rail button, .sidebar-nav button').forEach(button => {
      let label = NAV_LABELS[button.dataset.panel] || button.getAttribute('aria-label') || button.dataset.label || button.dataset.tooltip;
      let icon = null;
      if (button.classList.contains('as-tools-btn')) { label = 'Tools'; icon = 'tools'; }
      if (button.hasAttribute('data-mcp-entry')) { label = 'MCP servers'; icon = 'mcp'; button.setAttribute('aria-label', 'MCP servers'); button.dataset.tooltip = 'MCP servers'; }
      if (button.classList.contains('advanced-toggle')) { label = 'Find'; icon = 'find'; button.setAttribute('aria-label', 'Find a section (Alt+G)'); }
      if (button.dataset.panel === 'profiles') { button.setAttribute('aria-label', 'Agents (agent profiles)'); button.dataset.tooltip = 'Agents: separate agent setups'; }
      if (!label || button.querySelector('.as-nav-label')) return;
      // Replace abbreviation text only; retain SVG icons, badges and native handlers.
      [...button.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).forEach(n => n.remove());
      if (icon && !button.querySelector('svg')) button.insertAdjacentHTML('afterbegin', navIcon(icon));
      const span = document.createElement('span');
      span.className = 'as-nav-label'; span.textContent = label;
      button.appendChild(span);
      if (icon === 'find') button.insertAdjacentHTML('beforeend', '<kbd class="as-nav-kbd" aria-hidden="true">Alt G</kbd>');
    });
  }

  // Bootstrap initialization
  function init() {
    applyBrandIdentity();
    initProductNavigation();
    initAdvancedControls();
    initScrollableNavigation();
    initAccountMenu();
    initNavigationLabels();
    initToolNavigation();

    // Hook mutation observer for branding consistency
    const observer = new MutationObserver(function() {
      applyBrandIdentity();
    });

    const titleEl = document.getElementById('appTitlebarTitle');
    if (titleEl) {
      observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
    const msg = document.getElementById('msg');
    if (msg) {
      observer.observe(msg, { attributes: true, attributeFilter: ['placeholder'] });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

// Deep link: index.html?tool=<name> opens one native tool (Assimilis World shows tools this way).
// Fixed table: the link can only pick one of these, never an arbitrary global.
(function openToolFromLink(){
  try{
    const want=new URLSearchParams(location.search).get('tool');
    const table={'carmic':'AssimilisCarmic','chappa':'AssimilisChappa','quantgent-hud':'AssimilisQuantgentHud','agent-reach':'AssimilisAgentReach','uwi':'AssimilisUwi','system-map':'AssimilisMemory'};
    if(!want||!Object.prototype.hasOwnProperty.call(table,want))return;
    const go=()=>{const g=window[table[want]];if(g&&typeof g.open==='function')g.open();};
    if(document.readyState==='complete')setTimeout(go,400);else window.addEventListener('load',()=>setTimeout(go,400),{once:true});
  }catch(_){/* no deep link */}
})();
