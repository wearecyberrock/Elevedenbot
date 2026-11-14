/* Assimilis help. Signed out: an AI sign-in helper (POST /assimilis-help-chat: no tools, rate limited, nothing
   stored), with the local guidance below as the fallback when it is unavailable.
   Signed in: a movable Chat button and window holding the person's real Assimilis chat. */
(() => {
 'use strict';
 // The chat window embeds the workspace; never add a second button inside it.
 if (window.top !== window) return;
 let root = null;
 // Positions are tab-local only; never store chat contents or coordinates in browser storage.
 function bounds() {
  const v = window.visualViewport;
  const left = v ? v.offsetLeft : 0, top = v ? v.offsetTop : 0;
  const width = v ? v.width : innerWidth, height = v ? v.height : innerHeight;
  const style = getComputedStyle(root);
  const safe = side => Math.max(12, parseFloat(style.getPropertyValue('--ah-safe-' + side)) || 0);
  return {left:left + safe('left'), top:top + safe('top'), right:left + width - safe('right'), bottom:top + height - safe('bottom')};
 }
 function positionAt(target, x, y) {
  const b = bounds(), r = target.getBoundingClientRect();
  target.style.left = Math.max(b.left, Math.min(x, b.right - r.width)) + 'px';
  target.style.top = Math.max(b.top, Math.min(y, b.bottom - r.height)) + 'px';
  target.style.right = 'auto'; target.style.bottom = 'auto'; target.style.margin = '0';
 }
 function draggable(handle, target) {
  let drag = null, suppressClick = false;
  handle.addEventListener('pointerdown', event => {
   if (!event.isPrimary || event.button !== 0) return;
   suppressClick = false;
   const r = target.getBoundingClientRect();
   drag = {id:event.pointerId, x:event.clientX, y:event.clientY, left:r.left, top:r.top, moved:false};
   handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
   if (!drag || event.pointerId !== drag.id) return;
   const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
   if (!drag.moved && Math.hypot(dx, dy) < 6) return;
   drag.moved = true; target.classList.add('ah-dragged');
   positionAt(target, drag.left + dx, drag.top + dy);
   // touch-action:none on the drag handle owns the gesture without cancelling compatibility clicks.
  });
  function finish(event) {
   if (!drag || event.pointerId !== drag.id) return;
   const touchTap = !drag.moved && event.type === 'pointerup' && event.pointerType === 'touch';
   suppressClick = drag.moved && event.type === 'pointerup';
   drag = null;
   if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
   // Explicit touch activation avoids lost taps after dragging; suppress the later compatibility click.
   if (touchTap) { suppressClick = false; handle.click(); suppressClick = true; }
  }
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  handle.addEventListener('lostpointercapture', () => { drag = null; });
  handle.addEventListener('click', event => {
   if (!suppressClick || !event.isTrusted || event.detail === 0) return;
   suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  handle.addEventListener('keydown', event => {
   const direction = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[event.key];
   if (!direction) return;
   event.preventDefault(); const r = target.getBoundingClientRect(), step = event.shiftKey ? 32 : 12;
   target.classList.add('ah-dragged'); positionAt(target, r.left + direction[0] * step, r.top + direction[1] * step);
  });
 }
 function initGuide(login) {
  root = document.createElement('div');
  root.id = 'assimilis-help';
  root.innerHTML = `<button id="assimilis-help-open" type="button" aria-haspopup="dialog" aria-controls="assimilis-help-dialog">${login ? 'Need help signing in?' : 'Help & chat'}</button>
   <dialog id="assimilis-help-dialog" aria-labelledby="assimilis-help-heading">
    <header><div id="assimilis-help-move" tabindex="0" role="button" aria-label="Move help window: drag or use arrow keys" title="Drag to move · Arrow keys also move the window"><h2 id="assimilis-help-heading">${login ? 'Need help signing in?' : 'How can we help?'}</h2><p>AI helper · sign-in questions · Drag to move</p></div><button id="assimilis-help-close" type="button" aria-label="Close help">Close</button></header>
    <p class="ah-notice">An AI answers sign-in questions. It cannot see, unlock or change accounts. Never type passwords, codes, invitation keys or tokens here. Nothing is saved; the chat ends when you leave the page.</p>
    <div id="assimilis-help-log" role="log" aria-label="Guided support conversation" aria-live="polite" tabindex="0"></div>
    <div id="assimilis-help-topics" aria-label="Help topics"><button type="button">I can't sign in</button><button type="button">I forgot my password</button><button type="button">My invitation doesn't work</button></div>
    <form id="assimilis-help-form"><label for="assimilis-help-input">Describe the issue, without private details</label><div class="ah-compose"><textarea id="assimilis-help-input" rows="2" maxlength="600" autocomplete="off" spellcheck="true" placeholder="Ask anything about signing in"></textarea><button id="assimilis-help-send" type="submit">Ask</button></div></form>
   </dialog>`;
  document.body.append(root);
  const get = id => document.getElementById('assimilis-help-' + id);
  draggable(get('open'), get('open'));
  draggable(get('move'), get('dialog'));
  function fitViewport() {
   const button = get('open');
   if (button.classList.contains('ah-dragged')) {const r = button.getBoundingClientRect(); positionAt(button, r.left, r.top);}
   if (get('dialog').open) {
    const b = bounds(), dialog = get('dialog');
    dialog.style.maxHeight = Math.max(0, b.bottom - b.top) + 'px';
    dialog.style.maxWidth = Math.max(0, b.right - b.left) + 'px';
    const r = dialog.getBoundingClientRect(); positionAt(dialog, r.left, r.top);
   }
  }
  window.addEventListener('resize', fitViewport);
  if (window.visualViewport) {
   window.visualViewport.addEventListener('resize', fitViewport);
   window.visualViewport.addEventListener('scroll', fitViewport);
  }
  function message(text, who) {
   const p = document.createElement('p'); p.textContent = text; if (who) p.className = 'ah-' + who; get('log').append(p);
   get('log').scrollTop = get('log').scrollHeight;
   return p;
  }
  // The AI conversation (this tab only). The local answer() is the fallback and the secret filter.
  const history = [];
  let asking = false;
  async function ask(text) {
   if (asking) return;
   const local = answer(text);
   // Passwords, codes, keys and tokens never leave this tab (the server refuses them too).
   if (/(?:password|passwd|token|secret|(?:api|invitation)[ -]?key)\s*(?:is\b|[:=])|\b(?:sk-|ghp_|github_pat_|Bearer\s|eyJ)[\w.-]+|[A-Za-z0-9_+/=-]{24,}|^\s*\d{6}\s*$/i.test(text)) {
    message('Please don’t type passwords, codes, keys or tokens here. Use only the secure fields on the page. Describe what’s going wrong instead.', 'bot'); return;
   }
   message(text, 'me'); history.push({role: 'user', content: text.slice(0, 600)});
   asking = true; get('send').disabled = true;
   const wait = message('', 'bot ah-wait');
   wait.innerHTML = '<img src="/assimilis-brand/assimilis-eye-lite-thinking.svg" width="20" height="20" alt=""> Thinking…';
   try {
    const r = await fetch('/assimilis-help-chat', {method: 'POST', credentials: 'omit', cache: 'no-store',
     headers: {'Content-Type': 'application/json'}, body: JSON.stringify({messages: history.slice(-8)})});
    const data = await r.json().catch(() => ({}));
    if (!r.ok || typeof data.reply !== 'string') throw Error(typeof data.error === 'string' ? data.error : 'unavailable');
    wait.remove(); message(data.reply, 'bot'); history.push({role: 'assistant', content: data.reply.slice(0, 600)});
   } catch (e) {
    wait.remove(); history.pop();
    message((e.message && e.message !== 'unavailable' && !/fetch/i.test(e.message) ? e.message + ' ' : 'The AI helper is unavailable, so here is the guide: ') + local, 'bot');
   } finally { asking = false; get('send').disabled = false; get('input').focus(); }
  }
  let lastTopic = '';
  function answer(text) {
   // Never echo or keep submitted text. Treat opaque values and credential disclosures conservatively.
   if (/(?:password|passwd|token|secret|(?:api|invitation)[ -]?key)\s*(?:is\b|[:=])|\b(?:sk-|ghp_|github_pat_|Bearer\s|eyJ)[\w.-]+|[A-Za-z0-9_+/=-]{20,}|https?:\/\//i.test(text) || /^\S+$/.test(text) && !/^(?:help|login|password|invitation|account|hes|connect|signin|hi|hello)[?!.,]*$/i.test(text)) return 'Please do not submit passwords, tokens or keys here. Use only the secure fields on the sign-in, invitation or connection page. This input was cleared and was not added to the conversation. Describe the symptom instead. If a credential was exposed elsewhere, rotate it through the service’s secure account controls.';
   if (/owner|creator|other.*(?:business|account)|bypass|impersonat/i.test(text)) return 'I cannot access the owner agent, creator workspace or another business, or bypass server authorization. Use only your own authorized account. For an access issue, contact your inviter through your trusted channel.';
   if (/\bhes\b|quest|life stat/i.test(text)) lastTopic = 'hes';
   else if (/connect|oauth|integration|google/i.test(text)) lastTopic = 'connect';
   else if (/account|role|permission/i.test(text) && !/create|register|sign/i.test(text)) lastTopic = 'account';
   else if (/whatsapp|wah.?gwan/i.test(text)) lastTopic = 'wahgwan';
   else if (/privacy|private|data/i.test(text)) lastTopic = 'privacy';
   else if (/password|forgot|reset|invit|register|sign.?up|sign.?in|login/i.test(text)) lastTopic = '';
   if (lastTopic) return guidance[lastTopic];
   if (/password|forgot|reset/i.test(text)) return 'Click “Forgot password?” next to the Password label, enter your username or the email on your account, and we email you a 6-digit code (check spam). Enter it with a new password; it works for 15 minutes, once. No email on your account? Ask your creator for a recovery link. Never type your password or a code in this chat.';
   if (/invit|register|sign.?up|create.*account/i.test(text)) return 'To create an account, choose “Have an invitation? Create an account” on the sign-in page. Put the invitation key only in its secure field, not here. If it is expired, already used or rejected, ask your inviter for a fresh invitation through your usual trusted channel. I cannot validate invitations or confirm an account exists.';
   return 'Use your username and password only in the sign-in form. Check keyboard layout, Caps Lock and your password manager. If sign-in still fails, contact your inviter through your usual trusted channel. I cannot check whether an account exists or sign in for you. What happens: a rejected sign-in, an invitation problem, or a forgotten password?';
  }
  get('open').addEventListener('click', () => { get('dialog').showModal(); fitViewport(); get('input').focus(); });
  get('close').addEventListener('click', () => get('dialog').close());
  get('dialog').addEventListener('close', () => get('open').focus());
  get('form').addEventListener('submit', event => {
   event.preventDefault(); const text = get('input').value.trim(); if (!text) return;
   get('input').value = ''; ask(text);
  });
  get('input').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); get('form').requestSubmit(); } });
  get('topics').addEventListener('click', event => { if (event.target.tagName === 'BUTTON') ask(event.target.textContent); });
  const guidance = {
   hes: 'HES shows your life stats, quests and evidence. Open a quest to check its own deadline and status; this guide cannot change stats or mark work complete. If access is denied, use your own authorized account, not the creator workspace.',
   account: 'Your verified account controls your role and business access. Check the account page’s status. An invitation cannot grant creator access. If your role looks wrong, contact your inviter; this guide cannot change permissions or inspect another business.',
   connect: 'In Connect, use the official connection buttons and secure credential fields. For a failed connection, check the displayed service status, then reconnect only through that service’s official flow. Never paste API keys or OAuth codes here. This guide cannot test or change connections.',
   wahgwan: 'Wha Gwan connects WhatsApp through its own connection controls. Check the connection status on that page; use its secure linking flow. This guide cannot pair devices, send messages or access your chats.',
   privacy: 'For privacy, keep credentials and personal details out of chat. This guide sends no messages and cannot access accounts, files, memories, other businesses or the owner agent.'
  };
  function context() {
   if (/hes/i.test(location.pathname)) return guidance.hes;
   if (/account/i.test(location.pathname)) return guidance.account;
   if (/wahgwan/i.test(location.pathname)) return guidance.wahgwan;
   if (/privacy/i.test(location.pathname)) return guidance.privacy;
   if (!login) return guidance.connect;
   return 'Hi! I can help you sign in, reset a forgotten password or use an invitation. What’s going wrong? (Never type a password or code here.)';
  }
  message(context());
 }

 // Signed in: a floating Chat button that opens the person's real Assimilis chat in a
 // movable, resizable window over whatever page or tool they are on.
 const OWNER_CHAT = '/assimilis/', ACCOUNT_CHAT = '/assimilis-app';
 function isOwnerPage() {
  return location.pathname === '/assimilis' || location.pathname.startsWith('/assimilis/') ||
   location.pathname === '/assimilis-account' && new URLSearchParams(location.search).get('session') === 'creator';
 }
 // Fixed, owner-gated probe: it only answers 200 when the creator workspace is open to this browser.
 async function ownerChatAvailable() {
  if (isOwnerPage()) return true;
  try { const r = await fetch('/assimilis/static/assimilis-tools.json', {credentials:'same-origin', redirect:'manual', cache:'no-store'}); return r.status === 200; }
  catch (e) { return false; }
 }
 function initChat() {
  root = document.createElement('div');
  root.id = 'assimilis-help'; root.className = 'ah-agent';
  root.innerHTML = `<button id="assimilis-help-open" type="button" aria-haspopup="dialog" aria-controls="assimilis-help-window" aria-expanded="false" title="Drag to move · click to chat">Chat</button>
   <section id="assimilis-help-window" role="dialog" aria-labelledby="assimilis-help-heading" hidden>
    <header><div id="assimilis-help-move" tabindex="0" role="button" aria-label="Move chat window: drag or use arrow keys" title="Drag to move · Arrow keys also move the window"><h2 id="assimilis-help-heading">Assimilis</h2><p>Drag to move · resize from the corner</p></div>
     <a id="assimilis-help-full" href="${OWNER_CHAT}" target="_blank" rel="noopener noreferrer" title="Open the full chat in a new tab">Full chat</a>
     <button id="assimilis-help-close" type="button" aria-label="Close chat">Close</button></header>
    <iframe id="assimilis-help-frame" title="Assimilis chat"></iframe>
   </section>`;
  document.body.append(root);
  const get = id => document.getElementById('assimilis-help-' + id);
  const win = get('window'), open = get('open'), frame = get('frame');
  // In the native workspace the button lives in the titlebar so it never covers the composer.
  const dock = () => {
   const toolbar = document.querySelector('.app-titlebar .as-presence-toolbar');
   if (!toolbar) return false;
   root.classList.add('ah-docked'); toolbar.append(root); return true;
  };
  if (!dock()) {
   const observer = new MutationObserver(() => { if (dock()) observer.disconnect(); });
   observer.observe(document.body, {childList:true, subtree:true});
   setTimeout(() => observer.disconnect(), 15000);
  }
  draggable(open, open);
  draggable(get('move'), win);
  function fitViewport() {
   if (open.classList.contains('ah-dragged') && !root.classList.contains('ah-docked')) {const r = open.getBoundingClientRect(); positionAt(open, r.left, r.top);}
   if (!win.hidden) {
    const b = bounds();
    win.style.maxHeight = Math.max(0, b.bottom - b.top) + 'px';
    win.style.maxWidth = Math.max(0, b.right - b.left) + 'px';
    const r = win.getBoundingClientRect(); positionAt(win, r.left, r.top);
   }
  }
  window.addEventListener('resize', fitViewport);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitViewport);
  let opening = false;
  function hide() { win.hidden = true; open.setAttribute('aria-expanded', 'false'); open.focus({preventScroll:true}); }
  async function show() {
   if (opening) return;
   if (!win.hidden) { hide(); return; }
   opening = true;
   try {
    // Clients and staff keep their own workspace; it cannot be embedded, so it opens in a tab.
    if (!await ownerChatAvailable()) { window.open(ACCOUNT_CHAT, '_blank', 'noopener,noreferrer'); return; }
    // The chat stays loaded while hidden, so closing and reopening keeps the conversation.
    if (!frame.getAttribute('src')) frame.src = OWNER_CHAT;
    win.hidden = false; open.setAttribute('aria-expanded', 'true');
    fitViewport(); get('move').focus({preventScroll:true});
   } finally { opening = false; }
  }
  open.addEventListener('click', show);
  get('close').addEventListener('click', hide);
  win.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); hide(); } });
 }
 function init() {
  if (document.getElementById('assimilis-help-open')) return;
  const login = /(?:^|\/)(?:assimilis-login|login)(?:\.html)?\/?$/.test(location.pathname);
  if (login) initGuide(login); else initChat();
 }
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();
