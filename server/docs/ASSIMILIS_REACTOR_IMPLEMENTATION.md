# Assimilis Reactor v2 — implementation evidence

Implemented in the existing Hermes WebUI fork and served by assimilis-webui.
Entry: https://elevedenbot.tech/hub → /assimilis/ (owner login required).
Assets: static/assimilis-presence.js and .css; cache version reactor-2.
Rollback snapshot: /root/.local/state/assimilis-webui/reactor-backup-1792808588/.

## Changes

- Removed the body-mounted humanoid mask, full-screen takeover, app blur and modal focus trap.
- Mounted one SVG reactor inside .messages-shell, clipped to the output area.
- Central A with dot in its upper opening; segmented rings, technical ticks and cyan accents.
- Ambient: dim large reactor behind the transcript; 64s outer/112s inner counter-rotation.
- Engaged: same assembly eases into a bounded stage above the scrolling transcript;
  18s outer/29s inner rotation. Transition duration 550ms; no header/sidebar/composer shift.
- Native listening/thinking/speaking states affect the point light / travelling arc.
  These are state animations, not measured audio-amplitude waveforms.
- Face, /face or explicit typed show-your-face opens the reactor; Ambient/Escape dims it.
- Hiding visuals does NOT stop voice. Explicit Stop voice is separate and draft-preserving.
- No automatic microphone activation, model call or initiative scheduling added.
- Removed duplicate empty-chat logo while engaged, but retained greeting/text.
- Animation pauses for hidden tabs/offscreen chat; reduced motion uses static rings.

## Verification

    node --test tests/test_assimilis_presence.cjs tests/test_assimilis_shell.cjs tests/test_assimilis_initiative.cjs tests/test_owner_gate.mjs

4 test suites passed. Reactor suite covers:
- mount inside output viewport; no modal role/aria-modal
- stable header/sidebar/composer geometry, intact draft and app opacity
- A upper-dot placement
- simulated native voice state, visual dismissal without stopping voice, explicit stop
- desktop 1440x900, tablet 768x1024, mobile 390x844 bounds
- reduced-motion static rings
- long-content geometry fixture with REAL mouse-wheel movement away from latest:
  reader scrollTop preserved through engage and disengage
- changing computed rotation transform proves actual animation
- hidden-tab visibility pauses CSS animation

Browser tests use a synthetic trusted-proxy identity on loopback. No real microphone,
model inference or changes to customer conversations were involved.
Screenshots inspected: /root/.hermes/cache/scratch/assimilis-reactor-{ambient,desktop,390}.png.

## Short performance sample

Raw report: /root/.local/state/assimilis-webui/reactor-performance.json
Reproduce: node tests/measure_reactor.cjs
Headless Chrome, VPS, 1440x900, approximately 2s per sample:
- ambient: 121 frames, p95 frame gap 16.7ms, main-thread tasks 154.43ms
- engaged: 121 frames, p95 frame gap 16.7ms, main-thread tasks 154.79ms
- animation paused: 121 frames, p95 frame gap 16.7ms, main-thread tasks 41.92ms
These are short browser samples, not GPU, battery, mobile-hardware or production
load guarantees. Animation adds measurable main-thread work; it is not free.

Unchanged blocker: Anthropic organization-disabled account response. This visual
release does not repair that provider entitlement or claim successful audio chat.
