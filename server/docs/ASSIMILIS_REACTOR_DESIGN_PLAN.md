# Assimilis Reactor — design and implementation plan

Status: implemented as reactor-2. Evidence, test boundaries, screenshots and rollback are recorded in ASSIMILIS_REACTOR_IMPLEMENTATION.md.

## Owner corrections

- Reactor/JARVIS-inspired mechanical energy core, not an angular humanoid mask.
- Assimilis A remains the brand centre. Place the dot in the upper opening of the A.
- Never replace, cover, blur or dim the whole application when showing the face.
- Presence lives within the AI output/transcript area. It morphs between a dim,
  slow background presence and an engaged inline reactor.
- Keep chat history, sidebar, navigation, composer and microphone stop controls usable.

## Product stance

Primary surface: Command / Inspect. The reactor communicates real interaction
state, not decorative system statistics or claims of consciousness.

A Tony-Stark-inspired engineering stance: one useful instrument with a recognisable
core, restrained mechanical layers, state-driven movement and immediate controls.
Use the reference's cinematic instrument language, not Marvel assets, exact HUDs,
logos, dialogue or a copied JARVIS face.

## Visual anatomy (outside inward)

1. Faint radial field: confined to the transcript viewport, no screen-wide glow.
2. Thin outer segmented ring: broken arcs, asymmetric gaps, red primary.
3. Technical inner ring: sparse ticks and short cyan accents; no fake readings.
4. Fine aperture/support spokes: connect the inner assembly to the A without
   resembling facial eyebrows, cheeks or a mouth.
5. Crisp central A: consistent with the existing Assimilis mark, no distortion.
6. Upper dot: a concentrated point of light INSIDE the upper opening of the A,
   above its crossbar. Not a separate floating eye below the letter.

Near-black base; Assimilis red #ff1f3d dominant; cyan #19d3f2 secondary;
white only for the small light core/highlights. Use restrained line weights,
transparent gaps and soft local bloom. Centre stays legible at mobile sizes.

## Composition

Use ONE SVG assembly inside a dedicated presence stage owned by the transcript
layout, not a fixed full-viewport overlay appended to document.body.

Background state:
- Stage is an absolute decorative layer clipped to the transcript viewport.
- Pointer events off, aria-hidden; behind message surfaces, not over the composer.
- Low contrast, slow movement. Message text maintains normal opacity.

Engaged state (Face / voice mode / explicit local command):
- The same assembly moves/scales into a bounded inline stage at the latest-output
  position. Target desktop diameter 260–320px; mobile 180–230px (design targets).
- Message content stays available beneath/beside it; do not crossfade text away.
- Preserve the reader's scroll anchor. If reading older messages, do not jump to
  the bottom: offer a visible return-to-live control instead.
- Sidebar, header, session controls and composer do not move or change opacity.
- Face can be shown without microphone permission or starting audio.
- Return to ambient changes only the presence stage. It must not clear drafts.

## Motion score (proposed timings, not measurements)

- Ambient: one ring rotates over roughly 50–80 seconds; second ring counter-rotates
  over 80–120 seconds. Gentle 5–7 second glow breathing, small amplitude.
- Engage: 400–650ms scale/position/opacity transition within the transcript stage;
  settle rings into the active composition. No flash, spin-up delay or screen cut.
- Listening: upper dot brightens; a short ring arc breathes. Use real mic amplitude
  only if an analyser exists with consent; otherwise label it a state animation.
- Thinking: sparse travelling arc/segments driven by the actual busy state. Never
  invent completion percentages or pretend to expose private reasoning.
- Speaking: use actual playback amplitude where available; otherwise a gentle
  state animation, explicitly not represented as a measured waveform.
- Blocked/error: ring settles; concise textual error remains in the chat. No
  threatening red alarm animation for ordinary model/provider failures.
- Disengage: 400–650ms return to dim ambient state, no forced scroll.
- Reduced motion: static rings and crossfade only. Background-tab animation paused.

## Controls and accessibility

Keep Face / Ambient controls, /face and explicit 'show your face' behaviour.
Voice follows native listening/thinking/speaking state. Keep an accessible Stop
listening control adjacent to the composer and reactor. Do not steal focus when
voice state changes. No focus trap: this is not a modal. Decorative SVG is hidden
from screen readers; a short polite state label announces genuine transitions.
The mood/activity meter becomes a small textual state indicator, not invented
emotion, confidence or safety scores.

## Implementation sequence

1. Capture current desktop/mobile screenshots and preserve the current files.
2. RED: regression checks that showing the face does not create a modal, mask the
   app, move composer/sidebar bounds, clear drafts or scroll an older transcript.
3. Replace face SVG with the reactor assembly; use plain SVG/CSS, no new framework
   or animation dependency. Brand geometry separate from the animation controller.
4. Mount inside transcript layout; remove body-level .as-face-front mask/blur rules,
   aria-modal, focus trap and Escape-driven microphone shutdown for mere visual
   dismissal. Explicit Stop voice remains a separate, unmistakable action.
5. Implement the state controller: ambient, engaged, listening, thinking, speaking,
   blocked. Keep visual state separate from microphone/agent execution state.
6. Add restrained motion; keep transforms/opacity composited where possible, avoid
   frame-by-frame layout reads and writes, pause offscreen/hidden animation.
7. GREEN: browser tests at 1440x900, 768x1024 and 390x844, plus reduced motion,
   keyboard navigation, long transcript, near-bottom follow and older-message
   reading position. Test rapid voice toggles and provider errors.
8. Measure actual frame timing and CPU against the current UI before declaring
   it efficient. Publish screenshots and deploy only the verified changes.

## Acceptance criteria

- The A and upper dot remain recognisable at every supported size.
- A reactor, not a humanoid mask, is the primary visual impression.
- No whole-screen overlay, application blur, pointer blockade or modal focus trap.
- Showing/hiding it does not alter sidebar/header/composer positions or drafts.
- Old-message reading position is preserved; no unsolicited jump-to-latest.
- Ambient motion is visibly slower/dimmer than engaged motion.
- Voice state is truthful, captions/messages remain readable and Stop is reachable.
- Reduced-motion and hidden-tab behaviour work.
- No automatic microphone activation, unsolicited model call or scheduled action
  is caused by a visual transition.

Out of scope for this visual change: Anthropic account recovery, initiative
scheduler changes, memory migration and tool assimilation. Existing controls and
approval boundaries remain intact.
