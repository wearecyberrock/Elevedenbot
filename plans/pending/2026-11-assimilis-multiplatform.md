# Assimilis multiplatform plan: one codebase, abilities switched on per platform

Written 2026-11-03 at Shakir's request, for a later pickup by any agent. Status: **future plan, not started.**
Revised the same day with two of Shakir's decisions: **no server needed** and **Assimilis is a full fork of Hermes**.
Order Shakir chose: **desktop first, then phone.** Related plans: `2026-11-assimilis-device-app.md` (pairing is
live; its Windows installer and Android app phases fold into Phases 6 and 9 here) and
`2026-11-assimilis-notes-silverbullet.md` (Assimilis Notes, note language, live map: done).

## Goal
**Local first: Assimilis must work fully on a desktop with no server at all** (Shakir: a server is an extra
cost; without one it should still work well). A server is an optional extra ability, never a requirement.

One Assimilis codebase that runs anywhere. The same code starts on a server, a desktop or (as a client) a phone;
what differs is which **abilities** are switched on. Putting it on a server turns on the server abilities
(many users, always on, client agents); installing it on a desktop turns on the desktop abilities (one user,
local files and commands, offline); a phone turns on the phone abilities (notifications, camera, Shortcuts) and
talks to a desktop or server for everything else.

## The model (from the 2026-11-03 conversation)
- The AI models (ChatGPT via openai-codex, API keys) are the **brain**.
- Assimilis is the **harness**: Hermes plus the Assimilis layer (memory, notes, note language, HES, Wha Gwan,
  persona, skills). The harness can only act on the machine it runs on, so "agent work on hardware" means the
  harness (or its tool layer) runs on that device.
