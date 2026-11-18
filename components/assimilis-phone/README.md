# Assimilis on a phone

Shakir (2026-11-17): "the desktop app and phone and mac they all should be independent". The DAOP plan names the
phone build: an Android Capacitor shell, and the iPhone as a web app. This folder is the Android shell's project.
Nothing here has been built into an app yet: that needs tools this Mac doesn't have.

## What a phone can do by itself, and what it can't
| On the phone alone | Why |
|---|---|
| The World's canvas: objects, notes, wires, ink, groups, templates that need no AI. Saved on the phone, kept through a restart | The World is a web app that keeps its canvas in the phone's own storage. Checked on 2026-11-17: its files, served with no server behind them at phone width, load, save a note and show it again after a reload |
| Not: chat with Assimilis, AI brains, memory, the studio, agents, jobs | Those run on an Assimilis server (Python, the agent). A phone can't run that server. They need a link to one: the VPS, or a desktop on the same network |
| Not yet: that link from this shell | The shell's page comes from the app itself, so its calls to a server are cross-origin. The server would have to accept them and sign the phone in. Not built |
| Separate: the agent using the phone (6.4) | That is the companion app with the Accessibility Service, not this shell. Its guardrails are built and tested in the core (`docs/PHONE-LINK.md`); no app uses them yet |

## What is here
| File | What it is |
|---|---|
| `scripts/sync-world.js` | Copies the World's own files (`webui/static`) into `www/static/`, with the World's page as `www/index.html`. Nothing is rewritten. Run and checked |
| `capacitor.config.json` | The shell: app id `com.assimilis.phone`, name Assimilis, web folder `www`, https scheme |
| `package.json` | Capacitor 7 (`@capacitor/core`, `android`, `cli`) and the scripts below. Its packages have not been installed here |

## To build the Android app (not done)
Needs Node, the npm registry, Android Studio with an Android SDK, and Java. None is paid.

```bash
cd components/assimilis-phone
npm install
npm run android:add      # once: copies the World in and makes the android/ project
npm run android:open     # opens it in Android Studio to run on a phone or build an APK
```

After a change to the World: `npm run android:sync`.

## iPhone
The plan's answer is a web app, and the World already is one: it has a web manifest, an Apple touch icon and the
`apple-mobile-web-app` settings, so Safari's "Add to Home Screen" gives it its own icon and full screen. It then
uses the server it was added from. An app from this shell for iPhone would need a Mac with Xcode and an Apple
developer account (paid), so it isn't planned.

## What is missing, exactly
1. **The Android build:** Android Studio and an SDK on a computer, then the three commands above. Nothing to buy.
2. **A phone to try it on.**
3. **The link to a server** for chat and agents: the server accepting the shell's address and signing the phone in.
4. **How the app reaches people:** a signed APK to side-load, or Google Play (a one-time developer fee). The plan
   leaves this to Shakir.
