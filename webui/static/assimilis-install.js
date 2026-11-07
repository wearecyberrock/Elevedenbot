/* Assimilis install surface. Upstream HermesPWA owns browser install events. */
(function () {
  'use strict';
  if (window.assimilisInstallReady) return;
  window.assimilisInstallReady = true;
  var label = 'Install Assimilis';
  var icon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>';
  var dialog, opener, pending = false, result = '';
  function installed() {
    return document.documentElement.classList.contains('pwa-installed') || !!(window.HermesPWA && window.HermesPWA.isStandalone());
  }
  function available() {
    return !installed() && !!(window.HermesPWA && window.hermesDeferredInstallPrompt && typeof window.hermesDeferredInstallPrompt.prompt === 'function');
  }
  function renderState() {
    if (!dialog) return;
    var action = dialog.querySelector('[data-assimilis-install-action]');
    action.hidden = !available();
    action.disabled = pending;
    dialog.querySelector('[data-assimilis-install-status]').textContent = installed()
      ? 'Assimilis is installed or running in app mode on this browser.'
      : pending ? 'Waiting for your browser…'
      : result || (available() ? 'Your browser can install Assimilis. Choose Install to continue.' : 'Automatic installation is not available right now. Use your browser menu instructions below.');
  }
  window.addEventListener('hermes:pwa-installable', function () { result = ''; renderState(); });
  window.addEventListener('hermes:pwa-installed', renderState);
  async function install() {
    if (pending || !available()) { renderState(); return; }
    pending = true;
    // Invoke synchronously in this click's user activation, never on popup open.
    try {
      var choice = window.HermesPWA.promptInstall();
      renderState();
      choice = await choice;
      result = choice && choice.outcome === 'accepted'
        ? 'Installation accepted. Waiting for your browser to finish.'
        : choice && choice.outcome === 'dismissed'
          ? 'Installation dismissed. You can try again when your browser offers installation, or use its menu.'
          : 'Automatic installation is not available right now. Use your browser menu instructions below.';
    } catch (_) {
      result = 'Installation could not be completed. Try your browser menu instead.';
    } finally { pending = false; renderState(); }
  }
  function attr(button, name, value) {
    if (button.getAttribute(name) !== value) button.setAttribute(name, value);
  }
  function decorate(button) {
    ['assimilis-install-control', 'dashboard-link-visible', 'nav-action-visible'].forEach(function (name) {
      if (!button.classList.contains(name)) button.classList.add(name);
    });
    if (button.style.display !== 'inline-flex') button.style.display = 'inline-flex';
    if (button.hidden) button.hidden = false;
    ['onclick', 'data-i18n-title', 'data-i18n', 'title', 'aria-hidden'].forEach(function (name) {
      if (button.hasAttribute(name)) button.removeAttribute(name);
    });
    attr(button, 'aria-label', label);
    attr(button, 'aria-haspopup', 'dialog');
    attr(button, 'data-tooltip', label);
    attr(button, 'data-label', label);
    attr(button, 'type', 'button');
    var markup = icon + '<span class="assimilis-install-label">' + label + '</span>';
    if (!button.querySelector('.assimilis-install-label') || button.textContent !== label || !button.querySelector('svg path[d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"]')) button.innerHTML = markup;
  }
  function open(button) {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'assimilis-install-dialog';
      dialog.setAttribute('aria-labelledby', 'assimilis-install-title');
      dialog.innerHTML = '<header><h2 id="assimilis-install-title">Install Assimilis</h2><button type="button" class="assimilis-install-close" aria-label="Close install instructions">&times;</button></header>' +
        '<p>Open Assimilis from an app icon on your computer or phone. When offline or without Wi-Fi, the app boots directly into <strong>Assimilis Notes</strong> with all your notes stored locally.</p>' +
        '<div style="margin:14px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
        '<a href="static/notes.html" style="display:inline-flex;align-items:center;gap:6px;padding:9px 16px;background:#19d3f2;color:#07040a;border-radius:8px;font-weight:700;text-decoration:none;font-size:13px;box-shadow:0 2px 10px rgba(25,211,242,.25);">📝 Open Assimilis Notes (Offline Ready)</a>' +
        '<button type="button" data-assimilis-install-action hidden style="padding:9px 16px;background:var(--accent,#ff1f3d);color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;font-size:13px;">Install Assimilis</button>' +
        '</div>' +
        '<p data-assimilis-install-status role="status" aria-live="polite"></p>' +
        '<section data-assimilis-ios><h3>iPhone / iPad — Safari</h3><ol><li>Open this website in Safari.</li><li>Tap Share, then Add to Home Screen (you may need to scroll).</li><li>Confirm Add. Open Assimilis from its new icon.</li></ol></section>' +
        '<section><h3>Desktop — Chrome / Edge</h3><p>Use the install icon in the address bar, or the browser menu → Install Assimilis / Install this site as an app (wording varies).</p><p>To pin it yourself on Windows: open the installed app, right-click its taskbar icon, then choose Pin to taskbar. On macOS use the Dock menu → Options → Keep in Dock.</p></section>' +
        '<section><h3>Android — Chrome / Edge</h3><p>Open the browser menu → Install app or Add to Home screen, then confirm. Your browser controls the available option.</p></section>' +
        '<p>Installation requires a supported browser and usually HTTPS. When offline, your installed shortcut launches Assimilis Notes directly so you can write and browse notes with no Wi-Fi needed.</p>';
      var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      dialog.querySelector('[data-assimilis-ios]').hidden = !ios;
      dialog.querySelector('[data-assimilis-install-action]').addEventListener('click', install);
      document.body.appendChild(dialog);
      dialog.querySelector('button').addEventListener('click', function () { dialog.close(); });
      dialog.addEventListener('click', function (event) {
        var rect = dialog.getBoundingClientRect();
        if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
      });
      dialog.addEventListener('close', function () { if (opener && opener.isConnected) opener.focus({preventScroll:true}); });
    }
    opener = button;
    renderState();
    if (!dialog.open) dialog.showModal();
  }
  // Capture before inline and bubbling handlers; do not navigate or touch chat state.
  window.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('[data-dashboard-link]');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open(button);
  }, true);
  function start() {
    var options = {subtree:true, childList:true, attributes:true, attributeFilter:['class','style','hidden','aria-hidden','aria-label','data-label','data-tooltip','title','onclick','data-i18n-title','data-i18n','data-dashboard-link']};
    var observer = new MutationObserver(function (records) {
      var relevant = records.some(function (record) {
        return record.type === 'childList' || (record.target.matches && record.target.matches('[data-dashboard-link]'));
      });
      if (!relevant) return;
      // Ignore our own repairs; idempotent writes also cooperate with UI mirrors.
      observer.disconnect();
      document.querySelectorAll('[data-dashboard-link]').forEach(decorate);
      observer.observe(document.body, options);
    });
    document.querySelectorAll('[data-dashboard-link]').forEach(decorate);
    observer.observe(document.body, options);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
