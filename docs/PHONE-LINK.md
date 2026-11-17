# The phone link (DAOP 6.4)

The agent can work on **the owner's own phone**. That covers reading notifications, sending a text the owner approves,
opening an app, or tapping and typing for them. The guardrails sit in the core (`webui/api/phone_link.py`), so every
client gets them and no client can skip them. This first slice is the core only. **There is no phone app yet**, so
nothing can act on a phone today.

It was written fresh for Assimilis. No code came from Roamies, private-agent or any other project.

## How pairing works
1. **The offer.** In the World, the owner makes an offer (`op: offer`) and it's shown as a QR code.
   * The offer holds the core's public key, an offer id and a one-time secret.
   * It works once, for 10 minutes.
2. **Approval on the phone.** The phone app scans it, and the owner approves the pairing **on the phone**.
3. **The phone pairs.** The phone sends its own public key with `approved_on_phone: true`. It authenticates with the
   bearer `aphp_<offer>.<secret>`, built from the QR code. That bearer can do nothing except complete this pairing.
4. **The check code.** Both screens show the same 6-digit check code (SHA-256 of both public keys). If the codes
   differ, someone swapped a key, and the owner revokes the phone.
5. **The phone's token.** The phone gets its own `aphn_…` token. The core keeps only its hash.

The World can't pair a phone by itself. A pairing always needs the QR secret and the phone's approval.

**The pairing code.** Until the phone app has a scanner, the World shows the offer as a code to copy:
`assimilis-pair:?v=1&offer=…&secret=…&key=…&server=…`. The same string goes into the QR code later. It's
shown once and works once, for 10 minutes. Treat it like a password: whoever uses it first pairs.

## In the World and on the desktop
* **Settings > Phones** shows each paired phone with:
  * its check code;
  * the capabilities its owner switched on, each with a button to switch it off;
  * Stop and Unpair buttons;
  * a field to make a pairing code.

  There is no button to switch a capability on or to turn the agent back on. Both are done on the phone.
* **The stop chip.** While any phone gives the agent access, a **PHONE · STOP** chip sits above the prompt bar.
  One tap stops the agent on every phone. The World checks every minute while it's open.
* **The desktop tray** has **Stop the agent on my phones**. It uses the computer's own device token (`adlk_`),
  which may do nothing else on the phone link. It calls nginx's bearer route, `/assimilis-link/api/phone-link`.

