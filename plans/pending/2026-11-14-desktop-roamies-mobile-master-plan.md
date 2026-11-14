# Master plan: Assimilis Desktop (full Roamies-style abilities), branding, setup, mobile

Owner feedback (2026-11-14) and what each part fixes. Order = build order.

## Owner decisions (2026-11-14)
* **Link:** separate systems plus an agent-to-agent link (section 1).
* **Shortcut:** Ctrl+Shift+Space, changeable in Settings.
* **Code signing:** later, before selling.
* **Licence: A, clean-room (decided by the owner on 2026-11-14).** Assimilis stays under PolyForm. No Roamies or
  `clean-r-2` code is copied, translated or closely paraphrased. Both are used only to learn what the app does.
* **Licence:** the owner offered `wearecyberrock/clean-r-2` as "the open-source version to use where clean-room
  doesn't help". It was checked on 2026-11-14 and is **not a clean-room version**:
  * it is a copy of Roamies;
  * its `THIRD_PARTY_NOTICES.md` says "Roamies is licensed under AGPL-3.0";
  * its sidecar `package.json` says `"license": "AGPL-3.0-only"` and depends on `@kenkaiiii/gg-agent` (AGPL);
  * its top `LICENSE` says MIT, but a copy cannot relicense someone else's AGPL code.

  So its code is treated as AGPL. Until the owner decides between A and B in section 6, Assimilis uses it only the
  clean-room way:
  * people read its docs and behaviour, and the build agent writes its own code;
  * nothing is copied, translated or closely paraphrased.

  If the owner picks **B**, the desktop becomes a separate AGPL repository and may reuse its code there.

## 0. Quick fixes (first, small)
1. **Quick box:**
   * a close (X) button;
   * the answer shows ABOVE the input, not under it;
   * the box can be dragged anywhere and remembers where it was left.
2. **Shortcut (decided):** Ctrl+Alt+Space clashed for the owner. The new default is **Ctrl+Shift+Space** to ask,
   and every shortcut can be changed in Settings.
   * Electron cannot use a chord like Ctrl+A+S+K (its global shortcuts are one modifier set plus one key).
   * A typed chord like that would need a keyboard hook (phase 3).
3. **Voice error** "API key expired (401)": the transcription key on the server has expired.
   * **owner:** renew it in World > Settings > Providers.
   * The box will then say "your transcription key has expired, renew it in Settings" instead of the raw error.
4. **Icon everywhere = the owner's reference** (`brand/assimilis-app-icon-*`, cut from the reference image):
   * window, taskbar, tray, installer, World top-left, sign-in and favicon;
   * the floating character stays tentacles ↔ eye.

## 1. Architecture: Desktop and VPS as two agents that talk (owner's idea)
* **Today:** the desktop shows the VPS's World in a window. Two copies of one canvas had to be kept in sync, which
  is fragile.
* **New:**
  * Assimilis Desktop runs its **own local agent and its own local World** (canvases, memory and files on the PC).
  * The VPS keeps its own.
  * They talk **agent to agent**: "VPS, what's on my business canvas?", "Desktop, open Excel and fill this in".
  * Each side answers from its own data. Nothing is mirrored, so there are no sync conflicts.
* **Link:**
  * one paired, signed channel (desktop ↔ server) with messages: ask, answer, task, result, file;
  * it reuses Wha Gwan's message model, so WhatsApp, the desktop and the server are all "lines";
  * the desktop works offline and catches up when the link is back.
