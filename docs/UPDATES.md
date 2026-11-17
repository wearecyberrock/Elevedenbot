# Updates: check, update, skip or automatic (DAOP deliverable 2, 2026-11-16)

Darnell's task: "auto update so when i update the git everything updates like other professioanl website user can
choose to search for update then update or skip update or auto".

## How each part updates when git changes
| Part | How it updates | The person's choice |
| --- | --- | --- |
| The server | It pulls `main` by itself (the owner's rule: deploy only from git). | The owner merges. |
| The World (web, and the desktop app's World window) | The service worker takes the new files at once. The open page now looks every 30 minutes, and when the tab comes back, and shows **A new version of Assimilis is ready** with **Reload** and **Later**. | Reload now or later. It never reloads by itself, because a reload could lose what someone is typing. |
| The desktop app | GitHub releases first, the owner's server as backup; every download's SHA-512 is checked before it runs. | **Install automatically** (the default, as before), **Ask me before updating** (Update now, Skip this version, Later), or **Only when I check**. |
| The phone | Not built yet (deliverable 5). | — |

## The desktop app
* **Where:** the tray menu's **Updates (version …)** submenu (`components/assimilis-desktop/main.js`, `updateMenu`):
  * a status line: up to date, ready, downloading, or the last error;
  * **Update to … now** and **Skip version …** when one is ready;
  * **Check for updates now**;
  * the three choices.
* **Install automatically** keeps today's behaviour: a check a minute after start and every 6 hours.
  * On Windows it installs silently and restarts. That never happens in the middle of an answer.
  * On a Mac it downloads the update and opens the installer.
* **Ask me before updating** runs the same checks, but only offers.
  * There's one notification per version, not one every 6 hours.
  * Clicking it opens a box with **Update now**, **Skip this version** and **Later**. A tick box in it sets whether
    future updates install by themselves.
* **Only when I check** makes no background requests at all.
* **Check for updates now** always asks first, in every mode, so a person can look before anything installs.
* **Skipping:**
  * a skipped version is never offered by a background check;
  * checking by hand still shows it, and **Offer version … again** clears the skip;
  * the next version is offered as usual.
* **The logic** (`lib/update.js`: `decide`, `shouldCheck`, `statusText`) is plain code with no Electron, so it's
  tested on its own.
* **Settings:** `updateMode` and `skipVersion` are saved with the other settings and cleaned on load (`lib/core.js`).

## The World
`watchWorldUpdates()` in `assimilis-notes.js`:
* **When it looks:** it asks the service worker to look for a new version every 30 minutes while the tab is shown,
  and when the tab comes back (at most once every 5 minutes).
* **How it knows:** both service workers (`sw.js`, `service_worker.js`) take over at once (`skipWaiting` and
  `clients.claim`), so a new version shows up as a `controllerchange`.
* **What it shows:** the notice appears once. **Later** hides it until the next version. **Reload** saves the canvas
  first.
* **First install:** the first service worker is not an update, so it shows nothing.

## Also fixed on the way
Disabled object buttons looked clickable, for example the Quantgent card's Start and Kill while the service can't be
reached. `.o-btn:disabled` now looks disabled: dimmed, with a not-allowed cursor.

## Choices for Shakir
* **The desktop's default** stays **Install automatically**, as it shipped. **Ask me before updating** is the
  gentler default if you prefer it: change `updateMode` in `lib/core.js`'s `DEFAULTS`.
* **The World has no automatic reload.** It could reload by itself while the tab is hidden, but that risks losing a
  half-typed message, so it only offers.

## Tests run (MacBook Air, 2026-11-16)
* `components/assimilis-desktop`: `node --test test/*.test.js`: 89 of 90 passed. That includes 4 new update tests
  (the modes and skipping, the tray status, the saved settings, the box and the tray wiring) and the existing ones.
  * The 1 failure is `brain.test.js`'s Claude SDK test. It needs `@anthropic-ai/sdk`, which isn't installed here (no
    `npm install` without Darnell's yes), and this change doesn't touch it.
* `webui/tests/test_world_update_notice.py`: 4 new, passed:
  * offered once, with Reload or Later;
  * the first install isn't an update;
  * looks when the tab comes back, but not too often;
  * the styles.
* With the Quantgent card, plugins, colours and handler-string tests: 30 passed.
* The 37 World test files plus the two new ones: 307 passed, 2 skipped, 5 failed. These are the same 5 as before: four
  read `/opt/assimilis` and one reads `/proc`.
* **In the browser pane** at `0.48.28`, with a new version simulated by firing `controllerchange`:
  * the notice shows once, at desktop width and at 375 px with no sideways scroll;
  * the Quantgent card's disabled buttons are dimmed;
  * no script errors.
* **Not tested:**
  * the Electron app itself: the tray menu, the box and a real download and install. Electron isn't run on this Mac,
    and there's no published release to update to;
  * a real new version reaching an open World. That needs the VPS (step 43).