- **Assimilis is a full fork of Hermes, not a layer on top** (Shakir, 2026-11-03: "I want it to change the
  whole thing to itself"). The harness becomes Assimilis's own code: the custom memory moves into the core
  where Hermes's memory lives (not a plugin), AssimilisParallel and the note language become core features, and
  anything in Hermes can be changed, renamed or removed. Starting again from official Hermes is ruled out.
- Hermes Agent is MIT (Nous Research): forking, renaming and redistributing are allowed as long as its copyright
  and licence notice stay in the fork. It already runs natively on Windows, Mac and Linux and has a desktop app
  (`apps/desktop`), which the fork keeps as a starting point.
- Cost of owning the fork, accepted: Hermes releases no longer arrive by themselves. Upstream fixes (security
  first) are read and picked into Assimilis by hand when they matter.

## Facts checked 2026-11-03
| Part | Where it lives today | Portable? |
|---|---|---|
| Hermes harness | `ElevEden Platform/eden-agent` (live), `runtime/hermes-release` (copy) | Yes, official installers for all three desktop systems |
| Assimilis app (WebUI, fork of hermes-webui, MIT) | `webui/` | Yes, Python; today runs as root behind nginx and the owner gate |
| Memory: facts, recall by meaning, notes recall, note language | `controlplane/assimilis_memory.py`, `memory_*.py`, `notes_recall.py`, `note_language.py`, `hermes_plugins/assimilis` | Yes, logic is portable; transport is a Linux unix socket (`/run/assimilis-wahgwan-link/memory.sock`) |
| Assimilis Notes | SilverBullet 2.12.1 binary + `webui/deployment/assimilis-notes/` | Yes, SilverBullet and Syncthing ship for all systems |
| HES | `organelle/hes/`, served inside `assimilis-accounts` | Yes, pure Python; needs lifting out of the accounts service |
| Timers (Vigil check-ins, Gmail import, note-language apply) | systemd timers | Needs a scheduler that is not systemd (Hermes has cron) |
| Wha Gwan WhatsApp link | `organelle/channels/wahgwan/link` (Node, whatsapp-web.js, Chromium) | Runs on desktop, but only while the computer is on and awake |
| Live map | `webui/api/live_map.py` reads systemd | Needs a desktop data source |
| Accounts, owner gate, nginx | `controlplane/`, `webui/deployment/owner-gate.mjs`, hand-edited nginx | Server ability only (single-user desktop does not need them) |
| AssimilisParallel, client workers | `controlplane/assimilis_parallel.py`, systemd jails | Server ability only (Linux sandboxes, many clients) |
| Paths, services, sandboxing | `/var/lib/...`, `/root/...`, systemd units, seccomp, IPAddressDeny | The Linux-specific wiring this plan abstracts |

## Design: abilities and platform adapters
**Abilities** are switchable features, declared in one manifest (`assimilis-abilities.json`, name to be
confirmed) and chosen by a profile (`ASSIMILIS_PROFILE=server|desktop|phone`) plus per-install overrides:

| Ability | server | desktop | phone |
|---|---|---|---|
| chat (Hermes harness + Assimilis app) | on | on | client of desktop/server |
| memory (facts, recall, note language) | on | on | via desktop/server |
| notes (Assimilis Notes, offline) | on | on | PWA / client |
| hes | on | on | client |
| timers | on | on (while running) | off |
| wahgwan (WhatsApp lines) | on | optional (warn: only while on) | off |
| live_map | on | on (desktop view) | client |
| device_tools (commands, files, screen on this machine) | on (server shell, owner only) | on, with approvals | phone tools only |
| multi_tenant (accounts, client workspaces, AssimilisParallel, owner gate) | on | off | off |
| phone_tools (notifications, camera, location, Shortcuts, files picked) | off | off | on |
| connect (sign in to another Assimilis: desktop to server, phone to either) | on (accepts) | optional, off by default | on |

**Platform adapters** hide the Linux-only wiring behind small interfaces, each with a server implementation that
wraps today's code unchanged and a desktop implementation:
- `paths`: data, cache and secrets locations (`/var/lib/...` vs the OS user data folder).
- `transport`: how parts talk (unix sockets vs local loopback with a per-install token; never open to the network).
- `supervisor`: how parts start and restart (systemd units vs a desktop launcher process).
- `scheduler`: timers (systemd timers vs Hermes cron or an in-app scheduler).
- `front`: how the app is reached (nginx + owner gate vs a local single-user window).
- `sandbox`: limits on agent actions (systemd jails vs Hermes approvals, allowlists and an off switch).

## Phases
Each phase keeps the live server working exactly as before; server behaviour changes only when a phase says so.
Every desktop phase is verified with **no server reachable** (network off, or the server's address blocked).

### Phase 0: Spike on real machines (Size: S). Highest risk first
- Install official Hermes (pinned release) and Hermes Desktop on Windows and Mac; add the Assimilis plugin,
  skills and persona by hand; run the Assimilis app locally; note everything that breaks.
- Verified when: a written report in this plan lists, per system, what ran, what failed and why.
- Needs: a Windows PC (and a Mac) or approved GitHub Actions runners (see questions).
- Blocked by: none.

### Phase 0.5: Make the Hermes fork Assimilis's own core (Size: L, split at pickup)
- One home for the harness: `eden-agent` (the live copy) becomes the Assimilis core in the repo, renamed
  (package, CLI command, config folder, branding) with Nous Research's MIT notice kept.
- Move the custom memory into the core's memory code (today `controlplane/assimilis_memory.py`, `memory_*.py`,
  `notes_recall.py`, `note_language.py` and `hermes_plugins/assimilis`), replacing Hermes's built-in memory
  as the default, not a plugin. Same for the note language and the parallel runner where it fits.
- Record in a `FORK.md` which upstream Hermes release the fork started from and how upstream fixes are picked.
- Verified when: the live server runs on the renamed core with no behaviour change (all suites, live map,
  self chat answers, memory recall), and the plugin path is gone.
- Blocked by: 0.

### Phase 1: Abilities manifest and profile switch (Size: M)
- The manifest and profile loader; every part checks its ability before starting; server profile = today.
- Verified when: `deploy_live.sh --check` passes with the server profile and the live server is unchanged;
  unit tests show each ability can be switched off without breaking the others.
- Blocked by: 0.5.

### Phase 2: Platform adapters with server implementations (Size: L, split at pickup)
- `paths`, `transport`, `supervisor`, `scheduler`, `front`, `sandbox`; the server versions wrap current code.
- Memory's socket becomes a `transport`; HES is lifted out of the accounts service behind its own interface.
- Verified when: all server suites pass and a deploy changes no live behaviour (compare the live map before/after).
- Blocked by: 1.

### Phase 3: Desktop core (Size: L, split at pickup)
- Desktop implementations of the adapters; a launcher that starts Hermes, the Assimilis app, memory, notes
  recall, the note language and HES for one user, on this machine only.
- First-run setup: choose the model (Sign in with ChatGPT, or an API key); approvals on by default.
- Verified when: on Linux desktop and the Windows test machine, a chat recalls a kept fact and a note, a
  `remember(...)` is kept, HES logs an entry, and nothing listens beyond the machine (checked with netstat).
- Blocked by: 2.

### Phase 4: Desktop Notes (Size: M)
- Bundle SilverBullet (pinned, checksummed) with the `_assimilis` add-ons and lab, and optionally Syncthing.
- Verified when: the Phase 2 notes browser tests (`test_assimilis_notes_lab.cjs` and friends) pass against
  the desktop build, including the offline test.
- Blocked by: 3.

### Phase 5: Desktop timers, WhatsApp and live map (Size: M)
- Timers on the desktop scheduler; the Wha Gwan link on the desktop (answers while this computer is on; messages
  that arrive while it is off are answered when it comes back, with a clear note about that); a desktop live map
  that reads the launcher's own parts.
- Verified when: a check-in fires on desktop, a WhatsApp self-chat message gets an answer, and the map shows
  each part's real state.
- Blocked by: 3.

### Phase 6: Windows installer, then Mac (Size: M each)
- Installer with the pinned Hermes release, the Assimilis layer, Start-menu entry, uninstaller that keeps the
  user's data, and auto-update; Mac build after Windows. Folds in device-app Phase 2 (Syncthing setup).
- Verified when: a clean Windows machine installs, runs Phases 3-5 checks, updates, and uninstalls cleanly.
- Blocked by: 3 (4 and 5 for a full release).

### Phase 7: Optional connected mode, only for those who run a server (Size: M)
- Not needed to use Assimilis. For someone who chooses to run a server too, a desktop can sign in to it: memory over an authenticated HTTPS API, notes pairing through
  the existing Devices page, HES shared. The server keeps WhatsApp always-on while the desktop is off.
- Verified when: a fact kept on desktop is recalled on the server and back; turning the desktop off leaves the
  server's WhatsApp answering.
- Blocked by: 3.

### Phase 8: Device tools with approvals (Size: M)
- The agent acting on the machine it runs on: commands, files, later screen control, through Hermes tools with
  per-action approval, an allowlist, an action log and an off switch. A server can ask a connected desktop to
  run something only with that desktop owner's approval.
- Verified when: an unapproved command never runs; an approved one runs and is logged; the off switch stops all.
- Blocked by: 3 (7 for server-to-desktop requests).

### Phase 9: Phone (Size: L, split at pickup)
- Android first, then iPhone: the app is a client of **your own desktop** by default (or of a server, if you run
  one): sign in, chat, notes, HES, plus phone abilities (notifications, camera, location, files picked, Shortcuts/Siri on iPhone). Folds in device-app
  Phase 3 (Syncthing on Android) for offline notes.
- Verified when: from the phone, a chat, a note edit and a HES log reach the desktop or server, and a
  notification arrives for a due(...) reminder.
- Reaching the desktop from outside the home network without a server needs a decision at pickup (see questions).
- Blocked by: 3 (7 only when a server is used).

## Decision log
| Decision | Chosen | Why |
|---|---|---|
| Codebase | One codebase, abilities switched per platform | Shakir's idea; avoids two products drifting apart |
| Order | Desktop first, phone after | Shakir's choice; phones cannot host the harness |
| Hermes | **Full fork**: Assimilis owns and changes the harness code itself (memory in the core, not a plugin) | Shakir's decision 2026-11-03; full customisation matters more than easy upstream updates |
| Server | **Optional**; the desktop works fully without one | Shakir's decision 2026-11-03: no extra server cost |
| WhatsApp on desktop | Runs while the computer is on; catches up when it comes back | Follows from no-server; a server keeps it always-on only for those who run one |
| Server behaviour during the work | Unchanged until a phase says otherwise | The live server serves Shakir and clients |
| Agent actions on a device | Only with that device owner's approval, logged, with an off switch | Remote command execution is the riskiest ability |

## Questions to answer at pickup (one batch, before Phase 0)
1. Test machines: a Windows PC (and a Mac) to test on, or approval for GitHub Actions Windows/macOS builds?
2. Code signing: buy a Windows signing certificate (and an Apple developer account, $99/yr) or ship unsigned first?
3. App window: Hermes Desktop's window with Assimilis branding, or the Assimilis app (WebUI) in a desktop shell?
4. ~~WhatsApp when the desktop is off~~: answered 2026-11-03, desktop only, no server needed.
4b. The phone outside home without a server: a peer-to-peer link (for example a Tailscale-style tunnel or
    Syncthing's relays), or phone features only on the home network?
4c. Fork name: what are the renamed CLI command and config folder called (e.g. `assimilis`, `~/.assimilis`)?
4d. Optional local models (Ollama or similar) so it can run with no paid model at all?
5. Models for other users: bring their own (ChatGPT sign-in or keys), or you provide them?
6. Distribution: a download page on elevedenbot.tech, stores later?
7. Licence for others: the repo is PolyForm Noncommercial; confirm the terms for people who download it, and
   keep the MIT notices of Hermes, hermes-webui and SilverBullet and Pyodide's MPL-2.0.

## Not yet specified
- Phase 0: fog until Hermes Desktop has been tried on Windows and Mac.
- Phase 0.5: which parts of Hermes's own memory to keep, replace or delete; read at pickup.
- Phase 2: the exact interfaces; designed twice at pickup (smallest interface vs most flexible) and compared.
- Phase 9: iPhone limits on background work and Shortcuts, researched at pickup.

## Always / Never
- Always: one codebase; abilities checked before a part starts; pinned, checksummed third-party releases with
  their licences; tests per phase; the live server unchanged until a phase says so; deploys through
  `controlplane/deploy_live.sh` from main.
- Always: the desktop works with no server reachable; the fork keeps Nous Research's MIT notice.
- Never: depend on a server for any desktop feature; open a desktop's services to the network;
  run an action on someone's device without their approval; buy certificates or accounts, run CI builds or
  publish releases without Shakir's approval; send secrets to a device.

## Progress
| Phase | Status |
|---|---|
| 0 Spike | not started (needs answers to questions 1 and 3) |
| 0.5 Fork core | not started |
| 1 Abilities | not started |
| 2 Adapters | not started |
| 3 Desktop core | not started |
| 4 Desktop notes | not started |
| 5 Timers, WhatsApp, map | not started |
| 6 Installers | not started |
| 7 Connected mode | not started |
| 8 Device tools | not started |
| 9 Phone | not started |
