/* Assimilis web chat: add to any website
   <script src="https://elevedenbot.tech/assimilis-api/v1/wahgwan/webchat/widget.js" data-account="ACCOUNT_ID"
           data-title="Chat with us" data-color="#3d8c6e" defer></script>
   Messages go to the business's Assimilis inbox; replies come back here. */
(function () {
  'use strict';
  var script = document.currentScript;
  var account = script && script.getAttribute('data-account');
  if (!account || !/^[A-Za-z0-9_-]{1,128}$/.test(account)) return;
  var origin = new URL(script.src).origin;
  var url = origin + '/assimilis-api/v1/wahgwan/webchat/' + encodeURIComponent(account) + '/messages';
  var title = (script.getAttribute('data-title') || 'Chat with us').slice(0, 60);
  var color = /^#[0-9a-fA-F]{3,8}$/.test(script.getAttribute('data-color') || '') ? script.getAttribute('data-color') : '#3d8c6e';
  var key = 'assimilis-webchat-' + account;
  var visitor = null;
  try { visitor = localStorage.getItem(key); } catch (e) { /* private mode */ }
  if (!visitor || !/^[A-Za-z0-9_-]{22,64}$/.test(visitor)) {
    var bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
    visitor = btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { localStorage.setItem(key, visitor); } catch (e) { /* kept for this visit only */ }
  }
  var cursor = 0, open = false, timer = null, seen = 0;

  var host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483000';
  var root = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
  root.innerHTML = '<style>' +
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,sans-serif}' +
    '.b{width:56px;height:56px;border-radius:50%;border:0;background:' + color + ';color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);font-size:24px;position:relative}' +
    '.dot{position:absolute;top:6px;right:6px;width:12px;height:12px;border-radius:50%;background:#e5534b;display:none}' +
    '.p{position:absolute;right:0;bottom:68px;width:min(340px,calc(100vw - 36px));height:min(460px,calc(100vh - 110px));background:#fff;color:#111;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);display:none;flex-direction:column;overflow:hidden}' +
    '.h{background:' + color + ';color:#fff;padding:12px 14px;font-weight:600;display:flex;justify-content:space-between;align-items:center}' +
    '.h button{background:none;border:0;color:#fff;font-size:20px;cursor:pointer}' +
    '.m{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}' +
    '.m div{max-width:80%;padding:8px 11px;border-radius:12px;font-size:14px;line-height:1.35;white-space:pre-wrap;word-wrap:break-word}' +
    '.you{align-self:flex-end;background:' + color + ';color:#fff}.biz{align-self:flex-start;background:#fff;border:1px solid #e3e5e8}' +
    '.e{color:#b42318;font-size:12px;padding:0 12px}' +
    'form{display:flex;gap:6px;padding:10px;border-top:1px solid #e3e5e8}' +
    'textarea{flex:1;resize:none;border:1px solid #d0d4da;border-radius:10px;padding:8px;font-size:14px;height:40px}' +
    'form button{border:0;border-radius:10px;background:' + color + ';color:#fff;padding:0 14px;cursor:pointer;font-weight:600}' +
    '</style>' +
    '<div class="p" role="dialog" aria-label="' + title.replace(/"/g, '') + '"><div class="h"><span></span><button type="button" aria-label="Close">×</button></div>' +
    '<div class="m" aria-live="polite"></div><div class="e"></div>' +
    '<form><textarea maxlength="2000" placeholder="Type a message" aria-label="Message"></textarea><button>Send</button></form></div>' +
    '<button class="b" type="button" aria-label="' + title.replace(/"/g, '') + '">💬<span class="dot"></span></button>';
  var panel = root.querySelector('.p'), list = root.querySelector('.m'), err = root.querySelector('.e');
  var bubble = root.querySelector('.b'), dot = root.querySelector('.dot'), input = root.querySelector('textarea');
  root.querySelector('.h span').textContent = title;

  function add(m) {
    var d = document.createElement('div');
    d.className = m.from === 'you' ? 'you' : 'biz';
    d.textContent = m.text;                       // text only, never HTML
    list.appendChild(d);
    list.scrollTop = list.scrollHeight;
  }
  function poll() {
    fetch(url + '?visitor=' + encodeURIComponent(visitor) + '&after=' + cursor)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        (d.messages || []).forEach(function (m) { add(m); if (m.from !== 'you' && !open) seen += 1; });
        cursor = d.cursor || cursor;
        dot.style.display = seen && !open ? 'block' : 'none';
      }).catch(function () { /* try again later */ });
  }
  function schedule() { clearInterval(timer); timer = setInterval(poll, open ? 4000 : 20000); }
  bubble.addEventListener('click', function () {
    open = !open; panel.style.display = open ? 'flex' : 'none';
    if (open) { seen = 0; dot.style.display = 'none'; input.focus(); poll(); }
    schedule();
  });
  root.querySelector('.h button').addEventListener('click', function () { bubble.click(); });
  root.querySelector('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = input.value.trim(); if (!text) return;
    var id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    err.textContent = '';
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitor: visitor, text: text, client_id: id }) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'Not sent'); }); })
      .then(function () { input.value = ''; poll(); })
      .catch(function (e) { err.textContent = e.message; });
  });
  input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); root.querySelector('form').requestSubmit(); } });
  document.body.appendChild(host);
  poll(); schedule();
})();
