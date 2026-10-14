/* Instant bot launcher, company branding and customer spreadsheet panels for the Business instances page.
   Loaded after the page's own script; uses its globals ($, api, selected, instances, refresh, choose, error). */
(() => {
  'use strict';
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) k === 'class' ? n.className = v : k === 'text' ? n.textContent = v : n.setAttribute(k, v);
    for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
    return n;
  };
  const call = async (path, method = 'GET', body) => {
    const r = await fetch('/api/instances' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Eleveden-Request': '1' }, body: body ? JSON.stringify(body) : undefined });
    const ct = r.headers.get('content-type') || '';
    const d = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error(d.error || 'Request failed');
    return d;
  };
  const readFile = file => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(new Error('Could not read that file')); f.readAsDataURL(file); });
  const style = el('style', { text: `
    .lx{display:grid;gap:10px}.lx label{margin:6px 0 3px;font-size:13px;color:#aab9c9}.lx .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .lx-logo{display:flex;gap:14px;align-items:center}.lx-logo img,.lx-logo .ph{width:84px;height:84px;border-radius:50%;object-fit:cover;background:#0c1520;border:1px solid #3a4e60;display:grid;place-items:center;color:#7e93a6;font-size:11px;text-align:center}
    #launchBtn{width:100%;background:#15755e;border-color:#40d5b1;font-weight:600;margin-bottom:8px}
    .lx-table{width:100%;border-collapse:collapse;font-size:13px}.lx-table th,.lx-table td{padding:6px 8px;border-bottom:1px solid #253747;text-align:left;vertical-align:top}
    .lx-pill{padding:2px 8px;border-radius:99px;font-size:11px;background:#253747}.lx-pill.warn{background:#6b3b12}.lx-pill.ok{background:#15553f}
    #launchModal{max-width:680px}#launchModal form{max-height:78vh;overflow:auto;padding-right:6px}
    .lx-note{font-size:12px;color:#8ea3b7;margin:4px 0}.lx-err{color:#ffaeae;white-space:pre-wrap;min-height:1em}
  ` });
  document.head.append(style);

  // ---------- Launch dialog ----------
  const f = {}; // field refs
  const field = (key, label, node) => { f[key] = node; return el('div', {}, el('label', { text: label }), node); };
  const logoImg = el('div', { class: 'ph', text: 'No logo yet' });
  const logoPick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  let logoData = '';
  logoPick.onchange = async () => {
    const file = logoPick.files[0]; if (!file) return;
    if (file.size > 3 * 1024 * 1024) { launchErr.textContent = 'Logo must be under 3 MB'; logoPick.value = ''; return; }
    logoData = await readFile(file); const img = el('img', { alt: 'Logo preview', src: logoData }); logoImg.replaceWith(img); logoRef.img = img;
  };
  const logoRef = { img: logoImg };
  const launchErr = el('div', { class: 'lx-err', role: 'alert' });
  const go = el('button', { class: 'primary', type: 'submit', text: '⚡ Create bot' });
  const form = el('form', { class: 'lx' },
    el('h2', { text: '⚡ Launch a new WhatsApp bot' }),
    el('p', { class: 'lx-note', text: 'Fill in the basics. The bot is created, branded with the company name and logo, and ready to link to its phone in seconds. You can fine-tune everything afterwards.' }),
    field('company', 'Company name *', el('input', { required: '', maxlength: '80', placeholder: 'Eleveden Media Marketing' })),
    el('div', { class: 'lx-logo' }, logoImg, el('div', {}, el('label', { text: 'Company logo (becomes the WhatsApp profile photo)' }), logoPick)),
    el('div', { class: 'two' }, field('industry', 'Type of business', el('select')), field('tone', 'Voice', el('select'))),
    field('about', 'What does the business do?', el('textarea', { style: 'min-height:70px', maxlength: '1200', placeholder: 'We help Jamaican businesses grow with social media, branding and video.' })),
    field('offers', 'Products / services and prices (one per line, only what you want the bot to quote)', el('textarea', { style: 'min-height:90px', placeholder: 'Social media management - $45,000 JMD / month\nLogo and brand kit - $30,000 JMD' })),
    el('div', { class: 'two' }, field('hours', 'Opening hours', el('input', { placeholder: 'Mon-Fri 9am-5pm' })), field('location', 'Location', el('input', { placeholder: 'Kingston, Jamaica' }))),
    el('div', { class: 'two' }, field('phone', 'Bot WhatsApp number (with country code)', el('input', { inputmode: 'tel', placeholder: '1876…' })), field('ownerPhone', 'Owner number for alerts', el('input', { inputmode: 'tel', placeholder: '1876…' }))),
    el('label', {}, f.start = el('input', { type: 'checkbox', checked: '', style: 'width:auto;margin-right:8px' }), 'Start the phone now and show the QR code'),
    launchErr,
    el('div', { class: 'row' }, go, el('button', { type: 'button', text: 'Cancel', onclick: () => modal.close() }))
  );
  const modal = el('dialog', { id: 'launchModal' }, form);
  document.body.append(modal);
  call('/quick/options').then(o => {
    f.industry.replaceChildren(...o.industries.map(i => el('option', { value: i.id, text: i.label })));
    f.tone.replaceChildren(...[['friendly', 'Friendly'], ['professional', 'Professional'], ['jamaican', 'Relaxed Jamaican'], ['luxury', 'Refined']].filter(([v]) => o.tones.includes(v)).map(([v, t]) => el('option', { value: v, text: t })));
  }).catch(() => { f.industry.replaceChildren(el('option', { value: 'generic', text: 'Any business' })); f.tone.replaceChildren(el('option', { value: 'friendly', text: 'Friendly' })); });
  form.onsubmit = async ev => {
    ev.preventDefault(); launchErr.textContent = ''; go.disabled = true; go.textContent = 'Creating…';
    try {
      const created = await call('/quick', 'POST', {
        company: f.company.value, industry: f.industry.value, tone: f.tone.value, about: f.about.value, offers: f.offers.value, hours: f.hours.value, location: f.location.value,
        phone: f.phone.value, ownerPhone: f.ownerPhone.value, logoDataUrl: logoData || undefined, start: f.start.checked
      });
      modal.close(); form.reset(); logoData = ''; logoRef.img.replaceWith(logoImg); logoRef.img = logoImg;
      await refresh(); const inst = instances.find(i => i.id === created.id); if (inst) choose(inst);
      if (created.startError) error(new Error('Bot created, but the phone did not start: ' + created.startError));
      else if (f.start.checked) waitForQr(created.id);
    } catch (e) { launchErr.textContent = e.message; }
    finally { go.disabled = false; go.textContent = '⚡ Create bot'; }
  };
  function waitForQr(id, tries = 0) {
    if (selected !== id || tries > 25) return;
    refresh().then(() => { const i = instances.find(x => x.id === id); if (i?.hasQr) $('refreshQr').click(); else if (i?.status !== 'connected') setTimeout(() => waitForQr(id, tries + 1), 1500); });
  }
  const launchBtn = el('button', { id: 'launchBtn', type: 'button', text: '⚡ Launch new bot', title: 'Create a new business bot from the company name and logo in seconds' });
  launchBtn.onclick = () => modal.showModal();
  $('new').before(launchBtn);

  // ---------- Brand + customers cards (shown for the selected business) ----------
  const brandStatus = el('div', { class: 'lx-note' });
  const brandImg = el('img', { alt: 'Company logo', style: 'width:84px;height:84px;border-radius:50%;object-fit:cover;background:#0c1520;border:1px solid #3a4e60', hidden: '' });
  const brandPick = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const brandMsg = el('div', { class: 'lx-note', role: 'status' });
  brandPick.onchange = async () => {
    const file = brandPick.files[0]; if (!file || !selected) return;
    try { brandMsg.textContent = 'Uploading…'; await call('/' + selected + '/logo', 'PUT', { image: await readFile(file) }); brandMsg.textContent = 'Logo saved. Press “Apply to WhatsApp” to put it on the phone.'; loadBrand(); } catch (e) { brandMsg.textContent = e.message; }
    brandPick.value = '';
  };
  const applyBtn = el('button', { type: 'button', text: 'Apply name & photo to WhatsApp' });
  applyBtn.onclick = async () => {
    try { brandMsg.textContent = 'Applying…'; const r = await call('/' + selected + '/brand/apply', 'POST'); brandMsg.textContent = `Name: ${r.name}. Photo: ${r.photo}.` + (r.name === 'not_allowed' ? ' (WhatsApp does not let linked sessions rename Business accounts; set the name in the WhatsApp Business app.)' : '') + (r.error ? ' ' + r.error : ''); } catch (e) { brandMsg.textContent = e.message; }
  };
  const brandCard = el('div', { id: 'brandCard', class: 'card', hidden: '' }, el('h2', { text: 'Company branding' }),
    el('div', { class: 'lx-logo' }, brandImg, el('div', {}, brandStatus, brandPick)), el('div', { class: 'row' }, applyBtn), brandMsg);

  const tbody = el('tbody'); const countNote = el('div', { class: 'lx-note' });
  const sheetUrl = el('input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec' });
  const sheetSecret = el('input', { type: 'password', placeholder: 'Shared secret (optional but recommended)', autocomplete: 'off' });
  const sheetOn = el('input', { type: 'checkbox', style: 'width:auto;margin-right:8px' });
  const sheetMsgs = el('input', { type: 'checkbox', checked: '', style: 'width:auto;margin-right:8px' });
  const sheetMsg = el('div', { class: 'lx-note', role: 'status' });
  let appsScript = '';
  const csvLink = el('a', { href: '#', text: '⬇ Download spreadsheet (CSV)', style: 'color:#62e1ba' });
  const saveSheet = el('button', { type: 'button', text: 'Save sheet link' });
  saveSheet.onclick = async () => {
    try { const s = await call('/' + selected + '/sheet', 'PUT', { enabled: sheetOn.checked, webhookUrl: sheetUrl.value, secret: sheetSecret.value || undefined, includeMessages: sheetMsgs.checked }); sheetSecret.value = ''; showSheet(s); sheetMsg.textContent = s.enabled ? 'Saved. New and changed customers are sent to your sheet automatically.' : 'Saved (sync is off).'; } catch (e) { sheetMsg.textContent = e.message; }
  };
  const syncBtn = el('button', { type: 'button', text: 'Send all customers now' });
  syncBtn.onclick = async () => { try { sheetMsg.textContent = 'Sending…'; const r = await call('/' + selected + '/sheet/sync', 'POST'); sheetMsg.textContent = `Sent ${r.sent}${r.failed ? `, ${r.failed} failed` : ''}.`; } catch (e) { sheetMsg.textContent = e.message; } };
  const copyScript = el('button', { type: 'button', text: 'Copy Google Sheets script' });
  copyScript.onclick = async () => { try { await navigator.clipboard.writeText(appsScript); sheetMsg.textContent = 'Copied. In your Google Sheet: Extensions → Apps Script → paste → Deploy as web app → paste the web app address above.'; } catch { sheetMsg.textContent = 'Copy failed; select the script from the CSV guide instead.'; } };
  const refreshBtn = el('button', { type: 'button', text: 'Refresh', onclick: () => loadCustomers() });
  const custCard = el('div', { id: 'customersCard', class: 'card', hidden: '' },
    el('h2', { text: 'Customer spreadsheet' }),
    el('p', { class: 'lx-note', text: 'Everyone who messages this bot is logged here automatically (phone, name, stage, counts and last messages). Passwords/keys are never exported. Only you see this, and it only leaves this system if you add a sheet link below.' }),
    el('div', { class: 'row' }, refreshBtn, csvLink),
    countNote,
    el('div', { style: 'overflow:auto;max-height:340px' }, el('table', { class: 'lx-table' }, el('thead', {}, el('tr', {}, ['Phone', 'Name', 'Status', 'Stage', 'Last contact', 'In', 'Out', 'Staff'].map(h => el('th', { text: h })))), tbody)),
    el('details', { style: 'margin-top:12px' }, el('summary', { text: 'Send to Google Sheets / another spreadsheet app' }),
      el('label', { text: 'Sheet web address (https)' }), sheetUrl, el('label', { text: 'Secret' }), sheetSecret,
      el('label', {}, sheetOn, 'Send each customer to this sheet automatically'),
      el('label', {}, sheetMsgs, 'Include the last customer message and last reply'),
      el('div', { class: 'row' }, saveSheet, syncBtn, copyScript), sheetMsg));
  $('profiles').after(custCard); $('connection').before(brandCard);

  function showSheet(s) {
    sheetUrl.value = s.webhookUrl || ''; sheetOn.checked = !!s.enabled; sheetMsgs.checked = s.includeMessages !== false; appsScript = s.script || '';
    sheetSecret.placeholder = s.hasSecret ? 'Secret saved (type to replace)' : 'Shared secret (optional but recommended)';
    if (s.lastError) sheetMsg.textContent = 'Last sync problem: ' + s.lastError; else if (s.lastSyncAt) sheetMsg.textContent = 'Last sent ' + new Date(s.lastSyncAt).toLocaleString() + ' · ' + (s.count || 0) + ' updates';
  }
  async function loadCustomers() {
    if (!selected) return;
    try {
      const d = await call('/' + selected + '/customers');
      tbody.replaceChildren(...d.customers.map(c => el('tr', {}, el('td', { text: c.phone }), el('td', { text: c.name }),
        el('td', {}, el('span', { class: 'lx-pill ' + (c.status === 'Needs staff' ? 'warn' : c.status === 'Bot handling' ? 'ok' : ''), text: c.status })),
        el('td', { text: c.stage }), el('td', { text: c.last_contact ? new Date(c.last_contact).toLocaleString() : '' }),
        el('td', { text: c.messages_in }), el('td', { text: c.messages_out }), el('td', { text: c.staff_messages }))));
      countNote.textContent = d.customers.length + ' customer' + (d.customers.length === 1 ? '' : 's') + ' logged';
      csvLink.href = '/api/instances/' + selected + '/customers.csv'; showSheet(d.sheet);
    } catch (e) { countNote.textContent = e.message; }
  }
  async function loadBrand() {
    const inst = instances.find(i => i.id === selected); if (!inst) return;
    const applied = inst.brand?.applied;
    brandStatus.textContent = (inst.brand?.company || inst.label) + (applied ? ` · last applied ${new Date(applied.at).toLocaleString()} (name: ${applied.name}, photo: ${applied.photo})` : ' · not applied to WhatsApp yet (happens automatically when the phone connects)');
    try { const r = await fetch('/api/instances/' + selected + '/logo?ts=' + Date.now(), { headers: { 'X-Eleveden-Request': '1' } }); if (r.ok) { brandImg.src = URL.createObjectURL(await r.blob()); brandImg.hidden = false; } else brandImg.hidden = true; } catch { brandImg.hidden = true; }
  }
  const baseChoose = window.choose;
  window.choose = function (i) {
    baseChoose(i);
    custCard.hidden = brandCard.hidden = !i;
    tbody.replaceChildren(); sheetMsg.textContent = ''; brandMsg.textContent = '';
    if (i) { loadCustomers(); loadBrand(); }
  };
})();
