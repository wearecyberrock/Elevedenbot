# ElevEden release notes

## Reactive Eden and workspace recovery

Eden keeps animating while typing or focusing fields, with small energy pulses in the main composer, Chappa and nested forms. The red binary backdrop keeps moving too. Hidden pages, reduced motion and low-power controls retain their intended behavior. Input values are never read by the animation layer.

Workspace loading ignores initial blank/stale iframe events and retries interrupted document requests at most twice, with a working manual Retry after that. Old iframe cleanup now handles browser error pages without throwing and blocking reconnection. Leaving the workspace cancels reconnects. Presentation errors no longer hide a healthy app document. Recovery only repeats GET navigation and never submits a form or executes an action.

## Startup graphic reliability fix

The boot logo was redirected to sign-in when requested without a session, leaving a broken image in the reactor. The logo is now a public presentation asset. A built-in E stays visible while the image loads or if it fails; startup and sign-in never wait for that image. Browser regression checks cover failed, healthy and delayed images, and the real access layer must return PNG bytes before sign-in while account APIs remain protected.

## Chappa centre and Back navigation follow-up

- Eden remains centred in Chappa Conversation after results, with **E.D.E.N. / CHAPPA MODE** inside the face. The shared shell owns one reactor; standalone Chappa retains its own single reactor.
- Restored a red flickering 0/1 background for embedded and standalone Chappa. It pauses while typing or hidden, becomes static with reduced motion, hides in low-power mode and never blocks controls.
- Added a visible workspace Back button and a local Chappa Back button. App Back skips assistant-only history states; local Back preserves chat/command drafts and case/job state.
- Browser verification uses offline fixtures; no real scans, terminal commands, messages, broker orders or VPS deployment are part of this interface change.

## v3.1.0-beta.1 (2026-10-15): Beta

**Why Beta, not stable:** the platform is feature-complete enough for real customers (Wahgwan Bot is live with
Burmonte), but it is not bug-free yet: a few automated checks still fail on Windows hosts, and the interface was
reorganised today and needs a full round of human and agent testing. Chappa and Quantgent are marked **Alpha**
inside the product: they work, but have not had real users for long.

### Navigation (docs/NAVIGATION.md)
- One way to each place. Global places only in Eden's top bar; app places only in each app.
- Top bar: Home, Toolkit (Wahgwan Bot; Chappa and Quantgent tagged Alpha), Skills (jobs only), gear straight to System, theme, Sign out. Version tag next to the logo.
- Removed duplicates: Workspaces/Voice widget, Home shortcut chips, "Go to" in bot consoles, per-app theme / replay / sign-out, "Full dashboard" and "Manage access" links in apps, the tool header's Home button, the second "New bot" card, Quantgent's second Guide button, admin menu (System page is the one admin home; Settings is now a System tile).
- Every Eden page opens inside Eden: reloading or opening an app link goes Home and reopens it in Eden's panel.
- Wahgwan Bot has one tab strip on all its pages: Bots, Handoffs, Customers, Phones. Bot consoles link back up to Wahgwan Bot.
- Focus: the open app takes the whole window; Eden's core sits small in the top-right corner. Esc leaves focus first.
- One theme switch; open apps follow it instantly. Sound switch lives in Eden's column, never over an app.

### Look and feel
- Wahgwan Bot: WhatsApp-native colours, doodle chat wallpaper, WhatsApp bubbles, each bot's own profile picture, new logo.
- Chappa and Quantgent open straight into their workspaces; Chappa v2 graphite skin, collapsible tools, phone drawer.
- No emoji; one drawn icon set. No gradient text, glow blobs or aurora backgrounds.
- Loading screens with elapsed time and Try again; answers render tables, lists and code.

### Fixes
- "Request verification failed" behind the HTTPS proxy.
- Eden's core shrank after returning Home until a reload.
- Sign-in card stayed visible after logging in to Quantgent inside Eden.
- Registered business bots were missing from the bot list inside Eden.

### Speed
- gzip responses; scripts and styles cached with cheap revalidation; Home polls every 30 s instead of 5 s.
- Deploy script reinstalls packages only when they change and restarts only for server code.
- Removed always-running animations (Chappa binary logo and matrix rain, console aurora).

### Known issues
See "Test results" below.

### Test results (Windows development PC, 2026-10-15)
36 of 38 suites pass. The two failures are environment-specific and failed before this release too:
- **Complete Application Cold Start**: a fresh copy of the app on this PC starts without its environment settings, so the test's readiness check times out. The app itself starts normally.
- **Chappa Local Windows and Cloud Host Compatibility**: checks that expect a Linux host; they run on the VPS.

Next: a full manual and agent test pass on the live server before calling anything stable.
