# ElevEden 2.0.0

ElevEden organises independent bots and businesses through a shared task runtime, provider registry and cost controls. Burmonte remains a business bot with its own customer context and console. Chappa and Quantgent retain their existing workspaces.

Start with [the architecture and understanding sheet](docs/PLATFORM-ARCHITECTURE.md), [the extension guide](docs/PLATFORM-EXTENSIONS.md), and [the release report](RELEASE-2.0.0.md).

## Run

Use Node.js 22 or newer. Install the existing dependencies with `npm ci`, configure your private environment, then run `npm start`. Keep the existing runtime data and WhatsApp session folders during an upgrade. The voice transcription path needs `ffprobe`, normally installed with FFmpeg.

After sign-in, `/hub` lists assigned workspaces. Administrators can open:

- `/` — Eden platform console, jobs, budgets and system management.
- `/burmonte` — Burmonte business console, preserving the original GUI and business controls.
- `/platform` — task workspace and administrator configuration controls.
- `/business?business=primary` — the owner/staff Business desk.
- `/chappa/` and `/quantgent/` — the existing specialist workspaces.

Owners see their assigned businesses and tasks. Adding a bot in the platform controls adds it to the hub and voice navigation on the next page load. Voice navigation requires enabling the microphone in a supported browser; it does not bypass authentication.

## Checks

`npm test` runs 18 suites, including platform budget/isolation/recovery checks, real SDK protocols against local fixtures, and a full application cold start with provider keys removed. `npm run test:platform-ui`, `npm run test:dashboard`, and `npm run test:boot` run Chromium checks. Browser tests use `/usr/bin/chromium` in this test environment.

The file-backed platform runtime supports one application process. Multi-host workers need transactional shared storage and a shared queue before deployment. Provider prices and spend are estimates; live savings and answer quality require a representative production benchmark.