* **Kept from today:** the sign-in, and the shared memory store for things marked "share" (owner's choice per item).

## 2. Full desktop abilities (Roamies-style, our own build) + innovations
1. **See and act:**
   * Screen understanding: a screenshot and the accessibility tree are sent to the model (Windows UI Automation
     first, then macOS).
   * Then it clicks, types, scrolls, opens apps, sites and files, and uses keyboard shortcuts.
   * Example: "open YouTube, find X, and comment Y".
2. **Point and draw:**
   * the character flies to the button it means;
   * a highlight ring and step-by-step guide mode;
   * sketches drawn over the screen.
3. **Permission modes** (owner's design):
   * **Auto:** it acts without asking for most things. A short list always asks: send or post publicly, pay,
     delete, install, and system settings.
   * **Ask:** every action is shown first, with OK or Skip.
   * The mode shows on the character and has a one-key toggle.
   * A **panic key** (Esc held, or Ctrl+Shift+Esc) stops everything at once.
4. **Innovations:**
   * **Many buddies at once:** each runs one task, such as "watch my inbox", "fill the Excel sheet" or "post
     the flyer". Each has its own colour and is shown as its own little eye, and they can hand work to each other.
   * Tasks run while you work. The buddy tracks the target window, not the whole screen.
   * **Recipes:** do a task once, save it, and replay it ("every Monday make the sales report").
   * A **canvas link:** a desktop task can be a World object, and World flows can call desktop actions.
   * **Watch mode:** "tell me when this page changes".
5. **Voice:**
   * Push-to-talk, and a wake word later.
   * Speech is spoken back with the owner's chosen voice.
   * Local speech-to-text is the fallback when the key fails.

## 3. Branding and a premium setup
* **Installer:**
  * an assisted (not one-click) Windows installer with a branded welcome page (the icon and "Assimilis");
  * a **licence and terms page the user must accept**, then choice of folder;
  * "start with Windows" and "create desktop shortcut" checkboxes, and a branded finish page.
* **First run:**
  * a full-window onboarding in the brand (dark navy, green, the tentacles ↔ eye animation);
  * steps: sign in or connect your Assimilis → choose Auto or Ask mode → microphone check → pick shortcut → a
    30-second tour (the buddy shows itself).
* **Signing:**
  * buy a code-signing certificate so Windows stops warning (**Q**: budget);
  * Mac notarisation later.
* **Auto-update** through the owner's server (private repo, so no GitHub token goes in the app).

## 4. One codebase (owner, 2026-11-14: "I want one codebase truthfully")
All of Assimilis lives in **one repository and one codebase**. What changes per device is only the thin shell that
packages it, never the logic.

* **Shared by every device:**
  * the World UI (`webui/static`);
  * the agent and agent link (Hermes, the line/message model);
  * memory, permissions (Auto and Ask), recipes and the buddy character (`brand/`).
* **Thin shells** (each one only starts the shared code and adds what that device can do):

| Shell | Runs on | Adds |
| --- | --- | --- |
| **Server** (Docker image) | the VPS, or anyone's server | the always-on agent, WhatsApp hub, automations and **headless buddies** (they drive a virtual browser or screen inside the container for web tasks such as YouTube) |
| **Desktop** (`.exe`, `.dmg`, AppImage) | people's PCs | the real screen, mouse, keyboard and apps (Excel, Access), plus the tray and the floating buddy |
| **Mobile** (Android, then iOS) | phones | the camera, share-to, notifications and voice |

* The **same Docker image** is the server. A desktop app can also *start* the same image locally, for people who
  want the agent fully on their own PC; that needs Docker Desktop, so it is optional.
* **What Docker cannot do:** a container cannot click on a person's real Windows desktop. So controlling the user's
  own PC always comes from the Desktop shell, with the same code inside.
* Each platform-specific part is a small adapter with one interface (`see()`, `click()`, `type()`, `open()`):
  * Windows UI Automation;
  * macOS Accessibility;
  * a Linux or Docker virtual screen;
  * Android Accessibility.

  The agent calls the interface and never the platform directly.
* One build (GitHub Actions) makes everything from the same commit: the Docker image, the installers and the
  phone apps.

## 5. Mobile (full plan, after 0–3)
* The same codebase (section 4): the World's web code in a native shell (Capacitor) for Android first, then iOS.
* The phone is a third agent on the same link (section 1):
  * talk to Assimilis;
  * share to Assimilis (photo, link, file);
  * notifications;
  * the camera for receipts and IDs (the WhatsApp proof checks);
  * offline notes.
* Phone "act" abilities are limited by the OS. On Android: the accessibility service with Ask mode only, plus
  share-to and shortcuts. On iOS: Shortcuts.

## 6. Licence (must decide before reading Roamies code)
* `wearecyberrock/Roamies` is open source, but its own notices say **AGPL-3.0** (it is built on KenKaiii's AGPL
  code).
* Copying or adapting its code makes the program that contains it AGPL. **Q:** choose one:
  * **A. Clean-room (current):** we read its README and behaviour only, and write our own code. Assimilis stays
    PolyForm.
  * **B. Desktop as a separate AGPL app:**
    * Assimilis Desktop becomes its own open-source AGPL program and may reuse Roamies code;
    * it talks to the Assimilis server only over the network, so the server stays PolyForm;
    * the desktop's source must be published.

## Build order and size
* **0. Quick fixes:** small.
* **1. Agent link:** medium.
* **2.1 + 2.3 See, act and permission modes:** large.
* **3. Setup and branding:** medium.
* **2.2 and 2.4 Pointing and many buddies:** medium.
* **Auto-update:** small.
* **4. Docker headless:** medium.
* **5. Mobile:** large.
