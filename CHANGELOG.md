# Changelog

All notable changes to Assimilis are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to Semantic Versioning.

---

## [1.5.1-alpha] - 2026-11-14

### Fixed
1. **Every device shows the same canvas.** An object made in the browser did not appear in Assimilis Desktop, and a
   save from one device could overwrite a change made on another. Now:
   * every open World checks the server every 20 s, and again when it comes back into view;
   * the desktop also checks before each question, and when its World window opens;
   * changes are merged object by object (objects, wires, groups and ink) against the last copy both sides agreed
     on, so new objects, edits and deletions all reach the other devices;
   * the server refuses a save made on an old copy, so the device merges first and saves again;
   * the view (pan and zoom) stays per device.

### Changed
1. **The floating character is the icon and the eye only:** the arms burst into the eye and grow back. The mascot is
   no longer part of it, in Assimilis Desktop and on the assimilated layer.
2. **The Assimilis Desktop app icon** is the owner's reference icon (seven smooth curling arms on the navy square,
   no eye). It is cut straight from `brand/assimilis-brand-reference.jpg` by `webui/scripts/gen_app_icon.py`, rather
   than drawn from a frame of the animated logo, and it is used for the installer, the window, the tray and the
   quick box.

---

## [1.5.0-alpha] - 2026-11-14

### Milestone: Assimilis on the desktop
The Roamies-style upgrade is done clean-room: we wrote our own code from a description of the behaviour.

### Added
1. **The floating character** (`brand/assimilis-buddy.js`):
   * the Assimilis icon's seven arms burst into the magenta eye;
   * the eye's pixels gather into the pixel mascot;
   * then back again: tentacles > eye > mascot > eye > tentacles.
   * It holds the eye while thinking. It rests under reduce-motion and stops drawing while hidden.
2. **The assimilated layer:** OpenCode and Open Design now float this character instead of the plain logo.
3. **Assimilis Desktop** (`components/assimilis-desktop`, Electron):
   * The character lives on the desktop. It drifts beside the cursor and is click-through, or it stays where it is
     dragged. It comes in three sizes.
   * A tray menu, and no taskbar button.
   * The quick box: **Ctrl+Alt+Space** to type, **Ctrl+Alt+V** or hold the mic to talk, Esc to stop.
   * Answers come as notifications when the box is closed.
   * The Assimilis World opens in its own window.
   * It is one Assimilis: the same sign-in, memory, reminders, canvases and voice.
   * Locked down: there is no Node in pages, the World window gets no bridge and stays on your server, and the
     microphone is only for the quick box and your server.
4. **World hooks for the desktop:** `AssimilisWorld.ask(text)`, `transcribeAudio(base64, mime)` and `stopAsking()`.
5. **Closed sub-canvases compute:** custom objects inside a closed sub-canvas run in hidden sandboxed frames, so
   its outputs are real. **Run inside** runs the steps its inputs feed.

### Notes
* The `wearecyberrock/roamies` fork says MIT in `LICENSE` but AGPL-3.0 in its own notices. It is treated as AGPL,
  and none of its code is used.
* Next: pointing and drawing on screen, app control with approvals (Excel, Access), then the mobile plan.

---

## [1.4.0-alpha] - 2026-11-14

### Milestone: self-running and business-ready
Systems keep running and improving without a browser open, and the Caribbean business workflow (WhatsApp, landing
page, Gmail, Google Workspace, Microsoft Office) is set up from one place.

### Added
1. **Automations on the server:** an Automation object runs on a schedule, when a website or app sends an event
   (`/assimilis-hook/<token>`), or on demand. Its inputs are what is wired into it. A systemd timer runs it every
   minute (`assimilis-world-runner.timer`).
2. **Builds from anywhere:** the `assimilis-world` skill and `controlplane/world_canvas_cli.py` let the agent read
   canvases, tune them at once and propose new parts from WhatsApp, Gmail or schedules. Proposals appear in the World
   with Apply and Dismiss.
3. **Weekly self-review:** an automation reviews how a canvas is used and proposes at most three improvements.
   Structural changes always wait for your OK.
4. **Connect your business (Wha Gwan is the hub):** one checklist for WhatsApp, Gmail, Google Workspace, Microsoft,
   website and payments, each with its state and fastest setup. It is also in Settings > Connections.
5. **Website object:**
   * a WhatsApp button for any site;
   * events from the site into automations;
   * a daily site check;
   * a hosted landing page at `/p/<name>`, rendered by the server, with no scripts.
6. **Microsoft object:** opens Excel, Word and Access files with no sign-in, turns sheets into records and exports to
   Excel. Outlook and OneDrive go through ClawLink or Composio; desktop Excel and Access go through the Assimilis
   Desktop companion (next).
