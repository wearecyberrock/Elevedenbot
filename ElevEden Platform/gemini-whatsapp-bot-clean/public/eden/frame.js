// Same-origin app documents grow with their content. Only the outer page scrolls.
(() => {
  'use strict';
  if (window.EdenFrame) return;
  function fit(frame, {onDocument} = {}) {
    let cleanup = () => {}, stopped = false;
    frame.setAttribute('scrolling', 'no');
    frame.dataset.edenAutoheight = '';
    function connect() {
      cleanup();
      if (stopped) return;
      let doc;
      try { doc = frame.contentDocument; if (!doc?.body || frame.contentWindow.location.origin !== location.origin) return; } catch { return; }
      doc.documentElement.classList.add('in-eden');
      const detachDocument = onDocument?.(doc, frame);
      if (!doc.querySelector('link[data-eden-embed]')) {
        const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = '/eden/embed.css'; link.dataset.edenEmbed = '';
        link.onload = schedule; doc.head.append(link);
      }
      let pending = 0, disposed = false;
      const children = new Map();
      function measure() {
        pending = 0; if (disposed || !frame.isConnected || !frame.getClientRects().length) return;
        // Body's natural box can shrink; documentElement.scrollHeight cannot shrink below the old iframe viewport.
        const style = frame.contentWindow.getComputedStyle(doc.body);
        const height = Math.max(1, Math.ceil(doc.body.getBoundingClientRect().height + parseFloat(style.marginTop || 0) + parseFloat(style.marginBottom || 0)));
        if (Math.abs(parseFloat(frame.style.height || '0') - height) > 1) frame.style.height = height + 'px';
      }
      function schedule() { if (!disposed && !pending) pending = requestAnimationFrame(measure); }
      function scan() {
        for (const [child, stop] of children) if (!doc.contains(child)) { stop(); children.delete(child); }
        doc.querySelectorAll('iframe:not([data-eden-fixed])').forEach(child => {
          try { if (new URL(child.src || 'about:blank', doc.baseURI).origin !== location.origin) return; } catch { return; }
          if (!children.has(child)) children.set(child, fit(child, {onDocument}));
        });
        schedule();
      }
      function viewport() {
        let top = frame.getBoundingClientRect().top, owner = frame.ownerDocument.defaultView;
        while (owner && owner !== window && owner.frameElement) { top += owner.frameElement.getBoundingClientRect().top; owner = owner.parent; }
        doc.documentElement.style.setProperty('--eden-viewport-height', innerHeight + 'px');
        doc.documentElement.style.setProperty('--eden-view-top', Math.max(0, -top + 76) + 'px');
      }
      window.addEventListener('scroll', viewport, {passive:true});window.addEventListener('resize', viewport);viewport();
      const resize = new ResizeObserver(schedule); resize.observe(doc.body);
      const mutation = new MutationObserver(scan); mutation.observe(doc.body, {subtree:true, childList:true, attributes:true, characterData:true});
      // Capture the trusted document's remover now. After a transport failure the
      // frame may point at a cross-origin browser error page; looking up methods
      // on frame.contentWindow during cleanup would then throw and block Retry.
      const removeResize = frame.contentWindow.removeEventListener.bind(frame.contentWindow);
      doc.addEventListener('load', schedule, true); frame.contentWindow.addEventListener('resize', schedule);
      doc.fonts?.ready.then(schedule); scan();
      cleanup = () => {
        disposed = true; detachDocument?.(); window.removeEventListener('scroll', viewport);window.removeEventListener('resize', viewport);cancelAnimationFrame(pending); resize.disconnect(); mutation.disconnect();
        doc.removeEventListener('load', schedule, true);
        try { removeResize('resize', schedule); } catch { /* the old window has been destroyed */ }
        for (const stop of children.values()) stop(); children.clear();
      };
    }
    frame.addEventListener('load', connect);
    try { if (frame.contentDocument?.readyState === 'complete') connect(); } catch {}
    return () => { stopped = true; frame.removeEventListener('load', connect); cleanup(); };
  }
  window.EdenFrame = {fit};
})();
