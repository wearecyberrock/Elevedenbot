/* Chappa: conversation first. Drafting and navigation never execute commands. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const shell = $('chappa-shell');
  if (!shell) return;
  const embedded = window.top !== window.self;
  if (embedded) document.documentElement.classList.add('c2-embedded');
  const input = $('chappa-input'), send = $('chappa-send'), log = $('chappa-conversation');
  const adjustInputHeight = () => {
    input.style.height = 'auto';
    const next = Math.min(Math.max(40, input.scrollHeight), 180);
    input.style.height = next + 'px';
  };
  const updateFaceDim = () => {
    const scroll = window.scrollY || document.documentElement.scrollTop || 0;
    const dim = Math.min(1, Math.max(0, scroll / 220));
    document.body.style.setProperty('--face-dim', dim.toFixed(3));
  };
  window.addEventListener('scroll', updateFaceDim, { passive: true });
  updateFaceDim();

  const drafts = { chat: '', command: '' }, transcript = [], listeners = new Map(), views = new Map();
  const runCards = new Map();
  const viewHistory = [];
  let mode = 'chat', currentView = 'conversation', runtime = null, busy = false, core = null, pendingCommand = null;
  const emit = (name, detail) => {
    for (const fn of listeners.get(name) || []) { try { fn(detail); } catch (error) { console.error(error); } }
    document.dispatchEvent(new CustomEvent('chappa:' + name, { detail }));
  };
  for (const id of ['conversation', 'skills', 'help', 'settings']) views.set(id, { element: $('chappa-view-' + id) });
  function parentWorkspace() {
    try {
      let view = window;
      while (view.parent !== view) {
        view = view.parent;
        if (view.EdenWorkspace?.core || view.EdenWorkspace?.setPresentation) return view.EdenWorkspace;
      }
      return embedded ? null : window.EdenWorkspace;
    } catch { return null; }
  }
  function presentation() {
    const hero = currentView === 'conversation';
    const handled = parentWorkspace()?.setPresentation?.({ workspace: 'chappa', mode: hero ? 'hero' : 'compact', identity: { eyebrow: 'CHAPPA MODE', label: 'E.D.E.N.' } });
    document.body.dataset.chappaCoreShared = String(!!handled);
    // Standalone Chappa reuses its existing workspace core. It never creates a
    // second renderer when the shared shell already owns one.
    if (!embedded && !handled && !core && window.EdenCore && !parentWorkspace()?.core) {
      core = window.EdenCore.create($('chappa-core-slot'), { colors: { blue: '#ff344e', violet: '#b51d45', cyan: '#ff8794', orange: '#ffb07a', soft: '#ffadb8', ink: '#fff2f4' }, label: 'CHAPPA' });
      core.setIdentity?.({ eyebrow: 'CHAPPA MODE', label: 'E.D.E.N.' });
    }
    $('chappa-hero').classList.toggle('has-conversation', !!log.children.length);
  }
  function coreState(state) { (core || parentWorkspace()?.core)?.setState?.(state, 'CHAPPA'); }
  function showView(id, { remember = true } = {}) {
    if (!views.has(id)) return false;
    if (remember && id !== currentView) {
      viewHistory.push(currentView);
      if (viewHistory.length > 50) viewHistory.shift();
    }
    currentView = id;
    for (const [key, view] of views) view.element.hidden = key !== id;
    for (const button of shell.querySelectorAll('[data-chappa-view]')) {
      if (button.dataset.chappaView === id) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    }
    document.body.dataset.chappaView = id;
    $('chappa-back').hidden = id === 'conversation';
    $('chappa-back').title = 'Back to ' + (viewHistory.at(-1) || 'conversation');
    presentation(); views.get(id).onShow?.(); emit('view', id);
    return true;
  }
  function mountView(id, { title, element, onShow } = {}) {
    if (!(element instanceof Element)) throw new TypeError('A view needs a DOM element');
    let panel = views.get(id)?.element;
    if (!panel) {
      panel = document.createElement('section'); panel.id = 'chappa-view-' + id; panel.className = 'chappa-view'; panel.hidden = id !== currentView;
      shell.querySelector('.chappa-page').append(panel);
    }
    if (panel !== element) {
      // Keep advanced controls alive when Settings is replaced by its extension.
      if (id === 'settings') { const advanced = $('chappa-advanced-tools'); if (advanced && panel.contains(advanced)) document.body.append(advanced); }
      panel.replaceChildren(element);
    }
    if (title) panel.setAttribute('aria-label', title);
    views.set(id, { element: panel, onShow });
    if (id === currentView) onShow?.();
    return panel;
  }
  function richContent(host, content) {
    if (content instanceof Node) host.append(content);
    else if (window.EdenRender) host.append(window.EdenRender(String(content ?? '')));
    else host.textContent = String(content ?? '');
  }
  function appendMessage(role, content) {
    const article = document.createElement('article'); article.className = 'chappa-message chappa-message-' + (role === 'user' ? 'user' : 'assistant');
    const label = document.createElement('h2'); label.textContent = role === 'user' ? 'You' : 'Chappa';
    const body = document.createElement('div'); body.className = 'chappa-message-body rendered';
    if (role === 'user') body.textContent = String(content ?? ''); else richContent(body, content);
    article.append(label, body); log.append(article); presentation(); emit('message', { role, content });
    return article;
  }
  function appendResult(result = {}) {
    if (typeof result === 'string') return appendMessage('assistant', result);
    const article = document.createElement('article'); article.className = 'chappa-result';
    const header = document.createElement('header'), title = document.createElement('h2'), state = document.createElement('span');
    title.textContent = result.title || 'Result'; state.className = 'chappa-result-state'; state.textContent = result.status || '';
    header.append(title, state); article.append(header);
    const body = document.createElement('div'); body.className = 'chappa-result-body'; richContent(body, result.element || result.text || result.summary || ''); article.append(body);
    log.append(article); presentation(); emit('result', result); return article;
  }
  function refreshMode() {
    input.maxLength = mode === 'chat' ? 8000 : 4000;
    input.value = drafts[mode]; input.setAttribute('aria-label', mode === 'chat' ? 'Message Chappa' : 'Command to run on the connected host');
    input.placeholder = mode === 'chat' ? 'Ask Chappa anything about your systems…' : 'Draft a command. Press Run when you are ready.'; adjustInputHeight();
    $('chappa-command-context').hidden = mode !== 'command'; $('chappa-save-job').hidden = mode !== 'command';
    $('chappa-mode-note').textContent = mode === 'chat' ? 'Messages do not run commands.' : 'Only Run executes this draft.';
    for (const b of shell.querySelectorAll('[data-chappa-mode]')) b.setAttribute('aria-pressed', String(b.dataset.chappaMode === mode));
    send.replaceChildren(document.createTextNode(busy ? 'Working…' : mode === 'chat' ? 'Send ↑' : 'Run ↗'));
    send.disabled = busy || (mode === 'command' && !canExecute());
  }
  function setMode(next) {
    if (!['chat', 'command'].includes(next)) return false;
    drafts[mode] = input.value; mode = next; refreshMode(); emit('mode', mode); return true;
  }
  function canExecute() { return runtime && ['linux', 'win32'].includes(runtime.platform); }
  function draftCommand(command, options = {}) {
    drafts[mode] = input.value; drafts.command = String(command || ''); mode = 'command';
    if (options.cwd) $('chappa-command-cwd').value = options.cwd;
    showView('conversation'); refreshMode();
    $('chappa-composer-status').textContent = options.source ? 'Draft from ' + options.source + '. Review, then Run.' : 'Command drafted. Review, then Run.';
    emit('draft', { command: drafts.command, ...options }); return drafts.command;
  }
  async function jsonRequest(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'X-Eleveden-Request': '1', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed (' + response.status + ')');
    return data;
  }
  function commandCard(command, cwd) {
    const fragment = document.createDocumentFragment(), context = document.createElement('p'), code = document.createElement('pre');
    context.className = 'chappa-result-context'; context.textContent = hostLabel() + ' · ' + cwd;
    code.textContent = command; fragment.append(context, code);
    const article = appendResult({ title: 'Command', status: 'Starting', element: fragment });
    const details = document.createElement('details'), summary = document.createElement('summary'), output = document.createElement('pre');
    details.open = true;
    summary.textContent = 'Output and technical details'; output.className = 'chappa-command-output'; details.append(summary, output); article.append(details);
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'chappa-quiet'; cancel.textContent = 'Cancel';
    const card = { article, output, state: article.querySelector('.chappa-result-state'), cancel, runId: null, completed: false, buffer: '' };
    cancel.onclick = async () => { if (!card.runId) return; cancel.disabled = true; try { await jsonRequest('/api/cancel', { method: 'POST', body: JSON.stringify({ runId: card.runId }) }); card.state.textContent = 'Cancellation requested'; } catch (e) { card.state.textContent = e.message; cancel.disabled = false; } };
    article.append(cancel); return card;
  }
  async function submit() {
    if (busy) return;
    const text = input.value.trim(); if (!text) return;
    if (mode === 'command' && !canExecute()) { $('chappa-composer-status').textContent = 'Execution host is unavailable. Your draft is preserved.'; return; }
    drafts[mode] = input.value; busy = true; refreshMode(); $('chappa-composer-status').textContent = ''; coreState('thinking');
    if (mode === 'chat') {
      appendMessage('user', text); drafts.chat = ''; input.value = ''; input.style.height = '40px';
      try {
        const data = await jsonRequest('/api/eden/chat', { method: 'POST', body: JSON.stringify({ message: text, history: transcript.slice(-8).map(h=>({...h,content:String(h.content||'').slice(0,1000)})), context: 'chappa' }) });
        if (!data.reply) throw new Error('Chappa received an empty response.');
        appendMessage('assistant', data.reply); transcript.push({ role: 'user', content: text }, { role: 'assistant', content: data.reply });
        coreState('answering');
      } catch (e) { appendResult({ title: 'Could not reach Eden', status: 'Unavailable', text: e.message }); drafts.chat = text; if (mode === 'chat') input.value = text; coreState('error'); }
    } else {
      const cwd = $('chappa-command-cwd').value.trim() || runtime.commandWorkspace || runtime.workspace;
      const card = commandCard(text, cwd); pendingCommand = card;
      try {
        const data = await jsonRequest('/api/chains/run', { method: 'POST', body: JSON.stringify({ compiledCommand: text, chainName: 'Chappa command', cwd }) });
        if (!data.runId) throw new Error('Runner did not return a run ID.');
        card.runId = data.runId; runCards.set(data.runId, card); if (!card.completed) card.state.textContent = 'Running';
      } catch (e) { card.completed = true; card.state.textContent = 'Failed'; card.output.textContent = e.message; card.cancel.hidden = true; coreState('error'); }
      finally { pendingCommand = null; }
    }
    busy = false; refreshMode(); emit('submitted', { mode });
  }
  function hostLabel() {
    if (!runtime) return 'Host unavailable';
    return (runtime.platform === 'win32' ? 'WSL · Bash' : 'Linux · Bash') + ' · ' + (runtime.hostname || runtime.label || 'connected host');
  }
  async function loadRuntime() {
    try {
      runtime = window.ChappaRuntime || await jsonRequest('/api/chappa/runtime');
      window.ChappaRuntime = runtime; $('chappa-runtime-label').textContent = hostLabel();
      $('chappa-runtime-label').title = runtime.note || '';
      if (!$('chappa-command-cwd').value) $('chappa-command-cwd').value = runtime.commandWorkspace || runtime.workspace || '~';
      emit('runtime', runtime);
    } catch (e) { $('chappa-runtime-label').textContent = 'Execution host unavailable'; $('chappa-composer-status').textContent = e.message; }
    refreshMode();
  }
  function openAdvanced(section = 'tools') {
    showView('settings');
    const advanced = $('chappa-advanced-tools');
    const slot = $('chappa-advanced-slot') || views.get('settings').element;
    slot.append(advanced); advanced.hidden = false;
    if (section === 'jobs') $('custom-command-tab-btn')?.click();
    if (section === 'terminal') { window.initEmbeddedUbuntuTerminal?.(); $('toggle-raw-view')?.click(); }
    if (section === 'history') $('view-history-btn')?.click();
    if (section === 'files') $('open-explorer-btn')?.click();
    if (section === 'presets') $('view-saved-btn')?.click();
    emit('advanced', section); return advanced;
  }
  const api = window.ChappaUI = { showView, mountView, draftCommand, appendResult, appendMessage, setMode, getMode: () => mode, getRuntime: () => runtime,
    getCommandContext: () => ({ host: runtime?.hostname || null, shell: runtime?.platform === 'win32' ? 'WSL / Bash' : runtime?.platform === 'linux' ? 'Linux / Bash' : null, cwd: $('chappa-command-cwd').value.trim() || runtime?.commandWorkspace || runtime?.workspace || null }), openAdvanced,
    on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name)?.delete(fn); } };
  shell.addEventListener('click', e => {
    const nav = e.target.closest('button[data-chappa-view]'); if (nav) showView(nav.dataset.chappaView);
    const m = e.target.closest('[data-chappa-mode]'); if (m) setMode(m.dataset.chappaMode);
    const intent = e.target.closest('[data-chappa-intent]')?.dataset.chappaIntent;
    if (intent === 'nose') showView('skills');
    if (intent === 'help') showView('help');
    if (intent === 'chat') { input.focus(); input.placeholder = 'Paste a result or log and ask Chappa to explain it…'; }
  });
  $('chappa-composer').addEventListener('submit', e => { e.preventDefault(); submit(); });
  input.addEventListener('input', () => { adjustInputHeight(); drafts[mode] = input.value; coreState('listening');(core || parentWorkspace()?.core)?.pulse?.(.16); });
  input.addEventListener('keydown', e => { if (mode === 'chat' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
  $('chappa-attach-skill').onclick = () => showView('skills');
  $('chappa-back').onclick = () => {
    showView(viewHistory.pop() || 'conversation', { remember: false });
    shell.querySelector('[data-chappa-view="' + currentView + '"]')?.focus({ preventScroll: true });
  };
  $('chappa-open-advanced').onclick = () => openAdvanced();
  $('chappa-save-job').onclick = () => {
    openAdvanced('jobs');
    const steps = input.value.split('\n').map(s => s.trim()).filter(Boolean);
    const stepInput = $('chain-step-input');
    if (stepInput && steps.length) { stepInput.value = steps.join(' && '); $('add-chain-btn')?.click(); }
  };
  const socket = window.ChappaSocket;
  socket?.on('run_started', d => {
    const card = runCards.get(d.runId) || pendingCommand;
    if (!card) return;
    card.runId = d.runId; card.state.textContent = 'Running'; runCards.set(d.runId, card);
  });
  socket?.on('run_output', d => { const card = runCards.get(d.runId); if (card) { card.buffer = (card.buffer + String(d.chunk || '')).slice(-1000000); card.output.textContent = card.buffer.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''); } });
  socket?.on('run_completed', d => {
    const card = runCards.get(d.runId) || pendingCommand; if (!card) return;
    card.completed = true; card.runId = d.runId; runCards.set(d.runId, card); card.cancel.hidden = true;
    card.state.textContent = (d.exitCode === 0 ? 'Completed' : 'Exit ' + d.exitCode) + (Number.isFinite(d.durationMs) ? ' · ' + d.durationMs + ' ms' : '');
    card.output.textContent = String(d.stdout || card.buffer || d.stderr || 'No output.').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    coreState(d.exitCode === 0 ? 'idle' : 'error'); emit('command-completed', d);
  });
  window.addEventListener('eden-workspaces-ready', presentation);
  window.addEventListener('load', presentation);
  window.addEventListener('chappa:low-power', () => {
    const on = document.body.dataset.lowPower !== 'true';
    document.body.dataset.lowPower = String(on);
    (core || parentWorkspace()?.core)?.disable?.(on);
    try { localStorage.setItem('eden-low-power', String(on)); } catch {}
  });
  function start() { showView('conversation'); loadRuntime(); document.dispatchEvent(new CustomEvent('chappa:ready', { detail: api })); window.dispatchEvent(new CustomEvent('chappa:ready', { detail: api })); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
