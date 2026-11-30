# Assimilis engine: what it must do

The engine is one front door: `assimilate <anything>`. It takes a repo, folder, package, website or app and runs the
digestion pipeline below. It never runs foreign code in the privileged runtime, and it never
promotes anything to live without the owner's approval.

## Must do
1. **Classify the target:**
   * git URL;
   * local folder;
   * npm or PyPI package;
   * website URL;
   * app or binary file.
2. **Ingest and triage (repos, folders, packages):**
   * pin the source: the commit, or a content hash for a folder;
   * licence check and verdict (from the Consumer, `ElevEden Platform/anansi/lib/license.mjs`);
   * static security and prompt-injection scan with a 0-100 risk score (from the Consumer, `scan.mjs`);
   * dependency list;
   * size and language mix.
3. **Deconstruct:**
   * find the entry points (package.json main/bin/exports, pyproject scripts, Dockerfile, MCP `server.json`,
     `SKILL.md`, Tauri, Electron);
   * classify into Assimilis sockets: Tool, Memory, Planner, Channel, UI app, Service.
4. **Adapter plan:**
   * name the Assimilis contract it should land in: Hermes skill, MCP server, Object World app, socket-activated
     service, or organelle;
   * the files to write;
   * the error boundary.
5. **Quarantine plan:** the exact commands to install and test the target in a sandbox (no credentials, limited
   network), plus the contract tests to write.
6. **Shadow and fusion:** listed as owner steps, with rollback. Never automatic.
7. **Evidence:**
   * a Markdown and JSON report in `$ASSIMILIS_HOME/assimilation/reports/assimilation-<name>.*`;
   * a line in `$ASSIMILIS_HOME/assimilation/reports/engine-log.jsonl`.
   * **Blockers stop the pipeline:** an unknown or disallowed licence, a critical scan finding, or an incomplete
     scan.
8. **Website copy tool:** URL → brand and structure → an owned rebuild.
   * **URL safety:** http(s) only; private, loopback and link-local addresses refused.
   * **Capture:** colours, fonts, type scale, radii, spacing and shadows, from the HTML and up to 10 stylesheets.
   * **Structure:** title, nav, heading outline, sections, calls to action, image count.
   * **Output:** `brand.json`, `structure.json`, `DESIGN.md` (ready for Assimilis Design) and `rebuild.html`.
     The rebuild uses the captured design language with placeholder copy and no copied text or images: an owned
     page, not a clone.
9. **Apps and binaries:** hand off to REA (the `rea` MCP server in Hermes) for static analysis,
   with the report path recorded.
10. **Assimilation Skill+:** the Hermes skill `assimilation-engine` and the `assimilate` tool, so the agent can do all of this from chat or WhatsApp
    work mode.

## Not done by the engine
* Running the target.
* Installing it live.
* Changing `ASSIMILATION_QUEUE.md` statuses.

Those stay owner decisions, with the evidence above.
