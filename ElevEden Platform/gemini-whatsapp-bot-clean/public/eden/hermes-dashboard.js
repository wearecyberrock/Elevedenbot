(() => {
  'use strict';
  const panel = document.getElementById('hermesSettings');
  if (!panel || panel.dataset.initialized) return;
  panel.dataset.initialized = 'true';
  const open = document.getElementById('hermesOpen');
  const content = document.getElementById('hermesContent');
  const frame = document.getElementById('hermesFrame');
  const status = document.getElementById('hermesStatus');
  const retry = document.getElementById('hermesRetry');
  let admin = false;
  let timer;
  let readinessTimer;
  let loading = false;
  function failed() {
    clearTimeout(timer);
    clearTimeout(readinessTimer);
    loading = false;
    status.textContent = 'Hermes dashboard could not load. Retry or open it in a new tab.';
    retry.hidden = false;
    frame.hidden = true;
    content.setAttribute('aria-busy', 'false');
  }
  function load() {
    if (!admin || panel.classList.contains('tab-off') || loading) return;
    loading = true;
    status.textContent = 'Loading Hermes dashboard…';
    retry.hidden = true;
    content.setAttribute('aria-busy', 'true');
    frame.hidden = false;
    timer = setTimeout(failed, 20000);
    // Reassigning the same URL is an explicit retry, never a tab-switch effect.
    frame.src = '/hermes-dashboard/?profile=default';
  }
  function checkReadiness() {
    if (!loading || !frame.hasAttribute('src')) return;
    clearTimeout(readinessTimer);
    try {
      // An initially unsourced iframe can finish its about:blank load after
      // the explicit navigation starts. It is not the requested response.
      if (frame.contentWindow.location.href === 'about:blank') return;
      const doc = frame.contentDocument;
      // HTTP error documents also fire load at the expected URL. Require the
      // real Hermes shell and a populated React mount, not navigation alone.
      if (!doc || doc.title !== 'Hermes Agent - Dashboard' ||
          !doc.querySelector('#root') || !doc.querySelector('script[type="module"]')) return failed();
      if (!doc.querySelector('#root').hasChildNodes()) {
        readinessTimer = setTimeout(checkReadiness, 100);
        return;
      }
    } catch (_) { return failed(); }
    clearTimeout(timer);
    loading = false;
    content.setAttribute('aria-busy', 'false');
    status.textContent = 'Hermes dashboard ready.';
  }
  frame.addEventListener('load', checkReadiness);
  frame.addEventListener('error', failed);
  retry.addEventListener('click', load);
  open.addEventListener('click', () => {
    if (!admin || panel.classList.contains('tab-off')) return;
    content.hidden = false;
    open.setAttribute('aria-expanded', 'true');
    if (!frame.hasAttribute('src')) load();
  });
  fetch('/api/auth/me', {credentials: 'same-origin', cache: 'no-store'})
    .then(response => response.ok ? response.json() : null)
    .then(actor => { admin = actor?.role === 'admin'; panel.hidden = !admin; })
    .catch(() => { panel.hidden = true; });
})();
