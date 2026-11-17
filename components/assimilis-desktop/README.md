# Assimilis Desktop

Assimilis on your computer. It is our own clean-room build of a desktop companion, written from a plain description
of the behaviour only (see `plans/archive/2026-11-14-assimilis-desktop-cleanroom.md`). It contains no code from
Roamies or any other AGPL project.

## Download

Get the newest installers from
[desktop-latest](https://github.com/wearecyberrock/Elevedenbot/releases/tag/desktop-latest):
* **Windows:** `Assimilis-Setup.exe`.
* **Mac:** `Assimilis-mac-arm64.dmg` for Apple silicon, `Assimilis-mac-x64.dmg` for Intel.

They are rebuilt by `.github/workflows/desktop.yml` whenever the app or the brand files change on `main`. They are
not code-signed yet:
* **Windows:** if it says "Windows protected your PC", click **More info**, then **Run anyway**.
* **Mac:** right-click the app, choose **Open**, then **Open** again.

## The floating character

It is the Assimilis icon: the seven green arms burst into the **magenta eye** and its pixel cloud, then grow back,
again and again. While Assimilis is thinking, the eye comes round sooner and moves faster. When an answer is ready,
the eye opens. The character is the shared `webui/static/brand/assimilis-buddy.js`, and `npm run sync-brand` copies
it in, so it is always the same as on the web. It rests under "reduce motion" and stops drawing while hidden. The
app icon is the icon without the eye.

* **Follow the cursor** (on by default): it drifts beside the pointer and is click-through, so it never gets in
  the way.
* **Follow off:** it stays where you leave it. Drag it to move it, click it to ask, and double-click it to open the
  World.
* Three sizes and a show/hide toggle are in the tray menu.

## Use

| Shortcut | Does |
| --- | --- |
| **Hold Ctrl+Alt** (Ctrl+Option on a Mac) | talk; let go to send. A quick tap = hands-free (stops when you pause) |
| Ctrl+Shift+Alt+E | ask about an area: drag a box around anything on the screen |
| Ctrl+Shift+Space (⌘⇧Space) | the quick box: type, Enter asks, Esc closes or stops the answer |
| Ctrl+Shift+Alt+Space | the quick box, already listening (press again to stop and ask); or hold the mic button |
| Ctrl+Shift+Alt+A | show or hide the character |
| Ctrl+Shift+Alt+W | the Assimilis World window |

All shortcuts can be changed in the tray menu under **Settings (address, shortcuts)**.

The answer shows under the box. If the box was closed, the answer comes as a notification. Voice is transcribed by
your Assimilis server, and replies are read aloud when voice is on in the World's Settings. Memory, reminders
("every weekday at 9"), canvases and Wha Gwan are the same as on the web and WhatsApp, because the desktop asks the
same World.

## Explains on your screen (step 4a)
Ask a question and the answer can come with cards on your screen:
* the cards: a timeline, a real photo, a short analogy, a list, a table, a bar chart, a flow diagram, a quiz (your
  score goes back to Assimilis), maths step by step, or your reminders;
* a caption at the bottom with **Clear all**;
* a speech bubble by the character;
* a glowing ring where it points.

Cards can be dragged and closed; everything else on the screen stays clickable. Questions asked by voice are answered
aloud (Tray > **Speak every answer** for all of them).

## Does things on your computer (step 4b)
Say or type what to do, e.g. "open YouTube, search black holes and comment Great video".
1. Assimilis takes a screenshot and works out the steps: click, type, press keys, scroll, open a site or app.
2. It shows the steps and waits for **Allow** (Ask mode, the default).
3. It does them, then looks at the screen again, until the task is done (at most 8 rounds).
* **Posting, sending, commenting, paying, buying, deleting and subscribing always ask on their own,** even in Auto
  (Tray > Doing things: Auto).
* **Ctrl+Shift+Alt+X** or Tray > **Stop what Assimilis is doing** stops it at once.
* **On Windows it reads the front window's buttons, fields and links by name** (UI Automation, built in), so it
  clicks the exact control and fills fields by name. The screenshot is the fallback.
* **It never clicks or types in** terminals, password managers, system settings, the registry, task managers or
  installers.
* A live checklist on the screen ticks off each step. Everything it did is written down (Tray > **What Assimilis
  did on this computer**).
* **Mac:** the same name-based clicking and no-mouse actions through Accessibility (allow it for Assimilis).
* **Esc** stops what is happening, but only while Assimilis is busy; the rest of the time Esc is yours.
* At the round limit it asks **Keep going?** instead of stopping cold. Our own windows never appear in its
  screenshots on Windows and Mac.
* Typing goes through the clipboard, so any language works; your clipboard is put back afterwards.
* Windows uses built-in PowerShell, Mac uses System Events (allow Accessibility and Screen Recording for Assimilis),
  and Linux needs `xdotool`.

**Linux on Wayland**, where an app can't take global keys: bind keys in your desktop's own settings to the app's
command plus a flag, for example `~/Applications/Assimilis-<version>.AppImage --talk`. A second start passes the flag
to the running app.

| Flag | What it does |
|---|---|
| `--talk` | Start listening; run it again to send |
| `--summon` | Show or hide the helper |
| `--ask` | Ask by typing (the quick box) |
| `--list` | Show your reminders |
| `--panel` | Open Settings |
| `--world` | Open the World |
| `--stop` | Stop what Assimilis is doing on this computer |

Not yet run on a Linux desktop.

## Background agents ("send an agent to…")
* Say "send an agent to research the best phones under $300", and it works on its own in its own conversation on
  your server while you carry on.
* Up to 3 agents at once. Each one shows as a row in the bottom-right corner.
* Click a finished row to read its report as cards; × stops a working one.
* An agent stops after 30 minutes at most.

## Background mode
On Windows, buttons are pressed and fields filled through UI Automation, so **your mouse does not move**. When a step
really needs the mouse, Assimilis says so, waits until you pause, does it, and puts your cursor back.

## Walkthroughs ("show me how…")
* Ask "show me how to…" or "how do I…".
* Assimilis rings the exact button, tells you the step, and **waits for your click** (or Enter).
* Then it looks at the screen again and shows the next step, until you are done. It never clicks for you in a
  walkthrough.

## Wake word ("Hey Assimilis")
* Off by default: Tray > **Wake word**.
* Turning it on downloads a small offline speech model once (41 MB). It runs only on your computer, in its own
  window, and listens for the phrase and nothing else. It never keeps what it hears.
* Saying it starts hands-free listening. It rests while Assimilis is busy.

## Circle while talking
While holding Ctrl+Alt, move the mouse around something: a glowing line follows it, a closed loop snaps shut, and the
circled part of the screen goes with your words.

## Hold to talk
* Hold **Ctrl+Alt** and talk. Level bars show by the character, and letting go sends it.
* A quick tap starts hands-free listening, which ends when you pause.
* Ctrl+Alt plus any other key is still a normal shortcut, never the microphone.
* A small key hook (`uiohook-napi`, MIT, with libuiohook under the LGPL, see NOTICE.md) only notices when the chord is
  held. Nothing you type is kept.
* Turn it off in Tray > **Hold Ctrl+Alt to talk**.

## Voice typing
Turn on Tray > **Voice typing** (or Settings > Voice typing). Then holding the talk keys and speaking types your words
where your cursor is, in any app, instead of asking Assimilis. Turn it off to ask again.
* It puts the words on the clipboard and presses paste: Cmd+V on a Mac, Ctrl+V on Windows, and `xdotool` or `wtype`
  on Linux (which must be installed).
* About half a second later your own clipboard comes back. If you copied something new in that time, yours is kept.
* If the paste can't be pressed (on a Mac, Assimilis needs Accessibility in System Settings), the words stay on the
  clipboard and it says how to paste them.
* Only that something was typed and how many letters goes in the action log, never the words.
* The approach, key commands and delays come from OpenWhispr (MIT, OpenWhispr Team), adapted in `lib/voicetype.js`.
  Its licence is in `lib/OPENWHISPR-LICENSE` and NOTICE.md. Darnell's own OpenWhispr app is separate and isn't
  touched.

## The full Assimilis on this computer
The installer carries the whole Assimilis: a private Python, the World server and the Hermes agent. It is the same
code as your VPS.
* **Settings > Brain > Assimilis on this computer:** the World window, the helper, memory, canvases, models, the TPU and
  tools all run here, with no VPS needed.
  * It is the default on a new install with no server address.
  * Its data lives in the app's folder (`assimilis/home`).
* **Your VPS** (the address above) stays linked through a hidden, signed-in connection. Commands, results and
  usage go both ways, and each keeps working when the other is off. Sign in to it once: Tray > **Sign in to my
  server**.
* **My Assimilis server:** use the VPS as the brain instead.
* **A model directly:** the light backup below.

## Without a server (this computer's own brain)
Assimilis Desktop works with no VPS at all. Tray > **Settings** > **Brain**:
* **My Assimilis server:** the full World (memory, canvases, devices). If the server is down, the model set up below
  answers instead.
* **This computer only:** it talks to a model directly. It still sees the screen, explains with cards, does things with
  the mouse and keyboard, and runs background agents.

Models you can use:
* Claude (Anthropic, through the official SDK, `claude-opus-5-5` by default);
* OpenAI;
* OpenRouter (many models);
* Groq;
* Gemini, Grok (xAI) and Kimi (Moonshot), with your own key, through their OpenAI-compatible endpoints;
* models on this computer in **Ollama** or **LM Studio** (no key, no internet; pick a vision model such as
  `qwen2.5vl:7b` so it can see the screen);
* any other OpenAI-compatible address.

**Tools without a server:** the laptop's brain can search the web, read pages, list and read files in your home
folder, write files and run commands.
* Replacing a file and running a command always ask first.
* Keys, passwords, browser data and `.env` files are never opened.
* Only public web pages are fetched.
* What pages, files and commands say is treated as information, never as instructions.

Keys are encrypted with the system's own store (Windows DPAPI, the Mac keychain). They only go to the provider you
picked and never reach a web page. **Test** checks the model straight away.

**Premium voice:** add a **Fish Audio** key and a voice link from fish.audio, or an **ElevenLabs** key. That voice is
then used everywhere, with or without a server.

**Voice and hearing without a server:**
* An **ElevenLabs** key gives the most human voice. An **OpenAI** key gives a good voice and also speech-to-text.
* A Groq key covers speech-to-text too.
* With no key, it speaks with your PC's own voice.
* With a server, the free neural voice on the server is used.

## Talk to it
Say it however you like ("Assimilis, could you…", "Hey Assimilis, …"); the call words are ignored.
* When the screen may matter ("what's this animal here", "explain this page", "set the width here", "find something on
  YouTube"), it looks at the screen.
* The model then answers (with cards) or does it (mouse and keyboard), whichever you asked for. A plain question
  ("what is a black hole") doesn't send a screenshot.
* "Remember that…" is kept on this computer and used in later answers.
* "What do you remember about me" lists it, and "forget everything" clears it.
* The character is the Assimilis eye. It watches your cursor and blinks, and its pixels show what it is doing. Tray >
  **Look**: classic, orb or pixel.

**Smooth like a conversation:**
* Without a server, answers stream in word by word (quick box and speech bubble). The voice starts on the first
  finished sentence.
* The conversation survives restarts ("new conversation" starts over).
* After a spoken answer that asks you something, it can listen again (Tray > **Listen again after a question**).
* "Snooze" or "snooze 20 minutes" right after a reminder pops up moves it. Reminders can repeat daily, on
  weekdays, weekly, monthly or yearly, or at an interval ("every 2 hours", "every 30 minutes"; every 5 minutes at
  the most often).
* Tray > **Open at login** and **Save diagnostics** (one scrubbed file in Downloads for bug reports).

## Assimilis settings
Tray > **Settings** > **Assimilis & computer control**:
* **Autonomous**, the default: it clicks, types and navigates by itself. **Ask first** has you approve each
  round instead.
* **Do what I say:** sending, commenting and posting run without asking when your own words asked for it ("comment
  'great track' and send it"). Paying, buying, deleting, installing and signing out always ask. Text on the screen
  can never switch this on: only what you said counts.
* **Voice:**
  * Assimilis UK (en-GB-RyanNeural), the default;
  * Assimilis US (en-US-ChristopherNeural);
  * Studio (en-US-GuyNeural);
  * Ava;
  * Sonia.
* Speak every answer, picture cards on the screen, hold-to-talk, and the wake word.
* **Test sound** speaks, then shows what works and what to fix.

The offline speech model (with the wake word) is only a rough backup. Turn it on in the tray. A guess from it is
shown as "(offline guess)" and only ever answers: it never moves the mouse.

## Reminders, focus and a morning briefing
* **Reminders:** say or type "remind me at 5pm to call Sam" (or "in 20 minutes…", "every weekday at 9…").
  * They are saved on this computer and pop up on time, in character: a card, a voice, and a notification.
  * "Show my reminders", or Tray > **Show my reminders**, lists them without asking the agent.
* **Focus mode:** "focus for 45 minutes on my essay".
  * Every 20 seconds it checks which app is in front. If you drift to YouTube, TikTok, games and the like, it nudges
    you (at most every 3 minutes).
  * "Stop focus" ends it. Tray > **Focus for 45 minutes** works too.
* **Morning briefing:** the first question of the day starts with a short greeting, the date and today's reminders.

## First-run guide
After you connect, a short guide walks you through:
* a microphone check;
* how answers sound;
* hold-to-talk and the wake word;
* Ask or Auto for doing things;
* on a Mac, the Screen Recording and Accessibility permissions;
* your shortcuts;
* a demo drawn on your screen.

Open it again from Tray > **Welcome guide**.

## Updates
New versions come straight from GitHub (the public releases page), so no server is needed. Your server's copy is the
backup. Each download is checked against its SHA-512 before it installs.

You choose how updates come, under **Updates** in the tray menu:
* **Install updates automatically** (the default). The app checks a minute after it starts and every 6 hours. On
  Windows it installs silently and restarts after any answer in progress; on a Mac it downloads the update and opens
  the installer.
* **Ask me before updating.** The same checks, but a new version is offered once with a notification. Click it, or
  use the tray, for **Update now**, **Skip this version** or **Later**.
* **Only when I check.** Nothing is checked in the background.

**Check for updates now** always asks first, whatever the setting. A skipped version isn't offered again until you
check by hand or choose **Offer version … again**. The next version is offered as usual.

## Safe by default

* Only the app's own pages get a small named bridge (`preload.js`): no Node, no files and no shell.
* The World window is a normal web page for your server only. Other links open in your browser.
* Only the quick box and your server may use the microphone.
* The app keeps no keys or passwords. You sign in on your server, and the session stays in the app's own profile.
* Doing things in other apps asks first by default (Ask mode). Banking, password and security apps are never touched.
  Esc or the stop shortcut ends it at once, and every step is written to `actions.log` in the app's folder.

## Develop

```bash
npm install
```
```bash
npm start
```
```bash
npm test
```
```bash
npm run e2e
```
```bash
npm run dist
```
* `npm test` runs the unit tests and needs no display.
* `npm run e2e` runs the real Electron app against a stand-in server under Xvfb.
* `npm run dist` builds the installers (electron-builder).
