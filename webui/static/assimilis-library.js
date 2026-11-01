/** Owner workspace Library. Files use native session-scoped authenticated routes. */
(function () {
  'use strict';
  let dialog = null;
  let opener = null;
  const IMAGES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  // randomUUID exists only on secure pages; getRandomValues works everywhere.
  const SKILL_MIME = 'application/x-assimilis-skill';
  const MAX_BYTES = 50 * 1024 * 1024;
  const MEDIA = /^(audio|video)\//;
  // Skills: a zip or .skill bundle, or a lone SKILL.md (any *skill*.md).
  const isSkill = name => /\.(zip|skill)$/i.test(name) || /skill[^/]*\.md$/i.test(name);
  const newId = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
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
    const note = el('p', 'Your designs and files: images, documents, audio, video, whole folders and skills. Drop them here or use Add files / Add folder. Each file is linked into your memory vault.', 'as-library-note');
    const search = el('input'); search.type = 'search'; search.placeholder = 'Search your files…'; search.setAttribute('aria-label', 'Search Library');
    const status = el('p', 'Loading your Library…', 'as-library-status'); status.setAttribute('role', 'status');
    const body = el('div', null, 'as-library-body');
    // Tabs: every file, by kind, then one tab per design group (brand contexts and upload groups).
    const tabs = el('div', null, 'as-library-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Design groups');
    let tab = 'all';
    // Add any file straight into the Library; each gets a note in the memory vault.
    const picker = el('input'); picker.type = 'file'; picker.multiple = true; picker.hidden = true; picker.setAttribute('data-library-file', '');
    const groupPick = el('select'); groupPick.setAttribute('aria-label', 'Group for new files'); groupPick.setAttribute('data-library-group', '');
    const addFiles = button('Add files', () => picker.click()); addFiles.setAttribute('data-library-add', '');
    const folderPicker = el('input'); folderPicker.type = 'file'; folderPicker.multiple = true; folderPicker.hidden = true;
    folderPicker.webkitdirectory = true; folderPicker.setAttribute('data-library-folder', '');
    const addFolder = button('Add folder', () => folderPicker.click()); addFolder.setAttribute('data-library-add-folder', '');
    const uploader = el('div', null, 'as-library-upload'); uploader.append(groupPick, addFiles, addFolder, picker, folderPicker);
    const tools = el('div', null, 'as-library-tools'); tools.append(search, uploader);
    pop.append(header, note, tools, tabs, status, body);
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
    function groupLabels() {
      return [...new Set([...(design?.groups?.() || []).map(g => g.label), ...items.map(i => i.group).filter(g => typeof g === 'string' && g)])];
    }
    function drawTabs() {
      const groups = design?.groups?.() || [];
      const extra = [...new Set(items.filter(i => i.kind !== 'skill').map(i => i.group).filter(g => typeof g === 'string' && g && !groups.some(x => x.label === g)))];
      const all = [['all', 'All files'], ['images', 'Images'], ['media', 'Audio & video'], ['documents', 'Documents'], ['skills', 'Skills'], ...groups.map(g => [g.id, g.label]), ...extra.map(g => ['group:' + g, g])];
      if (!all.some(([id]) => id === tab)) tab = 'all';
      tabs.replaceChildren(...all.map(([id, label]) => {
        const t = button(label, () => { tab = id; draw(); }); t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(id === tab)); t.dataset.libraryTab = id; return t;
      }));
      const chosen = groupPick.value;
      groupPick.replaceChildren(...['', ...groupLabels(), '+'].map(g => { const o = el('option', g === '' ? 'No group' : g === '+' ? 'New group…' : g); o.value = g; return o; }));
      groupPick.value = [...groupPick.options].some(o => o.value === chosen) ? chosen : '';
    }
    async function upload(files) {
      if (sessionId() !== sid || !files.length) return;
      let group = groupPick.value;
      if (group === '+') { group = (prompt('Name the new group') || '').trim().slice(0, 60); if (!group) return; }
      addFiles.disabled = true;
      const added = [];
      try {
        for (const file of files) {
          if (file.size > MAX_BYTES) { status.textContent = file.name + ' is over 50 MB and was skipped.'; continue; }
          // A file from a folder keeps its folders: assets/<folder>/<sub>/<file>; the folder names its group.
          const folders = (file.webkitRelativePath || file.relativePath || '').split('/').slice(0, -1)
            .map(part => part.replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^[-.]+/, '').slice(0, 60)).filter(Boolean).slice(0, 6);
          const where = folders.length ? '/' + folders.join('/') : '';
          const fileGroup = group || ((file.webkitRelativePath || file.relativePath || '').split('/').length > 1 ? (file.webkitRelativePath || file.relativePath).split('/')[0].slice(0, 60) : '');
          status.textContent = 'Adding ' + file.name + '…';
          const safe = file.name.replace(/[^a-zA-Z0-9_.-]+/g, '-').replace(/^[-.]+/, '').slice(-120) || 'file';
          if (isSkill(file.name) && !where) {
            // A skill (zip, .skill bundle or SKILL.md) lands in its own folder for Assimilis to assimilate.
            const stem = safe.replace(/\.(skill|zip|md)$/i, '') || 'skill';
            const name = /\.md$/i.test(safe) ? 'SKILL.md' : stem + '.zip';
            await send('api/workspace/upload', new File([file], name, { type: file.type || 'application/zip' }), '.assimilis-library/skills/' + stem);
            added.push({ id: newId(), title: stem, filename: name, path: '.assimilis-library/skills/' + stem, mime: SKILL_MIME, kind: 'skill',
              group: 'Skills', added_at: new Date().toISOString(), source: 'upload' });
            continue;
          }
          if (/\.(tar|tgz|gz|bz2|xz|tbz2|txz)$/i.test(file.name)) { status.textContent = file.name + ': archives are not added; upload the files inside, or a .zip skill.'; continue; }
          const saved = await send('api/workspace/upload', new File([file], safe, { type: file.type }), '.assimilis-library/assets' + where);
          const stem = saved.filename.replace(/\.[^.]+$/, '');
          added.push({ id: newId(), title: file.name.replace(/\.[^.]+$/, '') || stem, filename: saved.filename,
            path: '.assimilis-library/assets' + where + '/' + saved.filename, mime: file.type || saved.mime || 'application/octet-stream',
            ...(fileGroup ? { group: fileGroup } : {}), added_at: new Date().toISOString(), source: 'upload' });
        }
        if (!added.length) return;
        await writeIndex(added);
        for (const item of added) await send('api/workspace/upload', new File([vaultNote(item)], (item.kind === 'skill' ? item.title + '-skill' : item.filename.replace(/\.[^.]+$/, '')) + '.md', { type: 'text/markdown' }), 'assimilis-memory/library');
        status.textContent = added.length + (added.length === 1 ? ' file added' : ' files added') + ' and linked in your memory vault.';
        await load();
      } catch (e) { if (dialog === pop) status.textContent = e.message || 'Upload failed.'; }
      finally { addFiles.disabled = false; picker.value = ''; }
    }
    async function send(route, file, path) {
      const form = new FormData(); form.append('session_id', sid); form.append('path', path); form.append('file', file);
      const r = await fetch(new URL(route, document.baseURI), { method: 'POST', body: form, credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.error || !data.filename) throw new Error(data.error || 'Upload failed (' + r.status + ').');
      return data;
    }
    async function writeIndex(added) {
      const url = new URL('api/file', document.baseURI);
      url.search = new URLSearchParams({ session_id: sid, path: '.assimilis-library/index.json' });
      const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      let index = { version: 1, items: [] }, exists = r.ok;
      if (r.ok) index = JSON.parse((await r.json()).content);
      else if (r.status !== 404) throw new Error('The Library index could not be read.');
      if (index.version !== 1 || !Array.isArray(index.items)) throw new Error('Invalid Library index.');
      index.items.push(...added);
      const save = await fetch(new URL(exists ? 'api/file/save' : 'api/file/create', document.baseURI), { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: sid, path: '.assimilis-library/index.json', content: JSON.stringify(index, null, 2) }) });
      if (!save.ok) throw new Error('The Library index could not be saved.');
    }
    // An Obsidian note per file: front matter for Dataview, links to the Library and its group.
    function vaultNote(item) {
      const q = v => JSON.stringify(String(v));
      return ['---', 'type: library-file', 'title: ' + q(item.title), 'file: ' + q(item.path), 'mime: ' + q(item.mime),
        ...(item.group ? ['group: ' + q(item.group)] : []), 'added: ' + item.added_at, 'tags: [library' + (item.group ? ', ' + q('group/' + item.group.toLowerCase().replace(/[^a-z0-9]+/g, '-')) : '') + ']', '---', '',
        '# ' + item.title, '', 'Added to the [[Design Library]]' + (item.group ? ' in [[' + item.group.replace(/[\[\]|#^]/g, '') + ']]' : '') + '.', '',
        item.kind === 'skill' ? 'Skill folder: `' + item.path + '` (waiting to be assimilated into Assimilis)' : IMAGES.has(item.mime) ? '![[' + item.filename + ']]' : 'File: `' + item.path + '`', ''].join('\n');
    }
    picker.addEventListener('change', () => upload([...picker.files]));
    folderPicker.addEventListener('change', () => { upload([...folderPicker.files]).finally(() => { folderPicker.value = ''; }); });
    // Drag files or whole folders onto the Library.
    async function dropped(entry, prefix, out) {
      if (out.length >= 500) return;
      if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        if (prefix) Object.defineProperty(file, 'relativePath', { value: prefix + file.name });
        out.push(file);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        for (;;) {
          const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
          if (!batch.length) break;
          for (const child of batch) await dropped(child, prefix + entry.name + '/', out);
        }
      }
    }
    pop.addEventListener('dragover', e => { e.preventDefault(); pop.dataset.dropping = 'true'; });
    pop.addEventListener('dragleave', e => { if (e.target === pop) delete pop.dataset.dropping; });
    pop.addEventListener('drop', async e => {
      e.preventDefault(); delete pop.dataset.dropping;
      const entries = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
      const files = [];
      if (entries.length) for (const entry of entries) await dropped(entry, '', files);
      else files.push(...e.dataTransfer.files);
      upload(files);
    });
    function draw() {
      if (sessionId() !== sid) { load(); return; }
      body.replaceChildren(); search.hidden = false;
      drawTabs();
      const group = (design?.groups?.() || []).find(g => g.id === tab);
      const filtered = items.filter(item => (item.title + ' ' + item.filename).toLowerCase().includes(search.value.toLowerCase()))
        .filter(item => tab === 'all' || (tab === 'images' ? IMAGES.has(item.mime) : tab === 'documents' ? !IMAGES.has(item.mime) && !MEDIA.test(item.mime) && item.kind !== 'skill'
          : tab === 'skills' ? item.kind === 'skill' : tab === 'media' ? MEDIA.test(item.mime)
          : group ? group.refs.has(item.id) || item.group === group.label : item.group === tab.slice(6)));
      status.textContent = filtered.length ? `${filtered.length} file${filtered.length === 1 ? '' : 's'}` : 'No files found. Finished files appear here after publishing.';
      const grid = el('div', null, 'as-library-grid');
      for (const item of filtered) {
        const card = el('article', null, 'as-library-card');
        design?.addChoice(item, card);
        const image = IMAGES.has(item.mime);
        if (image) {
          const p = button('', () => preview(item)); p.dataset.libraryPreview = ''; p.setAttribute('aria-label', 'Preview ' + item.title);
          const img = el('img'); img.src = fileURL(item.path, sid); img.alt = item.title; img.loading = 'eager';
          p.append(img); card.append(p);
        } else if (MEDIA.test(item.mime)) {
          const player = el(item.mime.startsWith('video/') ? 'video' : 'audio'); player.controls = true; player.preload = 'metadata';
          player.src = fileURL(item.path, sid); player.className = 'as-library-media'; player.setAttribute('aria-label', item.title); card.append(player);
        } else card.append(el('div', item.kind === 'skill' ? 'SKILL' : item.mime === 'application/zip' ? 'ZIP · All panels' : (item.filename.split('.').pop() || 'File').toUpperCase().slice(0, 6), 'as-library-filetype'));
        card.append(el('h3', item.title), el('p', item.filename, 'as-library-filename'));
        if (item.group) card.append(el('p', item.group, 'as-library-group'));
        const actions = el('div', null, 'as-library-actions');
        if (image) actions.append(button('Preview', () => preview(item)));
        if (item.kind === 'skill') card.append(el('p', 'Skill · saved for Assimilis to assimilate', 'as-library-filename'));
        else actions.append(downloadLink(item));
        card.append(actions); grid.append(card);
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
          typeof item.path === 'string' && ((/^\.assimilis-library\/assets\/(?:[a-zA-Z0-9_.-]+\/){0,6}[a-zA-Z0-9_.-]+$/.test(item.path)
          && !item.path.split('/').slice(1).some(part => part === '.' || part === '..')) ||
          (item.kind === 'skill' && /^\.assimilis-library\/skills\/[a-zA-Z0-9_.-]+$/.test(item.path)))).slice(0, 500);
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
