# ElevEden 2.5.0: sound and a usable first session

The shared Eden sound layer uses the existing local George voice sample (“Hi, I'm Eden, your AI orchestrator”), original synthesized navigation tones and an audio meter that drives the existing reactor. Home, the main dashboard boot, Chappa and Quantgent share the same remembered browser preferences. No generated audio service, API key, microphone permission or new npm dependency is needed.

## Sound controls

1. Choose **Enable sound** in the floating Eden sound menu. Browsers require a user gesture before first playback and may require one again after a page change.
2. Set volume and the independent **Spoken welcome** switch. Master mute immediately stops voice and tones.
3. **Say hello** on an Eden panel or in the sound menu replays the recorded greeting. When voice is disabled or volume is zero, the panel opens the corresponding setting.

Automatic greeting playback is limited per tab/session and mode after successful playback. Audio failure does not hold up boot or navigation. Leaving or hiding the page stops playback. Corrupt browser preferences fall back to muted defaults. Only local public presentation assets were added to unauthenticated access; account, command and broker APIs retain their authorization.

## Quantgent Guide

Open **Guide** from the workstation header/sidebar, **Start the guide** from the dismissible welcome banner, or the guide button before signing in. It is a keyboard-accessible dialog with saved per-trader browser progress and seven steps:

1. Separate trader signup and a demo-first workspace.
2. Deriv app ID, Read/Trade token scopes and account verification.
3. Candles versus ticks, chart tools and descriptive indicators.
4. Strategy comparison, payout assumptions, holdout and weak evidence.
5. Manual quote preview versus the purchase confirmation.
6. Server automation, warmup, loss caps and stop behavior.
7. Journal, broker records and uncertain-contract recovery.

**Explain the screen** searches a glossary and troubleshooting topics. **Show** buttons navigate and highlight controls; they do not click them, change risk settings, connect accounts or submit orders. **Load generated practice ticks** loads 2,000 deterministic generated observations and opens Research. It makes no broker request; comparison requires the user's separate action. Practice labels remain visible in evidence and exported report metadata. A new dataset clears earlier charts/results and disables the old export; an in-flight comparison for an older dataset cannot overwrite the current view.

JSE and U.S. stock imports remain research-only. This UI release does not establish live broker readiness or profitable strategies and does not deploy/restart a VPS.

## Validation

- 33/33 master suites passed, including real local media playback under Chromium's gesture-required autoplay policy.
- Quantgent browser checks: seven-step navigation, saved progress, search, labelled practice data, passive actions, stale-response rejection, chart tools, research and mobile layout.
- Chappa browser checks: red Eden core, command/queue behavior and local/cloud controls.
- Existing boot and system-boot browser suites passed, including automatic handoff and reduced motion. The system-boot test now checks the current typed console rather than the obsolete dock selector.

[Guide on desktop](previews/quantgent-guide-desktop.png) · [Guide on mobile](previews/quantgent-guide-mobile.png). All broker/account data in screenshots is from local fixtures.
