# ElevEden 1.3.0 — Workspace hub

A shared entry point for a growing family of bots and business workspaces.

## What changed

- Business desk now follows the original console's glass panels, blue/violet accents, typography and responsive layout. Light and dark modes share the existing theme preference. Overview counts use saved conversations, messages and handoffs.
- Login starts with Eden, Chappa or Quantgent's existing voice and effects presentation. Press Initialize to begin; a checked filming option gives you ten seconds of black screen and a small loading animation before playback. You can skip the delay, skip the intro, or continue silently.
- Credentials appear after the intro. Voice login selects owner, admin or creator. Creator is an administrator console choice, not an additional permission level. Password authentication remains required.
- After sign-in, the workspace hub lists the bots and businesses the account can access. Assigned businesses appear automatically, with connection state and search.
- Workspaces and Voice controls are available across the main console, Business desk, bot dashboards, customers, access management and phone instances. Enable Voice and say “open Chappa”, “open Quantgent”, “open Bermo”, or “open” followed by an assigned business name. Ambiguous or unrecognized names do not navigate.
- Existing voice samples, effects and provider voice settings remain saved under `public/eden`. The Chappa sample uses Patois wording; a native Jamaican accent is not verified.

## Recording and access

Open `/login` for Eden, `/login?bot=chappa` for Chappa or `/login?bot=quantgent` for Quantgent. Click Initialize, start recording during the black lead-in, then sign in. Authenticated dashboards keep a Replay button. The hub is at `/hub`.

Microphone features require a supported browser and microphone permission, usually HTTPS or localhost. Recognition may use the browser's speech service. Voice selects destinations and login roles; account permissions still decide access. Audio begins after your starting click because browsers restrict automatic sound.

## Design assessment

Subjective improvement rating: **8.5/10**. The owner workspace is visually consistent with the original console, recording has a predictable lead-in, and the hub gives multiple businesses a clear place to live. Remaining limits: speech accuracy depends on the browser and accent, there is no separately privileged creator account, and the recording delay does not itself capture video.

## Validation and previews

All fifteen master suites pass, along with the three-bot audio/intro browser suite and the new sign-in/navigation browser suite. The latter checks a real ten-second delay and audio playback, role selection, owner/admin scopes, business aliases, theme persistence and portrait layouts. Speech results are simulated in automated tests; live microphone recognition depends on the browser.

These previews use isolated test accounts and sample conversation data:

- [Business desk — dark](docs/previews/business-desk-dark.png)
- [Business desk — light](docs/previews/business-desk-light.png)
- [Workspace hub](docs/previews/workspace-hub-dark.png)
- [Chappa portrait intro](docs/previews/login-chappa-mobile.png)
- [Quantgent portrait intro](docs/previews/login-quantgent-mobile.png)
