# Reliability review and Hermes / REA setup

Reviewed against `66300a74` on 2026-10-17. Changes are prepared for review;
this document does not attest to deployment or live VPS health.

## Repairs

- WhatsApp owner access uses the existing configured creator-number verifier,
  including WhatsApp-resolved LIDs. A contact's display name grants no access.
- Custom outbound tags prevent reply loops; a name such as “Edenburg” does not
  match the “Hey Eden” wake phrase.
- Concurrent approvals cannot execute one proposal twice. Completion rereads
  the proposal store, preserving proposals added while Hermes was answering.
  Executing/completed proposals cannot be rejected or resubmitted through a
  second click. A damaged proposal store is preserved and fails with a readable
  error instead of silently resetting its IDs and history.
- Proposal paths reject Git internals, NUL bytes, traversal and dot-segment
  variants that could bypass protected-file checks.
- Missing/invalid Sekki results remain unavailable, with unknown score and
  integrity. A scheduler setting does not make an absent Hermes API healthy.
- Failed Git fetch/status checks do not trigger a pull or report successful sync.
- Sekki distinguishes `inactive` from `active` fail2ban. Listener parsing reads
  the local endpoint, retains separate bindings on the same port, handles IPv6
  and includes port 65535. Non-loopback bindings are flagged; a binding alone does not establish Internet reachability.

The mode buttons schedule checks. They do not start/stop the Hermes daemon or
establish zero RAM/CPU usage. The API health indicator checks the actual endpoint.
Sekki is a host inspection and recommendation script, not an automatic firewall,
ban service, malware detector or proof that a host is secure. Its score is a
heuristic over observed checks. Missing host tools/permissions still limit coverage.

## Install REA as a Hermes skill and MCP server

Prerequisites: the supported Node runtime from `rea/package.json`, the locked
REA dependencies/build, a working Hermes installation with its `mcp` extra,
and the existing app dependencies. Native analysis engines are bring-your-own;
this integration does not install Hopper, Ghidra, IDA, Java or other engines.

Build REA from the repository root:

```sh
cd rea
npm ci
npm run build:cached
```

Enable MCP support in the Hermes installation that will run Eden:

```sh
hermes pm install --extra mcp
```

From `ElevEden Platform/gemini-whatsapp-bot-clean`, preview setup, then apply
the same profile selection:

```sh
bash scripts/setup_hermes.sh --dry-run
bash scripts/setup_hermes.sh --yes
```

Use the same standard `HERMES_HOME` setting as the daemon when selecting a
non-default profile. Setup respects Hermes's saved active profile and data
directory suffix. An invalid saved profile stops setup rather than falling
back to another profile.

The preview lists exact paths and planned REA changes. Apply uses REA's official
setup transaction to register its local stdio launcher in `config.yaml` and
install the matching `reverse-engineer-anything` skill **and all six references**.
It also installs Eden's persona/WhatsApp skill and merges bridge/API variables
into existing `.env` files. Model credentials and unrelated settings survive.
Existing changed files receive `.rea.backup` or `.eden.backup` backups;
repeated setup is idempotent. Secret values are not printed.

Setup does not install Hermes itself, start services or choose a model. Restart
the configured Hermes daemon with that profile, then restart Eden to load its
bridge settings. If `platforms.api_server` in Hermes YAML overrides the environment's
host/port/key, reconcile those settings with the reviewed loopback endpoint before
starting the daemon.

Verify registration and the entire installed skill from the app directory:

```sh
node ../../rea/scripts/rea.mjs doctor --client hermes --skill --json
npm run test:hermes-rea
```

Doctor verifies configuration/skill alignment; an active Hermes session must
also load the skill and discover the MCP tools. Restart/reconnect after setup.
The integration test runs real setup and real REA analysis in temporary profiles,
without touching the operator's Hermes home or contacting an AI provider.

## What Quantgent actually does

Automatic Deriv entries use price/tick strategies in `strategies.js`: EMA/RSI
trend, Bollinger/RSI re-entry and Donchian breakout. The parity baseline is
demo-only. `traderEngine.js` applies balance, stake, daily loss, drawdown,
cooldown, stale-feed, open-contract and settlement-reconciliation gates before
buying. Research backtests use historical observations with delayed entry.

The separate chart-study path calls one model through `llm.js`, normally preferring
Gemini, with OpenAI fallback when configured. Multiple provider support is
available; model voting, averaging or an ensemble decision engine is not implemented.
Model commentary does not drive the automatic Deriv entry loop.

## Verification scope

The baseline passed 53/53 registered suites after `npm ci` with the full sibling
God's Eye source present and real Chromium. The first run with stale shared
dependencies and an incomplete test checkout failed 5 suites; dependency/layout
repair, without weakening assertions, resolved those failures.

REA's Hermes configuration and CLI acceptance checks passed 42/42 tests.
An actual Hermes process with its MCP extra loaded the installed skill, discovered
all **207 REA tools**, called `analyze_javascript_application`, and received
source-bound fixture Evidence. Its model endpoint was a deterministic loopback
fixture; this is real Hermes/REA integration evidence, not a live model-quality test.
The verifier was updated to recognize both verbose and compact Hermes tool listings.

The hardened master runner includes a new failure/race regression suite. Current
run results and any deployment limits are recorded in the pull request. Browser
tests require Chrome/Chromium (`PUPPETEER_EXECUTABLE_PATH`), and the full test
checkout must include the sibling God's Eye source. Run tests in a separate
checkout with its own test data. No live broker order, customer message, production
scan, VPS restart or service deployment was performed for this review.

REA full static gate: `npm run check` reports three unused verifier scripts through Knip. Reproduced the same failure on the unmodified baseline; it is not introduced by this branch.
