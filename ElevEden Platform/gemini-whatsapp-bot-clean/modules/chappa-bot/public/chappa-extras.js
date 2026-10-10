/* Chappa extras: pixel wordmark, file navigator, custom command capture. Loaded after app.js. */
(() => {
const $ = s => document.querySelector(s), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* 1. Wordmark: hand-built 5x7 glyphs so the H is square and even */
const G = { C: ['.XXX.', 'X...X', 'X....', 'X....', 'X....', 'X...X', '.XXX.'], H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'], P: ['XXXX.', 'X...X', 'X...X', 'XXXX.', 'X....', 'X....', 'X....'] };
const word = 'CHAPPA', CW = 8, CH = 9, cols = word.length * 6 - 1;
const title = $('.brand-title');
if (title) {
  const cv = el('canvas'); cv.width = cols * CW; cv.height = 7 * CH; cv.style.cssText = 'width:100%;max-width:230px;display:block';
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'CHAPPA'); title.replaceWith(cv);
  const x = cv.getContext('2d'), cells = [];
  [...word].forEach((l, i) => G[l].forEach((row, r) => [...row].forEach((v, c) => { if (v === 'X') cells.push({ x: (i * 6 + c) * CW + CW / 2, y: r * CH + CH / 2, ch: Math.random() < .5 ? '1' : '0' }); })));
  x.font = 'bold 11px ui-monospace,Consolas,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  (function f() { x.clearRect(0, 0, cv.width, cv.height);
    cells.forEach(c => { if (!calm && Math.random() < .02) c.ch = c.ch === '1' ? '0' : '1'; x.fillStyle = Math.random() < .03 ? '#fff' : '#ff2a4d'; x.fillText(c.ch, c.x, c.y); });
    requestAnimationFrame(f); })();
}

/* 2. Navigator */
const sel = $('#global-cwd-select'), host = sel && sel.parentElement;
if (!host) return;
const st = document.createElement('style');
st.textContent = `
#nav-panel{position:fixed;left:300px;top:64px;width:min(460px,92vw);max-height:78vh;display:flex;flex-direction:column;background:var(--bg-sidebar);border:1px solid var(--primary);border-radius:10px;z-index:60;box-shadow:0 12px 40px #000c}
#nav-panel.hidden{display:none}#nav-panel header{padding:10px 12px;border-bottom:1px solid var(--border-color);display:flex;gap:6px;flex-wrap:wrap}
#nav-panel button,#nav-panel input,#nav-panel textarea{font:inherit;color:var(--text-main);background:var(--bg-input);border:1px solid var(--border-color);border-radius:6px;padding:5px 9px}
#nav-panel button{cursor:pointer}#nav-panel button:hover{border-color:var(--primary)}#nav-panel button.go{background:var(--primary);border-color:var(--primary);color:#fff;font-weight:600}
#nav-path{font:12px ui-monospace,Consolas,monospace;color:var(--text-muted);padding:6px 12px;word-break:break-all}
#nav-list{overflow:auto;flex:1;min-height:120px;padding:4px 6px}#nav-list div{padding:5px 8px;border-radius:6px;cursor:pointer;display:flex;gap:8px}
#nav-list div:hover,#nav-list div.on{background:var(--bg-surface)}#nav-list .d{color:var(--accent)}
#nav-detail{border-top:1px solid var(--border-color);padding:10px 12px;display:none;gap:6px;flex-direction:column;overflow:auto;max-height:46vh}
#nav-detail textarea{width:100%;font:12px ui-monospace,Consolas,monospace}#nav-detail .row{display:grid;grid-template-columns:1fr 1.6fr auto;gap:6px}
#nav-msg{font-size:12px;color:var(--accent)}`;
document.head.append(st);
const btn = el('button', 'btn btn-sm btn-secondary', '<i class="fa-solid fa-sitemap"></i> Files'); btn.type = 'button'; btn.title = 'Navigate Ubuntu and PC folders';
sel.before(btn);
const P = el('div', 'hidden'); P.id = 'nav-panel';
P.innerHTML = `<header><button data-go="~">Home</button><button data-go="/mnt/c/Users/shaki/Desktop">Desktop</button><button data-go="/home/code/yuhtooredeye">yuhtooredeye</button><button data-go="/mnt/c">PC (C:)</button><button data-go="/home/code/my_osint_env">my_osint_env</button><button id="nav-up">Up ..</button><input id="nav-q" placeholder="Filter this folder" style="flex:1;min-width:120px"><button id="nav-use" class="go">Use this folder</button></header>
<div id="nav-path"></div><div id="nav-list"></div>
<div id="nav-detail"><b id="nav-file"></b><textarea id="nav-text" rows="6" readonly></textarea>
<b>Custom commands <small style="color:var(--text-muted)">use {name} for inputs, e.g. -d {domain} -b all</small></b><div id="nav-cmds"></div>
<div style="display:flex;gap:6px;flex-wrap:wrap"><button id="nav-add">+ Command</button><input id="nav-bin" placeholder="binary (e.g. theHarvester)" style="width:170px"><button id="nav-save" class="go">Save as tool</button><button id="nav-ag">Send to Antigravity</button></div><div id="nav-msg"></div></div>`;
document.body.append(P);
let cur = '~', all = [], pick = null;
const $p = s => P.querySelector(s);
async function ls(p) {
  $p('#nav-path').textContent = 'Loading ' + p + ' ...';
  try { const r = await fetch('/api/ls?path=' + encodeURIComponent(p)); const d = await r.json(); if (!r.ok) throw new Error(d.error);
    cur = d.path; all = d.entries; $p('#nav-path').textContent = cur; $p('#nav-q').value = ''; draw(); }
  catch (e) { $p('#nav-path').textContent = 'Error: ' + e.message; }
}
function draw() {
  const q = $p('#nav-q').value.toLowerCase();
  $p('#nav-list').innerHTML = '';
  all.filter(e => e.name.toLowerCase().includes(q)).forEach(e => {
    const d = el('div', '', `<span class="${e.dir ? 'd' : ''}">${e.dir ? '&#128193;' : '&#128196;'}</span><span>${esc(e.name)}</span>`);
    d.onclick = () => e.dir ? ls(cur.replace(/\/$/, '') + '/' + e.name) : open(cur.replace(/\/$/, '') + '/' + e.name);
    $p('#nav-list').append(d); });
}
function useDir(p) {
  let o = [...sel.options].find(x => x.value === p);
  if (!o) { o = new Option(p, p); sel.add(o); }
  sel.value = p; sel.dispatchEvent(new Event('change', { bubbles: true }));
}
function addRow(label = '', line = '') {
  const r = el('div', 'row', '<input placeholder="Label (e.g. Quick scan)"><input placeholder="args: -d {domain} -b all"><button>x</button>');
  const i = r.querySelectorAll('input'); i[0].value = label; i[1].value = line; r.querySelector('button').onclick = () => r.remove(); $p('#nav-cmds').append(r);
}
const cmds = () => [...$p('#nav-cmds').querySelectorAll('.row')].map(r => { const [a, b] = r.querySelectorAll('input'); const args = b.value.trim().split(/\s+/).filter(Boolean);
  const names = [...new Set((b.value.match(/\{([a-zA-Z0-9_-]+)\}/g) || []).map(s => s.slice(1, -1)))];
  return { label: a.value.trim(), args_template: args, fields: names.map(n => ({ name: n, label: n, required: true })) }; }).filter(c => c.label);
