// Pure Roamies pixel Companion (wearecyberrock/clean-r-2) in Assimilis colours.
// Boots the native Roamie.bootDesktop(canvas) engine directly with zero extra eye/halo wrappers.
(function () {
  'use strict';
  const host = document.getElementById('buddy');
  const canvas = document.getElementById('stage');
  const desk = window.assimilisDesktop;
  let thinking = false;
  let moodName = '';

  window.ROAMIE_ONLY = ['sidekick'];
  window.ROAMIE_UNIT = Math.max(120, Math.min(window.innerWidth, window.innerHeight) * 2.1);
  const R = window.Roamie;
  if (R && canvas && typeof R.bootDesktop === 'function') {
    R.bootDesktop(canvas);
  }

  window.__buddyMode = () => 'roamies';
  window.__buddyLook = () => 'pixel';
  window.__buddyThinking = () => thinking;
  window.__buddyMood = () => moodName;

  if (!desk) return;
  if (desk.onFullAuto) desk.onFullAuto((on) => document.body.classList.toggle('full-auto', !!on));
  if (desk.onThinking) desk.onThinking((on) => { thinking = !!on; host.classList.toggle('thinking', thinking); });
  if (desk.onReact) desk.onReact(() => {
    const c = R && R.sidekick;
    if (c && c.act) c.act('hype');
  });

  let moodTimer = 0;
  const setMood = (m) => {
    clearTimeout(moodTimer);
    moodName = (m && m.name) ? String(m.name).replace(/[^a-z]/g, '') : '';
    if (m && m.ms) moodTimer = setTimeout(() => setMood(null), m.ms);
  };
  if (desk.onMood) desk.onMood(setMood);
  if (desk.onBuddySpeaking) desk.onBuddySpeaking((on) => setMood(on ? { name: 'speaking' } : null));

  let drag = null;
  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.screenX, y: e.screenY, moved: 0 };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
    if (!dx && !dy) return;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.screenX; drag.y = e.screenY;
    if (drag.moved > 4) desk.drag(dx, dy);
  });
  host.addEventListener('pointerup', () => {
    if (!drag) return;
    const click = drag.moved <= 4;
    drag = null;
    if (click) desk.openQuick(false); else desk.dragEnd();
  });
  host.addEventListener('dblclick', () => desk.openWorld());
})();
