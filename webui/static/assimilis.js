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
          'system-map': (window.AssimilisMemory || window.AssimilisSystemMap) && (() => (window.AssimilisMemory || window.AssimilisSystemMap).open()),
          'carmic': window.AssimilisCarmic && (() => window.AssimilisCarmic.open())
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
        if(typeof window.switchSettingsSection==='function')window.switchSettingsSection('system');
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

  // Move nodes, never clone them: native inline handlers and listeners survive.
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
      };
      collect();
      // Native tab ordering can move existing controls back to the outer nav.
      new MutationObserver(collect).observe(nav, {childList:true});
    });
  }

  function initAccountMenu() {
    let dialog = null, anchor = null, nativeSettings = false;
    const close = () => {
      if (!dialog) return;
      dialog.close();
      dialog.remove();
      dialog = null;
      anchor?.setAttribute('aria-expanded', 'false');
      if (anchor?.isConnected) anchor.focus();
    };
    function open(button) {
      if (dialog) { close(); return; }
      anchor = button;
      const pop = document.createElement('dialog');
      pop.id = 'assimilisAccountMenu';
      pop.className = 'as-account-menu';
      pop.setAttribute('aria-labelledby', 'asAccountTitle');
      pop.innerHTML = '<h2 id="asAccountTitle">Profile & settings</h2><dl><dt>Account</dt><dd data-account-user aria-live="polite">Loading…</dd><dt>Sign-in method</dt><dd data-account-auth>Unavailable</dd><dt>Selected agent profile</dt><dd data-account-profile></dd></dl>';
      const profile = typeof S !== 'undefined' && S && (S.activeProfile || S.session?.profile);
      pop.querySelector('[data-account-profile]').textContent = typeof profile === 'string' && profile ? profile : 'Unavailable';
      function action(label, id, handler) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = label; b.dataset.accountAction = id;
        b.disabled = !handler;
        if (handler) b.addEventListener('click', handler);
        pop.appendChild(b);
      }
      function settings(appearance) {
        close();
        if (appearance && typeof window.switchSettingsSection === 'function') window.switchSettingsSection('appearance');
        nativeSettings = true;
        try { button.click(); } finally { nativeSettings = false; }
      }
      action('Settings', 'settings', () => settings(false));
      const accountLink = document.createElement('a');
      accountLink.href = accountPortalURL();
      accountLink.target = '_blank'; accountLink.rel = 'noopener';
      accountLink.dataset.accountAction = 'account';
      accountLink.textContent = 'My account & invitations ↗';
      accountLink.style.cssText = 'display:block;padding:12px;color:inherit';
      pop.appendChild(accountLink);
      action('Models & routing', 'model-routing', () => {
        close();
        if (window.AssimilisModelRouting) window.AssimilisModelRouting.open(button);
      });
      action('Agent profiles', 'profiles', () => {
        close();
        const nav = button.closest('.rail, .sidebar-nav');
        nav?.querySelector('[data-panel="profiles"]')?.click();
      });
      action(document.getElementById('settingsTheme') ? 'Appearance / theme' : 'Appearance / theme — Coming soon', 'appearance', document.getElementById('settingsTheme') ? () => settings(true) : null);
      action('Account preferences — Coming soon', 'preferences', null);
      const attribution = document.createElement('p');
      attribution.className = 'as-attrib';
      attribution.textContent = 'Assimilis by Shakir · Powered by Hermes by Nous Research';
      pop.appendChild(attribution);
      action('Close', 'close', close);
      pop.addEventListener('cancel', e => { e.preventDefault(); close(); });
      pop.addEventListener('click', e => {
        const r = pop.getBoundingClientRect();
        if (e.target === pop && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
      });
      pop.addEventListener('keydown', e => {
        if (e.key !== 'Tab') return;
        const controls = [...pop.querySelectorAll('button:not(:disabled), a[href]')];
        const first = controls[0], last = controls.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      document.body.appendChild(pop); dialog = pop;
      button.setAttribute('aria-expanded', 'true');
      pop.showModal(); pop.querySelector('button').focus();
      fetch(new URL('api/auth/status', document.baseURI), {cache:'no-store', credentials:'same-origin'})
        .then(r => { if (!r.ok) throw new Error('Identity unavailable'); return r.json(); })
        .then(data => {
          if (dialog !== pop) return;
          pop.querySelector('[data-account-user]').textContent = data.logged_in === true
            ? (typeof data.user === 'string' && data.user.trim() ? data.user : 'Account unavailable') : 'Not signed in';
          pop.querySelector('[data-account-auth]').textContent = data.logged_in === true && data.auth_type === 'trusted' ? 'Trusted proxy' : 'Unavailable';
        }).catch(() => { if (dialog === pop) pop.querySelector('[data-account-user]').textContent = 'Account unavailable'; });
    }
    document.querySelectorAll('.rail [data-panel="settings"], .sidebar-nav [data-panel="settings"]').forEach(button => {
      button.setAttribute('aria-label', 'Profile & settings');
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', 'assimilisAccountMenu');
      button.setAttribute('aria-expanded', 'false');
      button.dataset.tooltip = 'Profile & settings';
      const accountTab = document.createElement('a');
      accountTab.href = accountPortalURL();
      accountTab.target = '_blank'; accountTab.rel = 'noopener';
      accountTab.className = button.className;
      accountTab.dataset.accountPortal = '';
      accountTab.setAttribute('aria-label', 'My account & invitations (opens a new tab)');
      accountTab.style.cssText = 'flex-shrink:0;text-decoration:none;display:flex;align-items:center;justify-content:center';
      const label = document.createElement('span'); label.className = 'as-nav-label'; label.textContent = 'Account';
      accountTab.appendChild(label); button.after(accountTab);
      button.addEventListener('click', e => {
        if (nativeSettings) return;
        e.preventDefault(); e.stopImmediatePropagation(); open(button);
      }, true);
    });
  }

  function initNavigationLabels() {
    document.querySelectorAll('.rail button, .sidebar-nav button').forEach(button => {
      let label = button.getAttribute('aria-label') || button.dataset.label || button.dataset.tooltip;
      if (button.classList.contains('as-tools-btn')) label = 'Tools';
      if (button.classList.contains('advanced-toggle')) label = 'Navigate';
      if (button.dataset.panel === 'settings') label = 'Settings';
      if (!label) return;
      // Replace abbreviation text only; retain SVG icons, badges and native handlers.
      [...button.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).forEach(n => n.remove());
      const span = document.createElement('span');
      span.className = 'as-nav-label'; span.textContent = label;
      button.appendChild(span);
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

    // Hook mutation observer or periodic sync for titlebar consistency
    const observer = new MutationObserver(function() {
      applyBrandIdentity();
    });

    const titleEl = document.getElementById('appTitlebarTitle');
    if (titleEl) {
      observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
