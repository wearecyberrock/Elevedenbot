(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  window.AssimilisBuddy.mount(document.getElementById('logo'), { assetBase: 'brand/', size: 112 });
  const input = document.getElementById('origin');
  const err = document.getElementById('err');
  if (desk) desk.settings().then((s) => { if (s && s.origin) input.value = s.origin; });
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const res = desk ? await desk.setOrigin(input.value) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    if (!res || !res.ok) err.textContent = (res && res.error) || 'That address did not work.';
  });
  input.focus();
})();
