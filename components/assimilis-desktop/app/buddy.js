// The floating character: the Assimilis eye (eye.js), watching the cursor, plus clicking and dragging.
(function () {
  'use strict';
  const host = document.getElementById('buddy');
  const desk = window.assimilisDesktop;
  let shown = true;
  host.style.width = host.style.height = '100%';        // fills the page (the window is the character's size)
  const look = new URLSearchParams(location.search).get('look') || 'classic';
  const buddy = window.AssimilisEye.mount(host, { look, isVisible: () => shown && !document.hidden });
  window.__buddyMode = () => buddy && buddy.mode;
  window.__buddyLook = () => buddy && buddy.style;
  window.__buddyThinking = () => !!(buddy && buddy.thinking);
  if (!desk) return;
  if (desk.onLook) desk.onLook((v) => { if (v && typeof v === 'object') buddy.look(Number(v.dx) || 0, Number(v.dy) || 0); });
  if (desk.onFullAuto) desk.onFullAuto((on) => document.body.classList.toggle('full-auto', !!on));
  if (desk.onStyle) desk.onStyle((s) => buddy.setStyle(String(s || '')));

  desk.onThinking((on) => { buddy.setThinking(!!on); host.classList.toggle('thinking', !!on); });
  desk.onReact((why) => {
    if (why === 'answer') buddy.setMode('eye');        // the answer is ready: the eye opens
    host.classList.remove('react'); void host.offsetWidth; host.classList.add('react');
  });
  desk.onVisible((on) => { shown = !!on; if (shown) buddy.wake(); });
  // Moods: happy, surprised, concerned, determined, listening, speaking, sleepy (one at a time; '' = calm).
  let moodTimer = 0;
  const setMood = (m) => {
    clearTimeout(moodTimer);
    host.className = host.className.replace(/\bmood-\S+/g, '').trim();
    buddy.setMood(m && m.name);
    if (!m || !m.name) return;
    void host.offsetWidth;
    host.classList.add('mood-' + String(m.name).replace(/[^a-z]/g, ''));
    if (m.name === 'listening' || m.name === 'speaking' || m.name === 'determined') buddy.setMode('eye');
    if (m.ms) moodTimer = setTimeout(() => setMood(null), m.ms);
  };
  window.__buddyMood = () => (host.className.match(/\bmood-(\S+)/) || [])[1] || '';
  if (desk.onMood) desk.onMood(setMood);
  if (desk.onBuddySpeaking) desk.onBuddySpeaking((on) => setMood(on ? { name: 'speaking' } : null));
  desk.onSize(() => buddy.wake());

  // Resting (not following the cursor): drag it anywhere; a click without a drag opens the quick box.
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