## The guardrails
| Required (Darnell's task, 2026-11-16) | How the core enforces it | Test |
|---|---|---|
| Pairing approved on the phone | `pair_complete` needs the QR secret, `approved_on_phone: true` and a valid X25519 key. An offer works once and expires after 10 minutes | `test_pairing_is_approved_on_the_phone…` |
| Unpaired devices refused | Unknown, revoked or wrong-kind tokens get 401. The pairing bearer only pairs. A phone token can't use owner operations | `test_an_unpaired_or_unknown_device_is_refused` |
| End-to-end encryption | Each pair has its own key (X25519, then HKDF-SHA256 with the offer id as salt, then AES-256-GCM). The ciphertext is bound to the phone and the message id. Commands and results are stored and relayed only sealed | `test_commands_are_end_to_end_encrypted` |
| Revocable tokens | `revoke` ends the pairing. The token stops working at once | `test_revoking_a_token_ends_the_pairing` |
| Each capability off by default | All ten start off. Only the phone switches one on, from its own settings. The World can switch one off, never on | `test_every_capability_is_off…` |
| Confirm every send, call, payment, delete and post | An action whose name contains a high-risk word (send, call, reply, share, post, pay, buy, delete, remove, uninstall and the rest in `HIGH_RISK`) is marked `confirm: true`. The phone shows the action and waits. A "done" without the owner's yes is refused with 409. Only the phone's own Full Auto (below) lowers this; nothing the caller sends can | `test_high_risk_actions_wait…` |
| Full Auto on the phone, as an option (the final answers, 2026-11-17) | Off when paired. Only the phone switches it on (`full_auto` with `on: true`), and only while it says its access notice is showing (`notice: true`) and the agent isn't stopped. Once on, high-risk actions arrive with `confirm: false`, still marked `high_risk: true`, and the audit log tags each one "high-risk, run by the phone's Full Auto". The World can switch it off (`full_auto_off`), never on. The kill switch and unpairing switch it off, and turning the agent back on doesn't bring it back. Full Auto in the World or on a desktop never reaches a phone | `test_full_auto_on_the_phone_is_off_until…`, `test_world_phones.py` |
| Audit log | Every offer, pairing, action, refusal, result, capability change, Full Auto change, kill and resume goes to `audit.jsonl` as a summary. Tokens, secrets and message text are never written | `test_every_step_is_audited_without_secrets` |
| One-tap kill switch on the phone and the desktop | `kill` (one phone or all) cuts access at once, drops waiting actions and marks them "stopped". **Only the phone turns access back on.** The World's chip and the desktop tray stop every phone in one tap | `test_the_kill_switch_cuts_access…`, `test_a_linked_desktop_can_stop_phones…`, `test_world_phones.py`, the desktop's `link.test.js` |
| No plaintext passwords or payment details | The core never asks for them. The phone app must never type a password or card number for the agent (see below) | — (phone app) |

**Capabilities:** notifications, sms, calls, calendar, contacts, apps, tap_type, location, files, photos.

## What the phone app must do (next slices)
The core can only check what the phone tells it. These rules belong to the phone app, and its tests must prove them:
* **Approval and confirmation happen on the phone's own screen.** The core trusts the phone's `approved_on_phone`
  and its "confirmed" answer. A tampered app could lie about them, so the app's code and its build are part of the
  guardrail.
* **The agent's access is always visible.**
  * On Android: a persistent notification that can't be dismissed while the link is on ("Assimilis can use this
    phone"), with the kill switch on it.
  * The app never hides its icon or itself from the app list.
* **The app keeps its own high-risk list** and asks the owner even if a command arrives without `confirm: true`,
  unless the app's own Full Auto switch is on. That switch lives in the app's settings, next to the kill switch.
  Switching it on says plainly that sends, calls, payments, deletes and posts will run without asking.
* **The access notice shows in every mode.** Every `poll` answer says `show_access_notice: true`, Full Auto or not,
  and Full Auto can't go on without it.
* **It never fills in passwords, PINs, card numbers or one-time codes.** It stops and hands the phone back.
* **It is not for monitoring someone else's phone.** Pairing, the capability switches and the kill switch all live
  on the phone itself, so the person holding the phone is always the one who decides.
  * Nothing runs without that persistent notice.
  * There is no remote install and no silent mode.

## What isn't built yet
* **The QR code:** the World shows a pairing code to copy (above). A QR encoder comes with the phone app's scanner.
* **The Android companion app:**
  * Accessibility Service for tapping and typing;
  * Notification Listener;
  * intents for SMS, calls and the calendar;
  * the persistent notification.

  The code can be written, but this Mac has no Android SDK or emulator, so it would be untested.
* **The iPhone:** Shortcuts and App Intents for what Apple allows, plus iPhone Mirroring through the Mac's screen
  control. What works and what doesn't is in `docs/DAOP-PHASES-6-8.md` ("iPhone: what works and what doesn't").
  Nothing there is tested yet.

## Honest limits
* **End-to-end means the phone and the core.** nginx, logs and a copy of `waiting.json` or `results.json` can't
  read a command or a result. **The core itself can:** it holds `core.key` in the same folder (0600).
  * If the core runs on the VPS, the VPS can read phone traffic.
  * Running the core on the owner's own computer, with the VPS only relaying, is a 6.2 question for Shakir.
* **Google Play:** it restricts the Accessibility Service to apps that help disabled users. Distribution is a
  question for Shakir and Darnell (`docs/DAOP-PHASES-6-8.md`, question 7).
* **Rate limits:** at most 10 phones and 100 waiting actions per phone. nginx rate-limits the endpoint with the
  device link's zone.

## API
`POST /api/phone-link` with `{"op": …}`. Through nginx, phones use `/assimilis-link/api/phone-link`, which takes
`aphn_`/`aphp_` bearers only.
* **Owner, signed in on the core:** `offer`, `list`, `act`, `result_get`, `cap_off`, `full_auto_off`, `revoke`,
  `kill`, `audit`.
* **A linked desktop (`adlk_` device token):** `kill` only.
* **Phone (`aphn_` token):** `poll`, `result`, `confirm`, `caps`, `full_auto`, `kill`, `resume`.
* **Pairing (`aphp_` bearer):** `pair_complete` only.

State lives in `ASSIMILIS_PHONE_LINK_DIR`, or in `<STATE_DIR>/phone_link/`. Every file there is 0600.
