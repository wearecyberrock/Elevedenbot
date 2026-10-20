/* Eden Brain transport. No credentials, inference or mutations on load. */
(function (root) {
  'use strict';
  async function requestJSON(url, options = {}, fetchImpl = root.fetch.bind(root)) {
    let response;
    try {
      response = await fetchImpl(url, { credentials: 'same-origin', ...options,
        headers: { accept: 'application/json', ...options.headers },
        signal: options.signal || AbortSignal.timeout(55000) });
    } catch (error) {
      if (['TimeoutError', 'AbortError'].includes(error.name)) throw new Error('Eden connection timed out. Please try again.');
      throw new Error('Cannot connect to Eden. Check your network and try again.');
    }
    if (response.status === 401 || response.redirected && /\/login(?:[/?]|$)/.test(response.url)) {
      throw new Error('Your session expired. Sign in again, then return to Eden Brain.');
    }
    if ([502, 503, 504].includes(response.status) && !/application\/json/i.test(response.headers.get('content-type') || '')) {
      throw new Error('The Eden server ' + (response.status === 504 ? 'timed out' : 'is unavailable') + ' (HTTP ' + response.status + '). Please try again.');
    }
    if (!/application\/(?:[\w.+-]*\+)?json/i.test(response.headers.get('content-type') || '')) {
      throw new Error('Eden received an HTML or non-JSON page (HTTP ' + response.status + '). Sign in again; if this persists, check the server route.');
    }
    let data;
    try { data = await response.json(); } catch { throw new Error('Eden returned invalid JSON. Please retry or report the connection error.'); }
    if (!response.ok) throw new Error(data.error || 'Eden request failed (HTTP ' + response.status + ').');
    return data;
  }
  // UI-only: this controller never sends requests or invokes tools.
  function followTranscript(log, jump) {
    const nearBottom = () => log.scrollHeight - log.clientHeight - log.scrollTop <= 80;
    let following = true;
    const paint = () => { jump.hidden = nearBottom(); };
    const latest = () => { log.scrollTop = log.scrollHeight; following = true; paint(); };
    log.addEventListener('scroll', () => { following = nearBottom(); paint(); }, { passive: true });
    jump.addEventListener('click', latest);
    const resize = new ResizeObserver(() => { if (following) latest(); else paint(); });
    resize.observe(log);
    return {
      latest,
      update(render) {
        const follow = nearBottom(), top = log.scrollTop;
        render();
        for (const child of log.children) resize.observe(child);
        if (follow) latest();
        else { log.scrollTop = top; following = false; paint(); }
      }
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { requestJSON };
  else root.EdenBrain = { requestJSON, followTranscript };
})(globalThis);
