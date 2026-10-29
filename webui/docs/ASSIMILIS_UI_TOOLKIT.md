# Assimilis UI Toolkit 1.0.0

Approved scope: owner/default-profile deterministic local builders and reviewed component source export. Hermes Agent by Nous Research remains the execution foundation; no core tools are overridden.

## Available operations
- `catalog` and `search`: compact local source metadata.
- `build`: standalone offline card-reveal HTML using `native`, Motion 14.7.1 or Anime.js 4.5.0. Each generated project contains its required local engine and upstream MIT license. No npm install or model call is performed.
- `export_component`: byte-identical pinned Kokonut UI `button`, `card` or `alert` TSX, license and dependency metadata. This is SOURCE EXPORT ONLY; React/Tailwind/dependencies are not installed or rendered by this adapter.

The `ui_toolkit` native Hermes plugin tool derives workspace/profile/surface from the trusted runtime. It rejects messaging, foreign-profile and nonroot contexts; caller-selected paths, identities, shell commands and arbitrary code are not accepted. This version intentionally does not expose customer workers or automatically serve generated files publicly.

CLI: `assimilis-ui catalog`, `assimilis-ui build my-card --engine motion --title 'My card'`, `assimilis-ui export-component my-card-source card`. CLI output is scoped to `.assimilis-ui/<name>/` under the operator's current workspace. Existing projects are never overwritten. Build output returns file paths, hashes and sizes. Open the generated index.html with its adjacent engine.js; no CDN is required.

## Evidence and approval boundary
Owner authorized implementation and approval, then requested continuation and Git publication. Approval is for these exact versioned artifacts, not future updates, premium components, additional dependencies or client authority.

- Parent re-fetched npm tarballs and independently verified SHA-512 SRI and SHA-1 before selecting bundles. The worker's earlier alleged SRI mismatch was incorrect and its extraction/approval claims were not relied upon.
- Kokonut selected TSX and MIT license re-fetched from full immutable commit URLs and matched byte-for-byte.
- All selected adapter/catalog/upstream files passed the recorded static pattern screen. This is limited screening, not a guarantee that arbitrary code is harmless.
- Eight backend regression tests pass, including traversal, overwrite, symlink, unknown engine/action and caller-code/path denials.
- Real native plugin registration/dispatch exercised in a fresh Hermes runtime; owner workspace output read back; messaging, foreign-profile and nonroot calls denied.
- Native, Motion and Anime browser outputs exercised under a nonroot DynamicUser, private network namespace, hidden credential homes/stores, stripped environment and resource/deadline limits. Actual motion, completion, reset, reduced motion and mobile/narrow holdouts passed with no unexpected network requests or browser errors.
- Native engine remains a working dependency-free fallback. The comparison is behavioral compatibility, not a statistically valid speed/quality benchmark or quantified token/cost saving.

Full documentation crawls, unreviewed Kokonut interactive components, ambiguous Backlit/Bklit and proprietary Studio are excluded. Third-party runtime code was not executed by privileged Python or package install hooks. No global routing or live dashboard changes are required by this toolkit.

## Activation and rollback
Install/enable `assimilis-ui-toolkit` in the owner/default profile only. New Hermes runtimes can discover it. The current active model turn's schema is intentionally unchanged; existing long-lived processes may require their normal next safe reload/start. Plugin Doctor/validation and fresh registry dispatch are distinct from the current conversation exposing the tool.

Rollback: `hermes plugins disable assimilis-ui-toolkit`; retain the immutable versioned files and native fallback. Re-enable only the reviewed version with `hermes plugins enable assimilis-ui-toolkit --no-allow-tool-override`. Do not delete generated workspace projects. Source release includes upstream license files and integrity receipts; credential/customer/runtime state is excluded from Git.

Compatibility caveat: trusted context resolution uses the installed Hermes `gateway.session_context` and `agent.runtime_cwd` helpers, matching the existing owner-tool boundary. These internal imports are version-coupled; Plugin Validate warns about them. Revalidate after Hermes upgrades; failure remains closed rather than falling back to a process-wide working directory.