async function open(p) {
  pick = { path: p }; $p('#nav-detail').style.display = 'flex'; $p('#nav-file').textContent = p; $p('#nav-text').value = 'Reading ...'; $p('#nav-msg').textContent = '';
  try { const d = await (await fetch('/api/inspect?path=' + encodeURIComponent(p))).json(); pick.text = d.binary ? '' : d.text || ''; $p('#nav-text').value = d.binary ? '[binary file]' : d.text || d.error || '';
    const base = p.split('/').pop().replace(/\.[^.]+$/, ''); if (!$p('#nav-bin').value) $p('#nav-bin').value = base; if (!$p('#nav-cmds').children.length) addRow(); }
  catch (e) { $p('#nav-text').value = 'Error: ' + e.message; }
}
const say = t => $p('#nav-msg').textContent = t;
btn.onclick = () => { P.classList.toggle('hidden'); if (!P.classList.contains('hidden') && !all.length) ls(sel.value || '~'); };
P.querySelectorAll('[data-go]').forEach(b => b.onclick = () => ls(b.dataset.go));
$p('#nav-up').onclick = () => ls(cur.replace(/\/[^/]+\/?$/, '') || '/');
$p('#nav-q').oninput = draw; $p('#nav-use').onclick = () => { useDir(cur); P.classList.add('hidden'); };
$p('#nav-add').onclick = () => addRow();
$p('#nav-save').onclick = async () => {
  const c = cmds(), binary = $p('#nav-bin').value.trim(); if (!c.length || !binary) return say('Add a binary and at least one command.');
  const r = await fetch('/api/custom-tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: binary, binary, commands: c, description: 'Custom commands from ' + (pick && pick.path) }) });
  const d = await r.json(); say(d.note || d.error); if (r.ok && d.saved === 'live') document.dispatchEvent(new Event('chappa-tools-changed'));
};
$p('#nav-ag').onclick = async () => {
  const r = await fetch('/api/antigravity-inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: $p('#nav-bin').value || 'task', sourcePath: pick && pick.path, sourceText: pick && pick.text, commands: cmds() }) });
  const d = await r.json(); if (!r.ok) return say(d.error);
  try { await navigator.clipboard.writeText(d.prompt); say('Copied. Paste into Antigravity. Also saved: ' + d.file); } catch { say('Saved: ' + d.file); }
};
})();
