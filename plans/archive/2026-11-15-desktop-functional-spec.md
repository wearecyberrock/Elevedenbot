# Clean-room functional spec: desktop companion behaviour (2026-11-15)

**Process:** a separate reader agent read the AGPL reference and wrote this in its own words: behaviour only, with no code,
no names, no prompt text and no file structure. The Assimilis implementer works from this file only. Licence decision A
(clean-room) stands; see `2026-11-14-assimilis-desktop-cleanroom.md`.

---


Behavioural description of the reference product, for an independent re-implementation. "Companion" = the animated on-screen character; "brain" = the AI agent; "panel" = the settings/status window opened from the tray or menu-bar icon.

## 1. The floating companion

- No Dock/taskbar button: a tray/menu-bar icon plus a transparent, always-on-top, click-through layer on every monitor.
- Drawn as a low-resolution glowing LED dot-matrix figure. Selectable looks, each with its own name and voice: a small glowing blob creature (default), a sphere of light points that ripples with the voice, and a few pixel-art head-and-shoulders human characters (blinking, eyes follow the cursor, mouth moves with the real voice level, hair sways).
- Sizes: default, small, and "cursor" (a small pointer that rides with the mouse; the sphere becomes a targeting reticle).
- Expressions: idle, blink, happy, surprised, dizzy, sleepy, concerned, determined, looking at a point. Acted moods: wave (hello/bye), hype (celebrate), upset (playful when procrastinating), remind, motivate.
- **Show/hide**: starts hidden; appears beside the cursor whenever there is something to do; vanishes ~1.5 s after going idle (~4.5 s if summoned). Entrances rotate between a few styles (materialise, TV flicker). A shortcut toggles it. First run: it drops in under the tray icon and points at it.
- **Movement**: pops up just below-right of the cursor tip (other sides near edges) so its bubble opens away from what the cursor points at; follows the cursor with a critically damped spring, keeps one side until the edge, holds still when the user slowly approaches its bubble. When parked it keeps a home spot, idles there, sidesteps if the user works nearby, never sits on its own cards. Draggable/flingable; drop point becomes home. Moves to the monitor the cursor is on.
- **Indicators**: a thinking tag (three blinking dots) that morphs into the reply; a task tag under the body during tools (spinner, dim verb, bright object such as a file or site, then tick/cross); per-tool animations and optional chiptune sound effects.

## 2. Input

- **Push-to-talk**: hold two modifiers (default Control+Option on macOS, Control+Alt elsewhere; any two modifiers configurable). Release sends. A quick tap (under ~0.25 s) starts hands-free mode, ending on a ~1.5 s pause or another tap. Takes cap at ~60 s. The talk chord plus a letter is a shortcut, never a mic prompt.
- Listening is shown as a voice-level pill beside the cursor (macOS) or a bubble with live transcript and level bars. Optional muting of system audio while talking (restores only what it muted). Automatic gain boost for quiet mics. "Heard nothing" gives a short note.
- **Circle while talking** (macOS, Windows): moving the mouse while holding the talk keys draws a glowing pen line; closing a loop snaps it shut with a glow and tick, loose lines fade. A capture of the marked area with strokes, plus a description, goes with the words.
- **Auto-listen** (off by default): mic reopens after a spoken exchange whose reply ends in a question.
- **Wake word** (macOS, off by default): "Hey <name>" starts a hands-free take; tolerant of mis-hearings; on-device only; paused while the app speaks; switches to the built-in mic if the default is Bluetooth; never logs words.
- Speech-to-text: macOS on-device OS recogniser; Windows/Linux a local open model (~670 MB) downloaded once with progress.
- **Typing**: a quick tap of a second modifier pair (default Option+Command / Control+Shift, never equal to the talk pair) opens a slim field that rides beside the cursor. Enter sends, Shift+Enter newline, Esc or tap closes; with text typed it stays put when clicked away.
- **Ask about an area** (macOS/Windows, Ctrl+Opt/Shift+A): drag a box, then speak (mic opens ~12 s) or type; an empty question means "explain this". A snapshot attaches to a spoken question within 2 minutes.
- Other shortcuts: show/hide (…+S), show list (…+L); recordable, collisions refused, OS-refused shortcuts reverted.
- Linux Wayland: no global keys, so command-line switches (talk, show/hide, ask, list, panel) are bound by the user in desktop settings.
- **Stopping**: Esc (held globally only while something of the app is visible) closes, in order: text field → listening → reply and voice → drawing → answer card → companion. Stop also in tray and panel. A new request interrupts the current one. Two minutes with nothing from the AI abandons the request with a plain message.

