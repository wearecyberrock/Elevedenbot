# Wha Gwan flagship sales-studio release

## Release boundary

Live UI: https://elevedenbot.tech/wahgwan

This release updates frontend assets and adds an exercised sales-playbook builder. It is NOT certification that all channels, providers, autonomous follow-ups, budgets, local APIs or the first client's live delivery are production-ready. No customer database, credential, playbook, provider account, phone session or service was changed by this release.

## Design sources actually inspected

- https://kokonutui.com/ plus `/docs/navigation/smooth-drawer` and `/docs/buttons/save-button`: labelled navigation, stateful controls and progressive disclosure were studied. The implementation remains original vanilla HTML/CSS/JS; no React component or premium source was copied.
- https://motion.dev/docs and https://motion.dev/docs/animate: actual Motion runtime integrated for finite view transitions. Used the previously reviewed, integrity-verified `motion@14.7.1`, not an unreviewed upgrade to the version displayed by the current website.
- https://animejs.com/: responsive animation and scope patterns studied. No second animation runtime was added.
- https://ui.bklit.com/: restrained visual hierarchy/reporting reference. No proprietary Studio or chart source copied; no fabricated sales metrics.

The original inline chat-doodle SVG was retained in chat and reused in the connection panel. The authored stylesheet is `deployment/wahgwan-flagship.css`; generated `deployment/wahgwan.css` includes the original base and doodle variable. Motion animations are not applied to the inbox, preventing transformed ancestors from breaking fixed mobile chat chrome.

## Implemented acceptance matrix

| Feature | Acceptance and state |
|---|---|
| Device-first setup | Deployed; labelled navigation, secondary More dropdown and natural setup scrolling retained. |
| Bot selection | Deployed device selector directly in Bot studio; no Inbox detour required. |
| Sales studio | Deployed editable business, voice/language, audience, goal, opening, offers/prices/inclusions, approved facts, qualification, objections, payment/onboarding, handoff, follow-up and boundaries. |
| Bot display name | Deployed via existing revision-checked draft endpoint. |
| Sales method | Generic method derived from approved Burmonte service/sales policy. Defaults contain no client prices, signup link, contacts, histories or keys. |
| Burmonte-specific preset | Owner-private `/root/workspace/wahgwan-flagship/private/burmonte-sales-template.json`, mode 0600; source hashes in adjacent provenance.json. Includes approved business snapshot, not automatic activation or a migration. Conflicting legacy hunt examples excluded. |
| Build/save/approve | Building edits text only. Existing real HTTP backend persists a new draft, reloads structured fields, and requires a separate explicit approval. Exercised in disposable state. |
| Import/export | Versioned strict JSON schema, size/field/type validation, no API mutation during import/export. Actual downloaded export bytes tested. Import fenced against out-of-order file reads, account/bot changes, navigation and replaced editors. |
| Draft preservation | Bot-scoped independent playbook/name/settings drafts survive unrelated successful/failed operations and panel rebuilds; secrets excluded. Manual edits to generated prose require confirmation before rebuilding. Logout clears private caches. |
| Existing controls | Provider/model, own encrypted keys, fallbacks, test numbers, auto reply, holding messages, follow-up interval, budgets, clone/version restore and sends remain. Saved configuration is not proof of live enforcement/delivery. |
| Key-write honesty | Reproduced false-success defect; now failures never display Key saved, secret field is cleared, saved-provider metadata read back, no automatic retry. |
| Motion/accessibility | Actual library runtime, finite transitions, static fallback, reduced-motion cancellation and inbox transform exclusion tested. Deferred cleanup prevents partial opacity after stopping the library. |
| Mobile composition | 320/390/768/1440 layout checks, bounded chat/composer, keyboard dropdown and real injected help-widget composition tested. |

## Evidence

Final parent execution against the installed source:

```sh
node --test --test-reporter=tap \
  tests/test_wahgwan_hub_ui.cjs tests/test_wahgwan_setup.cjs \
  tests/test_wahgwan_team.cjs tests/test_wahgwan_nav_layout.cjs \
  tests/test_wahgwan_live.cjs tests/test_owner_gate.mjs
```

**102 tests: 100 passed, 2 failed, 0 skipped/cancelled; exit 1.** The failures are the separate Assimilis dashboard cases expecting `data-view=model` and `data-view=mcp`. Both were reproduced with the original frontend before this release. No failed case was suppressed.

Additional backend runs: 8 bot-config tests and 3 HTTP-authority tests passed. Real disposable HTTP verification includes draft persistence, reload, explicit approval, staff access and revocation. A live-fixture test now waits for save completion and separately reads back fallback/test-number settings rather than mistaking preserved draft values for completed persistence.

Independent, tool-free source review initially blocked on import races and draft loss. RED regressions reproduced the defects; corrected exact-source review returned PASS. Review is static and scoped, not whole-product certification.

A non-root DynamicUser browser with private network namespace, hidden owner home, stripped environment and resource limits passed the Motion/doodle check and, separately, transition/reduced-motion cancellation. The earlier multi-case sandbox attempt timed out after one case; only the subsequent focused successful runs are accepted sandbox evidence. The whole browser suite was not run inside that OS sandbox.

Public HTML/CSS/JS returned HTTP 200 and matched installed bytes, normalising only the existing nginx help injection in HTML. Existing accounts and linked-phone services remained active without restart. JS syntax and git whitespace checks passed.

Evidence root: `/root/workspace/wahgwan-flagship/`:
- `installed-final-tests.tap`, `installed-test-summary.json`
- `backend-config-tests.log`, `backend-authority-tests.log`
- `hermes-review-release.log`, `reviewed-app.sha256`
- `nonroot-browser-final.log`, `public-verification.json`
- `sales-studio-{1440,390,320}.png`; setup screenshots under `/root/workspace/wahgwan-ui-*.png`

Image-service budget limits blocked actual screenshot visual review, including attempted alternative routing. Screenshot capture, DOM geometry and source review do not establish a visual verdict. No conversion lift, inference cost reduction or performance advantage was measured.

## Build and maintenance

Edit `deployment/wahgwan-app.js`, `deployment/wahgwan-base.css` and/or `deployment/wahgwan-flagship.css`, then run:

```sh
python3 deployment/build_wahgwan.py
node --check deployment/wahgwan.js
```

Do not hand-edit generated JS/CSS. The build verifies pinned Motion/notice SHA-256 hashes and uses atomic replacements. No package manager, install hook or network is used. Motion's full MIT notice is embedded in the served bundle and retained under `deployment/vendor/wahgwan/`. Preserve Hermes Agent / Nous Research attribution.

## Rollback

Pre-release frontend originals and hashes: `/root/workspace/wahgwan-flagship/rollback-before-flagship/`. Hashes verified; live rollback was not activated. Restore only the three frontend assets if withdrawing this UI. No state migration occurred, and these files are not a database backup or state-restoration mechanism. Source was not committed/pushed by this task.

## Still-open product production gates

- Implement and contain local OpenAI-compatible endpoint configuration/egress safely; the UI correctly labels local API support unavailable.
- Complete independent visual acceptance when screenshot inspection is available.
- Resolve the two separate dashboard regression cases without weakening the assertions.
- Exercise the exact authorised first-client account with fresh inbound text/image, its selected credentials/inference, outbound receipt, handoff/opt-out and restart/reconnect behaviour. Fixture phones and synthetic receipts are not live acceptance.
- Verify each promised operational feature's runtime enforcement, especially spending controls, consent/window-aware proactive follow-ups, retention and provider policy.
- Run sustained multi-tenant workloads and tested state backup/restore and operational rollback before claiming comprehensive production readiness. Preserve the client's approved live behaviour until a separately tested migration is authorised.
