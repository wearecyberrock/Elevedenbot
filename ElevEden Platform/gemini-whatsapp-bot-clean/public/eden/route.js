// Every Eden page lives inside Eden (docs/NAVIGATION.md). Loaded synchronously in <head>.
//  - Inside Eden's panel: tag the page (html.in-eden) so it hides chrome Eden already provides.
//  - Opened directly or reloaded: go Home, which reopens this page inside Eden's panel.
// Opt out with ?standalone=1 (remembered for the tab). Browser test automation stays standalone.
(function () {
  try {
    if (window.top !== window.self) { document.documentElement.classList.add('in-eden'); return; }
    var q = new URLSearchParams(location.search);
    if (q.get('standalone') === '1') sessionStorage.setItem('eden-standalone', '1');
    if (sessionStorage.getItem('eden-standalone') === '1' || navigator.webdriver) {
      // Debug/standalone pages use the same natural-height contract for their nested admin views.
      const fit = () => {
        const frames = [...document.querySelectorAll('iframe[data-eden-autoheight]')];
        if (!frames.length) return;
        const attach = () => frames.forEach(frame => window.EdenFrame.fit(frame));
        if (window.EdenFrame) attach();
        else { const script=document.createElement('script');script.src='/eden/frame.js';script.onload=attach;document.head.append(script); }
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fit, {once:true}); else fit();
      return;
    }
    location.replace('/hub?open=' + encodeURIComponent(location.pathname + location.search + location.hash));
  } catch (e) { /* storage blocked or old browser: stay on the page */ }
})();