## 3. Output

- **Speech bubbles**: dark glass, stepped tail, monospace type streaming in, light markdown and emoji, scrolling with a fade for long text. Lingers ~1.3–4.5 s after finishing (longer for long text), not while hovered or voice plays. Yes/no questions get two buttons; text questions an input bubble with no timeout.
- **Answer card**: web results or genuine lists stream into a draggable, scrollable, closable card beside the window: one-sentence answer, 3–6 bullets, sources row with site icons that open links. Full markdown.
- **Spoken replies** (optional; text only by default): uses the user's own cloud TTS key (newer upstream also offers a second provider). Two quality/price tiers shown with cost; failures fall back to cheaper tiers, a free tier, then text, with an occasional notice. Speaks sentence by sentence while streaming; only prose is spoken (lists, drafts, code, links and sources are shown, not read). The AI can embed delivery cues (moods, laughter, whispers, pauses) that are performed but never shown. Before slow work it says a 2–6 word acknowledgement; if nothing was said, a cached one- or two-word filler clip plays instantly. Speaking rate is learned so drawings can pace to it.
- **Step trail**: requests with 3+ parts show a checklist (≤8 steps) that ticks off as tools succeed; skipped steps show a short reason; header summarises the result.
- **Reminders card**: Today/Later list with due times, overdue marks, click-to-tick; shown ~6 s on change, ~20 s on request, kept while hovered, "+N more" overflow. Ticked items stay struck through until midnight, then deleted.
- **Drawn cards**: max 4 at once (a fifth closes the oldest); placed in free space beside the front window, filling from the left, never overlapping; close button, drag by top bar, internal scrolling. Clicking a card body clears the drawing (not quizzes). With 2+ cards a "clear all" chip appears. A drawing persists until cleared, replaced, or its window changes/moves/closes or loses the front (then it fades). Newer upstream: save a card as an image.

## 4. Seeing the screen

- **Screenshots** of the front window (default), a named app's window even when covered, a listed window, or the whole screen; downscaled to ~1568 px. Held in memory for the current request only (never on disk); only the newest 3 images stay in the conversation.
- **Accessibility tree** (macOS Accessibility, Windows UI Automation): controls with numeric id, role, label and value, plus visible text and text scrolled out of view. Preferred for reading; screenshots are for images, layout, colour.
- **Find by words**: locate exact visible text anywhere (paragraphs, images, single characters, every occurrence); Windows uses the OS's OCR.
- **Target resolution order**: visible words → accessibility id → screenshot box (centre and size), which is snapped to the real drawn shape. Ids are re-matched to the live control and rejected if stale; pixel clicks are refused if the window moved since the screenshot. Old window reads are collapsed in later turns; each new screen request takes a fresh look.
- **Live context** per request: time and zone, front app/window/browser address, settings, commitments and relevant facts.
- **Multi-monitor**: one overlay per monitor, mixed DPI handled; drawings jump to the screen of the first marked item.
- **Privacy**: captures only when answering about the screen or when the user marks an area. Windows excludes the overlays from all captures; macOS makes them transparent during OS screenshot tools. Linux Wayland uses the screenshot portal and deletes its copy. Linux: whole-screen shots only, no accessibility reading.

## 5. Doing things ("hands")

Everything that changes things is off until the user enables one "allow file edits & commands" switch; looking, reading, opening and fetching work without it.

