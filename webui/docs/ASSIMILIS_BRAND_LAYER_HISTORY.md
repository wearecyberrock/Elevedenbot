# unname agent candidate workspace

This is a staged frontend repair, not a production deployment or completed agent rebuild. Product name is provisional `unname agent`; `eden` is a subordinate placeholder. Native Hermes chat, session controls, composer and tool activity remain the primary surface.

## Contract Routing

- Task type: product navigation/branding integration repair, with native scroll-contract preservation.
- Touched areas: `static/index.html`, `static/unname.js`, `static/unname.css`, `tests/test_unname_browser.cjs`, and this document.
- References: `AGENTS.md`, `docs/CONTRACTS.md`, `DESIGN.md`, `docs/UIUX-GUIDE.md`, `docs/architecture/transcript-auto-follow-scroll.md`.
- State ownership: the extension owns only its product navigation and Advanced disclosure attributes. Native WebUI owns sessions, draft content, panel state, authentication, inference and transcript follow state. No backend state schema changes.

## Diagnosis and repair

The inherited browser test reproduced six failures: the runtime title reverted to Chat, Wahgwan navigation/return affordance was absent, and Advanced controls/collapsing were absent. The entrypoint loaded the product CSS but never loaded `unname.js`. The extension also expected navigation markup/classes that had never been created.

The entrypoint now loads the isolated deferred product script after native scripts. The extension inserts Wahgwan immediately after Chat in both navigation surfaces, adds keyboard-accessible Advanced buttons, and marks native secondary panels for disclosure without removing their DOM or native listeners. Settings remains available. A saved native session title is not replaced by the product heading.

Wahgwan opens the existing same-origin `/studio` route in a new tab with `noopener`, explicitly labeled as such. The original agent tab remains the return path, preserving its conversation and unsent draft. This does not add or authenticate the management backend. `WB` is the compact rail label; its accessible name/tooltip is Wahgwan Bot.

A separate computed-style regression caught the product stylesheet overriding the native transcript `overscroll-behavior-y: none` with `contain`. The override was removed; native CSS owns elastic-overscroll suppression and the follow state machine.

Chappa and Quantgent are absent from this navigation. No client backend, tenant authorization or owner/client settings were changed. Burmonte remains a protected client, not the platform.

## Reproducible verification

Run the installed-browser fixture with:

```sh
node --check static/unname.js
node --check tests/test_unname_browser.cjs
node tests/test_unname_browser.cjs
```

The fixture uses installed Puppeteer and Chromium, serves candidate static assets on ephemeral localhost, stubs API responses, and blocks non-local requests on the agent page. No production credentials, customer stores, provider calls or real sessions are used. Its opened `/studio` tab reaches a fixture 404; the test proves actual link activation/origin/tab retention, NOT a working authenticated bot-management application.

Final result: **39 browser assertions passed, 0 failed**, with no uncaught page errors before the geometry-only transcript probes. Coverage includes original branding/navigation checks, Enter/Space/pointer disclosure, programmatic native panel opening, native session-title preservation, actual Wahgwan pointer activation, unsent-draft retention, reduced motion, mirrored sidebar controls, computed overscroll, and long-transcript/composer geometry at 1440, 768, 390 and 320 pixels. The original six failures were observed before repair; the additional overscroll regression was also observed failing before its CSS fix.

Run neighboring Python/Node-harness contracts through the supported repo runner, with isolated `HERMES_HOME`, `HERMES_BASE_HOME`, `HERMES_WEBUI_STATE_DIR` and `HERMES_WEBUI_TEST_STATE_ROOT` outside both real Hermes state and the checkout:

```sh
./scripts/test.sh -q \
  tests/test_app_titlebar_restore.py \
  tests/test_mobile_titlebar_session_actions.py \
  tests/test_sidebar_tab_visibility.py \
  tests/test_sidebar_tab_order.py \
  tests/test_2111_ios_pwa_bottom_scroll_stutter.py \
  tests/test_mobile_layout.py \
  tests/test_fast_stream_shrink_clamp_unpin.py \
  tests/test_issue5637_stale_anchor_guard.py \
  tests/test_issue3319_pinned_scroll_jump.py \
  tests/test_pinned_restore_stale_bottom_gap.py \
  tests/test_scroll_collapse_clamp_keeps_follow.py
```

Result: **201 passed** using the runner-created repository Python 3.12 environment. This is focused regression coverage, not the entire repository suite.

Before/after screenshots are in `.trial-tmp/before_desktop.png`, `before_mobile.png`, `after_desktop.png`, `after_mobile.png`; long-transcript screenshots use `long_transcript_<width>.png`. Before screenshots are explicitly reconstructed by serving the current fixture without the missing product script (`UNNAME_BEFORE_REPAIR=1`); they are not an untouched production capture. This diagnostic mode is expected to fail the product contract. Screenshots were inspected at desktop and mobile widths.

## Release gates still open

- Intro/login → owner-native-workspace integration and authenticated same-origin runtime prefix.
- Real owner login, legitimate restricted-client routing, cross-tenant denial and distinct owner/client settings integration.
- Authenticated real `/studio` management rendering and its production return experience.
- Real provider inference, native streaming/tool/approval/cancellation paths through the proposed deployed boundary.
- Full skin/light-mode selection matrix, real mobile virtual-keyboard interaction and full repository suite.

Static fixtures do not establish any of those external behaviors. No deployment, service restart, terminal reconfiguration, conversation resumption, provider/model change or scheduled retry is part of this repair. The previous worker is not running and was not blindly relaunched.

## Style reference

The existing product CSS cites AnxForever (MIT) principles: restrained density, graphite surfaces, borders and touch targets. This continuation did not import its framework or copy additional reference code. Hermes upstream attribution and model/provider identifiers remain intact.
