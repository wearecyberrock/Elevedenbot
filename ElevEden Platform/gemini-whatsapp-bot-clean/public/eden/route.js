// Every Eden page lives inside Eden (docs/NAVIGATION.md). Loaded synchronously in <head>.
//  - Inside Eden's panel: tag the page (html.in-eden) so it hides chrome Eden already provides.
//  - Opened directly or reloaded: go Home, which reopens this page inside Eden's panel.
// Opt out with ?standalone=1 (remembered for the tab). Browser test automation stays standalone.
(function () {
  try {
    if (window.top !== window.self) { document.documentElement.classList.add('in-eden'); return; }
    var q = new URLSearchParams(location.search);
    if (q.get('standalone') === '1') sessionStorage.setItem('eden-standalone', '1');
    if (sessionStorage.getItem('eden-standalone') === '1' || navigator.webdriver) return;
    location.replace('/hub?open=' + encodeURIComponent(location.pathname + location.search + location.hash));
  } catch (e) { /* storage blocked or old browser: stay on the page */ }
})();