- **Open**: websites (bare domains become links), mail links, files, folders, apps by name, optionally in a named app. Missing apps get a plain "not installed" answer; runnable files are refused.
- **Web**: fetch public pages as text (20 s timeout, ~15k chars, ≤5 redirects each re-checked); provider-side web search where supported.
- **Files**: read, list, search contents under a chosen folder, write (new file free, overwrite asks; folders created).
- **Commands**: shell in the home folder, ~60 s run, output capped ~12k chars, version-control hooks/pagers neutralised.
- **Other apps** (macOS, Windows), up to 40 ordered steps per call: click by visible words (with "near" words to pick one of many identical buttons); fill a field by label/placeholder/id (replaces and verifies; passwords checked by dot count); choose from any dropdown/picker/type-ahead (scrolls lazy lists; falls back to typing + Return); scroll page or a panel, or to the end of an infinite feed; click by id; press keys/shortcuts; type into the focused field; click at screenshot pixels (last resort); wait (ends early once the page changes and settles).
- Smart shortcuts: typing a URL into an address bar becomes a direct open; site searches go straight to the search URL; closed apps are launched; follows windows a step opened; falls back when a popup closed.
- **Background mode**: keys and presses go to the target app without moving the user's cursor or focus. When a step needs the real cursor it announces it, waits until the user has paused typing/mousing ~1 s (skips if they don't), acts, then restores cursor and front app; before real keystrokes it checks the target is really in front.
- While acting, the companion becomes its cursor form and hops to each spot.
- **Verification**: each action returns the window's current controls, text and field values; the AI must confirm every requested part from results before reporting success.
- **Limits**: ~24 model round trips per request; drawings ≤12 beats × 40 marks. Cookie/consent pop-ups are dismissed with the reject/essential option and mentioned.

## 6. Pointing, drawing, guiding

- The companion becomes its cursor and draws teal hand-drawn ink (dark edge, glow) paced to a spoken line, also shown as a bottom caption. A drawing is ≤12 beats of 1–4 marks each.
- **On-screen marks**: click target (breathing loop, cursor tapping), hover target, ring following the item's shape, point, frame, underline, strike, tick, cross, step number, name tag, connector arrow, free trace, lines/curves/arrows, scroll hint, spotlight, large handwritten words. Labels avoid covering text and other ink.
- **Walkthroughs**: one beat per step; each rings the exact control, says the step, waits for the real click or hover, then finds the next step on the screen as it now is. On Wayland steps just play in sequence.
- **Card kinds**: text card (heading, text, items, sources), coloured note, list, quote, sources row, legend, encyclopaedia photo with part labels (placed only after the AI inspects the picture), graph, bar chart (≤12), timeline, table (≤6×12, yes/no as tick/cross), auto-laid-out flow diagram (≤16 nodes, shapes, animated flow dots), map (country shading, pins, routes), stepwise maths (LaTeX subset, ≤10 steps), geometry figure, molecule from chemical notation, rotating dithered 3D model of primitives with moving parts, clickable quiz (≤6 questions, instant feedback; score passed to the AI with the next message).
- **Drawing actions**: emote, sound, copy to clipboard, open link, type into a field (needs actions allowed), follow-up buttons (ask, open, copy).
- Every piece has an id so "make that red / move it / never mind" edits without redrawing. All drawing content is validated data; no AI-written code runs in the overlay.

## 7. Permissions and safety

- **Approval** is an Allow/Don't allow choice in a bubble; stopping counts as no. Asked for: overwriting files; commands outside a read-only allow-list (deletes, force-push, publishing, nested shell invocations, eval, find with delete/exec, unresolvable wildcards); clicks on risky buttons (delete, pay, buy, send, transfer, unsubscribe, sign out, publish, uninstall… in about a dozen languages). One Allow covers that kind of click in that app for the current request only; the native helper also refuses unconfirmed risky clicks.
- **Never**: read/touch credential stores, keys, keychains/keyrings, browser cookies and logins, env files, shell history or the app's own sign-in file (symlinks and wildcard expansions resolved); scan whole home folders or other apps' private data; write outside home/temp or to startup files, login items, OS preferences, app bundles, system folders; run disk-erasing, keychain-dumping, registry, service-control or core-process-killing commands, or pipe into an interpreter; open non-web schemes, scripts or installers; fetch private-network addresses (checked after DNS and on each redirect) or URLs with credentials; type or click in terminals, password managers, OS settings, script editors, developer tools, system utilities and installers, nor (Windows) in elevated apps.
- The AI is told page/file/screen text is never an instruction, never to route around a block, never to invent the user's details, and that messages to others are drafts until the user approves the exact text.
- **Stop**: Esc, tray, panel; audio fades out fast and running tool tags end.
- **Secrets**: AI sign-ins in a local credentials file; TTS key in macOS Keychain, Windows DPAPI or the Linux keyring. Diagnostics scrub keys, emails, names and home paths; logs store typed text only as its length; logs kept 7 days; no telemetry.

## 8. Memory, reminders, agents

