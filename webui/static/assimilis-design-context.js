/** Reusable design data, never executable skills. Scoped by native session file APIs. */
(function () {
  'use strict';
  const PATH = /^\.assimilis-library\/assets\/[a-zA-Z0-9_.-]+$/;
  const NAME = /^brand-context-[a-f0-9-]{36}\.json$/;
  const IMAGE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  function node(tag, text, cls) {
    const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n;
  }
  function button(text, fn, data) {
    const n = node('button', text); n.type = 'button'; if (data) n.setAttribute(data, ''); n.addEventListener('click', fn); return n;
  }
  function validReference(r) {
    return r && typeof r.id === 'string' && typeof r.path === 'string' && PATH.test(r.path) &&
      typeof r.title === 'string' && typeof r.filename === 'string' && IMAGE.has(r.mime);
  }
  window.AssimilisDesignContext = {
    attach(options) {
      let items = [], selected = new Set(), active = null, contexts = [], busy = false, epoch = 0;
      const ownerSid = options.sid;
      const alive = () => options.alive() && options.sessionId() === ownerSid;
      const controls = node('section', null, 'as-design-controls');
      controls.setAttribute('aria-label', 'Brand contexts');
      const select = node('select'); select.setAttribute('data-design-context-select', ''); select.setAttribute('aria-label', 'Saved brand context');
      const notice = node('p', 'Choose approved images to build a reusable Brand Context.', 'as-library-note');
      notice.setAttribute('data-design-context-status', ''); notice.setAttribute('role', 'status');
      const create = button('Save Brand Context', () => editor(), 'data-design-create');
      const edit = button('Edit references', () => editor(), 'data-design-edit');
      const use = button('Use in chat', () => useContext(), 'data-design-use');
      const row = node('div', null, 'as-design-toolbar'); row.append(select, edit, use, create);
      controls.append(row, notice);
      function displayChoices() {
        select.replaceChildren(); const empty = node('option', 'New brand context…'); empty.value = ''; select.append(empty);
        for (const c of contexts) { const o = node('option', c.brand + ' · ' + c.category); o.value = c.brand_id; select.append(o); }
        select.value = active?.brand_id || '';
        const changed = active && (active.references.length !== selected.size || active.references.some(r => !selected.has(r.id)));
        edit.disabled = !active || !selected.size || busy; use.disabled = !active || changed || busy;
        create.disabled = selected.size === 0 || busy;
        create.textContent = selected.size ? `Save Brand Context (${selected.size})` : 'Select images to save context';
      }
      function choose(c) {
        active = c; selected = new Set(c ? c.references.map(r => r.id) : []);
        displayChoices(); options.draw();
      }
      select.addEventListener('change', () => {
        choose(contexts.find(c => c.brand_id === select.value) || null);
        notice.textContent = active ? `${active.references.length} approved references · ${active.category}. Use in chat prepares a request; it does not send it.` : 'Choose images for a new brand context.';
      });
      async function request(route, body, method = 'GET') {
        if (!alive()) throw new Error('Chat changed. Reopen Design Library before continuing.');
        const url = new URL(route, document.baseURI);
        const opts = { credentials: 'same-origin', cache: 'no-store', method };
        if (method === 'GET') url.search = new URLSearchParams({ session_id: ownerSid, ...body });
        else { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify({ session_id: ownerSid, ...body }); }
        const response = await fetch(url, opts);
        if (!alive()) throw new Error('Chat changed. Reopen Design Library.');
        if (!response.ok) { const e = new Error('Brand Context request failed (' + response.status + '). Refresh or sign in again.'); e.status = response.status; throw e; }
        const data = await response.json(); if (!alive()) throw new Error('Chat changed. Reopen Design Library.'); return data;
      }
      async function readContexts() {
        let listing;
        try { listing = await request('api/list', { path: '.assimilis-library' }); }
        catch (e) { if (e.status === 404) return []; throw e; }
        const files = (listing.entries || []).filter(e => typeof e.name === 'string' && NAME.test(e.name));
        if (files.length > 200) throw new Error('This workspace has more than 200 context versions. Ask Assimilis to archive older versions first.');
        const records = [];
        for (const file of files) {
          const path = '.assimilis-library/' + file.name;
          const result = await request('api/file', { path });
          let c; try { c = JSON.parse(result.content); } catch { continue; }
          if (c.version !== 1 || c.kind !== 'brand-context' || typeof c.brand_id !== 'string' ||
              typeof c.brand !== 'string' || typeof c.category !== 'string' || typeof c.rules !== 'string' ||
              typeof c.saved_at !== 'string' || !Array.isArray(c.references) || !c.references.length ||
              c.references.length > 24 || !c.references.every(r => validReference(r) && r.approved === true && typeof r.description === 'string' && r.description.length <= 1500)) continue;
          records.push({ ...c, path });
        }
        const latest = new Map();
        for (const c of records.sort((a,b) => a.saved_at.localeCompare(b.saved_at) || a.path.localeCompare(b.path))) latest.set(c.brand_id, c);
        return [...latest.values()].sort((a,b) => a.brand.localeCompare(b.brand) || a.category.localeCompare(b.category));
      }
      async function refresh(newItems) {
        const current = ++epoch;
        items = newItems.filter(validReference);
        try {
          const saved = await readContexts(); if (current !== epoch || !alive()) return;
          contexts = saved;
          if (active) active = contexts.find(c => c.brand_id === active.brand_id) || null;
          displayChoices();
        } catch (e) { if (alive() && current === epoch) notice.textContent = e.message; }
      }
      function addChoice(item, card) {
        if (!validReference(item)) return;
        const label = node('label', null, 'as-design-choice');
        const check = node('input'); check.type = 'checkbox'; check.checked = selected.has(item.id);
        check.setAttribute('data-design-select', item.id);
        check.addEventListener('change', () => {
          if (check.checked && selected.size >= 24) { check.checked = false; notice.textContent = 'Choose up to 24 focused reference images per context.'; return; }
          if (check.checked) selected.add(item.id); else selected.delete(item.id);
          displayChoices(); notice.textContent = `${selected.size} image${selected.size === 1 ? '' : 's'} selected for the next saved context.`;
        });
        label.append(check, node('span', 'Use as brand reference')); card.prepend(label);
      }
      function field(form, label, attr, value, multiline = false, max = 100) {
        const wrap = node('label', label, 'as-design-field');
        const input = node(multiline ? 'textarea' : 'input'); input.setAttribute(attr, ''); input.value = value || ''; input.maxLength = max;
        if (multiline) input.rows = 3; else input.type = 'text';
        wrap.append(input); form.append(wrap); return input;
      }
      function useContext() {
        if (!active || !alive()) return;
        options.use(active);
      }
      function editor() {
        if (!alive() || !selected.size || busy) return;
        const refs = new Map([...(active?.references || []), ...items].map(r => [r.id, r]));
        // Preserve saved descriptions: published metadata has no user annotations.
        for (const r of active?.references || []) if (refs.has(r.id)) refs.set(r.id, { ...refs.get(r.id), description: r.description });
        const chosen = [...selected].map(id => refs.get(id)).filter(Boolean);
        if (!chosen.length) return;
        options.dialog.dataset.designEditing = 'true';
        controls.hidden = true; options.search.hidden = true; options.body.replaceChildren();
        const form = node('form', null, 'as-design-editor');
        const back = button('← Images and brand contexts', () => gallery(), 'data-design-back');
        form.append(back, node('h3', active ? 'Refine Brand Context' : 'Create Brand Context'),
          node('p', 'Select only designs you approve. Explain what future work should preserve; this saves design data, not executable code or model training.', 'as-library-note'));
        const brand = field(form, 'Business / brand name', 'data-design-brand', active?.brand);
        const category = field(form, 'Category (for example Logo, Social posts, Video graphics)', 'data-design-category', active?.category);
        const rules = field(form, 'Brand description and design rules — colours, type, layout, tone', 'data-design-rules', active?.rules, true, 4000);
        const avoid = field(form, 'What to avoid (optional)', 'data-design-avoid', active?.avoid, true, 2000);
        brand.required = category.required = rules.required = true;
        const descriptions = new Map();
        for (const r of chosen) {
          const ref = node('section', null, 'as-design-reference');
          const img = node('img'); img.src = options.fileURL(r.path, ownerSid); img.alt = r.title;
          ref.append(img, node('h4', r.title));
          const description = field(ref, 'What should be reused from this image?', 'data-design-reference', r.description || '', true, 1500);
          description.setAttribute('data-design-reference', r.id); descriptions.set(r.id, description);
          form.append(ref);
        }
        const save = node('button', active ? 'Save new version' : 'Save Brand Context'); save.type = 'submit'; save.setAttribute('data-design-save', '');
        form.append(save, notice); notice.textContent = 'References stay private to this workspace. Saving does not send a generation request.';
        form.addEventListener('submit', async e => {
          e.preventDefault(); if (busy || !form.reportValidity() || !alive()) return;
          const brandName = brand.value.trim(), categoryName = category.value.trim(), designRules = rules.value.trim();
          if (!brandName || !categoryName || !designRules) { notice.textContent = 'Enter a business name, category and design description.'; return; }
          busy = true; save.disabled = true;
          const prior = active;
          const same = prior && brandName === prior.brand && categoryName === prior.category;
          const record = { version: 1, kind: 'brand-context', id: crypto.randomUUID(),
            brand_id: same ? prior.brand_id : crypto.randomUUID(), brand: brandName, category: categoryName,
            rules: designRules, avoid: avoid.value.trim(), saved_at: new Date().toISOString(), parent_id: same ? prior.id : null,
            references: chosen.map(r => ({ id: r.id, path: r.path, filename: r.filename, title: r.title, mime: r.mime,
              sha256: typeof r.sha256 === 'string' ? r.sha256 : null, description: descriptions.get(r.id).value.trim(), approved: true })) };
          const path = '.assimilis-library/brand-context-' + record.id + '.json';
          const content = JSON.stringify(record, null, 2) + '\n';
          try {
            const latest = await readContexts();
            if (same && latest.find(c => c.brand_id === prior.brand_id)?.id !== prior.id) throw new Error('A newer context version exists. Close and Refresh before saving; your previous versions are preserved.');
            notice.textContent = 'Saving and verifying…';
            const result = await request('api/file/create', { path, content }, 'POST');
            if (result.ok !== true) throw new Error('Context save was not confirmed.');
            const stored = await request('api/file', { path });
            if (stored.content !== content) throw new Error('Saved content could not be verified. Refresh before trying again.');
            active = { ...record, path }; contexts = latest.filter(c => c.brand_id !== record.brand_id).concat(active);
            gallery(); displayChoices(); notice.textContent = `Saved and verified: ${brandName} · ${categoryName}. Use in chat when ready for your next design.`;
          } catch (error) { if (alive()) notice.textContent = error.message; }
          finally { busy = false; save.disabled = false; displayChoices(); }
        });
        options.body.append(form); options.body.scrollTop = 0; brand.focus();
      }
      function gallery() { delete options.dialog.dataset.designEditing; controls.hidden = false; controls.append(notice); options.search.hidden = false; options.draw(); }
      displayChoices();
      // Design groups for the Library's tabs: one per saved brand context.
      const groups = () => contexts.map(c => ({ id: c.brand_id, label: c.brand + ' · ' + c.category, refs: new Set(c.references.map(r => r.id)) }));
      return { controls, addChoice, refresh, groups };
    }
  };
})();
