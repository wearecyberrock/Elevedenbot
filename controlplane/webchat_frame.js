/* Assimilis web chat: the page inside Chatwoot's website SDK (copy-first, 2026-11-17). Our own code.

   A website loads Chatwoot's own SDK (controlplane/webchat_sdk/, made from components/chatwoot by
   webui/scripts/gen_chatwoot.mjs). The SDK draws Chatwoot's bubble and opens this page in its iframe
   (<baseUrl>/widget?website_token=<account>). Chatwoot's own widget there is a Vue app that can't be built here, so this
   page takes its place and speaks the SDK's messages (components/chatwoot/app/javascript/sdk/IFrameHelper.js): a string
   "chatwoot-widget:" and JSON, both ways.
   * Sent: loaded (the visitor id, which the SDK keeps in its cw_conversation cookie on the website, and the colour),
     setBubbleLabel, handleNotificationDot (replies while it's closed), playAudio, closeWindow.
   * Taken, from the window that framed it only: config-set (welcome title and text, dark mode), toggle-open,
     toggle-close-button, set-user (the name only), set-color-scheme. The SDK's other calls (labels, attributes, locale)
     do nothing here.
   The words are Chatwoot's widget words (its widget/i18n/locale/en.json). Messages go to the same visitor routes as
   webchat_widget.js, and text is only ever shown as text. */
(function () {
  'use strict';
  var cfg = JSON.parse(document.getElementById('cw-config').textContent);
  var W = cfg.words;
  var PREFIX = 'chatwoot-widget:';
  var framed = window.parent !== window;
  var VISITOR = /^[A-Za-z0-9_-]{22,64}$/;
  var url = encodeURIComponent(cfg.account) + '/messages';
  var key = 'assimilis-webchat-' + cfg.account;
  var visitor = VISITOR.test(cfg.visitor || '') ? cfg.visitor : null;
  if (!visitor) { try { visitor = localStorage.getItem(key); } catch (e) { /* storage off */ } }
  if (!visitor || !VISITOR.test(visitor)) {
    var bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
    visitor = btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  try { localStorage.setItem(key, visitor); } catch (e) { /* the SDK's cookie keeps it on the website */ }

  var open = !framed, unread = 0, cursor = 0, primed = false, timer = null, name = null;

  function send(event, data) {
    if (!framed) return;
    var message = { event: event };
    for (var k in data || {}) message[k] = data[k];
    window.parent.postMessage(PREFIX + JSON.stringify(message), '*');   // as Chatwoot's widget does
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  var root = el('div', 'cw');
  var head = el('header', 'cw-h');
  var heading = el('div', 'cw-hd');
  var title = el('h1', 'cw-t', W.label);
  var about = el('p', 'cw-d');
  about.hidden = true;
  heading.appendChild(title); heading.appendChild(about);
  var close = el('button', 'cw-x', '×');
  close.type = 'button'; close.hidden = true; close.setAttribute('aria-label', W.close);
  head.appendChild(heading); head.appendChild(close);
  var list = el('div', 'cw-m');
  list.setAttribute('role', 'log'); list.setAttribute('aria-live', 'polite');
  var err = el('p', 'cw-e');
  err.setAttribute('role', 'alert');
  var form = el('form', 'cw-f');
  var input = el('textarea');
  input.maxLength = 2000; input.rows = 1; input.placeholder = W.placeholder; input.setAttribute('aria-label', W.placeholder);
  var go = el('button', 'cw-s', W.send);
  go.type = 'submit';
  form.appendChild(input); form.appendChild(go);
  root.appendChild(head); root.appendChild(list); root.appendChild(err); root.appendChild(form);
  document.body.appendChild(root);
  document.documentElement.style.setProperty('--cw-accent', /^#[0-9a-fA-F]{6}$/.test(cfg.color) ? cfg.color : '#3d8c6e');

  function add(m) {
    var row = el('div', 'cw-r ' + (m.from === 'you' ? 'you' : 'biz'));
    var bubble = el('div', 'cw-b', m.text);   // text only, never HTML
    if (m.from === 'you') bubble.setAttribute('aria-label', W.you + ': ' + m.text);
    row.appendChild(bubble);
    list.appendChild(row);
    list.scrollTop = list.scrollHeight;
  }

  function poll() {
    fetch(url + '?visitor=' + encodeURIComponent(visitor) + '&after=' + cursor, { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        var fresh = 0;
        (d.messages || []).forEach(function (m) { add(m); if (m.from !== 'you') fresh += 1; });
        cursor = d.cursor || cursor;
        if (primed && fresh && !open) {
          unread += fresh;
          send('handleNotificationDot', { unreadMessageCount: unread });
          send('playAudio');
        }
        primed = true;
      })
      .catch(function () { /* try again at the next poll */ });
  }
  function schedule() { clearInterval(timer); timer = setInterval(poll, open ? 4000 : 20000); }

  function setOpen(isOpen) {
    open = !!isOpen;
    if (open) {
      unread = 0;
      send('handleNotificationDot', { unreadMessageCount: 0 });
      poll();
      setTimeout(function () { input.focus(); }, 50);
    }
    schedule();
  }

  function scheme(mode) {
    document.documentElement.classList.toggle('cw-auto', mode === 'auto');
  }

  window.addEventListener('message', function (e) {
    if (!framed || e.source !== window.parent || typeof e.data !== 'string' || e.data.indexOf(PREFIX) !== 0) return;
    var m;
    try { m = JSON.parse(e.data.slice(PREFIX.length)); } catch (x) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.event === 'config-set') {
      if (typeof m.welcomeTitle === 'string' && m.welcomeTitle.trim()) title.textContent = m.welcomeTitle.slice(0, 80);
      if (typeof m.welcomeDescription === 'string' && m.welcomeDescription.trim()) {
        about.textContent = m.welcomeDescription.slice(0, 300); about.hidden = false;
      }
      scheme(m.darkMode);
    } else if (m.event === 'toggle-open') {
      setOpen(m.isOpen);
    } else if (m.event === 'toggle-close-button') {
      close.hidden = !m.isMobile;
    } else if (m.event === 'set-user') {
      var n = m.user && typeof m.user.name === 'string' ? m.user.name.trim().slice(0, 80) : '';
      name = n || null;
    } else if (m.event === 'set-color-scheme') {
      scheme(m.darkMode);
    }
  });

  close.addEventListener('click', function () { send('closeWindow'); setOpen(false); });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    var body = { visitor: visitor, text: text, client_id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) };
    if (name) body.name = name;
    err.textContent = '';
    go.disabled = true;
    fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || W.not_sent); }); })
      .then(function () { input.value = ''; poll(); })
      .catch(function (e) { err.textContent = e && e.message && e.message !== 'Failed to fetch' ? e.message : W.not_sent; })
      .then(function () { go.disabled = false; });
  });
  input.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); form.requestSubmit(); }
  });

  send('loaded', { config: { authToken: visitor, channelConfig: { widgetColor: cfg.color } } });
  send('setBubbleLabel', { label: W.label });
  poll();
  schedule();
})();