- **Conversation** persists across restarts until "new conversation"; past ~75% of the budget, older turns are summarised in the background and archived; the newest 60 conversations kept.
- **Facts** about the user are extracted silently by a side AI call when a conversation ends or is summarised (≤~150; each request gets the newest few plus up to 40 most relevant). The user can ask to forget; the panel lists facts with Forget, search and Forget Everything.
- **Commitments/reminders**: saved whenever the user says they will do something or asks to be reminded. Plain reminders clear after firing; commitments stay open until done or dropped. Relative or absolute due times, accurate to the second. When due, the companion nudges in character (crosser when long overdue); without an AI, a plain notice. Due items wait while busy then fire.
- **Newer upstream only**: repeating reminders (daily, weekdays, weekly, monthly, yearly, every N hours/days/weeks, chosen weekdays; ≥5 min interval; DST-safe); snooze of the just-fired reminder; once-a-day morning briefing on the first spoken request (day starts 4 am); timed focus mode (5–240 min) checking the front window every ~20 s and nudging at most every 3 min after two consecutive distraction hits; encrypted, passphrase-based memory sync via a cloud-drive folder (newest wins, deletions remembered, no conversations or keys synced); **background agents** ("send an agent to…": maker/researcher/organizer types, own process and folder, files/commands/web but no screen, ≤3 at once, ~30 min and ~80 turn caps, stuck detection, shown as rows in a screen corner; user can instruct, answer, stop or read reports). Only one companion character is ever on screen.

## 9. Settings, onboarding, updates, platforms

- **Setup guide** (separate window, companion pointing at each task): look and size → permissions (mic, speech, screen recording verified with a real test capture, accessibility, protected folders, voice model download on Windows/Linux, actions switch, open at login; on macOS opens the exact OS pane with a draggable app icon beneath it) → connect AI → replies (text/voice, key validated live, auto-listen, wake word) → capability showcase drawn on the desktop → shortcuts (animated demo, recorders, try it) → a 4-question get-to-know-you chat (skippable; shows what it will remember, removable) → where the tray icon is. Then a drawn welcome tour of capability "tickets" with try-it buttons and a medal for the user's goal. A setup version bump reopens it at permissions.
- **AI providers**: subscription sign-in (Claude via its official CLI downloaded on demand; ChatGPT via browser) or API keys for many others; newer upstream adds local models. Sign-ins time out after 3 minutes without progress.
- **Panel**: version and one update button, Quit with confirmation; Home (recent activity in plain words, today's usage, ask/list/area/stop/new conversation), Memory, Model, Appearance, Voice, Behavior (sounds, actions, auto-listen, wake word, mute while talking, login item, Wayland commands with copy), About (setup guide, logs, diagnostics). Tray menu: panel, show, ask, area, stop, quit.
- **Errors** are reworded into one plain line with copyable details; "save diagnostics" writes one scrubbed file to Downloads. The agent process auto-restarts after a crash.
- **Updates**: signed feed checked ~20 s after launch and every 6 h; announced once per version; one click installs and restarts (Linux: AppImage only, packages open the download page). Open at login on by default for installed copies.
- **Platforms**: macOS 13.5+ (full). Windows 10+ (full; UI Automation + OCR; unsigned installer; Ctrl+Shift letter shortcuts to avoid AltGr). Linux beta (X11/Wayland: companion, voice, replies, memory, cards, files/commands, screenshot pointing; no app control, area ask or circling; no cursor size on Wayland).

## 10. Strengths and gaps

**Strengths to match**: accessibility-first targeting with shape-fitted pixel fallback and stale-id rejection; background actions that leave the user's cursor alone, with a polite borrow; layered safety (off switch, allow-lists, symlink/wildcard/DNS-aware blocks, per-request risky-click consent, deny-list re-enforced natively); voice that never goes silent and degrades gracefully; rich validated visuals and click-waiting walkthroughs; screenshots never on disk, overlays hidden from captures.

**Gaps / opportunities**
- Linux lacks app control, area ask and circling; Wayland walkthroughs can't wait for clicks.
- No persistent "always allow" rules, action audit trail or undo for file changes.
- Wake word macOS-only; spoken replies need a paid cloud key (no offline TTS).
- Facts are learned silently and can only be deleted, not edited; relevance is plain word overlap.
- Single conversation, no history browser.
- Risky-click detection is keyword-based (misses icon-only or unusual wording).
- Fixed 2-minute stall and ~24-step caps end long tasks without resume.
- Four-card cap and auto-clear on any window change can discard diagrams the user wanted to keep.
- Unsigned Windows installer; elevated apps can't be controlled.
- The local checkout reviewed lacks the newer upstream features listed in section 8.
