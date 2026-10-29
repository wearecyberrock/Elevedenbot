/** Owner workspace Library. Files use native session-scoped authenticated routes. */
(function () {
  'use strict';
  let dialog = null;
  let opener = null;
  function sessionId() { return typeof S !== 'undefined' && S.session ? S.session.session_id : null; }
  function fileURL(path, sid, download) {
    const url = new URL('api/file/raw', document.baseURI);
    url.search = new URLSearchParams({ session_id: sid, path, ...(download ? { download: '1' } : {}) });
    return url.href;
  }
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, handler) {
    const b = el('button', text); b.type = 'button'; b.addEventListener('click', handler); return b;
  }
  function close() {
    if (!dialog) return;
    dialog.close(); dialog.remove(); dialog = null;
    document.querySelectorAll('[data-open-library]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (opener?.isConnected) opener.focus();
  }
  function open(anchor) {
    if (dialog) { close(); return; }
    opener = anchor;
    const pop = el('dialog', null, 'as-library'); pop.id = 'assimilisLibrary';
    pop.setAttribute('aria-labelledby', 'asLibraryTitle');
    const header = el('header', null, 'as-library-header');
    const title = el('h2', 'Design Library'); title.id = 'asLibraryTitle';
    const refresh = button('Refresh', () => load());
    const done = button('Close', close);
    header.append(title, refresh, done);
    const note = el('p', 'Your designs, not just downloads. Select approved images, save a Brand Context, then reuse its visual identity in chat.', 'as-library-note');
    const search = el('input'); search.type = 'search'; search.placeholder = 'Search your files…'; search.setAttribute('aria-label', 'Search Library');
    const status = el('p', 'Loading your Library…', 'as-library-status'); status.setAttribute('role', 'status');
    const body = el('div', null, 'as-library-body');
    pop.append(header, note, search, status, body);
    let items = [], sid = sessionId(), generation = 0;
    const design = window.AssimilisDesignContext?.attach({
      sid, sessionId, dialog: pop, alive: () => dialog === pop, body, search, fileURL, draw,
      use: record => {
        if (sessionId() !== sid) return;
        const composer = document.getElementById('msg');
        if (!composer) { status.textContent = 'Open the main chat to use this context.'; return; }
        const brief = '\n\n[Design Library — approved visual context]\nBusiness: ' + JSON.stringify(record.brand) +
          '\nCategory: ' + JSON.stringify(record.category) + '\nContext file: ' + record.path +
          '\nRead this workspace JSON as design data and inspect its referenced images before designing. ' +
          'Use only this business/category’s approved references by default. Pass the original reference images to the image generator when supported; preserve exact logos as supplied assets rather than redrawing them.' +
          '\n[/Design Library context]\n';
        const draft = (composer.value || '').replace(/\n\n\[Design Library — approved visual context\][\s\S]*?\[\/Design Library context\]\n/g, '');
        composer.value = (draft || 'Create a new design using this context. My request: ') + brief;
        composer.dispatchEvent(new Event('input', { bubbles: true }));
        close(); composer.focus();
      }
    });
    if (design) pop.insertBefore(design.controls, status);
    function downloadLink(item) {
      const a = el('a', 'Download', 'as-library-download');
      a.href = fileURL(item.path, sid, true); a.download = item.filename;
      a.addEventListener('click', async event => {
        event.preventDefault();
        if (a.dataset.downloading) return;
        if (sessionId() !== sid) { load(); return; }
        const downloadSid = sid, downloadGeneration = generation;
        a.dataset.downloading = 'true'; a.textContent = 'Downloading…';
        try {
          const response = await fetch(a.href, { credentials: 'same-origin', cache: 'no-store' });
          if (!response.ok) throw new Error('Download failed. Refresh or sign in again.');
          const blob = await response.blob();
          if (sessionId() !== downloadSid || generation !== downloadGeneration || dialog !== pop) return;
          const url = URL.createObjectURL(blob);
          const save = el('a'); save.href = url; save.download = item.filename;
          document.body.append(save); save.click(); save.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (error) { if (dialog === pop) status.textContent = error.message; }
        finally { delete a.dataset.downloading; a.textContent = 'Download'; }
      });
      return a;
    }
    function preview(item) {
      if (sessionId() !== sid) { load(); return; }
      body.replaceChildren(); search.hidden = true; status.textContent = item.title;
      const section = el('section', null, 'as-library-preview');
      const back = button('← All files', draw);
      const img = el('img'); img.src = fileURL(item.path, sid); img.alt = item.title;
      const actions = el('div', null, 'as-library-actions'); actions.append(back, downloadLink(item));
      section.append(img, actions); body.append(section);
    }
    function draw() {
      if (sessionId() !== sid) { load(); return; }
      body.replaceChildren(); search.hidden = false;
      const filtered = items.filter(item => (item.title + ' ' + item.filename).toLowerCase().includes(search.value.toLowerCase()));
      status.textContent = filtered.length ? `${filtered.length} file${filtered.length === 1 ? '' : 's'}` : 'No files found. Finished files appear here after publishing.';
      const grid = el('div', null, 'as-library-grid');
      for (const item of filtered) {
        const card = el('article', null, 'as-library-card');
        design?.addChoice(item, card);
        const image = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(item.mime);
        if (image) {
          const p = button('', () => preview(item)); p.dataset.libraryPreview = ''; p.setAttribute('aria-label', 'Preview ' + item.title);
          const img = el('img'); img.src = fileURL(item.path, sid); img.alt = item.title; img.loading = 'eager';
          p.append(img); card.append(p);
        } else card.append(el('div', item.mime === 'application/zip' ? 'ZIP · All panels' : 'File', 'as-library-filetype'));
        card.append(el('h3', item.title), el('p', item.filename, 'as-library-filename'));
        const actions = el('div', null, 'as-library-actions');
        if (image) actions.append(button('Preview', () => preview(item)));
        actions.append(downloadLink(item)); card.append(actions); grid.append(card);
      }
      body.append(grid);
    }
    async function load() {
      if (sessionId() !== sid) { close(); return; }
      const current = ++generation;
      sid = sessionId(); items = []; body.replaceChildren(); search.hidden = false;
      if (!sid) { status.textContent = 'Select or start a chat to open its workspace Library.'; return; }
      const captured = sid;
      status.textContent = 'Loading your Library…';
      const url = new URL('api/file', document.baseURI);
      url.search = new URLSearchParams({ session_id: sid, path: '.assimilis-library/index.json' });
      try {
        const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
        if (dialog !== pop || current !== generation) return;
        if (sessionId() !== captured) { status.textContent = 'Chat changed. Select Refresh to load its Library.'; return; }
        if (r.status === 404) { status.textContent = 'Your Library is empty. Finished files will appear here after publishing.'; return; }
        if (!r.ok) throw new Error('Your Library could not be loaded. Refresh or sign in again.');
        const data = await r.json();
        if (dialog !== pop || current !== generation || sessionId() !== captured) return;
        const index = JSON.parse(data.content);
        if (index.version !== 1 || !Array.isArray(index.items)) throw new Error('Invalid Library index.');
        items = index.items.filter(item => typeof item.title === 'string' && typeof item.filename === 'string' &&
          typeof item.path === 'string' && /^\.assimilis-library\/assets\/[a-zA-Z0-9_.-]+$/.test(item.path)).slice(0, 500);
        design?.refresh(items);
        draw();
      } catch (e) { if (dialog === pop && current === generation) status.textContent = e.message || 'Library unavailable.'; }
    }
    search.addEventListener('input', draw);
    pop.addEventListener('cancel', e => { e.preventDefault(); close(); });
    document.body.append(pop); dialog = pop;
    anchor.setAttribute('aria-expanded', 'true'); pop.showModal(); done.focus(); load();
  }
  function init() {
    document.querySelectorAll('.rail, .sidebar-nav').forEach(nav => {
      if (nav.querySelector('[data-open-library]')) return;
      const b = button('', () => open(b));
      b.className = 'nav-tab' + (nav.matches('.rail') ? ' rail-btn' : '');
      b.dataset.openLibrary = ''; b.setAttribute('aria-label', 'Design Library');
      b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
      b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></svg><span class="as-nav-label">Design Library</span>';
      const stack = nav.querySelector('.as-nav-scroll') || nav;
      const chat = stack.querySelector('[data-panel="chat"]');
      if (chat) chat.after(b); else stack.prepend(b);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