7. **Assimilis Engine object:** assimilate a repository, package or website from the World.
   * **Licence gate:** strong copyleft code (AGPL, GPL) is never copied in; it gets a clean-room plan instead.
8. **TPU upgrade** (TokenEconomizer's ideas, credited): instructions a turn will not use are left out, and the agent
   steps out of failure loops.

### Fixed
- **WhatsApp images:** images are read with any vision route the owner's agent has (not only three sign-ins).
  Customers' images on the owner's own line are read as evidence.
- **Proof checks:** receipts, bank transfers and IDs are checked by kind, confidence, details and concerns, and the
  bot never says yes to a random image or audio.

### Decided
- **Roamies:** clean-room only (AGPL). The spec is `plans/pending/2026-11-14-assimilis-desktop-cleanroom.md`.
- **Next:** the mobile and one-codebase plan, after documentation, licensing and marketing.

## [1.3.0-alpha] - 2026-11-14

### Milestone: the self-building World
Assimilis can now build systems out of the same blocks people use, and make new blocks when none fits.

### Added
1. **Sub-canvas:** a canvas inside a canvas, with Input and Output objects that become its ports. A whole
   system packs into one box and is wired like one object. Double-click to go in; use Esc or the breadcrumbs
   to come out. It is saved inside its canvas, up to 6 levels deep, and can never contain itself.
2. **World builder (Assimilis World skill):** the agent describes a whole system as one blueprint (objects, wires,
   inputs, outputs). It is laid out along the wires, built in a sub-canvas, undoable in one step, and checked;
   the check goes back to the chat. A plan card ("Build it") comes first unless *Build systems without asking* is
   on; in that mode the agent also fixes what the check finds, once. A builder playbook is in every World turn.
3. **Ready-made systems:** inventory and reorders, sales tracker, budget, study planner, customers and follow-ups,
   content pipeline (Add object > Ready-made systems).
4. **Object-making skill:** new kinds of objects (HTML, CSS, JS with named inputs and outputs), made by the AI
   (`define_object`) or by people (*Make an object…*). They run sandboxed (no network, no access to the page) and
   are kept in a library.
5. **Ink toolbox:**
   * Drawing: pen, pencil, marker, highlighter and brush (pressure and taper); shapes: line, arrow, box and circle
     (Shift keeps them straight).
   * Eraser for whole strokes or only where you rub.
   * Lasso selection over ink and objects: move, duplicate (Ctrl+D), delete, ask Assimilis, or turn the selection
     into a sub-canvas (wires that crossed the edge become its ports).
   * The wire tool connects two objects by drawing between them.
   * Ink drawn inside an object moves with it, and ink is undoable.
6. **Canvases on the server:** each canvas and the object-type library are also saved on the server
   (`/api/world/canvas`). They follow you between devices, a newer copy loads on open, and the agent can be given
   access later.
7. **Also:** an AI Brain passes its latest answer on to whatever it is wired to.

## [1.2.0-alpha] - 2026-11-14

### Release: Assimilis v1.2.0-alpha — World sign-in, email password recovery, AI sign-in helper & Assimilis Code
1. **Centred sign-in & privacy notice:** Updated `/assimilis-login`, `/assimilis-privacy`, and account shell styling in the Assimilis brand system with mandatory privacy/terms acceptance (`PRIVACY_VERSION 2026-11-14`).
2. **Email password recovery:** Added `Forgot password?`, 6-digit one-time reset code flow (`/assimilis-api/v1/password/forgot` and reset endpoints), and creator Google Bridge mail integration.
3. **Brand indicators & AI sign-in helper:** Eye-based animated SVG logo and thinking/loading/assimilating indicators; rate-limited `/assimilis-help-chat` sign-in helper with strict secret-rejection guard.
4. **Verified on VPS:** Live sign-in, Assimilis Code (OpenCode 1.19.5 on-demand socket with default model), and server-only Puppeteer/Python test suites verified passing.

## [1.1.0-world] - 2026-11-14

### Milestone: Assimilis World is the home of Assimilis
The infinite canvas (Object World) replaces the classic web UI as the page the owner lands on. The classic chat is
kept at `/classic` as the rollback until the live stress tests pass and the last tool pages move into the World.

### Added
1. **Assimilis World as home:** sign-in and account pages in the World design language; one Settings panel
   (appearance, model, agent, providers and keys, voice, notifications, password, privacy and updates, memory,
   connections, canvas, account); past chats with search, rename, archive and delete; voice input and spoken
   replies; greeting by account name.
2. **World chat renderers:** Markdown, code, maths, tables, Mermaid that follows light and dark, and tool steps shown
   in place between the text.
3. **Objects:** processing units (TPU, MPU, PPU, ARCI), flows with typed ports and approvals, Assimilis Memory with
   its System view, the Communication object (Wha Gwan inbox), businesses and directories (B6), education kits and
   the Quiz object, Quantgent (gold first, any Deriv market).
4. **Assimilis Code:** OpenCode 1.19.5 as a World object. The panel talks to OpenCode through the Assimilis server
   (`/api/opencode/call`, `/api/opencode/events`, an allow-list): no DNS, no subdomain, no second sign-in. The raw
   terminal, direct shell and config writes are never reachable.
5. **Wha Gwan owner line:** knows the time, stops repeating, `auto mode` / `auto mode off`, bot identities
   (normal, marketer, sales, customer service, assistant, human-like, custom) for many phones per business.
6. **Brand:** the seven-armed icon whose arms morph between round and spike, the eye-particle animation, and the
   pixel-art mascot that inhales like Kirby with squash and stretch; animations rest when hidden and respect
   reduced motion.
7. **Stress tests and retirement:** `webui/scripts/stress/assimilis_stress.py` (11 scenarios: image, marketing,
   honest sales, follow-up, POS, charts, maths, documents, memory, onboarding, understanding) and
   `webui/scripts/retire_classic_ui.py`, which deletes the classic web UI only after a real all-passing run and only
   when nothing in the World still needs it.

### Fixed
- `?tool=` pages and the World's CSRF token after the World became the home page.

### Not yet done
- The live stress run (needs the server's models and accounts) and so the classic web UI deletion. The World still
  opens four tool pages from the classic shell (Agent Reach, Carmic, Quantgent HUD, System Map).

## [1.0.0-foundation] - 2026-11-08

### Major Milestone: Core Foundation & Vibe Coding Pause
This release marks the stable foundation milestone of Assimilis Agentic OS. Active vibe-coding from creator Shakir Russell is paused for system mastery, deep learning, and multiplatform distribution.

### Added & Assimilated
1. **Graphify AST Knowledge Graph Memory Organelle:**
   - Assimilated Graphify v0.9.104 with 25+ language grammars.
   - Built deterministic AST parsing and knowledge graph extraction (`graphify-out/graph.json` with 2,551 nodes and 6,515 edges).
   - Created `graphify_memory_adapter.py` bridging Eden Memory to Graphify subgraphs.
   - Verified **95.2% token reduction** (20.8x fewer tokens per codebase query vs naive file slurping).
   - Registered Graphify skills across Hermes, Antigravity, and Claude Code.
2. **Portable VPS Distribution Package (`dist/vps`):**
   - Single-command automated installer `dist/vps/install.sh` for Ubuntu 22.04/24.04 and Debian 12.
   - Deployed unified VPS administration tool `assimilis-ctl` (`status`, `doctor`, `restart`, `logs`, `backup`, `restore`, `update`).
   - Bundled all systemd unit templates for isolated service daemons.
3. **Portable Desktop Edition (`dist/desktop`):**
   - Built cross-platform graphical setup wizard `setup_wizard.py` using native Python Tkinter (zero external dependencies).
   - Classic installer experience with Welcome, Commercial EULA License Agreement ("Accept / Do Not Accept" gate), Destination selector, Component checkboxes, and Git release channel choice.
   - Provided one-click desktop launchers `setup-desktop.sh`, `setup-desktop.bat`, and `setup-desktop.ps1`.
   - Automatic graceful fallback to interactive CLI wizard in headless terminal environments.
4. **Sovereign Git Release & Upgrade Engine (`controlplane/assimilis_release_manager.py`):**
   - Solved commercial self-upgrade problem by giving end-users and server admins sovereign control.
   - Central developers commit and tag releases on Git; users can keep current version, upgrade to latest, or pin to a specific tag (`v1.0.0-foundation`).
   - Automatic pre-upgrade snapshots and atomic health verification with zero-downtime rollback.
5. **Master Learning & Contributor Documentation (`docs/`):**
   - `docs/ASSIMILIS_SYSTEM_LEARNING_GUIDE.md`: Deep architectural masterclass for Shakir to study every daemon, socket, memory tier, and transport bridge.
   - `docs/CONTRIBUTOR_CLAUDE_GUIDE.md`: Step-by-step handoff instructions and exact Claude system prompts for external contributors modernizing the GUI, code depth, security, and performance.


## [0.7.0-alpha] - 2026-11-07

### Stage Assessment: 0.7 Alpha (Feature Complete)
Independent pre-release audit conducted across all 18 claimed capabilities and undocumented subsystems. Over 700 unit, integration, and security tests pass cleanly. All core and extended functions are operational in basic use.

### Verified Working Functions
1. **Agent OS**: Multi-process daemon and runtime shell managed via 36 systemd services, strict containment probes, and rootfs sandboxes (`runtime/`, 44/44 tests pass).
2. **Parallel Processing**: Multi-agent IPC, asynchronous broker workers, and fenced commit locks (`controlplane/assimilis_parallel.py`, 17/17 tests pass).
3. **Multiple Users & Tenancy**: Cryptographic account derivation, scoped BYOK credentials, tenant directory fencing, and session binding (`controlplane/accounts_cli.py`, 31/31 tenancy tests pass).
4. **Persistent Memory**: Obsidian markdown vault integration, SQLite memory fact extraction, and graceful FileNotFoundError backstops (`assimilis-memory/`, 38/38 memory tests pass).
5. **GUI Design**: Custom red/cyan high-contrast design system, glitch typography, floating Quantgent HUD, and media library (`webui/static/assimilis*`, passing Node & pytest suites).
6. **General Assistant**: Multi-model routing (Antigravity pure OAuth, Anthropic, OpenAI) with prompt streaming, context truncation watermarks, and tool calling.
7. **Gmail Scanning & Sending**: Automated expense and money extraction via Google Bridge, scheduled systemd timers, and AES-GCM encrypted token storage (`controlplane/hes_gmail.py`, 20/20 tests pass).
8. **Note App**: Bidirectional synchronization with Obsidian vault and directive parsing (`controlplane/notes_recall.py`, 30/30 tests pass).
9. **Wah Gwan Communication Bot**: Multi-device WhatsApp bridge, media chunking, speech transcription, and operator configuration (`organelle/channels/wahgwan/`, 223/223 tests pass).
10. **File Editing**: Hermes file tools, workspace tree renaming, path traversal guards, and file manager external sessions (24/24 tests pass).
11. **Open-Source Code Assimilation**: Digestion pipeline with AST triage, license closure verification, and `NOTICE.md` attribution (`/opt/assimilis-engine/`, 5/5 tests pass).
12. **Reverse Engineering Tools**: REA (Reverse Engineer Anything) static analysis without arbitrary target execution (`/opt/assimilis-engine/`).
13. **Cybersecurity Tools**: God's Red Eye OSINT, network probing, and capability-dropping container execution (`hackingtools/toolbox/policy.py`, 17/17 tests pass).
14. **SOC Agent**: Vigil SOC engine running on SQLite with MITRE ATT&CK mapping, findings triage, and automated case creation (`organelle/chappa/sekki/`, 46/46 tests pass).
15. **Hacking Tools**: Isolated toolbox container with `--cap-drop=ALL`, private IP blocks, and explicit authorized-use prompts.
16. **Trading Bot (Quantgent)**: Deriv digit parity trading engine, paper/demo first default ($500.00 capital, 2% daily loss limit), and verified live order execution (`components/quantgent/`, active systemd socket).
17. **Self-Improvement Harness**: Post-turn memory/skill background review with immutable core source boundaries and mandatory owner confirmation for code mutations (`test_owner_chat_approvals.py`, 19/19 tests pass).
18. **Human Improvement (HES)**: Human Efficiency System tracking sleep, vocabulary, calendar XP, and adaptive interventions (`organelle/hes/`, 284/284 tests pass).

### Undocumented Subsystems Identified
- **Assimilis Design (OpenDesign)**: Canvas workspace at `/design/` with ACP Hermes patches (7/7 tests pass).
- **God's Red Eye / Nose Map**: Interactive D3 geographical and network infrastructure visualization.
- **Pure Antigravity OAuth**: Direct token exchange bridge eliminating API key exposure.
- **Carmic Diagnostic Subsystem**: Automotive diagnostic inspection tools (`components/carmic/`, marked PARTIAL / EXPERIMENTAL).

### Security Findings
- **Zero Exposed Secrets**: Scanned git history and working tree; no leaked API keys or passwords.
- **AES-GCM Credential Encryption**: Tokens and passwords stored encrypted per tenant in SQLite.
- **Privilege Separation**: Hacking tools and Quantgent trading run in restricted cgroups / containers with dropped capabilities.

### Known Issues & Next Steps to Reach Beta (0.8)
- [ ] **Desktop Packaging**: Package runtime into standalone desktop bundle (Tauri / Electron wrapper with embedded Core).
- [ ] **Unprivileged Host Execution**: Transition owner WebUI process from root to dedicated `assimilis-owner` system account.
- [ ] **Fixture Path Generalization**: Replace host-specific paths in `chappa_workspace_fixture.cjs` with portable environment overrides.
- [ ] **External Validation**: Run desktop release candidate across multiple independent end-user workstations.
