# Assimilis Desktop: a clean-room desktop companion (Roamies-style abilities)

**Owner decision (2026-11-14):** clean-room it.
* Roamies (github.com/KenKaiii/Roamies) is **AGPL-3.0**. Using its code, or anything derived from it (including
  REA output on its code), would force Assimilis's own source under the AGPL, even for people who only use it over
  the web. That conflicts with the PolyForm Noncommercial licence and with selling Assimilis.
* So **no Roamies code, assets, character art, names, prompts or file structure** may enter Assimilis.
* This spec is written only from Roamies's public description (its README) of what it does. The people who build
  Assimilis Desktop must not read Roamies's source.
* The Assimilis engine's licence gate refuses AGPL/GPL code (see `components/assimilis-engine`).

**About the wearecyberrock/roamies copy (checked 2026-11-14):**
* Its `LICENSE` file says MIT, but its own `THIRD_PARTY_NOTICES.md` says it is AGPL-3.0 and that it uses an
  AGPL-3.0-only agent package.
* A fork of AGPL code stays AGPL, whatever its LICENSE file says. So it is treated exactly like the original.
* Only its notices were read. None of its code, and nothing derived from it, is in Assimilis.
* Before anyone ships that fork, its licence should be corrected to AGPL-3.0, or it should be withdrawn.

## Status
* **Done (v1.5.0-alpha):** phase 1 in `components/assimilis-desktop` (Electron, MIT shell, our own code).
  * The floating character is the Assimilis icon: tentacles > eye > mascot.
  * It follows the cursor, or stays where it is dragged, in three sizes.
  * A tray with a panel, and no taskbar button.
  * The quick box: type or hold to talk. Esc stops the answer, and answers come as notifications when the box is
    closed.
  * Speak back, memory, reminders and canvases all come through the same World (`AssimilisWorld.ask`,
    `transcribeAudio`, `stopAsking`).
* **Next:** pointing and drawing on screen, then app control with approvals (Excel, Access, Word, Outlook). Then
  the mobile plan.

## What it must do (behaviour, in our own words)
1. **Lives on the desktop:**
   * the Assimilis mascot (our pixel creature, AGENTS.md section 6) near the cursor, in three sizes;
   * a tray icon with a panel;
   * no taskbar button;
   * a shortcut shows or hides it.
2. **Talk or type:**
   * hold a key to speak (local speech-to-text: our `wahgwan_speech` engine or the platform recogniser);
   * tap a key for a small text box by the cursor;
   * Esc stops a reply.
3. **Speaks back** with a voice the owner chooses: an ElevenLabs or Gemini key (Assimilis already has voice
   settings).
4. **Remembers and reminds:**
   * memory is Assimilis Memory, the same one the World and WhatsApp use;
   * reminders and repeats ("every weekday at 9") use Assimilis scheduled tasks.
5. **Points and draws on screen:**
   * highlights the button to press and walks through steps one at a time;
   * sketches cards and diagrams beside what the person is reading, using the World's renderers.
6. **Does the clicking (only with permission):**
   * opens apps, sites and files, and types and clicks in other apps;
   * uses Windows UI Automation and macOS Accessibility;
   * risky steps always ask first (the same approval rule as World flows and WhatsApp).
   * **This is how Microsoft Excel, Access, Word and Outlook on the person's own PC are driven.**
7. **Is one Assimilis:**
   * it signs in to the same Assimilis account and uses the same agent (Hermes), memory, canvases
     (`/api/world/canvas`) and Wha Gwan hub;
   * it can open a World canvas, run a sub-canvas, or build a system on request (the `assimilis-world` skill).
8. **Safe by default:**
   * file edits, commands and app control stay off until switched on;
   * keys are kept in the OS keychain;
   * updates are signature-checked.

## How we build it (our own stack)
* A Tauri (MIT/Apache) or Electron (MIT) shell. Both are permissive; pick by size and code signing.
* It talks to the Assimilis server over the same APIs as the World. Desktop control runs in a local helper that
  asks before each risky action.
* One codebase with the mobile plan: the panel UI is the World's web code. Platform-specific parts are only input,
  screen and app control.

## Order
**Next session:** a minimal companion covering talk, type, speak back, memory, reminders and "open this canvas".
**After that:** pointing and drawing on screen, then app control with approvals, which covers Excel and Access on
the desktop.
**Then:** the mobile plan (one codebase).
