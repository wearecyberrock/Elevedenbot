# Final round: agent objects, the desktop companion, the engine, approvals and stress tests

**Owner request (2026-11-13).**
* OpenCode and Open Design become agent objects in Assimilis.
* Roamies' desktop powers become Assimilis' face mode and floating chat.
* Finish the Assimilis engine:
  * REA;
  * a website copy tool;
  * Assimilation Skill+.
* Make WhatsApp approvals ask only when needed.
* Push to main, then stress-test real scenarios.
* If Assimilis is more than a basic agent OS, retire the old main web UI and bring login and account pages into
  the design language.

Sources (read access, licences checked):

| Repo | Licence | What it is |
|---|---|---|
| wearecyberrock/Roamies | MIT (wearecyberrock) | Tauri 2 desktop companion. It has:<br>• a click-through overlay, an ask bar, a chat panel and a 3D/ink character;<br>• voice in and out;<br>• "hands" helpers that click and type in other apps, behind `sidecar/safety.mjs`;<br>• macOS, Windows and Linux builds. |
| wearecyberrock/opencode | MIT (opencode) | A terminal and desktop coding agent: TUI, server and SDK. |
| wearecyberrock/open-design | Apache-2.0 | The design workspace behind Assimilis Design. It has:<br>• web, desktop and daemon apps;<br>• design systems and templates;<br>• a Figma plugin;<br>• `clipper`, a browser extension that captures a site's brand and structure. |

## Order of work

1. **WhatsApp approvals: ask only when it matters.** (Started first: small, clear, daily pain.)
   * Today any message containing "create", "write", "send", "make", "change", "fix", "update", "run"… becomes a
     saved Request needing "approve". Everything else gets an advice-only turn that may not act.
   * New policy for the owner's own verified chat:
     * **Work** needs no approval: documents, images, research, memory, drafting, plans. It runs at once with
       Hermes' `safe` toolsets (web, vision, image generation, memory, skills, todo, session search, speech).
       It has no terminal, no file writes and no code execution.
     * **Commands** still need one approval: shell, code, server, deploy, install, delete, payments, messaging
       other people. One "approve" runs the whole task end to end, with no prompt per step.
     * **Standing approval:** after an approve, further command requests in the same trusted chat run without
       asking for 30 minutes. "stop" (or "no") ends the window at once.
   * Everything that protects the line stays: fresh and unforwarded messages, the verified number, the creator only.
2. **OpenCode and Open Design as agent objects.**
   * **Assimilis Design** (the `opendesign` app) gets the Open Design daemon as its engine: design systems,
     templates, the craft and charts packs, and exports.
   * **Assimilis Code** (new) wraps the OpenCode server and SDK as an Object World agent. A coding session on the
     canvas shows files, diffs and runs, under the same approval rules as WhatsApp commands.
   * Both run as services on the VPS: they are installed and tracked as components, and their versions are pinned.
3. **Desktop companion (from Roamies).**
   * Fork Roamies into `components/assimilis-desktop`.
   * Point its sidecar at Assimilis (the owner's Hermes/Prime) instead of its own model login.
   * Keep the overlay, ask bar, panel, voice and character, and add:
     * **Face mode:** the character floats on the desktop and shows live info (Quantgent P&L, Wha Gwan messages,
       HES).
     * **Floating chat:** an always-on-top chat box anywhere.
     * **Hands** (clicking and typing in other apps): only with an approval, the same as commands.
   * Builds come from GitHub Actions (signed macOS, Windows installer, Linux beta). They cannot be produced or
     tried inside this cloud session, so the first install is on the owner's computer.
4. **Assimilis engine.**
   * The REA plus Consumer intake engine is already staged (`/opt/assimilis-engine`).
   * Add the **website copy tool**: URL in, then:
     * the brand (colours, type, spacing) via dembrandt plus Open Design's `brand-capture`;
     * the page structure;
     * a rebuilt, owned copy in Assimilis Design, never a verbatim clone of someone else's site.
   * Add **Assimilation Skill+**: one skill that takes any repo or app and runs the digestion pipeline
     (triage → deconstruct → adapter → quarantine → shadow → fused). It keeps licence pinning and evidence.
5. **Push to main, then stress tests.**
   * Scenarios, each with pass criteria and recorded evidence:
     * image generation;
     * marketing campaigns;
     * a sales conversation that sounds human and stays honest;
     * follow-up and sales bots;
     * POS;
     * charts;
     * maths;
     * document and presentation creation;
     * WhatsApp memory (recall across days);
     * hooking in a client (onboarding to a bot);
     * "understand everything" (mixed files, images and links).
   * A scenario runner drives the owner agent on the VPS and writes a scorecard.
6. **Retire the old main web UI** only after the stress tests pass.
   * Login and account pages move to the Assimilis design language.
   * The old UI stays as a rollback until the owner confirms.

## Not changed by this plan
* Client bots keep their own approval rules.
* Only the owner's private, verified WhatsApp line gets the new policy.
* Real-money trading keeps its own gates (`organelle/quantgent`).

## Status (2026-11-13)

1. **WhatsApp approvals: done** (commit 1d75f0b3, on main).
   * Work runs without approval and with no terminal.
   * Commands ask once, then a 30-minute standing window; "stop" ends it.
   * Live after the accounts/link service restarts on the VPS.
2. **Agent objects: in progress.**
   * **Assimilis Code (OpenCode 2.3.0)** is an Object World app, set up with
     `webui/deployment/assimilis-code/`: socket-activated, owner gate, at `code.elevedenbot.tech`.
     * Edits and shell commands ask first.
     * Owner steps on the server: DNS, the certificate, `install.sh`, then connecting a model in OpenCode.
   * **Assimilis Design** is already live at `/design` on the pinned upstream OpenDesign 0.25.1.
     * The owner's fork is 0.27.2 and still has the ACP `resource_link` bug that `patch-acp-resources.py` fixes.
     * Upgrading needs a 0.27.2 build on the server, so the patch's two SHA-256 pins can be re-recorded after review.
       Do not loosen the hash check.
3. **Desktop companion, 4. engine tools, 5. stress tests, 6. web UI retirement:** next, in that order.
   * The stress tests need the live VPS: real models, WhatsApp and the owner's accounts.
