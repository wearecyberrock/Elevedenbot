// Early PWA startup helpers.
// Runs before the main UI bundle so installed launches can paint with the
// correct native-like classes and capture browser install events early.
(function(){
  'use strict';
  var root=document.documentElement;

  function mql(query){
    try{return window.matchMedia&&window.matchMedia(query).matches;}catch(_){return false;}
  }
  function isStandalone(){
    return window.navigator.standalone===true ||
      mql('(display-mode: standalone)') ||
      mql('(display-mode: fullscreen)') ||
      mql('(display-mode: window-controls-overlay)');
  }
  function isIOS(){
    return /iPad|iPhone|iPod/.test(window.navigator.userAgent||'') ||
      (window.navigator.platform==='MacIntel' && window.navigator.maxTouchPoints>1);
  }
  function syncMode(){
    var standalone=isStandalone();
    root.classList.toggle('pwa-standalone',standalone);
    root.classList.toggle('pwa-browser',!standalone);
    root.classList.toggle('pwa-ios',isIOS());
    root.classList.toggle('pwa-offline',window.navigator.onLine===false);
    root.dataset.pwaDisplayMode=standalone?'standalone':'browser';
    return standalone;
  }
  function dispatch(name,detail){
    try{window.dispatchEvent(new CustomEvent(name,{detail:detail||{}}));}catch(_){}
  }

  syncMode();
  // Seamless offline routing: if launched or restored while offline, jump directly into
  // Assimilis Notes so the user is never stranded on a dead gray chat screen.
  function routeOfflineIfDisconnected(){
    if(window.navigator.onLine===false && !location.pathname.includes('/notes')){
      var target = (location.pathname.startsWith('/assimilis') ? '/assimilis/static/notes.html' : 'static/notes.html') + '?offline=1';
      window.location.replace(target);
    }
  }
  routeOfflineIfDisconnected();

  window.addEventListener('online',function(){syncMode();dispatch('hermes:pwa-connection-change',{online:true});});
  window.addEventListener('offline',function(){syncMode();dispatch('hermes:pwa-connection-change',{online:false});});
  if(window.matchMedia){
    ['(display-mode: standalone)','(display-mode: fullscreen)','(display-mode: window-controls-overlay)'].forEach(function(query){
      try{
        var media=window.matchMedia(query);
        var handler=function(){syncMode();};
        if(media.addEventListener)media.addEventListener('change',handler);
        else if(media.addListener)media.addListener(handler);
      }catch(_){}
    });
  }

  window.addEventListener('beforeinstallprompt',function(event){
    event.preventDefault();
    window.hermesDeferredInstallPrompt=event;
    root.classList.add('pwa-installable');
    dispatch('hermes:pwa-installable');
  });
  window.addEventListener('appinstalled',function(){
    window.hermesDeferredInstallPrompt=null;
    root.classList.remove('pwa-installable');
    root.classList.add('pwa-installed');
    dispatch('hermes:pwa-installed');
  });
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible'){
      syncMode();
      root.classList.add('pwa-resumed');
      window.setTimeout(function(){root.classList.remove('pwa-resumed');},1200);
    }
  });

  window.HermesPWA={
    isStandalone:isStandalone,
    syncMode:syncMode,
    launchAction:function(){
      try{return new URLSearchParams(window.location.search||'').get('action')||null;}catch(_){return null;}
    },
    promptInstall:function(){
      var prompt=window.hermesDeferredInstallPrompt;
      if(!prompt||typeof prompt['prompt']!=='function')return Promise.resolve({outcome:'unavailable'});
      window.hermesDeferredInstallPrompt=null;
      root.classList.remove('pwa-installable');
      prompt['prompt']();
      return Promise.resolve(prompt.userChoice).catch(function(){return {outcome:'dismissed'};});
    }
  };

  // Pre-warm offline notes in CacheStorage as soon as the app loads online
  if ('caches' in window) {
    window.addEventListener('load', function() {
      window.setTimeout(function() {
        caches.keys().then(function(keys) {
          var targetCache = keys.find(function(k) { return k.startsWith('hermes-shell'); }) || 'assimilis-notes-cache';
          caches.open(targetCache).then(function(cache) {
            ['static/notes.html', 'static/assimilis-notes.css', 'static/assimilis-notes.js', 'static/favicon.svg'].forEach(function(url) {
              cache.match(url).then(function(res) {
                if (!res) cache.add(url).catch(function() {});
              });
            });
          });
        });
      }, 2500);
    });
  }
})();
